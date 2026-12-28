import { depthAt, digAt, dugNear } from './infantryDig.js';
import { planGround, PROPS } from './infantryLayout.js';
import { battle, FIELD } from './infantryMaps.js';
import { toWorld } from './infantrySite.js';
import { terrainHeight } from './terrain.js';
import { trunkAt } from './treeStems.js';

let CELL = 2;
let W = 0;
let H = 0;
let U0 = FIELD.u0;
let V0 = FIELD.v0;
let ROOM = 0.55;
const HASH = 16;
const HW = Math.ceil((FIELD.u1 - FIELD.u0 + 160) / HASH);
const HH = Math.ceil((FIELD.v1 - FIELD.v0 + 160) / HASH);
const HU = FIELD.u0 - 80;
const HV = FIELD.v0 - 80;
const STEP = 0.5;

export const nav = { ready: false, id: -1, changes: 0, movers: [], skip: null, heavy: null, ease: null, solids: [], props: [], covers: [], trees: [], chests: [], extra: [], cells: [], blocked: null, open: null };
const at = { x: 0, z: 0 };
let stamp = 0;

export function buildNav() {
  if (nav.ready && nav.id === battle.id) return nav;
  const plan = planGround();
  frame();
  nav.id = battle.id;
  nav.solids = plan.solids;
  nav.props = plan.props;
  nav.trees = plan.trees;
  nav.movers = [];
  nav.extra = [];
  plan.props.forEach((p, i) => {
    p.id = i;
  });
  plan.trees.forEach((t, i) => {
    t.id = i;
    t.y = groundAt(t.u, t.v) - 0.07;
  });
  nav.cells = Array.from({ length: HW * HH }, () => []);
  plan.solids.forEach(addSolid);
  nav.chests = plan.props.filter((p) => p.type === 'chest');
  for (const c of nav.chests) c.lid = 0;
  fillBlocked();
  nav.open = nav.blocked.slice();
  nav.wide = nav.heavy.slice();
  nav.covers = plan.covers.filter((c) => c.u > FIELD.u0 + 2 && c.u < FIELD.u1 - 2 && c.v > FIELD.v0 + 2 && c.v < FIELD.v1 - 2 && !solidNear(c.u, c.v, 0.34) && !blockedAt(c.u, c.v));
  nav.ready = true;
  return nav;
}

export function ensureNav() {
  return nav.ready && nav.id === battle.id;
}

export function addShape(p, shape, matrix) {
  const e = matrix.elements;
  const [x0, y0, z0, x1, y1, z1] = shape.box;
  const mx = (x0 + x1) / 2;
  const mz = (z0 + z1) / 2;
  const b = {
    u: e[0] * mx + e[8] * mz + e[12], v: e[2] * mx + e[10] * mz + e[14], r: p.r, c: Math.cos(p.r), s: Math.sin(p.r),
    hw: (x1 - x0) / 2 + 0.12, hd: (z1 - z0) / 2 + 0.12, h: y1 + 0.25, low: y0 - 0.35, type: p.type, prop: p, exact: true, shape, m: Float32Array.from(e),
  };
  addSolid(b);
  b.y = e[13];
  p.shape = shape;
  p.body = b;
  p.solids.push(b);
  nav.solids.push(b);
}

const inner = { x: 0, y: 0, z: 0 };

export function insideOf(p, u, y, v) {
  return inward(p.body.m, u, y, v, 1);
}

export function outsideOf(p, x, y, z, out) {
  const { m } = p.body;
  out.u = m[0] * x + m[4] * y + m[8] * z + m[12];
  out.y = m[1] * x + m[5] * y + m[9] * z + m[13];
  out.v = m[2] * x + m[6] * y + m[10] * z + m[14];
  return out;
}

function inward(m, x, y, z, w) {
  const px = x - m[12] * w;
  const py = y - m[13] * w;
  const pz = z - m[14] * w;
  inner.x = m[0] * px + m[1] * py + m[2] * pz;
  inner.y = m[4] * px + m[5] * py + m[6] * pz;
  inner.z = m[8] * px + m[9] * py + m[10] * pz;
  return inner;
}

function hitShape(b, u, y, v, du, dy, dv, limit) {
  const { m, shape } = b;
  const o = inward(m, u, y, v, 1);
  const ox = o.x;
  const oy = o.y;
  const oz = o.z;
  const d = inward(m, du, dy, dv, 0);
  const t = shape.cast(ox, oy, oz, d.x, d.y, d.z, limit, b.gaps);
  if (t < 0) return -1;
  const [nx, ny, nz] = shape.normal;
  ray.nu = m[0] * nx + m[4] * ny + m[8] * nz;
  ray.ny = m[1] * nx + m[5] * ny + m[9] * nz;
  ray.nv = m[2] * nx + m[6] * ny + m[10] * nz;
  return t;
}

const ring = { u: 0, v: 0, r: 0 };

function hitTrunk(b, u, y, v, du, dy, dv, limit) {
  const { tree } = b;
  const flat = du * du + dv * dv;
  if (flat < 1e-6) return -1;
  const ru = tree.u - u;
  const rv = tree.v - v;
  const wide = tree.trunk * 1.6 + 0.36 * tree.wide;
  if ((ru * dv - rv * du) ** 2 > wide * wide * flat) return -1;
  let t = Math.max(0, (ru * du + rv * dv) / flat);
  for (let k = 0; k < 3; k++) {
    const h = y + dy * t - tree.y;
    if (h < -0.6 || !trunkAt(tree, h, ring)) return -1;
    const pu = u - ring.u;
    const pv = v - ring.v;
    const q = pu * du + pv * dv;
    const w = q * q - flat * (pu * pu + pv * pv - ring.r * ring.r);
    if (w < 0) return -1;
    t = (-q - Math.sqrt(w)) / flat;
    if (t < 0) return pu * pu + pv * pv < ring.r * ring.r ? 0 : -1;
  }
  if (t > limit) return -1;
  ray.nu = (u + du * t - ring.u) / ring.r;
  ray.nv = (v + dv * t - ring.v) / ring.r;
  ray.ny = 0;
  return t;
}

function hitStem(b, u, y, v, du, dy, dv, limit) {
  const { stem } = b;
  const wu = u - stem.u;
  const wy = y - stem.y;
  const wv = v - stem.v;
  const dot = du * stem.du + dy * stem.dy + dv * stem.dv;
  const den = 1 - dot * dot;
  if (den < 1e-5) return -1;
  const a = du * wu + dy * wy + dv * wv;
  const e = stem.du * wu + stem.dy * wy + stem.dv * wv;
  const t = (dot * e - a) / den;
  const s = (e - dot * a) / den;
  if (s < 0 || s > stem.long) return -1;
  const r = stem.ra + (stem.rb - stem.ra) * (s / stem.long);
  const nu = wu + du * t - stem.du * s;
  const ny = wy + dy * t - stem.dy * s;
  const nv = wv + dv * t - stem.dv * s;
  const d2 = nu * nu + ny * ny + nv * nv;
  if (d2 > r * r) return -1;
  const near = t - Math.sqrt((r * r - d2) / den);
  if (near < 0 || near > limit) return -1;
  const k = near - t;
  const back = dot * k;
  const gu = nu + du * k - stem.du * back;
  const gy = ny + dy * k - stem.dy * back;
  const gv = nv + dv * k - stem.dv * back;
  const l = Math.hypot(gu, gy, gv) || 1;
  ray.nu = gu / l;
  ray.ny = gy / l;
  ray.nv = gv / l;
  return near;
}

function addSolid(b) {
  b.stamp = 0;
  b.gone = false;
  b.y = groundAt(b.u, b.v) + 0.03;
  const eu = Math.abs(b.c) * b.hw + Math.abs(b.s) * b.hd;
  const ev = Math.abs(b.s) * b.hw + Math.abs(b.c) * b.hd;
  for (let j = Math.max(0, Math.floor((b.v - ev - HV) / HASH)); j <= Math.min(HH - 1, Math.floor((b.v + ev - HV) / HASH)); j++) {
    for (let i = Math.max(0, Math.floor((b.u - eu - HU) / HASH)); i <= Math.min(HW - 1, Math.floor((b.u + eu - HU) / HASH)); i++) nav.cells[j * HW + i].push(b);
  }
}

const TANK_REACH = 2.35;

function outOfBounds(u, v) {
  const { edge } = battle;
  return !!edge && (Math.abs(u) > edge.u || Math.abs(v) > edge.v);
}

export function reopen(p) {
  nav.changes += 1;
  let reach = 1.5;
  for (const b of p.solids) reach = Math.max(reach, Math.hypot(b.u - p.u, b.v - p.v) + Math.hypot(b.hw, b.hd) + TANK_REACH);
  const [i0, i1] = [p.u - reach, p.u + reach].map((x) => Math.floor((x - U0) / CELL));
  const [j0, j1] = [p.v - reach, p.v + reach].map((x) => Math.floor((x - V0) / CELL));
  for (let j = Math.max(0, j0); j <= Math.min(H - 1, j1); j++) {
    for (let i = Math.max(0, i0); i <= Math.min(W - 1, i1); i++) {
      const k = j * W + i;
      const u = U0 + (i + 0.5) * CELL;
      const v = V0 + (j + 0.5) * CELL;
      if (outOfBounds(u, v)) continue;
      if (nav.blocked[k] && Math.hypot(u - p.u, v - p.v) < reach && !solidNear(u, v, ROOM)) nav.blocked[k] = 0;
      if (!battle.edge && nav.heavy[k] && !heavyNear(u, v)) nav.heavy[k] = 0;
    }
  }
}

export function addExtra(b) {
  nav.changes += 1;
  addSolid(b);
  nav.extra.push(b);
}

function fillBlocked() {
  nav.blocked = new Uint8Array(W * H);
  nav.heavy = new Uint8Array(W * H);
  nav.ease = new Float32Array(W * H).fill(1);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const u = U0 + (i + 0.5) * CELL;
      const v = V0 + (j + 0.5) * CELL;
      const k = j * W + i;
      if (outOfBounds(u, v)) {
        nav.blocked[k] = 1;
        nav.heavy[k] = 1;
        continue;
      }
      if (solidNear(u, v, ROOM)) nav.blocked[k] = 1;
      if (!battle.edge && heavyNear(u, v)) nav.heavy[k] = 1;
      if (depthAt(u, v) > 0.8) nav.ease[k] = 0.78;
    }
  }
  const from = openCell(battle.home.u, battle.home.v);
  const seen = new Uint8Array(W * H);
  const queue = [from];
  seen[from] = 1;
  while (queue.length) {
    const k = queue.pop();
    const i = k % W;
    if (i > 0 && !seen[k - 1] && !nav.blocked[k - 1]) seen[queue[queue.length] = k - 1] = 1;
    if (i < W - 1 && !seen[k + 1] && !nav.blocked[k + 1]) seen[queue[queue.length] = k + 1] = 1;
    if (k >= W && !seen[k - W] && !nav.blocked[k - W]) seen[queue[queue.length] = k - W] = 1;
    if (k + W < W * H && !seen[k + W] && !nav.blocked[k + W]) seen[queue[queue.length] = k + W] = 1;
  }
  for (let k = 0; k < W * H; k++) if (!seen[k]) nav.blocked[k] = 1;
}

export const FIRM = new Set(['hangar', 'tunnel', 'cabin', 'dugout', 'container', 'truck', 'boulder', 'bigtrunk', 'hedgehog', 'watchtower', 'antenna', 'generator', 'logpile', 'pillbox', 'barn', 'house', 'tallhouse', 'flats', 'shop', 'ruin', 'halfruin', 'warehouse', 'tower', 'rubblepile', 'bus', 'fountain']);

function heavyNear(u, v) {
  for (let oj = -1; oj <= 1; oj++) {
    for (let oi = -1; oi <= 1; oi++) {
      const cell = cellAt(u + oi * TANK_REACH, v + oj * TANK_REACH);
      if (!cell) continue;
      for (const b of cell) {
        if (b.gone || b.soft || b.exact || (b.type === 'tree' ? b.tree.trunk < 0.36 : !FIRM.has(b.type)) || b.low > 2.4) continue;
        const du = u - b.u;
        const dv = v - b.v;
        if (Math.hypot(Math.max(Math.abs(du * b.c - dv * b.s) - b.hw, 0), Math.max(Math.abs(du * b.s + dv * b.c) - b.hd, 0)) < TANK_REACH) return true;
      }
    }
  }
  return false;
}

export function resetNav() {
  nav.changes += 1;
  if (nav.extra.length) {
    for (const cell of nav.cells) for (let k = cell.length - 1; k >= 0; k--) if (cell[k].extra) cell.splice(k, 1);
    nav.extra.length = 0;
  }
  for (const b of nav.solids) b.gone = false;
  for (const p of nav.props) {
    p.dead = false;
    p.burnt = false;
    p.crushed = false;
    p.hp = undefined;
    p.fallAt = -1;
    p.puffAt = 0;
    p.cut = null;
    if (p.body) {
      p.body.shape = p.shape;
      p.body.gaps = null;
    }
  }
  for (const c of nav.chests) {
    c.lid = 0;
    c.looted = false;
  }
  for (const c of nav.covers) c.taken = -1;
  for (const t of nav.trees) {
    t.fallAt = -1;
    t.harm = 0;
    t.laid = false;
    t.squash = 0;
    t.yaw = t.turn;
  }
  nav.blocked.set(nav.open);
  nav.heavy.set(nav.wide);
}

function cellAt(u, v) {
  const i = Math.floor((u - HU) / HASH);
  const j = Math.floor((v - HV) / HASH);
  return i < 0 || j < 0 || i >= HW || j >= HH ? null : nav.cells[j * HW + i];
}

const WALLS = new Set(['house', 'tallhouse', 'flats', 'shop', 'ruin', 'halfruin', 'warehouse', 'barn', 'cabin']);

function solidNear(u, v, reach) {
  for (let oj = -1; oj <= 1; oj++) {
    for (let oi = -1; oi <= 1; oi++) {
      const cell = cellAt(u + oi * (reach + 0.5), v + oj * (reach + 0.5));
      if (!cell) continue;
      for (const b of cell) {
        if (b.h < STEP || b.gone || b.exact || b.veil || b.bush || b.low > 1.75) continue;
        const du = u - b.u;
        const dv = v - b.v;
        const a = Math.max(Math.abs(du * b.c - dv * b.s) - b.hw, 0);
        const d = Math.max(Math.abs(du * b.s + dv * b.c) - b.hd, 0);
        const room = CELL === 2 && reach === ROOM && Math.min(b.hw, b.hd) < 0.4 && WALLS.has(b.type) ? 1.05 : reach;
        if (a * a + d * d < room * room) return true;
      }
    }
  }
  return false;
}

export function groundAt(u, v) {
  toWorld(u, v, at);
  return terrainHeight(at.x, at.z) + digAt(u, v) + 0.02;
}

const DOWN = [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]];

function topOf(b, u, v, y, radius) {
  let best = -Infinity;
  for (const [x, z] of radius > 0.1 ? DOWN : DOWN.slice(0, 1)) {
    const t = hitShape(b, u + x * radius, y + STEP, v + z * radius, 0, -1, 0, 60);
    if (t >= 0) best = Math.max(best, y + STEP - t);
  }
  return best;
}

export function floorAt(u, v, y, radius = 0.25, exact = false) {
  let top = groundAt(u, v);
  for (const b of nav.movers) {
    const roof = b.y + b.h;
    if (roof <= top || roof > y + STEP) continue;
    const du = u - b.u;
    const dv = v - b.v;
    if (Math.abs(du * b.c - dv * b.s) < b.hw + radius && Math.abs(du * b.s + dv * b.c) < b.hd + radius) top = roof;
  }
  const cell = cellAt(u, v);
  if (cell) {
    for (const b of cell) {
      if (b.type === 'tree' || b.gone) continue;
      if (b.exact || (exact && b.prop?.shape && !PROPS[b.type].thin)) {
        if (!exact || !b.shape || b.thin) continue;
        const du = u - b.u;
        const dv = v - b.v;
        if (Math.abs(du * b.c - dv * b.s) < b.hw + radius && Math.abs(du * b.s + dv * b.c) < b.hd + radius) top = Math.max(top, topOf(b, u, v, y, radius));
        continue;
      }
      const roof = b.y + b.h;
      if (roof <= top || roof > y + STEP) continue;
      const du = u - b.u;
      const dv = v - b.v;
      if (Math.abs(du * b.c - dv * b.s) < b.hw + radius && Math.abs(du * b.s + dv * b.c) < b.hd + radius) top = roof;
    }
  }
  return top;
}

function pushShape(b, p, radius, y, height) {
  let hit = false;
  for (let h = STEP + radius * 0.62; h < height + 0.2; h += 0.34) {
    const o = inward(b.m, p.u, y + h, p.v, 1);
    const d = b.shape.closest(o.x, o.y, o.z, radius, b.gaps);
    if (d < 0) continue;
    const [x, q, z] = b.shape.point;
    const dx = o.x - x;
    const dy = o.y - q;
    const dz = o.z - z;
    const du = b.m[0] * dx + b.m[4] * dy + b.m[8] * dz;
    const dv = b.m[2] * dx + b.m[6] * dy + b.m[10] * dz;
    const flat = Math.hypot(du, dv);
    if (flat < 1e-4 || flat < d * 0.35) continue;
    const push = Math.sqrt(Math.max(0, radius * radius - (d * d - flat * flat))) - flat;
    p.u += (du / flat) * push;
    p.v += (dv / flat) * push;
    hit = true;
  }
  return hit;
}

export function pushOut(p, radius, y, height = 1.7, exact = false) {
  let hit = false;
  for (let pass = 0; pass < 2; pass++) {
    for (let k = 0; k < 5; k++) {
      const cell = k === 4 ? nav.movers : cellAt(p.u + (k & 1 ? radius : -radius), p.v + (k & 2 ? radius : -radius));
      if (!cell) continue;
      for (const b of cell) {
        if ((b.soft && !(exact && b.tree && !b.bush)) || b.gone || b.y + b.h <= y + STEP || b.y + (b.low || 0) > y + height) continue;
        if (b.type === 'tree') {
          if (!trunkAt(b.tree, Math.max(0, y - b.tree.y) + 0.8, ring)) continue;
          const tu = p.u - ring.u;
          const tv = p.v - ring.v;
          const d = Math.hypot(tu, tv);
          const reach = ring.r + radius;
          if (d >= reach || d < 1e-5) continue;
          p.u += (tu / d) * (reach - d);
          p.v += (tv / d) * (reach - d);
          hit = true;
          continue;
        }
        if (b.exact) {
          if (exact && b.shape && !b.thin && Math.abs(p.u - b.u) < b.hw + b.hd + radius && Math.abs(p.v - b.v) < b.hw + b.hd + radius && pushShape(b, p, radius, y, height)) hit = true;
          continue;
        }
        if (exact && b.prop?.shape && !PROPS[b.type].thin) continue;
        const du = p.u - b.u;
        const dv = p.v - b.v;
        const x = du * b.c - dv * b.s;
        const z = du * b.s + dv * b.c;
        const ox = Math.abs(x) - b.hw;
        const oz = Math.abs(z) - b.hd;
        if (ox >= radius || oz >= radius) continue;
        let mx = 0;
        let mz = 0;
        if (ox > 0 && oz > 0) {
          const d = Math.hypot(ox, oz);
          if (d >= radius) continue;
          const push = (radius - d) / Math.max(d, 1e-4);
          mx = Math.sign(x) * ox * push;
          mz = Math.sign(z) * oz * push;
        } else if (ox > oz) mx = Math.sign(x || 1) * (radius - ox);
        else mz = Math.sign(z || 1) * (radius - oz);
        p.u += mx * b.c + mz * b.s;
        p.v += -mx * b.s + mz * b.c;
        hit = true;
      }
    }
  }
  const eu = battle.edge ? battle.edge.u : FIELD.u1 - 2;
  const ev = battle.edge ? battle.edge.v : FIELD.v1 - 2;
  p.u = Math.min(eu, Math.max(-eu, p.u));
  p.v = Math.min(ev, Math.max(-ev, p.v));
  return hit;
}

function paneAt(p, u, y, v) {
  const q = insideOf(p, u, y, v);
  for (const b of PROPS[p.type].panes) if (q.x > b[0] - 0.05 && q.y > b[1] - 0.05 && q.z > b[2] - 0.05 && q.x < b[3] + 0.05 && q.y < b[4] + 0.05 && q.z < b[5] + 0.05) return true;
  return false;
}

export function castSight(u, y, v, du, dy, dv, reach) {
  let from = 0;
  for (let k = 0; k < 5; k++) {
    const d = castRay(u + du * from, y + dy * from, v + dv * from, du, dy, dv, reach - from, true, true);
    const p = ray.solid?.exact ? ray.solid.prop : null;
    if (from + d >= reach - 0.01 || !p || !PROPS[p.type].panes?.length || !paneAt(p, u + du * (from + d), y + dy * (from + d), v + dv * (from + d))) return from + d;
    from += d + 0.12;
    if (from >= reach) return reach;
  }
  return from;
}

export const ray = { distance: 0, solid: null, ground: false, nu: 0, ny: 1, nv: 0 };

function hitBox(b, u, y, v, du, dy, dv, limit) {
  const ru = u - b.u;
  const rv = v - b.v;
  const px = ru * b.c - rv * b.s;
  const pz = ru * b.s + rv * b.c;
  const dx = du * b.c - dv * b.s;
  const dz = du * b.s + dv * b.c;
  let near = 0;
  let far = limit;
  let axis = 0;
  const slab = (p, d, lo, hi, id) => {
    if (Math.abs(d) < 1e-9) return p >= lo && p <= hi;
    let a = (lo - p) / d;
    let c = (hi - p) / d;
    if (a > c) [a, c] = [c, a];
    if (a > near) {
      near = a;
      axis = id;
    }
    far = Math.min(far, c);
    return near <= far;
  };
  if (!slab(px, dx, -b.hw, b.hw, 1) || !slab(pz, dz, -b.hd, b.hd, 2) || !slab(y, dy, b.low ? b.y + b.low : b.y - 2, b.y + b.h, 3)) return -1;
  if (near > 0) {
    if (axis === 1) {
      const k = -Math.sign(dx);
      ray.nu = k * b.c;
      ray.nv = -k * b.s;
      ray.ny = 0;
    } else if (axis === 2) {
      const k = -Math.sign(dz);
      ray.nu = k * b.s;
      ray.nv = k * b.c;
      ray.ny = 0;
    } else {
      ray.nu = 0;
      ray.nv = 0;
      ray.ny = 1;
    }
  }
  return near;
}

function groundHit(u, y, v, du, dy, dv, reach) {
  if (dy > 0.6) return reach;
  let last = 0;
  let d = 0;
  while (d < reach) {
    const close = dugNear(u + du * d, v + dv * d) || dugNear(u + du * Math.min(reach, d + 3), v + dv * Math.min(reach, d + 3));
    d = Math.min(reach, d + (close ? 0.3 : d < 40 ? 3 : 5));
    if (y + dy * d >= groundAt(u + du * d, v + dv * d)) {
      last = d;
      continue;
    }
    let lo = last;
    let hi = d;
    for (let n = 0; n < 7; n++) {
      const m = (lo + hi) / 2;
      if (y + dy * m < groundAt(u + du * m, v + dv * m)) hi = m;
      else lo = m;
    }
    return hi;
  }
  return reach;
}

const slope = { u: 0, v: 0 };

export function bankSlope(u, v) {
  const e = 0.22;
  slope.u = (digAt(u + e, v) - digAt(u - e, v)) / (e * 2);
  slope.v = (digAt(u, v + e) - digAt(u, v - e)) / (e * 2);
  return slope;
}

export function holdBank(p, fromU, fromV) {
  if (!dugNear(p.u, p.v)) return false;
  const du = p.u - fromU;
  const dv = p.v - fromV;
  const l = Math.hypot(du, dv);
  if (l < 1e-5) return false;
  const rise = digAt(p.u + (du / l) * 0.3, p.v + (dv / l) * 0.3) - digAt(fromU, fromV);
  if (rise < 0.42) return false;
  const g = bankSlope(p.u, p.v);
  const steep = Math.hypot(g.u, g.v);
  if (steep < 0.9) {
    p.u = fromU;
    p.v = fromV;
    return true;
  }
  const up = (du * g.u + dv * g.v) / steep;
  if (up <= 0) return false;
  p.u -= (g.u / steep) * up * 1.05;
  p.v -= (g.v / steep) * up * 1.05;
  return true;
}

export function castRay(u, y, v, du, dy, dv, reach, withGround = true, sight = false) {
  stamp += 1;
  let best = reach;
  ray.solid = null;
  ray.ground = false;
  let nu = 0;
  let ny = 1;
  let nv = 0;
  let i = Math.floor((u - HU) / HASH);
  let j = Math.floor((v - HV) / HASH);
  const si = du > 0 ? 1 : -1;
  const sj = dv > 0 ? 1 : -1;
  const iu = Math.abs(du) > 1e-9 ? HASH / Math.abs(du) : Infinity;
  const iv = Math.abs(dv) > 1e-9 ? HASH / Math.abs(dv) : Infinity;
  let tu = Math.abs(du) > 1e-9 ? (HU + (i + (du > 0 ? 1 : 0)) * HASH - u) / du : Infinity;
  let tv = Math.abs(dv) > 1e-9 ? (HV + (j + (dv > 0 ? 1 : 0)) * HASH - v) / dv : Infinity;
  let t = 0;
  for (const b of nav.movers) {
    if (b.gone || nav.skip === b.owner || (b.owner.skin && b !== nav.movers[0])) continue;
    const d = b.owner.skin ? b.owner.castSkin(u, y, v, du, dy, dv, best, ray) : hitBox(b, u, y, v, du, dy, dv, best);
    if (d >= 0 && d < best) {
      best = d;
      ray.solid = b;
      nu = ray.nu;
      ny = ray.ny;
      nv = ray.nv;
    }
  }
  while (t < best && i >= 0 && j >= 0 && i < HW && j < HH) {
    for (const b of nav.cells[j * HW + i]) {
      if (b.stamp === stamp) continue;
      b.stamp = stamp;
      if ((b.soft && !sight) || b.gone || b.thin || b.body || (b.veil && (b.tree.solid.gone || b.tree.charred > 0.6)) || (b.bush && b.tree.charred > 0.6) || (!b.exact && b.prop?.shape)) continue;
      let d;
      if (b.type === 'tree' && !b.soft) d = hitTrunk(b, u, y, v, du, dy, dv, best);
      else if (b.stem) d = hitStem(b, u, y, v, du, dy, dv, best);
      else {
        d = hitBox(b, u, y, v, du, dy, dv, best);
        if (d >= 0 && b.exact) d = hitShape(b, u, y, v, du, dy, dv, best);
      }
      if (d >= 0 && d < best) {
        best = d;
        ray.solid = b;
        nu = ray.nu;
        ny = ray.ny;
        nv = ray.nv;
      }
    }
    if (tu < tv) {
      t = tu;
      tu += iu;
      i += si;
    } else {
      t = tv;
      tv += iv;
      j += sj;
    }
  }
  if (withGround) {
    const g = groundHit(u, y, v, du, dy, dv, best);
    if (g < best) {
      best = g;
      ray.solid = null;
      ray.ground = true;
      nu = 0;
      ny = 1;
      nv = 0;
    }
  }
  ray.distance = best;
  ray.nu = nu;
  ray.ny = ny;
  ray.nv = nv;
  return best;
}

export function thicknessAt(b, u, y, v, du, dy, dv, most) {
  const eu = u + du * most;
  const ey = y + dy * most;
  const ev = v + dv * most;
  const back = b.exact && b.shape ? hitShape(b, eu, ey, ev, -du, -dy, -dv, most) : hitBox(b, eu, ey, ev, -du, -dy, -dv, most);
  if (back < 0) return -1;
  const thick = most - back;
  return thick > 0.004 ? thick : -1;
}

export function clearLine(au, ay, av, bu, by, bv, sight = false) {
  const du = bu - au;
  const dy = by - ay;
  const dv = bv - av;
  const d = Math.sqrt(du * du + dy * dy + dv * dv);
  if (d < 0.01) return true;
  return (sight ? castSight(au, ay, av, du / d, dy / d, dv / d, d) : castRay(au, ay, av, du / d, dy / d, dv / d, d)) >= d - 0.25;
}

let cost;
let parent;
let seen;
let done;
let heap;
let rank;
let size = 0;
let search = 0;

function frame() {
  const { edge } = battle;
  CELL = edge ? 1 : 2;
  ROOM = edge ? 0.4 : 0.55;
  U0 = edge ? -edge.u - 1 : FIELD.u0;
  V0 = edge ? -edge.v - 1 : FIELD.v0;
  W = Math.ceil((-U0 * 2) / CELL);
  H = Math.ceil((-V0 * 2) / CELL);
  const n = W * H;
  if (cost?.length === n) return;
  cost = new Float32Array(n);
  parent = new Int32Array(n);
  seen = new Uint32Array(n);
  done = new Uint32Array(n);
  heap = new Int32Array(n);
  rank = new Float32Array(n);
  search = 0;
}

function pushHeap(k) {
  let i = size++;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (rank[heap[p]] <= rank[k]) break;
    heap[i] = heap[p];
    i = p;
  }
  heap[i] = k;
}

function popHeap() {
  const top = heap[0];
  const k = heap[--size];
  let i = 0;
  while (true) {
    let c = i * 2 + 1;
    if (c >= size) break;
    if (c + 1 < size && rank[heap[c + 1]] < rank[heap[c]]) c += 1;
    if (rank[heap[c]] >= rank[k]) break;
    heap[i] = heap[c];
    i = c;
  }
  heap[i] = k;
  return top;
}

function openCell(u, v, grid = nav.blocked) {
  const ci = Math.floor((u - U0) / CELL);
  const cj = Math.floor((v - V0) / CELL);
  for (let r = 0; r < 12; r++) {
    let best = -1;
    let bestD = Infinity;
    for (let j = cj - r; j <= cj + r; j++) {
      for (let i = ci - r; i <= ci + r; i++) {
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || i < 0 || j < 0 || i >= W || j >= H || grid[j * W + i]) continue;
        const d = (U0 + (i + 0.5) * CELL - u) ** 2 + (V0 + (j + 0.5) * CELL - v) ** 2;
        if (d < bestD) {
          bestD = d;
          best = j * W + i;
        }
      }
    }
    if (best >= 0) return best;
  }
  return -1;
}

function walkable(au, av, bu, bv, grid) {
  const d = Math.hypot(bu - au, bv - av);
  const n = Math.ceil(d / (CELL * 0.4));
  for (let k = 1; k < n; k++) {
    const t = k / n;
    const i = Math.floor((au + (bu - au) * t - U0) / CELL);
    const j = Math.floor((av + (bv - av) * t - V0) / CELL);
    if (grid[j * W + i]) return false;
  }
  return true;
}

export function findPath(au, av, bu, bv, out, wander = 0, grid = nav.blocked) {
  out.length = 0;
  const start = openCell(au, av, grid);
  const goal = openCell(bu, bv, grid);
  const ease = grid === nav.blocked && battle.map.type === 'trench' ? nav.ease : null;
  const least = ease ? 0.78 : 1;
  if (start < 0 || goal < 0) return false;
  search += 1;
  size = 0;
  const gi = goal % W;
  const gj = (goal / W) | 0;
  const guess = (k) => {
    const dx = Math.abs((k % W) - gi);
    const dy = Math.abs(((k / W) | 0) - gj);
    return (dx > dy ? dx + 0.414 * dy : dy + 0.414 * dx) * least;
  };
  cost[start] = 0;
  parent[start] = -1;
  seen[start] = search;
  rank[start] = guess(start);
  pushHeap(start);
  let found = false;
  let steps = 0;
  while (size > 0 && steps++ < (CELL === 1 ? 60000 : 26000)) {
    const k = popHeap();
    if (done[k] === search) continue;
    done[k] = search;
    if (k === goal) {
      found = true;
      break;
    }
    const ki = k % W;
    const kj = (k / W) | 0;
    for (let oj = -1; oj <= 1; oj++) {
      for (let oi = -1; oi <= 1; oi++) {
        if (!oi && !oj) continue;
        const i = ki + oi;
        const j = kj + oj;
        if (i < 0 || j < 0 || i >= W || j >= H) continue;
        const n = j * W + i;
        if (grid[n] || done[n] === search) continue;
        if (oi && oj && (grid[kj * W + i] || grid[j * W + ki])) continue;
        const noise = wander ? wander * (((Math.imul(n ^ (wander * 7919), 2654435761) >>> 24) & 255) / 255) : 0;
        const c = cost[k] + (oi && oj ? 1.414 : 1) * (1 + noise) * (ease ? ease[n] : 1);
        if (seen[n] === search && c >= cost[n]) continue;
        seen[n] = search;
        cost[n] = c;
        parent[n] = k;
        rank[n] = c + guess(n);
        pushHeap(n);
      }
    }
  }
  if (!found) return false;
  const raw = [];
  for (let k = goal; k !== -1; k = parent[k]) raw.push(k);
  raw.reverse();
  let cu = au;
  let cv = av;
  let i = 0;
  while (i < raw.length) {
    let j = Math.min(raw.length - 1, i + (CELL === 1 ? 26 : 14));
    while (j > i) {
      const k = raw[j];
      if (walkable(cu, cv, U0 + ((k % W) + 0.5) * CELL, V0 + (((k / W) | 0) + 0.5) * CELL, grid)) break;
      j -= 1;
    }
    const k = raw[j];
    cu = U0 + ((k % W) + 0.5) * CELL;
    cv = V0 + (((k / W) | 0) + 0.5) * CELL;
    out.push(cu, cv);
    i = j + 1;
  }
  out.push(bu, bv);
  return true;
}

export function blockedAt(u, v) {
  const i = Math.floor((u - U0) / CELL);
  const j = Math.floor((v - V0) / CELL);
  return i < 0 || j < 0 || i >= W || j >= H || nav.blocked[j * W + i] === 1;
}

export function openSpot(u, v, out) {
  out.u = u;
  out.v = v;
  if (!blockedAt(u, v)) return out;
  const k = openCell(u, v);
  if (k < 0) return out;
  out.u = U0 + ((k % W) + 0.5) * CELL;
  out.v = V0 + (((k / W) | 0) + 0.5) * CELL;
  return out;
}

export function solidsNear(u, v, reach, visit) {
  const from = Math.ceil(reach / HASH);
  stamp += 1;
  for (let oj = -from; oj <= from; oj++) {
    for (let oi = -from; oi <= from; oi++) {
      const cell = cellAt(u + oi * HASH, v + oj * HASH);
      if (!cell) continue;
      for (let k = cell.length - 1; k >= 0; k--) {
        const b = cell[k];
        if (b.gone || b.stamp === stamp) continue;
        b.stamp = stamp;
        if (Math.abs(b.u - u) - b.hw - b.hd < reach && Math.abs(b.v - v) - b.hw - b.hd < reach) visit(b);
      }
    }
  }
}

export function markHeavy(u, v, reach) {
  for (let y = v - reach; y <= v + reach; y += CELL) {
    for (let x = u - reach; x <= u + reach; x += CELL) {
      const i = Math.floor((x - U0) / CELL);
      const j = Math.floor((y - V0) / CELL);
      if (i >= 0 && j >= 0 && i < W && j < H && Math.hypot(x - u, y - v) <= reach) nav.heavy[j * W + i] = 1;
    }
  }
}

export function heavyAt(u, v) {
  const i = Math.floor((u - U0) / CELL);
  const j = Math.floor((v - V0) / CELL);
  return i < 0 || j < 0 || i >= W || j >= H || nav.heavy[j * W + i] === 1;
}

export function treesNear(u, v, reach, visit) {
  const from = Math.ceil(reach / HASH);
  const seen = new Set();
  for (let oj = -from; oj <= from; oj++) {
    for (let oi = -from; oi <= from; oi++) {
      const cell = cellAt(u + oi * HASH, v + oj * HASH);
      if (!cell) continue;
      for (const b of cell) {
        if (b.type !== 'tree' || b.gone || b.veil || seen.has(b)) continue;
        seen.add(b);
        const d = Math.hypot(b.u - u, b.v - v);
        if (d <= reach) visit(b.tree, d);
      }
    }
  }
}

export function layTrunk(tree) {
  if (tree.laid || tree.solid.soft) return;
  tree.laid = true;
  const long = tree.size * (tree.kind === 2 ? 0.4 : 0.62);
  const tilt = tree.rest;
  const flat = Math.sin(tilt);
  const lift = Math.cos(tilt);
  const su = Math.sin(tree.yaw);
  const sv = Math.cos(tree.yaw);
  const span = long * flat;
  const stem = { u: tree.u, y: tree.y + flat * 0.25, v: tree.v, du: su * flat, dy: lift, dv: sv * flat, long, ra: tree.trunk * 1.05, rb: tree.trunk * 0.5 };
  const base = { r: Math.atan2(-sv, su), c: su, s: -sv, type: 'log', extra: true, tree };
  const whole = { ...base, u: tree.u + (su * span) / 2, v: tree.v + (sv * span) / 2, hw: span / 2 + 0.5, hd: tree.trunk + 0.3, h: 1, exact: true, stem };
  addSolid(whole);
  nav.extra.push(whole);
  const parts = Math.ceil(span / 2.4);
  for (let k = 0; k < parts; k++) {
    const t = (k + 0.5) / parts;
    const u = tree.u + su * span * t;
    const v = tree.v + sv * span * t;
    const r = stem.ra + (stem.rb - stem.ra) * t;
    const ground = groundAt(u, v);
    const middle = stem.y + lift * long * t - ground;
    if (middle + r < 0.1) continue;
    const b = { ...base, u, v, hw: span / parts / 2, hd: r, h: middle + r, low: middle - r > 0.3 ? middle - r : 0, body: true };
    addSolid(b);
    nav.extra.push(b);
  }
  for (let k = 0; k <= Math.ceil(long / 1.4); k++) {
    const i = Math.floor((tree.u + su * (0.5 + k * 1.4) - U0) / CELL);
    const j = Math.floor((tree.v + sv * (0.5 + k * 1.4) - V0) / CELL);
    if (i >= 0 && j >= 0 && i < W && j < H) nav.blocked[j * W + i] = 1;
  }
}
