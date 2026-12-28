import * as THREE from 'three';
import { BARK, builder, chunk, CLOTH, CONCRETE, facade, FORMED, HAY, METAL, mound, reveal, rng, skin, STONE, tube, WOOD } from './propKit.js';

const FRESH = '#b3935f';
const ROPE = '#9a8558';

function capped(b, at, dir, radius, sides, hex, kind) {
  const n = new THREE.Vector3(...dir).normalize();
  const side = new THREE.Vector3().crossVectors(Math.abs(n.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), n).normalize();
  const other = new THREE.Vector3().crossVectors(n, side);
  b.poly(Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2;
    return [0, 1, 2].map((k) => at[k] + (side.getComponent(k) * Math.cos(a) + other.getComponent(k) * Math.sin(a)) * radius);
  }), hex, kind);
}

function stake(b, from, to, radius, point, hex, sides = 6) {
  const d = new THREE.Vector3(to[0] - from[0], to[1] - from[1], to[2] - from[2]).normalize();
  const tip = [to[0] + d.x * point, to[1] + d.y * point, to[2] + d.z * point];
  b.add(tube([from, to], [radius, radius * 0.88], sides, 0.03), hex, BARK);
  b.add(tube([to, tip], [radius * 0.88, 0.006], sides), FRESH, WOOD);
  capped(b, from, [-d.x, -d.y, -d.z], radius, sides, FRESH, WOOD);
}

function twig(b, r, from, dir, length, radius, hex, forks = 1) {
  const d = new THREE.Vector3(...dir).normalize();
  const mid = [0, 1, 2].map((k) => from[k] + d.getComponent(k) * length * 0.5 + r(-0.04, 0.04));
  const end = [0, 1, 2].map((k) => from[k] + d.getComponent(k) * length + r(-0.09, 0.09));
  b.add(tube([from, mid, end], [radius, radius * 0.65, 0.004], 3), hex, BARK);
  for (let i = 0; i < forks; i++) twig(b, r, mid, [d.x + r(-0.8, 0.8), d.y + r(-0.3, 0.7), d.z + r(-0.8, 0.8)], length * 0.5, radius * 0.6, hex, 0);
}

function lashing(b, at, radius, turn, tilt) {
  b.at(...at, turn, () => {
    for (const [z, roll] of [[-0.035, 0.18], [0.03, -0.14]]) b.add(tube(Array.from({ length: 7 }, (_, i) => [Math.cos((i / 6) * Math.PI * 2) * radius, Math.sin((i / 6) * Math.PI * 2) * radius, z + roll * Math.cos((i / 6) * Math.PI * 2) * radius]), 0.018, 3), ROPE, CLOTH);
  }, tilt);
}

const line = (from, to, n, wave) => Array.from({ length: n }, (_, i) => {
  const t = i / (n - 1);
  const w = wave(t, i);
  return [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t + w, from[2] + (to[2] - from[2]) * t + w * 0.7];
});

function abatis() {
  const r = rng(4101);
  const b = builder();
  const trunks = [[[-2.32, 0.17, -0.22], [2.2, 0.2, -0.16], 0.17, '#5f4c37'], [[2.34, 0.14, 0.2], [-2.05, 0.17, 0.26], 0.145, '#6a553d'], [[-2.1, 0.55, -0.02], [2.3, 0.5, 0.06], 0.125, '#574530']];
  for (const [from, to, radius, hex] of trunks) {
    b.add(tube(line(from, to, 6, (t, i) => 0.025 * Math.sin(i * 2.1 + radius * 40)), [radius, radius * 0.98, radius * 0.93, radius * 0.9, radius * 0.84, radius * 0.8], 9, 0.05, radius * 30), hex, BARK);
    const s = Math.sign(to[0] - from[0]);
    capped(b, from, [-s, 0, 0], radius * 1.02, 9, FRESH, WOOD);
    capped(b, to, [s, 0, 0], radius * 0.8, 9, FRESH, WOOD);
  }
  for (let i = 0; i < 9; i++) {
    const x = -2.05 + i * 0.51 + r(-0.06, 0.06);
    const lean = r(-0.22, 0.22);
    stake(b, [x - lean, 0.03, -0.55 + r(0, 0.1)], [x + lean, r(0.78, 0.9), 0.36 + r(-0.05, 0.03)], r(0.05, 0.068), 0.2, i % 2 ? '#6b563e' : '#5a4833');
  }
  for (let i = 0; i < 6; i++) {
    const x = -1.8 + i * 0.72 + r(-0.08, 0.08);
    const lean = r(-0.25, 0.25);
    stake(b, [x - lean, 0.03, 0.5 + r(-0.06, 0.06)], [x + lean, r(0.72, 0.88), -0.36], r(0.045, 0.06), 0.18, i % 2 ? '#54432f' : '#665039');
  }
  for (const x of [-1.62, 0.02, 1.6]) lashing(b, [x, 0.52, 0.02], 0.17, Math.PI / 2, 0);
  for (let i = 0; i < 30; i++) {
    const x = r(-2.05, 2.05);
    const front = i % 3 ? 1 : -1;
    twig(b, r, [x, r(0.2, 0.6), front * 0.1], [r(-0.8, 0.8), r(0.15, 1), front * r(0.4, 1)], r(0.34, 0.6), r(0.016, 0.028), i % 2 ? '#4e3f2e' : '#6a5a45', i % 2);
  }
  return b.parts();
}

function bigtrunk() {
  const r = rng(812);
  const b = builder();
  const xs = [-3.75, -3.35, -2.6, -1.5, -0.3, 0.9, 2.1, 3.2, 4.1];
  const radius = [0.6, 0.56, 0.54, 0.53, 0.525, 0.52, 0.51, 0.495, 0.48];
  b.add(tube(xs.map((x, i) => [x, radius[i] + 0.02 + 0.015 * Math.sin(i * 2.3), 0.03 * Math.sin(i * 1.7)]), radius, 13, 0.05, 2), '#574634', BARK);
  b.add(tube([[-3.75, 0.64, 0], [-3.95, 0.66, 0], [-4.12, 0.67, 0], [-4.24, 0.67, 0]], [0.6, 0.66, 0.44, 0.02], 11, 0.1, 5), '#4c3b29', STONE);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + r(-0.18, 0.18);
    const keep = (p) => [Math.max(p[0], -4.68), Math.min(Math.max(p[1], 0.03), 1.38), Math.min(Math.max(p[2], -0.74), 0.74)];
    const reach = r(0.6, 1);
    const twist = r(-0.7, 0.7);
    const points = [[-3.6, 0.44], [-3.98, 0.6], [-4.28 - 0.12 * reach, 0.66 + 0.06 * reach], [-4.4 - 0.28 * reach, 0.62 + 0.14 * twist]].map(([x, k], j) => keep([x, 0.66 + Math.sin(a + twist * j * 0.14) * k, Math.cos(a + twist * j * 0.14) * k]));
    b.add(tube(points, [0.13, r(0.1, 0.14), r(0.055, 0.085), 0.014], 5, 0.08, i), i % 2 ? '#66513a' : '#4f3f2d', BARK);
    if (i % 2) twig(b, r, points[2], [-0.8, r(-0.5, 0.5), r(-0.5, 0.5)], 0.26, 0.022, '#6a553e', 0);
  }
  for (let i = 0; i < 7; i++) {
    const a = r(0, 6.28);
    const k = r(0.1, 0.44);
    b.at(-4.2 + k * 0.25, 0.67 + Math.sin(a) * k, Math.cos(a) * k, 0, () => b.add(chunk(r(0.16, 0.28), r(0.14, 0.24), r(0.16, 0.28), r), '#5a4733', STONE));
  }
  capped(b, [4.11, 0.5, 0.02], [1, 0, 0], 0.46, 12, '#8f7146', WOOD);
  for (let i = 0; i < 13; i++) {
    const a = (i / 13) * Math.PI * 2;
    const k = i % 3 ? 0.4 : 0.22;
    const y = 0.5 + Math.sin(a) * k;
    const z = Math.cos(a) * k;
    b.add(tube([[4.02, y, z], [4.12 + r(0.1, 0.52), y + r(-0.03, 0.05), z + r(-0.03, 0.03)]], [r(0.07, 0.12), 0.006], 4), i % 2 ? '#a88752' : '#c2a068', WOOD);
  }
  for (const [x, a, long, size] of [[-2.4, 0.5, 0.5, 0.12], [-1.1, -0.75, 0.36, 0.1], [0.6, 0.25, 0.52, 0.13], [1.9, -0.4, 0.34, 0.08], [3, 0.7, 0.3, 0.07], [-0.1, 1.2, 0.26, 0.07]]) {
    const dir = [0.35, Math.cos(a), Math.sin(a)];
    const from = [x, 0.54 + dir[1] * 0.42, dir[2] * 0.42];
    const keep = (p) => [p[0], Math.min(p[1], 1.36), Math.min(Math.max(p[2], -0.72), 0.72)];
    const mid = keep(from.map((n, k) => n + dir[k] * long * 0.5));
    const end = keep(from.map((n, k) => n + dir[k] * long));
    b.add(tube([from, mid, end], [size * 1.25, size, size * 0.85], 7, 0.05, x), '#4f3f2d', BARK);
    for (let i = 0; i < 3; i++) b.add(tube([end.map((n, k) => n - dir[k] * 0.05 + r(-0.4, 0.4) * size), keep(end.map((n, k) => n + dir[k] * r(0.04, 0.16) + r(-0.4, 0.4) * size))], [size * 0.55, 0.005], 3), FRESH, WOOD);
  }
  for (const [x, a, size] of [[-1.9, 1.05, 0.13], [-1.72, 1.25, 0.1], [2.5, -1.1, 0.12], [2.62, -1.3, 0.09]]) {
    b.at(x, 0.55 + Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0, () => {
      const ring = Array.from({ length: 7 }, (_, i) => [Math.cos((i / 6) * Math.PI) * size, 0, Math.sin((i / 6) * Math.PI) * size * Math.sign(a)]);
      b.poly(a > 0 ? ring.slice().reverse() : ring, '#b59a72', CONCRETE);
      b.poly(a > 0 ? ring : ring.slice().reverse(), '#7a6448', CONCRETE);
    });
  }
  for (let i = 0; i < 8; i++) twig(b, r, [r(-3.4, 3.6), 0.12, (i % 2 ? 1 : -1) * 0.42], [r(-1, 1), r(0, 0.5), i % 2 ? 1 : -1], r(0.25, 0.4), 0.018, '#5b4a37', 1);
  return b.parts();
}

function wire() {
  const r = rng(533);
  const b = builder();
  const steel = '#7d776c';
  const coil = (turns, radius, y, z, phase, sway) => {
    const steps = turns * 9;
    const points = Array.from({ length: steps + 1 }, (_, i) => {
      const a = (i / 9) * Math.PI * 2 + phase;
      const k = radius * (1 + sway * Math.sin(i * 0.9 + phase));
      return [-2.42 + (i / steps) * 4.84 + 0.05 * Math.sin(i * 1.9), y + Math.sin(a) * k, z + Math.cos(a) * k];
    });
    b.add(tube(points, 0.011, 3), steel, METAL);
    for (let i = 2; i < points.length - 1; i += 2) {
      const [x, py, pz] = points[i];
      const a = r(0, 3.1);
      const c = Math.cos(a) * 0.045;
      const s = Math.sin(a) * 0.045;
      b.poly([[x - c, py - s, pz - 0.012], [x, py + 0.01, pz + 0.012], [x + c, py + s, pz + 0.012]], '#8a8378', METAL);
      b.poly([[x + s, py - c, pz + 0.012], [x + 0.01, py, pz - 0.012], [x - s, py + c, pz - 0.012]], '#8a8378', METAL);
    }
  };
  coil(8, 0.46, 0.5, 0.02, 0.4, 0.07);
  coil(6, 0.42, 0.45, -0.07, 2.2, 0.09);
  for (const [x, lean] of [[-2.2, 0.05], [0.04, -0.06], [2.22, 0.03]]) {
    for (const s of [-1, 1]) {
      b.add(tube([[x + lean, 0, s * 0.42], [x - lean, 1.06, -s * 0.22]], [0.045, 0.036], 5, 0.05, x), s > 0 ? '#6b5740' : '#5b4934', BARK);
      capped(b, [x - lean, 1.06, -s * 0.22], [0, 1, 0], 0.036, 5, FRESH, WOOD);
    }
    b.box(0.13, 0.11, 0.13, x, 0.7, -0.01, ROPE, CLOTH, { turn: 0.3, taper: 0.8, skip: 'tb' });
  }
  for (const [y, z] of [[0.98, 0.18], [0.98, -0.18], [0.3, 0.32]]) b.add(tube([[-2.2, y, z], [-1.1, y - 0.07, z + 0.03], [0.04, y, z], [1.2, y - 0.08, z - 0.02], [2.22, y, z]], 0.008, 3), steel, METAL);
  return b.parts();
}

function revet() {
  const r = rng(91);
  const b = builder();
  const tones = ['#77603f', '#6a5437', '#82694a', '#5f4c34', '#736046'];
  let y = 0.005;
  for (let i = 0; i < 7; i++) {
    const h = i === 6 ? 0.15 : r(0.185, 0.2);
    const roll = r(-0.008, 0.008);
    b.box(2, h, 0.034, 0, y + h / 2, -0.03 + r(-0.008, 0.008), tones[i % 5], WOOD, { roll, skip: i === 3 ? '' : 'k' });
    y += h + 0.008;
  }
  b.poly([[-1, 0, -0.056], [1, 0, -0.056], [1, 1.32, -0.056], [-1, 1.32, -0.056]], '#2b2118', STONE);
  for (const x of [-0.58, 0.6]) {
    b.add(tube([[x, 0, 0.026], [x + 0.012, 0.7, 0.03], [x - 0.008, 1.39, 0.026]], [0.054, 0.05, 0.047], 8, 0.04, x * 9), '#59462f', BARK);
    capped(b, [x - 0.008, 1.39, 0.026], [0, 1, 0], 0.047, 8, FRESH, WOOD);
    b.box(0.09, 0.012, 0.012, x, 0.95, 0.078, '#4a4642', METAL, { roll: 0.3 });
  }
  b.add(tube([[-1, 1.12, 0.012], [-0.58, 1.1, 0.083], [0, 1.05, 0.03], [0.6, 1.12, 0.083], [1, 1.12, 0.012]], 0.007, 3), '#57524a', METAL);
  for (let i = 0; i < 9; i++) b.box(0.016, 0.016, 0.01, (i % 2 ? 0.72 : -0.72) + r(-0.03, 0.03), 0.1 + i * 0.14, -0.009, '#2f2b28', METAL, { skip: 'kb' });
  return b.parts();
}

function duckboard() {
  const r = rng(64);
  const b = builder();
  for (const z of [-0.33, 0.33]) b.box(1.98, 0.06, 0.075, 0, 0.03, z, '#54432e', WOOD, { skip: 'b' });
  for (let i = 0; i < 12; i++) {
    if (i === 8) {
      b.box(0.125, 0.03, 0.46, -0.915 + i * 0.1665, 0.074, -0.2, '#6a5538', WOOD, { turn: 0.12, tilt: -0.03 });
      continue;
    }
    b.box(r(0.115, 0.14), 0.03, r(0.84, 0.89), -0.915 + i * 0.1665, 0.077 + r(-0.004, 0.004), r(-0.012, 0.012), ['#7b6646', '#6b5639', '#86704f', '#5e4c34'][Math.floor(r(0, 4))], WOOD, { turn: r(-0.035, 0.035), roll: r(-0.03, 0.03) });
  }
  return b.parts();
}

function ladder() {
  const r = rng(29);
  const b = builder();
  const z = (y) => 0.11 - y * 0.132;
  for (const s of [-1, 1]) {
    b.add(tube([[s * 0.25, 0, z(0)], [s * 0.24, 0.9, z(0.9)], [s * 0.235, 1.78, z(1.78)]], [0.036, 0.033, 0.029], 7, 0.04, s), '#6c5739', BARK);
    capped(b, [s * 0.235, 1.78, z(1.78)], [0, 1, 0], 0.029, 7, FRESH, WOOD);
  }
  for (let i = 0; i < 5; i++) {
    const y = 0.25 + i * 0.33;
    const tilt = r(-0.015, 0.015);
    b.add(tube([[-0.29, y - tilt, z(y) + 0.036], [0.29, y + tilt, z(y) + 0.036]], 0.024, 6, 0.04, i), i % 2 ? '#856c48' : '#775f3f', WOOD);
    for (const s of [-1, 1]) {
      capped(b, [s * 0.29, y + s * tilt, z(y) + 0.036], [s, 0, 0], 0.024, 6, FRESH, WOOD);
      b.box(0.05, 0.075, 0.1, s * 0.243, y, z(y) + 0.012, ROPE, CLOTH, { roll: 0.35 * s, skip: 'k' });
    }
  }
  return b.parts();
}

function pillbox() {
  const r = rng(733);
  const b = builder();
  const wall = '#918d81';
  const top = 2.04;
  const embrasure = (x, y, w, h) => {
    const outer = { x, y: y - 0.12, w: w + 0.44, h: h + 0.26 };
    const inner = { x, y, w, h };
    reveal(b, outer, 0, -0.2, wall, FORMED, 0.8);
    facade(b, { x, length: outer.w, y0: outer.y, y1: outer.y + outer.h, holes: [inner], hex: wall, kind: FORMED, z: -0.2, shade: () => 0.72 });
    reveal(b, inner, -0.2, -0.5, wall, FORMED, 0.45);
    b.poly([[x - w / 2, y, -0.5], [x + w / 2, y, -0.5], [x + w / 2, y + h, -0.5], [x - w / 2, y + h, -0.5]], '#060606', CLOTH);
    return outer;
  };
  const shade = (x, y) => (y < 0.1 ? 0.7 : y > top - 0.05 ? 0.72 : 1);
  const side = (x, z, turn, length, slit) => b.at(x, 0, z, turn, () => {
    const holes = slit ? [embrasure(0, 1.18, slit, 0.34)] : [];
    facade(b, { length, y1: top, holes, hex: wall, kind: FORMED, shade, rows: [0.5] });
  });
  side(0, 2.45, 0, 4, 2.3);
  side(2.55, 1.9, Math.PI / 4, 1.556, 0.62);
  side(-2.55, 1.9, -Math.PI / 4, 1.556, 0.62);
  side(3.1, -0.55, Math.PI / 2, 3.8, 1.5);
  side(-3.1, -0.55, -Math.PI / 2, 3.8, 1.5);
  b.at(0, 0, -2.45, Math.PI, () => {
    const door = { x: 0.5, y: 0.02, w: 1.05, h: 1.78 };
    facade(b, { length: 6.2, y1: top, holes: [door], hex: wall, kind: FORMED, shade, rows: [0.5] });
    reveal(b, door, 0, -0.55, wall, FORMED, 0.6);
    b.poly([[-0.03, 0.02, -0.55], [1.03, 0.02, -0.55], [1.03, 1.8, -0.55], [-0.03, 1.8, -0.55]], '#070707', CLOTH);
    b.box(1.5, 0.16, 0.16, 0.5, 1.92, 0.05, '#827e73', FORMED, { skip: 'k' });
    b.box(0.07, 1.74, 0.86, 1.05, 0.9, 0.24, '#4b4a3f', METAL, { turn: 0.16 });
    for (const y of [0.45, 1.35]) b.box(0.09, 0.09, 0.8, 1.06, y, 0.24, '#33332d', METAL, { turn: 0.16 });
    for (let i = 0; i < 3; i++) b.box(0.03, 0.03, 0.12, -1.5, 0.6 + i * 0.42, 0.06, '#3a342e', METAL, { skip: 'k' });
  });
  const rim = [[-2.18, 2.68], [2.18, 2.68], [3.29, 1.57], [3.29, -2.68], [-3.29, -2.68], [-3.29, 1.57]];
  const ring = (k, y) => rim.map(([x, z]) => [x * k, y, z * k]);
  const levels = [[0.86, top], [1, top], [1, 2.3], [0.93, 2.44]];
  for (let j = 0; j < 3; j++) {
    const lo = ring(...levels[j]);
    const hi = ring(...levels[j + 1]);
    for (let i = 0; i < 6; i++) {
      const n = (i + 1) % 6;
      b.poly([lo[i], lo[n], hi[n], hi[i]], j ? '#9a9689' : '#6c695f', j === 2 ? STONE : FORMED, j ? 1 : 0.6);
    }
  }
  const crown = ring(0.93, 2.44);
  for (let i = 0; i < 6; i++) b.poly([crown[i], crown[(i + 1) % 6], [0, 2.5, 0]], '#87847a', STONE);
  const lumps = [[-1.6, 0.5, 1.5, 1.1, 0.1], [0.9, -1.1, 1.9, 1.2, 0.12], [1.5, 1.2, 1, 0.7, 0.08]];
  for (const [x, z, w, d, h] of lumps) b.at(x, 2.44, z, r(0, 3), () => mound(b, { w, d, nx: 5, nz: 4, height: (px, pz) => h * (1.15 - ((px / w) ** 2 + (pz / d) ** 2) * 5) + 0.02 * Math.sin(px * 9 + pz * 5), hex: '#5b5f38', kind: STONE }));
  b.add(tube([[1.9, 2.4, -0.4], [1.9, 2.5, -0.4]], 0.11, 8), '#4c4a42', METAL);
  capped(b, [1.9, 2.5, -0.4], [0, 1, 0], 0.11, 8, '#3a3933', METAL);
  for (let i = 0; i < 16; i++) {
    const a = r(0, 6.28);
    const x = Math.cos(a);
    const z = Math.sin(a);
    const k = Math.min(3.2 / Math.max(Math.abs(x), 0.01), 2.56 / Math.max(Math.abs(z), 0.01));
    if (z < -0.75 && Math.abs(x) < 0.5) continue;
    const s = r(0.1, 0.24);
    const near = Math.abs(x * z) > 0.4 ? 0.88 : 1;
    b.at(x * k * near, s * 0.22, z * k * near, r(0, 6), () => b.add(chunk(s, s * 0.7, s * 0.9, r), i % 3 ? '#8d897d' : '#6f6b60', CONCRETE));
  }
  for (const [x, y, z, s] of [[2.25, 1.96, 2.18, 0.2], [-3.05, 1.98, 1.24, 0.17], [3.06, 0.24, 1.34, 0.18]]) b.at(x, y, z, 0.6, () => b.add(chunk(s, s, s, r), '#a19c8e', CONCRETE));
  for (const x of [-2.28, -2.12, 2.3]) b.add(tube([[x, 2.2, 2.6], [x + 0.03, 2.12, 2.69], [x + 0.1, 2.0, 2.69]], 0.011, 3), '#5e3a25', METAL);
  return b.parts();
}

function straws(b, r, count, place, length) {
  for (let i = 0; i < count; i++) {
    const [p, n] = place(r);
    const d = [n[0] * 0.7 + r(-0.8, 0.8), n[1] * 0.7 + r(-0.9, 0.35), n[2] * 0.7 + r(-0.8, 0.8)];
    const k = r(0.5, 1) * length;
    const a = r(0, 6.28);
    const e = [Math.cos(a) * 0.012, Math.sin(a) * 0.012, Math.cos(a * 2) * 0.012];
    const q = [p[0] + d[0] * k, Math.max(p[1] + d[1] * k, 0.01), p[2] + d[2] * k];
    b.poly([[p[0] - e[0], p[1] - e[1], p[2] - e[2]], [p[0] + e[0], p[1] + e[1], p[2] + e[2]], q], i % 2 ? '#c9ac62' : '#a68b4b', HAY);
    b.poly([[p[0] + e[0], p[1] + e[1], p[2] + e[2]], [p[0] - e[0], p[1] - e[1], p[2] - e[2]], q], i % 2 ? '#b89c56' : '#a68b4b', HAY);
  }
}

function hay() {
  const r = rng(271);
  const b = builder();
  const n = 20;
  const spin = (x, k, wob) => Array.from({ length: n }, (_, i) => {
    const a = -(i / n) * Math.PI * 2;
    const q = k * (1 + wob * Math.sin(a * 5 + x * 4) + wob * 0.7 * Math.sin(a * 9 - x * 7));
    return [x + wob * 1.5 * Math.sin(a * 4 + k * 9), Math.max(0.66 + Math.sin(a) * q * 1.04, 0.005), Math.cos(a) * q * 0.955];
  });
  const rings = [[-0.71, 0.02, 0], [-0.75, 0.24, 0.03], [-0.73, 0.46, 0.03], [-0.775, 0.61, 0.015], [-0.7, 0.66, 0.012], [-0.28, 0.672, 0.014], [0.2, 0.67, 0.014], [0.7, 0.66, 0.012], [0.775, 0.61, 0.015], [0.73, 0.46, 0.03], [0.75, 0.24, 0.03], [0.71, 0.02, 0]];
  b.add(skin(rings.map((q) => spin(...q)), true), '#ad9354', HAY, (x, y) => 0.62 + 0.38 * Math.min(1, y / 0.8));
  for (const x of [-0.5, -0.17, 0.17, 0.5]) b.add(skin([spin(x - 0.008, 0.684, 0.01), spin(x + 0.008, 0.684, 0.01)], true), '#4f5f6d', CLOTH);
  for (const s of [-1, 1]) {
    for (const k of [0.17, 0.33, 0.5]) {
      const band = [spin(s * 0.763, k, 0.02), spin(s * 0.758, k + 0.035, 0.02)];
      b.add(skin(s > 0 ? band.reverse() : band, true), '#6b572c', HAY, 0.7);
    }
  }
  straws(b, r, 46, (q) => {
    const a = q(0, 6.28);
    if (q() < 0.4) {
      const s = q() < 0.5 ? -1 : 1;
      const k = q(0.1, 0.55);
      return [[s * 0.75, 0.66 + Math.sin(a) * k, Math.cos(a) * k], [s * 0.3, 0, 0]];
    }
    return [[q(-0.7, 0.7), 0.66 + Math.sin(a) * 0.66, Math.cos(a) * 0.6], [0, Math.sin(a), Math.cos(a) * 0.3]];
  }, 0.1);
  straws(b, r, 14, (q) => [[q(-0.7, 0.7), 0.02, (q() < 0.5 ? -1 : 1) * q(0.3, 0.5)], [0, 0, 0]], 0.16);
  return b.parts();
}

function fence() {
  const r = rng(418);
  const b = builder();
  for (const [x, lean] of [[-1.9, 0.03], [0.02, -0.05], [1.92, 0.04]]) {
    b.add(tube([[x, 0, -0.012], [x + lean * 0.5, 0.6, -0.014], [x + lean, 1.13, -0.012]], [0.052, 0.048, 0.042], 7, 0.07, x), '#6a5a45', BARK);
    capped(b, [x + lean, 1.13, -0.012], [0, 1, 0], 0.042, 7, '#8d7c62', WOOD);
  }
  const rail = (from, to, y0, y1, h, hex) => {
    const steps = 4;
    const at = (t) => [from + (to - from) * t, y0 + (y1 - y0) * t - 0.03 * Math.sin(t * Math.PI)];
    for (let i = 0; i < steps; i++) {
      const p = at(i / steps);
      const q = at((i + 1) / steps);
      b.box(Math.hypot(q[0] - p[0], q[1] - p[1]) + 0.004, h, 0.026, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0.042, hex, WOOD, { roll: Math.atan2(q[1] - p[1], q[0] - p[0]), skip: `${i ? 'l' : ''}${i < steps - 1 ? 'r' : ''}` });
    }
  };
  rail(-1.99, 0.06, 0.92, 0.95, 0.12, '#82725a');
  rail(-0.03, 1.99, 0.9, 0.93, 0.11, '#776750');
  rail(-1.98, 0.05, 0.56, 0.58, 0.12, '#75654e');
  rail(-0.02, 1.98, 0.6, 0.55, 0.11, '#867660');
  rail(-1.98, 0.06, 0.24, 0.2, 0.11, '#7d6d55');
  rail(-0.02, 0.92, 0.22, 0.21, 0.11, '#7a6a53');
  b.bar([1.2, 0.015, 0.02], [1.97, 0.3, 0.03], 0.026, 0.11, '#6f5f4a', WOOD);
  for (let i = 0; i < 3; i++) b.box(0.13, 0.02, 0.012, 0.95 + i * 0.03, 0.19 + i * 0.03, 0.045, '#a18e6c', WOOD, { roll: r(-0.4, 0.4) });
  for (const x of [-1.9, 0.02, 1.92]) for (const y of [0.24, 0.57, 0.93]) b.box(0.014, 0.014, 0.008, x + 0.02, y, 0.058, '#33302c', METAL, { skip: 'k' });
  return b.parts();
}

function haystack() {
  const r = rng(3307);
  const b = builder();
  const n = 22;
  const outline = [[1.5, 0], [1.55, 0.25], [1.5, 0.62], [1.47, 0.95], [1.42, 1.2], [1.3, 1.42], [1.18, 1.62], [0.96, 1.84], [0.74, 2.04], [0.5, 2.24], [0.27, 2.42], [0.09, 2.56]];
  const rings = outline.map(([k, y], j) => Array.from({ length: n }, (_, i) => {
    const a = -(i / n) * Math.PI * 2;
    const q = k * (1 + 0.026 * Math.sin(a * 4 + j * 0.8) + 0.02 * Math.sin(a * 9 - j * 1.9) + (j % 2 ? 0.012 : -0.014));
    return [Math.cos(a) * q, y + (j ? 0.04 * Math.sin(a * 6 + j * 2.4) : 0), Math.sin(a) * q];
  }));
  b.add(skin(rings, true), '#a88f52', HAY, (x, y) => (0.62 + 0.38 * Math.min(1, y / 0.9)) * (0.93 + 0.1 * Math.sin(y * 9)));
  for (const [k, y, drop] of [[1.5, 0.72, 0.2], [1.36, 1.38, 0.22], [1, 1.86, 0.22], [0.55, 2.24, 0.2]]) {
    const angle = (i) => -(i / (n * 2)) * Math.PI * 2;
    const upper = Array.from({ length: n * 2 }, (_, i) => [Math.cos(angle(i)) * k * 0.985, y, Math.sin(angle(i)) * k * 0.985]);
    const lower = Array.from({ length: n * 2 }, (_, i) => {
      const q = k + 0.05 + r(0, 0.05);
      return [Math.cos(angle(i)) * q, y - drop * r(0.4, 1.1), Math.sin(angle(i)) * q];
    });
    b.add(skin([lower, upper], true), '#bda25f', HAY);
  }
  b.add(tube([[0, 2.3, 0], [0.015, 2.55, 0], [0.03, 2.8, 0.01]], [0.05, 0.046, 0.03], 6, 0.05), '#6f5b40', BARK);
  for (const a of [0.4, 1.97, 3.54, 5.11]) {
    const p = (k, y) => [Math.cos(a) * k, y, Math.sin(a) * k];
    b.add(tube([p(0.06, 2.6), p(0.66, 2.2), p(1.22, 1.74), p(1.5, 1.3), p(1.56, 0.98)], 0.03, 4, 0.05, a), '#6b563c', BARK);
  }
  straws(b, r, 60, (q) => {
    const a = q(0, 6.28);
    const [k, y] = outline[Math.floor(q(0, 10.9))];
    return [[Math.cos(a) * k * 0.98, y + 0.05, Math.sin(a) * k * 0.98], [Math.cos(a) * 0.4, 0.2, Math.sin(a) * 0.4]];
  }, 0.1);
  return b.parts();
}


function chestBody() {
  const b = builder();
  const w = 1.06;
  const d = 0.64;
  const h = 0.46;
  const t = 0.035;
  const outside = ['#7b6038', '#6f5631', '#846940'];
  for (let i = 0; i < 3; i++) {
    const y = 0.03 + (i + 0.5) * ((h - 0.03) / 3);
    const s = (h - 0.03) / 3 - 0.005;
    for (const q of [-1, 1]) {
      b.box(w, s, t, 0, y, q * (d / 2 - t / 2), outside[(i + (q > 0 ? 0 : 1)) % 3], WOOD, { skip: 'lr' });
      b.box(t, s, d, q * (w / 2 - t / 2), y, 0, outside[(i + 2) % 3], WOOD);
    }
  }
  b.box(w - 0.03, 0.03, d - 0.03, 0, 0.03, 0, '#54422a', WOOD);
  for (const x of [-0.4, 0.4]) b.box(0.09, 0.03, d, x, 0.015, 0, '#4c3b25', WOOD, { skip: 't' });
  const iron = '#4a4a46';
  for (const x of [-0.36, 0.36]) for (const q of [-1, 1]) b.box(0.055, h - 0.03, 0.012, x, h / 2 + 0.015, q * (d / 2 + 0.005), iron, METAL, { skip: q > 0 ? 'k' : 'f' });
  for (const sx of [-1, 1]) {
    for (const q of [-1, 1]) {
      b.box(0.07, h - 0.02, 0.014, sx * (w / 2 - 0.03), h / 2 + 0.01, q * (d / 2 + 0.005), iron, METAL);
      b.box(0.014, h - 0.02, 0.07, sx * (w / 2 + 0.005), h / 2 + 0.01, q * (d / 2 - 0.03), iron, METAL);
    }
    b.add(tube([[sx * 0.535, 0.33, -0.12], [sx * 0.549, 0.27, -0.09], [sx * 0.549, 0.24, 0], [sx * 0.549, 0.27, 0.09], [sx * 0.535, 0.33, 0.12]], 0.013, 5), ROPE, CLOTH);
    for (const z of [-0.12, 0.12]) b.box(0.014, 0.055, 0.055, sx * 0.537, 0.33, z, '#35342f', METAL);
  }
  b.box(0.1, 0.13, 0.014, 0, h - 0.075, d / 2 + 0.006, '#5b5a52', METAL, { skip: 'k' });
  b.box(0.03, 0.05, 0.02, 0, h - 0.09, d / 2 + 0.012, '#2a2926', METAL, { skip: 'k' });
  for (const x of [-0.36, 0.36]) b.add(tube([[x - 0.035, h, -d / 2 - 0.006], [x + 0.035, h, -d / 2 - 0.006]], 0.014, 6), '#3b3a36', METAL);
  b.box(w - 0.09, 0.24, d - 0.09, 0, 0.16, 0, '#3a4030', CLOTH, { skip: 'b' });
  b.at(-0.31, 0.3, 0.02, 0.06, () => {
    b.box(0.3, 0.12, 0.42, 0, 0.03, 0, '#5e6a44', METAL);
    b.box(0.31, 0.02, 0.43, 0, 0.075, 0, '#4d5838', METAL);
    b.box(0.12, 0.024, 0.04, 0, 0.096, 0, '#34372d', METAL, { skip: 'b' });
  });
  for (const [x, z] of [[0, -0.14], [0.09, -0.05], [-0.02, 0.03]]) {
    b.add(tube([[x, 0.27, z], [x, 0.4, z]], 0.042, 8), '#a8a491', METAL);
    capped(b, [x, 0.4, z], [0, 1, 0], 0.042, 8, '#c0bca8', METAL);
  }
  const roll = (x, z, turn, hex, k) => b.at(x, 0.27 + k, z, turn, () => {
    b.add(tube([[-0.15, 0.03, 0], [0.15, 0.03, 0]], k, 9, 0.03), hex, CLOTH);
    for (const s of [-1, 1]) capped(b, [s * 0.15, 0.03, 0], [s, 0, 0], k, 9, '#d8d2be', CLOTH);
    b.box(0.025, k * 2.04, k * 2.04, 0.06, 0.03, 0, '#7a4632', CLOTH);
  });
  roll(0.32, -0.12, 0.12, '#c9c2ab', 0.065);
  roll(0.33, 0.03, -0.08, '#8f6f4c', 0.06);
  b.at(0.2, 0.26, 0.17, 0, () => mound(b, { w: 0.5, d: 0.24, nx: 6, nz: 3, height: (x, z) => 0.09 + 0.03 * Math.sin(x * 22) * Math.cos(z * 14), hex: '#a24f38', kind: CLOTH }));
  return b.parts();
}

function chestLid() {
  const b = builder();
  const w = 1.08;
  const d = 0.66;
  const arc = [[0, 0], [0, 0.075], [0.09, 0.15], [0.22, 0.19], [0.44, 0.19], [0.57, 0.15], [d, 0.075], [d, 0]];
  const inner = arc.map(([z, y]) => [d / 2 + (z - d / 2) * 0.92, y ? y - 0.025 : 0]);
  for (let i = 0; i < arc.length - 1; i++) {
    const [z0, y0] = arc[i];
    const [z1, y1] = arc[i + 1];
    b.poly([[-w / 2, y0, z0], [w / 2, y0, z0], [w / 2, y1, z1], [-w / 2, y1, z1]].reverse(), i % 2 ? '#7f653c' : '#745a34', WOOD);
    const [a0, c0] = inner[i];
    const [a1, c1] = inner[i + 1];
    b.poly([[-w / 2 + 0.03, c0, a0], [w / 2 - 0.03, c0, a0], [w / 2 - 0.03, c1, a1], [-w / 2 + 0.03, c1, a1]], '#5b472b', WOOD, 0.8);
    const lift = ([z, y]) => [y ? y + 0.008 : y, z + (z < 0.05 ? -0.008 : z > d - 0.05 ? 0.008 : 0)];
    const [ya, za] = lift(arc[i]);
    const [yb, zb] = lift(arc[i + 1]);
    for (const x of [-0.36, 0.36]) b.poly([[x - 0.028, ya, za], [x - 0.028, yb, zb], [x + 0.028, yb, zb], [x + 0.028, ya, za]], '#4a4a46', METAL);
  }
  b.poly(arc.map(([z, y]) => [w / 2, y, z]), '#6f5631', WOOD);
  b.poly(arc.slice().reverse().map(([z, y]) => [-w / 2, y, z]), '#6f5631', WOOD);
  b.poly(inner.slice().reverse().map(([z, y]) => [w / 2 - 0.03, y, z]), '#5b472b', WOOD, 0.8);
  b.poly(inner.map(([z, y]) => [-w / 2 + 0.03, y, z]), '#5b472b', WOOD, 0.8);
  for (const q of [0.012, d - 0.012]) b.box(w, 0.012, 0.026, 0, 0, q, '#5f4a2b', WOOD);
  for (const s of [-1, 1]) b.box(0.03, 0.012, d, s * (w / 2 - 0.015), 0, d / 2, '#5f4a2b', WOOD);
  b.box(0.08, 0.1, 0.014, 0, 0.005, d + 0.008, '#5b5a52', METAL);
  b.box(0.05, 0.02, 0.026, 0, -0.03, d + 0.016, '#6f6d62', METAL);
  return b.parts();
}

export const CHEST = { body: chestBody, lid: chestLid, hinge: [0, 0.465, -0.33] };

export const FIELD_PROPS = {
  abatis: { w: 4.8, d: 1.3, h: 1.15, cover: 'low', tough: 1, stuff: 'wood', solids: [[0, 0, 4.6, 0.9, 0.94]], build: abatis },
  bigtrunk: { w: 9.4, d: 1.5, h: 1.4, cover: 'low', tough: 2, stuff: 'wood', solids: [[0.2, 0, 7.9, 1.02, 1.02], [-4.1, 0, 0.9, 1.36, 1.3]], build: bigtrunk },
  wire: { w: 5, d: 1.2, h: 1.1, cover: null, tough: 1, stuff: 'metal', thin: true, solids: [[0, 0, 4.9, 0.95, 0.98]], build: wire },
  revet: { w: 2, d: 0.16, h: 1.4, cover: null, tough: 0, stuff: 'wood', solids: [], build: revet },
  duckboard: { w: 2, d: 0.9, h: 0.1, cover: null, tough: 0, stuff: 'wood', solids: [], build: duckboard },
  ladder: { w: 0.6, d: 0.3, h: 1.8, cover: null, tough: 0, stuff: 'wood', solids: [], build: ladder },
  pillbox: { w: 6.6, d: 5.4, h: 2.5, cover: 'tall', tough: 0, stuff: 'stone', solids: [[0, -0.55, 6.3, 3.9, 2.46], [0, 0, 4.9, 5, 2.46]], build: pillbox },
  hay: { w: 1.6, d: 1.3, h: 1.4, cover: 'low', tough: 1, stuff: 'cloth', solids: [[0, 0, 1.52, 1.18, 1.3]], build: hay },
  fence: { w: 4, d: 0.12, h: 1.15, cover: null, tough: 1, stuff: 'wood', solids: [[0, 0.01, 3.98, 0.1, 1]], build: fence },
  haystack: { w: 3.2, d: 3.2, h: 2.8, cover: 'tall', tough: 2, stuff: 'cloth', solids: [[0, 0, 2.7, 2.7, 1.3], [0, 0, 1.9, 1.9, 1.85], [0, 0, 1, 1, 2.35]], build: haystack },
};
