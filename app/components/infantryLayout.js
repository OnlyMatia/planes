import { ARENA_PROPS } from './arenaModel.js';
import { FIELD_PROPS } from './fieldModels.js';
import { HOUSE_PROPS } from './houseModels.js';
import { planArena } from './infantryArena.js';
import { planYard } from './infantryYard.js';
import { carveTrenches, clearDig, depthAt, finishDig, levelPad, paintAt, paintBox, paintLine, sealGround, shellHole } from './infantryDig.js';
import { battle, FIELD, WOODS } from './infantryMaps.js';
import { clearRoad, onRoad, paintRoad, planRoad, roadDistance } from './infantryRoad.js';
import { SITE, toWorld } from './infantrySite.js';
import { terrainHeight } from './terrain.js';
import { TOWN_PROPS } from './townModel.js';
import { YARD_PROPS } from './yardModel.js';

const PROPS = {
  sandbags: { w: 3.3, d: 0.95, h: 1.12, cover: 'low' },
  barrier: { w: 3.6, d: 0.62, h: 0.96, cover: 'low' },
  crates: { w: 2.5, d: 1.5, h: 1.36, cover: 'low' },
  log: { w: 5.4, d: 0.9, h: 0.92, cover: 'low' },
  logpile: { w: 4.6, d: 2.1, h: 1.3, cover: 'low' },
  rock: { w: 2.5, d: 1.8, h: 1.18, cover: 'low' },
  boulder: { w: 3.4, d: 2.7, h: 2.4, cover: 'tall' },
  hedgehog: { w: 1.1, d: 1.1, h: 1.05, cover: null },
  chest: { w: 1.1, d: 0.7, h: 0.7, cover: null },
  fuel: { w: 2.7, d: 1.7, h: 1.3, cover: 'low', stuff: 'metal' },
  tent: { w: 4.6, d: 3.6, h: 2.2, cover: null },
  dugout: { w: 11, d: 7.6, h: 2.6, cover: 'tall' },
  truck: { w: 8.4, d: 2.5, h: 3.1, cover: 'tall' },
  container: { w: 6.2, d: 2.5, h: 2.7, cover: 'tall' },
  jeep: { w: 4.1, d: 1.9, h: 1.75, cover: null },
  watchtower: { w: 7.2, d: 9.6, h: 9, cover: null },
  antenna: { w: 2.8, d: 2.8, h: 40, cover: null },
  generator: { w: 12.4, d: 5.8, h: 3, cover: 'tall' },
  ...FIELD_PROPS,
  ...TOWN_PROPS,
  ...HOUSE_PROPS,
  ...ARENA_PROPS,
  ...YARD_PROPS,
};

const SOLIDS = {
  sandbags: [[0, 0, 3.2, 0.9, 1.12]],
  barrier: [[0, 0, 3.6, 0.6, 0.96]],
  crates: [[0, 0, 2.5, 1.5, 1.36]],
  log: [[0, 0, 5.3, 0.78, 0.86]],
  logpile: [[0, 0, 4.6, 2, 1.28]],
  rock: [[0, 0, 2.2, 1.5, 1.08]],
  boulder: [[0, 0, 3, 2.3, 2.2]],
  hedgehog: [[0, 0, 1, 1, 0.9]],
  chest: [[0, 0, 1.05, 0.64, 0.62]],
  fuel: [[0, 0, 2.6, 1.6, 1.2]],
  tent: [[0, 0, 4.4, 3.4, 1.5], [0, 0, 4.4, 1.6, 2.2]],
  dugout: [[0, 0, 11, 7.6, 1.5], [0, 0, 9.4, 6, 2.6]],
  truck: [[0.1, 0, 8.4, 2.5, 3.1]],
  container: [[0, 0, 6.2, 2.5, 2.7]],
  jeep: [[0, 0, 4.1, 1.9, 1.75]],
  watchtower: [[0, 0, 5, 5, 1], [0, 0, 1, 1, 9], [0.8, 3.68, 5.5, 2.1, 9]],
  antenna: [[0, 0, 2.6, 2.6, 40]],
  generator: [[0, 0, 12.4, 5.8, 3]],
};
for (const [type, def] of Object.entries({ ...FIELD_PROPS, ...TOWN_PROPS, ...HOUSE_PROPS, ...ARENA_PROPS, ...YARD_PROPS })) SOLIDS[type] = def.solids;

const KITS = {
  camp: [['truck', -38, 12, 0.5], ['truck', 34, 8, -0.35], ['jeep', -18, 14, 1.2], ['tent', -28, -12, 0.3], ['tent', 30, -10, -0.4], ['crates', 10, 12, 0.4], ['crates', -10, -11, 0.1]],
  lookout: [['watchtower', -8, -8, 0.2], ['tent', 8, -14, 0.5], ['sandbags', -6, 12, 0.1], ['sandbags', 5, 14, -0.1], ['crates', -14, 2, 0.8], ['jeep', 16, -4, 2.1], ['hedgehog', 0, 22, 0.4], ['hedgehog', 14, 20, 1.1]],
  logging: [['cabin', 10, -10, 0.25], ['cabin', -14, -16, -0.35], ['logpile', 2, 12, 0.1], ['logpile', -10, 8, 0.3], ['logpile', 15, 10, -0.2], ['logpile', 21, -1, 1.3], ['truck', -3, -3, 1.1], ['log', 6, 22, 0.2], ['log', -12, 20, -0.3], ['log', -21, 0, 1.4]],
  supply: [['container', 8, -8, 0.3], ['container', -8, 6, 1.5], ['container', 2, -16, 0.35], ['tent', -14, -8, 0.2], ['tent', 13, 11, -0.5], ['crates', 0, 11, 0.2], ['crates', -3, -4, 0.7], ['crates', 15, 0, 1.2], ['truck', -20, 6, 0.2], ['sandbags', 6, 22, -0.2], ['sandbags', -8, 22, 0.1]],
  radio: [['antenna', 6, -8, 0], ['generator', 15, 4, 0.2], ['container', -10, -8, 0.1], ['container', -2, -17, 0.15], ['cabin', -14, 8, 1.5], ['sandbags', -4, 20, 0.1], ['sandbags', 8, 21, -0.1], ['crates', 0, 4, 0.4], ['tent', 20, -12, 0.4]],
  bunker: [['dugout', 0, -4, 0], ['sandbags', -10, 12, 0.15], ['sandbags', 10, 12, -0.15], ['sandbags', 0, 16, 0], ['hedgehog', -16, 20, 0.3], ['hedgehog', 16, 21, 1], ['hedgehog', 0, 24, 0.7], ['crates', -14, -6, 1.4], ['crates', 15, -5, 1.6], ['boulder', -24, 6, 0.5], ['boulder', 26, 4, 1.1]],
  pit: [['pillbox', 0, -8, 0], ['tent', -16, -14, 0.4], ['crates', 11, -12, 0.6], ['boulder', -20, 4, 0.7], ['sandbags', 14, 10, -0.2], ['sandbags', -12, 12, 0.2], ['log', 4, 20, 0.1], ['hedgehog', -4, 24, 0.5]],
  line: [['pillbox', 14, -12, 0], ['tent', -18, -14, 0.2], ['crates', -6, -11, 0.5], ['sandbags', -12, -5, 0], ['sandbags', 8, -4, 0], ['jeep', 24, -16, 0.9]],
  farm: [['barn', 0, -6, 0.1], ['haystack', 17, 6, 0.2], ['haystack', -18, -12, 1], ['hay', 9, 14, 0.4], ['hay', -8, 13, 1.1], ['hay', -13, 5, 0.2], ['hay', 20, -9, 0.7], ['fence', -20, 18, 0], ['fence', -15.8, 18, 0], ['fence', -11.6, 18, 0], ['fence', 12, 21, 0.05], ['fence', 16.2, 20.8, 0.05], ['jeep', -20, 2, 0.4], ['crates', 12, -14, 0.3]],
  pillboxes: [['pillbox', -13, 0, 0.1], ['pillbox', 14, -4, -0.1], ['sandbags', 0, 9, 0], ['sandbags', -4, -9, 0], ['crates', 3, -13, 0.4], ['tent', -8, -19, 0.2], ['hedgehog', -8, 22, 0.4], ['hedgehog', 0, 25, 1], ['hedgehog', 9, 22, 0.2]],
  command: [['dugout', 0, -10, 0], ['pillbox', -17, 4, 0.2], ['pillbox', 17, 3, -0.2], ['tent', -16, -16, 0.4], ['tent', 16, -17, -0.4], ['antenna', 9, -20, 0], ['sandbags', -5, 10, 0], ['sandbags', 5, 10, 0], ['crates', 0, 3, 0.7], ['hedgehog', -11, 24, 0.3], ['hedgehog', 0, 26, 0.8], ['hedgehog', 12, 24, 0.1]],
  gate: [['barricade', -3, 14, 0], ['barricade', 4, 12.5, 0.15], ['carwreck', -4, 3, 1.2], ['sandbags', 0, -6, 0], ['van', 4.5, -14, 0.3], ['hedgehog', 1, 23, 0.5], ['planter', -4, -12, 1.5]],
  market: [['fountain', 0, 0, 0], ['kiosk', -13, 10, 0.3], ['kiosk', 13, -11, -0.4], ['planter', 9, 9, 0.5], ['planter', -9, -9, 0.5], ['bench', 6, 0, 1.57], ['bench', -6, 0, -1.57], ['barricade', 0, 15, 0], ['sandbags', -14, -3, 1.4], ['sandbags', 14, 4, 1.6], ['crates', 2, -13, 0.3], ['carwreck', -4, 21, 0.5]],
  depot: [['bus', -9, 6, 0.15], ['bus', 8, -8, 1.45], ['van', 12, 9, 0.7], ['container', -13, -10, 0.2], ['barricade', 2, 15, 0.1], ['sandbags', -2, -14, 0], ['crates', -2, 2, 0.5], ['carwreck', 14, -1, 2]],
  clock: [['tower', 0, -8, 0], ['rubblepile', -11, 5, 0.4], ['planter', 9, 5, 0], ['planter', -4, 8, 0], ['bench', 5, 11, 0], ['brokenwall', -8, 15, 0.1], ['brokenwall', 9, 16, -0.1], ['sandbags', 13, -8, 1.5], ['carwreck', -14, -8, 1.1]],
  hall: [['fountain', 0, 8, 0], ['barricade', -6, 17, 0], ['barricade', 7, 18, 0.1], ['sandbags', -9, 3, 0.4], ['sandbags', 9, 3, -0.4], ['van', -13, -6, 0.2], ['crates', 5, -4, 0.2], ['hedgehog', 0, 25, 0.7], ['planter', 14, -4, 1.57]],
};

const SITS = new Set(['hangar', 'tunnel', 'cabin', 'dugout', 'container', 'truck', 'tent', 'generator', 'watchtower', 'logpile', 'antenna', 'jeep', 'pillbox', 'barn', 'haystack', 'bus', 'van', 'kiosk', 'fountain', 'tower', 'shop', 'warehouse', 'halfruin', 'ruin', 'house', 'tallhouse', 'flats']);
const layout = { trail: [], doors: 0 };

function rng(seed) {
  let s = seed >>> 0;
  return (a = 0, b = 1) => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return a + ((s >>> 8) / 16777216) * (b - a);
  };
}

function addSolids(list, type, u, v, r, prop) {
  const { thin } = PROPS[type];
  const c = Math.cos(r);
  const s = Math.sin(r);
  for (const [x, z, w, d, h, low] of SOLIDS[type] || []) {
    const solid = { u: u + x * c + z * s, v: v - x * s + z * c, r, c, s, hw: w / 2, hd: d / 2, h, type, prop };
    if (low) solid.low = low;
    if (thin) solid.thin = true;
    list.push(solid);
    prop.solids.push(solid);
  }
}

const TILE = 8;
const SPREAD = 5;
const maps = new WeakMap();
const tileOf = (u, v) => Math.floor(u / TILE) * 4096 + Math.floor(v / TILE);

function nearby(solids, u, v) {
  let map = maps.get(solids);
  if (!map) maps.set(solids, (map = { n: 0, tiles: new Map() }));
  for (; map.n < solids.length; map.n++) {
    const b = solids[map.n];
    const eu = Math.abs(b.c) * b.hw + Math.abs(b.s) * b.hd + SPREAD;
    const ev = Math.abs(b.s) * b.hw + Math.abs(b.c) * b.hd + SPREAD;
    for (let j = Math.floor((b.v - ev) / TILE); j <= Math.floor((b.v + ev) / TILE); j++) {
      for (let i = Math.floor((b.u - eu) / TILE); i <= Math.floor((b.u + eu) / TILE); i++) {
        const key = i * 4096 + j;
        if (map.tiles.has(key)) map.tiles.get(key).push(b);
        else map.tiles.set(key, [b]);
      }
    }
  }
  return map.tiles.get(tileOf(u, v)) || [];
}

function clearOf(solids, u, v, reach) {
  for (const b of reach > SPREAD ? solids : nearby(solids, u, v)) {
    const du = u - b.u;
    const dv = v - b.v;
    if (Math.abs(du) > 14 + reach || Math.abs(dv) > 14 + reach) continue;
    const a = Math.max(Math.abs(du * b.c - dv * b.s) - b.hw, 0);
    const d = Math.max(Math.abs(du * b.s + dv * b.c) - b.hd, 0);
    if (a * a + d * d < reach * reach) return false;
  }
  return true;
}

function trailPoint(k, t, out) {
  const a = battle.route[k - 1];
  const b = battle.route[k];
  const l = Math.hypot(b.u - a.u, b.v - a.v);
  const sway = Math.sin(t * Math.PI) * (battle.map.bend[k - 1] || 0) * battle.mirror;
  out.u = a.u + (b.u - a.u) * t + ((b.v - a.v) / l) * sway;
  out.v = a.v + (b.v - a.v) * t - ((b.u - a.u) / l) * sway;
  return out;
}

function layTrail() {
  layout.trail = [];
  for (let k = 1; k < battle.route.length; k++) for (let i = 0; i < 16; i++) layout.trail.push(trailPoint(k, i / 16, { u: 0, v: 0 }));
}

export function trailDistance(u, v) {
  let best = Infinity;
  const { trail } = layout;
  for (let i = 1; i < trail.length; i++) {
    const a = trail[i - 1];
    const b = trail[i];
    const du = b.u - a.u;
    const dv = b.v - a.v;
    const t = Math.min(1, Math.max(0, ((u - a.u) * du + (v - a.v) * dv) / (du * du + dv * dv)));
    best = Math.min(best, Math.hypot(u - a.u - du * t, v - a.v - dv * t));
  }
  return best;
}

export function clearing(u, v) {
  let open = Math.max(0, 1 - Math.hypot(u - battle.home.u, v - battle.home.v) / 26, 1 - Math.hypot(u - battle.far.u, v - battle.far.v) / 24);
  for (const s of battle.zones) open = Math.max(open, 1.25 - Math.hypot(u - s.u, v - s.v) / (s.radius * 0.86));
  return Math.min(1, Math.max(0, open * 2.2));
}

function noise(u, v) {
  const f = (x, y) => {
    const h = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return h - Math.floor(h);
  };
  const i = Math.floor(u);
  const j = Math.floor(v);
  const a = u - i;
  const b = v - j;
  const s = a * a * (3 - 2 * a);
  const t = b * b * (3 - 2 * b);
  return (f(i, j) * (1 - s) + f(i + 1, j) * s) * (1 - t) + (f(i, j + 1) * (1 - s) + f(i + 1, j + 1) * s) * t;
}

export const PINE = 0;
export const SPRUCE = 1;
export const BEECH = 2;
export const BIRCH = 3;
export const SAPLING = 4;
export const BUSH = 6;
const GRID = 5.7;
const CROWN = { [PINE]: [2.1, 0.5, 0.97], [BEECH]: [3.1, 0.42, 0.98], [BIRCH]: [1.7, 0.36, 0.96] };
const STEM = [[22, 0.3], [19, 0.26], [17, 0.32], [15, 0.15], [2.6, 0.036]];

function groveAt(u, v, type) {
  if (type === 'forest') return 0.64 + 0.7 * noise(u / 38 + 9, v / 38 + 3);
  const n = noise(u / 34 + battle.seed, v / 34 + 7);
  if (type === 'trench') return n > 0.7 ? 0.5 : 0.012 + 0.2 * smoothRise(Math.abs(u), 118, 158) * (n > 0.4 ? 1 : 0.2);
  return paintAt(u, v) < -0.2 ? 0 : Math.abs(u) > 128 || Math.abs(v) > 286 ? 0.34 : 0.07;
}

function smoothRise(x, a, b) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function plantTrees(solids, r) {
  const trees = [];
  const crowns = [];
  const { type } = battle.map;
  const wooded = type === 'forest';
  const edge = wooded ? WOODS : { u: FIELD.u1 + 4, v: FIELD.v1 + 4 };
  for (let v = -edge.v; v < edge.v; v += GRID) {
    for (let u = -edge.u; u < edge.u; u += GRID) {
      const x = u + r(0.1, 0.9) * GRID;
      const z = v + r(0.1, 0.9) * GRID;
      const pick = r();
      const tall = r();
      const yaw = r(0, Math.PI * 2);
      const seed = r();
      const outside = Math.abs(x) > FIELD.u1 || Math.abs(z) > FIELD.v1;
      if (battle.edge && Math.abs(x) < battle.edge.u + 20 && Math.abs(z) < battle.edge.v + 20) continue;
      const open = outside ? 0 : clearing(x, z);
      const dense = groveAt(x, z, type);
      if (pick > dense * (1 - open * 0.94) * (outside ? 1.35 : 1)) continue;
      const trail = outside ? 99 : trailDistance(x, z);
      if (Math.hypot(x - battle.parking.u, z - battle.parking.v) < 5.4) continue;
      if (trail < 2.6 || (!outside && Math.abs(depthAt(x, z)) > 0.05) || roadDistance(x, z, 9) < 3.9) continue;
      const grove = noise(x / 52 + 40, z / 52 + 17) + (seed - 0.5) * 0.5;
      const young = !outside && (tall < 0.1 || (open > 0.02 && tall < 0.4));
      const kind = young ? SAPLING : grove < 0.36 ? SPRUCE : grove < 0.62 ? PINE : grove < 0.9 ? BEECH : BIRCH;
      const size = [18 + tall * 8, 14 + tall * 10, 14 + tall * 7, 12 + tall * 6, 1.7 + seed * 2.1][kind];
      const wide = (size / STEM[kind][0]) * (0.86 + 0.36 * seed);
      const trunk = STEM[kind][1] * wide;
      if (!outside && !clearOf(solids, x, z, trunk + (young ? 0.9 : 1.5))) continue;
      const tree = { u: x, v: z, kind, size, wide, trunk, yaw, turn: yaw, seed, y: 0, harm: 0, rest: 1.53, fallAt: -1, solid: null };
      trees.push(tree);
      if (outside && (Math.abs(x) > FIELD.u1 + 12 || Math.abs(z) > FIELD.v1 + 12)) continue;
      const half = young ? size * 0.24 : trunk * 0.92;
      const c = Math.cos(yaw);
      const s = Math.sin(yaw);
      tree.solid = { u: x, v: z, r: yaw, c, s, hw: half, hd: half, h: young ? size * 0.86 : size * 0.8, type: 'tree', soft: young, tree };
      solids.push(tree.solid);
      const crown = CROWN[kind];
      if (crown) crowns.push({ u: x, v: z, r: yaw, c, s, hw: crown[0] * wide, hd: crown[0] * wide, h: size * crown[2], low: size * crown[1], type: 'tree', soft: true, veil: true, tree });
      if (kind === SPRUCE) solids.push({ u: x, v: z, r: yaw, c, s, hw: 1.9 * wide, hd: 1.9 * wide, h: size * 0.8, low: 1.3 * (size / 19) + 0.15, type: 'tree', soft: true, veil: true, tree });
    }
  }
  for (let i = 0; i < (wooded ? 1500 : type === 'trench' ? 700 : 260); i++) {
    const u = r(FIELD.u0 + 3, FIELD.u1 - 3);
    const v = r(FIELD.v0 + 3, FIELD.v1 - 3);
    const seed = r();
    const yaw = r(0, 6.28);
    if (battle.edge && Math.abs(u) < battle.edge.u + 14 && Math.abs(v) < battle.edge.v + 14) continue;
    if (noise(u / 21 + 70, v / 21 + 5) < 0.42 || clearing(u, v) > 0.3 || trailDistance(u, v) < 2.4 || roadDistance(u, v, 9) < 3.1 || Math.hypot(u - battle.parking.u, v - battle.parking.v) < 5 || Math.abs(depthAt(u, v)) > 0.05 || paintAt(u, v) < -0.2 || !clearOf(solids, u, v, 0.7)) continue;
    const size = 1.1 + seed * 0.9;
    const wide = 0.8 + seed * 0.5;
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const tree = { u, v, kind: BUSH, size, wide, trunk: 0.03, yaw, turn: yaw, seed, y: 0, harm: 0, rest: 1.53, fallAt: -1, solid: null };
    tree.solid = { u, v, r: yaw, c, s, hw: 0.62 * wide, hd: 0.62 * wide, h: size * 0.9, type: 'tree', soft: true, bush: true, tree };
    trees.push(tree);
    solids.push(tree.solid);
  }
  for (const c of crowns) solids.push(c);
  return trees;
}


function wallsApart(a, type, u, v, r, gap) {
  const size = PROPS[type];
  const b = { u, v, c: Math.cos(r), s: Math.sin(r), hw: size.w / 2 + gap, hd: size.d / 2 + gap };
  const p = { u: a.u, v: a.v, c: Math.cos(a.r), s: Math.sin(a.r), hw: PROPS[a.type].w / 2, hd: PROPS[a.type].d / 2 };
  const du = b.u - p.u;
  const dv = b.v - p.v;
  if (Math.hypot(du, dv) > Math.hypot(b.hw, b.hd) + Math.hypot(p.hw, p.hd)) return true;
  for (const [x, z] of [[p.c, -p.s], [p.s, p.c], [b.c, -b.s], [b.s, b.c]]) {
    const reach = (o) => o.hw * Math.abs(o.c * x - o.s * z) + o.hd * Math.abs(o.s * x + o.c * z);
    if (Math.abs(du * x + dv * z) > reach(p) + reach(b)) return true;
  }
  return false;
}

const spot = { x: 0, z: 0 };

export function naturalAt(u, v) {
  toWorld(u, v, spot);
  return terrainHeight(spot.x, spot.z);
}

class Planner {
  constructor(r) {
    this.r = r;
    this.solids = [];
    this.props = [];
    this.lines = [];
  }

  put(type, u, v, a) {
    const prop = { type, u, v, r: a, dead: false, solids: [] };
    this.props.push(prop);
    addSolids(this.solids, type, u, v, a, prop);
    if (SITS.has(type) || PROPS[type].h > 3.4) {
      const { w, d } = PROPS[type];
      levelPad(u, v, w / 2 + 0.3, d / 2 + 0.3, a, battle.map.type === 'forest' ? 3.4 : 2.2, this.level ?? naturalAt(u, v), naturalAt);
    }
    return prop;
  }

  inside(u, v) {
    return u > FIELD.u0 + 4 && u < FIELD.u1 - 4 && v > FIELD.v0 + 4 && v < FIELD.v1 - 4;
  }

  fits(type, u, v, a, gap) {
    if (!PROPS[type] || !this.inside(u, v) || onRoad(PROPS[type], u, v, a, gap)) return false;
    for (const p of this.props) if (Math.abs(p.u - u) < 24 && Math.abs(p.v - v) < 24 && !wallsApart(p, type, u, v, a, gap)) return false;
    return true;
  }

  place(type, u, v, a, room = 1.6) {
    if (!this.fits(type, u, v, a, room)) return null;
    return this.put(type, u, v, a);
  }

  kits() {
    const { zones, home, far, mirror } = battle;
    const set = (list, at, turn) => {
      for (const [type, x, z, a] of list) {
        if (!PROPS[type]) continue;
        this.place(type, at.u + x * mirror, at.v + z * turn, (turn < 0 ? Math.PI : 0) + a * mirror, 0.1);
      }
    };
    for (const z of zones) set(KITS[z.kit], z, 1);
    if (battle.mission.id === 'raid') {
      for (const z of battle.chain.slice(1, -1)) {
        for (let k = 0; k < 90; k++) {
          const a = this.r(0, 6.28);
          const d = this.r(1, 3 + k * 0.16);
          const prop = this.place('fuel', z.u + Math.sin(a) * d, z.v + Math.cos(a) * d, this.r(0, 6.28), 1);
          if (!prop) continue;
          prop.zone = z.id;
          break;
        }
      }
    }
    set(KITS.camp, home, 1);
    set(KITS.camp, far, -1);
  }

  lookouts() {
    for (const z of battle.zones) {
      const has = (type) => this.props.some((q) => q.type === type && Math.hypot(q.u - z.u, q.v - z.v) < z.radius + 6);
      for (const type of battle.map.type === 'town' ? ['watchtower'] : ['watchtower', 'cabin']) {
        if (has(type)) continue;
        for (let k = 0; k < 60; k++) {
          const a = this.r(0, 6.28);
          const d = z.radius * this.r(0.35, 0.95);
          if (this.place(type, z.u + Math.sin(a) * d, z.v + Math.cos(a) * d, this.r(-0.5, 0.5), 1.8)) break;
        }
      }
    }
  }

  chests(count) {
    const { r } = this;
    const { zones } = battle;
    for (const z of zones) {
      for (let k = 0, n = 0; k < 40 && n < 2; k++) {
        const a = r(0, 6.28);
        const d = z.radius * r(0.45, 1.05);
        if (this.open(z.u + Math.sin(a) * d, z.v + Math.cos(a) * d, 0.5) && this.place('chest', z.u + Math.sin(a) * d, z.v + Math.cos(a) * d, r(0, 6.28), 0.5)) n += 1;
      }
    }
    for (let k = 0, n = 0; k < 200 && n < count; k++) {
      const u = r(-125, 125);
      const v = r(-280, 270);
      if (this.open(u, v, 0.9) && this.place('chest', u, v, r(0, 6.28), 0.9)) n += 1;
    }
  }

  open(u, v, room) {
    return clearOf(this.solids, u, v, room) && Math.abs(depthAt(u, v)) < 0.1 && roadDistance(u, v, 9) > room + 2.4;
  }
}

function plantRoute(p, wild, built) {
  const { r } = p;
  const { route } = battle;
  const mark = { u: 0, v: 0 };
  for (let k = 1; k < route.length; k++) {
    const s = route[k];
    const from = route[k - 1];
    const heading = Math.atan2(from.u - s.u, from.v - s.v);
    if (s.radius) {
      for (let ring = 0; ring < 3; ring++) {
        const count = [4, 7, 9][ring];
        const reach = s.radius * [0.4, 0.74, 1.08][ring];
        for (let i = 0; i < count; i++) {
          const a = heading + ((i + 0.5) / count) * Math.PI * 2 + r(-0.25, 0.25);
          const d = reach * r(0.86, 1.14);
          p.place(ring === 2 ? wild() : built(), s.u + Math.sin(a) * d, s.v + Math.cos(a) * d, a + r(-0.35, 0.35), 1.2);
        }
      }
    }
    const steps = Math.floor(Math.hypot(s.u - from.u, s.v - from.v) / 12);
    for (let i = 1; i < steps; i++) {
      trailPoint(k, i / steps, mark);
      for (let j = 0; j < 7; j++) {
        const side = (j - 3) * 16 + r(-6, 6);
        if (Math.abs(side) < 3.6) continue;
        p.place(wild(), mark.u + Math.cos(heading) * side + r(-4, 4), mark.v - Math.sin(heading) * side + r(-4, 4), heading + r(-0.5, 0.5));
      }
    }
    if (battle.map.type !== 'forest') continue;
    for (const t of [0.34, 0.68]) {
      trailPoint(k, t, mark);
      if (Math.hypot(mark.u - from.u, mark.v - from.v) < 24 || Math.hypot(mark.u - s.u, mark.v - s.v) < 24) continue;
      const a = heading + r(-0.25, 0.25);
      const side = r(-2.5, 2.5);
      p.place(r() < 0.5 ? 'bigtrunk' : 'abatis', mark.u + Math.cos(a) * side, mark.v - Math.sin(a) * side, a, 0.3);
      for (const w of [-1, 1]) p.place(r() < 0.5 ? 'abatis' : 'bigtrunk', mark.u + Math.cos(a) * (side + w * r(12, 16)), mark.v - Math.sin(a) * (side + w * r(12, 16)), a + r(-0.3, 0.3), 0.6);
    }
  }
}

function planForest(p) {
  const { r } = p;
  p.kits();
  p.lookouts();
  planRoad(p, r, naturalAt);
  sealGround();
  plantRoute(
    p,
    () => {
      const k = r();
      return k < 0.4 ? 'log' : k < 0.74 ? 'rock' : k < 0.92 ? 'boulder' : 'bigtrunk';
    },
    () => {
      const k = r();
      return k < 0.52 ? 'sandbags' : k < 0.68 ? 'crates' : k < 0.8 ? 'log' : k < 0.9 ? 'abatis' : 'rock';
    },
  );
  paintLine(layout.trail, 0.7, 0.55, 1.1);
  paintRoad();
  for (let i = 0; i < 40; i++) {
    const u = r(-130, 130);
    const v = r(-290, 260);
    const size = r(1.6, 2.9);
    if (p.open(u, v, size + 1)) shellHole(u, v, size, size * 0.36);
  }
  p.chests(9);
}

function zigzag(r, u0, u1, v, sway = 3.4, step = 13) {
  const points = [];
  const n = Math.max(2, Math.round(Math.abs(u1 - u0) / step));
  for (let i = 0; i <= n; i++) points.push({ u: u0 + ((u1 - u0) * i) / n, v: v + (i % 2 ? sway : -sway) + r(-1.2, 1.2) });
  return points;
}

function planTrenches(p) {
  const { r } = p;
  const { zones, far } = battle;
  p.kits();
  p.lookouts();
  planRoad(p, r, naturalAt);
  sealGround();
  const near = (u, v, gap) => !clearOf(p.solids, u, v, gap) || roadDistance(u, v, 9) < 4.4;
  const lines = [];
  const add = (points, keep = 1.9) => {
    let run = [];
    const cut = () => {
      if (run.length > 1) lines.push({ points: run });
      run = [];
    };
    const fine = [points[0]];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      const n = Math.max(1, Math.round(Math.hypot(b.u - a.u, b.v - a.v) / 3.5));
      for (let k = 1; k <= n; k++) fine.push({ u: a.u + ((b.u - a.u) * k) / n, v: a.v + ((b.v - a.v) * k) / n });
    }
    for (const q of fine) {
      if (near(q.u, q.v, keep) || !p.inside(q.u, q.v)) cut();
      else run.push(q);
    }
    cut();
  };
  zones.forEach((z, k) => {
    const front = z.v + (z.kit === 'farm' ? 24 : 15);
    const wide = 92 + r(0, 34);
    add(zigzag(r, z.u - wide, z.u + wide, front));
    if (z.kit !== 'farm') add(zigzag(r, z.u - 44, z.u + 44, z.v - 24, 2.6));
    for (const side of [-1, 1]) {
      const u = z.u + side * r(22, 36);
      add([{ u, v: front + 2 }, { u: u + r(-5, 5), v: front - 12 }, { u: u + r(-6, 6), v: z.v - 26 }]);
    }
    const next = zones[k + 1] || far;
    const lane = z.u + (k % 2 ? 1 : -1) * r(48, 66);
    const end = next.v + (next.kit === 'farm' ? 25 : 16);
    const points = [];
    const n = 6;
    for (let i = 0; i <= n; i++) points.push({ u: lane + ((next.u - z.u) * i) / n + (i % 2 ? 4 : -4), v: front + ((end - front) * i) / n });
    add(points);
  });
  carveTrenches(lines);
  p.lines = lines;
  for (const z of zones) {
    for (const row of [14, 21]) {
      for (let u = z.u - 88; u < z.u + 88; u += 5.4) {
        if (r() < 0.24 || Math.abs(u - z.u) < 5) continue;
        const v = z.v + (z.kit === 'farm' ? 24 : 15) + row + r(-1, 1);
        if (p.open(u, v, 1.4)) p.place('wire', u, v, r(-0.12, 0.12), 0.1);
      }
    }
  }
  plantRoute(
    p,
    () => {
      const k = r();
      return k < 0.3 ? 'rock' : k < 0.52 ? 'hedgehog' : k < 0.72 ? 'hay' : k < 0.86 ? 'log' : 'abatis';
    },
    () => (r() < 0.7 ? 'sandbags' : r() < 0.5 ? 'crates' : 'barrier'),
  );
  for (let i = 0; i < 230; i++) {
    const u = r(-150, 150);
    const v = r(-300, 280);
    const size = r(1.5, 3.9);
    if (p.open(u, v, size + 0.8) && Math.abs(depthAt(u + size, v)) + Math.abs(depthAt(u - size, v)) + Math.abs(depthAt(u, v + size)) + Math.abs(depthAt(u, v - size)) < 0.3) shellHole(u, v, size, size * 0.34);
  }
  let boards = 0;
  let walls = 0;
  for (const { points } of lines) {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      const l = Math.hypot(b.u - a.u, b.v - a.v);
      const su = (b.u - a.u) / l;
      const sv = (b.v - a.v) / l;
      const turn = Math.atan2(-sv, su);
      const lined = noise(a.u / 17 + 3, a.v / 17) > 0.46;
      for (let d = 1; d < l; d += 2) {
        const u = a.u + su * d;
        const v = a.v + sv * d;
        if (depthAt(u, v) < 1.05) continue;
        if (lined && walls < 760) {
          for (const side of [-1, 1]) {
            const qu = u - sv * side * 1.06;
            const qv = v + su * side * 1.06;
            if (depthAt(qu, qv) < 0.5 || depthAt(qu - sv * side * 0.7, qv + su * side * 0.7) > 0.5) continue;
            p.props.push({ type: 'revet', u: qu, v: qv, r: side > 0 ? turn + Math.PI : turn, dead: false, solids: [], floor: [u, v] });
            walls += 1;
          }
        }
        if (boards < 420 && noise(u / 26 + 9, v / 26 + 40) > 0.42) {
          p.props.push({ type: 'duckboard', u, v, r: turn, dead: false, solids: [] });
          boards += 1;
        }
      }
    }
  }
  for (let i = 0; i < battle.map.zones.length; i++) paintLine([battle.route[i + 1], battle.route[i + 2]], 1.1, 0.5, 2);
  paintRoad();
  p.chests(9);
}

const STREETS_U = [-66, 0, 66];
const STREETS_V = [252, 190, 126, 62, -4, -64, -126, -190, -254];

function planTown(p) {
  const { r } = p;
  const { zones, home, far } = battle;
  for (const u of STREETS_U) paintBox(u - 6.5, u + 6.5, -300, 286, -1);
  for (const v of STREETS_V) paintBox(-132, 132, v - 5.5, v + 5.5, -1);
  for (const z of zones) paintBox(z.u - 25, z.u + 25, z.v - 25, z.v + 25, -0.7);
  for (const q of [home, far]) paintBox(q.u - 24, q.u + 24, q.v - 16, q.v + 16, -0.55);
  p.kits();
  p.lookouts();
  const us = [-132, ...STREETS_U, 132];
  const vs = [...STREETS_V];
  const big = ['house', 'tallhouse', 'flats', 'shop', 'ruin', 'halfruin', 'warehouse', 'house', 'shop', 'ruin', 'tallhouse', 'halfruin'];
  const clear = (type, u, v, a) => {
    const { w, d } = PROPS[type];
    const reach = Math.hypot(w, d) / 2;
    for (const z of [...zones, { ...home, radius: 20 }, { ...far, radius: 20 }]) if (Math.hypot(z.u - u, z.v - v) < z.radius * 0.72 + reach * 0.75) return false;
    const eu = (Math.abs(Math.cos(a)) * w + Math.abs(Math.sin(a)) * d) / 2;
    const ev = (Math.abs(Math.sin(a)) * w + Math.abs(Math.cos(a)) * d) / 2;
    for (const s of STREETS_U) if (Math.abs(u - s) < eu + 7) return false;
    for (const s of STREETS_V) if (Math.abs(v - s) < ev + 6) return false;
    return true;
  };
  for (let i = 1; i < us.length; i++) {
    for (let j = 1; j < vs.length; j++) {
      const u0 = us[i - 1] + 7;
      const u1 = us[i] - 7;
      const v1 = vs[j - 1] - 6;
      const v0 = vs[j] + 6;
      const mu = (u0 + u1) / 2;
      const mv = (v0 + v1) / 2;
      for (let k = 0; k < 26; k++) {
        const type = big[Math.floor(r(0, big.length - 0.001))];
        const { d, w } = PROPS[type];
        const side = Math.floor(r(0, 3.999));
        const a = [Math.PI / 2, -Math.PI / 2, 0, Math.PI][side];
        const u = side === 0 ? u1 - d / 2 - 0.3 : side === 1 ? u0 + d / 2 + 0.3 : r(u0 + w / 2, u1 - w / 2);
        const v = side === 2 ? v1 - d / 2 - 0.3 : side === 3 ? v0 + d / 2 + 0.3 : r(v0 + w / 2, v1 - w / 2);
        if (clear(type, u, v, a) && p.fits(type, u, v, a, 1.6)) p.put(type, u, v, a);
      }
      for (let k = 0; k < 5; k++) {
        const u = mu + r(-20, 20);
        const v = mv + r(-20, 20);
        const pick = r();
        p.place(pick < 0.3 ? 'rubblepile' : pick < 0.6 ? 'rubble' : pick < 0.8 ? 'brokenwall' : 'fence', u, v, r(0, 6.28), 1.2);
      }
    }
  }
  sealGround();
  const street = () => {
    const k = r();
    return k < 0.24 ? 'carwreck' : k < 0.42 ? 'rubble' : k < 0.56 ? 'barricade' : k < 0.68 ? 'sandbags' : k < 0.8 ? 'brokenwall' : k < 0.88 ? 'van' : k < 0.95 ? 'planter' : 'rubblepile';
  };
  for (const u of STREETS_U) for (let v = 276; v > -286; v -= r(11, 19)) p.place(street(), u + r(-4.6, 4.6), v, r(-0.4, 0.4) + (r() < 0.4 ? 1.57 : 0), 1.5);
  for (const v of STREETS_V) for (let u = -126; u < 128; u += r(13, 22)) p.place(street(), u, v + r(-3.4, 3.4), r(-0.4, 0.4) + (r() < 0.6 ? 1.57 : 0), 1.5);
  for (const u of STREETS_U) for (let v = 270; v > -280; v -= 31) p.place('lamp', u + (Math.round(v / 31) % 2 ? 6.2 : -6.2), v, u > 0 ? 1.57 : -1.57, 0.3);
  for (const z of zones) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 6.283 + r(-0.2, 0.2);
      const d = z.radius * (i % 2 ? 0.95 : 0.55) * r(0.86, 1.14);
      p.place(r() < 0.45 ? 'sandbags' : r() < 0.5 ? 'brokenwall' : 'crates', z.u + Math.sin(a) * d, z.v + Math.cos(a) * d, a + r(-0.3, 0.3), 1.1);
    }
  }
  for (let i = 0; i < 46; i++) {
    const u = r(-128, 128);
    const v = r(-290, 270);
    const size = r(1.2, 2.2);
    if (p.open(u, v, size + 0.6)) shellHole(u, v, size, size * 0.26);
  }
  p.chests(12);
}

function coverSpots(p, r, trees) {
  const covers = [];
  for (const prop of p.props) {
    const { w, d, cover } = PROPS[prop.type];
    if (!cover) continue;
    const c = Math.cos(prop.r);
    const s = Math.sin(prop.r);
    const tall = cover === 'tall';
    for (const side of [-1, 1]) {
      const spots = tall ? [-w / 2 + 0.35, w / 2 - 0.35] : w > 3 ? [-0.85, 0.85] : [0];
      for (const x of spots) {
        const z = side * (d / 2 + 0.62);
        covers.push({ u: prop.u + x * c + z * s, v: prop.v - x * s + z * c, nu: side * s, nv: side * c, tall, lean: tall ? Math.sign(x) * side : 0, taken: -1, prop });
      }
    }
  }
  for (const { points } of p.lines) {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      const l = Math.hypot(b.u - a.u, b.v - a.v);
      const su = (b.u - a.u) / l;
      const sv = (b.v - a.v) / l;
      for (const side of [-1, 1]) {
        const u = (a.u + b.u) / 2 - sv * side * 0.62;
        const v = (a.v + b.v) / 2 + su * side * 0.62;
        if (depthAt(u, v) < 1.02) continue;
        covers.push({ u, v, nu: sv * side, nv: -su * side, tall: false, lean: 0, taken: -1, pit: true });
      }
    }
  }
  for (const t of trees) {
    if (t.kind === SAPLING || t.kind === BUSH || t.trunk < 0.27 || !t.solid) continue;
    const a = r(-0.5, 0.5);
    for (const side of [-1, 1]) {
      const nu = Math.sin(a) * side;
      const nv = Math.cos(a) * side;
      const off = t.trunk + 0.46;
      covers.push({ u: t.u + nu * off, v: t.v + nv * off, nu, nv, tall: true, lean: t.seed < 0.5 ? 1 : -1, taken: -1, tree: t });
    }
  }
  return covers;
}

function park(p, r) {
  const { chain, mission } = battle;
  const last = chain.length - 2;
  const at = mission.id === 'survive' ? 1 : mission.id === 'defend' ? Math.max(1, last - 1) : Math.min(3, last);
  const a = chain[at - 1];
  const b = chain[at];
  const l = Math.hypot(b.u - a.u, b.v - a.v);
  const su = (b.u - a.u) / l;
  const sv = (b.v - a.v) / l;
  const best = { u: a.u + su * 20, v: a.v + sv * 20, yaw: Math.atan2(su, sv), room: 0 };
  for (let k = 0; k < 160; k++) {
    const along = r(0.12, 0.62) * l;
    const side = (k % 2 ? 1 : -1) * r(9, 26 + k * 0.2);
    const u = a.u + su * along - sv * side;
    const v = a.v + sv * along + su * side;
    if (!p.inside(u, v) || !clearOf(p.solids, u, v, 4.6)) continue;
    let flat = true;
    for (const [x, z] of [[0, 0], [3, 3], [-3, 3], [3, -3], [-3, -3]]) if (Math.abs(depthAt(u + x, v + z)) > 0.12) flat = false;
    if (!flat) continue;
    Object.assign(best, { u, v, yaw: Math.atan2(su, sv) + r(-0.5, 0.5) });
    break;
  }
  battle.parking = best;
}

export function planGround() {
  const r = rng(battle.seed * 7919 + 13);
  for (let i = 0; i < 9; i++) r();
  clearDig();
  clearRoad();
  layTrail();
  SITE.y = naturalAt(0, 0);
  const p = new Planner(r);
  const { type } = battle.map;
  if (battle.map.yard) planYard(p, naturalAt);
  else if (battle.map.arena) planArena(p);
  else if (type === 'trench') planTrenches(p);
  else if (type === 'town') planTown(p);
  else planForest(p);
  if (battle.map.arena) battle.parking = { u: 900, v: 900, yaw: 0 };
  else park(p, r);
  const trees = plantTrees(p.solids, r);
  const covers = coverSpots(p, r, trees);
  finishDig();
  return { solids: p.solids, props: p.props, covers, trees };
}

export { PROPS };
