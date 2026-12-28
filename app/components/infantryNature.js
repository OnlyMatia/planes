import { field, rand } from './infantry.js';
import { blastCells, carvable, hurtCell, shareLeft } from './infantryCarve.js';
import { harm } from './infantryFight.js';
import { resetHoles } from './infantryHoles.js';
import { PROPS } from './infantryLayout.js';
import { addExtra, groundAt, layTrunk, nav, reopen, treesNear } from './infantryNav.js';
import { follows, mm, tell } from './netState.js';

export const GUSTS = 6;
export const HOLES = 260;
export const nature = {
  gusts: Array.from({ length: GUSTS }, () => ({ u: 0, v: 0, power: 0, at: -100 })),
  next: 0,
  falling: [],
  collapsing: [],
  fires: [],
  holes: [],
  marked: 0,
};

const STUFF = { tent: 'cloth', crates: 'wood', chest: 'wood', log: 'wood', logpile: 'wood', cabin: 'wood', watchtower: 'metal', sandbags: 'dirt', dugout: 'dirt', rock: 'stone', boulder: 'stone', barrier: 'stone' };
const LASTS = {
  hay: 220, bench: 240, wire: 700, fence: 260, tent: 380, lamp: 1100, crates: 480, chest: 700, abatis: 600, log: 680, haystack: 640, planter: 760, barricade: 760, brokenwall: 1000,
  sandbags: 950, hedgehog: 2600, kiosk: 950, barrier: 1500, logpile: 1000, rubble: 1000, carwreck: 1900, jeep: 2100, van: 2400, bigtrunk: 1400, rock: 1700,
  truck: 3100, container: 3600, generator: 3300, bus: 3800, fountain: 2100, rubblepile: 2000, boulder: 3000, antenna: 2600, watchtower: 2400, cabin: 2800,
  tunnel: 5200, hangar: 9000,
  barn: 4200, ruin: 4600, shop: 5600, house: 5600, halfruin: 6000, dugout: 6500, pillbox: 7500, tallhouse: 7200, warehouse: 8000, tower: 8500, flats: 10500,
};
const RESIST = { wood: 1.35, cloth: 1.2, dirt: 0.6, metal: 0.1, stone: 0.34 };
export const BLOWN = { wood: 1.25, cloth: 1.4, dirt: 0.95, stone: 1, metal: 0.8, glass: 1 };
const TOPPLES = new Set(['watchtower', 'antenna', 'lamp', 'tower']);
const SINKS = new Set(['hangar', 'tunnel', 'house', 'tallhouse', 'flats', 'shop', 'warehouse', 'ruin', 'halfruin', 'barn', 'dugout', 'pillbox', 'cabin']);
const ENGINES = new Set(['truck', 'jeep', 'generator', 'van', 'bus', 'carwreck']);
const FORCE = {
  grenade: { power: 1, props: 2.4, blow: 560, whole: 1.25, trees: 2.6, gust: 0.8, shed: 9 },
  mine: { power: 1, props: 2.2, blow: 520, whole: 1.2, trees: 2.4, gust: 0.8, shed: 8 },
  rocket: { power: 2, props: 3.1, blow: 1450, whole: 1.9, trees: 3.8, gust: 1.1, shed: 12 },
  shell: { power: 2, props: 3.9, blow: 1900, whole: 1.7, trees: 4.4, gust: 1.3, shed: 14 },
  bomb: { power: 3, props: 6.5, blow: 3600, whole: 1.4, trees: 7.5, gust: 2.1, shed: 20 },
};
const NAMES = {
  watchtower: 'Watchtower', antenna: 'Radio tower', tower: 'Clock tower', lamp: 'Street lamp', house: 'House', tallhouse: 'House', flats: 'Apartment block', shop: 'Shop', warehouse: 'Warehouse', ruin: 'Ruin', halfruin: 'Ruin',
  hangar: 'Hangar', tunnel: 'Tunnel',
  barn: 'Barn', cabin: 'Cabin', dugout: 'Bunker', pillbox: 'Bunker', container: 'Container', truck: 'Truck', jeep: 'Jeep', van: 'Van', bus: 'Bus', carwreck: 'Car', generator: 'Generator', kiosk: 'Kiosk', fountain: 'Fountain',
  boulder: 'Boulder', rock: 'Rock', sandbags: 'Sandbags', barrier: 'Barrier', brokenwall: 'Wall', barricade: 'Barricade', crates: 'Crates', chest: 'Chest', tent: 'Tent', logpile: 'Logs', log: 'Log', bigtrunk: 'Log', abatis: 'Barricade', haystack: 'Haystack', hay: 'Hay', rubble: 'Rubble', rubblepile: 'Rubble', planter: 'Planter', bench: 'Bench', fence: 'Fence', hedgehog: 'Steel barrier', wire: 'Barbed wire',
};
export const BURST = 0.22;

export function resetNature() {
  for (const g of nature.gusts) g.at = -100;
  nature.falling.length = 0;
  nature.collapsing.length = 0;
  nature.fires.length = 0;
  nature.holes.length = 0;
  resetHoles();
  nature.marked += 1;
}

export function gust(u, v, power) {
  const g = nature.gusts[nature.next];
  nature.next = (nature.next + 1) % GUSTS;
  g.u = u;
  g.v = v;
  g.power = power;
  g.at = field.time;
}

export function debris(kind, u, y, v, count, power, nu = 0, nv = 0) {
  if (field.fx.debris.length < 90) field.fx.debris.push({ kind, u, y, v, count, power, nu, nv });
}

export function stuffOf(type) {
  return STUFF[type] || PROPS[type]?.stuff || 'metal';
}

export const lastingOf = (p) => LASTS[p.type] || 0;
export const nameOf = (p) => NAMES[p.type] || 'Object';
export const leftOf = (p) => p.dead ? 0 : p.mold ? shareLeft(p) : Math.max(0, Math.min(1, (p.hp ?? lastingOf(p)) / (lastingOf(p) || 1)));
export const styleOf = (p) => (TOPPLES.has(p.type) ? 'topple' : SINKS.has(p.type) && !p.crushed ? 'sink' : 'burst');

export function fallSpan(p) {
  const style = styleOf(p);
  const { h } = PROPS[p.type];
  return style === 'topple' ? 1.05 + h * 0.045 : style === 'sink' ? 0.9 + h * 0.11 : BURST;
}

export const PIECES = { wood: 'plank', cloth: 'leaf', dirt: 'dirt', metal: 'sheet', stone: 'brick' };

function pieces(p, u, y, v, count, power, du, dv) {
  const stuff = stuffOf(p.type);
  debris(PIECES[stuff], u, y, v, count, power, du, dv);
  debris(stuff, u, y, v, Math.ceil(count * 0.8), power, du, dv);
}

export function dust(u, y, v, size) {
  if (field.fx.puffs.length < 160) field.fx.puffs.push({ kind: 'dust', u, y, v, nu: 0, ny: 1, nv: 0, size });
}

export function burnProp(p) {
  if (follows() || p.burnt || p.dead) return;
  p.burnt = true;
  field.fx.wrecks.push(p);
  const y = groundAt(p.u, p.v);
  debris('metal', p.u, y + 1, p.v, 14, 1.5);
  nature.fires.push({ u: p.u, v: p.v, y: y + 0.9, until: field.time + 26, size: 1.4, prop: p });
  tell('burn', p.id);
}

export function breakProp(p, du, dv, power = 1.5, crushed = false) {
  if (p.dead || follows()) return;
  p.dead = true;
  p.hp = 0;
  p.crushed = crushed;
  p.fallAt = field.time;
  p.fallYaw = Math.atan2(du, dv);
  for (const b of p.solids) b.gone = true;
  reopen(p);
  field.fx.wrecks.push(p);
  const { w, d, h } = PROPS[p.type];
  const y = groundAt(p.u, p.v);
  const bulk = Math.min(30, 9 + w * d * Math.min(h, 5) * 0.16);
  const c = Math.cos(p.r);
  const s = Math.sin(p.r);
  const spots = w * d > 24 ? 6 : w > 3 ? 3 : 1;
  for (let i = 0; i < spots; i++) {
    const x = spots === 1 ? 0 : rand(-0.42, 0.42) * w;
    const z = spots === 1 ? 0 : rand(-0.42, 0.42) * d;
    const u = p.u + x * c + z * s;
    const v = p.v - x * s + z * c;
    pieces(p, u, y + Math.min(2.4, h * 0.45), v, Math.ceil(bulk / Math.sqrt(spots)), power, du, dv);
    dust(u, y + 0.4, v, Math.min(3.4, 0.7 + Math.sqrt(w * d) * 0.22));
  }
  field.fx.cracks.push({ u: p.u, y: y + 1, v: p.v, size: Math.min(1, (w * d * h) / 500) });
  if (styleOf(p) !== 'burst') nature.collapsing.push(p);
  if (styleOf(p) === 'sink') for (const [k, high] of [[0.4, 0.2], [0.28, 0.33]]) addExtra({ u: p.u, v: p.v, r: p.r, c, s, hw: w * k, hd: d * k, h: high, type: 'rubble', extra: true, bit: true });
  for (const f of nature.fires) if (f.prop === p) f.until = Math.min(f.until, field.time + 0.4);
  tell('break', p.id, mm(du), mm(dv), power, crushed ? 1 : 0);
}

export function hurtProp(p, amount, du, dv, by = null, power = 1.4, at = null) {
  if (at && carvable(p)) {
    hurtCell(p, amount, du, dv, by, at);
    return;
  }
  const lasts = lastingOf(p);
  if (p.dead || !lasts || amount <= 0 || (p.type === 'fuel' && p.zone)) return;
  if (by === field.me && by) field.struck = { prop: p, at: field.time };
  const before = leftOf(p);
  if (!follows() || p.hp === undefined || p.hp - amount > 1) p.hp = (p.hp ?? lasts) - amount;
  if (follows()) return;
  if (p.hp <= 0) {
    breakProp(p, du, dv, power);
    return;
  }
  const now = leftOf(p);
  if (ENGINES.has(p.type) && now < 0.4) burnProp(p);
  if (Math.floor(before * 8) === Math.floor(now * 8)) return;
  wear(p);
  tell('worn', p.id, mm(now));
}

export function wear(p, left) {
  if (left !== undefined) p.hp = left * lastingOf(p);
  field.fx.wrecks.push(p);
  const { h } = PROPS[p.type];
  const y = groundAt(p.u, p.v) + Math.min(3, h * 0.6);
  debris(stuffOf(p.type), p.u + rand(-1, 1), y, p.v + rand(-1, 1), 6, 0.9);
}

export function chipProp(p, damage, by, du, dv, at) {
  hurtProp(p, damage * (RESIST[stuffOf(p.type)] || 0.5) * (by?.player ? 1 : 0.12), du, dv, by, 1.4, at);
}

export function fell(tree, du, dv, wait = 0) {
  if (!tree.solid || tree.solid.gone || follows()) return;
  tree.solid.gone = true;
  tree.yaw = Math.atan2(du, dv);
  tree.fallAt = field.time + wait;
  const reach = Math.min(12, tree.size * 0.6);
  const rise = groundAt(tree.u + Math.sin(tree.yaw) * reach, tree.v + Math.cos(tree.yaw) * reach) - groundAt(tree.u, tree.v);
  tree.rest = Math.min(1.95, Math.max(1.05, Math.PI / 2 - Math.atan2(rise, reach) - 0.03));
  if (!tree.solid.soft) nature.falling.push(tree);
  if (nature.holes.some((h) => h.tree === tree)) {
    nature.holes = nature.holes.filter((h) => h.tree !== tree);
    nature.marked += 1;
  }
  field.fx.fell.push(tree);
  tell('fell', tree.id, mm(tree.yaw), mm(wait));
}

export function squash(tree) {
  if (tree.squash || follows()) return;
  tree.squash = 1;
  for (const o of nav.extra) if (o.tree === tree) o.gone = true;
  const du = Math.sin(tree.yaw);
  const dv = Math.cos(tree.yaw);
  for (let k = 0.08; k < 0.7; k += 0.13) {
    const u = tree.u + du * tree.size * k;
    const v = tree.v + dv * tree.size * k;
    const y = groundAt(u, v) + 0.3;
    debris('plank', u, y, v, 4, 1);
    debris('wood', u, y, v, 5, 1);
    if (k > 0.3) debris('leaf', u, y + 0.4, v, 7, 1);
  }
  tell('squash', tree.id);
}

export function markTree(tree, u, y, v, nu, nv, own) {
  if (tree.solid.soft || tree.solid.gone) return;
  nature.holes.push({ tree, height: y - tree.y, angle: Math.atan2(nu, nv), size: own ? rand(0.85, 1.25) : rand(0.6, 0.9) });
  if (nature.holes.length > HOLES) nature.holes.shift();
  nature.marked += 1;
}

export function woundTree(tree, damage, u, y, v, du, dv, own, nu = u - tree.u, nv = v - tree.v) {
  if (!tree.solid || tree.solid.gone) return;
  markTree(tree, u, y, v, nu, nv, own);
  debris('wood', u, y, v, own ? 4 : 2, 0.7, -du, -dv);
  if (own && Math.random() < 0.35) debris('leaf', tree.u, tree.y + Math.min(7, tree.size * 0.45), tree.v, 2, 0.4);
  if (follows()) return;
  tree.harm += own ? damage : damage * 0.22;
  const strength = 27 * (20 + Math.max(0, tree.trunk - 0.15) * 210);
  if (tree.harm < strength) return;
  debris('wood', u, y, v, 16, 1.4, du, dv);
  fell(tree, du + rand(-0.4, 0.4), dv + rand(-0.4, 0.4));
}

function gapTo(p, u, v) {
  let gap = Infinity;
  for (const b of p.solids) {
    if (b.exact) continue;
    const du = u - b.u;
    const dv = v - b.v;
    gap = Math.min(gap, Math.hypot(Math.max(Math.abs(du * b.c - dv * b.s) - b.hw, 0), Math.max(Math.abs(du * b.s + dv * b.c) - b.hd, 0)));
  }
  return gap;
}

export function shakeWoods(kind, u, y, v, by = null, real = true) {
  const f = FORCE[kind];
  gust(u, v, f.gust);
  debris('dirt', u, y, v, kind === 'bomb' ? 34 : 16, kind === 'bomb' ? 2 : 1.2);
  if (real) {
    treesNear(u, v, f.shed, (tree, d) => {
      const near = tree.solid.soft ? f.trees * 1.4 : tree.trunk > 0.32 ? f.trees * 0.72 : f.trees;
      if (d < near) {
        debris('wood', tree.u, y + 0.8, tree.v, tree.solid.soft ? 3 : 10, 1.3, tree.u - u, tree.v - v);
        debris('leaf', tree.u, y + 2.4, tree.v, 10, 1.6, tree.u - u, tree.v - v);
        fell(tree, tree.u - u, tree.v - v, d * 0.02);
        return;
      }
      if (!tree.solid.soft) {
        tree.harm += 900 * f.power * (1 - d / f.shed);
        if (Math.random() < 0.6) debris('leaf', tree.u, tree.y + Math.min(8, tree.size * 0.5), tree.v, 5, 0.7, tree.u - u, tree.v - v);
      }
    });
    const share = by && !by.player ? 0.4 : 1;
    for (const p of nav.props) {
      if (p.dead || Math.abs(p.u - u) > f.props + 13 || Math.abs(p.v - v) > f.props + 13) continue;
      const gap = gapTo(p, u, v);
      if (gap <= f.props * (p.mold ? 2 : 1) && carvable(p)) blastCells(p, u, y + 0.2, v, f.props, f.blow * share, by);
      else if (gap <= f.props) hurtProp(p, f.blow * f.whole * BLOWN[stuffOf(p.type)] * share * (1 - 0.6 * (gap / f.props) ** 1.5), p.u - u || 0.1, p.v - v, by, 1.4 + f.power * 0.3);
    }
  }
  if (kind !== 'grenade') nature.fires.push({ u, v, y: groundAt(u, v) + 0.1, until: field.time + (kind === 'bomb' ? 12 : 6), size: kind === 'bomb' ? 1 : 0.6 });
  while (nature.fires.length > 9) nature.fires.shift();
}

function landTower(p) {
  const { h, w } = PROPS[p.type];
  const du = Math.sin(p.fallYaw);
  const dv = Math.cos(p.fallYaw);
  const wide = Math.max(0.6, Math.min(w, 7) * 0.45);
  for (let s = 1; s < h; s += Math.max(1.6, h / 9)) {
    const u = p.u + du * s;
    const v = p.v + dv * s;
    const y = groundAt(u, v) + 0.6;
    pieces(p, u, y, v, h > 15 ? 12 : 6, 1.5, du, dv);
    dust(u, y, v, h > 15 ? 2.6 : 1.3);
  }
  field.fx.thuds.push({ u: p.u + du * h * 0.5, v: p.v + dv * h * 0.5, y: groundAt(p.u, p.v) + 1, size: Math.min(0.4, h * 0.02) });
  if (h > 6 && !follows()) {
    for (const s of field.soldiers) {
      if (!s.alive || s.inside) continue;
      const along = (s.u - p.u) * du + (s.v - p.v) * dv;
      if (along > 0.5 && along < h && Math.abs((s.u - p.u) * dv - (s.v - p.v) * du) < wide) harm(s, 95, null);
    }
    if (h > 8) {
      for (const q of nav.props) {
        if (q.dead || q === p || !q.solids.length) continue;
        const along = (q.u - p.u) * du + (q.v - p.v) * dv;
        if (along > 0 && along < h + 2 && Math.abs((q.u - p.u) * dv - (q.v - p.v) * du) < wide + PROPS[q.type].d * 0.4) hurtProp(q, 1500, du, dv);
      }
    }
  }
  tremble(p.u + du * h * 0.5, p.v + dv * h * 0.5, 26 + h, 0.9);
}

function tremble(u, v, reach, power) {
  const d = Math.hypot(field.me.u - u, field.me.v - v);
  if (d < reach) field.shake = Math.max(field.shake || 0, (1 - d / reach) * power);
}

function settleHouse(p) {
  const { w, d } = PROPS[p.type];
  addExtra({ u: p.u, v: p.v, r: p.r, c: Math.cos(p.r), s: Math.sin(p.r), hw: w * 0.36, hd: d * 0.36, h: 0.24, type: 'rubble', extra: true, heap: true });
  field.fx.thuds.push({ u: p.u, v: p.v, y: groundAt(p.u, p.v) + 1, size: 0.4 });
  tremble(p.u, p.v, 40, 0.8);
}

function crumble(p, t) {
  const { w, d, h } = PROPS[p.type];
  const span = fallSpan(p);
  const age = t - p.fallAt;
  if (styleOf(p) === 'sink' && age < span && t > (p.puffAt || 0)) {
    p.puffAt = t + 0.11;
    const c = Math.cos(p.r);
    const s = Math.sin(p.r);
    for (let i = 0; i < 3; i++) {
      const a = rand(0, Math.PI * 2);
      const x = Math.max(-1, Math.min(1, Math.cos(a) * 1.5)) * w * 0.5;
      const z = Math.max(-1, Math.min(1, Math.sin(a) * 1.5)) * d * 0.5;
      const u = p.u + x * c + z * s;
      const v = p.v - x * s + z * c;
      const y = groundAt(u, v);
      dust(u, y + rand(0.3, 1.2), v, rand(1.8, 3.2));
      debris('brick', u, y + rand(0.5, Math.max(1, h * (1 - age / span) * 0.8)), v, 4, 0.9, x * c + z * s, -x * s + z * c);
    }
    tremble(p.u, p.v, 34, 0.35);
  }
  if (age < span) return false;
  if (styleOf(p) === 'topple') landTower(p);
  else settleHouse(p);
  return true;
}

export function updateNature() {
  const t = field.time;
  for (let i = nature.collapsing.length - 1; i >= 0; i--) {
    const p = nature.collapsing[i];
    if (crumble(p, t)) nature.collapsing.splice(nature.collapsing.indexOf(p), 1);
  }
  for (let i = nature.falling.length - 1; i >= 0; i--) {
    const tree = nature.falling[i];
    if (t - tree.fallAt < 1.75) continue;
    nature.falling.splice(i, 1);
    const k = field.tank;
    const du = Math.sin(tree.yaw);
    const dv = Math.cos(tree.yaw);
    if (k && !k.dead) {
      const s = Math.min(tree.size * 0.8, Math.max(0, (k.u - tree.u) * du + (k.v - tree.v) * dv));
      if (Math.hypot(k.u - tree.u - du * s, k.v - tree.v - dv * s) < 2.6) squash(tree);
    }
    if (!tree.squash) layTrunk(tree);
    for (const q of [0.25, 0.5, 0.72]) {
      const u = tree.u + du * tree.size * q;
      const v = tree.v + dv * tree.size * q;
      const y = groundAt(u, v) + 0.3;
      debris('leaf', u, y + 0.5, v, 8, 0.9);
      debris('dirt', u, y, v, 4, 0.5);
    }
    gust(tree.u + du * tree.size * 0.5, tree.v + dv * tree.size * 0.5, 0.5);
    field.fx.thuds.push({ u: tree.u + du * 4, v: tree.v + dv * 4, y: tree.y + 1, size: tree.trunk });
    tremble(tree.u, tree.v, 26, 0.5);
  }
  for (let i = nature.fires.length - 1; i >= 0; i--) if (t > nature.fires[i].until) nature.fires.splice(i, 1);
}
