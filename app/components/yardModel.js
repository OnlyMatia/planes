import { builder, CONCRETE, facade, FORMED, METAL, PLASTER, rng, TILE, WOOD } from './propKit.js';
import { MASSES } from './yardPlan.js';

const LOOKS = [
  { wall: '#c9b48c', base: '#8d8371', trim: '#a08f70', shutter: '#4e6b5e' },
  { wall: '#d3c6a8', base: '#9a917f', trim: '#b3a688', shutter: '#6d4b34' },
  { wall: '#b98f6c', base: '#857868', trim: '#94744f', shutter: '#3f5a66' },
  { wall: '#c4bda9', base: '#8b8577', trim: '#a39b85', shutter: '#7a5a38' },
];
const SHUT = '#1b2024';

function shutter(b, x, y, w, h, z, look) {
  b.box(w, h, 0.05, x, y + h / 2, z + 0.005, SHUT, CONCRETE, { skip: 'k' });
  b.box(w + 0.24, 0.1, 0.17, x, y - 0.05, z + 0.05, look.trim, FORMED, { skip: 'k' });
  b.box(w + 0.2, 0.13, 0.11, x, y + h + 0.06, z + 0.03, look.trim, FORMED, { skip: 'k' });
  for (const s of [-1, 1]) {
    b.box(0.06, h, 0.07, x + s * (w / 2 - 0.02), y + h / 2, z + 0.02, look.trim, FORMED, { skip: 'ktb' });
    b.box(w * 0.48, h + 0.02, 0.05, x + s * w * 0.76, y + h / 2, z + 0.03, look.shutter, WOOD, { skip: 'k' });
    b.box(w * 0.4, 0.05, 0.03, x + s * w * 0.76, y + h * 0.28, z + 0.06, look.shutter, WOOD, { shade: 0.7, skip: 'k' });
    b.box(w * 0.4, 0.05, 0.03, x + s * w * 0.76, y + h * 0.74, z + 0.06, look.shutter, WOOD, { shade: 0.7, skip: 'k' });
  }
  b.box(0.04, h, 0.04, x, y + h / 2, z + 0.03, look.trim, FORMED, { skip: 'ktb' });
}

function door(b, x, z, look) {
  b.box(1.16, 2.16, 0.08, x, 1.08, z + 0.01, look.shutter, WOOD, { skip: 'kb', shade: 0.8 });
  for (const s of [-1, 1]) b.box(0.13, 2.3, 0.14, x + s * 0.64, 1.15, z + 0.02, look.trim, FORMED, { skip: 'kb' });
  b.box(1.42, 0.16, 0.15, x, 2.36, z + 0.02, look.trim, FORMED, { skip: 'k' });
  b.box(0.08, 0.14, 0.05, x + 0.4, 1.05, z + 0.07, '#b08d3e', METAL, { skip: 'k' });
}

function mass({ w, d, h, look: n }, seed) {
  const b = builder();
  const r = rng(seed * 131 + 17);
  const look = LOOKS[n];
  const wall = (length, half) => {
    const cols = Array.from({ length: Math.floor(length / 4) - 1 }, (_, i) => -length / 2 + 4 * (i + 1));
    facade(b, { length, y1: h, hex: look.wall, kind: PLASTER, rows: [0.6, h * 0.55], cols, z: half, shade: (x, y) => (y < 0.1 ? 0.7 : y < 1 ? 0.88 : 1) });
    b.box(length + 0.1, 0.56, 0.1, 0, 0.28, half + 0.02, look.base, FORMED, { skip: 'kb' });
    b.box(length + 0.24, 0.26, 0.2, 0, h - 0.1, half + 0.05, look.trim, FORMED, { skip: 'k' });
    b.box(length + 0.08, 0.09, 0.09, 0, h * 0.55, half + 0.02, look.trim, FORMED, { skip: 'k' });
    for (const s of [-1, 1]) b.box(0.36, h - 0.7, 0.09, s * (length / 2 - 0.17), h / 2 + 0.1, half + 0.02, look.trim, FORMED, { skip: 'ktb', shade: 0.95 });
    const spots = Math.max(1, Math.floor(length / 4));
    for (let i = 0; i < spots; i++) {
      const x = -length / 2 + (length * (i + 0.5)) / spots;
      const pick = r();
      if (pick < 0.62) shutter(b, x, h * 0.55 + 0.5, 1, Math.min(1.35, h * 0.45 - 1), half, look);
      if (r() < 0.2) door(b, x + r(-0.4, 0.4), half, look);
      else if (r() < 0.28) shutter(b, x, 1.35, 0.95, 1.2, half, look);
    }
  };
  for (const [turn, length, half] of [[0, w, d / 2], [Math.PI, w, d / 2], [Math.PI / 2, d, w / 2], [-Math.PI / 2, d, w / 2]]) b.at(0, 0, 0, turn, () => wall(length, half));
  if (n % 2 && Math.min(w, d) <= 12) {
    const over = 0.35;
    const a = w / 2 + over;
    const c = d / 2 + over;
    const long = Math.max(0, (w - d) / 2);
    const deep = Math.max(0, (d - w) / 2);
    const top = h + Math.min(w, d) * 0.24;
    const y = h - 0.02;
    const [p, q, s, t] = [[-a, y, c], [a, y, c], [a, y, -c], [-a, y, -c]];
    const [m, k] = w >= d ? [[-long, top, 0], [long, top, 0]] : [[0, top, deep], [0, top, -deep]];
    if (w >= d) {
      b.poly([p, q, k, m], '#9c5638', TILE);
      b.poly([s, t, m, k], '#9c5638', TILE);
      b.poly([q, s, k], '#96512f', TILE);
      b.poly([t, p, m], '#96512f', TILE);
    } else {
      b.poly([p, q, m], '#96512f', TILE);
      b.poly([s, t, k], '#96512f', TILE);
      b.poly([q, s, k, m], '#9c5638', TILE);
      b.poly([t, p, m, k], '#9c5638', TILE);
    }
    b.poly([p, t, s, q], '#6b5b4a', WOOD, 0.5);
  } else {
    b.poly([[-w / 2, h, d / 2], [w / 2, h, d / 2], [w / 2, h, -d / 2], [-w / 2, h, -d / 2]], '#8f897b', FORMED);
    if (w * d > 60) b.box(1.7, 1.1, 1.2, w * 0.18, h + 0.55, -d * 0.12, '#7d8386', METAL, { skip: 'b' });
  }
  return b.parts();
}

const PASS = { w: 12, d: 16, low: 3.3, high: 3.72 };

function passage() {
  const b = builder();
  const { w, d, low, high } = PASS;
  b.box(w, high - low, d, 0, (low + high) / 2, 0, '#8b8475', FORMED, { foot: 0.45 });
  for (let i = 0; i < 6; i++) b.box(w - 0.1, 0.24, 0.22, 0, low - 0.12, -d / 2 + ((i + 0.5) * d) / 6, '#6a4d31', WOOD, { shade: 0.8, foot: 0.5 });
  for (const x of [-2.9, 2.9]) {
    for (const z of [-6, -2, 2, 6]) {
      b.box(0.5, low, 0.5, x, low / 2, z, '#b3a688', FORMED, { skip: 'tb', foot: 0.7 });
      b.box(0.72, 0.3, 0.72, x, 0.15, z, '#8d8371', FORMED, { skip: 'b' });
      b.box(0.68, 0.18, 0.68, x, low - 0.33, z, '#8d8371', FORMED);
    }
  }
  for (const z of [-4, 4]) {
    b.box(0.5, 0.08, 0.5, 0, low - 0.3, z, '#30363a', METAL);
    b.box(0.34, 0.12, 0.34, 0, low - 0.4, z, '#ffe9b0', METAL, { shade: 2.2 });
  }
  for (const z of [-d / 2, d / 2]) b.box(w, 0.5, 0.12, 0, high + 0.1, z, '#a08f70', FORMED);
  return b.parts();
}

const DOOR = { w: 8, d: 4, low: 3.2, high: 6 };

function gateway() {
  const b = builder();
  const { w, d, low, high } = DOOR;
  b.box(w, high - low, d, 0, (low + high) / 2, 0, '#c9b48c', PLASTER, { foot: 0.6, shade: 0.98 });
  for (const s of [-1, 1]) {
    b.box(0.16, 0.34, d + 0.02, s * (w / 2 + 0.02), low + 0.16, 0, '#a08f70', FORMED);
    b.box(0.2, 0.26, d + 0.1, s * (w / 2 + 0.03), high - 0.1, 0, '#a08f70', FORMED);
    for (const q of [-1, 1]) b.box(0.3, low, 0.16, s * (w / 2 - 0.1), low / 2, q * (d / 2 - 0.07), '#a08f70', FORMED, { skip: 'tb' });
  }
  return b.parts();
}

function strokes(b, letter, size, draw) {
  const t = size * 0.17;
  const bar = (x0, y0, x1, y1) => {
    const l = Math.hypot(x1 - x0, y1 - y0);
    draw((x0 + x1) / 2, (y0 + y1) / 2, l + t * 0.5, t, Math.atan2(y1 - y0, x1 - x0));
  };
  const h = size / 2;
  const w = size * 0.36;
  if (letter === 'A') {
    bar(-w, -h, 0, h);
    bar(0, h, w, -h);
    bar(-w * 0.55, -h * 0.25, w * 0.55, -h * 0.25);
    return;
  }
  bar(-w, -h, -w, h);
  bar(-w, h, w * 0.5, h);
  bar(-w, 0, w * 0.6, 0);
  bar(-w, -h, w * 0.6, -h);
  bar(w * 0.72, h * 0.78, w * 0.72, h * 0.22);
  bar(w * 0.86, -h * 0.22, w * 0.86, -h * 0.78);
}

const TONES = { A: '#ffb02e', B: '#4fc3ff' };

function mark(letter) {
  const b = builder();
  const tone = TONES[letter];
  const flat = (x, z, l, t, turn) => b.box(l, 0.02, t, x, 0.045, z, tone, METAL, { turn, skip: 'b', shade: 0.72 });
  strokes(b, letter, 4.2, (x, y, l, t, a) => flat(x, -y, l, t, a));
  const n = 26;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    flat(Math.cos(a) * 7.3, Math.sin(a) * 7.3, 1.05, 0.24, Math.PI / 2 - a);
  }
  return b.parts();
}

function board(letter, way) {
  const b = builder();
  const tone = TONES[letter];
  const mid = way ? 3.15 : 4.55;
  b.box(2.3, 1.15, 0.09, 0, mid, 0, '#1a232b', METAL);
  for (const [w, h, x, y] of [[2.36, 0.06, 0, 0.57], [2.36, 0.06, 0, -0.57], [0.06, 1.15, -1.15, 0], [0.06, 1.15, 1.15, 0]]) b.box(w, h, 0.13, x, mid + y, 0, tone, METAL);
  const at = way ? -0.52 * way : 0;
  strokes(b, letter, 0.74, (x, y, l, t, a) => b.box(l, t, 0.05, at + x, mid + y, 0.07, tone, METAL, { roll: a, skip: 'k', shade: 1.3 }));
  if (way) {
    b.box(0.62, 0.12, 0.05, way * 0.45, mid, 0.07, tone, METAL, { skip: 'k', shade: 1.3 });
    for (const s of [-1, 1]) b.box(0.42, 0.12, 0.05, way * 0.66, mid + s * 0.13, 0.07, tone, METAL, { roll: -s * way * 0.75, skip: 'k', shade: 1.3 });
  }
  return b.parts();
}

const plain = { cover: null, tough: 0, stuff: 'stone', still: true, solids: [] };

export const YARD_PROPS = {
  passage: { w: PASS.w, d: PASS.d, h: PASS.high, cover: null, tough: 0, stuff: 'stone', still: true, solids: [[0, 0, PASS.w, PASS.d, PASS.high, PASS.low - 0.3], ...[-2.9, 2.9].flatMap((x) => [-6, -2, 2, 6].map((z) => [x, z, 0.6, 0.6, PASS.low]))], build: passage },
  gateway: { w: DOOR.w, d: DOOR.d, h: DOOR.high, cover: null, tough: 0, stuff: 'stone', still: true, solids: [[0, 0, DOOR.w, DOOR.d, DOOR.high, DOOR.low]], build: gateway },
  markA: { ...plain, w: 1, d: 1, h: 0.05, build: () => mark('A') },
  markB: { ...plain, w: 1, d: 1, h: 0.05, build: () => mark('B') },
};
for (const letter of ['A', 'B']) for (const [name, way] of [['', 0], ['Left', -1], ['Right', 1]]) YARD_PROPS[`sign${letter}${name}`] = { ...plain, w: 2.3, d: 0.1, h: 3.3, build: () => board(letter, way) };
MASSES.forEach((m, i) => {
  YARD_PROPS[m.type] ??= { w: m.w, d: m.d, h: m.h, cover: 'tall', tough: 0, stuff: 'stone', still: true, solids: [[0, 0, m.w, m.d, m.h]], build: () => mass(m, i + 1) };
});
