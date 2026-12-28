import { builder, CLOTH, facade, FORMED, METAL, reveal, rng, RUBBLE, RUST, splitWall, STONE, WOOD } from './propKit.js';

const QUARTER = Math.PI / 2;
const LONG = 30;
const WIDE = 16;
const LOW = 2.7;
const RISE = 4.5;
const SKIN = 0.14;
const PARTS = 14;
const BAYS = 6;

const side = (x, turn) => ({ x, z: 0, turn, length: LONG, thick: SKIN, y1: LOW, holes: [{ x: turn > 0 ? 6 : -6, y: 0, w: 1.7, h: 2.25 }, { x: turn > 0 ? -7.5 : 7.5, y: 1.1, w: 2.2, h: 1 }] });
const SIDES = [side(WIDE / 2 - SKIN / 2, QUARTER), side(-WIDE / 2 + SKIN / 2, -QUARTER)];
const GATE = { w: 8.4, h: 4.6 };
const LOFT = { x: -6.1, w: 3.4, y: 2.95, z0: -14.7, z1: 5.2 };
const STAIR = { z0: 5.2, z1: 11.2, n: 14 };
const BOXES = [
  [5.9, -11.8, 2.6, 1.8, 1.3], [6.3, -11.9, 1.4, 1.3, 2.4], [5.8, 9.2, 2.4, 2.4, 1.2], [-1.9, -9.4, 2.2, 1.3, 1.15], [2.6, 10.4, 1.9, 1.3, 1.1], [-3.2, 3.4, 1.3, 2.2, 1.15], [6.6, 0.4, 1.5, 3.4, 1.05],
];
const CRAFT = [[0.6, 0, 1.5, 7.4, 2.1], [0.6, 1.5, 9.4, 1.6, 1.45]];

const arch = (i, inset = 0) => {
  const a = (i / PARTS) * Math.PI;
  return [Math.cos(a) * (WIDE / 2 - inset), LOW + Math.sin(a) * (RISE - inset)];
};
const roofAt = (x) => LOW + RISE * Math.sqrt(Math.max(0, 1 - (x / (WIDE / 2)) ** 2));

function panel(b, wall, out, inn) {
  const t = wall.thick / 2;
  b.at(wall.x, 0, wall.z, wall.turn, () => {
    facade(b, { length: wall.length, y1: wall.y1, holes: wall.holes, hex: out, kind: METAL, z: t, cols: [-10, -5, 0, 5, 10], shade: (x, y) => (y < 0.1 ? 0.72 : 1) });
    b.at(0, 0, 0, Math.PI, () => facade(b, { length: wall.length, y1: wall.y1, holes: wall.holes.map((h) => ({ ...h, x: -h.x })), hex: inn, kind: METAL, z: t, cols: [-10, -5, 0, 5, 10], shade: (x, y) => (y < 0.1 ? 0.5 : 0.72) }));
    for (const h of wall.holes) reveal(b, h, t, -t, '#4b5350', METAL, 0.8, h.y > 0.05);
  });
}

function crate(b, x, z, w, d, h, y = 0) {
  b.box(w, h, d, x, y + h / 2, z, '#8b6a42', WOOD, { skip: 'b' });
  for (const s of [-1, 1]) {
    b.box(w + 0.03, 0.09, d + 0.03, x, y + (s < 0 ? 0.045 : h - 0.045), z, '#5f4629', WOOD, { skip: s < 0 ? 'b' : '' });
    for (const q of [-1, 1]) b.box(0.09, h, 0.09, x + s * (w / 2 - 0.03), y + h / 2, z + q * (d / 2 - 0.03), '#5f4629', WOOD, { skip: 'tb' });
  }
}

function craft(b) {
  b.at(0.6, 0, 1.5, 0, () => {
    const rows = [[3.7, 0.3, 1.45], [3.3, 0.55, 1.45], [1.6, 0.66, 1.5], [-0.2, 0.6, 1.52], [-2.2, 0.36, 1.6], [-3.7, 0.16, 1.7]];
    const n = 12;
    for (let k = 0; k < rows.length - 1; k++) {
      for (let i = 0; i < n; i++) {
        const p = ([z, r, y], a) => [Math.cos(a) * r, y + Math.sin(a) * r * 1.08, z];
        const [a0, a1] = [(i / n) * Math.PI * 2, ((i + 1) / n) * Math.PI * 2];
        const up = Math.sin((a0 + a1) / 2);
        if (k === 2 && up > 0.6) continue;
        b.poly([p(rows[k], a0), p(rows[k + 1], a0), p(rows[k + 1], a1), p(rows[k], a1)].reverse(), k < 1 ? '#3c4244' : up < -0.4 ? '#b9b4a4' : '#a4482f', METAL);
      }
    }
    b.poly(Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 6.283) * 0.3, 1.45 + Math.sin((i / n) * 6.283) * 0.32, 3.7]), '#2c3133', METAL);
    for (const s of [-1, 1]) {
      b.box(4.3, 0.13, 1.35, s * 2.55, 1.26, 1.1, '#a4482f', METAL, { roll: s * 0.045 });
      b.box(1.3, 0.09, 0.62, s * 0.75, 1.74, -3.4, '#a4482f', METAL);
      b.bar([s * 0.35, 1.1, 1.5], [s * 1.05, 0.36, 1.5], 0.09, 0.09, '#4a5052', METAL);
      b.box(0.16, 0.62, 0.62, s * 1.08, 0.31, 1.5, '#1f2223', CLOTH);
      b.box(0.62, 0.62, 0.9, s * 3.2, 0.31, 1.1, '#7a6a48', WOOD);
    }
    b.box(0.08, 1.15, 0.85, 0, 2.3, -3.5, '#b9b4a4', METAL, { tilt: 0.16 });
    b.box(0.2, 2.1, 0.06, 0, 1.45, 3.82, '#5e4527', WOOD, { roll: 0.5 });
    b.box(0.62, 0.3, 0.06, 0, 2.18, 1.35, '#8fa7b3', METAL, { tilt: -0.5 });
  });
}

function stairs(b) {
  const { z0, z1, n } = STAIR;
  const step = (z1 - z0) / n;
  for (let i = 0; i < n; i++) {
    const y = (LOFT.y * (n - i)) / (n + 1);
    b.box(1.5, 0.07, step + 0.05, -7, y, z0 + step * (i + 0.5), '#59615d', RUST);
    b.box(1.5, LOFT.y / (n + 1), 0.03, -7, y - LOFT.y / (n + 1) / 2, z0 + step * (i + 1), '#4d5551', RUST);
  }
  for (const x of [-7.78, -6.22]) b.bar([x, LOFT.y - 0.05, z0], [x, 0.05, z1 + 0.1], 0.06, 0.24, '#3e4643', METAL);
  b.bar([-6.22, LOFT.y + 0.95, z0], [-6.22, 0.98, z1], 0.05, 0.05, '#c9992c', METAL);
}

function hangar() {
  const b = builder();
  const r = rng(4177);
  SIDES.forEach((w) => panel(b, w, '#7c8a86', '#8b958f'));
  const lost = new Set(['2:4', '2:5', '4:9', '1:10']);
  for (let k = 0; k < BAYS; k++) {
    const z0 = -LONG / 2 + (k * LONG) / BAYS;
    const z1 = z0 + LONG / BAYS;
    for (let i = 0; i < PARTS; i++) {
      if (lost.has(`${k}:${i}`)) continue;
      const [ax, ay] = arch(i);
      const [bx, by] = arch(i + 1);
      const [cx, cy] = arch(i, SKIN);
      const [dx, dy] = arch(i + 1, SKIN);
      const worn = r() < 0.22;
      b.poly([[ax, ay, z1], [ax, ay, z0], [bx, by, z0], [bx, by, z1]], worn ? '#84593f' : '#71807c', worn ? RUST : METAL);
      b.poly([[cx, cy, z0], [cx, cy, z1], [dx, dy, z1], [dx, dy, z0]], '#8a948e', METAL, 0.62);
      for (const [j, z, flip] of [[k - 1, z0, 0], [k + 1, z1, 1]]) {
        if (j >= 0 && j < BAYS && !lost.has(`${j}:${i}`)) continue;
        const f = [[ax, ay, z], [cx, cy, z], [dx, dy, z], [bx, by, z]];
        b.poly(flip ? f : f.reverse(), '#4b5350', METAL);
      }
    }
  }
  for (let k = 0; k <= BAYS; k++) {
    const z = Math.max(-LONG / 2 + 0.25, Math.min(LONG / 2 - 0.25, -LONG / 2 + (k * LONG) / BAYS));
    for (let i = 0; i < PARTS; i++) {
      const [ax, ay] = arch(i, 0.24);
      const [bx, by] = arch(i + 1, 0.24);
      b.bar([ax, ay, z], [bx, by, z], 0.16, 0.2, '#56605b', RUST, { skip: 'fk' });
    }
    for (const s of [-1, 1]) if (!(k === 4 && s > 0)) b.box(0.2, LOW, 0.2, s * (WIDE / 2 - 0.24), LOW / 2, z, '#56605b', RUST, { skip: 'tb' });
  }
  for (const s of [-1, 1]) {
    const cuts = [-8, -6.6, -5.4, -GATE.w / 2, -2.8, -1.4, 0, 1.4, 2.8, GATE.w / 2, 5.4, 6.6, 8];
    const face = (z, turn, hex, shade) => b.at(0, 0, z, turn, () => {
      for (let i = 0; i < cuts.length - 1; i++) {
        const [p, q] = [cuts[i], cuts[i + 1]];
        const low = Math.abs((p + q) / 2) < GATE.w / 2 ? GATE.h : 0;
        const edge = (x) => Math.max(low, roofAt(Math.min(7.95, Math.abs(x))));
        b.poly([[p, low, 0], [q, low, 0], [q, edge(q), 0], [p, edge(p), 0]], hex, METAL, shade);
      }
    });
    face(s * (LONG / 2), s > 0 ? 0 : Math.PI, '#74827e', 1);
    face(s * (LONG / 2 - SKIN), s > 0 ? Math.PI : 0, '#8b958f', 0.68);
    const [a, c] = s > 0 ? [LONG / 2, LONG / 2 - SKIN] : [-LONG / 2 + SKIN, -LONG / 2];
    reveal(b, { x: 0, y: 0, w: GATE.w, h: GATE.h }, a, c, '#c9992c', METAL, 0.9, false);
    b.box(WIDE - 0.6, 0.16, 0.14, 0, GATE.h + 0.16, s * (LONG / 2 + 0.1), '#3e4643', METAL);
    for (const q of [-1, 1]) {
      const at = q * (GATE.w / 2 + 1.55);
      b.at(at, 0.05, s * (LONG / 2 + 0.14), 0, () => {
        b.box(3, GATE.h + 0.04, 0.08, 0, GATE.h / 2, 0, q * s > 0 ? '#5d6e72' : '#6b7a74', RUST, { skip: 'b' });
        for (const y of [0.25, GATE.h / 2, GATE.h - 0.2]) b.box(3, 0.14, 0.05, 0, y, s * 0.06, '#47524f', METAL);
      });
    }
  }
  b.poly([[-WIDE / 2 + 0.1, 0.02, LONG / 2], [WIDE / 2 - 0.1, 0.02, LONG / 2], [WIDE / 2 - 0.1, 0.02, -LONG / 2], [-WIDE / 2 + 0.1, 0.02, -LONG / 2]], '#7b7a72', FORMED, 0.85);
  for (const x of [-3.4, 3.9]) b.poly([[x - 0.07, 0.028, LONG / 2], [x + 0.07, 0.028, LONG / 2], [x + 0.07, 0.028, -LONG / 2], [x - 0.07, 0.028, -LONG / 2]], '#b59a3c', FORMED, 0.85);
  b.box(LOFT.w, 0.12, LOFT.z1 - LOFT.z0, LOFT.x, LOFT.y - 0.06, (LOFT.z0 + LOFT.z1) / 2, '#6a5a41', WOOD);
  for (const z of [-14.3, -9.6, -4.8, 0, 4.9]) {
    b.box(0.16, LOFT.y - 0.12, 0.16, LOFT.x + LOFT.w / 2 - 0.12, (LOFT.y - 0.12) / 2, z, '#56605b', RUST, { skip: 'tb' });
    b.box(LOFT.w, 0.18, 0.12, LOFT.x, LOFT.y - 0.2, z, '#56605b', RUST);
  }
  const rail = LOFT.x + LOFT.w / 2 - 0.05;
  for (const y of [0.5, 1]) b.bar([rail, LOFT.y + y, LOFT.z0], [rail, LOFT.y + y, LOFT.z1], 0.05, 0.05, '#c9992c', METAL);
  for (let z = LOFT.z0; z <= LOFT.z1; z += 2.48) b.box(0.05, 1, 0.05, rail, LOFT.y + 0.5, z, '#c9992c', METAL);
  stairs(b);
  for (const [x, z, w, d, h] of BOXES) crate(b, x, z, w, d, h);
  crate(b, -6.9, -12.6, 1.5, 1.6, 1.1, LOFT.y);
  crate(b, -6.8, -4.2, 1.3, 1.9, 1, LOFT.y);
  craft(b);
  for (const [x, z] of [[4.4, -8.8], [5.1, -8.5], [4.8, -9.3], [-3.7, 12.7], [6.9, 12.4]]) {
    b.box(0.56, 0.86, 0.56, x, 0.43, z, '#3f5f7a', RUST, { turn: 0.4, skip: 'b' });
    b.box(0.4, 0.86, 0.4, x, 0.432, z, '#3f5f7a', RUST, { turn: 1.18, skip: 'b' });
  }
  return b.parts();
}

export const TUNNEL = { long: 12.6, wide: 2.3, inner: 1.55, high: 1.56, room: 1.33 };
const SLOTS = [-4.6, -1.5, 1.6, 4.7].map((x) => ({ x, y: 0.8, w: 0.62, h: 0.24 }));
const LINING = (TUNNEL.wide - TUNNEL.inner) / 2;
const TUBES = [1, -1].map((s) => ({ x: s * (TUNNEL.inner / 2 + LINING / 2), z: 0, turn: s * QUARTER, length: TUNNEL.long, thick: LINING, y1: TUNNEL.high, holes: SLOTS }));

function tunnel() {
  const b = builder();
  const r = rng(913);
  const { long, wide, inner, high, room } = TUNNEL;
  const cols = [-4.2, -2.1, 0, 2.1, 4.2];
  for (const w of TUBES) {
    const t = LINING / 2;
    b.at(w.x, 0, 0, w.turn, () => {
      facade(b, { length: long, y1: high, holes: SLOTS, hex: '#8f8b80', kind: FORMED, z: t, cols, shade: (x, y) => (y < 0.1 ? 0.7 : 1) });
      b.at(0, 0, 0, Math.PI, () => facade(b, { length: long, y1: room, holes: SLOTS.map((h) => ({ ...h, x: -h.x })), hex: '#837f75', kind: FORMED, z: t, cols, shade: () => 0.62 }));
      for (const h of SLOTS) reveal(b, h, t, -t, '#6f6b62', FORMED, 0.8);
    });
  }
  for (let i = 0; i < 6; i++) {
    const z0 = -long / 2 + (i * long) / 6;
    const z1 = z0 + long / 6;
    b.poly([[-wide / 2, high, z1], [wide / 2, high, z1], [wide / 2, high, z0], [-wide / 2, high, z0]], i % 2 ? '#98948a' : '#8c887d', FORMED);
    b.poly([[-inner / 2, room, z0], [inner / 2, room, z0], [inner / 2, room, z1], [-inner / 2, room, z1]], '#77736a', FORMED, 0.5);
    b.poly([[-inner / 2, 0.02, z1], [inner / 2, 0.02, z1], [inner / 2, 0.02, z0], [-inner / 2, 0.02, z0]], '#5b5347', FORMED, 0.6);
  }
  for (const s of [-1, 1]) {
    b.at(0, 0, (s * long) / 2, s > 0 ? 0 : Math.PI, () => {
      for (const q of [-1, 1]) b.poly([[(q * (inner + LINING)) / 2 - LINING / 2, 0, 0], [(q * (inner + LINING)) / 2 + LINING / 2, 0, 0], [(q * (inner + LINING)) / 2 + LINING / 2, high, 0], [(q * (inner + LINING)) / 2 - LINING / 2, high, 0]], '#a29d90', FORMED);
      b.poly([[-inner / 2, room, 0], [inner / 2, room, 0], [inner / 2, high, 0], [-inner / 2, high, 0]], '#a29d90', FORMED);
      b.box(inner + 0.3, 0.1, 0.04, 0, room + 0.08, 0.01, '#c9992c', METAL);
    });
  }
  for (let i = 0; i < 26; i++) {
    const s = r() < 0.5 ? -1 : 1;
    const size = r(0.16, 0.42);
    b.box(size * 1.4, size, size, s * (wide / 2 + r(0.02, 0.2)), size * 0.38, r(-long / 2 + 0.3, long / 2 - 0.3), r() < 0.5 ? '#7f7a6e' : '#6b665b', r() < 0.6 ? RUBBLE : STONE, { turn: r(0, 3), tilt: r(-0.3, 0.3) });
  }
  return b.parts();
}

const gate = (z) => [[-6.1, z, 3.8, SKIN + 0.12, 5.6], [6.1, z, 3.8, SKIN + 0.12, 5.6], [0, z, GATE.w, SKIN, 7.1, GATE.h]];
const HANGAR_SOLIDS = [
  ...SIDES.flatMap((w) => splitWall(w)),
  ...gate(LONG / 2 - SKIN / 2),
  ...gate(-LONG / 2 + SKIN / 2),
  ...[[7, 2.2, 5.4, LOW], [4.9, 2.4, 6.6, 4.4], [2, 3.4, 7.2, 5.6]].flatMap(([x, w, h, low]) => [1, -1].map((s) => [s * x, 0, w, LONG, h, low])),
  [LOFT.x, (LOFT.z0 + LOFT.z1) / 2, LOFT.w, LOFT.z1 - LOFT.z0, LOFT.y, LOFT.y - 0.2],
  [-7, (STAIR.z0 + STAIR.z1) / 2, 1.6, STAIR.z1 - STAIR.z0, LOFT.y * 0.6],
  ...BOXES,
  ...CRAFT,
];
const TUNNEL_SOLIDS = [...TUBES.map((w) => [w.x, 0, LINING, TUNNEL.long, TUNNEL.high]), [0, 0, TUNNEL.wide, TUNNEL.long, TUNNEL.high, TUNNEL.room]];

export const ARENA_PROPS = {
  hangar: { w: WIDE + 0.4, d: LONG + 0.6, h: LOW + RISE, cover: null, tough: 0, stuff: 'metal', solids: HANGAR_SOLIDS, build: hangar },
  tunnel: { w: TUNNEL.wide + 0.3, d: TUNNEL.long, h: TUNNEL.high, cover: 'low', tough: 0, stuff: 'stone', solids: TUNNEL_SOLIDS, build: tunnel },
};
