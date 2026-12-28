import * as THREE from 'three';
import { BARK, BRICK, builder, chunk, CLOTH, CONCRETE, facade, FORMED, GLASS, METAL, mound, PLASTER, reveal, rng, RUBBLE, RUST, skin, splitWall, STONE, terraces, TILE, tube, WOOD } from './propKit.js';

const QUARTER = Math.PI / 2;
const DARK = '#0c0b0a';
const CLAY = '#7f5341';
const near = (n) => Math.round(n * 1000) / 1000;
const pick = (r, list) => list[Math.min(list.length - 1, Math.floor(r(0, list.length)))];
const mix = (a, b, t) => a.map((n, k) => n + (b[k] - n) * t);

function gableSolids(w, d, low, high, steps, x = 0) {
  return Array.from({ length: steps }, (_, k) => [x, 0, w, near(d * (1 - (k + 0.5) / steps)), near(low + ((high - low) * (k + 1)) / steps), near(low + ((high - low) * k) / steps)]);
}

function raggedSolids(wall) {
  const c = Math.round(Math.cos(wall.turn));
  const s = Math.round(Math.sin(wall.turn));
  return wall.spans.flatMap(([a, b, h]) => {
    const mid = (a + b) / 2;
    const holes = (wall.holes || []).filter((q) => q.x > a && q.x < b).map((q) => ({ ...q, x: q.x - mid, h: q.y + q.h > h - 0.25 ? h : q.h }));
    return splitWall({ x: wall.x + mid * c, z: wall.z - mid * s, turn: wall.turn, length: b - a, thick: wall.thick, y1: h, holes });
  });
}

function disc(b, at, axis, radius, sides, hex, kind, shade = 1) {
  const n = new THREE.Vector3(...axis);
  const side = new THREE.Vector3().crossVectors(Math.abs(n.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), n).normalize();
  const other = new THREE.Vector3().crossVectors(n, side);
  b.poly(Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * Math.PI * 2;
    return [0, 1, 2].map((k) => at[k] + (side.getComponent(k) * Math.cos(a) + other.getComponent(k) * Math.sin(a)) * radius);
  }), hex, kind, shade);
}

function lathe(b, points, sides, hex, kind, shade = 1, phase = 0) {
  b.add(skin(points.map(([k, y]) => Array.from({ length: sides }, (_, i) => {
    const a = phase - (i / sides) * Math.PI * 2;
    return [Math.cos(a) * k, y, Math.sin(a) * k];
  })), true), hex, kind, shade);
}

function pipe(b, points, radius, sides, hex, kind) {
  b.add(tube(points, radius, sides), hex, kind);
}

const rect = (b, x, y, w, h, z, hex, kind, shade = 1) => b.poly([[x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z]], hex, kind, shade);

function trim(b, h, t, out, hex, kind) {
  const l = h.x - h.w / 2;
  const r = h.x + h.w / 2;
  const u = h.y + h.h;
  const inside = [[l, h.y], [r, h.y], [r, u], [l, u]];
  const outside = [[l - t, h.y - t], [r + t, h.y - t], [r + t, u + t], [l - t, u + t]];
  for (let i = 0; i < 4; i++) {
    const n = (i + 1) % 4;
    if (i === 0) continue;
    const drop = h.y < 0.2 ? (p) => [p[0], Math.max(p[1], 0)] : (p) => p;
    const [a, c, d, e] = [outside[i], outside[n], inside[n], inside[i]].map(drop);
    b.poly([[...a, out], [...c, out], [...d, out], [...e, out]], hex, kind);
    b.poly([[...c, 0], [...c, out], [...a, out], [...a, 0]].reverse(), hex, kind, 0.8);
  }
}

function glazing(b, r, h, z, frame, look, full) {
  rect(b, h.x, h.y, h.w, h.h, z, frame, WOOD);
  const rowsAt = full ? [[0.05, 0.62], [0.66, 0.95]] : [[0.05, 0.95]];
  for (const s of [-1, 1]) {
    for (const [lo, hi] of rowsAt) {
      const w = h.w / 2 - 0.1;
      const x = h.x + s * (h.w / 4 - 0.01);
      const gone = look === 'b' && r() < 0.62;
      const y = h.y + h.h * lo;
      const tall = h.h * (hi - lo);
      rect(b, x, y, w, tall, z + 0.03, gone ? DARK : pick(r, ['#66757c', '#5b6b74', '#6d7a7d']), gone ? CLOTH : GLASS);
      if (!gone) continue;
      for (let i = 0; i < 3; i++) {
        const e = x + (r() < 0.5 ? -1 : 1) * w * 0.5;
        const v = y + r(0, 0.75) * tall;
        const inward = e > x ? -1 : 1;
        const p = [[e, v, z + 0.045], [e + inward * r(0.05, w * 0.6), v + r(0, tall * 0.2), z + 0.045], [e, v + r(0.08, tall * 0.35), z + 0.045]];
        b.poly(inward > 0 ? p : p.reverse(), '#7d8d94', GLASS);
      }
    }
  }
}

function leaf(b, x, y, w, h, hex, roll = 0, turn = 0, drop = 0) {
  b.box(w, h, 0.04, x, y + h / 2 - drop, 0.045, hex, WOOD, { roll, turn, skip: 'k' });
}

function wound(b, r, h, back = '#1a1613') {
  reveal(b, h, 0.02, -0.5, '#7d4a37', BRICK, 0.72);
  rect(b, h.x, h.y, h.w, h.h, -0.5, back, CLOTH);
  const steps = 5;
  const edge = [];
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let c = 0; c < 4; c++) for (let i = 0; i < steps; i++) edge.push(mix(corners[c], corners[(c + 1) % 4], i / steps));
  const outer = edge.map(([x, y], i) => {
    const k = (i % 2 ? 1.12 : 1.34) + r(-0.06, 0.24);
    const round = 1 / Math.max(0.86, Math.hypot(x, y) * 0.8);
    return [h.x + (x * h.w * k * round) / 2, Math.max(h.y + h.h / 2 + (y * h.h * k * round) / 2, 0.02), 0.022];
  });
  const inner = edge.map(([x, y]) => [h.x + (x * h.w) / 2, h.y + h.h / 2 + (y * h.h) / 2, 0.022]);
  for (let i = 0; i < edge.length; i++) {
    const n = (i + 1) % edge.length;
    b.poly([outer[i], outer[n], inner[n], inner[i]], '#8d503b', BRICK, [1, 1, 0.62, 0.62]);
  }
  for (let i = 0; i < 9; i++) {
    const [x, y] = edge[Math.floor(r(0, edge.length))];
    b.box(0.26, 0.082, 0.14, h.x + x * h.w * 0.47, h.y + h.h / 2 + y * h.h * 0.47, -0.04 - r(0, 0.1), pick(r, ['#8d503b', '#74402f', '#9a8d79']), CONCRETE, { roll: r(-0.25, 0.25), skip: 'k' });
  }
}

function fill(b, r, h, s) {
  const { wall, kind = PLASTER, shutter = '#55614c', frame = '#b9b09b', lintel = '#9c9484', full = true } = s;
  const look = h.look || 'g';
  if (look === 'W') return wound(b, r, h);
  const depth = h.depth || 0.2;
  reveal(b, h, 0, -depth, wall, kind, look === 'v' ? 0.4 : 0.82);
  if (s.trim && !h.plain) trim(b, h, 0.13, 0.045, lintel, FORMED);
  if (look === 'd') {
    rect(b, h.x, h.y, h.w, h.h, -depth, s.door || '#4f3a28', WOOD);
    for (const q of [-1, 1]) for (const [lo, hi] of [[0.08, 0.42], [0.5, 0.9]]) b.box(h.w * 0.36, h.h * (hi - lo), 0.03, h.x + q * h.w * 0.23, h.y + (h.h * (lo + hi)) / 2, -depth + 0.012, s.door || '#5b442f', WOOD, { skip: 'k', shade: 1.15 });
    b.box(0.05, 0.05, 0.06, h.x + h.w * 0.06, h.y + h.h * 0.46, -depth + 0.05, '#8d7c4f', METAL, { skip: 'k' });
    b.box(h.w + 0.5, 0.16, 0.5, h.x, 0.08, 0.2, '#8d877a', FORMED, { skip: 'kb' });
    return b;
  }
  if (look === 'v') {
    rect(b, h.x, h.y, h.w, h.h, -depth, '#080706', CLOTH);
    b.box(0.07, h.h * 0.6, 0.05, h.x + h.w * 0.1, h.y + h.h * 0.36, -depth + 0.05, '#17110c', WOOD, { roll: 0.3, skip: 'k' });
  } else glazing(b, r, h, -depth, frame, look.toLowerCase(), full);
  if (look === 'p') for (let i = 0; i < 3; i++) b.box(h.w + r(0.1, 0.3), 0.17, 0.03, h.x + r(-0.05, 0.05), h.y + h.h * (0.2 + i * 0.3), 0.03, pick(r, ['#8b6f49', '#7a603e', '#6b5437']), WOOD, { roll: r(-0.16, 0.16), skip: 'k' });
  if (look === 'S') for (const q of [-1, 1]) leaf(b, h.x + q * h.w * 0.252, h.y, h.w * 0.49, h.h, shutter);
  if (look === 'G') for (const q of [-1, 1]) leaf(b, h.x + q * h.w * 0.77, h.y, h.w * 0.49, h.h, shutter, 0, 0);
  if (look === 'B') {
    leaf(b, h.x - h.w * 0.77, h.y, h.w * 0.49, h.h, shutter);
    leaf(b, h.x + h.w * 0.8, h.y, h.w * 0.49, h.h, shutter, -0.22, 0, 0.12);
  }
  if (h.y > 0.3 && !s.bare) b.box(h.w + 0.3, 0.12, 0.16, h.x, h.y - 0.05, 0.06, lintel, FORMED, { skip: 'kb' });
  return b;
}

const row = (xs, y, w, h, looks, more = {}) => xs.map((x, i) => ({ x, y, w, h, look: looks[i], soot: looks[i] === 'v' ? 0.8 : looks[i] === 'W' ? 0.35 : 0, ...more })).filter((q) => q.look !== '.');

const around = (w, d) => [[0, d / 2, 0, w], [w / 2, 0, QUARTER, d], [0, -d / 2, Math.PI, w], [-w / 2, 0, -QUARTER, d]];

function shell(b, r, { w, d, y0 = 0, y1, sides, style, rows = [] }) {
  around(w, d).forEach(([x, z, turn, length], i) => {
    const holes = sides[i] || [];
    b.at(x, 0, z, turn, () => {
      facade(b, { length, y0, y1, holes, hex: style.wall, kind: style.kind ?? PLASTER, rows, shade: (px, py) => (py > y1 - 0.1 ? 0.66 : py < 0.1 ? 0.82 : 1) });
      for (const h of holes) fill(b, r, h, style);
    });
  });
}

function band(b, w, d, y, h, out, hex, kind) {
  for (const [x, z, turn, length] of around(w, d)) {
    b.at(x, y, z, turn, () => {
      const a = length / 2;
      const o = a + out;
      b.poly([[-o, 0, out], [o, 0, out], [o, h, out], [-o, h, out]], hex, kind);
      b.poly([[-o, h, out], [o, h, out], [a, h, 0], [-a, h, 0]], hex, kind);
      b.poly([[-a, 0, 0], [a, 0, 0], [o, 0, out], [-o, 0, out]], hex, kind, 0.55);
    });
  }
}

function quoins(b, w, d, y0, y1, hex, step = 0.46) {
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const n = Math.floor((y1 - y0) / step);
      for (let i = 0; i < n; i++) {
        const [a, c] = i % 2 ? [0.62, 0.36] : [0.36, 0.62];
        b.box(a, step - 0.05, c, sx * (w / 2 - a / 2 + 0.035), y0 + (i + 0.5) * step, sz * (d / 2 - c / 2 + 0.035), hex, FORMED, { skip: `tb${sx > 0 ? 'l' : 'r'}${sz > 0 ? 'k' : 'f'}` });
      }
    }
  }
}

function roofSide(b, r, eL, eR, tR, tL, nx, ny, { hex = CLAY, gone = [], sag = 0.05, kind = TILE, deep = 0.3 } = {}) {
  const lost = new Set(gone);
  const e1 = new THREE.Vector3(eR[0] - eL[0], eR[1] - eL[1], eR[2] - eL[2]);
  const e2 = new THREE.Vector3((tL[0] + tR[0]) / 2 - (eL[0] + eR[0]) / 2, tL[1] - eL[1], (tL[2] + tR[2]) / 2 - (eL[2] + eR[2]) / 2);
  const n = new THREE.Vector3().crossVectors(e1, e2).normalize();
  const flat = e1.clone().normalize();
  const steep = e2.clone().normalize();
  const spoiled = (i, j) => [[0, 0], [-1, 0], [0, -1], [-1, -1]].some(([p, q]) => lost.has(`${i + p}:${j + q}`));
  const points = Array.from({ length: ny + 1 }, (_, j) => Array.from({ length: nx + 1 }, (_, i) => {
    const p = mix(mix(eL, eR, i / nx), mix(tL, tR, i / nx), j / ny);
    if (i > 0 && i < nx && j > 0 && j < ny && spoiled(i, j)) {
      const a = r(-0.2, 0.2);
      const c = r(-0.2, 0.2);
      for (let k = 0; k < 3; k++) p[k] += flat.getComponent(k) * a + steep.getComponent(k) * c;
    }
    p[1] -= sag * (0.5 + 0.5 * Math.sin(p[0] * 0.9 + p[2] * 0.7));
    return p;
  }));
  const inward = (p, k) => [p[0] - n.x * k, p[1] - n.y * k, p[2] - n.z * k];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const q = [points[j][i], points[j][i + 1], points[j + 1][i + 1], points[j + 1][i]];
      if (!lost.has(`${i}:${j}`)) {
        const k = (a, c) => (spoiled(a, c) ? 0.62 : 1);
        b.poly(q, hex, kind, [k(i, j), k(i + 1, j), k(i + 1, j + 1), k(i, j + 1)]);
        continue;
      }
      b.poly(q.map((p) => inward(p, deep)), '#120e0b', WOOD, 0.7);
      for (const t of [0.22, 0.72]) b.bar(inward(mix(q[0], q[1], t), 0.13), inward(mix(q[3], q[2], t), 0.13), 0.09, 0.12, '#5b452e', WOOD, { skip: 'fkb' });
      for (const t of [0.12, 0.42, 0.75]) if (r() < 0.7) b.bar(inward(mix(q[0], q[3], t), 0.05), inward(mix(q[1], q[2], t), 0.05), 0.05, 0.03, '#77603f', WOOD, { skip: 'fkb' });
      for (const [a, c, p, m] of [[q[0], q[1], 0, -1], [q[1], q[2], 1, 0], [q[2], q[3], 0, 1], [q[3], q[0], -1, 0]]) if (!lost.has(`${i + p}:${j + m}`)) b.poly([a, c, inward(c, deep), inward(a, deep)], '#5b4030', WOOD, [0.9, 0.9, 0.25, 0.25]);
      for (let m = 0; m < 2; m++) {
        const p = inward(mix(mix(q[0], q[1], r(0.1, 0.9)), mix(q[3], q[2], r(0.1, 0.9)), r(0, 0.5)), r(0, 0.06));
        b.box(0.22, 0.03, 0.3, ...p, '#94503a', CONCRETE, { turn: r(0, 3), tilt: r(0.2, 0.8), skip: 'b' });
      }
    }
  }
  for (let i = 0; i < nx; i++) {
    const [a, c] = [points[0][i], points[0][i + 1]];
    if (!lost.has(`${i}:0`)) b.poly([[a[0], a[1] - 0.11, a[2]], [c[0], c[1] - 0.11, c[2]], c, a], '#5f4433', WOOD, 0.8);
  }
}

function ridgeCap(b, from, to, steps, sag = 0.05, hex = '#7b4836') {
  const p = Array.from({ length: steps + 1 }, (_, i) => {
    const q = mix(from, to, i / steps);
    q[1] += 0.02 - sag * (0.5 + 0.5 * Math.sin(q[0] * 0.9 + q[2] * 0.7));
    return q;
  });
  for (let i = 0; i < steps; i++) b.bar(p[i], p[i + 1], 0.27, 0.1, hex, FORMED, { skip: `b${i ? 'k' : ''}${i < steps - 1 ? 'f' : ''}` });
}

function gable(b, r, { x = 0, w, d, low, high, wallD, wallX, wall, hex, nx = 7, ny = 4, front = [], back = [], ends = [-1, 1], vent = true }) {
  const l = x - w / 2;
  const e = x + w / 2;
  roofSide(b, r, [l, low, d / 2], [e, low, d / 2], [e, high, 0], [l, high, 0], nx, ny, { hex, gone: front });
  roofSide(b, r, [e, low, -d / 2], [l, low, -d / 2], [l, high, 0], [e, high, 0], nx, ny, { hex, gone: back });
  ridgeCap(b, [l, high, 0], [e, high, 0], 4);
  const slope = (high - low) / (d / 2);
  const base = low + slope * (d / 2 - wallD / 2) - 0.12;
  for (const s of ends) {
    b.at(x + s * wallX, 0, 0, s * QUARTER, () => {
      b.poly([[-wallD / 2, low - 0.12, 0], [wallD / 2, low - 0.12, 0], [wallD / 2, base, 0], [0, high - 0.1, 0], [-wallD / 2, base, 0]], wall, PLASTER, [0.9, 0.9, 0.7, 0.75, 0.7]);
      if (vent) {
        const h = { x: 0, y: low + (high - low) * 0.3, w: 0.75, h: 0.85 };
        rect(b, 0, h.y, h.w, h.h, 0.03, '#14110e', CLOTH);
        trim(b, h, 0.1, 0.05, '#9c9484', FORMED);
        b.box(0.06, h.h, 0.03, 0, h.y + h.h / 2, 0.045, '#8b7f68', WOOD, { skip: 'ktb' });
      }
    });
    const o = x + (s * w) / 2;
    for (const q of [-1, 1]) {
      const a = [o, low, (q * d) / 2];
      const t = [o, high, 0];
      const strip = [[a[0], a[1] - 0.16, a[2]], [t[0], t[1] - 0.18, t[2]], t, a];
      b.poly(s * q > 0 ? strip : strip.reverse(), '#5f4a35', WOOD, 0.9);
    }
    const under = (q) => [[o, low - 0.1, (q * d) / 2], [x + s * wallX, low - 0.1, (q * d) / 2], [x + s * wallX, high - 0.12, 0], [o, high - 0.12, 0]];
    b.poly(s > 0 ? under(1) : under(1).reverse(), '#4c3b2a', WOOD, 0.6);
    b.poly(s > 0 ? under(-1).reverse() : under(-1), '#4c3b2a', WOOD, 0.6);
  }
  for (const q of [-1, 1]) b.poly([[l, low - 0.1, (q * wallD) / 2], [e, low - 0.1, (q * wallD) / 2], [e, low - 0.1, (q * d) / 2], [l, low - 0.1, (q * d) / 2]][q > 0 ? 'slice' : 'reverse'](), '#4c3b2a', WOOD, 0.6);
}

function chimney(b, x, z, y0, y1, w = 0.7, d = 0.6, pots = 2) {
  b.box(w, y1 - y0 - 0.3, d, x, (y0 + y1 - 0.3) / 2, z, '#8a4d39', BRICK, { skip: 'tb' });
  b.box(w + 0.14, 0.12, d + 0.14, x, y1 - 0.27, z, '#8d877a', FORMED);
  for (let i = 0; i < pots; i++) {
    const px = x + (i - (pots - 1) / 2) * 0.32;
    pipe(b, [[px, y1 - 0.22, z], [px, y1, z]], 0.1, 6, '#9a5a42', CONCRETE);
    disc(b, [px, y1 - 0.02, z], [0, 1, 0], 0.085, 6, '#0b0a09', CLOTH);
  }
}

function scatter(b, r, n, place, small = 0.12, large = 0.32) {
  for (let i = 0; i < n; i++) {
    const [x, y, z] = place(r);
    const s = r(small, large);
    const roll = r();
    if (roll < 0.45) b.box(0.25, 0.08, 0.12, x, y + 0.03, z, pick(r, ['#8d4b37', '#7a3f2e', '#9a5a44']), CONCRETE, { turn: r(0, 3), tilt: r(-0.5, 0.5), roll: r(-0.4, 0.4), skip: 'b' });
    else b.at(x, y + s * 0.18, z, 0, () => b.add(chunk(s, s * 0.62, s * 0.85, r), pick(r, ['#9b9382', '#857f72', '#b3a68c', '#8a4c39']), CONCRETE));
  }
}

function slab(b, r, x, y, z, w, d, turn, tilt, roll = 0, hex = '#8f8a7e') {
  b.box(w, 0.2, d, x, y, z, hex, FORMED, { turn, tilt, roll });
  b.at(x, y, z, turn, () => {
    for (let i = 0; i < 3; i++) {
      const px = r(-0.35, 0.35) * w;
      pipe(b, [[px, 0, d / 2 - 0.05], [px + 0.02, 0.02, d / 2 + 0.16], [px + r(-0.1, 0.1), r(-0.12, 0.14), d / 2 + 0.34]], 0.012, 3, '#5b3a28', METAL);
    }
  }, tilt, roll);
}

function heap(b, r, solids, w, d, nx, nz, x = 0, z = 0, rough = 0.07, hex = '#857c6d') {
  mound(b, { x, z, w, d, nx, nz, height: terraces(solids, r, rough, 0.5), hex, kind: RUBBLE });
}

function onHeap(solids, r) {
  const height = terraces(solids, r, 0, 0.5);
  return (x, z) => height(x, z);
}

function thickWall(b, r, wall, out, inn, end = 0) {
  const t = wall.thick / 2;
  const holes = wall.holes || [];
  b.at(wall.x, 0, wall.z, wall.turn, () => {
    facade(b, { length: wall.length + end * 2, y1: wall.y1, holes, hex: out.hex, kind: out.kind, z: t, shade: (x, y) => (y < 0.1 ? 0.82 : y > wall.y1 - 0.05 ? out.top ?? 1 : 1) });
    b.at(0, 0, 0, Math.PI, () => facade(b, { length: wall.length, y1: wall.y1, holes: holes.map((h) => ({ ...h, x: -h.x })), hex: inn.hex, kind: inn.kind, z: t, shade: (x, y) => (y < 0.1 ? 0.55 : y > wall.y1 - 0.05 ? 0.6 : 0.8) }));
    for (const h of holes) reveal(b, h, t, -t, out.hex, out.kind, 0.85, h.y > 0.05);
  });
}

function raggedWall(b, r, wall, out, inn, step = 0.45) {
  const t = wall.thick / 2;
  const holes = wall.holes || [];
  const levels = wall.rows || [0, 1, 1.6, 2.2, 2.8, 3.4, 4.2, 5, 5.8, 6.6, 7.4];
  const columns = [];
  for (const [from, to, h] of wall.spans) {
    const cuts = [from, to, ...holes.filter((q) => q.x > from && q.x < to).flatMap((q) => [q.x - q.w / 2, q.x + q.w / 2])].sort((p, q) => p - q);
    for (let i = 0; i < cuts.length - 1; i++) {
      const wide = cuts[i + 1] - cuts[i];
      const n = Math.max(1, Math.round(wide / step));
      for (let k = 0; k < n; k++) {
        const a = cuts[i] + (wide * k) / n;
        const c = cuts[i] + (wide * (k + 1)) / n;
        const hole = holes.find((q) => Math.abs((a + c) / 2 - q.x) < q.w / 2);
        const covered = hole && hole.y + hole.h <= h - 0.25;
        let top = h + Math.round(r(-1.6, 0.9) + 1.6 * Math.sin(a * 2.1 + wall.x)) * 0.082;
        if (covered) top = Math.max(top, hole.y + hole.h + 0.2);
        if (hole && !covered) top = hole.y;
        columns.push({ a, c, top: Math.min(top, wall.max ?? 99), hole: covered ? hole : null });
      }
    }
  }
  b.at(wall.x, 0, wall.z, wall.turn, () => {
    columns.forEach((q, i) => {
      const ys = [...levels.filter((y) => y < q.top - 0.06), q.top];
      for (let k = 0; k < ys.length - 1; k++) {
        const mid = (ys[k] + ys[k + 1]) / 2;
        if (q.hole && mid > q.hole.y && mid < q.hole.y + q.hole.h) continue;
        const raw = (k === ys.length - 2 && (r() < 0.8 || ys[k + 1] - ys[k] < 0.3)) || (k === ys.length - 3 && r() < 0.4);
        const lo = ys[k] < 0.1 ? 0.8 : 1;
        b.poly([[q.a, ys[k], t], [q.c, ys[k], t], [q.c, ys[k + 1], t], [q.a, ys[k + 1], t]], raw ? '#8d503b' : out.hex, raw ? BRICK : out.kind, [lo, lo, 1, 1]);
        b.poly([[q.c, ys[k], -t], [q.a, ys[k], -t], [q.a, ys[k + 1], -t], [q.c, ys[k + 1], -t]], raw ? '#8d503b' : inn.hex, raw ? BRICK : inn.kind, [lo, lo, 1, 1]);
      }
      b.poly([[q.a, q.top, t], [q.c, q.top, t], [q.c, q.top, -t], [q.a, q.top, -t]], '#96604b', BRICK);
      const before = columns[i - 1]?.c === q.a ? columns[i - 1].top : 0;
      const after = columns[i + 1]?.a === q.c ? columns[i + 1].top : 0;
      if (before < q.top - 0.01) b.poly([[q.a, before, -t], [q.a, before, t], [q.a, q.top, t], [q.a, q.top, -t]], '#8d503b', BRICK, 0.85);
      if (after < q.top - 0.01) b.poly([[q.c, after, t], [q.c, after, -t], [q.c, q.top, -t], [q.c, q.top, t]], '#8d503b', BRICK, 0.85);
    });
    for (const h of holes) {
      const covered = columns.some((q) => q.hole === h);
      if (covered) reveal(b, h, t, -t, out.hex, out.kind, 0.85, h.y > 0.05);
      if (h.y > 0.05) b.box(h.w + 0.16, 0.09, wall.thick + 0.14, h.x, h.y - 0.03, 0, '#9c9484', FORMED);
      if (covered) b.box(h.w + 0.5, 0.16, wall.thick + 0.03, h.x, h.y + h.h + 0.08, 0, '#5d4a34', WOOD);
    }
  });
}

export const SHOP = {
  walls: [
    { x: 0, z: 4.32, turn: 0, length: 11.4, thick: 0.36, y1: 3, holes: [{ x: 0, y: 0, w: 1.6, h: 2.35 }, { x: -3.15, y: 1, w: 3.2, h: 1.35 }, { x: 3.15, y: 1, w: 3.2, h: 1.35 }] },
    { x: 0, z: -4.32, turn: Math.PI, length: 11.4, thick: 0.36, y1: 3, holes: [{ x: 2.6, y: 0, w: 1.5, h: 2.3 }, { x: -2.6, y: 1, w: 1.6, h: 1.2 }] },
    { x: 5.52, z: 0, turn: QUARTER, length: 8.28, thick: 0.36, y1: 3, holes: [{ x: 1.2, y: 1, w: 1.5, h: 1.2 }] },
    { x: -5.52, z: 0, turn: -QUARTER, length: 8.28, thick: 0.36, y1: 3, holes: [{ x: -1.4, y: 1, w: 1.5, h: 1.2 }] },
  ],
  inside: [[-2.6, 0.4, 3.6, 0.7, 1.02], [3.5, -3.86, 3, 0.5, 2.1], [-5.08, 2.4, 0.5, 2.4, 2.1], [1.9, -0.2, 0.32, 0.32, 3]],
};

const opening = (x, w = 1.2) => ({ x, y: 1, w, h: 1.2 });

export const RUIN = {
  walls: [
    { x: 0, z: 5.1, turn: 0, thick: 0.4, max: 3.55, spans: [[-6.8, -4.6, 3.4], [-4.6, -2.2, 2.9], [-2.2, -0.9, 1.6], [0.9, 2.4, 1.2], [2.4, 5, 2.9], [5, 6.8, 3.4]], holes: [opening(-3.4), opening(3.7)] },
    { x: 0, z: -5.1, turn: Math.PI, thick: 0.4, max: 3.55, spans: [[-6.8, -5, 2.2], [-5, -2.6, 3.2], [-2.6, -1.4, 1.3], [0.2, 1.4, 1], [1.4, 4, 3], [4, 6.8, 3.3]], holes: [opening(-3.8), opening(2.7)] },
    { x: 6.6, z: 0, turn: QUARTER, thick: 0.4, max: 3.55, spans: [[-4.9, -2.8, 3.3], [-2.8, -0.5, 2.8], [-0.5, 0.8, 1.1], [2.4, 4.9, 2.3]], holes: [opening(-1.65)] },
    { x: -6.6, z: 0, turn: -QUARTER, thick: 0.4, max: 3.55, spans: [[-4.9, -1.5, 3.3], [-1.5, 1.2, 2.6], [1.2, 3.2, 1.2], [3.2, 4.9, 2.6]], holes: [opening(-3.2)] },
    { x: 1.2, z: 0, turn: QUARTER, thick: 0.3, max: 3.3, spans: [[-4.9, -2.7, 2.4], [-1.2, 1.4, 1.8], [3.1, 4.9, 2.8]] },
  ],
  stack: [-6.02, 0.3, 0.76, 1.5, 3.55],
  rubble: [[-3.5, -2.7, 3, 2.4, 0.42], [-3.6, -2.8, 1.8, 1.4, 0.84], [4.2, 3.3, 2.6, 1.9, 0.42], [4.4, 3.4, 1.3, 1, 0.8], [4.7, -3.3, 1.8, 2, 0.38]],
};

function ruin() {
  const r = rng(5237);
  const b = builder();
  const out = { hex: '#b9a581', kind: PLASTER };
  const tones = ['#a7a98f', '#a98f7c', '#9aa39c', '#b0a083'];
  RUIN.walls.forEach((wall, i) => raggedWall(b, r, wall, i === 4 ? { hex: '#a7a98f', kind: PLASTER } : out, { hex: tones[i % 4], kind: PLASTER }));
  b.poly([[-6.4, 0.025, 4.9], [1.05, 0.025, 4.9], [1.05, 0.025, -4.9], [-6.4, 0.025, -4.9]], '#857b6b', FORMED, 0.85);
  b.poly([[1.35, 0.025, 4.9], [6.4, 0.025, 4.9], [6.4, 0.025, -4.9], [1.35, 0.025, -4.9]], '#74624a', WOOD, 0.8);
  const [x, z, w, d, h] = RUIN.stack;
  b.box(w, h, d, x, h / 2, z, '#8d503b', BRICK, { skip: 'b' });
  b.box(0.06, 0.95, 0.95, x + w / 2 + 0.005, 0.5, z, '#0d0b0a', CLOTH, { skip: 'bl' });
  b.box(0.3, 0.12, 1.4, x + w / 2 + 0.08, 1.15, z, '#8f887a', FORMED);
  b.box(0.5, 0.08, 1.5, x + w / 2 + 0.2, 0.05, z, '#8f887a', FORMED, { skip: 'b' });
  heap(b, r, RUIN.rubble.slice(0, 2), 4.4, 3.8, 11, 10, -3.5, -2.7);
  heap(b, r, RUIN.rubble.slice(2, 4), 4, 3.2, 10, 8, 4.2, 3.3);
  heap(b, r, RUIN.rubble.slice(4), 3.1, 3.2, 7, 7, 4.75, -3.3);
  const lie = onHeap(RUIN.rubble, r);
  scatter(b, r, 34, (q) => {
    const px = q(-6, 6);
    const pz = q(-4.6, 4.6);
    return [px, Math.max(lie(px, pz), 0.02), pz];
  }, 0.12, 0.34);
  const beam = (from, to, k = 0.17) => b.bar(from, to, k, k * 1.15, pick(r, ['#4b3a28', '#3a2d21', '#5a4731']), WOOD);
  beam([-6.3, 3.05, -4.5], [-3, 0.5, -1.7]);
  beam([-5.2, 2.95, -4.95], [-4.4, 0.4, -1.4]);
  beam([-2.4, 0.75, -3.6], [-4.9, 1.1, -2.2], 0.15);
  beam([6.35, 3.1, 4.2], [3.2, 0.55, 2.6]);
  beam([5.4, 0.9, 3.9], [3, 0.3, 4.4], 0.14);
  beam([1.3, 1.7, -0.6], [4.3, 0.1, -1.6], 0.14);
  b.box(1.2, 0.06, 2.1, -2, 0.09, 3.3, '#5f4630', WOOD, { turn: 0.5, skip: 'b' });
  slab(b, r, 4.6, 0.72, 2.7, 1.6, 1.3, 0.4, 0.42);
  return b.parts();
}

export const HALF = {
  walls: [
    { x: 0, z: 5.3, turn: 0, thick: 0.4, max: 6.5, spans: [[-1.3, 0.5, 6.2], [0.5, 2, 4.3], [2, 4.4, 3.2], [4.4, 5, 1.4], [6.8, 8.7, 2.1]], holes: [opening(3.2)] },
    { x: 0, z: -5.3, turn: Math.PI, thick: 0.4, max: 7.8, spans: [[-8.7, -7.2, 2.4], [-7.2, -4.8, 3], [-4.8, -2.6, 3.8], [-2.6, -0.8, 5.2], [-0.8, 1.3, 7.4]], holes: [opening(-6)] },
    { x: 8.5, z: 0, turn: QUARTER, thick: 0.4, max: 3.4, spans: [[-5.1, -3.8, 1.9], [-3.8, -2, 1.1], [0.4, 2.6, 2.7], [2.6, 5.1, 3.1]], holes: [opening(3.8)] },
  ],
  block: [-5, 0, 7.4, 11, 9.4],
  slabs: [[-0.75, 0, 1.1, 10.2, 3.2, 2.95], [-0.85, 0, 0.9, 10.2, 6.3, 6.05], [-0.95, 0, 0.7, 10.2, 9.4, 9.15]],
  rubble: [[2.9, -2.3, 8.4, 5.6, 0.42], [2.4, -2.4, 7.4, 5, 0.84], [1.9, -2.5, 6.4, 4.4, 1.26], [1.4, -2.6, 5.4, 3.9, 1.68], [0.9, -2.7, 4.4, 3.4, 2.1], [0.4, -2.8, 3.4, 2.8, 2.5], [5.9, 3.1, 3, 2.4, 0.42], [6.1, 3.3, 1.7, 1.5, 0.84]],
};

function halfruin() {
  const r = rng(6151);
  const b = builder();
  const wall = '#b5a07e';
  const style = { wall, shutter: '#5c5348', trim: true, door: '#51392a', full: false };
  const plain = { plain: true };
  const at = [[-5, 5.5, 0, 7.4], [-8.7, 0, -QUARTER, 11], [-5, -5.5, Math.PI, 7.4]];
  const holes = [
    [...row([-2.3, 0], 1, 1.1, 1.6, 'gb'), { x: 2.3, y: 0.02, w: 1.2, h: 2.4, look: 'd', depth: 0.3 }, ...row([-2.3, 0, 2.3], 4.1, 1.1, 1.5, 'GvB'), ...row([-2.3, 0, 2.3], 7.1, 1.1, 1.4, 'SGv')],
    [...row([-3.4, 0, 3.4], 1, 1.1, 1.5, 'gpb', plain), ...row([-3.4, 3.4], 4.1, 1.1, 1.5, 'gg', plain), ...row([-3.4, 0, 3.4], 7.1, 1.1, 1.4, 'bgg', plain)],
    [...row([-2.3, 0, 2.3], 1, 1.1, 1.5, 'vgp', plain), ...row([-2.3, 0, 2.3], 4.1, 1.1, 1.5, 'bgg', plain), ...row([0, 2.3], 7.1, 1.1, 1.4, 'gb', plain)],
  ];
  at.forEach(([x, z, turn, length], i) => b.at(x, 0, z, turn, () => {
    facade(b, { length, y1: 9.4, holes: holes[i], hex: wall, kind: PLASTER, rows: [9], shade: (px, py) => (py > 9.3 ? 0.66 : py < 0.1 ? 0.8 : 1) });
    for (const h of holes[i]) fill(b, r, h, style);
    for (const y of [3.05, 6.15]) b.box(length, 0.14, 0.08, 0, y, 0.03, '#9f947e', FORMED, { skip: 'klr' });
    b.box(length, 0.5, 0.07, 0, 0.25, 0.03, '#8a8374', FORMED, { skip: 'kblr' });
  }));
  const papers = ['#8fa08d', '#b08a78', '#8d9aa6'];
  for (let k = 0; k < 3; k++) {
    const y0 = k ? HALF.slabs[k - 1][4] : 0;
    const y1 = k === 2 ? 9.4 : HALF.slabs[k][5];
    b.at(-1.3, 0, 0, QUARTER, () => {
      const door = { x: k === 1 ? 2.6 : -2.4, y: y0, w: 1, h: 2.1 };
      const split = k === 1 ? 0.6 : -0.4;
      for (const [a, c, hex] of [[-5.1, split, papers[k]], [split, 5.1, papers[(k + 1) % 3]]]) facade(b, { x: (a + c) / 2, length: c - a, y0, y1, holes: door.x > a && door.x < c ? [door] : [], hex, kind: PLASTER, shade: (x, y) => (y > y1 - 0.1 ? 0.5 : 0.75) });
      rect(b, door.x, door.y, door.w, door.h, -0.1, '#0c0a09', CLOTH);
      trim(b, { ...door, y: Math.max(door.y, 0.21) }, 0.1, 0.04, '#6a5038', WOOD);
      if (k) b.box(0.18, y1 - y0, 0.75, split, (y0 + y1) / 2, 0.36, '#9a8d76', BRICK, { skip: 'k' });
      rect(b, split + (k === 1 ? -2.2 : 2), y0 + 1.3, 0.62, 0.48, 0.03, '#54402b', WOOD);
      rect(b, split + (k === 1 ? -2.2 : 2), y0 + 1.36, 0.5, 0.36, 0.036, '#8b8a72', CLOTH);
    });
  }
  for (const [x, , w, d, top, low] of HALF.slabs) {
    const n = 11;
    const left = x - w / 2;
    const edge = Array.from({ length: n + 1 }, () => left + w + r(-0.42, 0.34));
    for (let i = 0; i < n; i++) {
      const z0 = d / 2 - (d * i) / n;
      const z1 = d / 2 - (d * (i + 1)) / n;
      b.poly([[left, top, z0], [edge[i], top, z0], [edge[i + 1], top, z1], [left, top, z1]], '#7b6547', WOOD);
      b.poly([[left, low, z1], [edge[i + 1], low, z1], [edge[i], low, z0], [left, low, z0]], '#9a907c', PLASTER, 0.5);
      b.poly([[edge[i], low, z0], [edge[i + 1], low, z1], [edge[i + 1], top, z1], [edge[i], top, z0]], '#8a8375', RUBBLE);
    }
    for (let i = 0; i < 4; i++) b.bar([left, low + 0.12, 3.8 - i * 2.5], [left + w + r(0.1, 0.7), low + 0.08 - r(0, 0.14), 3.8 - i * 2.5 + r(-0.1, 0.1)], 0.13, 0.17, '#46362a', WOOD, { skip: 'k' });
  }
  HALF.walls.forEach((w, i) => raggedWall(b, r, w, { hex: wall, kind: PLASTER }, { hex: ['#a98f7c', '#98a094', '#a7a08a'][i], kind: PLASTER }, 0.55));
  b.at(-5, 0, 0, 0, () => gable(b, r, { w: 7.6, d: 12, low: 9.25, high: 12.4, wallD: 11, wallX: 3.7, wall, nx: 6, ny: 4, front: ['5:1', '5:2', '4:2', '5:0'], back: ['5:2', '5:1', '2:1'], ends: [-1, 1] }));
  chimney(b, -6.6, 1.2, 11.2, 12.7, 0.8, 0.6, 2);
  heap(b, r, HALF.rubble.slice(0, 6), 9.9, 7.6, 20, 15, 3.7, -1.9, 0.09);
  heap(b, r, HALF.rubble.slice(6), 4.4, 3.6, 10, 8, 5.9, 3.1);
  b.poly([[-1.3, 0.02, 5.1], [8.3, 0.02, 5.1], [8.3, 0.02, -5.1], [-1.3, 0.02, -5.1]], '#7a7061', FORMED, 0.8);
  const lie = onHeap(HALF.rubble, r);
  scatter(b, r, 40, (q) => {
    const px = q(-0.8, 8);
    const pz = q(-4.8, 4.6);
    return [px, Math.max(lie(px, pz), 0.02), pz];
  }, 0.14, 0.4);
  slab(b, r, 3.2, 1.3, -0.5, 2.2, 1.5, 0.2, 0.5);
  slab(b, r, 6.2, 0.42, -4.1, 1.7, 1.3, -0.6, 0.22, 0.12);
  slab(b, r, -0.4, 1.35, 1.1, 0.95, 1.9, 0.1, 0.62);
  for (const [f, t] of [[[-1.1, 5.6, -4], [2.4, 1.9, -2.2]], [[-0.9, 3, 2.4], [1.9, 0.2, 3.1]], [[4.4, 1.4, -3.4], [7.2, 0.25, -1.6]], [[5, 0.9, 3.6], [7.4, 0.4, 2.4]]]) b.bar(f, t, 0.16, 0.19, pick(r, ['#4b3a28', '#5a4731']), WOOD);
  return b.parts();
}

const high = (x) => ({ x, y: 3.1, w: 1.9, h: 1.25 });

export const WAREHOUSE = {
  walls: [
    { x: 0, z: 6.5, turn: 0, length: 19.6, thick: 0.4, y1: 5, holes: [{ x: 0, y: 0, w: 4.2, h: 3.8 }, high(-7.4), high(-4.4), high(4.4), high(7.4)] },
    { x: 0, z: -6.5, turn: Math.PI, length: 19.6, thick: 0.4, y1: 5, holes: [{ x: 0, y: 0, w: 4.2, h: 3.8 }, high(-7.4), high(-4.4), high(4.4), high(7.4)] },
    { x: 9.6, z: 0, turn: QUARTER, length: 12.6, thick: 0.4, y1: 5, holes: [high(-4.4), high(-1.5), high(1.5), high(4.4)] },
    { x: -9.6, z: 0, turn: -QUARTER, length: 12.6, thick: 0.4, y1: 5, holes: [high(-4.4), high(-1.5), high(1.5), high(4.4), { x: 3, y: 0, w: 1.5, h: 2.3 }] },
  ],
  pillars: [[-4.6, -2.3], [4.6, -2.3], [-4.6, 2.3], [4.6, 2.3]].map(([x, z]) => [x, z, 0.45, 0.45, 5]),
  crates: [[-7.4, -4.4, 2.7, 1.8, 1.2], [-7.8, -4.4, 1.4, 1.4, 2.2], [-4.4, 4.7, 2.2, 1.4, 1.1], [7.2, 1, 1.5, 2.8, 1.25], [7.3, 4.8, 2, 1.6, 0.9], [4.2, -5, 2.4, 1.2, 1.3]],
  roof: [1, -1].flatMap((s) => [[0, near(s * 5.83), 20, 2.33, 5.45, 4.95], [0, near(s * 3.5), 20, 2.33, 5.95, 5.4], [0, near(s * 1.17), 20, 2.33, 6.45, 5.9]]),
};

function chest(b, w, h, d, x, y, z, turn, hex) {
  b.at(x, y, z, turn, () => {
    b.box(w - 0.05, h - 0.05, d - 0.05, 0, h / 2, 0, hex, WOOD, { skip: 'b' });
    const t = 0.09;
    const edge = '#5f4b30';
    for (const s of [-1, 1]) {
      for (const v of [t / 2, h - t / 2]) b.box(w, t, 0.05, 0, v, s * (d / 2 - 0.02), edge, WOOD, { skip: `b${s > 0 ? 'k' : 'f'}` });
      for (const q of [-1, 1]) b.box(t, h, 0.05, q * (w / 2 - t / 2), h / 2, s * (d / 2 - 0.015), edge, WOOD, { skip: `bt${s > 0 ? 'k' : 'f'}` });
      b.box(0.05, t, d, s * (w / 2 - 0.02), h - t / 2, 0, edge, WOOD, { skip: `bfk${s > 0 ? 'l' : 'r'}` });
    }
    b.bar([-w / 2 + 0.1, 0.1, d / 2], [w / 2 - 0.1, h - 0.1, d / 2], 0.03, 0.09, edge, WOOD, { skip: 'fk' });
  });
}

function warehouse() {
  const r = rng(7079);
  const b = builder();
  const out = { hex: '#7e4b39', kind: BRICK, top: 0.7 };
  const inn = { hex: '#9c8f7c', kind: BRICK };
  WAREHOUSE.walls.forEach((wall, i) => {
    thickWall(b, r, wall, out, inn, i > 1 ? 0.4 : 0);
    b.at(wall.x, 0, wall.z, wall.turn, () => {
      for (const h of wall.holes) {
        if (h.y < 1) continue;
        b.box(h.w + 0.16, 0.1, 0.52, h.x, h.y - 0.04, 0, '#8f897b', FORMED, { skip: 'b' });
        rect(b, h.x, h.y + h.h, h.w + 0.3, 0.2, 0.215, '#7a4433', BRICK, 0.8);
        for (const q of [-0.32, 0, 0.32]) b.box(0.035, h.h, 0.035, h.x + q * h.w * 0.78, h.y + h.h / 2, 0, '#3d3f3b', METAL, { skip: 'tb' });
        b.box(h.w, 0.035, 0.035, h.x, h.y + h.h * 0.52, 0, '#3d3f3b', METAL, { skip: 'lr' });
        for (let c = 0; c < 8; c++) {
          if (r() < 0.62) continue;
          const px = h.x + ((c % 4) - 1.5) * h.w * 0.25;
          const py = h.y + (c < 4 ? 0.03 : h.h * 0.53);
          rect(b, px, py, h.w * 0.22, h.h * 0.44, 0.006, '#75858a', GLASS);
          b.at(px, py, -0.006, Math.PI, () => rect(b, 0, 0, h.w * 0.22, h.h * 0.44, 0, '#75858a', GLASS));
        }
      }
      const posts = i < 2 ? [-9.5, -5.9, -2.75, 2.75, 5.9, 9.5] : [-2.95, 0, 2.95];
      for (const x of posts) if (!(i === 3 && x > 2)) b.box(0.5, 4.75, 0.14, x, 2.375, 0.26, '#824836', BRICK, { skip: 'kb' });
      b.box(wall.length + (i > 1 ? 0.8 : 0), 0.26, 0.12, 0, 4.87, 0.25, '#8f897b', FORMED, { skip: 'k' });
      const spans = i < 2 ? [[-9.8, -2.1], [2.1, 9.8]] : i === 2 ? [[-6.7, 6.7]] : [[-6.7, 2.25], [3.75, 6.7]];
      for (const [a, c] of spans) b.box(c - a, 0.42, 0.08, (a + c) / 2, 0.21, 0.23, '#7f7a6e', FORMED, { skip: 'kb' });
    });
  });
  for (const turn of [0, Math.PI]) {
    b.at(0, 0, 0, turn, () => {
      b.box(9.2, 0.12, 0.08, 0, 3.98, 6.8, '#3f403c', METAL, { skip: 'k' });
      for (const s of [-1, 1]) {
        const open = turn && s > 0 ? 2.55 : 3.22;
        b.at(s * open, 0.06, 6.84, 0, () => {
          b.box(2.15, 3.82, 0.06, 0, 1.91, 0, turn ? '#5e6a62' : '#6b5a48', RUST, { skip: 'b', roll: s > 0 ? 0.012 : 0 });
          for (const y of [0.2, 1.9, 3.6]) b.box(2.15, 0.12, 0.04, 0, y, 0.045, '#4a4138', RUST, { skip: 'k' });
          b.bar([-0.98, 0.3, 0.045], [0.98, 1.85, 0.045], 0.03, 0.1, '#4a4138', RUST, { skip: 'fk' });
        });
      }
      b.box(4.5, 0.3, 0.46, 0, 3.94, 6.5, '#8f897b', FORMED, { skip: 'b' });
      b.box(4.2, 0.05, 0.9, 0, 0.025, 6.6, '#7f7a6e', FORMED, { skip: 'b' });
    });
  }
  b.poly([[-9.4, 0.02, 6.4], [9.4, 0.02, 6.4], [9.4, 0.02, -6.4], [-9.4, 0.02, -6.4]], '#7d786c', FORMED, 0.8);
  const nx = 10;
  const ny = 3;
  const lost = [new Set(['6:1', '7:1', '6:2']), new Set(['2:1', '2:0'])];
  const top = (z) => 6.45 - (Math.abs(z) / 7) * 1.42;
  for (const s of [1, -1]) {
    const gone = lost[s > 0 ? 0 : 1];
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) {
        if (gone.has(`${i}:${j}`)) continue;
        const [xa, xc] = [-10 + (20 * i) / nx, -10 + (20 * (i + 1)) / nx];
        const [za, zc] = [s * 7 * (1 - j / ny), s * 7 * (1 - (j + 1) / ny)];
        const cut = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([p, q]) => gone.has(`${i + p}:${j + q}`)) ? 0.72 : 1;
        const up = [[xa, top(za), za], [xc, top(za), za], [xc, top(zc), zc], [xa, top(zc), zc]];
        const down = up.map(([x, y, z]) => [x, y - 0.12, z]);
        b.poly(s > 0 ? up : up.slice().reverse(), '#7a4b3b', TILE, cut);
        b.poly(s > 0 ? down.slice().reverse() : down, '#6d583d', WOOD, 0.62);
        for (const [p, q, a, c] of [[0, -1, 0, 1], [1, 0, 1, 2], [0, 1, 2, 3], [-1, 0, 3, 0]]) {
          if (!gone.has(`${i + p}:${j + q}`) && !(j + q < 0) && i + p >= 0 && i + p < nx) continue;
          const f = [down[a], down[c], up[c], up[a]];
          b.poly(s > 0 ? f : f.reverse(), '#5d4330', WOOD, 0.8);
        }
      }
    }
    for (const j of [1, 2]) b.bar([-9.4, top((7 * j) / 3) - 0.2, (s * 7 * j) / 3], [9.4, top((7 * j) / 3) - 0.2, (s * 7 * j) / 3], 0.12, 0.16, '#4d3c2a', WOOD, { skip: 'fk' });
  }
  ridgeCap(b, [-10, 6.44, 0], [10, 6.44, 0], 1, 0);
  for (const s of [-1, 1]) b.at(s * 9.6, 0, 0, s * QUARTER, () => {
    b.poly([[-6.7, 5, 0.2], [6.7, 5, 0.2], [0, 6.36, 0.2]], '#8a4e3a', BRICK, 0.9);
    b.poly([[6.4, 5, -0.2], [-6.4, 5, -0.2], [0, 6.3, -0.2]], '#9c8f7c', BRICK, 0.6);
  });
  for (const x of [-4.6, 0, 4.6]) {
    b.bar([x, 4.92, -6.4], [x, 4.92, 6.4], 0.16, 0.2, '#4d3c2a', WOOD, { skip: 'fk' });
    b.box(0.13, 1.3, 0.13, x, 5.6, 0, '#4d3c2a', WOOD, { skip: 'tb' });
    for (const s of [-1, 1]) {
      b.bar([x, 4.95, s * 6.3], [x, 6.2, 0], 0.13, 0.16, '#4d3c2a', WOOD, { skip: 'fk' });
      b.bar([x, 4.95, s * 0.2], [x, 5.55, s * 2.9], 0.1, 0.12, '#4d3c2a', WOOD, { skip: 'fk' });
    }
  }
  for (const [x, z, w, d, h] of WAREHOUSE.pillars) {
    b.box(w, h - 0.15, d, x, (h - 0.15) / 2, z, '#8b8679', FORMED, { skip: 'tb' });
    b.box(w + 0.14, 0.5, d + 0.14, x, 0.25, z, '#77736a', FORMED, { skip: 'b' });
  }
  const tones = ['#8a6f48', '#7b633f', '#94794f', '#6b6a4c'];
  const place = (w, h, d, x, y, z, turn = 0) => chest(b, w, h, d, x, y, z, turn, pick(r, tones));
  place(1.4, 1.2, 1.6, -7.95, 0, -4.4, 0.03);
  place(1.15, 1.1, 1.4, -6.62, 0, -4.35, -0.05);
  place(1.25, 1, 1.25, -7.8, 1.2, -4.4, 0.1);
  place(1.1, 1.1, 1.25, -4.95, 0, 4.7, -0.04);
  place(0.98, 0.9, 1.1, -3.82, 0, 4.72, 0.06);
  place(1.35, 1.25, 1.35, 7.2, 0, 0.28, 0.02);
  place(1.4, 1.1, 1.3, 7.2, 0, 1.68, -0.04);
  place(2.35, 1.3, 1.1, 4.2, 0, -5, 0.02);
  b.at(7.3, 0, 4.8, 0, () => {
    b.box(1.9, 0.14, 1.5, 0, 0.07, 0, '#6b5437', WOOD, { skip: 'b' });
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) b.box(0.58, 0.24, 1.32, (i - 1) * 0.62 + r(-0.02, 0.02), 0.27 + j * 0.24, r(-0.04, 0.04), pick(r, ['#a59a80', '#978b70', '#b0a68c']), CLOTH, { taper: 0.92, skip: 'b' });
  });
  for (const [x, z] of [[-2.7, -5.5], [-3.2, -5.2], [8.6, -5.6]]) b.at(x, 0, z, r(0, 3), () => {
    lathe(b, [[0.29, 0], [0.3, 0.3], [0.29, 0.32], [0.3, 0.6], [0.29, 0.62], [0.3, 0.88]], 10, pick(r, ['#55665a', '#7a4d38']), RUST);
    disc(b, [0, 0.86, 0], [0, 1, 0], 0.29, 10, '#4c4a42', RUST);
  });
  scatter(b, r, 26, (q) => [q(1, 6.4), 0.02, q(1.4, 5.6)], 0.12, 0.32);
  scatter(b, r, 12, (q) => [q(-7, -4), 0.02, q(-3, 0)], 0.1, 0.28);
  b.bar([3, 0.05, 2.8], [6.2, 0.32, 3.8], 0.15, 0.17, '#4d3c2a', WOOD);
  b.bar([2.6, 0.12, 4.4], [4.4, 0.1, 2.2], 0.12, 0.14, '#5b482f', WOOD);
  return b.parts();
}

function dial(b, r, radius) {
  disc(b, [0, 0, 0.05], [0, 0, 1], radius, 20, '#c4bca6', METAL);
  b.add(skin([[radius, 0.03], [radius + 0.13, 0.13], [radius + 0.02, 0.16], [radius - 0.05, 0.05]].map(([k, z]) => Array.from({ length: 20 }, (_, i) => [Math.cos((i / 20) * Math.PI * 2) * k, Math.sin((i / 20) * Math.PI * 2) * k, z])).reverse(), true), '#6a5c42', METAL);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    b.at(0, 0, 0.065, 0, () => rect(b, 0, radius * 0.76, i % 3 ? 0.05 : 0.1, radius * 0.17, 0, '#2a2622', METAL), 0, a);
  }
  b.at(0, 0, 0.09, 0, () => rect(b, 0, -0.12, 0.1, radius * 0.66, 0, '#1f1c1a', METAL), 0, 1.15);
  b.at(0, 0, 0.1, 0, () => rect(b, 0, -0.16, 0.07, radius * 0.92, 0, '#1f1c1a', METAL), 0, -0.42);
}

function tower() {
  const r = rng(8111);
  const b = builder();
  const wall = '#b3a382';
  const style = { wall, bare: true, full: false, trim: true };
  const slit = (x, y, look = 'v') => ({ x, y, w: 0.62, h: 1.5, look, soot: look === 'v' ? 0.35 : 0, depth: 0.35 });
  const door = { x: 0, y: 0.3, w: 1.5, h: 2.6, look: 'd', depth: 0.4 };
  shell(b, r, {
    w: 7.2, d: 7.2, y0: 0, y1: 16.2, style, rows: [1.1, 5.4, 10.6], sides: [
      [door, slit(0, 6.3), slit(0, 9)],
      [slit(0, 3.4, 'g'), slit(0, 7.3), { x: 1.3, y: 10.4, w: 2, h: 2.4, look: 'W', soot: 0.35 }],
      [slit(0, 4.4), slit(0, 8.4, 'b')],
      [slit(0, 3.4), slit(0, 7.3, 'g')],
    ],
  });
  for (const [x, z, turn, length] of around(7.8, 7.8)) b.at(x, 0, z, turn, () => {
    const holes = turn === 0 ? [{ x: 0, y: 0, w: 2.2, h: 1.05 }] : [];
    facade(b, { length, y1: 1.05, holes, hex: '#8b8576', kind: FORMED, shade: (px, py) => (py < 0.1 ? 0.8 : 1) });
    for (const s of holes.length ? [-1, 1] : []) b.poly([[s * 1.1, 0, 0], [s * 1.1, 1.05, 0], [s * 1.1, 1.05, -0.3], [s * 1.1, 0, -0.3]][s > 0 ? 'reverse' : 'slice'](), '#8b8576', FORMED, 0.8);
    b.poly([[-length / 2, 1.05, 0], [length / 2, 1.05, 0], [length / 2 - 0.3, 1.2, -0.3], [-length / 2 + 0.3, 1.2, -0.3]], '#99927f', FORMED);
  });
  b.box(2.1, 0.3, 0.72, 0, 0.15, 3.66, '#8d877a', FORMED, { skip: 'kb' });
  quoins(b, 7.2, 7.2, 1.2, 16, '#99907c', 0.78);
  band(b, 7.2, 7.2, 5.3, 0.22, 0.09, '#a0967f', FORMED);
  band(b, 7.2, 7.2, 11.2, 0.22, 0.09, '#a0967f', FORMED);
  band(b, 7.2, 7.2, 16, 0.4, 0.28, '#a0967f', FORMED);
  around(7.2, 7.2).forEach(([x, z, turn], i) => b.at(x, 13.65, z, turn, () => {
    if (i !== 1) dial(b, r, 1.35);
    else {
      dial(b, r, 1.2);
      b.box(0.5, 0.4, 0.08, 0.7, -0.8, 0.1, '#15110f', CLOTH, { roll: 0.5, skip: 'k' });
    }
  }));
  b.poly([[-3.65, 16.38, 3.65], [3.65, 16.38, 3.65], [3.65, 16.38, -3.65], [-3.65, 16.38, -3.65]], '#99907c', FORMED);
  const w = 6.5;
  const t = 0.62;
  const h = { x: 0, y: 17.2, w: 2.5, h: 2.7 };
  for (const [x, z, turn] of around(w, w)) {
    b.at(x, 0, z, turn, () => {
      const arch = (depth, flip) => {
        const n = 6;
        const spring = h.y + h.h - 1.25;
        for (const s of [-1, 1]) {
          const pts = [[s * 1.25, h.y + h.h, depth]];
          for (let i = 0; i <= n; i++) pts.push([s * 1.25 * Math.cos((i / n) * QUARTER), spring + 1.25 * Math.sin((i / n) * QUARTER), depth]);
          b.poly((s > 0) === flip ? pts : pts.reverse(), wall, PLASTER, flip ? 0.55 : 1);
        }
      };
      facade(b, { length: w, y0: 16.3, y1: 20.4, holes: [h], hex: wall, kind: PLASTER, shade: (px, py) => (py > 20.3 ? 0.62 : 1) });
      arch(0, false);
      arch(-t, true);
      b.at(0, 0, 0, Math.PI, () => facade(b, { length: w - t * 2, y0: 16.3, y1: 20.4, holes: [h], hex: wall, kind: PLASTER, z: t, shade: () => 0.55 }));
      const spring = h.y + h.h - 1.25;
      const ring = Array.from({ length: 13 }, (_, i) => [1.25 * Math.cos((i / 12) * Math.PI), spring + 1.25 * Math.sin((i / 12) * Math.PI)]);
      for (let i = 0; i < 12; i++) b.poly([[...ring[i], 0], [...ring[i + 1], 0], [...ring[i + 1], -t], [...ring[i], -t]].reverse(), '#a89b80', PLASTER, 0.62);
      for (const s of [-1, 1]) b.poly([[s * 1.25, h.y, 0], [s * 1.25, h.y, -t], [s * 1.25, spring, -t], [s * 1.25, spring, 0]][s > 0 ? 'reverse' : 'slice'](), '#a89b80', PLASTER, 0.8);
      b.box(2.8, 0.14, 0.9, 0, h.y - 0.05, -0.28, '#99907c', FORMED);
      for (let i = 0; i < 5; i++) b.box(0.07, 0.72, 0.07, (i - 2) * 0.46, h.y + 0.38, -0.2, '#8d8573', FORMED, { skip: 'tb' });
      b.box(2.5, 0.1, 0.16, 0, h.y + 0.78, -0.2, '#99907c', FORMED);
    });
  }
  b.poly([[-2.6, 17.1, 2.6], [2.6, 17.1, 2.6], [2.6, 17.1, -2.6], [-2.6, 17.1, -2.6]], '#6d5a42', WOOD, 0.6);
  b.poly([[-2.6, 20.35, -2.6], [2.6, 20.35, -2.6], [2.6, 20.35, 2.6], [-2.6, 20.35, 2.6]], '#4d3c2a', WOOD, 0.4);
  b.bar([-2.7, 19.95, 0], [2.7, 19.95, 0], 0.22, 0.26, '#4d3c2a', WOOD);
  b.at(0.1, 18.35, 0, 0.3, () => {
    lathe(b, [[0.72, 0], [0.66, 0.1], [0.5, 0.42], [0.4, 0.85], [0.3, 1.06], [0.1, 1.16], [0.02, 1.4]], 12, '#6f6238', METAL);
    lathe(b, [[0.1, 1.1], [0.38, 0.8], [0.66, 0.02]], 12, '#2b2618', METAL);
    pipe(b, [[0, 0.8, 0], [0, -0.1, 0]], 0.06, 5, '#3a3428', METAL);
  }, 0.12);
  band(b, w, w, 20.05, 0.4, 0.3, '#a0967f', FORMED);
  const tiers = [[3.72, 20.42], [2.55, 21.7], [1.35, 23.6], [0.16, 25.3]];
  for (let k = 0; k < 3; k++) {
    const [a, y0] = tiers[k];
    const [c, y1] = tiers[k + 1];
    around(2, 2).forEach(([, , turn], i) => b.at(0, 0, 0, turn, () => {
      roofSide(b, r, [-a, y0, a], [a, y0, a], [c, y1, c], [-c, y1, c], 4, 2, { sag: 0, hex: '#7a4b3b', gone: k === 1 && i === 0 ? ['2:0', '2:1'] : k === 0 && i === 3 ? ['1:1'] : [], deep: 0.2 });
    }));
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let k = 0; k < 3; k++) b.bar([sx * tiers[k][0], tiers[k][1], sz * tiers[k][0]], [sx * tiers[k + 1][0], tiers[k + 1][1], sz * tiers[k + 1][0]], 0.16, 0.1, '#6b3b2c', FORMED, { skip: 'bfk' });
  pipe(b, [[0, 25.1, 0], [0, 26, 0]], 0.035, 4, '#4f4a3c', METAL);
  b.at(0, 25.3, 0, 0, () => lathe(b, [[0.02, 0], [0.15, 0.06], [0.19, 0.16], [0.15, 0.27], [0.03, 0.33]], 8, '#7d6b3a', METAL));
  b.at(0, 25.86, 0, 0.6, () => {
    b.box(0.8, 0.03, 0.03, 0, 0, 0, '#4f4a3c', METAL);
    for (const s of [0, 1]) b.at(0, 0, 0, s * Math.PI, () => b.poly([[s ? -0.5 : 0.28, -0.1, 0.012], [s ? -0.28 : 0.5, s ? -0.1 : 0, 0.012], [s ? -0.28 : 0.28, 0.1, 0.012]], '#4f4a3c', METAL));
  });
  return b.parts();
}

const BITS = [[0, 0, 3.4, 2.4, 0.4], [0.1, 0, 2.5, 1.7, 0.74], [0.2, 0.05, 1.5, 1, 1.02]];
const PILE = [[0, 0, 5.8, 4.3, 0.45], [0, 0, 5, 3.6, 0.9], [-0.1, 0.05, 4, 2.8, 1.35], [-0.2, 0.05, 2.9, 2, 1.8], [-0.25, 0, 1.7, 1.2, 2.1]];

function rubble() {
  const r = rng(907);
  const b = builder();
  heap(b, r, BITS, 4, 3, 15, 11);
  const lie = onHeap(BITS, r);
  scatter(b, r, 30, (q) => {
    const x = q(-1.75, 1.75);
    const z = q(-1.25, 1.25);
    return [x, Math.max(lie(x, z) - 0.02, 0), z];
  }, 0.12, 0.3);
  slab(b, r, -0.8, 0.62, 0.5, 0.95, 0.7, 0.4, 0.38);
  b.bar([-1.3, 0.35, -0.7], [1.2, 0.72, -0.4], 0.12, 0.14, '#5a4731', WOOD);
  b.bar([0.6, 0.6, 0.9], [1.5, 0.25, 0.2], 0.08, 0.1, '#6b5539', WOOD);
  return b.parts();
}

function rubblepile() {
  const r = rng(1361);
  const b = builder();
  heap(b, r, PILE, 6.5, 5, 20, 15, 0, 0, 0.08);
  const lie = onHeap(PILE, r);
  scatter(b, r, 44, (q) => {
    const x = q(-2.9, 2.9);
    const z = q(-2.1, 2.1);
    return [x, Math.max(lie(x, z) - 0.03, 0), z];
  }, 0.14, 0.42);
  slab(b, r, 1.7, 1.05, 0.9, 1.5, 1.1, 0.5, 0.5);
  slab(b, r, -1.7, 1.35, -0.8, 1.2, 1.1, 3.4, 0.42);
  b.bar([-2.3, 0.75, 1.1], [0.8, 1.85, 0.4], 0.15, 0.18, '#4f3d29', WOOD);
  b.bar([0.2, 1.7, -0.9], [2.4, 0.7, -1.3], 0.13, 0.15, '#5a4731', WOOD);
  for (const [x, z] of [[0.6, 1.2], [-0.9, 0.6]]) pipe(b, [[x, 1, z], [x + 0.1, 1.7, z + 0.15], [x + 0.3, 1.95, z + 0.2]], 0.02, 4, '#5e3a28', METAL);
  return b.parts();
}

const LOW = { x: 0, z: 0, turn: 0, thick: 0.4, max: 1.34, rows: [0, 0.5], spans: [[-2.45, -1.5, 1.05], [-1.5, 0.3, 1.28], [0.3, 1.4, 1.1], [1.4, 2.45, 0.85]] };

function brokenwall() {
  const r = rng(1553);
  const b = builder();
  raggedWall(b, r, LOW, { hex: '#b9a581', kind: PLASTER }, { hex: '#a7a08a', kind: PLASTER }, 0.32);
  scatter(b, r, 12, (q) => [q(-2.3, 2.3), 0, (q() < 0.5 ? -1 : 1) * 0.15], 0.1, 0.16);
  return b.parts();
}

function tyre(b, x, y, z, radius, wide, { turn = 0, tilt = 0, roll = 0, sides = 12, hub = '#4a4540', flat = 0, kind = RUST, out = 1 } = {}) {
  b.at(x, y, z, turn, () => {
    const whole = [[0.58, -0.4], [0.92, -0.5], [1, -0.3], [1, 0.3], [0.92, 0.5], [0.58, 0.4]];
    const k = hub ? (out > 0 ? whole.slice(2) : whole.slice(0, 4)) : whole;
    b.add(skin(k.map(([q, s]) => Array.from({ length: sides }, (_, i) => {
      const a = (i / sides) * Math.PI * 2;
      const py = Math.sin(a) * q * radius;
      return [Math.cos(a) * q * radius, Math.max(py, -radius + flat), s * wide * (py < -radius * 0.6 && flat ? 1.25 : 1)];
    })), true), '#262422', CLOTH);
    if (hub) disc(b, [0, 0, out * wide * 0.3], [0, 0, out], radius * 0.62, 9, hub, kind);
  }, tilt, roll);
}

function barricade() {
  const r = rng(1777);
  const b = builder();
  b.at(-1.3, 0.5, 0.12, 0.08, () => {
    b.box(1.5, 0.06, 0.95, 0, 0, 0.02, '#7d5d3b', WOOD);
    for (const x of [-0.65, 0.65]) for (const z of [-0.4, 0.4]) b.box(0.07, 0.62, 0.07, x, -0.33, z, '#674a2e', WOOD, { skip: 't' });
  }, 1.42);
  b.at(0.2, 0.62, 0.18, -0.06, () => {
    b.box(0.95, 2.05, 0.06, 0, 0, 0, '#5d6b63', WOOD);
    for (const [x, y, h] of [[-0.21, 0.5, 0.8], [0.21, 0.5, 0.8], [-0.21, -0.5, 0.7], [0.21, -0.5, 0.7]]) b.box(0.3, h, 0.03, x, y, 0.035, '#53605a', WOOD, { skip: 'k' });
    b.box(0.1, 0.04, 0.07, 0.38, 0.05, 0.05, '#8b7c50', METAL);
  }, -0.32, QUARTER + 0.06);
  b.at(1.6, 0, -0.12, 0.1, () => {
    b.box(1.15, 1.02, 0.5, 0, 0.51, 0, '#6b4c30', WOOD, { skip: 'b' });
    for (let i = 0; i < 3; i++) {
      b.box(1.02, 0.28, 0.03, 0, 0.18 + i * 0.32, 0.262, '#7d5b3a', WOOD, { skip: 'k' });
      for (const s of [-0.28, 0.28]) b.box(0.07, 0.035, 0.03, s, 0.18 + i * 0.32, 0.285, '#8d7a4c', METAL, { skip: 'k' });
    }
    b.box(1.22, 0.05, 0.56, 0, 1.04, 0, '#7d5b3a', WOOD);
  }, 0, 0.05);
  for (const [x, y, z, tilt, turn] of [[-2.05, 0.1, 0.12, QUARTER, 0], [-2.07, 0.29, 0.09, QUARTER, 1], [-2.03, 0.48, 0.13, QUARTER, 2], [0.95, 0.31, 0.5, 0.3, 0.15], [-0.35, 0.3, 0.56, 0.35, -0.1]]) tyre(b, x, y, z, 0.31, 0.19, { turn, tilt, hub: null, sides: 11 });
  for (const [f, t, w, hex] of [[[-2.4, 0.25, 0.42], [0.5, 1.02, 0.36], 0.17, '#8b7049'], [[-0.7, 1.08, -0.05], [2.4, 0.82, 0.3], 0.16, '#77603f'], [[-1.6, 1.12, -0.2], [0.9, 1.2, -0.12], 0.2, '#8b7049'], [[0.4, 0.06, 0.7], [2.3, 0.62, 0.42], 0.15, '#6a5437'], [[-2.3, 0.85, -0.3], [-0.2, 0.4, -0.45], 0.18, '#806742']]) b.bar(f, t, 0.035, w, hex, WOOD);
  b.at(-0.55, 0.72, -0.3, 0.5, () => {
    b.box(0.44, 0.05, 0.44, 0, 0, 0, '#8a6a42', WOOD);
    for (const x of [-0.19, 0.19]) for (const z of [-0.19, 0.19]) b.box(0.045, 0.46, 0.045, x, -0.24, z, '#74573a', WOOD, { skip: 't' });
    for (const x of [-0.19, 0.19]) b.box(0.045, 0.5, 0.045, x, 0.26, -0.2, '#74573a', WOOD);
    for (const y of [0.24, 0.42]) b.box(0.36, 0.08, 0.03, 0, y, -0.2, '#8a6a42', WOOD);
  }, 2.5, 0.3);
  mound(b, { x: -0.3, z: -0.3, w: 3.6, d: 0.9, nx: 12, nz: 4, height: terraces([[-0.3, -0.35, 2.9, 0.4, 0.62]], r, 0.12, 0.5), hex: '#857c6d', kind: RUBBLE });
  b.at(0.95, 0.98, -0.1, 0.12, () => b.box(0.9, 0.18, 0.5, 0, 0.05, 0, '#9a8f76', CLOTH, { taper: 0.93 }), 0, -0.08);
  b.box(0.42, 0.34, 0.36, 2.12, 0.17, 0.46, '#6a5a3f', WOOD, { turn: 0.4, skip: 'b' });
  b.box(0.5, 0.36, 0.3, 1.55, 1.25, -0.12, '#54432f', WOOD, { turn: -0.2, skip: 'b' });
  scatter(b, r, 10, (q) => [q(-2.3, 2.3), 0, q(0.4, 0.68)], 0.1, 0.2);
  return b.parts();
}

const lerpAt = (list) => (x) => {
  if (x <= list[0][0]) return list[0][1];
  for (let i = 1; i < list.length; i++) if (x <= list[i][0]) return list[i - 1][1] + ((list[i][1] - list[i - 1][1]) * (x - list[i - 1][0])) / (list[i][0] - list[i - 1][0]);
  return list[list.length - 1][1];
};

const archOver = (wheels, radius, axle, base) => (x) => {
  for (const w of wheels) if (Math.abs(x - w) < radius) return Math.max(base, axle + Math.sqrt(radius * radius - (x - w) ** 2));
  return base;
};

const stations = (from, to, wheels, radius, extra) => [...new Set([from, to, ...extra, ...wheels.flatMap((w) => [-1.001, -0.86, -0.5, 0, 0.5, 0.86, 1.001].map((k) => near(w + k * radius)))])].filter((x) => x >= from - 1e-6 && x <= to + 1e-6).sort((p, q) => p - q);

function hull(b, xs, section, hex, kind, shade) {
  const right = xs.slice().reverse().map((x) => section(x).map(([y, z]) => [x, y, z]));
  const left = xs.map((x) => section(x).map(([y, z]) => [x, y, -z]));
  b.add(skin(right), hex, kind, shade);
  b.add(skin(left), hex, kind, shade);
}

function capEnd(b, x, points, hex, kind, shade = 1) {
  const s = Math.sign(x);
  const ring = [...points.map(([y, z]) => [x, y, -z * s]).reverse(), ...points.map(([y, z]) => [x, y, z * s])];
  b.poly(ring.reverse(), hex, kind, shade);
}

function carwreck() {
  const r = rng(1901);
  const b = builder();
  const hex = '#564b42';
  const wheels = [-1.28, 1.26];
  const under = archOver(wheels, 0.36, 0.3, 0.24);
  const deck = lerpAt([[-2.08, 0.74], [-1.95, 0.88], [-1.1, 0.95], [-0.2, 0.92], [0.72, 0.93], [1.5, 0.85], [1.92, 0.76], [2.06, 0.62]]);
  const wide = lerpAt([[-2.08, 0.72], [-1.85, 0.8], [-1, 0.85], [0.8, 0.85], [1.7, 0.8], [2.06, 0.7]]);
  const side = (x) => {
    const y = under(x);
    const d = deck(x);
    const z = wide(x);
    return [[y, z * 0.95], [Math.max(y + 0.01, 0.42), z], [Math.max(y + 0.02, 0.62), z], [d - 0.09, z * 0.985], [d - 0.01, z * 0.9]];
  };
  const full = (x) => [...side(x), [deck(x) + 0.03, wide(x) * 0.5], [deck(x) + 0.045, 0]];
  const xs = stations(-2.08, 2.06, wheels, 0.36, [-1.95, -1.1, -0.2, 0.72, 1.9]);
  const shade = (x, y) => (y < 0.35 ? 0.7 : 1) * (Math.abs(x) < 1 && y > 0.8 ? 0.75 : 1);
  hull(b, xs.filter((x) => x <= -1.1), full, hex, RUST, shade);
  hull(b, xs.filter((x) => x >= -1.1 && x <= 0.72), side, hex, RUST, shade);
  hull(b, xs.filter((x) => x >= 0.72), full, hex, RUST, shade);
  capEnd(b, -2.08, full(-2.08), hex, RUST, 0.9);
  capEnd(b, 2.06, full(2.06), hex, RUST, 0.9);
  b.box(3.9, 0.42, 1.2, 0, 0.44, 0, '#15110f', CLOTH, { skip: 'b' });
  b.box(1.72, 0.12, 1.5, -0.19, 0.5, 0, '#1b1613', RUST, { skip: 'b' });
  const roof = (x) => [[1.27, 0.61], [1.33, 0.6], [1.385, 0.44], [1.41 - 0.05 * Math.max(0, Math.sin(x * 2 + 1)), 0]];
  hull(b, [-1, -0.7, -0.25, 0.2, 0.44], (x) => roof(x).map(([y, z]) => [y - (x < -0.9 || x > 0.4 ? 0.03 : 0), z]), '#5f5348', RUST);
  b.poly([[-1, 1.26, -0.6], [0.44, 1.26, -0.6], [0.44, 1.26, 0.6], [-1, 1.26, 0.6]], '#1d1815', RUST);
  for (const q of [-1, 1]) {
    for (const [f, t, k] of [[[0.76, 0.9, 0.74], [0.42, 1.3, 0.585], 0.055], [[-0.24, 0.9, 0.78], [-0.24, 1.3, 0.6], 0.07], [[-1.2, 0.93, 0.74], [-0.96, 1.3, 0.585], 0.09]]) b.bar([f[0], f[1], f[2] * q], [t[0], t[1], t[2] * q], k, k, '#4a4038', RUST);
    for (const x of [-0.98, -0.24, 0.62]) b.box(0.014, 0.5, 0.01, x, 0.62, q * wide(x) * 1.002, '#1a1512', RUST, { skip: q > 0 ? 'ktb' : 'ftb' });
    for (const x of [-0.42, 0.42]) b.box(0.13, 0.025, 0.025, x - 0.35, 0.76, q * 0.858, '#6d645a', METAL, { skip: q > 0 ? 'k' : 'f' });
    for (const w of wheels) tyre(b, w, 0.265, q * 0.71, 0.29, 0.17, { hub: '#57483d', flat: 0.03, out: q });
    disc(b, [2.07, 0.6, q * 0.52], [1, 0, 0], 0.095, 9, '#12100f', CLOTH);
    b.at(2.075, 0.6, q * 0.52, QUARTER, () => b.add(new THREE.TorusGeometry(0.1, 0.016, 3, 8), '#7a7268', METAL));
    disc(b, [-2.09, 0.6, q * 0.55], [-1, 0, 0], 0.065, 7, '#3d1a14', GLASS);
    b.at(-0.02 + (q > 0 ? 0.05 : 0), 0.52, q * 0.36, 0, () => {
      b.box(0.44, 0.1, 0.46, 0, 0.06, 0, '#231c18', RUST, { skip: 'b' });
      b.box(0.07, 0.56, 0.44, -0.24, 0.32, 0, '#2c2420', RUST, { roll: 0.2, skip: 'b' });
    });
  }
  b.box(0.1, 0.45, 1.2, -1.0, 0.8, 0, '#2c2420', RUST, { roll: 0.25, skip: 'b' });
  b.box(0.16, 0.16, 1.4, 0.68, 0.87, 0, '#2b2420', RUST, { skip: 'b' });
  b.at(0.42, 0.93, 0.36, -QUARTER, () => b.add(new THREE.TorusGeometry(0.17, 0.014, 3, 9), '#1f1b18', METAL), 0.4);
  b.box(0.03, 0.15, 0.62, 2.06, 0.6, 0, '#191512', METAL, { skip: 'l' });
  for (let i = 0; i < 4; i++) b.box(0.02, 0.014, 0.6, 2.082, 0.55 + i * 0.035, 0, '#6d645a', METAL, { skip: 'l' });
  for (const s of [-1, 1]) b.bar([s * 2.07, 0.38, -0.72], [s * 2.07, 0.38 - (s > 0 ? 0.1 : 0), 0.72], 0.05, 0.09, '#7a7167', RUST);
  b.at(1.32, 0.915, 0, 0, () => b.box(1.0, 0.018, 1.18, 0.05, 0.06, 0, '#4e443b', RUST), 0, 0.07);
  b.poly([[0.8, 0.95, -0.6], [0.8, 0.95, 0.6], [1.86, 0.83, 0.6], [1.86, 0.83, -0.6]], '#0f0c0b', CLOTH);
  for (const x of [-0.7, 0.1]) b.box(0.14, 0.03, 0.09, x, 1.26, 0.5, '#8d9a9d', GLASS, { roll: 0.5 });
  scatter(b, r, 6, (q) => [q(-1.8, 1.8), 0, (q() < 0.5 ? -1 : 1) * 0.8], 0.06, 0.12);
  return b.parts();
}

function van() {
  const r = rng(2003);
  const b = builder();
  const hex = '#8d9085';
  const wheels = [-1.55, 1.6];
  const under = archOver(wheels, 0.42, 0.32, 0.34);
  const top = lerpAt([[-2.56, 2.08], [-2.45, 2.18], [1.1, 2.18], [1.26, 2.1], [1.86, 1.27], [2.3, 1.16], [2.54, 1.02]]);
  const wide = lerpAt([[-2.56, 0.95], [-2.4, 0.99], [1.9, 0.99], [2.3, 0.95], [2.54, 0.86]]);
  const lean = (y) => 1 - 0.075 * Math.max(0, (y - 1.2) / 0.9);
  const section = (x) => {
    const y = under(x);
    const t = top(x);
    const z = wide(x);
    const p = [Math.max(y + 0.01, 0.56), Math.max(y + 0.02, 0.98), Math.min(1.24, t - 0.09), Math.min(1.99, t - 0.05)];
    return [[y, z * 0.965], ...p.map((q) => [q, z * lean(q)]), [t + 0.01, z * 0.78], [t + 0.045, 0]];
  };
  const xs = stations(-2.56, 2.54, wheels, 0.42, [-2.45, -0.4, 0.5, 1.1, 1.26, 1.86, 2.3]);
  hull(b, xs, section, hex, RUST, (x, y) => (y < 0.45 ? 0.62 : 1));
  capEnd(b, -2.56, section(-2.56), hex, RUST, 0.9);
  capEnd(b, 2.54, section(2.54), hex, RUST, 0.9);
  b.box(4.8, 0.5, 1.4, 0, 0.48, 0, '#171412', CLOTH, { skip: 'b' });
  const slope = new THREE.Vector2(0.6, -0.83).normalize();
  const nx = -slope.y * 0.02;
  const ny = slope.x * 0.02;
  const glass = (z0, z1, tone, kind, u0 = 0.05, u1 = 0.93, lift = 1) => {
    const p = (u, z) => [1.26 + 0.6 * u + nx * lift, 2.13 - 0.83 * u + ny * lift, z * (0.9 + 0.08 * u)];
    b.poly([p(u1, z1), p(u1, z0), p(u0, z0), p(u0, z1)], tone, kind);
  };
  glass(-0.82, 0.82, '#23231f', RUST, 0.01, 0.97, 1);
  glass(-0.78, -0.02, '#6d7c82', GLASS, 0.05, 0.93, 1.6);
  glass(0.02, 0.78, '#0d0d0d', CLOTH, 0.05, 0.93, 1.6);
  for (const [a, c] of [[0.06, 0.3], [0.5, 0.78]]) glass(a, c, '#7d8d94', GLASS, 0.66, 0.92, 2);
  for (const q of [-1, 1]) {
    const flip = (p) => (q > 0 ? p : p.slice().reverse());
    const pt = (x, y, o = 0.012) => [x, y, q * (0.99 * lean(y) + o)];
    b.poly(flip([pt(0.62, 1.24), pt(1.74, 1.24), pt(1.17, 2.0), pt(0.62, 2.0)]), '#262622', RUST);
    b.poly(flip([pt(0.68, 1.29, 0.02), pt(1.6, 1.29, 0.02), pt(1.13, 1.94, 0.02), pt(0.68, 1.94, 0.02)]), q > 0 ? '#0e0e0e' : '#66757b', q > 0 ? CLOTH : GLASS);
    for (const x of [0.54, 1.66]) b.box(0.014, 0.72, 0.01, x, 0.86, q * 0.992, '#2a2723', RUST, { skip: q > 0 ? 'ktb' : 'ftb' });
    b.box(0.16, 0.035, 0.03, 0.75, 1.08, q * 1.0, '#4a4843', METAL, { skip: q > 0 ? 'k' : 'f' });
    b.box(0.05, 0.22, 0.14, 1.62, 1.4, q * 1.02, '#2d2c29', METAL, { turn: q * 0.4 });
    for (const w of wheels) tyre(b, w, 0.3, q * 0.86, 0.345, 0.2, { hub: '#6d6a62', flat: 0.05, out: q });
    b.box(3.2, 0.06, 0.02, -0.7, 0.72, q * 1.0, '#6f7269', RUST, { skip: q > 0 ? 'k' : 'f' });
    b.at(2.55, 0.8, q * 0.6, QUARTER, () => {
      disc(b, [0, 0, 0.012], [0, 0, 1], 0.115, 10, q > 0 ? '#1a1917' : '#a7b0ac', q > 0 ? CLOTH : GLASS);
      b.add(new THREE.TorusGeometry(0.12, 0.018, 3, 8), '#8b8a82', METAL);
    });
    b.box(0.02, 0.24, 0.1, -2.57, 0.92, q * 0.84, '#6d231c', GLASS, { skip: 'r' });
    b.poly([[-2.575, 1.3, q * 0.42 - 0.3], [-2.575, 1.3, q * 0.42 + 0.3], [-2.575, 1.86, q * 0.42 + 0.27], [-2.575, 1.86, q * 0.42 - 0.27]], q > 0 ? '#5f6d73' : '#0e0e0e', q > 0 ? GLASS : CLOTH);
  }
  b.box(0.012, 1.55, 0.016, -2.57, 1.2, 0, '#2a2723', RUST, { skip: 'rtb' });
  rect(b, -0.42, 0.5, 1.2, 1.42, 1.0, '#0d0c0b', CLOTH);
  b.at(-1.62, 0, 1.012, 0, () => {
    b.box(1.22, 1.46, 0.045, 0, 1.22, 0, '#83867c', RUST, { tilt: -0.05 });
    b.box(1, 0.5, 0.02, 0, 1.55, 0.02, '#75786f', RUST, { skip: 'k', tilt: -0.05 });
  });
  b.box(2.4, 0.045, 0.04, -1.1, 1.96, 0.985, '#3a3935', METAL);
  for (const [x, y] of [[-0.75, 0.62], [-0.2, 0.62]]) b.box(0.44, 0.34, 0.3, x, y + 0.12, 0.86, '#6d583b', WOOD, { skip: 'b' });
  for (let i = 0; i < 4; i++) b.box(0.02, 0.022, 0.86, 2.552, 0.68 + i * 0.06, 0, '#2a2925', METAL, { skip: 'l' });
  b.bar([2.55, 0.46, -0.9], [2.55, 0.38, 0.9], 0.07, 0.13, '#6f6d64', RUST);
  b.bar([-2.54, 0.44, -0.9], [-2.54, 0.44, 0.9], 0.06, 0.12, '#6f6d64', RUST);
  b.box(2.9, 0.03, 0.04, -0.75, 2.24, 0.62, '#55544d', METAL, { skip: 'b' });
  b.box(2.9, 0.03, 0.04, -0.75, 2.24, -0.62, '#55544d', METAL, { skip: 'b' });
  for (const x of [-2, -0.8, 0.4]) b.box(0.04, 0.03, 1.3, x, 2.255, 0, '#55544d', METAL, { skip: 'b' });
  scatter(b, r, 5, (q) => [q(-2, 2), 0, 0.92], 0.06, 0.12);
  return b.parts();
}

function bus() {
  const r = rng(2111);
  const b = builder();
  const low = '#7d4438';
  const cream = '#b5a98c';
  const wheels = [-3.15, 3.0];
  const under = archOver(wheels, 0.56, 0.42, 0.4);
  const wide = lerpAt([[-5.2, 1.12], [-5.05, 1.23], [5.02, 1.23], [5.22, 1.08]]);
  const xs = stations(-5.2, 5.22, wheels, 0.56, [-5.05, 0, 5.02]);
  hull(b, xs, (x) => [[under(x), wide(x) * 0.975], [Math.max(under(x) + 0.01, 0.74), wide(x)], [1.28, wide(x)]], low, RUST, (x, y) => (y < 0.5 ? 0.65 : 1));
  hull(b, [-5.2, -5.05, -2.5, 0, 2.5, 5.02, 5.22], (x) => [[2.24, wide(x)], [2.52, wide(x) * 0.97], [2.8, wide(x) * 0.78], [2.93, wide(x) * 0.45], [2.96, 0]], cream, RUST);
  const slots = Array.from({ length: 8 }, (_, i) => -4.28 + i * 1.16);
  for (const q of [1, -1]) {
    const holes = slots.map((x) => ({ x: x * q, y: 1.34, w: 1.0, h: 0.8 })).filter((h) => q < 0 || (Math.abs(h.x - 3.84) > 0.3 && Math.abs(h.x + 0.8) > 0.3));
    b.at(0, 0, 0, q > 0 ? 0 : Math.PI, () => {
      facade(b, { length: 10.1, y0: 1.28, y1: 2.24, holes, hex: cream, kind: RUST, z: 1.23 });
      b.at(0, 0, 0, Math.PI, () => facade(b, { length: 10.1, y0: 0.9, y1: 2.3, holes: slots.map((x) => ({ x: x * q, y: 1.34, w: 1.0, h: 0.8 })), hex: '#4a4540', kind: RUST, z: -1.18 }));
      for (const h of holes) {
        reveal(b, h, 1.23, 1.18, '#3b3833', RUST, 0.9);
        const fate = r();
        if (fate < 0.42) rect(b, h.x, h.y, h.w, h.h, 1.2, pick(r, ['#5f6e74', '#6b797d', '#56656c']), GLASS);
        else if (fate < 0.8) for (let i = 0; i < 4; i++) {
          const s = i % 2 ? 1 : -1;
          const y = h.y + (i < 2 ? 0 : h.h);
          const t = i < 2 ? 1 : -1;
          const p = [[h.x + s * 0.5, y, 1.2], [h.x + s * r(0.1, 0.35), y, 1.2], [h.x + s * 0.5, y + t * r(0.15, 0.5), 1.2]];
          b.poly(s * t < 0 ? p : p.reverse(), '#74848b', GLASS);
        }
      }
      b.box(10.1, 0.05, 0.02, 0, 1.27, 1.235, '#cbbf9f', RUST, { skip: 'k' });
      for (const w of wheels) tyre(b, w * q, 0.42, 1.06, 0.48, 0.27, { hub: '#5d4238', flat: 0.08 });
    });
  }
  for (const x of [3.84, -0.8]) {
    rect(b, x, 0.46, 1.06, 1.78, 1.238, '#141311', CLOTH);
    for (const s of [-1, 1]) {
      const shut = x > 0 || s < 0;
      b.at(x + s * 0.27, 0, 1.25, shut ? 0 : 0.35, () => {
        b.box(0.5, 1.72, 0.035, 0, 1.34, 0, '#8a4d3e', RUST, { skip: 'k' });
        for (const [y, h] of [[0.62, 0.62], [1.36, 0.76]]) rect(b, 0, y, 0.36, h, 0.02, shut && s > 0 ? '#5f6e74' : '#121110', shut && s > 0 ? GLASS : CLOTH);
      });
    }
  }
  const ring = (x) => [[under(x), wide(x) * 0.975], [0.74, wide(x)], [1.28, wide(x)]];
  capEnd(b, 5.22, ring(5.22), low, RUST);
  capEnd(b, -5.2, ring(-5.2), low, RUST);
  const face = (x) => [[1.28, wide(x)], [2.24, wide(x)], [2.52, wide(x) * 0.97], [2.8, wide(x) * 0.78], [2.93, wide(x) * 0.45], [2.96, 0]];
  capEnd(b, 5.22, face(5.22), cream, RUST);
  capEnd(b, -5.2, face(-5.2), cream, RUST);
  b.at(5.225, 0, 0, QUARTER, () => {
    rect(b, 0, 1.32, 2.02, 0.98, 0.012, '#24221f', RUST);
    rect(b, -0.5, 1.37, 0.94, 0.88, 0.02, '#66757b', GLASS);
    rect(b, 0.5, 1.37, 0.94, 0.88, 0.02, '#0f0f0e', CLOTH);
    b.poly([[0.03, 1.37, 0.026], [0.4, 1.37, 0.026], [0.03, 1.95, 0.026]], '#74848b', GLASS);
    b.poly([[0.97, 1.37, 0.026], [0.97, 1.75, 0.026], [0.62, 1.37, 0.026]], '#74848b', GLASS);
    b.box(1.3, 0.26, 0.05, 0, 2.52, 0.015, '#191816', METAL, { skip: 'k' });
    b.box(1.3, 0.36, 0.03, 0, 0.92, 0.012, '#5c332a', RUST, { skip: 'k' });
    for (let i = 0; i < 4; i++) b.box(1.2, 0.025, 0.03, 0, 0.8 + i * 0.08, 0.025, '#a89d84', METAL, { skip: 'klr' });
    for (const s of [-1, 1]) {
      disc(b, [s * 0.85, 0.86, 0.02], [0, 0, 1], 0.13, 10, s > 0 ? '#9fa9a6' : '#171614', s > 0 ? GLASS : CLOTH);
      b.at(s * 0.85, 0.86, 0.015, 0, () => b.add(new THREE.TorusGeometry(0.14, 0.018, 3, 8), '#8f8a7c', METAL));
      b.box(0.05, 0.3, 0.12, s * 1.13, 1.95, 0.02, '#262522', METAL);
    }
    b.box(2.2, 0.18, 0.08, 0, 0.5, 0.02, '#8a8474', RUST, { skip: 'k', roll: 0.02 });
  });
  b.at(-5.205, 0, 0, -QUARTER, () => {
    rect(b, 0, 1.5, 1.6, 0.7, 0.012, '#24221f', RUST);
    rect(b, 0, 1.55, 1.5, 0.6, 0.02, '#5b6a70', GLASS);
    for (let i = 0; i < 4; i++) b.box(1.3, 0.03, 0.03, 0, 0.72 + i * 0.1, 0.015, '#4a2d25', METAL, { skip: 'klr' });
    for (const s of [-1, 1]) b.box(0.12, 0.3, 0.03, s * 0.94, 0.85, 0.012, '#6d231c', GLASS, { skip: 'k' });
    b.box(2.2, 0.18, 0.08, 0, 0.5, 0.02, '#8a8474', RUST, { skip: 'k' });
  });
  b.box(10, 0.5, 1.5, 0, 0.62, 0, '#141210', CLOTH, { skip: 'b' });
  b.poly([[-5.1, 0.9, 1.18], [5.1, 0.9, 1.18], [5.1, 0.9, -1.18], [-5.1, 0.9, -1.18]], '#3b3630', RUST, 0.7);
  b.poly([[-5.1, 2.3, -1.18], [5.1, 2.3, -1.18], [5.1, 2.3, 1.18], [-5.1, 2.3, 1.18]], '#6d675b', RUST, 0.5);
  for (let i = 0; i < 6; i++) for (const s of i ? [-1, 1] : [-1]) {
    const x = -4.1 + i * 1.35;
    b.box(0.09, 0.62, 0.8, x, 1.36, s * 0.72, pick(r, ['#5d3a30', '#51342b', '#4a4540']), CLOTH, { roll: r(0.05, 0.2), skip: 'bfk' });
  }
  for (const x of [-2, 1.2]) pipe(b, [[x, 0.9, 0.25], [x, 2.3, 0.25]], 0.022, 3, '#8b7f5a', METAL);
  for (const x of [-2.6, 1.4]) b.box(0.8, 0.1, 0.7, x, 2.99, 0, '#8d8571', RUST, { skip: 'b', taper: 0.9 });
  return b.parts();
}

function lamp() {
  const b = builder();
  const iron = '#3b423d';
  lathe(b, [[0.19, 0], [0.19, 0.12], [0.13, 0.2], [0.12, 0.62], [0.09, 0.72], [0.1, 0.78], [0.062, 0.86]], 8, iron, METAL);
  pipe(b, [[0, 0.8, 0], [0.005, 2.4, 0], [0.02, 4.1, 0]], 0.052, 8, iron, METAL);
  b.at(0.02, 0, 0, 0, () => {
    lathe(b, [[0.06, 2.35], [0.09, 2.4], [0.06, 2.45]], 8, iron, METAL);
    lathe(b, [[0.05, 4.05], [0.11, 4.12], [0.11, 4.18], [0.09, 4.2]], 6, iron, METAL);
    lathe(b, [[0.095, 4.19], [0.165, 4.6]], 6, '#8a9188', GLASS);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      b.bar([Math.cos(a) * 0.1, 4.18, Math.sin(a) * 0.1], [Math.cos(a) * 0.172, 4.62, Math.sin(a) * 0.172], 0.018, 0.018, iron, METAL, { skip: 'fk' });
    }
    lathe(b, [[0.12, 4.6], [0.2, 4.61], [0.19, 4.65], [0.1, 4.78], [0.05, 4.82], [0.045, 4.88], [0.03, 4.98], [0.002, 5]], 6, iron, METAL);
  });
  b.box(0.36, 0.035, 0.035, 0.02, 3.85, 0, iron, METAL);
  for (const s of [-1, 1]) b.box(0.05, 0.05, 0.05, 0.02 + s * 0.17, 3.85, 0, iron, METAL);
  b.box(0.09, 0.32, 0.02, 0, 0.42, 0.112, '#2f3531', METAL, { skip: 'k' });
  return b.parts();
}

function bench() {
  const r = rng(2203);
  const b = builder();
  for (const x of [-0.72, 0.72]) {
    b.bar([x, 0, 0.22], [x, 0.43, 0.2], 0.05, 0.06, '#33372f', METAL);
    b.bar([x, 0, -0.24], [x, 0.46, -0.16], 0.05, 0.06, '#33372f', METAL);
    b.bar([x, 0.42, 0.24], [x, 0.4, -0.2], 0.05, 0.05, '#33372f', METAL);
    b.bar([x, 0.42, -0.17], [x, 0.89, -0.275], 0.05, 0.05, '#33372f', METAL);
    b.bar([x, 0.62, 0.2], [x, 0.62, -0.2], 0.05, 0.04, '#33372f', METAL);
    b.bar([x, 0.42, 0.2], [x, 0.62, 0.2], 0.04, 0.04, '#33372f', METAL);
  }
  for (let i = 0; i < 4; i++) {
    const short = i === 1;
    b.box(short ? 1.1 : 1.8, 0.035, 0.1, short ? -0.35 : 0, 0.45 + r(-0.004, 0.004), 0.2 - i * 0.115, pick(r, ['#6f5a3e', '#7d6646', '#64503a']), WOOD, { roll: r(-0.008, 0.008) });
  }
  b.bar([0.2, 0.44, 0.09], [0.84, 0.03, 0.26], 0.09, 0.035, '#74603f', WOOD);
  for (let i = 0; i < 3; i++) b.box(1.8, 0.1, 0.032, 0, 0.56 + i * 0.135, -0.18 - i * 0.03, pick(r, ['#6f5a3e', '#7d6646', '#64503a']), WOOD, { tilt: -0.22, roll: i === 2 ? 0.02 : 0 });
  return b.parts();
}

function kiosk() {
  const r = rng(2309);
  const b = builder();
  const green = '#52665a';
  const pale = '#a59b82';
  for (const [i, [x, z, turn, length]] of around(2.4, 2.4).entries()) b.at(x, 0, z, turn, () => {
    const open = { x: 0, y: 1.02, w: 1.8, h: 1.05 };
    facade(b, { length, y1: 2.4, holes: i === 2 ? [] : [open], hex: green, kind: RUST, shade: (px, py) => (py < 0.1 ? 0.7 : py > 2.3 ? 0.7 : 1) });
    for (const q of [-1, 0, 1]) b.box(0.66, 0.6, 0.03, q * 0.74, 0.52, 0.012, '#5d7265', RUST, { skip: 'k' });
    b.box(2.44, 0.14, 0.05, 0, 0.07, 0.02, '#3a3f39', RUST, { skip: 'kb' });
    if (i === 2) {
      rect(b, 0, 0.1, 0.8, 1.95, 0.01, '#3d4c43', RUST);
      b.box(0.06, 0.06, 0.05, 0.28, 1.05, 0.03, '#8f8258', METAL, { skip: 'k' });
      return;
    }
    reveal(b, open, 0, -0.12, pale, RUST, 0.8);
    rect(b, 0, 1.02, 1.8, 1.05, -0.12, i === 0 ? '#171513' : '#5f6d70', i === 0 ? CLOTH : GLASS);
    if (i === 0) {
      b.box(1.8, 0.5, 0.03, 0, 1.84, -0.04, '#7a7a6c', RUST, { skip: 'k' });
      for (let k = 0; k < 4; k++) b.box(1.8, 0.02, 0.02, 0, 1.64 + k * 0.12, -0.02, '#4c4d45', RUST, { skip: 'k' });
      b.box(2, 0.05, 0.3, 0, 1.0, 0.06, '#7d6646', WOOD);
      for (let k = 0; k < 5; k++) b.box(0.27, 0.03 + r(0, 0.05), 0.2, -0.72 + k * 0.36, 1.05, 0.08, pick(r, ['#bdb5a0', '#a9a28f', '#8f8d82']), CLOTH, { turn: r(-0.2, 0.2), skip: 'b' });
    } else {
      b.box(0.05, 1.05, 0.05, 0, 1.54, -0.1, pale, RUST, { skip: 'ktb' });
      if (i === 1) b.poly([[0.2, 1.1, -0.11], [0.86, 1.05, -0.11], [0.75, 1.75, -0.11], [0.42, 1.9, -0.11]], DARK, CLOTH);
    }
    b.poly([[-1.38, 2.32, 0.18], [1.38, 2.32, 0.18], [1.38, 2.52, 0.18], [-1.38, 2.52, 0.18]], pale, RUST);
    b.poly([[-1.2, 2.32, 0], [1.2, 2.32, 0], [1.38, 2.32, 0.18], [-1.38, 2.32, 0.18]], pale, RUST, 0.55);
  });
  b.at(0, 0, -1.2, Math.PI, () => {
    b.poly([[-1.38, 2.32, 0.18], [1.38, 2.32, 0.18], [1.38, 2.52, 0.18], [-1.38, 2.52, 0.18]], pale, RUST);
    b.poly([[-1.2, 2.32, 0], [1.2, 2.32, 0], [1.38, 2.32, 0.18], [-1.38, 2.32, 0.18]], pale, RUST, 0.55);
  });
  const tiers = [[1.4, 2.5], [1.02, 2.62], [0.42, 2.76], [0.12, 2.8]];
  for (let k = 0; k < 3; k++) for (const [, , turn] of around(2, 2)) b.at(0, 0, 0, turn, () => {
    const [a, y0] = tiers[k];
    const [c, y1] = tiers[k + 1];
    b.poly([[-a, y0, a], [a, y0, a], [c, y1, c], [-c, y1, c]], '#4b5a50', RUST);
  });
  b.at(0, 2.76, 0, 0, () => lathe(b, [[0.1, 0], [0.07, 0.03], [0.09, 0.07], [0.06, 0.12], [0.002, 0.14]], 8, '#8d8159', METAL));
  for (let i = 0; i < 5; i++) b.box(0.22, 0.004, 0.3, r(-0.9, 0.9), 0.006 + i * 0.001, 1.26 + r(0, 0.02), pick(r, ['#bdb5a0', '#a9a28f']), CLOTH, { turn: r(0, 3), skip: 'b' });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.1, 2.36, 0.1, sx * 1.18, 1.18, sz * 1.18, '#445549', RUST, { skip: 'tb' });
  return b.parts();
}

function fountain() {
  const r = rng(2411);
  const b = builder();
  const rock = '#a29a89';
  const phase = Math.PI / 8;
  const k = 1 / Math.cos(phase);
  lathe(b, [[2.55 * k, 0], [2.55 * k, 0.14], [2.4 * k, 0.17], [2.32 * k, 0.26], [2.32 * k, 0.62]], 8, rock, FORMED, (x, y) => (y < 0.05 ? 0.75 : 1), phase);
  lathe(b, [[2.32 * k, 0.6], [2.5 * k, 0.66], [2.52 * k, 0.8], [2.48 * k, 0.84]], 8, '#aea693', FORMED, 1, phase);
  lathe(b, [[2.48 * k, 0.84], [2.08 * k, 0.84]], 8, '#b2aa97', FORMED, 1, phase);
  lathe(b, [[2.08 * k, 0.84], [2.04 * k, 0.2]], 8, '#8d8677', FORMED, (x, y) => (y < 0.5 ? 0.6 : 0.9), phase);
  lathe(b, [[2.06 * k, 0.34], [0.4, 0.34]], 8, '#4c5a4a', GLASS, 1, phase);
  lathe(b, [[0.62, 0.2], [0.62, 0.5], [0.52, 0.56], [0.4, 0.62], [0.3, 0.8], [0.27, 1.05], [0.36, 1.12], [0.5, 1.16]], 12, rock, FORMED, (x, y) => (y < 0.5 ? 0.7 : 1));
  lathe(b, [[0.42, 1.12], [0.72, 1.18], [0.95, 1.32], [1.0, 1.4], [0.94, 1.4], [0.7, 1.28], [0.2, 1.26]], 14, '#a89f8d', FORMED);
  lathe(b, [[0.24, 1.25], [0.17, 1.35], [0.14, 1.6], [0.2, 1.68], [0.17, 1.74], [0.24, 1.86], [0.22, 1.98], [0.1, 2.12], [0.002, 2.2]], 10, rock, FORMED);
  for (let i = 0; i < 8; i++) {
    const a = phase + (i / 8) * Math.PI * 2;
    b.box(0.3, 0.58, 0.22, Math.cos(a) * 2.44 * k, 0.43, Math.sin(a) * 2.44 * k, '#968e7d', FORMED, { turn: -a + QUARTER, skip: 'tb' });
  }
  for (const [x, z] of [[1.9, 1.35], [2.05, 1.1], [1.7, 1.6]]) b.at(x, 0.36, z, 0, () => b.add(chunk(0.34, 0.24, 0.3, r), rock, FORMED));
  scatter(b, r, 14, (q) => {
    const a = q(0, 6.28);
    const d = q(0.8, 1.8);
    return [Math.cos(a) * d, 0.32, Math.sin(a) * d];
  }, 0.1, 0.26);
  return b.parts();
}

function planter() {
  const r = rng(2503);
  const b = builder();
  const rock = '#9d9585';
  b.box(2.3, 0.12, 0.9, 0, 0.06, 0, '#8a8374', FORMED, { skip: 'b' });
  for (const [x, z, turn, length] of around(2.2, 0.82)) b.at(x, 0, z, turn, () => {
    facade(b, { length, y0: 0.12, y1: 0.62, hex: rock, kind: FORMED });
    b.box(length - 0.3, 0.32, 0.03, 0, 0.36, 0.005, '#aaa28f', FORMED, { skip: 'k' });
  });
  band(b, 2.2, 0.82, 0.6, 0.16, 0.08, '#aaa28f', FORMED);
  for (const [x, z, turn, length] of around(2.36, 0.98)) b.at(x, 0, z, turn, () => {
    b.poly([[-length / 2, 0.76, 0], [length / 2, 0.76, 0], [length / 2 - 0.16, 0.76, -0.16], [-length / 2 + 0.16, 0.76, -0.16]], '#b0a894', FORMED);
    b.poly([[length / 2 - 0.16, 0.6, -0.16], [-length / 2 + 0.16, 0.6, -0.16], [-length / 2 + 0.16, 0.76, -0.16], [length / 2 - 0.16, 0.76, -0.16]], '#8d8677', FORMED, 0.7);
  });
  mound(b, { w: 2.05, d: 0.68, nx: 10, nz: 4, height: (x, z) => 0.68 + 0.04 * Math.sin(x * 5) * Math.cos(z * 7), hex: '#4b3b2a', kind: STONE });
  for (let i = 0; i < 22; i++) {
    const x = r(-0.95, 0.95);
    const z = r(-0.26, 0.26);
    const lean = [r(-0.12, 0.12), r(-0.1, 0.1)];
    const h = r(0.14, 0.3);
    pipe(b, [[x, 0.66, z], [x + lean[0], 0.68 + h, z + lean[1]]], 0.008, 3, '#6b5a3c', BARK);
    for (let k = 0; k < 4; k++) {
      const t = r(0.3, 1);
      const a = r(0, 6.28);
      const p = [x + lean[0] * t, 0.67 + h * t, z + lean[1] * t];
      const q = [p[0] + Math.cos(a) * 0.09, p[1] + r(-0.05, 0.05), p[2] + Math.sin(a) * 0.09];
      const m = [p[0] + Math.cos(a + 0.5) * 0.05, p[1] + 0.015, p[2] + Math.sin(a + 0.5) * 0.05];
      const tone = pick(r, ['#8a7a45', '#75693c', '#9a7d48', '#6a6b3c']);
      b.poly([p, m, q], tone, CLOTH);
      b.poly([q, m, p], tone, CLOTH);
    }
  }
  return b.parts();
}

const wallsOf = (plan) => plan.walls.flatMap((w) => (w.spans ? raggedSolids(w) : splitWall(w)));

const SOLIDS = {
  ruin: [...wallsOf(RUIN), RUIN.stack, ...RUIN.rubble],
  halfruin: [HALF.block, ...HALF.slabs, ...wallsOf(HALF), ...gableSolids(7.5, 11.8, 9.4, 12.3, 4, -5), ...HALF.rubble],
  warehouse: [...wallsOf(WAREHOUSE), ...WAREHOUSE.pillars, ...WAREHOUSE.crates, ...WAREHOUSE.roof],
  tower: [[0, 0, 7.8, 7.8, 1.1], [0, 0, 7.2, 7.2, 16.4], [0, 0, 6.6, 6.6, 20.4], [0, 0, 6.6, 6.6, 21, 20.3], [0, 0, 4.9, 4.9, 22.1], [0, 0, 3.5, 3.5, 23.6], [0, 0, 1.6, 1.6, 25.2], [0, 0, 0.3, 0.3, 26]],
  rubble: BITS,
  rubblepile: PILE,
  brokenwall: raggedSolids(LOW),
  barricade: [[0, 0.05, 4.7, 1.05, 0.62], [0, -0.05, 4.6, 0.6, 1.08], [1.55, -0.1, 1.3, 0.6, 1.4]],
  carwreck: [[0, 0, 4.12, 1.68, 0.92], [-0.27, 0, 1.6, 1.24, 1.4]],
  van: [[-0.68, 0, 3.76, 1.98, 2.2], [1.52, 0, 0.64, 1.96, 1.7], [2.2, 0, 0.72, 1.9, 1.2]],
  bus: [[0, 0, 10.42, 2.48, 2.95]],
  lamp: [[0, 0, 0.2, 0.2, 4.9]],
  bench: [[0, 0.02, 1.8, 0.48, 0.47], [0, -0.22, 1.8, 0.12, 0.88]],
  kiosk: [[0, 0, 2.42, 2.42, 2.45], [0, 0, 2.76, 2.76, 2.56, 2.32], [0, 0, 1.6, 1.6, 2.72, 2.5]],
  fountain: [[0, 0, 5.1, 2.1, 0.84], [0, 0, 2.1, 5.1, 0.84], [0, 0, 3.7, 3.7, 0.84], [0, 0, 1.6, 1.6, 1.4], [0, 0, 0.42, 0.42, 2.1]],
  planter: [[0, 0, 2.34, 0.96, 0.76]],
};

const entry = (id, w, d, h, cover, tough, stuff, build) => ({ w, d, h, cover, tough, stuff, solids: SOLIDS[id], build });

export const TOWN_PROPS = {
  ruin: entry('ruin', 14, 11, 3.6, 'tall', 0, 'stone', ruin),
  halfruin: entry('halfruin', 18, 12, 12.7, 'tall', 0, 'stone', halfruin),
  warehouse: entry('warehouse', 20, 14, 6.5, 'tall', 0, 'stone', warehouse),
  tower: entry('tower', 8, 8, 26, 'tall', 0, 'stone', tower),
  rubble: entry('rubble', 4, 3, 1.1, 'low', 0, 'stone', rubble),
  rubblepile: entry('rubblepile', 6.5, 5, 2.2, 'tall', 0, 'stone', rubblepile),
  brokenwall: entry('brokenwall', 5, 0.45, 1.35, 'low', 2, 'stone', brokenwall),
  barricade: entry('barricade', 5, 1.6, 1.45, 'low', 1, 'wood', barricade),
  carwreck: entry('carwreck', 4.2, 1.8, 1.45, 'low', 2, 'metal', carwreck),
  van: entry('van', 5.2, 2.1, 2.3, 'tall', 2, 'metal', van),
  bus: entry('bus', 10.5, 2.6, 3.1, 'tall', 3, 'metal', bus),
  lamp: entry('lamp', 0.4, 0.4, 5, null, 2, 'metal', lamp),
  bench: entry('bench', 1.8, 0.6, 0.9, null, 1, 'wood', bench),
  kiosk: entry('kiosk', 2.8, 2.8, 2.9, 'tall', 2, 'metal', kiosk),
  fountain: entry('fountain', 5.2, 5.2, 2.2, 'low', 0, 'stone', fountain),
  planter: entry('planter', 2.4, 1, 1, 'low', 0, 'stone', planter),
};
