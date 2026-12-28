import { field } from './infantry.js';
import { addExtra, insideOf, outsideOf, reopen } from './infantryNav.js';
import { BLOWN, breakProp, debris, dust, PIECES, styleOf } from './infantryNature.js';
import { ask, follows, mm, tell } from './netState.js';
import { cutBox } from './propCarve.js';

const spot = { u: 0, y: 0, v: 0 };

export const carvable = (p) => !!p.mold && !!p.body && !p.dead;

function startCut(p) {
  if (p.cut) return p.cut;
  const { carving } = p;
  const bits = p.solids
    .filter((b) => !b.exact)
    .map((b) => {
      const du = b.u - p.u;
      const dv = b.v - p.v;
      return { solid: b, box: [du * b.c - dv * b.s, du * b.s + dv * b.c, b.hw * 2, b.hd * 2, b.h, b.low || 0] };
    });
  p.cut = { gone: new Uint8Array(carving.cells.length), hp: Float32Array.from(carving.cells, (c) => c.hp), left: carving.total, bits };
  p.body.shape = carving.ray;
  p.body.gaps = p.cut.gone;
  return p.cut;
}

function trim(p, region) {
  const { cut } = p;
  const c = Math.cos(p.r);
  const s = Math.sin(p.r);
  const kept = [];
  for (const bit of cut.bits) {
    const rest = cutBox(bit.box, region);
    if (!rest) {
      kept.push(bit);
      continue;
    }
    bit.solid.gone = true;
    for (const box of rest) {
      const [x, z, w, d, h, low] = box;
      const solid = { u: p.u + x * c + z * s, v: p.v - x * s + z * c, r: p.r, c, s, hw: w / 2, hd: d / 2, h, type: p.type, prop: p, extra: true, bit: true };
      if (low > 0) solid.low = low;
      addExtra(solid);
      kept.push({ solid, box });
    }
  }
  cut.bits = kept;
}

export function removeCells(p, ids, du = 0, dv = 0) {
  if (!carvable(p)) return;
  const cut = startCut(p);
  const { cells } = p.carving;
  let shown = 0;
  let solid = false;
  for (const id of ids) {
    const c = cells[id];
    if (!c || cut.gone[id]) continue;
    cut.gone[id] = 1;
    if (c.at) {
      cut.left -= c.hp;
      trim(p, c.region);
      solid = true;
    }
    const b = c.box;
    if (!c.at) {
      if (field.fx.shatter.length < 24) field.fx.shatter.push({ p, box: b, du, dv });
      continue;
    }
    if (shown >= 14) continue;
    shown += 1;
    outsideOf(p, (b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2, spot);
    const big = Math.min(12, 4 + c.hp / 60);
    debris(PIECES[c.stuff], spot.u, spot.y, spot.v, Math.ceil(big), 1.1, du, dv);
    debris(c.stuff, spot.u, spot.y, spot.v, Math.ceil(big * 0.6), 1, du, dv);
    dust(spot.u, spot.y, spot.v, Math.min(1.8, 0.5 + c.hp / 420));
    if (shown < 4) field.fx.cracks.push({ u: spot.u, y: spot.y, v: spot.v, size: 0.1 });
  }
  if (solid) reopen(p);
  field.fx.cuts.push(p);
}

function weakSide(p, du, dv) {
  const { cells } = p.carving;
  let x = 0;
  let z = 0;
  for (const c of cells) {
    if (!c.ground || !p.cut.gone[c.id]) continue;
    x += (c.box[0] + c.box[3]) / 2;
    z += (c.box[2] + c.box[5]) / 2;
  }
  if (Math.hypot(x, z) < 0.2) return [du, dv];
  const c = Math.cos(p.r);
  const s = Math.sin(p.r);
  return [x * c + z * s, -x * s + z * c];
}

export function dropCells(p, ids, du, dv) {
  if (!carvable(p) || follows() || !ids.length) return;
  removeCells(p, ids, du, dv);
  const { carving, cut } = p;
  const loose = carving.loose(cut.gone);
  if (loose.length) removeCells(p, loose, du, dv);
  const all = ids.concat(loose);
  tell('cells', p.id, all, mm(du), mm(dv));
  const limit = styleOf(p) === 'topple' ? 0.51 : styleOf(p) === 'sink' ? 0.36 : 0.3;
  if (carving.footingLeft(cut.gone) > limit && cut.left > carving.total * 0.3) return;
  const [wu, wv] = styleOf(p) === 'topple' ? weakSide(p, du, dv) : [du, dv];
  breakProp(p, wu, wv, 1.6);
}

export function hurtCell(p, amount, du, dv, by, at) {
  if (by && by === field.me) field.struck = { prop: p, at: field.time };
  if (follows()) return;
  const q = insideOf(p, at.u, at.y, at.v);
  const id = p.carving.find(q.x, q.y, q.z, p.cut?.gone);
  if (id < 0) return;
  const cut = startCut(p);
  cut.hp[id] -= amount;
  if (cut.hp[id] <= 0) dropCells(p, [id], du, dv);
}

export function blastCells(p, u, y, v, reach, blow, by) {
  if (by && by === field.me) field.struck = { prop: p, at: field.time };
  if (follows()) return;
  const q = { ...insideOf(p, u, y, v) };
  const cut = startCut(p);
  const out = [];
  for (const c of p.carving.cells) {
    if (cut.gone[c.id]) continue;
    const b = c.box;
    const d = Math.hypot(Math.max(b[0] - q.x, 0, q.x - b[3]), Math.max(b[1] - q.y, 0, q.y - b[4]), Math.max(b[2] - q.z, 0, q.z - b[5]));
    const far = c.at ? reach : reach * 3;
    if (d > far) continue;
    cut.hp[c.id] -= blow * (BLOWN[c.stuff] || 1) * (1 - 0.85 * (d / far));
    if (cut.hp[c.id] <= 0) out.push(c.id);
  }
  dropCells(p, out, p.u - u || 0.1, p.v - v);
}

export function burnCells(p, u, y, v, reach, amount, by, next) {
  const q = { ...insideOf(p, u, y, v) };
  const cut = startCut(p);
  const out = [];
  const fuel = [];
  let near = 0;
  for (const c of p.carving.cells) {
    if (cut.gone[c.id] || (c.at && c.stuff !== 'wood' && c.stuff !== 'cloth')) continue;
    const b = c.box;
    const d = Math.hypot(Math.max(b[0] - q.x, 0, q.x - b[3]), Math.max(b[1] - q.y, 0, q.y - b[4]), Math.max(b[2] - q.z, 0, q.z - b[5]));
    if (d > reach + 1.4) continue;
    if (d > reach) {
      if (c.at) fuel.push(c);
      continue;
    }
    if (c.at) near += 1;
    cut.hp[c.id] -= amount * (1 - 0.5 * (d / reach));
    if (cut.hp[c.id] <= 0) out.push(c.id);
  }
  if (by && by === field.me && near) field.struck = { prop: p, at: field.time };
  if (fuel.length) {
    const b = fuel[Math.floor(Math.random() * fuel.length)].box;
    outsideOf(p, Math.min(Math.max(q.x, b[0]), b[3]), Math.min(Math.max(q.y, b[1]), b[4]), Math.min(Math.max(q.z, b[2]), b[5]), next);
  }
  if (out.length) dropCells(p, out, 0.1, 0);
  return near + fuel.length === 0 ? -1 : fuel.length;
}

export function ramCells(p, tank, amount, du, dv, by) {
  if (follows()) return false;
  if (by && by === field.me) field.struck = { prop: p, at: field.time };
  const cut = startCut(p);
  const out = [];
  for (const c of p.carving.cells) {
    if (cut.gone[c.id] || c.box[1] > 2.5) continue;
    const b = c.box;
    outsideOf(p, (b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2, spot);
    if (!tank.touches(spot.u, spot.v, (b[3] - b[0]) / 2, (b[5] - b[2]) / 2, p.r)) continue;
    cut.hp[c.id] -= amount;
    if (cut.hp[c.id] <= 0) out.push(c.id);
  }
  dropCells(p, out, du, dv);
  return out.length > 0;
}

export function paneHit(p, u, y, v) {
  if (!carvable(p)) return -1;
  const q = insideOf(p, u, y, v);
  return p.carving.paneAt(q.x, q.y, q.z, p.cut?.gone);
}

export function breakPane(p, id, du, dv) {
  removeCells(p, [id], du, dv);
  if (follows()) ask('pane', p.id, id, mm(du), mm(dv));
  else tell('cells', p.id, [id], mm(du), mm(dv));
}

export function shareLeft(p) {
  return p.cut ? Math.max(0, p.cut.left / p.carving.total) : 1;
}

