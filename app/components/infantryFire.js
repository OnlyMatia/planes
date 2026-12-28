import { env } from './environment.js';
import { eyeOf, field, rand } from './infantry.js';
import { breakPane, burnCells, carvable, paneHit } from './infantryCarve.js';
import { paintAt } from './infantryDig.js';
import { harm } from './infantryFight.js';
import { battle } from './infantryMaps.js';
import { castRay, clearLine, groundAt, nav, ray, treesNear } from './infantryNav.js';
import { debris, fell, hurtProp, stuffOf } from './infantryNature.js';
import { cm, follows, mm, tell } from './netState.js';

export const FLAME_REACH = 15;
const MOST = 46;
const TREES = 22;
const TICK = 0.3;
const BURNS = { wood: 1, cloth: 1 };
export const LIFE = { tree: 21, ground: 8, prop: 9 };

export const blaze = { list: [], next: 1, tickAt: 0 };

export function resetFire() {
  blaze.list.length = 0;
  blaze.next = 1;
  blaze.tickAt = 0;
  for (const t of nav.trees) {
    t.heat = 0;
    t.fire = null;
    t.charred = 0;
  }
  for (const p of nav.props) p.flames = 0;
}

export function addFire(id, kind, ref, u, y, v, life, size, by = null, depth = 0) {
  const f = { id, kind, u, y, v, born: field.time, until: field.time + life, size, by, depth, tree: null, prop: null, spreadAt: field.time + (kind === 'tree' ? rand(4, 7) : rand(1.6, 3.2)), done: 0 };
  if (kind === 'tree') {
    f.tree = nav.trees[ref];
    f.tree.fire = f;
  } else if (kind === 'prop') {
    f.prop = nav.props[ref];
    f.prop.flames = (f.prop.flames || 0) + 1;
  }
  blaze.list.push(f);
  return f;
}

export function ignite(kind, ref, u, y, v, life, size, by, depth = 0) {
  if (follows() || field.over) return null;
  if (blaze.list.length >= MOST) {
    const old = blaze.list.find((f) => f.kind === 'ground');
    if (!old) return null;
    old.until = Math.min(old.until, field.time);
  }
  const f = addFire(blaze.next++, kind, ref, u, y, v, life, size, by, depth);
  tell('fire', f.id, kind, ref, cm(u), cm(y), cm(v), cm(life), cm(size));
  return f;
}

function burnTree(tree, by, depth = 0) {
  if (tree.fire || tree.charred || !tree.solid || tree.solid.gone) return;
  let burning = 0;
  for (const f of blaze.list) if (f.kind === 'tree') burning += 1;
  if (burning >= TREES) return;
  const soft = !!tree.solid.soft;
  ignite('tree', tree.id, tree.u, tree.y, tree.v, (soft ? 7 : LIFE.tree * rand(0.85, 1.2)) * (1 - 0.35 * env.rain), soft ? 0.8 : 1.2, by, depth);
}

export function heatTree(tree, amount, by) {
  if (follows()) return;
  tree.heat = (tree.heat || 0) + amount;
  if (tree.heat > (tree.solid?.soft ? 1 : 3 + tree.trunk * 7)) burnTree(tree, by);
}

const grassy = (u, v) => battle.map.type !== 'town' && !battle.map.arena && paintAt(u, v) > -0.2;

export function burnGround(u, v, by, life = 0, depth = 0) {
  for (const f of blaze.list) if (f.kind !== 'tree' && Math.hypot(f.u - u, f.v - v) < 1.25) {
    if (f.kind === 'ground' && depth === 0) f.until = Math.max(f.until, field.time + 2.5);
    return;
  }
  const green = grassy(u, v);
  ignite('ground', -1, u, groundAt(u, v) + 0.05, v, (life || (green ? LIFE.ground * rand(0.8, 1.25) : 3.5)) * (1 - 0.5 * env.rain), green ? 0.75 : 0.55, by, green ? depth : 9);
}

export function burnProp(p, u, y, v, by, depth = 0) {
  if (p.dead || !BURNS[stuffOf(p.type)] && !carvable(p)) return;
  if ((p.flames || 0) >= 5) return;
  for (const f of blaze.list) if (f.prop === p && Math.hypot(f.u - u, f.y - y, f.v - v) < 1) {
    if (depth === 0) f.until = Math.max(f.until, field.time + 3);
    return;
  }
  ignite('prop', p.id, u, y, v, LIFE.prop * rand(0.8, 1.2) * (1 - 0.4 * env.rain), 0.75, by, depth);
}

const spot = { u: 0, y: 0, v: 0 };

function eatProp(f) {
  const { prop } = f;
  if (prop.dead) {
    f.until = field.time;
    return;
  }
  if (carvable(prop)) {
    const next = burnCells(prop, f.u, f.y, f.v, 1.5, 26, f.by, spot);
    if (next < 0) f.until = Math.min(f.until, field.time + 1.2);
    else if (field.time > f.spreadAt && f.done < 2 && f.depth < 5 && next > 0) {
      f.spreadAt = field.time + rand(2, 3.5);
      f.done += 1;
      burnProp(prop, spot.u, spot.y, spot.v, f.by, f.depth + 1);
    }
    return;
  }
  hurtProp(prop, 32, 0.1, 0, f.by);
}

function spread(f) {
  const wet = 1 - 0.85 * env.rain;
  if (f.kind === 'tree') {
    f.spreadAt = field.time + rand(4, 8);
    f.done += 1;
    if (f.done > 2 || f.depth > 5) return;
    const near = [];
    treesNear(f.u, f.v, 9, (tree, d) => {
      if (!tree.fire && !tree.charred && d > 0.1) near.push([d, tree]);
    });
    near.sort((a, b) => a[0] - b[0]);
    for (const [, tree] of near.slice(0, 3)) if (Math.random() < 0.55 * wet) burnTree(tree, f.by, f.depth + 1);
    if (Math.random() < 0.6 * wet) burnGround(f.u + rand(-2.4, 2.4), f.v + rand(-2.4, 2.4), f.by, 0, f.depth + 1);
    return;
  }
  f.spreadAt = field.time + rand(1.6, 3.4);
  f.done += 1;
  if (f.done > 2 || f.depth > 3 || Math.random() > 0.45 * wet) return;
  const a = rand(0, Math.PI * 2);
  burnGround(f.u + Math.cos(a) * 1.5, f.v + Math.sin(a) * 1.5, f.by, 0, f.depth + 1);
  treesNear(f.u, f.v, 1.6, (tree) => heatTree(tree, 1.6, f.by));
}

const REACH = { tree: 1.9, ground: 1.15, prop: 1.5 };

export function heatAt(s) {
  let most = 0;
  for (const f of blaze.list) {
    const far = REACH[f.kind] * f.size + 0.35;
    const d = Math.hypot(f.u - s.u, f.v - s.v);
    if (d < far && s.y > f.y - 2.2 && s.y < f.y + 2) most = Math.max(most, 1 - 0.5 * (d / far));
  }
  return most;
}

function scorch() {
  for (const s of field.soldiers) {
    if (!s.alive || s.inside) continue;
    let heat = 0;
    let by = s.burnBy || null;
    for (const f of blaze.list) {
      const far = REACH[f.kind] * f.size + 0.35;
      const du = f.u - s.u;
      const dv = f.v - s.v;
      if (Math.abs(du) > far || Math.abs(dv) > far) continue;
      const d = Math.hypot(du, dv);
      if (d > far || s.y < f.y - 2.2 || s.y > f.y + 2) continue;
      if (1 - 0.5 * (d / far) > heat) {
        heat = 1 - 0.5 * (d / far);
        by = f.by;
      }
    }
    if (heat > 0) {
      s.burnUntil = field.time + 1.4;
      s.burnBy = by;
      harm(s, 13 * heat, by && by.team === s.team && by !== s && !by.player ? null : by, false, true);
    } else if (field.time < (s.burnUntil || 0)) harm(s, 4.5, by, false, true);
  }
}

export function updateFires() {
  const t = field.time;
  const { list } = blaze;
  for (let i = list.length - 1; i >= 0; i--) {
    const f = list[i];
    if (f.kind === 'tree') {
      const { tree } = f;
      tree.charred = Math.min(1, Math.max(tree.charred || 0.01, (t - f.born) / Math.max(1, (f.until - f.born) * 0.8)));
    }
    if (t < f.until && !(f.prop?.dead)) continue;
    list.splice(i, 1);
    if (f.prop) f.prop.flames -= 1;
    if (!f.tree) continue;
    f.tree.fire = null;
    f.tree.charred = 1;
    if (follows() || f.tree.solid.gone || Math.random() > (f.tree.solid.soft ? 0.5 : 0.22)) continue;
    debris('wood', f.u, f.y + 2, f.v, 10, 1);
    const a = rand(0, 6.28);
    fell(f.tree, Math.cos(a), Math.sin(a));
  }
  if (follows() || !list.length && !field.soldiers.some((s) => t < (s.burnUntil || 0))) return;
  if (blaze.tickAt > t + 1) blaze.tickAt = 0;
  if (t < blaze.tickAt) return;
  blaze.tickAt = t + TICK;
  field.how = 'flamer';
  for (const f of [...list]) {
    if (t >= f.until) continue;
    if (f.prop) eatProp(f);
    else if (t > f.spreadAt) spread(f);
  }
  scorch();
  field.how = '';
}

export function sprayFire(s, du, dy, dv, strength = 1) {
  const ey = eyeOf(s) - 0.12;
  let d = castRay(s.u, ey, s.v, du, dy, dv, FLAME_REACH);
  const seen = ray.solid;
  if (seen?.prop?.mold?.panes) {
    const id = paneHit(seen.prop, s.u + du * d, ey + dy * d, s.v + dv * d);
    if (id >= 0) breakPane(seen.prop, id, du, dv);
    d = castRay(s.u, ey, s.v, du, dy, dv, FLAME_REACH);
  }
  field.fx.streams.push({ s, du, dy, dv, d });
  tell('spray', s.id, mm(du), mm(dy), mm(dv), cm(d));
  if (follows()) return;
  const { solid } = ray;
  for (const o of field.soldiers) {
    if (o === s || !o.alive || o.inside) continue;
    const ru = o.u - s.u;
    const ry = o.y + 1 - 0.4 * o.crouch - ey;
    const rv = o.v - s.v;
    const along = ru * du + ry * dy + rv * dv;
    if (along < 0.2 || along > d + 0.6) continue;
    const off = Math.sqrt(Math.max(0, ru * ru + ry * ry + rv * rv - along * along));
    if (off > 0.55 + along * 0.1 || !clearLine(s.u, ey, s.v, o.u, o.y + 1.2, o.v)) continue;
    o.burnUntil = field.time + 2.6;
    o.burnBy = s;
    harm(o, 8.5 * strength * (1 - 0.4 * (along / FLAME_REACH)), s, false, true);
  }
  if (d >= FLAME_REACH - 0.05) return;
  const u = s.u + du * d;
  const y = ey + dy * d;
  const v = s.v + dv * d;
  if (solid?.type === 'tree') heatTree(solid.tree, 1.2 * strength, s);
  else if (solid?.prop) {
    solid.prop.heat = (solid.prop.heat || 0) + strength;
    if (solid.prop.heat > 3) burnProp(solid.prop, u, y, v, s);
    if (stuffOf(solid.type) === 'metal') hurtProp(solid.prop, 9 * strength, du, dv, s);
  } else if (!solid) burnGround(u, v, s);
  treesNear(u, v, 1.3, (tree) => {
    if (tree.solid.soft) heatTree(tree, strength, s);
  });
}
