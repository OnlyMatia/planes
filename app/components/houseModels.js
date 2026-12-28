import * as THREE from 'three';
import { BRICK, builder, chunk, CLOTH, CONCRETE, facade, FORMED, GLASS, HAY, METAL, mound, PLASTER, reveal, rng, RUST, splitWall, STONE, terraces, TILE, tube, WOOD } from './propKit.js';

const QUARTER = Math.PI / 2;
const CLAY = '#7f5341';
const RIM = 0.05;
const PASS = 0.14;
const near = (n) => Math.round(n * 1000) / 1000;
const fine = (n) => Math.round(n * 10000) / 10000;
const pick = (r, list) => list[Math.min(list.length - 1, Math.floor(r(0, list.length)))];
const mix = (a, b, t) => a.map((n, k) => n + (b[k] - n) * t);
const unique = (list) => [...new Set(list.map(near))].sort((p, q) => p - q);

function placed(x, z, turn) {
  const c = Math.round(Math.cos(turn));
  const s = Math.round(Math.sin(turn));
  return (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
}

function solidAt(x, z, turn, y, [lx, lz, w, d, top, low = 0]) {
  const [px, pz] = placed(x, z, turn)(lx, lz);
  const flat = Math.round(Math.sin(turn)) !== 0;
  const row = [px, pz, flat ? d : w, flat ? w : d, y + top];
  if (y + low > 0.13) row.push(y + low);
  return row.map(near);
}

function gableSolids(w, d, low, high, steps) {
  return Array.from({ length: steps }, (_, k) => [0, 0, w, near(d * (1 - (k + 0.5) / steps)), near(low + ((high - low) * (k + 1)) / steps), near(low + ((high - low) * k) / steps)]);
}

function hipSolids(w, d, low, high, steps) {
  return Array.from({ length: steps }, (_, k) => [0, 0, near(w - (d * (k + 0.5)) / steps), near(d * (1 - (k + 0.5) / steps)), near(low + ((high - low) * (k + 1)) / steps), near(low + ((high - low) * k) / steps)]);
}

const rect = (b, x, y, w, h, z, hex, kind, shade = 1) => b.poly([[x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z]], hex, kind, shade);

function pipe(b, points, radius, sides, hex, kind) {
  b.add(tube(points, radius, sides), hex, kind);
}

function trim(b, h, t, out, hex, kind) {
  const l = h.x - h.w / 2;
  const r = h.x + h.w / 2;
  const u = h.y + h.h;
  const inside = [[l, h.y], [r, h.y], [r, u], [l, u]];
  const outside = [[l - t, h.y - t], [r + t, h.y - t], [r + t, u + t], [l - t, u + t]];
  for (let i = 1; i < 4; i++) {
    const n = (i + 1) % 4;
    const drop = (p) => [p[0], Math.max(p[1], h.y < 0.2 ? 0 : h.y)];
    const [a, c, d, e] = [outside[i], outside[n], inside[n], inside[i]].map(drop);
    b.poly([[...a, out], [...c, out], [...d, out], [...e, out]], hex, kind);
    b.poly([[...c, 0], [...c, out], [...a, out], [...a, 0]].reverse(), hex, kind, 0.8);
  }
}

function ring(b, l, r, y0, y1, f, front, back, hex, kind, { outer = false, foot = f } = {}) {
  const o = [[l, y0], [r, y0], [r, y1], [l, y1]];
  const n = [[l + f, y0 + foot], [r - f, y0 + foot], [r - f, y1 - f], [l + f, y1 - f]];
  for (let i = 0; i < 4; i++) {
    if (i === 0 && !foot) continue;
    const j = (i + 1) % 4;
    b.poly([[...o[i], front], [...o[j], front], [...n[j], front], [...n[i], front]], hex, kind);
    b.poly([[...o[j], back], [...o[i], back], [...n[i], back], [...n[j], back]], hex, kind, 0.95);
    b.poly([[...n[i], front], [...n[j], front], [...n[j], back], [...n[i], back]], hex, kind, 0.8);
    if (outer) b.poly([[...o[j], front], [...o[i], front], [...o[i], back], [...o[j], back]], hex, kind, 0.8);
  }
}

const paneOf = (h, f = RIM, foot = f) => [h.x - h.w / 2 + f, h.y + foot, h.x + h.w / 2 - f, h.y + h.h - f];

function glaze(b, r, box, z, { frame = '#b9b09b', cols = 2, rows = 2, crack = false } = {}) {
  const [l, y0, e, y1] = box;
  const g = 0.0008;
  const w = e - l - g * 2;
  const h = y1 - y0 - g * 2;
  const tone = pick(r, ['#a9bcc6', '#9fb4c0', '#b2c3ca']);
  const both = (p) => {
    b.poly(p.map(([x, y]) => [x, y, z + 0.015]), tone, GLASS);
    b.poly(p.map(([x, y]) => [x, y, z - 0.015]).reverse(), tone, GLASS);
  };
  if (!crack) both([[l + g, y0 + g], [e - g, y0 + g], [e - g, y1 - g], [l + g, y1 - g]]);
  else {
    const mx = (l + e) / 2;
    const my = y0 + h * 0.6;
    both([[l + g, y0 + g], [mx, y0 + g], [mx, my], [l + g, my]]);
    both([[l + g, my], [e - g, my], [e - g, y1 - g], [l + g, y1 - g]]);
    both([[mx, y0 + g], [mx + w * 0.34, y0 + g], [mx, y0 + h * 0.3]]);
    both([[e - g, y0 + h * 0.18], [e - g, my], [e - w * 0.24, my]]);
  }
  for (let i = 1; i < cols; i++) b.box(0.045, h, 0.05, l + g + (w * i) / cols, (y0 + y1) / 2, z, frame, WOOD, { skip: 'tb' });
  if (rows > 1) b.box(w, 0.045, 0.044, (l + e) / 2, y0 + h * 0.6, z, frame, WOOD, { skip: 'lr' });
}

function leaf(b, x, y, w, h, hex, z = 0.05, roll = 0) {
  b.box(w, h, 0.045, x, y + h / 2, z, hex, WOOD, { roll, skip: 'k' });
}

const MIRROR = { f: 1, r: -1, k: -1, l: 1 };

function sidesOf({ w, d, zc = 0 }) {
  return { f: [0, zc + d / 2, 0, w], r: [w / 2, zc, QUARTER, d], k: [0, zc - d / 2, Math.PI, w], l: [-w / 2, zc, -QUARTER, d] };
}

const wins = (side, k, ats, w, h, more = {}) => ats.map((at, i) => ({ side, k, at, w, h, win: true, up: 0.93, ...more, ...(more.each?.[i] || {}) }));
const gate = (side, k, at, w, h, more = {}) => ({ side, k, at, w, h, up: 0, ...more });

function plot(plan) {
  const frames = sidesOf(plan);
  const holes = plan.holes.map((h) => ({ ...h, x: near(MIRROR[h.side] * (h.at - (h.side === 'r' || h.side === 'l' ? plan.zc || 0 : 0))), y: near(plan.floors[h.k] + h.up) }));
  return { ...plan, frames, holes };
}

function panesOf(p) {
  return p.holes.filter((h) => h.win).map((h) => {
    const [x, z, turn] = p.frames[h.side];
    const [l, y0, e, y1] = paneOf(h, h.rim, h.foot);
    const put = placed(x, z, turn);
    const mid = -(p.sash ?? p.t / 2);
    const a = put(l, mid - 0.032);
    const c = put(e, mid + 0.032);
    const g = 0.0003;
    const flat = h.side === 'f' || h.side === 'k';
    const gx = flat ? g : 0;
    const gz = flat ? 0 : g;
    return [Math.min(a[0], c[0]) + gx, y0 + g, Math.min(a[1], c[1]) + gz, Math.max(a[0], c[0]) - gx, y1 - g, Math.max(a[1], c[1]) - gz].map(fine);
  });
}

function wallSolids(p, top = p.top) {
  return Object.entries(p.frames).flatMap(([id, [x, z, turn, length]]) => {
    const [cx, cz] = placed(x, z, turn)(0, -p.t / 2);
    return splitWall({ x: cx, z: cz, turn, length: id === 'f' || id === 'k' ? length : length - p.t * 2, thick: p.t, y1: top, holes: p.holes.filter((h) => h.side === id) });
  });
}

function shell(b, r, p) {
  const s = p.style;
  for (const [id, [x, z, turn, length]] of Object.entries(p.frames)) {
    const holes = p.holes.filter((h) => h.side === id);
    b.at(x, 0, z, turn, () => {
      facade(b, { length, y1: p.top, holes, hex: s.wall, kind: s.kind ?? PLASTER, shade: (px, py) => (py > p.top - 0.1 ? 0.7 : py < 0.05 ? 0.82 : 1) });
      p.floors.forEach((floor, k) => {
        const own = holes.filter((h) => h.k === k).map((h) => ({ ...h, x: -h.x, soot: h.soot ? h.soot * 0.7 : 0 }));
        b.at(0, 0, 0, Math.PI, () => facade(b, { length: length - p.t * 2, y0: floor, y1: p.ceils[k], holes: own, hex: s.inner[k % s.inner.length], kind: PLASTER, z: p.t, shade: (px, py) => (py < floor + 0.05 ? 0.78 : py > p.ceils[k] - 0.05 ? 0.86 : 1) }));
      });
      for (const h of holes) opening(b, r, h, p);
    });
  }
}

function opening(b, r, h, p) {
  const s = p.style;
  reveal(b, h, 0, -p.t, s.wall, s.kind ?? PLASTER, 0.9);
  if (s.trim && !h.plain) trim(b, h, 0.13, 0.045, s.lintel, FORMED);
  if (!h.win) {
    if (h.k === 0) b.box(h.w + 0.36, 0.1, 0.42, h.x, 0.05, 0.21, '#8d877a', FORMED, { skip: 'kb' });
    for (const q of h.leaves || []) {
      const w = h.w / 2 - 0.04;
      const x = h.x + q * (h.w / 2 + 0.02 + w / 2);
      leaf(b, x, h.y, w, h.h - 0.05, s.door, 0.085);
      for (const [lo, hi] of [[0.07, 0.42], [0.5, 0.92]]) b.box(w * 0.68, h.h * (hi - lo), 0.02, x, h.y + (h.h * (lo + hi)) / 2, 0.112, s.panel || s.door, WOOD, { skip: 'k', shade: 1.2 });
    }
    return;
  }
  const mid = -(p.sash ?? p.t / 2);
  const [l, y0, e, y1] = paneOf(h);
  ring(b, l - RIM, e + RIM, y0 - RIM, y1 + RIM, RIM, mid + 0.045, mid - 0.045, s.frame, WOOD);
  glaze(b, r, [l, y0, e, y1], mid, { frame: s.frame, cols: h.cols ?? 2, rows: h.rows ?? 2, crack: h.crack });
  b.box(h.w + 0.26, 0.1, 0.14, h.x, h.y - 0.035, 0.05, s.lintel, FORMED, { skip: 'kb' });
  if (s.board) b.box(h.w + 0.12, 0.05, 0.1, h.x, h.y, -p.t - 0.03, s.frame, WOOD, { skip: 'f' });
  if (h.shut) for (const q of h.shut === 'one' ? [1] : [-1, 1]) leaf(b, h.x + q * (h.w * 0.5 + h.w * 0.245 + 0.01), h.y, h.w * 0.49, h.h, s.shutter);
}

function band(b, p, y, h, out, hex, kind) {
  for (const [id, [x, z, turn, length]] of Object.entries(p.frames)) {
    const cuts = p.holes.filter((q) => q.side === id && q.y < y + h && q.y + q.h > y).map((q) => [q.x - q.w / 2 - 0.13, q.x + q.w / 2 + 0.13]).sort((q, c) => q[0] - c[0]);
    const edges = [-length / 2, ...cuts.flat(), length / 2];
    b.at(x, y, z, turn, () => {
      for (let i = 0; i < edges.length; i += 2) {
        const [a, c] = [edges[i], edges[i + 1]];
        if (c - a < 0.05) continue;
        const la = i === 0 ? a - out : a;
        const lc = i === edges.length - 2 ? c + out : c;
        b.poly([[la, 0, out], [lc, 0, out], [lc, h, out], [la, h, out]], hex, kind);
        b.poly([[la, h, out], [lc, h, out], [c, h, 0], [a, h, 0]], hex, kind);
        if (y > 0) b.poly([[a, 0, 0], [c, 0, 0], [lc, 0, out], [la, 0, out]], hex, kind, 0.55);
        if (i > 0) b.poly([[a, 0, 0], [a, 0, out], [a, h, out], [a, h, 0]], hex, kind, 0.8);
        if (i < edges.length - 2) b.poly([[c, 0, out], [c, 0, 0], [c, h, 0], [c, h, out]], hex, kind, 0.8);
      }
    });
  }
}

function quoins(b, w, d, y0, y1, hex, step) {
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

function deckSolids({ x0, x1, z0, z1, y, t, hole }) {
  const rows = hole ? [[x0, x1, z0, hole.z0], [x0, x1, hole.z1, z1], [x0, hole.x0, hole.z0, hole.z1], [hole.x1, x1, hole.z0, hole.z1]] : [[x0, x1, z0, z1]];
  return rows.filter(([a, c, e, g]) => c - a > 0.02 && g - e > 0.02).map(([a, c, e, g]) => [(a + c) / 2, (e + g) / 2, c - a, g - e, y, ...(t ? [y - t] : [])].map(near));
}

function deck(b, { x0, x1, z0, z1, y, t, hole, floor, under, cols = [], rows = [] }) {
  const xs = unique([x0, x1, ...cols, ...(hole ? [hole.x0, hole.x1] : [])]);
  const zs = unique([z0, z1, ...rows, ...(hole ? [hole.z0, hole.z1] : [])]);
  for (let i = 0; i < xs.length - 1; i++) {
    for (let j = 0; j < zs.length - 1; j++) {
      const [a, c, e, g] = [xs[i], xs[i + 1], zs[j], zs[j + 1]];
      const mx = (a + c) / 2;
      const mz = (e + g) / 2;
      if (hole && mx > hole.x0 && mx < hole.x1 && mz > hole.z0 && mz < hole.z1) continue;
      b.poly([[a, y, g], [c, y, g], [c, y, e], [a, y, e]], floor.hex, floor.kind);
      if (t) b.poly([[a, y - t, e], [c, y - t, e], [c, y - t, g], [a, y - t, g]], under.hex, under.kind, 0.95);
    }
  }
  if (!hole) return;
  const { x0: a, x1: c, z0: e, z1: g } = hole;
  const l = y - t;
  const side = under.edge || under.hex;
  b.poly([[a, l, g], [a, l, e], [a, y, e], [a, y, g]].reverse(), side, under.kind, 0.85);
  b.poly([[c, l, e], [c, l, g], [c, y, g], [c, y, e]].reverse(), side, under.kind, 0.85);
  b.poly([[a, l, e], [c, l, e], [c, y, e], [a, y, e]], side, under.kind, 0.9);
  b.poly([[c, l, g], [a, l, g], [a, y, g], [c, y, g]], side, under.kind, 0.9);
}

function flightSolids(s) {
  return Array.from({ length: s.n - 1 }, (_, i) => solidAt(s.x, s.z, s.turn, s.y, [0, -(i + 0.5) * s.run, s.w, s.run, (i + 1) * s.rise, s.closed ? -(s.drop || 0) : Math.max(0, (i - 1) * s.rise)]));
}

function flight(b, s) {
  const { n, rise, run } = s;
  const a = s.w / 2;
  const drop = s.drop || 0;
  const base = (i) => (s.closed ? -drop : Math.max(0, (i - 1) * rise));
  const kind = s.kind ?? CONCRETE;
  const side = s.side || s.hex;
  const skip = s.skip || '';
  b.at(s.x, s.y, s.z, s.turn, () => {
    for (let i = 0; i < n - 1; i++) {
      const y = (i + 1) * rise;
      const [p, q] = [-i * run, -(i + 1) * run];
      b.poly([[-a, i * rise, p], [a, i * rise, p], [a, y, p], [-a, y, p]], side, kind, [0.7, 0.7, 0.95, 0.95]);
      b.poly([[-a, y, p], [a, y, p], [a, y, q], [-a, y, q]], s.hex, kind, [1.08, 1.08, 0.86, 0.86]);
      if (!skip.includes('r')) b.poly([[a, base(i), p], [a, base(i + 1), q], [a, y, q], [a, y, p]], side, kind, 0.85);
      if (!skip.includes('l')) b.poly([[-a, base(i + 1), q], [-a, base(i), p], [-a, y, p], [-a, y, q]], side, kind, 0.85);
    }
    const end = -(n - 1) * run;
    if (!s.closed) b.poly([[-a, base(n - 1), end], [a, base(n - 1), end], [a, 0, -run], [-a, 0, -run]], side, kind, 0.8);
    b.poly([[a, base(n - 1), end], [-a, base(n - 1), end], [-a, (n - 1) * rise, end], [a, (n - 1) * rise, end]], side, kind, 0.85);
    for (const q of s.rail || []) {
      const x = q * (a - 0.025);
      const at = (i, h) => [x, (i + 0.5) * rise + rise / 2 + h, -(i + 0.5) * run];
      b.bar(at(0, 0.9), at(n - 2, 0.9), 0.05, 0.05, s.bar, WOOD);
      b.bar(at(0, 0.46), at(n - 2, 0.46), 0.025, 0.03, s.post, s.metal ?? METAL, { skip: 'fk' });
      const posts = Math.max(2, Math.round((n - 2) / 3.4));
      for (let i = 0; i <= posts; i++) {
        const m = Math.round(((n - 2) * i) / posts);
        b.box(0.035, 0.9, 0.035, x, (m + 1) * rise + 0.45, -(m + 0.5) * run, s.post, s.metal ?? METAL, { skip: 'tb' });
      }
    }
  });
}

function railSolids({ x0, z0, x1, z1, y }) {
  return [near((x0 + x1) / 2), near((z0 + z1) / 2), near(Math.max(Math.abs(x1 - x0), 0.05)), near(Math.max(Math.abs(z1 - z0), 0.05)), near(y + 0.93), near(y + 0.86)];
}

function rail(b, { x0, z0, x1, z1, y, bar = '#5e452d', post = '#33342f', metal = METAL, mids = [0.14, 0.52] }) {
  const length = Math.hypot(x1 - x0, z1 - z0);
  const n = Math.max(1, Math.round(length / 0.95));
  b.bar([x0, y + 0.9, z0], [x1, y + 0.9, z1], 0.055, 0.05, bar, WOOD);
  for (const h of mids) b.bar([x0, y + h, z0], [x1, y + h, z1], 0.025, 0.03, post, metal, { skip: 'fk' });
  for (let i = 0; i <= n; i++) b.box(0.035, 0.89, 0.035, x0 + ((x1 - x0) * i) / n, y + 0.445, z0 + ((z1 - z0) * i) / n, post, metal, { skip: 'tb' });
}

function divideSpec(p, d) {
  const along = d.x === undefined;
  const mid = (d.from + d.to) / 2;
  const turn = along ? 0 : QUARTER;
  const y0 = p.floors[d.k];
  const holes = (d.doors || []).map((q) => {
    const [at, w = 1.3, h = 2.2] = Array.isArray(q) ? q : [q];
    return { x: near(along ? at - mid : mid - at), y: y0, w, h };
  });
  return { x: along ? mid : d.x, z: along ? d.z : mid, turn, length: d.to - d.from, thick: PASS, y0, y1: p.ceils[d.k], holes };
}

function divide(b, p, d) {
  const w = divideSpec(p, d);
  const s = p.style;
  const hex = d.hex || s.inner[d.k % s.inner.length];
  const shade = (x, y) => (y < w.y0 + 0.05 ? 0.78 : y > w.y1 - 0.05 ? 0.86 : 1);
  b.at(w.x, 0, w.z, w.turn, () => {
    facade(b, { length: w.length, y0: w.y0, y1: w.y1, holes: w.holes, hex, kind: PLASTER, z: PASS / 2, shade });
    b.at(0, 0, 0, Math.PI, () => facade(b, { length: w.length, y0: w.y0, y1: w.y1, holes: w.holes.map((h) => ({ ...h, x: -h.x })), hex: d.back || hex, kind: PLASTER, z: PASS / 2, shade }));
    for (const h of w.holes) reveal(b, h, PASS / 2, -PASS / 2, s.casing || '#7d6146', WOOD, 1, false);
  });
}

const legs = (b, w, d, h, t, hex, kind = WOOD) => {
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(t, h, t, x * (w / 2 - t), h / 2, z * (d / 2 - t), hex, kind, { skip: 'tb' });
};

const FURNITURE = {
  table: {
    solids: [[0, 0, 1.3, 0.8, 0.77]],
    draw(b, r) {
      b.box(1.3, 0.06, 0.8, 0, 0.74, 0, '#87684a', WOOD);
      legs(b, 1.24, 0.74, 0.71, 0.07, '#6b5038');
      b.box(0.16, 0.12, 0.16, r(-0.4, 0.4), 0.83, r(-0.2, 0.2), '#a9a08a', METAL, { skip: 'b', taper: 0.8 });
    },
  },
  chair: {
    solids: [],
    draw(b) {
      b.box(0.42, 0.045, 0.42, 0, 0.45, 0, '#7c5f41', WOOD);
      b.box(0.42, 0.36, 0.035, 0, 0.77, -0.2, '#7c5f41', WOOD);
      for (const x of [-0.18, 0.18]) {
        b.box(0.04, 0.6, 0.04, x, 0.3, -0.2, '#664b32', WOOD, { skip: 'tb' });
        b.box(0.04, 0.44, 0.04, x, 0.22, 0.17, '#664b32', WOOD, { skip: 'tb' });
      }
    },
  },
  bed: {
    solids: [[0, 0, 1, 2, 0.5]],
    draw(b, r) {
      b.box(0.98, 0.22, 1.96, 0, 0.21, 0, '#6b4f35', WOOD, { skip: 'b' });
      b.box(0.92, 0.16, 1.88, 0, 0.4, 0, '#c9c2ae', CLOTH, { skip: 'b' });
      b.box(0.96, 0.08, 1.2, 0, 0.47, 0.34, pick(r, ['#6d4a42', '#51604f', '#4d5b6c']), CLOTH, { skip: 'b' });
      b.box(0.6, 0.11, 0.34, 0, 0.52, -0.7, '#ddd6c4', CLOTH, { skip: 'b', taper: 0.85 });
      b.box(0.98, 0.95, 0.05, 0, 0.475, -0.98, '#634830', WOOD, { skip: 'b' });
    },
  },
  shelf: {
    solids: [[0, 0, 1.3, 0.36, 1.95]],
    draw(b, r) {
      b.box(1.3, 1.95, 0.03, 0, 0.975, -0.165, '#5d482f', WOOD, { skip: 'b' });
      for (const s of [-1, 1]) b.box(0.04, 1.95, 0.33, s * 0.63, 0.975, 0.015, '#6b5437', WOOD, { skip: 'b' });
      for (let i = 0; i < 4; i++) {
        const y = 0.12 + i * 0.58;
        b.box(1.22, 0.035, 0.33, 0, y, 0.015, '#7a6240', WOOD, { skip: 'klr' });
        if (i === 3) continue;
        let x = -0.55;
        while (x < 0.35) {
          const w = r(0.16, 0.36);
          if (r() < 0.7) b.box(w, r(0.18, 0.4), 0.22, x + w / 2, y + 0.16, 0, pick(r, ['#8f4a37', '#5b6a4c', '#a58c5a', '#4d5f70', '#b8ad93']), pick(r, [CLOTH, WOOD]), { skip: 'kb' });
          x += w + r(0.05, 0.25);
        }
      }
    },
  },
  wardrobe: {
    solids: [[0, 0, 1.2, 0.56, 1.95]],
    draw(b) {
      b.box(1.2, 1.9, 0.52, 0, 0.97, -0.01, '#694c33', WOOD, { skip: 'b' });
      b.box(1.28, 0.07, 0.58, 0, 1.95, 0, '#5a3f2a', WOOD);
      for (const s of [-1, 1]) {
        b.box(0.54, 1.72, 0.025, s * 0.285, 0.98, 0.26, '#7b5b3d', WOOD, { skip: 'k' });
        b.box(0.03, 0.14, 0.03, s * 0.06, 1, 0.285, '#a08f5f', METAL, { skip: 'k' });
      }
    },
  },
  stove: {
    solids: [[0, 0, 0.7, 0.6, 0.86]],
    draw(b, r, room) {
      b.box(0.66, 0.74, 0.54, 0, 0.45, 0, '#4a4844', METAL, { skip: 'b' });
      b.box(0.72, 0.05, 0.6, 0, 0.845, 0, '#383733', METAL);
      b.box(0.3, 0.26, 0.03, -0.12, 0.46, 0.28, '#5f5b54', METAL, { skip: 'k' });
      b.box(0.24, 0.15, 0.24, 0.14, 0.94, 0.06, '#8d8a7e', METAL, { skip: 'b' });
      pipe(b, [[-0.2, 0.86, -0.12], [-0.2, room, -0.12]], 0.06, 6, '#3c3a36', METAL);
    },
  },
  sofa: {
    solids: [[0, 0, 1.8, 0.8, 0.48], [0, -0.3, 1.8, 0.2, 0.85]],
    draw(b, r) {
      const hex = pick(r, ['#6b5a48', '#5a6353', '#6f4b43']);
      b.box(1.8, 0.32, 0.78, 0, 0.24, 0, hex, CLOTH, { skip: 'b', shade: 0.85 });
      b.box(1.8, 0.5, 0.2, 0, 0.64, -0.29, hex, CLOTH, { skip: 'b' });
      for (const s of [-1, 1]) {
        b.box(0.18, 0.28, 0.78, s * 0.81, 0.52, 0, hex, CLOTH, { skip: 'b', shade: 0.95 });
        b.box(0.7, 0.13, 0.56, s * 0.36, 0.455, 0.08, hex, CLOTH, { skip: 'bk', shade: 1.15 });
      }
    },
  },
  sink: {
    solids: [[0, 0, 1.4, 0.6, 0.9]],
    draw(b) {
      b.box(1.36, 0.84, 0.54, 0, 0.42, -0.01, '#a7a491', WOOD, { skip: 'b' });
      b.box(1.42, 0.05, 0.6, 0, 0.865, 0, '#7e7a70', CONCRETE);
      for (const x of [-0.45, 0, 0.45]) b.box(0.4, 0.66, 0.02, x, 0.42, 0.265, '#b8b49f', WOOD, { skip: 'k' });
      b.box(0.44, 0.012, 0.36, 0.3, 0.896, 0.02, '#4b4c4a', METAL, { skip: 'b' });
      b.box(0.04, 0.26, 0.04, 0.3, 1.02, -0.22, '#8f8f88', METAL, { skip: 'b' });
    },
  },
  crates: {
    solids: [[-0.36, 0, 0.7, 0.7, 0.62], [0.4, 0.05, 0.62, 0.62, 0.5]],
    draw(b, r) {
      const one = (w, h, d, x, y, z, turn) => {
        b.box(w, h, d, x, y + h / 2, z, pick(r, ['#86704b', '#7a6442', '#8f7850']), WOOD, { turn, skip: 'b' });
        for (const u of [0.14, 0.86]) b.box(w + 0.025, 0.07, d + 0.025, x, y + h * u, z, '#5f4a2f', WOOD, { turn, skip: 'tb' });
      };
      one(0.66, 0.62, 0.66, -0.36, 0, 0, 0);
      one(0.55, 0.5, 0.55, 0.4, 0, 0.05, 0.12);
      one(0.44, 0.34, 0.44, -0.34, 0.62, 0, -0.2);
    },
  },
  counter: {
    solids: [[0, 0, 3.4, 0.7, 1.02]],
    draw(b) {
      b.box(3.32, 0.95, 0.58, 0, 0.475, 0, '#6b4f35', WOOD, { skip: 'b' });
      b.box(3.4, 0.07, 0.7, 0, 0.985, 0, '#8a7350', WOOD);
      for (let i = 0; i < 4; i++) b.box(0.7, 0.62, 0.03, -1.22 + i * 0.815, 0.5, 0.3, '#7d6144', WOOD, { skip: 'k' });
      b.box(0.42, 0.3, 0.36, -1, 1.17, 0, '#4f4d47', METAL, { skip: 'b', taper: 0.8 });
      b.box(0.36, 0.05, 0.26, 0.9, 1.12, 0, '#8d8a7e', METAL);
      b.box(0.12, 0.09, 0.12, 0.9, 1.06, 0, '#5b5953', METAL, { skip: 'tb' });
    },
  },
  rug: {
    solids: [],
    draw(b, r) {
      b.box(1.7, 0.014, 1.15, 0, 0.007, 0, pick(r, ['#6f3f38', '#4f5a4c', '#7a6243']), CLOTH, { skip: 'b' });
      b.box(1.4, 0.006, 0.86, 0, 0.017, 0, '#a08d68', CLOTH, { skip: 'bfkrl' });
    },
  },
};

const itemSolids = (p) => (p.items || []).flatMap(([type, k, x, z, turn = 0]) => FURNITURE[type].solids.map((row) => solidAt(x, z, turn, p.floors[k], row)));

function furnish(b, r, p) {
  for (const [type, k, x, z, turn = 0] of p.items || []) b.at(x, p.floors[k], z, turn, () => FURNITURE[type].draw(b, r, p.ceils[k] - p.floors[k]));
}

function lampAt(b, x, y, z, drop = 0.36) {
  b.box(0.012, drop, 0.012, x, y - drop / 2, z, '#2d2b28', METAL, { skip: 'tb' });
  b.box(0.34, 0.13, 0.34, x, y - drop - 0.03, z, '#5d6a5a', METAL, { taper: 0.25, skip: 'b' });
  b.box(0.34, 0.13, 0.34, x, y - drop - 0.03, z, '#d8cfae', CLOTH, { taper: 0.25, skip: 'tfkrl', shade: 0.9 });
}

function insideSolids(p) {
  return [...(p.decks || []).flatMap(deckSolids), ...(p.walls || []).flatMap((d) => splitWall(divideSpec(p, d))), ...(p.flights || []).flatMap(flightSolids), ...(p.rails || []).map(railSolids), ...itemSolids(p)];
}

function inside(b, r, p) {
  for (const d of p.decks) deck(b, d);
  for (const d of p.walls) divide(b, p, d);
  for (const s of p.flights) flight(b, s);
  for (const q of p.rails) rail(b, q);
  furnish(b, r, p);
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

function gable(b, r, { w, d, low, high, wallD, wallX, top, t, wall, nx, ny, front, back }) {
  const e = w / 2;
  roofSide(b, r, [-e, low, d / 2], [e, low, d / 2], [e, high, 0], [-e, high, 0], nx, ny, { gone: front });
  roofSide(b, r, [e, low, -d / 2], [-e, low, -d / 2], [-e, high, 0], [e, high, 0], nx, ny, { gone: back });
  ridgeCap(b, [-e, high, 0], [e, high, 0], 4);
  const slope = (high - low) / (d / 2);
  const base = low + slope * (d / 2 - wallD / 2) - 0.12;
  const ix = wallX - t;
  const iz = wallD / 2 - t;
  const lift = (z) => high - slope * z - 0.42;
  b.poly([[-ix, lift(iz), iz], [-ix, lift(0), 0], [ix, lift(0), 0], [ix, lift(iz), iz]], '#4c3b2a', WOOD, 0.8);
  b.poly([[ix, lift(iz), -iz], [ix, lift(0), 0], [-ix, lift(0), 0], [-ix, lift(iz), -iz]], '#4c3b2a', WOOD, 0.8);
  for (const s of [-1, 1]) {
    b.at(s * wallX, 0, 0, s * QUARTER, () => {
      b.poly([[-wallD / 2, top, 0], [wallD / 2, top, 0], [wallD / 2, base, 0], [0, high - 0.1, 0], [-wallD / 2, base, 0]], wall, PLASTER, [0.9, 0.9, 0.7, 0.75, 0.7]);
      b.poly([[iz, top - 0.05, -t], [-iz, top - 0.05, -t], [0, high - 0.35, -t]], '#7d4a37', BRICK, 0.7);
      const h = { x: 0, y: low + (high - low) * 0.3, w: 0.75, h: 0.85 };
      rect(b, 0, h.y, h.w, h.h, 0.012, '#2c2620', WOOD);
      trim(b, h, 0.1, 0.05, '#9c9484', FORMED);
      for (let i = 0; i < 4; i++) b.box(h.w, 0.12, 0.025, 0, h.y + 0.12 + i * 0.205, 0.035, '#6f604b', WOOD, { tilt: -0.5, skip: 'lrk' });
    });
    const o = (s * w) / 2;
    for (const q of [-1, 1]) {
      const a = [o, low, (q * d) / 2];
      const c = [o, high, 0];
      const strip = [[a[0], a[1] - 0.16, a[2]], [c[0], c[1] - 0.18, c[2]], c, a];
      b.poly(s * q > 0 ? strip : strip.reverse(), '#5f4a35', WOOD, 0.9);
    }
    const under = (q) => [[o, low - 0.1, (q * d) / 2], [s * wallX, low - 0.1, (q * d) / 2], [s * wallX, high - 0.12, 0], [o, high - 0.12, 0]];
    b.poly(s > 0 ? under(1) : under(1).reverse(), '#4c3b2a', WOOD, 0.6);
    b.poly(s > 0 ? under(-1).reverse() : under(-1), '#4c3b2a', WOOD, 0.6);
  }
  for (const q of [-1, 1]) b.poly([[-e, low - 0.1, (q * wallD) / 2], [e, low - 0.1, (q * wallD) / 2], [e, low - 0.1, (q * d) / 2], [-e, low - 0.1, (q * d) / 2]][q > 0 ? 'slice' : 'reverse'](), '#4c3b2a', WOOD, 0.6);
}

function chimney(b, x, z, y0, y1, w = 0.7, d = 0.6, pots = 2) {
  b.box(w, y1 - y0 - 0.3, d, x, (y0 + y1 - 0.3) / 2, z, '#8a4d39', BRICK, { skip: 'tb' });
  b.box(w + 0.14, 0.12, d + 0.14, x, y1 - 0.27, z, '#8d877a', FORMED);
  for (let i = 0; i < pots; i++) {
    const px = x + (i - (pots - 1) / 2) * 0.32;
    b.box(0.19, 0.22, 0.19, px, y1 - 0.11, z, '#9a5a42', CONCRETE, { skip: 'tb', taper: 0.85 });
    b.poly([[px - 0.08, y1 - 0.02, z + 0.08], [px + 0.08, y1 - 0.02, z + 0.08], [px + 0.08, y1 - 0.02, z - 0.08], [px - 0.08, y1 - 0.02, z - 0.08]], '#0b0a09', CLOTH);
  }
}

function drain(b, x, z, y1, out) {
  pipe(b, [[x + out[0], y1, z + out[1]], [x, y1 - 0.35, z], [x, 0.3, z], [x + out[0], 0.12, z + out[1]]], 0.05, 5, '#5f625e', METAL);
}

function scatter(b, r, n, place, small = 0.12, large = 0.3) {
  for (let i = 0; i < n; i++) {
    const [x, y, z] = place(r);
    const s = r(small, large);
    if (r() < 0.6) b.box(0.25, 0.08, 0.12, x, y + 0.03, z, pick(r, ['#8d4b37', '#7a3f2e', '#9a5a44']), CONCRETE, { turn: r(0, 3), tilt: r(-0.5, 0.5), roll: r(-0.4, 0.4), skip: 'b' });
    else b.at(x, y + s * 0.18, z, 0, () => b.add(chunk(s, s * 0.62, s * 0.85, r), pick(r, ['#9b9382', '#857f72', '#b3a68c', '#8a4c39']), CONCRETE));
  }
}

const BOARDS = { hex: '#8a6d4c', kind: WOOD };
const TILES = { hex: '#8d8474', kind: CONCRETE };
const CEILING = { hex: '#e6e3da', kind: PLASTER };
const STAIR = { hex: '#94744f', side: '#cbbfa4', kind: WOOD, bar: '#5e452d', post: '#4a3827', metal: WOOD };

const HOUSE = plot({
  w: 9.2, d: 8, t: 0.32, top: 5.95, floors: [0.12, 3.12], ceils: [2.87, 5.72],
  style: { wall: '#c4b290', inner: ['#ded6c1', '#cfd6c9'], trim: true, lintel: '#9c9484', frame: '#c2b9a4', shutter: '#5a6a55', door: '#5b3f2a', panel: '#6b4c34', board: true },
  holes: [
    gate('f', 0, 0, 1.8, 2.33, { leaves: [-1, 1] }),
    ...wins('f', 0, [-3.1, 3.1], 1.3, 1.4, { shut: 'two', each: [{}, { crack: true }] }),
    ...wins('f', 1, [-3.1, 0, 3.1], 1.3, 1.4, { shut: 'two', each: [{ shut: 'one' }, {}, { crack: true, soot: 0.7 }] }),
    gate('k', 0, -0.4, 1.8, 2.33, { leaves: [-1] }),
    ...wins('k', 0, [-3.1, 3.1], 1.3, 1.4, { each: [{ crack: true }, {}] }),
    ...wins('k', 1, [-3.1, 0, 3.1], 1.3, 1.4, { each: [{ shut: 'two' }, {}, { shut: 'one' }] }),
    ...wins('r', 0, [-1.9, 1.9], 1.3, 1.4, { each: [{}, { crack: true }] }),
    ...wins('r', 1, [-1.9, 1.9], 1.3, 1.4, { each: [{ shut: 'two' }, {}] }),
    ...wins('l', 0, [-1.9, 1.9], 1.3, 1.4, {}),
    ...wins('l', 1, [-1.9, 1.9], 1.3, 1.4, { each: [{ crack: true, soot: 0.6 }, { shut: 'two' }] }),
  ],
  decks: [
    { x0: -4.28, x1: 4.28, z0: -3.68, z1: 3.68, y: 0.12, t: 0, floor: TILES },
    { x0: -4.28, x1: 4.28, z0: -3.68, z1: 3.68, y: 3.12, t: 0.25, floor: BOARDS, under: CEILING, hole: { x0: 0.22, x1: 1.45, z0: -1.06, z1: 2.3 } },
    { x0: -4.28, x1: 4.28, z0: -3.68, z1: 3.68, y: 5.92, t: 0.2, floor: { hex: '#6d583e', kind: WOOD }, under: CEILING },
  ],
  walls: [
    { k: 0, x: -1.42, from: -3.68, to: 3.68, doors: [2.45, -2.4] },
    { k: 0, x: 1.52, from: -3.68, to: 3.68, doors: [-2.4] },
    { k: 1, x: -1.42, from: -3.68, to: 3.68, doors: [2.45, -2.4] },
    { k: 1, x: 1.52, from: -3.68, to: 3.68, doors: [-2.4] },
    { k: 1, z: 0, from: -4.28, to: -1.49 },
  ],
  flights: [{ x: 0.845, z: 2.3, turn: 0, w: 1.25, n: 13, rise: 3 / 13, run: 0.28, y: 0.12, closed: true, rail: [-1], skip: 'r', ...STAIR }],
  rails: [{ x0: 0.17, z0: -1.02, x1: 0.17, z1: 2.35, y: 3.12, post: '#4a3827', metal: WOOD }, { x0: 0.17, z0: 2.35, x1: 1.42, z1: 2.35, y: 3.12, post: '#4a3827', metal: WOOD }],
  items: [
    ['table', 0, -3.8, 0, QUARTER], ['chair', 0, -3, 0.1, -QUARTER], ['chair', 0, -3.8, 1.05, Math.PI], ['stove', 0, -1.9, 0.2, -QUARTER], ['sink', 0, -3.95, -2.9, QUARTER],
    ['sofa', 0, 3.8, 0, -QUARTER], ['shelf', 0, 1.8, 0.6, QUARTER], ['rug', 0, 2.8, 0.1, QUARTER], ['crates', 0, 3.52, 3.2, 0],
    ['bed', 1, -3.72, 1.12, 0], ['wardrobe', 1, -2.3, 0.4, 0], ['bed', 1, -3.72, -1.12, Math.PI], ['shelf', 1, -2.3, -0.3, Math.PI],
    ['table', 1, 3.8, 0, QUARTER], ['chair', 1, 3.05, -0.1, QUARTER], ['wardrobe', 1, 1.9, 1.6, QUARTER], ['crates', 1, 3.52, 3.2, 0],
  ],
});

function house() {
  const r = rng(1207);
  const b = builder();
  const p = HOUSE;
  shell(b, r, p);
  band(b, p, 0, 0.5, 0.05, '#8d8677', FORMED);
  band(b, p, 2.92, 0.14, 0.05, '#a79c86', FORMED);
  inside(b, r, p);
  gable(b, r, { w: 10, d: 9, low: 5.75, high: 9.35, wallD: 8, wallX: 4.6, top: 5.95, t: p.t, wall: '#c4b290', nx: 9, ny: 5, front: ['5:1', '6:1', '6:2'], back: ['1:3'] });
  chimney(b, 2.6, -1.1, 7.4, 9.9);
  drain(b, -4.5, 4.1, 5.75, [0, 0.3]);
  drain(b, 4.5, -4.1, 5.75, [0, -0.3]);
  b.box(2.2, 0.09, 0.42, 0, 2.86, 4.2, '#6b4a36', WOOD, { tilt: 0.25 });
  scatter(b, r, 9, (q) => [4.62 + q(0.05, 0.3), 0, q(-1.4, 1.2)]);
  lampAt(b, -0.55, 2.87, 0.4);
  lampAt(b, -2.9, 2.87, -0.6);
  lampAt(b, -0.55, 5.72, -2.2);
  return b.parts();
}

const TALL = plot({
  w: 13.2, d: 8.8, t: 0.34, top: 9.9, floors: [0.12, 3.42, 6.72], ceils: [3.17, 6.47, 9.5],
  style: { wall: '#bfb096', inner: ['#dbd1b9', '#c9d2ca', '#dcd3c4'], trim: true, lintel: '#a0967f', frame: '#c5bda9', shutter: '#4f5d63', door: '#4c3524', panel: '#5d4330' },
  holes: [
    gate('f', 0, 0, 1.8, 2.53, { leaves: [-1, 1] }),
    ...wins('f', 0, [-5.25, -2.65, 2.65, 5.25], 1.3, 1.6, { each: [{}, { crack: true }, {}, {}] }),
    gate('f', 1, 0, 1.4, 2.53),
    ...wins('f', 1, [-5.25, -2.65, 2.65, 5.25], 1.3, 1.6, { shut: 'two', each: [{}, { shut: 'one' }, { crack: true, soot: 0.75 }, {}] }),
    ...wins('f', 2, [-5.25, -2.65, 0, 2.65, 5.25], 1.3, 1.4, { each: [{ shut: 'two' }, {}, {}, { crack: true }, { shut: 'one' }] }),
    gate('k', 0, -0.5, 1.8, 2.43, { leaves: [1], plain: true }),
    ...wins('k', 0, [-5.25, -2.9, 2.9, 5.25], 1.3, 1.5, { plain: true, each: [{}, { crack: true }, {}, {}] }),
    ...wins('k', 1, [-5.25, 0, 2.9, 5.25], 1.3, 1.5, { plain: true, each: [{ crack: true }, {}, {}, {}] }),
    ...wins('k', 2, [-5.25, -2.9, 0, 5.25], 1.3, 1.4, { plain: true, each: [{}, {}, {}, { crack: true, soot: 0.6 }] }),
    ...[0, 1, 2].flatMap((k) => wins('r', k, [-2.4, 2.4], 1.3, k > 1 ? 1.4 : 1.5, { plain: true, each: [{ crack: k === 1 }, {}] })),
    ...[0, 1, 2].flatMap((k) => wins('l', k, [-2.4, 2.4], 1.3, k > 1 ? 1.4 : 1.5, { plain: true, each: [{}, { crack: k === 0 }] })),
  ],
  decks: [
    { x0: -6.26, x1: 6.26, z0: -4.06, z1: 4.06, y: 0.12, t: 0, floor: TILES },
    ...[3.42, 6.72].map((y) => ({ x0: -6.26, x1: 6.26, z0: -4.06, z1: 4.06, y, t: 0.25, floor: BOARDS, under: CEILING, hole: { x0: 0.35, x1: 1.6, z0: -1.04, z1: 2.2 } })),
    { x0: -6.26, x1: 6.26, z0: -4.06, z1: 4.06, y: 9.72, t: 0.22, floor: { hex: '#6d583e', kind: WOOD }, under: CEILING },
  ],
  walls: [
    ...[0, 1, 2].flatMap((k) => [
      { k, x: -1.57, from: -4.06, to: 4.06, doors: [2.8, -2.6] },
      { k, x: 1.67, from: -4.06, to: 4.06, doors: [-2.6] },
    ]),
    { k: 0, z: 0, from: -6.26, to: -1.64, doors: [-3.3] },
    { k: 0, z: 0.3, from: 1.74, to: 6.26, doors: [[3.6, 1.5]] },
    { k: 1, z: 0, from: -6.26, to: -1.64 },
    { k: 1, z: 0.3, from: 1.74, to: 6.26, doors: [3.4] },
    { k: 2, z: 0.3, from: 1.74, to: 6.26, doors: [3.4] },
  ],
  flights: [0, 1].map((k) => ({ x: 0.975, z: 2.6, turn: 0, w: 1.27, n: 14, rise: 3.3 / 14, run: 0.28, y: 0.12 + k * 3.3, closed: k === 0, rail: [-1], skip: 'r', ...STAIR })),
  rails: [
    ...[3.42, 6.72].map((y) => ({ x0: 0.3, z0: -1, x1: 0.3, z1: 2.25, y, post: '#4a3827', metal: WOOD })),
    { x0: 0.3, z0: 2.25, x1: 1.57, z1: 2.25, y: 6.72, post: '#4a3827', metal: WOOD },
  ],
  items: [
    ['sink', 0, -5.94, 0.95, QUARTER], ['stove', 0, -1.98, 1.4, -QUARTER], ['table', 0, -5.58, 3.1, 0], ['chair', 0, -4.75, 3.2, -QUARTER], ['shelf', 0, -4.8, -0.28, Math.PI], ['crates', 0, -5.5, -3.5, 0],
    ['sofa', 0, 2.2, 2.4, QUARTER], ['table', 0, 5.7, 1.1, QUARTER], ['shelf', 0, 5.2, 0.04, Math.PI], ['wardrobe', 0, 2.1, -0.8, QUARTER],
    ['bed', 1, -5.7, 1.12, 0], ['wardrobe', 1, -3.4, 0.38, 0], ['bed', 1, -5.7, -1.12, Math.PI], ['table', 1, -2.9, -0.5, 0], ['chair', 1, -2.9, -1.2, Math.PI], ['rug', 1, -4, -2.4, 0],
    ['sofa', 1, 5.8, 1.5, -QUARTER], ['shelf', 1, 2, 2.2, QUARTER], ['bed', 1, 5.7, -0.82, Math.PI], ['crates', 1, 4.1, -3.7, 0],
    ['bed', 2, -5.2, 0, QUARTER], ['wardrobe', 2, -1.98, 0.4, -QUARTER], ['table', 2, -5.4, 3.6, 0], ['bed', 2, 5.7, 1.4, 0], ['shelf', 2, 1.94, 2.2, QUARTER], ['crates', 2, 5.4, -0.5, 0], ['table', 2, 2.2, -1, QUARTER],
  ],
});

function dormer(b, x, z, y) {
  const h = { x: 0, y: 0.15, w: 0.8, h: 1 };
  b.at(x, y, z, z > 0 ? 0 : Math.PI, () => {
    rect(b, 0, 0, 1.25, 1.35, 0, '#c0b294', PLASTER);
    trim(b, h, 0.08, 0.04, '#a0967f', FORMED);
    for (const s of [-1, 1]) b.box(0.385, 0.98, 0.03, s * 0.2, 0.65, 0.02, s > 0 ? '#54636a' : '#4b5960', WOOD, { skip: 'k' });
    for (const s of [-1, 1]) b.poly([[s * 0.625, 0, 0], [s * 0.625, 1.35, 0], [s * 0.625, 1.35, -1.85]][s > 0 ? 'reverse' : 'slice'](), '#a89b80', PLASTER, 0.8);
    b.poly([[-0.625, 1.35, 0], [0.625, 1.35, 0], [0, 1.82, 0]], '#c0b294', PLASTER);
    for (const s of [-1, 1]) {
      const p = [[s * 0.78, 1.26, 0.16], [s * 0.78, 1.26, -1.9], [0, 1.9, -2.4], [0, 1.9, 0.16]];
      b.poly(s > 0 ? p : p.reverse(), CLAY, TILE);
      const f = [[s * 0.78, 1.18, 0.16], [s * 0.78, 1.26, 0.16], [0, 1.9, 0.16], [0, 1.8, 0.16]];
      b.poly(s > 0 ? f : f.reverse(), '#5f4a35', WOOD);
    }
  });
}

function balustrade(b, w, d, h, bars, hex = '#2f302e') {
  const side = (x, z, turn, length, n) => b.at(x, 0, z, turn, () => {
    b.box(length, 0.05, 0.05, 0, h, 0, hex, METAL);
    b.box(length, 0.035, 0.035, 0, 0.1, 0, hex, METAL, { skip: 'b' });
    for (let i = 0; i <= n; i++) b.box(0.028, h - 0.1, 0.028, (i / n - 0.5) * (length - 0.05), h / 2 + 0.05, 0, hex, METAL, { skip: 'tb' });
  });
  side(0, d, 0, w, bars);
  side(w / 2, d / 2, QUARTER, d, 2);
  side(-w / 2, d / 2, -QUARTER, d, 2);
}

function tallhouse() {
  const r = rng(2411);
  const b = builder();
  const p = TALL;
  shell(b, r, p);
  band(b, p, 0, 0.7, 0.07, '#8b8577', FORMED);
  band(b, p, 3.12, 0.2, 0.09, '#a89d88', FORMED);
  band(b, p, 6.42, 0.14, 0.05, '#a89d88', FORMED);
  band(b, p, 9.45, 0.36, 0.26, '#a89d88', FORMED);
  quoins(b, 13.2, 8.8, 0.7, 9.4, '#a39882', 0.88);
  b.box(3.4, 0.18, 0.86, 0, 3.32, 4.82, '#9a9282', FORMED);
  for (const s of [-1, 1]) b.box(0.2, 0.5, 0.6, s * 1.35, 2.98, 4.68, '#9a9282', FORMED, { skip: 'kt', taper: 1.15 });
  b.at(0, 3.41, 4.4, 0, () => balustrade(b, 3.34, 0.8, 0.98, 10));
  inside(b, r, p);
  const lo = 9.78;
  const hi = 13.2;
  const x = 7;
  const z = 5;
  const k = x - z;
  const e = 0.55;
  roofSide(b, r, [-x, lo, z], [x, lo, z], [k + e, hi, 0], [-k - e, hi, 0], 8, 4, { gone: ['5:1', '5:2'] });
  roofSide(b, r, [x, lo, -z], [-x, lo, -z], [-k - e, hi, 0], [k + e, hi, 0], 8, 4, { gone: ['1:1'] });
  roofSide(b, r, [x, lo, z], [x, lo, -z], [k + e, hi, 0], [k + e, hi, 0], 4, 4);
  roofSide(b, r, [-x, lo, -z], [-x, lo, z], [-k - e, hi, 0], [-k - e, hi, 0], 4, 4);
  ridgeCap(b, [-k - e, hi, 0], [k + e, hi, 0], 3);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) ridgeCap(b, [sx * x, lo, sz * z], [sx * (k + e), hi, 0], 1);
  for (const [px, pz] of [[-3.4, 3.62], [0, 3.62], [-2, -3.62]]) dormer(b, px, pz, 10.55);
  chimney(b, -4.2, -0.9, 11.2, 13.9, 0.95, 0.65, 2);
  chimney(b, 3.4, -1.2, 11.6, 13.7, 0.7, 0.6, 1);
  drain(b, -6.35, 4.52, 9.5, [0, 0.1]);
  for (const y of p.ceils) lampAt(b, -0.6, y, 0.4);
  return b.parts();
}

const LEVELS = [0, 1, 2, 3, 4];
const FLAT_ROOMS = [
  [['sink', -9.9, 3.2, QUARTER], ['table', -9.6, 0.5, QUARTER], ['bed', -9.95, -4.3, 0], ['wardrobe', -2.5, -2.1, -QUARTER], ['sofa', 9.95, 0.6, -QUARTER], ['shelf', 6.4, -0.62, 0], ['bed', 9.95, -4.3, 0], ['crates', 2.7, -1.72, QUARTER]],
  [['sofa', -9.95, 0.7, QUARTER], ['shelf', -6.4, -0.62, 0], ['bed', -9.95, -4.3, 0], ['sink', -2.5, -2.1, -QUARTER], ['table', 9.6, 0.4, QUARTER], ['wardrobe', 6.4, -0.5, 0], ['bed', 9.95, -4.3, 0], ['shelf', 2.4, -1.9, QUARTER]],
  [['bed', -9.95, 0.3, 0], ['wardrobe', -6.4, -0.5, 0], ['table', -9.7, -4.6, QUARTER], ['shelf', -2.4, -1.9, -QUARTER], ['sofa', 9.95, 0.6, -QUARTER], ['sink', 2.55, 0.3, QUARTER], ['bed', 9.95, -4.3, 0]],
  [['table', -9.6, 0.5, QUARTER], ['stove', -2.55, 0.2, -QUARTER], ['bed', -9.95, -4.3, 0], ['wardrobe', -2.5, -2.1, -QUARTER], ['bed', 9.95, 0.3, 0], ['crates', 6.4, -0.4, 0], ['shelf', 10.25, -3.6, -QUARTER], ['crates', 2.7, -1.72, QUARTER]],
  [['sofa', -9.95, 0.7, QUARTER], ['sink', -6.4, -0.52, 0], ['bed', -9.95, -4.3, 0], ['shelf', -2.4, -1.9, -QUARTER], ['table', 9.6, 0.5, QUARTER], ['shelf', 6.4, -0.62, 0], ['bed', 9.95, -4.3, 0]],
];

const FLATS = plot({
  w: 21.6, d: 10.3, zc: -0.55, t: 0.3, top: 15.6, floors: LEVELS.map((k) => near(0.12 + k * 3)), ceils: LEVELS.map((k) => near(2.87 + k * 3)),
  style: { wall: '#a8a192', inner: ['#d2cebd', '#d6ccb4', '#c7cfc8', '#dad1be', '#cdc8ba'], lintel: '#8f897c', frame: '#b5b0a0', door: '#4e5a54', panel: '#5d6a63' },
  holes: [
    gate('f', 0, 0, 1.9, 2.38, { leaves: [-1, 1] }),
    ...wins('f', 0, [-9.3, -6.5, -3.7, 3.7, 6.5, 9.3], 1.5, 1.45, { each: [{}, { crack: true }, {}, {}, { soot: 0.6 }, {}] }),
    ...[1, 2, 3, 4].flatMap((k) => [
      ...wins('f', k, [-9.3, -3.7, 3.7, 9.3], 1.5, 1.45, { each: [{ crack: k === 3 }, { soot: k === 4 ? 0.7 : 0 }, { crack: k === 1 }, { crack: k === 2, soot: k === 2 ? 0.8 : 0 }] }),
      ...wins('f', k, [0], 1.4, 1.45, { cols: 2, crack: k === 3 }),
      ...[-6.5, 6.5].map((x) => (k === 3 && x > 0 ? wins('f', k, [x], 1.5, 1.45, { crack: true, soot: 0.5 })[0] : gate('f', k, x, 1.35, 2.38))),
    ]),
    gate('k', 0, 0, 1.9, 2.38, { leaves: [-1] }),
    ...wins('k', 0, [-8.6, -4.3, 4.3, 8.6], 1.5, 1.45, { rows: 1, each: [{}, { crack: true }, {}, {}] }),
    ...[1, 2, 3, 4].flatMap((k) => wins('k', k, [-8.6, -4.3, 0, 4.3, 8.6], 1.5, 1.45, { rows: 1, each: [{ crack: k === 2 }, {}, {}, { crack: k === 4, soot: k === 4 ? 0.7 : 0 }, { soot: k === 1 ? 0.6 : 0 }] })),
    ...LEVELS.flatMap((k) => wins(k % 2 ? 'l' : 'r', k, [1.8], 1.5, 1.45, { rows: 1, crack: k > 1 && k < 4, soot: k === 3 ? 0.6 : 0 })),
  ],
  decks: [
    { x0: -10.5, x1: 10.5, z0: -5.4, z1: 4.3, y: 0.12, t: 0, floor: TILES },
    ...[3.12, 6.12, 9.12, 12.12].map((y, i) => ({ x0: -10.5, x1: 10.5, z0: -5.4, z1: 4.3, y, t: 0.25, floor: i % 2 ? { hex: '#80694d', kind: WOOD } : TILES, under: CEILING, hole: { x0: -0.55, x1: 2, z0: -1.9, z1: 1 } })),
  ],
  walls: LEVELS.flatMap((k) => [
    { k, x: -2.07, from: -5.4, to: 4.3, doors: k % 2 ? [2.6] : [2.6, -4.1] },
    { k, x: 2.07, from: -5.4, to: 4.3, doors: k % 2 ? [2.6, -4.1] : [2.6] },
    { k, z: -0.9, from: -10.5, to: -2.14, doors: [-8.4, -4.2] },
    { k, z: -0.9, from: 2.14, to: 10.5, doors: [4.2, 8.4] },
    { k, x: -6.4, from: -5.4, to: -0.97 },
    { k, x: 6.4, from: -5.4, to: -0.97 },
  ]),
  flights: [0, 1, 2, 3].flatMap((k) => {
    const look = { n: 7, rise: 3 / 14, run: 0.28, closed: k === 0, hex: '#9a9588', side: '#a59f90', kind: CONCRETE, bar: '#6b4a36', post: '#3b3d3a' };
    return [
      { x: 1.4, z: 1, turn: 0, w: 1.24, y: 0.12 + k * 3, rail: [-1], skip: 'r', ...look },
      { x: 0.085, z: -0.68, turn: Math.PI, w: 1.27, y: 1.62 + k * 3, drop: 1.5, rail: [-1, 1], ...look },
    ];
  }),
  rails: [
    ...[0, 1, 2, 3].flatMap((k) => [
      { x0: -0.51, z0: -1.86, x1: -0.51, z1: -0.72, y: 1.62 + k * 3, bar: '#6b4a36', mids: [0.48] },
      { x0: -0.51, z0: -1.86, x1: 1.98, z1: -1.86, y: 1.62 + k * 3, bar: '#6b4a36', mids: [0.48] },
      { x0: -0.6, z0: -1.95, x1: -0.6, z1: 0.96, y: 3.12 + k * 3, bar: '#6b4a36', mids: [0.48] },
      { x0: -0.6, z0: -1.95, x1: 1.98, z1: -1.95, y: 3.12 + k * 3, bar: '#6b4a36', mids: [0.48] },
    ]),
    { x0: 0.76, z0: 1.04, x1: 1.98, z1: 1.04, y: 12.12, bar: '#6b4a36', mids: [0.48] },
  ],
  items: FLAT_ROOMS.flatMap((list, k) => list.map(([type, x, z, turn]) => [type, k, x, z, turn])),
});

const landing = (k) => ({ x: 0.725, z: -1.29, w: 2.55, d: 1.22, top: near(1.62 + k * 3), low: k ? near(1.42 + k * 3) : 0.12 });
const BALCONIES = [1, 2, 3, 4].flatMap((k) => [-6.5, 6.5].filter((x) => k !== 3 || x < 0).map((x) => ({ k, x, y: near(0.1 + k * 3) })));

function brokenSlab(b, r, x, y, z, w, d, tilt) {
  b.box(w, 0.17, d, x, y, z, '#8f8a7e', FORMED, { tilt });
  b.at(x, y, z, 0, () => {
    for (let i = 0; i < 4; i++) {
      const px = (i / 3 - 0.5) * w * 0.8;
      pipe(b, [[px, 0, d / 2 - 0.05], [px + 0.02, 0.02, d / 2 + 0.16], [px + r(-0.1, 0.1), r(-0.12, 0.14), d / 2 + 0.34]], 0.012, 3, '#5b3a28', METAL);
    }
  }, tilt);
}

function flats() {
  const r = rng(3109);
  const b = builder();
  const p = FLATS;
  const zc = p.zc;
  shell(b, r, p);
  band(b, p, 0, 0.62, 0.06, '#837e72', FORMED);
  for (const y of [2.92, 8.92]) band(b, p, y, 0.14, 0.04, '#8f897c', FORMED);
  band(b, p, 15.5, 0.24, 0.12, '#8b8679', FORMED);
  inside(b, r, p);
  for (const k of [0, 1, 2, 3]) {
    const q = landing(k);
    b.box(q.w, q.top - q.low, q.d, q.x, (q.top + q.low) / 2, q.z, '#a19b8c', CONCRETE, { skip: k ? 'r' : 'rb', foot: 0.85 });
  }
  b.poly([[-10.5, 14.87, -5.4], [10.5, 14.87, -5.4], [10.5, 14.87, 4.3], [-10.5, 14.87, 4.3]], CEILING.hex, CEILING.kind, 0.95);
  b.at(0, 0, zc, 0, () => {
    for (const [x, z, turn, length] of [[0, 5.15, 0, 21.6], [10.8, 0, QUARTER, 10.3], [0, -5.15, Math.PI, 21.6], [-10.8, 0, -QUARTER, 10.3]]) {
      b.at(x, 0, z, turn, () => {
        const a = length / 2;
        const n = a - 0.25;
        b.poly([[-a, 15.6, 0], [a, 15.6, 0], [a, 16.25, 0], [-a, 16.25, 0]], '#9b9486', PLASTER);
        b.poly([[n, 15.75, -0.25], [-n, 15.75, -0.25], [-n, 16.25, -0.25], [n, 16.25, -0.25]], '#8f897c', FORMED, 0.7);
        b.poly([[-a, 16.25, 0], [a, 16.25, 0], [n, 16.25, -0.25], [-n, 16.25, -0.25]], '#a09a8c', FORMED);
      });
    }
    b.poly([[-10.55, 15.75, 4.9], [10.55, 15.75, 4.9], [10.55, 15.75, -4.9], [-10.55, 15.75, -4.9]], '#4e4b47', CONCRETE);
  });
  for (const { k, x, y } of BALCONIES) {
    b.box(3.6, 0.18, 1.28, x, y - 0.09, 5.24, '#908a7d', FORMED);
    const tone = pick(r, ['#7d8a86', '#99795f', '#8c8a78']);
    const bent = k === 2 && x < 0 ? 0.08 : 0;
    b.box(3.6, 0.92, 0.06, x, y + 0.5, 5.82, tone, RUST, { roll: bent * 0.25, tilt: bent });
    for (const s of [-1, 1]) b.box(0.06, 0.92, 1.2, x + s * 1.77, y + 0.5, 5.2, tone, RUST, { skip: 'k' });
    if ((k + (x > 0 ? 1 : 0)) % 2) b.box(1.1, 0.7, 0.02, x + 0.6, y + 0.64, 5.87, pick(r, ['#8f4238', '#b7ac92', '#4d6277']), CLOTH, { skip: 'k', roll: 0.05 });
  }
  brokenSlab(b, r, 5.7, 9.02, 4.85, 1.5, 0.7, 0.2);
  b.box(3, 0.16, 1.2, 0, 2.95, 5.15, '#8b8578', FORMED);
  for (const s of [-1, 1]) b.box(0.12, 2.9, 0.12, s * 1.38, 1.45, 5.6, '#6f6a5f', METAL, { skip: 'tb' });
  b.box(3, 0.6, 2.6, 0, 16.05, -1.8, '#9b9486', PLASTER, { skip: 'b' });
  for (const [x, z] of [[-6.4, -2.4], [6.8, 0.6]]) b.box(1.1, 0.6, 0.6, x, 16.05, z, '#8a4d39', BRICK, { skip: 'b' });
  scatter(b, r, 7, (q) => [q(4.6, 8), 0, 4.8 + q(0, 0.8)], 0.14, 0.36);
  for (const k of [0, 2]) lampAt(b, -1.2, p.ceils[k], 2.4);
  return b.parts();
}

const STORE = plot({
  w: 11.4, d: 9, t: 0.36, top: 6.1, floors: [0.12, 3.24], ceils: [2.98, 5.85],
  style: { wall: '#bcab88', inner: ['#c6ccb8', '#dacdb5'], trim: true, lintel: '#a59a84', frame: '#6a5140', shutter: '#6d4a3a', door: '#54392c', panel: '#644636' },
  holes: [
    gate('f', 0, 0, 1.9, 2.43),
    ...wins('f', 0, [-3.15, 3.15], 3.2, 1.5, { plain: true, cols: 4, rows: 2, each: [{}, { crack: true }] }),
    ...wins('f', 1, [-4, -1.35, 1.35, 4], 1.3, 1.4, { each: [{ shut: 'one' }, { crack: true }, {}, { crack: true, soot: 0.7 }] }),
    gate('k', 0, -2.4, 1.9, 2.33, { leaves: [1], plain: true }),
    ...wins('k', 0, [4.45], 1.3, 1.4, { plain: true }),
    ...wins('k', 1, [-4, -1.35, 4.45], 1.3, 1.4, { plain: true, each: [{}, { crack: true }, {}] }),
    ...wins('r', 0, [1.6], 1.5, 1.4, { plain: true, crack: true }),
    ...wins('r', 1, [-2.85, 1.6], 1.3, 1.4, { each: [{}, { shut: 'two' }] }),
    ...wins('l', 0, [-2.9, 1.6], 1.4, 1.4, { plain: true }),
    ...wins('l', 1, [-2.9, 1.6], 1.3, 1.4, { each: [{ shut: 'two' }, { crack: true, soot: 0.5 }] }),
  ],
  decks: [
    { x0: -5.34, x1: 5.34, z0: -4.14, z1: 4.14, y: 0.12, t: 0, floor: { hex: '#80705a', kind: WOOD } },
    { x0: -5.34, x1: 5.34, z0: -4.14, z1: 4.14, y: 3.24, t: 0.26, floor: BOARDS, under: CEILING, hole: { x0: 0.5, x1: 3.56, z0: -4.14, z1: -2.88 } },
    { x0: -5.34, x1: 5.34, z0: -4.14, z1: 4.14, y: 6.06, t: 0.21, floor: { hex: '#6d583e', kind: WOOD }, under: CEILING },
  ],
  walls: [
    { k: 0, z: -1.55, from: -5.34, to: 5.34, doors: [[-2.4, 1.5], [4.2, 1.4]] },
    { k: 1, z: -1.55, from: -5.34, to: 5.34, doors: [-2.6, 3.4] },
    { k: 1, x: 0, from: -1.48, to: 4.14 },
  ],
  flights: [{ x: 0.2, z: -3.515, turn: -QUARTER, w: 1.27, n: 13, rise: 0.24, run: 0.28, y: 0.12, closed: true, rail: [1], skip: 'l', ...STAIR }],
  rails: [{ x0: 0.45, z0: -2.83, x1: 3.52, z1: -2.83, y: 3.24, post: '#4a3827', metal: WOOD }, { x0: 0.45, z0: -4.1, x1: 0.45, z1: -2.83, y: 3.24, post: '#4a3827', metal: WOOD }],
  items: [
    ['counter', 0, 1.9, 0.1, 0], ['shelf', 0, 0.8, -1.28, 0], ['shelf', 0, 2.4, -1.28, 0], ['shelf', 0, -5.12, -0.5, QUARTER], ['shelf', 0, -4.2, -1.28, 0], ['shelf', 0, 5.12, -0.3, -QUARTER], ['crates', 0, -4.62, 3.4, 0], ['crates', 0, 4.6, 3.4, Math.PI], ['crates', 0, -4.6, -2.02, 0],
    ['bed', 1, -4.75, -0.44, 0], ['wardrobe', 1, -0.38, 0.6, -QUARTER], ['table', 1, -4.5, 3.6, 0], ['sofa', 1, 0.48, 1, QUARTER], ['rug', 1, 2.6, 1.6, QUARTER], ['table', 1, 4.8, 0.1, QUARTER], ['chair', 1, 4, 0.1, QUARTER], ['sink', 1, -4.6, -1.94, Math.PI], ['stove', 1, 1.2, -1.15, 0],
  ],
});

function awning(b, r, cx, w) {
  for (let i = 0; i < 9; i++) {
    const x = cx - (w * 9) / 2 + (i + 0.5) * w;
    const torn = r() < 0.28 ? r(0.35, 0.7) : 1;
    const top = [2.94, 4.56];
    const low = [2.94 - 0.36 * torn, 4.56 + 0.46 * torn];
    const tone = i % 2 ? '#c8bda4' : '#8c4236';
    const p = [[x - w / 2, low[0], low[1]], [x + w / 2, low[0] + (torn < 1 ? 0.08 : 0), low[1]], [x + w / 2, top[0], top[1]], [x - w / 2, top[0], top[1]]];
    b.poly(p, tone, CLOTH);
    b.poly(p.slice().reverse(), tone, CLOTH, 0.55);
    if (torn < 1) continue;
    const v = [[x - w / 2, low[0] - 0.17, low[1]], [x + w / 2, low[0] - 0.17, low[1]], [x + w / 2, low[0], low[1]], [x - w / 2, low[0], low[1]]];
    b.poly(v, tone, CLOTH, 0.9);
    b.poly(v.slice().reverse(), tone, CLOTH, 0.55);
  }
}

function shop() {
  const r = rng(4703);
  const b = builder();
  const p = STORE;
  shell(b, r, p);
  band(b, p, 2.96, 0.18, 0.08, '#a59a84', FORMED);
  b.box(8.4, 0.3, 0.09, 0, 2.79, 4.55, '#4c3a33', WOOD, { skip: 'k' });
  for (const s of [-1, 1]) {
    for (const x of [-1.68, 1.68]) b.box(0.12, 1.6, 0.1, s * 3.15 + x, 1.83, 4.53, '#5a4435', WOOD, { skip: 'k' });
    b.box(3.2, 0.82, 0.05, s * 3.15, 0.55, 4.52, '#5a4435', WOOD, { skip: 'kb' });
    for (const x of [-1, 0, 1]) b.box(0.84, 0.52, 0.03, s * 3.15 + x, 0.55, 4.55, '#6d5341', WOOD, { skip: 'kb' });
    awning(b, r, s * 3.15, 3.7 / 9);
  }
  inside(b, r, p);
  for (const x of [-3.6, -1.6, 0.1]) b.box(0.18, 0.18, 5.6, x, 2.9, 1.32, '#54422f', WOOD, { skip: 'tfk', shade: 0.9 });
  for (const x of [2.1, 4.1]) b.box(0.18, 0.18, 5.6, x, 2.9, 1.32, '#54422f', WOOD, { skip: 'tfk', shade: 0.9 });
  gable(b, r, { w: 12, d: 10, low: 5.95, high: 9.05, wallD: 9, wallX: 5.7, top: 6.1, t: p.t, wall: '#bcab88', nx: 9, ny: 4, front: ['6:1', '7:1', '7:2'], back: ['3:2'] });
  chimney(b, -3.6, 0.9, 8, 9.4);
  scatter(b, r, 7, (q) => [5.72 + q(0.05, 0.25), 0, q(-3, -0.4)], 0.1, 0.24);
  lampAt(b, 1.2, 2.98, 2);
  lampAt(b, -2.6, 2.98, 1.6);
  lampAt(b, -2.6, 5.85, 1.6);
  return b.parts();
}

function boards(b, r, { length, y0 = 0, topAt, holes = [], z = 0, tones, wide = 0.25, relief = 0.018, breaks = [] }) {
  const a = length / 2;
  const edges = unique([-a, a, ...breaks, ...holes.flatMap((h) => [h.x - h.w / 2, h.x + h.w / 2])]).filter((x) => x >= -a - 1e-3 && x <= a + 1e-3);
  let k = 0;
  for (let i = 0; i < edges.length - 1; i++) {
    const span = edges[i + 1] - edges[i];
    const n = Math.max(1, Math.round(span / wide));
    for (let j = 0; j < n; j++) {
      const l = edges[i] + (span * j) / n;
      const e = edges[i] + (span * (j + 1)) / n;
      const mid = (l + e) / 2;
      const cuts = holes.filter((h) => Math.abs(h.x - mid) < h.w / 2).sort((p, q) => p.y - q.y);
      const levels = [y0, ...cuts.flatMap((h) => [h.y, h.y + h.h]), null];
      const up = k % 2 ? z + relief : z;
      const hex = tones[Math.floor(r(0, tones.length))];
      const shade = r(0.86, 1.08);
      k += 1;
      for (let m = 0; m < levels.length; m += 2) {
        const lo = levels[m];
        const [tl, te] = levels[m + 1] === null ? [topAt(l), topAt(e)] : [levels[m + 1], levels[m + 1]];
        if (Math.max(tl, te) - lo < 0.02) continue;
        const foot = lo < 0.1 ? shade * 0.78 : shade;
        b.poly([[l, lo, up], [e, lo, up], [e, Math.max(te, lo), up], [l, Math.max(tl, lo), up]], hex, WOOD, [foot, foot, shade, shade]);
        if (up > z) {
          b.poly([[e, lo, up], [e, lo, z - 0.004], [e, Math.max(te, lo), z - 0.004], [e, Math.max(te, lo), up]], hex, WOOD, shade * 0.6);
          b.poly([[l, lo, z - 0.004], [l, lo, up], [l, Math.max(tl, lo), up], [l, Math.max(tl, lo), z - 0.004]], hex, WOOD, shade * 0.6);
        }
      }
    }
  }
}

const BARN = plot({
  w: 8.86, d: 6.76, t: 0.28, top: 3.2, floors: [0.04, 2.54], ceils: [2.34, 5.9],
  holes: [
    gate('f', 0, 0, 2.6, 2.6),
    gate('k', 0, 0, 2.6, 2.6),
    ...wins('l', 0, [0], 1.3, 1.36),
    ...wins('r', 0, [-1.6], 1.3, 1.36),
    gate('r', 1, -0.95, 1.2, 1.7),
  ],
  decks: [
    { x0: -4.15, x1: 4.15, z0: -3.1, z1: 3.1, y: 0.04, t: 0, floor: { hex: '#96805f', kind: CONCRETE } },
    { x0: 1.4, x1: 4.15, z0: -3.1, z1: 3.1, y: 2.54, t: 0.2, floor: { hex: '#a08864', kind: WOOD }, under: { hex: '#97805d', kind: WOOD }, hole: { x0: 1.4, x1: 2.68, z0: -0.24, z1: 3.1 } },
  ],
  walls: [],
  flights: [{ x: 2.04, z: 2.1, turn: 0, w: 1.24, n: 10, rise: 0.25, run: 0.26, y: 0.04, rail: [-1, 1], hex: '#a68b63', side: '#8d7450', kind: WOOD, bar: '#7d6646', post: '#6b5538', metal: WOOD }],
  rails: [
    { x0: 1.45, z0: -3.06, x1: 1.45, z1: -0.28, y: 2.54, bar: '#7d6646', post: '#6b5538', metal: WOOD },
    { x0: 2.73, z0: -0.2, x1: 2.73, z1: 3.06, y: 2.54, bar: '#7d6646', post: '#6b5538', metal: WOOD },
  ],
});
const RIDGE = 6.1;
const PITCH = (RIDGE - 3.16) / 3.5;
const barnRoof = (z) => RIDGE - PITCH * Math.abs(z);
const BALES = [[3.55, 0.04, -2.65, 0.05], [3.5, 0.04, 2.5, -0.06], [3.52, 0.62, 2.52, 0.08], [3.45, 2.54, 2.45, 0.05], [3.4, 2.54, -2.5, -0.05], [2.05, 2.54, -2.55, 0.08]];

function gableSteps(x, t, w, low, high, steps, hole) {
  return Array.from({ length: steps }, (_, k) => k).flatMap((k) => {
    const lo = low + ((high - low) * k) / steps;
    const hi = low + ((high - low) * (k + 1)) / steps;
    const a = (w / 2) * (1 - (k + 0.5) / steps);
    const spans = hole && lo < hole.y1 - 0.02 && hi > hole.y0 ? [[-a, hole.z0], [hole.z1, a]] : [[-a, a]];
    return spans.filter(([p, q]) => q - p > 0.05).map(([p, q]) => [x, (p + q) / 2, t, q - p, hi, lo].map(near));
  });
}

function roofStrips(w, eave, at, steps, thick) {
  return [-1, 1].flatMap((s) => Array.from({ length: steps }, (_, i) => {
    const [n, f] = [(i * eave) / steps, ((i + 1) * eave) / steps];
    return [0, s * ((n + f) / 2), w, eave / steps, at(n), at(f) - thick].map(near);
  }));
}

function barnSolids() {
  const p = BARN;
  const loft = p.holes.find((h) => h.side === 'r' && h.k === 1);
  const hole = { y0: loft.y, y1: loft.y + loft.h, z0: loft.at - loft.w / 2, z1: loft.at + loft.w / 2 };
  return [
    ...wallSolids(p),
    ...insideSolids(p),
    ...gableSteps(4.29, 0.28, 6.6, 3.2, 5.95, 4, hole),
    ...gableSteps(-4.29, 0.28, 6.6, 3.2, 5.95, 4),
    ...roofStrips(9, 3.5, barnRoof, 5, 0.06),
    ...BALES.map(([x, y, z]) => [x, z, 1.3, 0.62, near(y + 0.58), ...(y > 0.1 ? [y] : [])]),
    [-3.4, -1.95, 1.4, 1.9, 0.95],
    [-3.45, 2.1, 1.3, 1.5, 0.55],
  ];
}

function barn() {
  const r = rng(5501);
  const b = builder();
  const p = BARN;
  const tones = ['#7c6a52', '#6c5a43', '#877660', '#5f4f3b', '#75644e'];
  const inner = ['#a18a69', '#ad9574', '#947d5e'];
  const beam = (from, to, w = 0.15, h = 0.15, hex = '#7a6343', o = {}) => b.bar(from, to, w, h, hex, WOOD, o);
  for (const [id, [x, z, turn, length]] of Object.entries(p.frames)) {
    const holes = p.holes.filter((h) => h.side === id);
    const end = id === 'r' || id === 'l';
    const topAt = end ? (q) => barnRoof(q) - 0.05 : () => barnRoof(3.38) - 0.03;
    b.at(x, 0, z, turn, () => {
      boards(b, r, { length, topAt, holes, tones, breaks: end ? [0] : [] });
      b.at(0, 0, 0, Math.PI, () => boards(b, r, { length: length - p.t * 2, topAt: end ? topAt : () => barnRoof(3.1) - 0.05, holes: holes.map((h) => ({ ...h, x: -h.x })), z: p.t, tones: inner, wide: 0.5, relief: 0, breaks: end ? [0] : [] }));
      for (const h of holes) {
        reveal(b, h, 0.018, -p.t, '#66533a', WOOD, 0.95);
        const t = 0.13;
        for (const s of [-1, 1]) b.box(t, h.h + (h.win ? 0.02 : 0), 0.07, h.x + s * (h.w / 2 + t / 2), h.y + h.h / 2, 0.035, '#5d4a33', WOOD, { skip: 'kb' });
        b.box(h.w + t * 2 + 0.1, 0.16, 0.09, h.x, h.y + h.h + 0.08, 0.045, '#59472f', WOOD, { skip: 'k' });
        if (!h.win) continue;
        const [l, y0, e, y1] = paneOf(h);
        ring(b, l - RIM, e + RIM, y0 - RIM, y1 + RIM, RIM, -0.095, -0.185, '#6d573b', WOOD);
        glaze(b, r, [l, y0, e, y1], -0.14, { frame: '#7d6648', crack: id === 'r' });
        b.box(h.w + 0.36, 0.09, 0.12, h.x, h.y - 0.04, 0.05, '#5d4a33', WOOD, { skip: 'k' });
      }
    });
  }
  for (const turn of [0, Math.PI]) {
    b.at(0, 0, 0, turn, () => {
      for (const x of [-4.36, 4.36]) b.box(0.2, 3.1, 0.2, x, 1.55, 3.33, '#5a4830', WOOD, { skip: 'tb' });
      for (const s of [-1, 1]) {
        b.box(0.14, 3.1, 0.12, s * 2.9, 1.55, 3.06, '#5a4830', WOOD, { skip: 'tbk' });
        if (turn && s > 0) continue;
        b.at(s * 1.34, 0, 3.52, s > 0 ? -0.03 : 0.03, () => {
          for (let i = 0; i < 5; i++) b.box(0.245, 2.46, 0.035, s * (0.13 + i * 0.25), 1.31, 0, i % 2 ? '#6e4a38' : '#63412f', WOOD, { shade: r(0.85, 1.1), skip: 'b' });
          for (const y of [0.45, 2.2]) b.box(1.24, 0.13, 0.035, s * 0.63, y, 0.03, '#543725', WOOD, { skip: 'k' });
          b.bar([s * 0.08, 0.5, 0.034], [s * 1.18, 2.15, 0.034], 0.03, 0.12, '#543725', WOOD, { skip: 'fk' });
          for (const y of [0.45, 2.2]) b.box(0.42, 0.05, 0.015, s * 0.16, y, 0.055, '#2e2b28', METAL, { skip: 'k' });
        });
      }
    });
  }
  for (const d of p.decks) deck(b, d);
  for (const z of [-2.3, -1.3, -0.4]) b.box(2.7, 0.12, 0.12, 2.78, 2.29, z, '#7a6343', WOOD, { skip: 'tr' });
  b.box(0.16, 0.24, 2.86, 1.4, 2.42, -1.67, '#7a6343', WOOD);
  b.box(1.4, 0.2, 0.14, 3.42, 2.42, -0.24, '#7a6343', WOOD, { skip: 'tr' });
  for (const z of [-2.98, -0.32]) b.box(0.15, 2.3, 0.15, 1.42, 1.15, z, '#7a6343', WOOD, { skip: 'tb' });
  for (const s of p.flights) flight(b, s);
  for (const q of p.rails) rail(b, q);
  for (const x of [-2.2, 0]) {
    beam([x, 3.18, -3.08], [x, 3.18, 3.08], 0.15, 0.18, undefined, { skip: 'fk' });
    b.box(0.14, 2.7, 0.14, x, 4.6, 0, '#7a6343', WOOD, { skip: 'tb' });
    for (const s of [-1, 1]) beam([x, 4, 0], [x, 4.6, s * 1.4], 0.08, 0.1, undefined, { skip: 'fk' });
  }
  for (const x of [-2.2, 0, 2.2]) for (const s of [-1, 1]) beam([x, barnRoof(3.2) - 0.12, s * 3.2], [x, RIDGE - 0.12, 0], 0.11, 0.13, undefined, { skip: 'fk' });
  beam([-4.4, RIDGE - 0.13, 0], [4.4, RIDGE - 0.13, 0], 0.1, 0.16);
  const pitch = Math.atan(PITCH);
  for (const s of [-1, 1]) {
    for (const z of [1.2, 2.4]) beam([-4.45, barnRoof(z) - 0.07, s * z], [4.45, barnRoof(z) - 0.07, s * z], 0.08, 0.08, undefined, { skip: 'fk' });
    let x = -4.5;
    let k = 0;
    while (x < 4.44) {
      const w = Math.min(r(0.27, 0.35), 4.5 - x);
      k += 1;
      const gone = (s > 0 && (k === 9 || k === 22)) || (s < 0 && k === 6);
      const from = gone ? r(0.35, 0.55) : 0;
      const cut = (1 + from) / 2;
      b.box(w, 0.03, 4.56 * (1 - from) - 0.01, x + w / 2, barnRoof(3.5 * cut) + (k % 2 ? 0.02 : 0), s * 3.5 * cut, ['#6f665a', '#7d7366', '#5f574c', '#756a5a'][k % 4], WOOD, { tilt: s * pitch, shade: r(0.85, 1.1), foot: 1.9, skip: s > 0 ? 'k' : 'f' });
      x += w;
    }
    b.box(9.02, 0.03, 0.24, 0, RIDGE + 0.02, s * 0.1, '#5a5247', WOOD, { tilt: s * pitch });
  }
  mound(b, { x: -3.3, z: 0, w: 1.72, d: 6.1, nx: 6, nz: 14, height: terraces([[-3.4, -1.95, 1.4, 1.9, 0.95], [-3.45, 2.1, 1.3, 1.5, 0.55]], r, 0.07, 0.45), hex: '#b3904f', kind: HAY });
  for (const [x, y, z, turn] of BALES) {
    b.box(1.3, 0.58, 0.62, x, y + 0.29, z, '#b0975a', HAY, { turn, taper: 0.97, foot: 0.8, skip: 'b' });
    for (const o of [-0.35, 0.35]) b.at(x, y, z, turn, () => b.box(0.02, 0.59, 0.645, o, 0.295, 0, '#5d5034', CLOTH, { skip: 'blr' }));
  }
  b.bar([-1.75, 0.04, -2.95], [-1.62, 1.9, -3.06], 0.035, 0.035, '#4f3c22', WOOD);
  for (const o of [-0.1, 0, 0.1]) b.bar([-1.64 + o, 1.86, -3.05], [-1.62 + o, 2.18, -3.07], 0.014, 0.014, '#48443f', METAL, { skip: 'fk' });
  return b.parts();
}

const COURSE = 0.255;
const LOG = [[0.07, -0.5], [0.145, -0.22], [0.145, 0.22], [0.07, 0.5]];
const CABIN = plot({
  w: 6.29, d: 4.89, t: 0.29, top: 2.805, floors: [0.12], ceils: [2.8],
  holes: [
    { ...gate('f', 0, -1.35, 1.92, 2.43) },
    { ...gate('k', 0, 1.35, 1.92, 2.43) },
    ...wins('f', 0, [1.35], 1.5, 1.53, { up: 0.9, rim: 0.06, foot: 0.06 }),
    ...wins('k', 0, [-1.35], 1.5, 1.53, { up: 0.9, rim: 0.06, foot: 0.06 }),
    ...wins('r', 0, [0.1], 1.5, 1.53, { up: 0.7725, rim: 0.06, foot: 0.15 }),
  ],
  decks: [{ x0: -2.86, x1: 2.86, z0: -2.16, z1: 2.16, y: 0.12, t: 0, floor: { hex: '#a58a64', kind: WOOD } }],
  walls: [],
  flights: [],
  rails: [],
  items: [['bed', 0, 2.34, 0.3, Math.PI], ['table', 0, -1.4, -1.72, 0], ['chair', 0, -2.4, -1.7, QUARTER], ['shelf', 0, 0.35, 1.97, Math.PI], ['crates', 0, 2.12, 1.76, Math.PI]],
});
const CABIN_EAVE = 2.85;
const CABIN_TOP = 4.17;
const CABIN_PITCH = 0.5;
const cabinRoof = (z) => CABIN_TOP - CABIN_PITCH * Math.abs(z);

function cabinSolids() {
  const p = CABIN;
  return [
    ...wallSolids(p, 2.7),
    ...insideSolids(p),
    ...gableSteps(3, 0.26, 4.9, 2.7, 4.05, 3),
    ...gableSteps(-3, 0.26, 4.9, 2.7, 4.05, 3),
    ...roofStrips(7.1, CABIN_EAVE, cabinRoof, 4, 0.13),
    [-2.4, 0.5, 0.92, 1.1, 1.15],
    [-2.5, 0.5, 0.62, 0.62, 4.75, 1.15],
  ];
}

function logRun(b, a, c, y, hex, shade) {
  for (const [side, tint] of [[1, 1], [-1, 1.9]]) {
    for (let i = 0; i < 3; i++) {
      const [z0, u0] = LOG[i];
      const [z1, u1] = LOG[i + 1];
      const lit = [0.58, 0.86, 1.02, 0.8];
      const q = [[a, y + u0 * COURSE, side * z0], [c, y + u0 * COURSE, side * z0], [c, y + u1 * COURSE, side * z1], [a, y + u1 * COURSE, side * z1]];
      const s = [lit[i], lit[i], lit[i + 1], lit[i + 1]].map((k) => k * shade * tint);
      b.poly(side > 0 ? q : q.reverse(), hex, WOOD, side > 0 ? s : s.reverse());
    }
  }
}

function logEnd(b, x, y, s, reach, hex, shade) {
  const p = [[0.07, -0.5], [0.145, -0.12], [0.07, 0.5], [-0.07, 0.5], [-0.145, -0.12], [-0.07, -0.5]].map(([z, u]) => [z, y + u * COURSE]);
  const e = x + s * reach;
  for (let i = 0; i < 6; i++) {
    if (i === 2 || i === 5) continue;
    const [m, n] = [p[i], p[(i + 1) % 6]];
    const q = [[x, m[1], m[0]], [e, m[1], m[0]], [e, n[1], n[0]], [x, n[1], n[0]]];
    b.poly(s > 0 ? q : q.reverse(), hex, WOOD, shade * (i === 1 || i === 3 ? 0.95 : 0.65));
  }
  const cap = p.map(([z, h]) => [e, h, z]);
  b.poly(s > 0 ? cap.reverse() : cap, '#a98a5e', WOOD, shade);
}

function cabin() {
  const r = rng(6151);
  const b = builder();
  const p = CABIN;
  const tones = ['#6e543a', '#7a5e41', '#66503a', '#735a40'];
  for (const [id, [x, z, turn, length]] of Object.entries(p.frames)) {
    const holes = p.holes.filter((h) => h.side === id);
    const end = id === 'r' || id === 'l';
    const span = end ? length - 0.2 : length;
    b.at(x, 0, z, turn, () => b.at(0, 0, -p.t / 2, 0, () => {
      for (let i = 0; i < 11; i++) {
        const y = end ? i * COURSE : (i + 0.5) * COURSE;
        const cuts = holes.filter((h) => y > h.y - 0.02 && y < h.y + h.h).sort((q, c) => q.x - c.x);
        const edges = [-span / 2, ...cuts.flatMap((h) => [h.x - h.w / 2 + 0.02, h.x + h.w / 2 - 0.02]), span / 2];
        const hex = pick(r, tones);
        const shade = r(0.9, 1.08);
        for (let k = 0; k < edges.length; k += 2) logRun(b, edges[k], edges[k + 1], y, hex, shade);
        for (const s of [-1, 1]) logEnd(b, s * (length / 2 - 0.02), y, s, 0.2 + r(0, 0.07), hex, shade);
      }
      for (const h of holes) {
        const f = 0.06;
        ring(b, h.x - h.w / 2, h.x + h.w / 2, h.y, h.y + h.h, f, 0.185, -0.185, '#5b452e', WOOD, { outer: true, foot: h.win ? h.foot : 0 });
        if (!h.win) {
          b.box(h.w - 0.12, h.y, 0.36, h.x, h.y / 2, 0, '#6b5338', WOOD, { skip: 'blr' });
          b.box(h.w + 0.2, 0.08, 0.36, h.x, 0.04, 0.34, '#6b5338', WOOD, { skip: 'bk' });
          b.at(h.x + h.w / 2 - 0.02, h.y, 0.24, 0, () => {
            const w = 0.86;
            b.box(w, 2.3, 0.05, w / 2 + 0.02, 1.17, 0, '#5d452d', WOOD);
            for (const y of [0.4, 1.9]) b.box(w - 0.08, 0.13, 0.03, w / 2 + 0.02, y, 0.035, '#4a3521', WOOD, { skip: 'k' });
          });
          continue;
        }
        glaze(b, r, paneOf(h, h.rim, h.foot), 0, { frame: '#8a6d4a', crack: id === 'k' });
      }
    }));
  }
  for (const s of [-1, 1]) {
    b.at(s * 3.08, 0, 0, s * QUARTER, () => {
      boards(b, r, { length: 4.7, y0: 2.6, topAt: (q) => cabinRoof(q) - 0.1, tones: ['#6a5139', '#5f4932', '#725940'], breaks: [0], wide: 0.3 });
      b.at(0, 0, 0, Math.PI, () => boards(b, r, { length: 4.5, y0: 2.6, topAt: (q) => cabinRoof(q) - 0.1, z: 0.2, tones: ['#a88a65', '#9b7d5a'], breaks: [0], wide: 0.45, relief: 0 }));
    });
  }
  const tilt = Math.atan(CABIN_PITCH);
  const slope = Math.hypot(CABIN_EAVE, CABIN_EAVE * CABIN_PITCH);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 16; i++) {
      const w = 7.1 / 16;
      b.box(w, 0.09, slope, -3.55 + (i + 0.5) * w, cabinRoof(CABIN_EAVE / 2) - 0.055 + (i % 2 ? 0.022 : 0), (s * CABIN_EAVE) / 2, ['#4b4a3b', '#545241', '#434436', '#4f4a3a'][(i + (s > 0 ? 1 : 0)) % 4], WOOD, { tilt: s * tilt, shade: r(0.88, 1.1), foot: 2.3, skip: s > 0 ? 'k' : 'f' });
    }
    b.box(7.1, 0.04, 0.24, 0, CABIN_TOP + 0.02, s * 0.1, '#3f3e33', WOOD, { tilt: s * tilt });
    b.bar([-3.4, cabinRoof(1.3) - 0.17, s * 1.3], [3.4, cabinRoof(1.3) - 0.17, s * 1.3], 0.13, 0.13, '#86694a', WOOD);
  }
  b.bar([-3.4, CABIN_TOP - 0.2, 0], [3.4, CABIN_TOP - 0.2, 0], 0.15, 0.17, '#86694a', WOOD);
  for (const x of [-0.95, 0.95]) {
    b.bar([x, 2.74, -2.2], [x, 2.74, 2.2], 0.15, 0.16, '#86694a', WOOD, { skip: 'fk' });
    b.box(0.12, 1.15, 0.12, x, 3.39, 0, '#86694a', WOOD, { skip: 'tb' });
  }
  for (const d of p.decks) deck(b, d);
  furnish(b, r, { ...p, ceils: [3.2] });
  b.box(0.62, 3.62, 0.62, -2.5, 2.94, 0.5, '#6d6a62', STONE, { skip: 'b' });
  b.box(0.76, 0.12, 0.76, -2.5, 4.62, 0.5, '#7b776d', STONE);
  b.at(-2.4, 0.12, 0.5, QUARTER, () => {
    b.box(0.24, 1, 0.92, -0.43, 0.5, 0, '#8d887d', CONCRETE, { skip: 'b' });
    b.box(0.24, 1, 0.92, 0.43, 0.5, 0, '#878276', CONCRETE, { skip: 'b' });
    b.box(1.16, 0.18, 0.98, 0, 1.06, 0.01, '#9a9488', CONCRETE);
    b.box(0.62, 0.97, 0.05, 0, 0.485, -0.4, '#1d1a17', CONCRETE, { skip: 'kb' });
    b.box(1.1, 0.06, 0.4, 0, 0.03, 0.62, '#77736a', CONCRETE, { skip: 'b' });
    for (const [x, z, t] of [[-0.05, 0, 0.3], [0.06, 0.12, -0.35]]) b.box(0.46, 0.1, 0.1, x, 0.08 + z * 0.5, z, '#3a2a1c', WOOD, { turn: t, skip: 'b' });
  });
  return b.parts();
}

const HOUSE_SOLIDS = [...wallSolids(HOUSE), ...insideSolids(HOUSE), ...gableSolids(9.9, 8.9, 5.85, 9.3, 5), [2.6, -1.1, 0.8, 0.7, 9.8, 7]];
const TALL_SOLIDS = [...wallSolids(TALL), ...insideSolids(TALL), [0, 4.82, 3.4, 0.86, 3.41, 3.23], [0, 5.2, 3.4, 0.06, 4.4, 3.41], ...hipSolids(13.9, 9.9, 9.8, 13.1, 5), [-4.2, -0.9, 0.95, 0.65, 13.75, 11], [3.4, -1.2, 0.7, 0.6, 13.5, 11]];
const FLATS_SOLIDS = [
  ...wallSolids(FLATS),
  ...insideSolids(FLATS),
  ...[0, 1, 2, 3].map(landing).map((q) => [q.x, q.z, q.w, q.d, q.top, ...(q.low > 0.2 ? [q.low] : [])].map(near)),
  [0, -0.55, 21.6, 10.3, 15.75, 14.87],
  [0, 4.475, 21.6, 0.25, 16.25, 15.75], [0, -5.575, 21.6, 0.25, 16.25, 15.75], [10.675, -0.55, 0.25, 9.8, 16.25, 15.75], [-10.675, -0.55, 0.25, 9.8, 16.25, 15.75],
  [0, -1.8, 3, 2.6, 16.35, 15.75],
  ...BALCONIES.flatMap(({ x, y }) => [[x, 5.24, 3.6, 1.28, y, near(y - 0.18)], [x, 5.82, 3.6, 0.08, near(y + 0.96), y], [near(x - 1.77), 5.2, 0.08, 1.2, near(y + 0.96), y], [near(x + 1.77), 5.2, 0.08, 1.2, near(y + 0.96), y]]),
  [0, 5.15, 3, 1.2, 3.03, 2.87],
];
const SHOP_SOLIDS = [...wallSolids(STORE), ...insideSolids(STORE), ...gableSolids(11.9, 9.8, 6, 9, 5), [-3.6, 0.9, 0.7, 0.6, 9.3, 7.8]];

const entry = (w, d, h, stuff, solids, plan, build) => ({ w, d, h, cover: 'tall', tough: 0, stuff, solids, build, panes: panesOf(plan), storeys: plan.floors });

export const HOUSE_PROPS = {
  house: entry(10, 9, 9.9, 'stone', HOUSE_SOLIDS, HOUSE, house),
  tallhouse: entry(14, 10, 13.9, 'stone', TALL_SOLIDS, TALL, tallhouse),
  flats: entry(22, 12, 16.4, 'stone', FLATS_SOLIDS, FLATS, flats),
  shop: entry(12, 10, 9.4, 'stone', SHOP_SOLIDS, STORE, shop),
  barn: entry(9, 7, 6.2, 'wood', barnSolids(), BARN, barn),
  cabin: entry(6.6, 5.2, 3, 'wood', cabinSolids(), CABIN, cabin),
};
