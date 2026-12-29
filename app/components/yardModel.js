import { BRICK, builder, CLOTH, CONCRETE, facade, FORMED, METAL, PLASTER, rng, RUST, STONE, TILE, WOOD } from './propKit.js';
import { CELL, YARDS } from './yardPlan.js';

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

function stoneMass({ w, d, h, look: n }, seed) {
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

const around = (b, { w, d }, wall) => {
  for (const [turn, length, half] of [[0, w, d / 2], [Math.PI, w, d / 2], [Math.PI / 2, d, w / 2], [-Math.PI / 2, d, w / 2]]) b.at(0, 0, 0, turn, () => wall(length, half));
};
const lid = (b, { w, d }, h, hex, kind) => b.poly([[-w / 2, h, d / 2], [w / 2, h, d / 2], [w / 2, h, -d / 2], [-w / 2, h, -d / 2]], hex, kind);
const quad = (b, x0, y0, x1, y1, z, hex, kind, shade = 1) => b.poly([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], hex, kind, shade);

const BOXES = ['#a8442f', '#2f6d8c', '#c98a2b', '#3f7a58', '#7c8790', '#b9b2a2', '#8a3f52'];

function dockMass(m, seed) {
  const { w, d, h, outer } = m;
  const b = builder();
  const r = rng(seed * 97 + 5);
  if (Math.min(w, d) <= CELL * 2.1 && !outer) {
    const levels = h > 6.4 ? 3 : 2;
    const tall = h / levels;
    around(b, m, (length, half) => {
      const n = Math.max(1, Math.round(length / 5.8));
      const wide = length / n;
      for (let i = 0; i < n; i++) {
        for (let k = 0; k < levels; k++) {
          const hex = BOXES[Math.floor(r() * BOXES.length)];
          const x0 = -length / 2 + wide * i;
          const x1 = x0 + wide;
          const y0 = tall * k;
          const y1 = y0 + tall;
          quad(b, x0 + 0.05, y0 + 0.05, x1 - 0.05, y1 - 0.05, half - 0.05, hex, METAL, [0.72, 0.72, 0.95, 0.95]);
          const ribs = Math.max(4, Math.round(wide / 0.62));
          for (let q = 0; q < ribs; q++) {
            const x = x0 + (wide * (q + 0.5)) / ribs;
            quad(b, x - 0.09, y0 + 0.2, x + 0.09, y1 - 0.2, half - 0.012, hex, METAL, 0.6);
          }
          for (const [xa, xb, ya, yb] of [[x0, x1, y0, y0 + 0.16], [x0, x1, y1 - 0.16, y1], [x0, x0 + 0.14, y0, y1], [x1 - 0.14, x1, y0, y1]]) quad(b, xa, ya, xb, yb, half, hex, METAL, 0.84);
        }
      }
    });
    lid(b, m, h, '#77716a', RUST);
    return b.parts();
  }
  const tone = [['#8fa3ad', '#24566b'], ['#b7b3a6', '#a8442f'], ['#6f8791', '#c98a2b'], ['#a4aaa6', '#2f6d8c']][m.look];
  around(b, m, (length, half) => {
    quad(b, -length / 2, 0, length / 2, 0.9, half, '#7d7f7c', FORMED, [0.7, 0.7, 1, 1]);
    quad(b, -length / 2, 0.9, length / 2, h, half, tone[0], METAL, [0.85, 0.85, 1, 1]);
    const seams = Math.round(length / 0.9);
    for (let i = 1; i < seams; i++) quad(b, -length / 2 + (length * i) / seams - 0.035, 0.9, -length / 2 + (length * i) / seams + 0.035, h - 0.35, half + 0.02, tone[0], METAL, 0.7);
    quad(b, -length / 2, h * 0.62, length / 2, h * 0.62 + 0.5, half + 0.03, tone[1], METAL);
    b.box(length + 0.2, 0.3, 0.24, 0, h - 0.12, half + 0.06, '#5c666b', METAL, { skip: 'k' });
    const spots = Math.floor(length / (CELL * 1.6));
    for (let i = 0; i < spots; i++) {
      const x = -length / 2 + (length * (i + 0.5)) / spots;
      const pick = r();
      if (pick < 0.45) {
        b.box(3.3, 2.9, 0.07, x, 1.45, half + 0.02, '#c9cdca', METAL, { skip: 'kb', shade: 0.85 });
        for (let q = 0; q < 6; q++) quad(b, x - 1.62, 0.32 + q * 0.46, x + 1.62, 0.38 + q * 0.46, half + 0.062, '#6b7072', METAL);
        for (const s of [-1, 1]) b.box(0.16, 3.05, 0.16, x + s * 1.72, 1.52, half + 0.05, tone[1], METAL, { skip: 'kb' });
        b.box(3.7, 0.2, 0.2, x, 3.08, half + 0.05, tone[1], METAL, { skip: 'k' });
      } else if (pick < 0.75) {
        for (const s of [-1, 0, 1]) b.box(0.9, 0.6, 0.05, x + s * 1.1, h * 0.62 + 0.95, half + 0.02, '#1c2b33', METAL, { skip: 'k' });
      }
    }
  });
  lid(b, m, h, '#69716f', METAL);
  if (w * d > 90) for (const s of [-1, 1]) b.box(1.5, 0.9, 1.5, w * 0.2 * s, h + 0.45, 0, '#8b9396', METAL, { skip: 'b' });
  return b.parts();
}

function frostMass(m, seed) {
  const { w, d, h } = m;
  const b = builder();
  const r = rng(seed * 61 + 9);
  const band = m.look % 2 ? '#e2762b' : '#2f86b0';
  around(b, m, (length, half) => {
    quad(b, -length / 2, 0, length / 2, 0.55, half, '#4c565d', FORMED, [0.7, 0.7, 1, 1]);
    quad(b, -length / 2, 0.55, length / 2, h, half, '#d6dde0', METAL, [0.8, 0.8, 1, 1]);
    const n = Math.max(1, Math.round(length / 2.25));
    for (let i = 1; i < n; i++) {
      const x = -length / 2 + (length * i) / n;
      quad(b, x - 0.03, 0.55, x + 0.03, h - 0.2, half + 0.012, '#7d8a91', METAL);
    }
    quad(b, -length / 2, 1.5, length / 2, 1.56, half + 0.012, '#7d8a91', METAL);
    quad(b, -length / 2, h * 0.6, length / 2, h * 0.6 + 0.32, half + 0.02, band, METAL);
    for (const s of [-1, 1]) b.box(0.3, h, 0.16, s * (length / 2 - 0.15), h / 2, half + 0.03, '#8d989e', METAL, { skip: 'ktb' });
    for (let i = 0; i < n; i++) {
      const x = -length / 2 + (length * (i + 0.5)) / n;
      const pick = r();
      if (pick < 0.3) {
        b.box(1.5, 0.5, 0.08, x, h * 0.6 + 0.9, half + 0.02, '#41505a', METAL, { skip: 'k' });
        quad(b, x - 0.66, h * 0.6 + 0.72, x + 0.66, h * 0.6 + 1.08, half + 0.066, '#a9e4ff', METAL, 1.9);
      } else if (pick < 0.42) {
        b.box(1.2, 0.9, 0.5, x, 1.9, half + 0.2, '#aab4b8', METAL, { skip: 'k' });
        for (let q = 0; q < 4; q++) quad(b, x - 0.5, 1.58 + q * 0.18, x + 0.5, 1.66 + q * 0.18, half + 0.455, '#4b555a', METAL);
      } else if (pick < 0.5) {
        for (const s of [-0.18, 0.18]) b.box(0.16, h - 0.6, 0.16, x + s, (h - 0.6) / 2 + 0.3, half + 0.1, '#96a1a6', METAL, { skip: 'ktb' });
      }
    }
    b.box(length + 0.5, 0.34, 0.4, 0, h + 0.08, half + 0.08, '#f3f8fb', PLASTER, { skip: 'k', foot: 0.8 });
  });
  lid(b, m, h + 0.24, '#f3f8fb', PLASTER);
  if (w * d > 60) {
    b.box(2, 1.2, 1.4, w * 0.16, h + 0.8, -d * 0.1, '#c2ccd1', METAL, { skip: 'b' });
    b.box(2.2, 0.2, 1.6, w * 0.16, h + 1.48, -d * 0.1, '#f3f8fb', PLASTER);
  }
  return b.parts();
}

const EARTHS = ['#b8684a', '#c67a55', '#a95c42', '#cf8a62'];

function mineMass(m, seed) {
  const { h, look } = m;
  const b = builder();
  const r = rng(seed * 43 + 3);
  const at = (a, c) => {
    const s = Math.sin(a * 12.9898 + c * 78.233 + seed * 3.7) * 43758.5453;
    return s - Math.floor(s);
  };
  around(b, m, (length, half) => {
    const n = Math.max(2, Math.round(length / 1.7));
    const rows = 5;
    const lane = r() * 50;
    const spot = (i, k) => {
      const end = Math.min(i, n - i);
      const deep = end === 0 ? 0 : (0.12 + 0.5 * at(i + lane, k)) * (k === 0 ? 0.35 : 1);
      const x = -length / 2 + (length * i) / n + (end === 0 ? 0 : (at(k, i + lane) - 0.5) * 0.7);
      const y = k === 0 ? 0 : k === rows ? h + (end === 0 ? 0 : (at(i + lane, 9) - 0.4) * 0.9) : (h * k) / rows + (end === 0 ? 0 : (at(i, k + lane) - 0.5) * 0.7);
      return [x, y, half - deep - (end === 0 ? 0 : k * 0.06)];
    };
    for (let k = 0; k < rows; k++) {
      const hex = EARTHS[(look + k * 3 + (seed % 3)) % 4];
      for (let i = 0; i < n; i++) {
        const [p, q, s, t] = [spot(i, k), spot(i + 1, k), spot(i + 1, k + 1), spot(i, k + 1)];
        const shade = (k === 0 ? 0.72 : 0.9) + 0.2 * at(i, k + 3);
        b.poly([p, q, s], hex, CONCRETE, shade);
        b.poly([p, s, t], hex, CONCRETE, shade * 0.94);
      }
    }
    if (length > 8 && r() < 0.55) {
      const x = (r() - 0.5) * (length - 7);
      for (const s of [-1, 1]) b.box(0.3, 3.4, 0.3, x + s * 1.5, 1.7, half - 0.02, '#6d4a2c', WOOD, { skip: 'b' });
      b.box(3.8, 0.34, 0.36, x, 3.5, half, '#7c5633', WOOD);
      b.box(2.7, 3.3, 0.05, x, 1.65, half - 0.03, '#120d0a', CONCRETE, { skip: 'kb' });
      for (const y of [0.9, 1.9, 2.8]) b.box(3.1, 0.24, 0.06, x, y, half + 0.12, '#8a6039', WOOD, { roll: (r() - 0.5) * 0.16 });
    }
  });
  lid(b, m, h - 0.1, '#b06a4c', CONCRETE);
  return b.parts();
}

const BRICKS = [['#8a4a38', '#c7b79b'], ['#7b4436', '#b9ab93'], ['#965743', '#cdbfa5'], ['#6f4034', '#a99b84']];

function brickMass(m, seed) {
  const { w, d, h, look } = m;
  const b = builder();
  const r = rng(seed * 71 + 13);
  const [wall, trim] = BRICKS[look];
  around(b, m, (length, half) => {
    quad(b, -length / 2, 0, length / 2, h, half, wall, BRICK, [0.74, 0.74, 1, 1]);
    b.box(length + 0.1, 0.7, 0.12, 0, 0.35, half + 0.03, '#6c665c', FORMED, { skip: 'kb' });
    b.box(length + 0.4, 0.3, 0.34, 0, h - 0.12, half + 0.1, trim, FORMED, { skip: 'k' });
    b.box(length + 0.16, 0.16, 0.16, 0, h - 0.62, half + 0.05, trim, FORMED, { skip: 'k' });
    const n = Math.max(1, Math.round(length / CELL));
    for (let i = 0; i <= n; i++) b.box(0.5, h - 0.7, 0.2, Math.min(length / 2 - 0.25, Math.max(-length / 2 + 0.25, -length / 2 + (length * i) / n)), h / 2, half + 0.06, wall, BRICK, { skip: 'ktb', shade: 0.93 });
    for (let i = 0; i < n; i++) {
      const x = -length / 2 + (length * (i + 0.5)) / n;
      const pick = r();
      if (pick < 0.68) {
        const y0 = 2.1;
        const y1 = h - 1.5;
        b.box(1.7, y1 - y0, 0.06, x, (y0 + y1) / 2, half + 0.01, '#17212a', METAL, { skip: 'k' });
        const arc = [];
        for (let q = 0; q <= 8; q++) arc.push([x + Math.cos((q / 8) * Math.PI) * 0.85, y1 + Math.sin((q / 8) * Math.PI) * 0.6, half + 0.04]);
        b.poly(arc, '#17212a', METAL);
        for (const s of [-0.42, 0, 0.42]) b.box(0.05, y1 - y0, 0.05, x + s, (y0 + y1) / 2, half + 0.05, trim, METAL, { skip: 'ktb' });
        b.box(1.7, 0.05, 0.05, x, (y0 + y1) / 2, half + 0.05, trim, METAL, { skip: 'k' });
        b.box(2, 0.16, 0.26, x, y0 - 0.06, half + 0.08, trim, FORMED, { skip: 'k' });
        for (let q = 0; q < 7; q++) {
          const a = ((q + 0.5) / 7) * Math.PI;
          b.box(0.4, 0.22, 0.12, x + Math.cos(a) * 0.98, y1 + Math.sin(a) * 0.74, half + 0.04, trim, FORMED, { roll: a + Math.PI / 2, skip: 'k' });
        }
      } else if (pick < 0.84) {
        door(b, x, half, { shutter: '#33463f', trim });
      } else {
        b.box(1.5, 1, 0.07, x, 1.9, half + 0.02, '#e6dcc3', WOOD, { skip: 'k' });
        b.box(1.62, 1.12, 0.05, x, 1.9, half + 0.01, '#3c2c20', WOOD, { skip: 'k' });
      }
    }
  });
  lid(b, m, h, '#5b5852', FORMED);
  if (w * d > 60) for (const s of [-1, 1]) {
    b.box(0.9, 1.9, 0.9, s * w * 0.28, h + 0.95, d * 0.16 * s, wall, BRICK, { skip: 'b' });
    b.box(1.1, 0.2, 1.1, s * w * 0.28, h + 1.95, d * 0.16 * s, trim, FORMED);
  }
  return b.parts();
}

const MASS = { stone: stoneMass, dock: dockMass, frost: frostMass, mine: mineMass, brick: brickMass };

const DRESS = {
  stone: { slab: ['#8b8475', FORMED], beam: ['#6a4d31', WOOD], post: ['#b3a688', FORMED], wall: ['#c9b48c', PLASTER], trim: ['#a08f70', FORMED], leaf: '#5a6a70', stripe: '#c9a04a' },
  dock: { slab: ['#7b868b', METAL], beam: ['#c98a2b', METAL], post: ['#c98a2b', METAL], wall: ['#8fa3ad', METAL], trim: ['#24566b', METAL], leaf: '#b9bfbd', stripe: '#d8a02c' },
  frost: { slab: ['#c3cdd2', METAL], beam: ['#7d8a91', METAL], post: ['#8d989e', METAL], wall: ['#d6dde0', METAL], trim: ['#e2762b', METAL], leaf: '#6f7d85', stripe: '#e2762b' },
  mine: { slab: ['#7c5633', WOOD], beam: ['#5f4026', WOOD], post: ['#6d4a2c', WOOD], wall: ['#b8684a', CONCRETE], trim: ['#6d4a2c', WOOD], leaf: '#6b4d33', stripe: '#c9893a' },
  brick: { slab: ['#5b5852', FORMED], beam: ['#33463f', METAL], post: ['#33463f', METAL], wall: ['#8a4a38', BRICK], trim: ['#c7b79b', FORMED], leaf: '#33463f', stripe: '#c7b79b' },
};
export const LOW = 3.35;

function roof(style, n, k, high) {
  const b = builder();
  const w = n * CELL;
  const d = k * CELL;
  const { slab, beam, wall, trim } = DRESS[style];
  if (n * k <= 2) {
    b.box(w + 0.02, high - LOW, d + 0.02, 0, (LOW + high) / 2, 0, wall[0], wall[1], { foot: 0.55, shade: 0.98 });
    for (const [x, z, a, c] of [[0, d / 2, w, 0.1], [0, -d / 2, w, 0.1], [w / 2, 0, 0.1, d], [-w / 2, 0, 0.1, d]]) {
      b.box(a + 0.04, 0.3, c + 0.04, x, LOW + 0.14, z, trim[0], trim[1]);
      b.box(a + 0.1, 0.22, c + 0.1, x, high - 0.1, z, trim[0], trim[1]);
    }
    return b.parts();
  }
  b.box(w, high - LOW, d, 0, (LOW + high) / 2, 0, slab[0], slab[1], { foot: 0.45 });
  const bars = Math.max(2, Math.round(d / 2.4));
  for (let i = 0; i < bars; i++) b.box(w - 0.1, 0.26, 0.24, 0, LOW - 0.12, -d / 2 + ((i + 0.5) * d) / bars, beam[0], beam[1], { shade: 0.85, foot: 0.5 });
  for (let i = 0; i < k; i++) {
    const z = -d / 2 + CELL * (i + 0.5);
    b.box(0.52, 0.08, 0.52, 0, LOW - 0.3, z, '#30363a', METAL);
    b.box(0.36, 0.12, 0.36, 0, LOW - 0.4, z, '#ffe9b0', METAL, { shade: 2.2 });
  }
  for (const z of [-d / 2, d / 2]) b.box(w, 0.5, 0.14, 0, high + 0.1, z, trim[0], trim[1]);
  return b.parts();
}

function arch(style, n, lit) {
  const b = builder();
  const w = n * CELL;
  const { wall, trim, stripe } = DRESS[style];
  const deep = CELL;
  const high = 5.7;
  b.box(w + 0.02, high - LOW, deep + 0.02, 0, (LOW + high) / 2, 0, wall[0], wall[1], { foot: 0.55, shade: 0.98 });
  for (const s of [-1, 1]) {
    b.box(w + 0.04, 0.34, 0.14, 0, LOW + 0.16, s * (deep / 2 + 0.02), trim[0], trim[1]);
    b.box(w + 0.1, 0.22, 0.18, 0, high - 0.1, s * (deep / 2 + 0.03), trim[0], trim[1]);
    b.box(0.25, LOW, 0.62, s * (w / 2 - 0.12), LOW / 2, 0, trim[0], trim[1], { skip: 'tb' });
    if (!lit) continue;
    for (const q of [-1, 1]) {
      b.box(0.1, 0.56, 0.36, q * (w / 2 - 0.05), 1.35, s * 0.95, '#20272b', METAL);
      b.box(0.05, 0.2, 0.2, q * (w / 2 - 0.12), 1.42, s * 0.95, stripe, METAL, { shade: 1.9 });
    }
  }
  return b.parts();
}

export function doorShape(style, n) {
  const b = builder();
  const w = n * CELL - 0.5;
  const { leaf, stripe } = DRESS[style];
  const kind = style === 'mine' ? WOOD : METAL;
  b.box(w, LOW, 0.16, 0, LOW / 2, 0, leaf, kind, { shade: 0.95 });
  const bars = 5;
  for (const s of [-1, 1]) {
    for (let i = 0; i < bars; i++) b.box(w - 0.1, 0.1, 0.05, 0, 0.35 + (i * (LOW - 0.5)) / (bars - 1), s * 0.1, leaf, kind, { shade: 0.7 });
    for (const x of n > 1 ? [-w / 2 + 0.12, -w / 6, w / 6, w / 2 - 0.12] : [-w / 2 + 0.12, w / 2 - 0.12]) b.box(0.18, LOW - 0.05, 0.07, x, LOW / 2, s * 0.1, leaf, kind, { shade: 0.8 });
    for (let i = 0; i < n * 5; i++) b.box(0.34, 0.16, 0.03, -w / 2 + ((i + 0.5) * w) / (n * 5), 1.24, s * 0.135, i % 2 ? '#1d2327' : stripe, METAL, { roll: 0.5 });
  }
  return b.parts();
}

function plankWall(n) {
  const b = builder();
  const r = rng(n * 17 + 3);
  const w = n * CELL - 0.3;
  const boards = Math.round(w / 0.32);
  for (let i = 0; i < boards; i++) b.box(w / boards - 0.012, LOW - 0.06 - r() * 0.1, 0.07, -w / 2 + ((i + 0.5) * w) / boards, LOW / 2 - 0.03, (r() - 0.5) * 0.02, ['#8c6844', '#9c764e', '#7d5a39', '#a5835a'][Math.floor(r() * 4)], WOOD);
  for (const y of [0.55, 1.65, 2.75]) for (const s of [-1, 1]) b.box(w, 0.2, 0.06, 0, y, s * 0.065, '#6f4f32', WOOD);
  return b.parts();
}

function forklift() {
  const b = builder();
  b.box(1.1, 0.75, 1.7, 0, 0.72, -0.2, '#d8a02c', METAL, { taper: 0.94 });
  b.box(1.14, 0.5, 0.5, 0, 0.75, -1.1, '#3a4146', METAL);
  for (const s of [-1, 1]) {
    for (const z of [-0.8, 0.55]) b.box(0.24, 0.56, 0.56, s * 0.52, 0.28, z, '#17191b', CLOTH);
    b.box(0.07, 1.3, 0.07, s * 0.46, 1.7, -0.75, '#2c3337', METAL);
    b.box(0.07, 1.3, 0.07, s * 0.46, 1.7, 0.3, '#2c3337', METAL);
    b.box(0.12, 2.5, 0.14, s * 0.34, 1.35, 0.86, '#4a5358', METAL);
    b.box(0.13, 0.06, 1.15, s * 0.26, 0.12, 1.45, '#6b757a', METAL);
  }
  b.box(1.05, 0.08, 1.25, 0, 2.36, -0.22, '#2c3337', METAL);
  b.box(0.5, 0.16, 0.5, 0, 1.16, -0.35, '#1d2124', CLOTH);
  b.box(0.5, 0.5, 0.12, 0, 1.42, -0.62, '#1d2124', CLOTH);
  return b.parts();
}

function bollards() {
  const b = builder();
  for (const x of [-1.6, 0, 1.6]) {
    b.box(0.56, 0.7, 0.56, x, 0.35, 0, '#2c3438', METAL, { taper: 0.8 });
    b.box(0.74, 0.18, 0.74, x, 0.78, 0, '#d8a02c', METAL);
  }
  return b.parts();
}

function snowbank() {
  const b = builder();
  const r = rng(77);
  const [w, d, h, n, k] = [3.4, 1.7, 1.25, 7, 4];
  const p = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: k + 1 }, (__, j) => {
    const x = (i / n) * 2 - 1;
    const z = (j / k) * 2 - 1;
    const edge = Math.max(0, 1 - Math.abs(x) ** 3.2) * Math.max(0, 1 - Math.abs(z) ** 2.4);
    return [(x * w) / 2, edge * h * (0.82 + 0.3 * r()), (z * d) / 2];
  }));
  for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) {
    const shade = 0.88 + 0.12 * r();
    b.poly([p[i][j], p[i][j + 1], p[i + 1][j + 1]], '#eff6fa', PLASTER, shade);
    b.poly([p[i][j], p[i + 1][j + 1], p[i + 1][j]], '#eff6fa', PLASTER, shade);
  }
  return b.parts();
}

function cart() {
  const b = builder();
  b.box(1.9, 0.72, 1.24, 0, 0.88, 0, '#5b4a3e', RUST, { taper: 1.16 });
  b.box(2.24, 0.1, 1.5, 0, 1.24, 0, '#6f675f', RUST);
  b.box(1.9, 0.2, 1.1, 0, 1.3, 0, '#8c4a34', STONE, { taper: 0.7 });
  b.box(1, 0.24, 0.7, 0.2, 1.42, 0.1, '#a65c3d', STONE, { taper: 0.6, turn: 0.5 });
  for (const s of [-1, 1]) {
    for (const x of [-0.6, 0.6]) b.box(0.52, 0.52, 0.1, x, 0.27, s * 0.52, '#3a3f42', METAL);
    b.box(2.9, 0.08, 0.09, 0, 0.04, s * 0.52, '#7a6f66', RUST);
  }
  return b.parts();
}

function wagon() {
  const b = builder();
  const [w, d] = [13.4, 2.8];
  b.box(w, 0.36, d - 0.3, 0, 0.98, 0, '#23282b', METAL);
  b.box(w, 1.3, d, 0, 1.8, 0, '#7a2f2a', METAL);
  b.box(w - 0.02, 1, d - 0.12, 0, 2.95, 0, '#d8c9a5', METAL);
  b.box(w + 0.1, 0.16, d + 0.16, 0, 3.5, 0, '#4b4f50', METAL);
  b.box(w - 0.5, 0.24, d * 0.66, 0, 3.68, 0, '#5a5f60', METAL, { taper: 0.96 });
  for (const s of [-1, 1]) {
    for (let i = 0; i < 8; i++) b.box(1.05, 0.72, 0.05, -w / 2 + 1.1 + i * 1.6, 2.98, s * (d / 2 - 0.045), '#17242c', METAL);
    b.box(w, 0.1, 0.05, 0, 1.96, s * (d / 2 + 0.01), '#d8b45a', METAL);
    for (const x of [-5, -3.9, 3.9, 5]) b.box(0.84, 0.84, 0.14, x, 0.44, s * 0.78, '#3a3f42', METAL);
    b.box(w + 1.4, 0.1, 0.1, 0, 0.05, s * 0.78, '#7a6f66', RUST);
  }
  for (const x of [-4.45, 4.45]) b.box(2.3, 0.4, 1.9, x, 0.6, 0, '#1b1f21', METAL);
  return b.parts();
}

function tanks() {
  const b = builder();
  for (const [x, z, hex] of [[-0.75, 0, '#d6dde0'], [0.75, 0.1, '#e2762b']]) {
    for (let i = 0; i < 10; i++) {
      const [p, q] = [(i / 10) * Math.PI * 2, ((i + 1) / 10) * Math.PI * 2];
      const [c0, s0, c1, s1] = [Math.cos(p) * 0.62, Math.sin(p) * 0.62, Math.cos(q) * 0.62, Math.sin(q) * 0.62];
      b.poly([[x + c1, 0.2, z + s1], [x + c0, 0.2, z + s0], [x + c0, 2.1, z + s0], [x + c1, 2.1, z + s1]], hex, METAL, [0.7, 0.7, 1, 1]);
      b.poly([[x + c1, 2.1, z + s1], [x + c0, 2.1, z + s0], [x + c0 * 0.4, 2.42, z + s0 * 0.4], [x + c1 * 0.4, 2.42, z + s1 * 0.4]], hex, METAL);
      b.poly([[x + c1 * 0.4, 2.42, z + s1 * 0.4], [x + c0 * 0.4, 2.42, z + s0 * 0.4], [x, 2.46, z]], hex, METAL);
    }
    b.box(1, 0.2, 1, x, 0.1, z, '#4c565d', FORMED);
    b.box(0.2, 0.24, 0.2, x, 2.55, z, '#4c565d', METAL);
  }
  b.box(1.5, 0.08, 0.08, 0, 2.6, 0.05, '#4c565d', METAL);
  return b.parts();
}

function crane() {
  const b = builder();
  const tone = '#c98a2b';
  for (const x of [-7, 7]) for (const z of [-3, 3]) b.bar([x, 0, z], [x * 0.94, 24, z * 0.7], 0.8, 0.8, tone, METAL);
  for (const z of [-2.1, 2.1]) {
    b.box(34, 1.3, 0.7, 5, 24.4, z, tone, METAL);
    for (let i = 0; i < 12; i++) b.box(0.24, 0.24, 0.24, -11 + i * 2.9, 25.3, z, '#3a4146', METAL);
  }
  for (const x of [-11, -5, 1, 7, 13, 19]) b.box(0.5, 0.5, 4.2, x, 24.4, 0, tone, METAL);
  b.box(3, 2.4, 2.8, 9, 22.6, 0, '#eceae0', METAL);
  b.box(3.05, 1, 2.85, 9, 22.8, 0, '#17242c', METAL);
  b.box(1.4, 14, 0.1, 15, 16, 0, '#33383b', METAL);
  b.box(5.8, 2.5, 2.4, 15, 8.4, 0, '#2f6d8c', METAL);
  for (const x of [-7, 7]) b.bar([x, 9, -2.8], [x, 9, 2.8], 0.5, 0.5, tone, METAL);
  return b.parts();
}

function dome() {
  const b = builder();
  b.box(7, 6, 7, 0, 3, 0, '#c3cdd2', METAL, { taper: 0.8 });
  const rows = 7;
  const n = 16;
  const radius = 6;
  for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) {
    const spot = (a, k) => {
      const lift = -0.3 + (k / rows) * (Math.PI / 2 + 0.3);
      const turn = (a / n) * Math.PI * 2;
      return [Math.cos(turn) * Math.cos(lift) * radius, 10 + Math.sin(lift) * radius, Math.sin(turn) * Math.cos(lift) * radius];
    };
    b.poly([spot(i + 1, j), spot(i, j), spot(i, j + 1), spot(i + 1, j + 1)], (i + j) % 2 ? '#e8eef1' : '#d8e1e6', METAL);
  }
  b.box(0.3, 9, 0.3, 5.4, 14, 3, '#7d8a91', METAL);
  for (const y of [12, 14, 16, 18]) b.box(0.1, 0.1, 2.2, 5.4, y, 3, '#7d8a91', METAL);
  return b.parts();
}

function headframe() {
  const b = builder();
  const tone = '#5f4026';
  for (const x of [-3, 3]) for (const z of [-3, 3]) b.bar([x * 1.5, 0, z * 1.5], [x * 0.5, 19, z * 0.5], 0.55, 0.55, tone, WOOD);
  for (const [y, k] of [[4, 1.29], [9, 1.02], [14, 0.76]]) for (const s of [-1, 1]) {
    b.box(6 * k, 0.4, 0.4, 0, y, s * 3 * k, tone, WOOD);
    b.box(0.4, 0.4, 6 * k, s * 3 * k, y, 0, tone, WOOD);
    b.bar([-3 * k, y, s * 3 * k], [3 * k * 0.8, y + 4.6, s * 3 * k * 0.8], 0.24, 0.24, tone, WOOD);
  }
  b.box(4.4, 0.5, 4.4, 0, 19.2, 0, '#7c5633', WOOD);
  const n = 18;
  for (const z of [-0.8, 0.8]) for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    b.box(0.92, 0.3, 0.3, Math.cos(a) * 2.5, 22 + Math.sin(a) * 2.5, z, '#3a3f42', METAL, { roll: a + Math.PI / 2 });
    if (i % 3 === 0) b.box(2.4, 0.12, 0.12, Math.cos(a) * 1.25, 22 + Math.sin(a) * 1.25, z, '#6b5c50', RUST, { roll: a });
  }
  b.box(0.3, 3, 2.4, 0, 20.8, 0, tone, WOOD);
  return b.parts();
}

function clockhouse() {
  const b = builder();
  b.box(7, 17, 7, 0, 8.5, 0, '#8a4a38', BRICK, { foot: 0.8 });
  for (const y of [7.8, 13, 17]) b.box(7.6, 0.5, 7.6, 0, y, 0, '#c7b79b', FORMED);
  for (const [turn] of [[0], [Math.PI / 2], [Math.PI], [-Math.PI / 2]]) b.at(0, 0, 0, turn, () => {
    const face = Array.from({ length: 20 }, (_, i) => [Math.cos((i / 20) * Math.PI * 2) * 1.8, 15 + Math.sin((i / 20) * Math.PI * 2) * 1.8, 3.6]);
    b.poly(face, '#f2ead2', FORMED, 1.2);
    b.box(0.14, 1.4, 0.06, 0, 15.6, 3.66, '#1c1f22', METAL);
    b.box(1, 0.14, 0.06, 0.45, 15, 3.66, '#1c1f22', METAL);
    b.box(1.5, 3.6, 0.1, 0, 10.4, 3.5, '#17212a', METAL);
  });
  b.box(8, 5.4, 8, 0, 19.9, 0, '#4d6a61', TILE, { taper: 0.04 });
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
  markA: { ...plain, w: 1, d: 1, h: 0.05, build: () => mark('A') },
  markB: { ...plain, w: 1, d: 1, h: 0.05, build: () => mark('B') },
  forklift: { w: 1.6, d: 3.3, h: 2.4, cover: 'low', tough: 0, stuff: 'metal', solids: [[0, -0.2, 1.3, 2.1, 1.2], [0, -0.2, 1.1, 1.4, 2.4], [0, 1.2, 0.8, 1.2, 0.2]], build: forklift },
  bollards: { w: 4, d: 0.8, h: 0.9, cover: null, tough: 0, stuff: 'metal', solids: [[-1.6, 0, 0.7, 0.7, 0.87], [0, 0, 0.7, 0.7, 0.87], [1.6, 0, 0.7, 0.7, 0.87]], build: bollards },
  snowbank: { w: 3.4, d: 1.7, h: 1.25, cover: 'low', tough: 0, stuff: 'dirt', solids: [[0, 0, 2.8, 1.1, 1.1]], build: snowbank },
  cart: { w: 2.9, d: 1.5, h: 1.45, cover: 'low', tough: 0, stuff: 'metal', solids: [[0, 0, 2.2, 1.45, 1.35]], build: cart },
  wagon: { w: 14.8, d: 2.9, h: 3.8, cover: 'tall', tough: 0, stuff: 'metal', solids: [[0, 0, 13.4, 2.8, 3.7]], build: wagon },
  tank2: { w: 2.8, d: 1.4, h: 2.6, cover: 'tall', tough: 0, stuff: 'metal', solids: [[0, 0.05, 2.7, 1.3, 2.4]], build: tanks },
  crane: { ...plain, w: 14, d: 6, h: 26, stuff: 'metal', build: crane },
  dome: { ...plain, w: 7, d: 7, h: 16, build: dome },
  headframe: { ...plain, w: 9, d: 9, h: 24, stuff: 'wood', build: headframe },
  clockhouse: { ...plain, w: 7, d: 7, h: 22, build: clockhouse },
};
for (const n of [1, 2]) YARD_PROPS[`planks${n}`] = { w: n * CELL - 0.3, d: 0.24, h: LOW, cover: null, tough: 1, stuff: 'wood', thin: true, solids: [[0, 0, n * CELL - 0.3, 0.2, LOW]], build: () => plankWall(n) };
for (const letter of ['A', 'B']) for (const [name, way] of [['', 0], ['Left', -1], ['Right', 1]]) YARD_PROPS[`sign${letter}${name}`] = { ...plain, w: 2.3, d: 0.1, h: 3.3, build: () => board(letter, way) };
for (const style of Object.keys(DRESS)) for (const n of [1, 2]) for (const lit of [0, 1]) YARD_PROPS[`${style}Arch${n}${lit ? 'x' : ''}`] = { w: n * CELL, d: CELL, h: 5.7, cover: null, tough: 0, stuff: 'stone', still: true, solids: [[0, 0, n * CELL, CELL, 5.7, LOW - 0.02], [n * CELL / 2 - 0.12, 0, 0.26, 0.62, LOW], [-n * CELL / 2 + 0.12, 0, 0.26, 0.62, LOW]], build: () => arch(style, n, lit) };
for (const yard of Object.values(YARDS)) {
  yard.masses.forEach((m, i) => {
    YARD_PROPS[m.type] ??= { w: m.w, d: m.d, h: m.h, cover: 'tall', tough: 0, stuff: { mine: 'dirt', dock: 'metal', frost: 'metal' }[m.style] || 'stone', still: true, solids: [[0, 0, m.w, m.d, m.h]], build: () => MASS[m.style](m, i + 1) };
  });
  for (const r of yard.roofs) {
    const high = r.w * r.d <= 2 ? 5.7 : 3.8;
    YARD_PROPS[r.type] ??= { w: r.w * CELL, d: r.d * CELL, h: high, cover: null, tough: 0, stuff: 'stone', still: true, solids: [[0, 0, r.w * CELL, r.d * CELL, high, LOW - (r.w * r.d <= 2 ? 0.02 : 0.45)]], build: () => roof(yard.style, r.w, r.d, high) };
  }
}
