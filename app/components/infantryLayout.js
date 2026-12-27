import { PARKED, SCENERY, SURFACES, TARGETS, wallGap } from './baseLayout.js';

export const FIELD = { u0: -430, u1: 270, v0: -130, v1: 730 };
export const CAMP = { u: 96, v: 640 };

export const SECTORS = [
  { id: 'gate', name: 'Main gate', u: 96, v: 452, radius: 34, back: { u: 120, v: 330 } },
  { id: 'pool', name: 'Motor pool', u: 150, v: 184, radius: 32, back: { u: 60, v: 60 } },
  { id: 'hangars', name: 'Hangars', u: -120, v: 18, radius: 40, back: { u: -238, v: 30 } },
  { id: 'barracks', name: 'Barracks', u: -168, v: 206, radius: 38, back: { u: -330, v: 214 } },
  { id: 'bunker', name: 'Command bunker', u: 0, v: 166, radius: 34, back: { u: 0, v: 262 } },
];

const PROPS = {
  sandbags: { w: 3.3, d: 0.95, h: 1.12, cover: 'low' },
  barrier: { w: 3.6, d: 0.62, h: 0.96, cover: 'low' },
  crates: { w: 2.5, d: 1.5, h: 1.36, cover: 'low' },
  tallwall: { w: 3.1, d: 0.5, h: 2.7, cover: 'tall' },
  hedgehog: { w: 1.1, d: 1.1, h: 1.05, cover: null },
};

const SOLIDS = {
  hangar: [[-33.2, 0, 1.4, 52, 9], [33.2, 0, 1.4, 52, 9], [0, 26, 66, 1, 16], [-21, -26.3, 24.4, 1.4, 16], [25.2, -26.3, 16.4, 1.4, 16]],
  tower: [[0, 8, 35.4, 19.6, 7.8], [0, -8, 10.4, 10.4, 34]],
  radar: [[0, 0, 16, 16, 1.2], [0, 0, 6.6, 4.6, 5.4]],
  fuel: [[0, -31.6, 76, 0.9, 2], [0, 31.6, 76, 0.9, 2], [-37.6, 0, 0.9, 64, 2], [37.6, 0, 0.9, 64, 2], [-18, -15, 20, 20, 13], [-18, 15.5, 20, 20, 13], [21, -14, 22, 22, 11], [15, 17, 14, 14, 9.5], [5, -37, 9, 5, 3.7]],
  igloo: [[0, 4, 24, 30, 5.6], [0, -11, 21, 2, 6], [0, 3, 12, 20, 7.6]],
  barracks: [[0, 0, 48.2, 12.8, 9]],
  workshop: [[0, 0, 56.4, 23.4, 10]],
  bunker: [[0, 0, 72, 58, 1.2], [0, 0, 60, 46, 6], [0, 0, 50, 38, 13.5], [0, -26.5, 14, 9, 7.6]],
  gun: [[0, 7, 13, 1.4, 2.6], [0, -7, 5, 1.4, 2.6], [7, 0, 1.4, 11, 2.6], [-7, 0, 1.4, 11, 2.6], [0, 0, 5, 5, 3]],
  sam: [[0, 10.3, 20, 1.6, 2.4], [-10.3, 0, 1.6, 20, 2.4], [0, -10.3, 20, 1.6, 2.4], [10.3, 6.4, 1.6, 7, 2.4], [10.3, -6.4, 1.6, 7, 2.4], [0, 0, 6, 6, 3.6], [-6.4, -5.6, 4.4, 2.6, 3.3]],
  watertower: [[0, 0, 7.4, 7.4, 1.4], [0, 0, 1.2, 1.2, 17]],
  antenna: [[0, 0, 2.6, 2.6, 40]],
  generator: [[0, 0, 12.4, 5.8, 3]],
  gatehouse: [[0, 0, 7.2, 5.2, 3.5]],
  watchtower: [[0, 0, 5, 5, 1], [0, 0, 1, 1, 9]],
  truck: [[0.1, 0, 8.4, 2.5, 3.1]],
  tanker: [[0.1, 0, 8.4, 2.5, 3.1]],
  jeep: [[0, 0, 4.1, 1.9, 1.75]],
  container: [[0, 0, 6.2, 2.5, 2.7]],
  helicopter: [[0, 0.6, 2.6, 8.6, 3.9]],
  windsock: [[0, 0, 0.6, 0.6, 7]],
  jet: [[0, 0, 2.6, 15, 3.2], [0, -1.6, 9.5, 4, 2.9]],
  mast: [[0, 0, 1, 1, 24]],
  wall: [[0, 0, 10, 0.6, 3.5]],
  sandbags: [[0, 0, 3.2, 0.9, 1.12]],
  barrier: [[0, 0, 3.6, 0.6, 0.96]],
  crates: [[0, 0, 2.5, 1.5, 1.36]],
  tallwall: [[0, 0, 3.1, 0.5, 2.7]],
  hedgehog: [],
};

const TALL = new Set(['truck', 'tanker', 'container', 'tallwall']);

function rng(seed) {
  let s = seed >>> 0;
  return (a = 0, b = 1) => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return a + ((s >>> 8) / 16777216) * (b - a);
  };
}

function addSolids(list, type, u, v, r) {
  const shapes = SOLIDS[type];
  if (!shapes) return;
  const c = Math.cos(r);
  const s = Math.sin(r);
  for (const [x, z, w, d, h] of shapes) list.push({ u: u + x * c + z * s, v: v - x * s + z * c, r, c, s, hw: w / 2, hd: d / 2, h, type });
}

function structures() {
  const out = [];
  for (const t of TARGETS) if (t.outer === undefined) out.push([t.kind, t.u, t.v, t.r]);
  for (const s of SCENERY) out.push([s.type, s.u, s.v, s.r]);
  for (const p of PARKED) out.push(['jet', p.u, p.v, p.r]);
  return out;
}

function clearOf(solids, u, v, reach) {
  for (const b of solids) {
    const du = u - b.u;
    const dv = v - b.v;
    const a = Math.max(Math.abs(du * b.c - dv * b.s) - b.hw, 0);
    const d = Math.max(Math.abs(du * b.s + dv * b.c) - b.hd, 0);
    if (a * a + d * d < reach * reach) return false;
  }
  return true;
}

function towards(from, to) {
  return Math.atan2(to.u - from.u, to.v - from.v);
}

const HAND = [
  ['sandbags', 78, 560, 0.1], ['sandbags', 116, 556, -0.15], ['crates', 60, 604, 0.4], ['crates', 134, 610, -0.3], ['sandbags', 50, 575, 0], ['sandbags', 146, 578, 0.1],
  ['truck', 64, 652, 0.3], ['truck', 132, 662, 2.9], ['container', 40, 628, 0.2], ['container', 156, 632, -0.4],
  ['tallwall', 84, 494, 0], ['tallwall', 118, 492, 0.1], ['hedgehog', 92, 536, 0.4], ['hedgehog', 112, 533, 1.2], ['hedgehog', -46, 540, 0.8], ['hedgehog', 230, 538, 0.3],
  ['container', 214, 430, 1.4], ['container', 6, 440, 0.3], ['truck', 40, 402, 1.9], ['jeep', 128, 402, 0.7],
];

export function planGround() {
  const r = rng(20461);
  const solids = [];
  const props = [];
  for (const [type, u, v, a] of structures()) {
    if (u < FIELD.u0 - 60 || u > FIELD.u1 + 60 || v < FIELD.v0 - 60 || v > FIELD.v1 + 60) continue;
    addSolids(solids, type, u, v, a);
  }
  for (let u = -805; u < 810; u += 10) if (!wallGap(u)) addSolids(solids, 'wall', u, 520, 0);
  const place = (type, u, v, a, room = 1.6) => {
    if (u < FIELD.u0 || u > FIELD.u1 || v < FIELD.v0 || v > FIELD.v1) return false;
    const size = PROPS[type];
    const reach = size ? Math.hypot(size.w, size.d) / 2 : 4.6;
    if (!clearOf(solids, u, v, reach + room)) return false;
    props.push({ type, u, v, r: a });
    addSolids(solids, type, u, v, a);
    return true;
  };
  for (const [type, u, v, a] of HAND) place(type, u, v, a, 0.4);
  const lowKind = () => {
    const k = r();
    return k < 0.5 ? 'sandbags' : k < 0.78 ? 'barrier' : 'crates';
  };
  let from = CAMP;
  for (const s of SECTORS) {
    const heading = towards(s, from);
    for (let ring = 0; ring < 3; ring++) {
      const count = [5, 8, 9][ring];
      const reach = [s.radius * 0.35, s.radius * 0.72, s.radius * 1.1][ring];
      for (let i = 0; i < count; i++) {
        const a = heading + ((i + 0.5) / count) * Math.PI * 2 + r(-0.25, 0.25);
        const d = reach * r(0.86, 1.14);
        place(r() < 0.12 ? 'tallwall' : lowKind(), s.u + Math.sin(a) * d, s.v + Math.cos(a) * d, a + r(-0.35, 0.35));
      }
    }
    const steps = Math.floor(Math.hypot(s.u - from.u, s.v - from.v) / 17);
    for (let k = 1; k < steps; k++) {
      const t = k / steps;
      for (let j = 0; j < 4; j++) {
        const side = (j - 1.5) * 21 + r(-8, 8);
        const u = from.u + (s.u - from.u) * t + Math.cos(heading) * side + r(-4, 4);
        const v = from.v + (s.v - from.v) * t - Math.sin(heading) * side + r(-4, 4);
        const kind = r();
        place(kind < 0.08 ? 'container' : kind < 0.13 ? 'truck' : kind < 0.26 ? 'tallwall' : lowKind(), u, v, heading + r(-0.4, 0.4));
      }
    }
    from = s;
  }
  const covers = [];
  for (const p of props) {
    const size = PROPS[p.type];
    if (size && !size.cover) continue;
    const c = Math.cos(p.r);
    const s = Math.sin(p.r);
    const w = size ? size.w : p.type === 'container' ? 6.2 : 8.4;
    const d = size ? size.d : 2.5;
    const tall = TALL.has(p.type);
    for (const side of [-1, 1]) {
      const spots = tall ? [-w / 2 + 0.35, w / 2 - 0.35] : w > 3 ? [-0.85, 0.85] : [0];
      for (const x of spots) {
        const z = side * (d / 2 + 0.62);
        covers.push({ u: p.u + x * c + z * s, v: p.v - x * s + z * c, nu: side * s, nv: side * c, tall, lean: tall ? Math.sign(x) * side : 0, taken: -1 });
      }
    }
  }
  return { solids, props, covers };
}

export function onSurface(u, v) {
  for (const s of SURFACES) if (u >= s.u0 && u <= s.u1 && v >= s.v0 && v <= s.v1) return true;
  return false;
}
