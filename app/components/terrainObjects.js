import * as THREE from 'three';
import { skyGLSL } from './sky.js';
import { surfaceHeight, TERRAIN, terrainState } from './terrain.js';
import { craterGLSL } from './terrainCraters.js';
import { cloudShadowGLSL } from './terrainShader.js';
import { terrainShadowGLSL } from './terrainShadow.js';

const PLAIN = 0;
const WALL = 1;
const ROOF = 2;
const ROCK = 3;
const CONCRETE = 4;
const MASONRY = 5;
const WIRE = 6;
const LAMP = 7;
const PLASTER = [[0.62, 0.57, 0.48], [0.55, 0.46, 0.34], [0.66, 0.63, 0.57], [0.5, 0.36, 0.26], [0.44, 0.45, 0.42]];
const TILES = [[0.3, 0.115, 0.065], [0.25, 0.13, 0.085], [0.16, 0.14, 0.13], [0.34, 0.16, 0.09]];
const CLAY = [[0.5, 0.31, 0.19], [0.56, 0.37, 0.23], [0.46, 0.27, 0.16]];
const TIMBER = [0.17, 0.115, 0.075];
const STONE = [0.34, 0.32, 0.285];

class Builder {
  constructor() {
    this.pos = [];
    this.anchor = [];
    this.normal = [];
    this.color = [];
    this.uv = [];
    this.index = [];
    this.count = 0;
    this.place(0, 0, 0, 0, 0);
  }

  place(x, y, z, yaw, seed) {
    this.ax = x;
    this.ay = y;
    this.az = z;
    this.c = Math.cos(yaw);
    this.s = Math.sin(yaw);
    this.seed = seed;
  }

  vertex(p, n, tone, kind, u, v) {
    const { c, s } = this;
    this.pos.push(p[0] * c - p[2] * s, p[1], p[0] * s + p[2] * c);
    this.anchor.push(this.ax, this.ay, this.az, this.seed);
    this.normal.push(n[0] * c - n[2] * s, n[1], n[0] * s + n[2] * c, 0);
    this.color.push(Math.sqrt(tone[0]), Math.sqrt(tone[1]), Math.sqrt(tone[2]), kind / 8);
    this.uv.push(u, v);
    return this.count++;
  }

  quad(a, b, c, d, tone, kind = PLAIN, size = null) {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = d[0] - a[0];
    const vy = d[1] - a[1];
    const vz = d[2] - a[2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    n[0] /= l;
    n[1] /= l;
    n[2] /= l;
    const w = size ? size[0] : Math.hypot(ux, uy, uz);
    const h = size ? size[1] : Math.hypot(vx, vy, vz);
    const i = this.vertex(a, n, tone, kind, 0, 0);
    this.vertex(b, n, tone, kind, w, 0);
    this.vertex(c, n, tone, kind, w, h);
    this.vertex(d, n, tone, kind, 0, h);
    this.index.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  triangle(a, b, c, tone, kind = PLAIN) {
    this.quad(a, b, c, a, tone, kind, [0, 0]);
    this.index.length -= 3;
    const base = this.count - 4;
    const n = [0, 0, 0];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    n[0] = u[1] * v[2] - u[2] * v[1];
    n[1] = u[2] * v[0] - u[0] * v[2];
    n[2] = u[0] * v[1] - u[1] * v[0];
    const l = Math.hypot(...n) || 1;
    const x = (n[0] * this.c - n[2] * this.s) / l;
    const z = (n[0] * this.s + n[2] * this.c) / l;
    for (let k = 0; k < 4; k++) {
      const o = (base + k) * 4;
      this.normal[o] = x;
      this.normal[o + 1] = n[1] / l;
      this.normal[o + 2] = z;
    }
  }

  box(x0, x1, y0, y1, z0, z1, tone, kind = PLAIN, top = tone, topKind = PLAIN) {
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], tone, kind);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], tone, kind);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], tone, kind);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], tone, kind);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], top, topKind);
  }

  lathe(rings, sides, tone, kind, wobble = null, cap = true) {
    const start = this.count;
    rings.forEach(([r, y, t], j) => {
      const next = rings[Math.min(j + 1, rings.length - 1)];
      const prev = rings[Math.max(j - 1, 0)];
      const lean = -(next[0] - prev[0]) / Math.max(Math.abs(next[1] - prev[1]), 0.01);
      for (let k = 0; k <= sides; k++) {
        const a = ((k % sides) / sides) * Math.PI * 2;
        const rr = r * (wobble ? wobble(k % sides, j) : 1);
        this.vertex([Math.cos(a) * rr, y, Math.sin(a) * rr], [Math.cos(a), lean, Math.sin(a)], t || tone, kind, (k / sides) * r * 6.28, y);
      }
    });
    for (let j = 0; j + 1 < rings.length; j++) {
      for (let k = 0; k < sides; k++) {
        const a = start + j * (sides + 1) + k;
        const b = a + sides + 1;
        this.index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    }
    if (cap) {
      const [r, y, t] = rings[rings.length - 1];
      const mid = this.vertex([0, y + r * 0.15, 0], [0, 1, 0], t || tone, kind, 0, y);
      const base = start + (rings.length - 1) * (sides + 1);
      for (let k = 0; k < sides; k++) this.index.push(base + k, mid, base + k + 1);
    }
  }

  strut(a, b, width, tone, kind = PLAIN) {
    const dx = b[0] - a[0];
    const dz = b[2] - a[2];
    const flat = Math.hypot(dx, dz);
    const px = flat > 0.4 ? -dz / flat : 1;
    const pz = flat > 0.4 ? dx / flat : 0;
    const w = width / 2;
    this.quad([a[0] - px * w, a[1], a[2] - pz * w], [a[0] + px * w, a[1], a[2] + pz * w], [b[0] + px * w, b[1], b[2] + pz * w], [b[0] - px * w, b[1], b[2] - pz * w], tone, kind);
    if (flat < 0.4) this.quad([a[0], a[1], a[2] - w], [a[0], a[1], a[2] + w], [b[0], b[1], b[2] + w], [b[0], b[1], b[2] - w], tone, kind);
    else this.quad([a[0], a[1] - w, a[2]], [b[0], b[1] - w, b[2]], [b[0], b[1] + w, b[2]], [a[0], a[1] + w, a[2]], tone, kind);
  }

  finish() {
    const g = new THREE.BufferGeometry();
    const bytes = (list, scale) => Int8Array.from(list, (v) => Math.round(v * scale));
    for (let k = 0; k < this.normal.length; k += 4) {
      const l = Math.hypot(this.normal[k], this.normal[k + 1], this.normal[k + 2]) || 1;
      this.normal[k] /= l;
      this.normal[k + 1] /= l;
      this.normal[k + 2] /= l;
    }
    g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(this.pos), 3));
    g.setAttribute('anchor', new THREE.BufferAttribute(Float32Array.from(this.anchor), 4));
    g.setAttribute('normal', new THREE.BufferAttribute(bytes(this.normal, 127), 4, true));
    g.setAttribute('tone', new THREE.BufferAttribute(Uint8Array.from(this.color, (v) => Math.round(Math.min(v, 1) * 255)), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(this.uv), 2));
    g.setIndex(new THREE.BufferAttribute(Uint32Array.from(this.index), 1));
    return g;
  }
}

function random(seed) {
  let s = (seed * 7919 + 13) >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function gable(b, w, d, eave, pitch, wall, roof, kind, over = 0.6) {
  const x = w / 2;
  const z = d / 2;
  const top = eave + z * pitch;
  b.box(-x, x, -3, eave, -z, z, wall, kind);
  b.triangle([x, eave, z], [x, eave, -z], [x, top, 0], wall);
  b.triangle([-x, eave, -z], [-x, eave, z], [-x, top, 0], wall);
  const ez = z + over;
  const ey = eave - over * pitch;
  const ex = x + over;
  b.quad([-ex, ey, ez], [ex, ey, ez], [ex, top + 0.2, 0], [-ex, top + 0.2, 0], roof, ROOF);
  b.quad([ex, ey, -ez], [-ex, ey, -ez], [-ex, top + 0.2, 0], [ex, top + 0.2, 0], roof, ROOF);
  return top;
}

function house(b, [x, y, z, yaw, kind, w, d, tall, seed], detail) {
  const rand = random(seed + 3);
  b.place(x, y, z, yaw, seed / 255);
  if (kind === 0) {
    const wall = PLASTER[Math.floor(rand() * PLASTER.length)];
    const roof = TILES[Math.floor(rand() * TILES.length)];
    const top = gable(b, w, d, tall, 0.72 + rand() * 0.25, wall, roof, WALL);
    if (detail) {
      const cx = (rand() - 0.5) * w * 0.6;
      b.box(cx - 0.5, cx + 0.5, tall, top + 1.1, 0.6, 1.6, STONE);
      if (rand() < 0.45) b.box(w / 2, w / 2 + 3.2, -3, 2.6, -d * 0.3, d * 0.3, wall, WALL, roof, ROOF);
    }
  } else if (kind === 1) {
    gable(b, w, d, tall, 0.6, rand() < 0.5 ? TIMBER : [0.27, 0.07, 0.045], [0.17, 0.15, 0.14], PLAIN, 0.9);
    b.quad([-2, 0, d / 2 + 0.06], [2, 0, d / 2 + 0.06], [2, 3.4, d / 2 + 0.06], [-2, 3.4, d / 2 + 0.06], [0.05, 0.035, 0.025]);
  } else if (kind === 2) {
    const h = w / 2;
    b.box(-h, h, -3, tall, -h, h, [0.56, 0.52, 0.45], WALL);
    b.box(-h - 0.35, h + 0.35, tall, tall + 0.8, -h - 0.35, h + 0.35, STONE);
    const tip = [0, tall + 0.8 + w * 1.55, 0];
    const e = h + 0.3;
    const q = tall + 0.8;
    const roof = TILES[seed % TILES.length];
    b.triangle([-e, q, e], [e, q, e], tip, roof, ROOF);
    b.triangle([e, q, -e], [-e, q, -e], tip, roof, ROOF);
    b.triangle([e, q, e], [e, q, -e], tip, roof, ROOF);
    b.triangle([-e, q, -e], [-e, q, e], tip, roof, ROOF);
    b.place(x + Math.cos(yaw) * (h + 8), y, z + Math.sin(yaw) * (h + 8), yaw, seed / 255);
    if (tall > 20) gable(b, 16, 9, 6.5, 1, [0.56, 0.52, 0.45], roof, WALL);
  } else if (kind === 3) {
    const clay = CLAY[seed % CLAY.length];
    b.box(-w / 2, w / 2, -3, tall, -d / 2, d / 2, clay, WALL, clay);
    if (rand() < 0.6) b.box(-w / 2, 0, tall, tall + 3, -d / 2, d * 0.2, CLAY[(seed + 1) % 3], WALL, clay);
  } else if (kind === 5) {
    b.lathe([[w / 2, -2], [w / 2, tall], [w * 0.3, tall + 1.6]], detail ? 10 : 7, [0.4, 0.41, 0.41], CONCRETE);
  } else {
    gable(b, w, d, tall, 0.5, TIMBER, [0.17, 0.15, 0.14], PLAIN);
  }
}

function spire(b, [x, y, z, r, tall, seed, red], detail) {
  const rand = random(seed + 11);
  b.place(x, y, z, seed, seed / 255);
  const rows = detail ? 8 : 5;
  const sides = detail ? 8 : 6;
  const wave = Array.from({ length: sides * (rows + 1) }, () => 0.78 + rand() * 0.44);
  const caps = red && rand() < 0.55;
  const waist = 0.45 + rand() * 0.3;
  const rings = [];
  for (let j = 0; j <= rows; j++) {
    const t = j / rows;
    let k = red ? 1.25 - 0.5 * t - 0.25 * Math.sin(t * 9 + seed) * 0.4 : 1.35 - 1.05 * Math.pow(t, 0.8);
    if (caps && t > 0.78) k = 0.95 + (t > 0.95 ? -0.25 : 0);
    else if (caps && t > waist) k *= 0.62;
    rings.push([Math.max(r * k, 0.4), j === 0 ? -6 : tall * t]);
  }
  b.lathe(rings, sides, red ? [0.46, 0.2, 0.1] : [0.3, 0.29, 0.27], ROCK, (k, j) => wave[j * sides + k]);
}

function arch(b, [x, y, z, yaw, half, tall, seed], detail) {
  const rand = random(seed + 5);
  b.place(x, y, z, yaw, seed / 255);
  const rows = detail ? 18 : 10;
  const sides = detail ? 8 : 6;
  const start = b.count;
  const lump = Array.from({ length: (rows + 1) * sides }, () => 0.66 + rand() * 0.62);
  for (let j = 0; j <= rows; j++) {
    const t = (j / rows) * 2 - 1;
    const a = t * 1.72;
    const drift = Math.sin(t * 3.7 + seed) * 0.09 + Math.sin(t * 7.9 + seed * 2.3) * 0.045;
    const cx = (Math.sin(a) * (1 + 0.12 * Math.sin(seed + t * 2)) + drift) * half;
    const cy = (Math.pow(Math.max(Math.cos(a), 0), 0.72) * 0.84 + Math.min(Math.cos(a), 0) * 0.84 + 0.14 + drift * 0.9 * (1 - Math.abs(t))) * tall - 2;
    const tx = Math.cos(a) * half;
    const ty = -Math.sin(a) * tall * 0.86;
    const l = Math.hypot(tx, ty);
    const thick = half * (0.115 + 0.2 * Math.pow(Math.abs(t + 0.12 * Math.sin(seed)), 1.9) + 0.035 * Math.sin(t * 11 + seed));
    for (let k = 0; k <= sides; k++) {
      const q = ((k % sides) / sides) * Math.PI * 2;
      const rr = thick * lump[j * sides + (k % sides)];
      const n = [Math.cos(q) * (-ty / l), Math.cos(q) * (tx / l), Math.sin(q)];
      b.vertex([cx + n[0] * rr, cy + n[1] * rr, n[2] * rr * 1.15], n, [0.4, 0.165, 0.08], ROCK, k, j);
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let k = 0; k < sides; k++) {
      const a = start + j * (sides + 1) + k;
      const c = a + sides + 1;
      b.index.push(a, a + 1, c, a + 1, c + 1, c);
    }
  }
}

function crossing(b, x, deck, z, yaw, length, width, foot, span, tone, kind) {
  b.place(x, deck, z, yaw, 0.5);
  const n = Math.max(1, Math.round(length / span));
  const w = width / 2;
  const half = length / 2;
  const step = length / n;
  const pier = Math.min(step * 0.12, 4.2);
  const low = (s) => foot(x + Math.cos(yaw) * s, z + Math.sin(yaw) * s) - deck - 5;
  const crown = -1.7;
  const steps = 8;
  for (let k = 0; k <= n; k++) {
    const s = -half + k * step;
    const flare = pier * (kind === CONCRETE ? 1.25 : 1);
    b.box(s - pier / 2, s + pier / 2, Math.min(low(s), crown - 3), crown, -w - (flare - pier), w + (flare - pier), tone, kind);
  }
  for (let k = 0; k < n; k++) {
    const s0 = -half + k * step + pier / 2;
    const s1 = -half + (k + 1) * step - pier / 2;
    const rise = Math.min((s1 - s0) * 0.5, Math.max(deck - foot(x, z), 7) * 0.8);
    const arc = (t) => crown - rise * (1 - Math.sqrt(Math.max(1 - (2 * t - 1) ** 2, 0)));
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps;
      const t1 = (i + 1) / steps;
      const a = s0 + (s1 - s0) * t0;
      const c = s0 + (s1 - s0) * t1;
      b.quad([a, arc(t0), w], [c, arc(t1), w], [c, 0, w], [a, 0, w], tone, kind);
      b.quad([c, arc(t1), -w], [a, arc(t0), -w], [a, 0, -w], [c, 0, -w], tone, kind);
      b.quad([a, arc(t0), -w], [c, arc(t1), -w], [c, arc(t1), w], [a, arc(t0), w], tone, kind);
    }
  }
  b.quad([-half, 0, w], [half, 0, w], [half, 0, -w], [-half, 0, -w], [0.36, 0.31, 0.25]);
  for (const side of [-1, 1]) b.box(-half, half, -1.7, 1.05, side * w - 0.28, side * w + 0.28, tone, kind);
}

function pylon(b, [x, y, z, yaw], detail) {
  b.place(x, y, z, yaw, 0.3);
  const steel = [0.26, 0.28, 0.29];
  const at = (h) => (h < 22 ? 3.1 - (h / 22) * 2.2 : 0.9 - ((h - 22) / 12) * 0.6);
  const levels = [-2, 7, 14.5, 22, 34];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (let k = 0; k < 4; k++) b.strut([sx * at(levels[k]), levels[k], sz * at(levels[k])], [sx * at(levels[k + 1]), levels[k + 1], sz * at(levels[k + 1])], 0.3, steel);
  if (detail) {
    for (let k = 0; k < 4; k++) {
      const p = at(levels[k]);
      const q = at(levels[k + 1]);
      for (const s of [-1, 1]) {
        b.strut([-p, levels[k], s * p], [q, levels[k + 1], s * q], 0.17, steel);
        b.strut([p, levels[k], s * p], [-q, levels[k + 1], s * q], 0.17, steel);
        b.strut([s * p, levels[k], -p], [s * q, levels[k + 1], q], 0.17, steel);
      }
    }
  }
  for (const [h, reach] of [[22.5, 6.4], [27.5, 5.2]]) {
    b.strut([0, h, -reach], [0, h, reach], 0.42, steel);
    for (const s of [-1, 1]) b.strut([0, h + 2.4, 0], [0, h, s * reach], 0.2, steel);
  }
}

function wires(b, list) {
  const dark = [0.05, 0.05, 0.055];
  for (let k = 0; k + 1 < list.length; k++) {
    const [x0, y0, z0, yaw] = list[k];
    const [x1, y1, z1] = list[k + 1];
    const half = TERRAIN.world / 2;
    const dx = ((x1 - x0 + half * 3) % TERRAIN.world) - half;
    const dz = ((z1 - z0 + half * 3) % TERRAIN.world) - half;
    const flat = Math.hypot(dx, dz);
    b.place(x0 + dx / 2, (y0 + y1) / 2, z0 + dz / 2, yaw, 0.3);
    const rise = y1 - y0;
    for (const [h, reach] of [[21.6, 6.2], [21.6, -6.2], [26.6, 5], [26.6, -5]]) {
      for (let i = 0; i < 9; i++) {
        const p = [i / 9, (i + 1) / 9].map((t) => [(t - 0.5) * flat, h + (t - 0.5) * rise - 4 * Math.min(9, flat * 0.032) * t * (1 - t), reach]);
        const a = b.vertex(p[0], [0, 1, 0], dark, WIRE, -1, 0);
        b.vertex(p[1], [0, 1, 0], dark, WIRE, -1, 0);
        b.vertex(p[1], [0, 1, 0], dark, WIRE, 1, 0);
        b.vertex(p[0], [0, 1, 0], dark, WIRE, 1, 0);
        b.index.push(a, a + 1, a + 2, a, a + 2, a + 3);
      }
    }
  }
}

function dam(b, d) {
  const yaw = Math.atan2(d.dx, -d.dz);
  b.place(d.x, d.crest, d.z, yaw, 0.4);
  const side = -(Math.sin(yaw) * -d.dx + Math.cos(yaw) * d.dz) < 0 ? 1 : -1;
  const down = (s) => s * side;
  const grey = [0.37, 0.36, 0.335];
  const half = 285;
  const low = d.foot - d.crest - 14;
  const face = (y) => 22 + (y > -8 ? 0 : (-y - 8) * 0.34);
  const levels = [4, -8, -34, -64, low];
  const quad = (p, q, r, s, tone, kind) => (side > 0 ? b.quad(p, q, r, s, tone, kind) : b.quad(q, p, s, r, tone, kind));
  const parts = 12;
  for (let k = 0; k < parts; k++) {
    const x0 = -half + (2 * half * k) / parts;
    const x1 = -half + (2 * half * (k + 1)) / parts;
    for (let j = 0; j + 1 < levels.length; j++) {
      const a = levels[j + 1];
      const c = levels[j];
      quad([x0, a, down(face(a))], [x1, a, down(face(a))], [x1, c, down(face(c))], [x0, c, down(face(c))], grey, CONCRETE);
    }
  }
  quad([half, -9, down(10)], [-half, -9, down(10)], [-half, 4, down(10)], [half, 4, down(10)], grey, CONCRETE);
  quad([-half, 4, down(22)], [half, 4, down(22)], [half, 4, down(10)], [-half, 4, down(10)], [0.24, 0.24, 0.235], PLAIN);
  for (const e of [10.3, 21.7]) b.box(-half, half, 4, 5.1, Math.min(down(e - 0.3), down(e + 0.3)), Math.max(down(e - 0.3), down(e + 0.3)), grey, CONCRETE);
  for (let k = -3; k <= 3; k++) {
    const x = k * 17;
    b.box(x - 1.6, x + 1.6, -26, 9.5, Math.min(down(9), down(32)), Math.max(down(9), down(32)), grey, CONCRETE);
    if (k < 3) b.box(x + 1.6, x + 15.4, -11, 1.4, Math.min(down(24), down(25)), Math.max(down(24), down(25)), [0.13, 0.17, 0.19]);
  }
  const z0 = face(low + 14) + 2;
  b.box(62, 128, low, low + 28, Math.min(down(z0), down(z0 + 22)), Math.max(down(z0), down(z0 + 22)), [0.45, 0.43, 0.39], WALL, [0.3, 0.3, 0.29]);
  for (const x of [-86, 146]) b.lathe([[5, 4], [5, 15], [6, 15.4], [6, 17]].map((r) => r), 10, grey, CONCRETE);
}

function lighthouse(b, l) {
  b.place(l.x, l.y, l.z, 0.5, 0.7);
  const white = [0.68, 0.66, 0.61];
  const band = [0.1, 0.17, 0.2];
  b.lathe([[5.6, -4], [5.6, 1.2], [4.4, 1.2], [4, 9, white], [4, 9, band], [3.5, 17, band], [3.5, 17, white], [3, 26, white], [4.1, 26.4, STONE], [4.1, 27.4, STONE]], 14, white, CONCRETE);
  b.lathe([[1.9, 27.4], [1.9, 31]], 8, [1, 0.86, 0.6], LAMP, null, false);
  b.lathe([[2.6, 31], [2.4, 31.5], [1.3, 33.2], [0.2, 34.4]], 10, band, PLAIN);
  b.place(l.x + 11, l.y, l.z + 4, 0.5, 0.35);
  gable(b, 10, 7.5, 3.6, 0.8, white, TILES[0], WALL);
}

function harbour(b, h, detail) {
  const deck = 1.7;
  b.place(h.x, h.level, h.z, h.yaw, 0.6);
  b.box(-26, 96, -9, deck, -2.6, 2.6, STONE, MASONRY, [0.22, 0.17, 0.12]);
  b.box(88, 96, -9, deck, -20, 20, STONE, MASONRY, [0.22, 0.17, 0.12]);
  b.box(-34, -8, -9, deck, -52, 52, STONE, MASONRY, [0.3, 0.28, 0.25]);
  const rand = random(77);
  for (let k = 0; k < 5; k++) {
    const s = -42 + k * 20;
    b.place(h.x + Math.cos(h.yaw) * -24 - Math.sin(h.yaw) * s, h.level + deck, h.z + Math.sin(h.yaw) * -24 + Math.cos(h.yaw) * s, h.yaw + Math.PI / 2, 0.2 + k * 0.13);
    gable(b, 14, 9.5, 4.6, 0.62, k % 2 ? TIMBER : [0.22, 0.27, 0.29], k % 3 ? [0.17, 0.15, 0.14] : TILES[0], k % 2 ? PLAIN : WALL);
  }
  if (!detail) return;
  for (let k = 0; k < 9; k++) {
    const along = 12 + rand() * 105;
    const side = (rand() < 0.5 ? -1 : 1) * (6 + rand() * 34);
    const x = h.x + Math.cos(h.yaw) * along - Math.sin(h.yaw) * side;
    const z = h.z + Math.sin(h.yaw) * along + Math.cos(h.yaw) * side;
    b.place(x, h.level, z, h.yaw + (rand() - 0.5) * 2.4, rand());
    const l = 4 + rand() * 4;
    const w = l * 0.19;
    const hull = [[0.5, 0.49, 0.46], [0.09, 0.15, 0.2], [0.32, 0.1, 0.06]][k % 3];
    for (const s of [-1, 1]) {
      const p = [[-l, -0.8, s * w * 0.7], [l * 0.5, -0.8, s * w * 0.7], [l * 0.5, 1.1, s * w], [-l, 1.1, s * w]];
      const q = [[l * 0.5, -0.8, s * w * 0.7], [l, -0.2, 0], [l * 1.12, 1.4, 0], [l * 0.5, 1.1, s * w]];
      for (const f of [p, q]) s > 0 ? b.quad(...f, hull) : b.quad(f[1], f[0], f[3], f[2], hull);
    }
    b.quad([-l, 1, w], [l * 0.5, 1, w], [l * 0.5, 1, -w], [-l, 1, -w], [0.24, 0.17, 0.11]);
    b.triangle([l * 0.5, 1, w], [l * 1.1, 1.2, 0], [l * 0.5, 1, -w], [0.24, 0.17, 0.11]);
    b.box(-l * 0.4, l * 0.15, 1, 2.9, -w * 0.6, w * 0.6, [0.55, 0.53, 0.49], WALL);
  }
}

export function buildObjects(level) {
  const { places } = terrainState;
  const detail = level !== 'low';
  const b = new Builder();
  places.houses.forEach((h) => house(b, h, detail));
  places.spires.forEach((s) => spire(b, s, detail));
  places.arches.forEach((a) => arch(b, a, detail));
  places.bridges.forEach(([x, y, z, yaw, length, width]) => crossing(b, x, y, z, yaw, length, width, surfaceHeight, 25, STONE, MASONRY));
  const v = places.viaduct;
  if (v) crossing(b, v[0], v[1], v[2], v[3], v[4], 8, surfaceHeight, 39, [0.36, 0.33, 0.28], MASONRY);
  dam(b, places.dam);
  lighthouse(b, places.lighthouse);
  harbour(b, places.harbour, detail);
  if (detail) {
    places.pylons.forEach((p) => pylon(b, p, level === 'high'));
    wires(b, places.pylons);
  }
  return b.finish();
}

const worldGLSL = `
uniform sampler2D heightTex;
uniform vec3 camPos;
uniform float worldSize;
uniform float texelSize;

${craterGLSL}

float groundAt(vec2 xz, float lod) {
  vec2 g = textureLod(heightTex, xz / worldSize, lod).rg;
  return max(g.x, g.y);
}

vec2 nearest(vec2 xz) {
  vec2 d = xz - camPos.xz;
  return camPos.xz + d - worldSize * floor(d / worldSize + 0.5);
}

vec3 lowered(vec3 p) {
  vec2 o = p.xz - camPos.xz;
  p.y -= dot(o, o) / 12720000.0;
  return p;
}`;

const vertexShader = `
in vec4 anchor;
in vec4 tone;
out vec3 vWorld;
out vec3 vLocal;
out vec3 vNormal3;
out vec2 vSpot;
out vec3 vAirT;
out vec3 vAirL;
flat out vec4 vTone;
flat out float vSeed;
flat out vec3 vIrr;
uniform float pixelAngle;
${skyGLSL}
${terrainShadowGLSL}
${cloudShadowGLSL}
${worldGLSL}
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vec2 spot = nearest(anchor.xz);
  vec3 base = vec3(spot.x, anchor.y, spot.y);
  float dist = distance(base, camPos);
  float kind = floor(tone.a * 8.0 + 0.5);
  if (dist > (kind == ${WIRE.toFixed(1)} ? 1500.0 : 11000.0)) return;
  float reach = max(abs(spot.x - camPos.x), abs(spot.y - camPos.z));
  float lod = max(log2(max(reach / (0.81 * 64.0 * texelSize), 1.0)), 0.0);
  if (lod > 0.0 && kind != ${CONCRETE.toFixed(1)}) base.y += (groundAt(spot, lod) - groundAt(spot, 0.0)) * 0.8;
  if (dentCount > 0.5 && kind != ${CONCRETE.toFixed(1)} && kind != ${WIRE.toFixed(1)}) base.y += min(dentHeight(spot, 6.0), 0.0) * 0.8;
  vec3 world = base + position;
  if (kind == ${WIRE.toFixed(1)}) world.y += uv.x * max(0.035, dist * pixelAngle * 0.42);
  world = lowered(world);
  vWorld = world;
  vLocal = position;
  vNormal3 = normal.xyz;
  vSpot = uv;
  vTone = vec4(tone.rgb * tone.rgb, kind);
  vSeed = anchor.w;
  vIrr = lightIrradiance(base.y) * terrainShadow(vec3(spot.x, max(base.y, world.y) + 2.0, spot.y)) * cloudShadow(base);
  vAirL = aerialPerspective(camPos, world, vAirT);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const fragmentShader = `
precision highp sampler2DArray;
in vec3 vWorld;
in vec3 vLocal;
in vec3 vNormal3;
in vec2 vSpot;
in vec3 vAirT;
in vec3 vAirL;
flat in vec4 vTone;
flat in float vSeed;
flat in vec3 vIrr;
uniform vec3 camPos;
uniform sampler2DArray matA;
uniform sampler2DArray matN;
uniform sampler2D strataTex;
out highp vec4 outColor;
${skyGLSL}

float speck(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

void main() {
  vec3 n = normalize(vNormal3);
  vec3 view = camPos - vWorld;
  float dist = length(view);
  vec3 V = view / dist;
  if (dot(n, V) < 0.0 && vTone.a < 2.5) n = -n;
  float kind = vTone.a;
  vec3 albedo = vTone.rgb;
  float ao = 0.62 + 0.38 * smoothstep(-0.5, 5.0, vLocal.y);
  vec3 glow = vec3(0.0);
  float px = max(length(fwidth(vSpot)), 1e-3);
  float shine = 0.04;
  if (kind > 0.5 && kind < 1.5) {
    vec2 grid = vec2(2.7, 2.9);
    vec2 q = vec2(vSpot.x, vSpot.y - 3.0);
    vec2 cell = floor(q / grid);
    vec2 o = (q / grid - cell - vec2(0.5, 0.5)) * grid;
    float soft = min(px, 0.6);
    float r = speck(cell + vSeed * 97.0 + floor(vNormal3.xz * 3.0) * 7.0);
    float window = (1.0 - smoothstep(0.42 - soft * 0.5, 0.42 + soft * 0.5, abs(o.x))) * (1.0 - smoothstep(0.62 - soft * 0.5, 0.62 + soft * 0.5, abs(o.y))) * step(0.0, q.y) * step(0.24, r);
    float frame = (1.0 - smoothstep(0.6, 0.6 + soft, abs(o.x))) * (1.0 - smoothstep(0.8, 0.8 + soft, abs(o.y))) * step(0.0, q.y) * step(0.24, r);
    window *= 1.0 - smoothstep(0.8, 2.6, px) * 0.6;
    albedo *= 0.86 + 0.2 * speck(floor(vSpot * 1.7) + vSeed * 31.0) - 0.22 * (1.0 - smoothstep(2.6, 4.4, vSpot.y));
    albedo = mix(albedo, albedo * 0.62, frame * 0.7);
    albedo = mix(albedo, vec3(0.022, 0.028, 0.034), window);
    shine = mix(shine, 0.5, window);
    float dark = clamp(nightAmount * 1.4 + rainAmount * 0.22 - 0.15, 0.0, 1.0);
    float on = step(0.42, fract(r * 13.7 + vSeed));
    glow = mix(vec3(1.0, 0.56, 0.22), vec3(1.0, 0.74, 0.42), fract(r * 5.3)) * window * on * dark * 0.52 * (0.7 + 0.6 * fract(r * 29.0));
  } else if (kind < 2.5 && kind > 1.5) {
    float rowsAt = vSpot.y / 0.42;
    float course = fract(rowsAt);
    float seen = 1.0 - smoothstep(0.12, 0.4, px);
    albedo *= 0.8 + 0.38 * speck(vec2(floor(vSpot.x / 0.34 + floor(rowsAt) * 0.5), floor(rowsAt)) + vSeed * 13.0) * mix(0.5, 1.0, seen);
    albedo *= mix(1.0, 0.72 + 0.42 * course, seen);
    albedo = mix(albedo, vec3(0.78, 0.8, 0.84), smoothstep(1250.0, 1450.0, vWorld.y) * 0.75);
  } else if (kind < 3.5 && kind > 2.5) {
    vec3 a = abs(n);
    vec2 side = a.x > a.z ? vWorld.zy : vWorld.xy;
    vec4 t = texture(matA, vec3(side / 27.0, 2.0));
    vec3 b = texture(matN, vec3(side / 27.0, 2.0)).xyz;
    vec2 bend = b.xy * 2.0 - 1.0;
    n = normalize(n + (a.x > a.z ? vec3(0.0, bend.y, bend.x) : vec3(bend.x, bend.y, 0.0)) * 0.9);
    float reds = smoothstep(1.4, 2.0, vTone.r / max(vTone.b, 0.01));
    vec3 band = textureLod(strataTex, vec2(vWorld.y / 190.0, 0.5), 1.0).rgb;
    albedo = vTone.rgb * (0.4 + 1.5 * t.a * t.a + 0.5 * t.a) * mix(vec3(1.0), band * 2.0, 0.4 + 0.45 * reds);
    ao *= mix(1.0, b.z, 0.8);
  } else if (kind < 4.5 && kind > 3.5) {
    vec2 q = vSpot / vec2(12.0, 3.0);
    vec2 edge = abs(fract(q) - 0.5) * vec2(12.0, 3.0);
    float seam = max(smoothstep(5.9 - px, 6.0, edge.x), smoothstep(1.44 - px, 1.5, edge.y) * 0.5) * (1.0 - smoothstep(0.4, 1.6, px));
    float streak = texture(matA, vec3(vLocal.x / 47.0, vLocal.y / 330.0, 6.0)).g;
    albedo *= (0.72 + 0.55 * streak) * (1.0 - 0.28 * seam);
    ao = 0.9;
  } else if (kind < 5.5 && kind > 4.5) {
    float rowsAt = vSpot.y / 0.62;
    vec2 cell = vec2(floor(vSpot.x / 1.1 + floor(rowsAt) * 0.5), floor(rowsAt));
    float seen = 1.0 - smoothstep(0.25, 0.9, px);
    vec2 o = vec2(fract(vSpot.x / 1.1 + floor(rowsAt) * 0.5), fract(rowsAt));
    float joint = max(smoothstep(0.42, 0.5, abs(o.x - 0.5)), smoothstep(0.38, 0.5, abs(o.y - 0.5)));
    albedo *= mix(1.0, (0.78 + 0.45 * speck(cell)) * (1.0 - 0.45 * joint), seen);
    albedo *= 0.75 + 0.5 * texture(matA, vec3(vWorld.xz / 40.0 + vWorld.y / 60.0, 6.0)).g;
    ao = 0.85;
  } else if (kind > 6.5) {
    float turn = envTime * 1.15;
    float beam = pow(max(dot(normalize(V.xz), vec2(cos(turn), sin(turn))), 0.0), 26.0);
    glow = vec3(1.0, 0.82, 0.55) * nightAmount * (1.6 + 46.0 * beam);
    albedo = vec3(0.25);
  } else {
    albedo *= 0.88 + 0.24 * speck(floor(vSpot * 2.3) + vSeed * 7.0);
  }
  albedo *= 1.0 - 0.3 * wetness;
  float nl = max(dot(n, scatterSun), 0.0);
  vec3 ambient = mix(ambGround, ambSky, n.y * 0.5 + 0.5) * 2.5 * ao;
  vec3 color = albedo * (vIrr * nl * 0.3183 + ambient + envFlash * vec3(0.6, 0.65, 0.8) * 1.4 * ao);
  vec3 H = normalize(V + scatterSun);
  color += vIrr * pow(max(dot(n, H), 0.0), 60.0) * (shine + 0.12 * wetness) * nl;
  if (shine > 0.2) {
    vec3 r = reflect(-V, n);
    color += skyRadiance(normalize(vec3(r.x, abs(r.y) + 0.02, r.z))) * (0.04 + 0.5 * pow(1.0 - max(dot(n, V), 0.0), 5.0)) * shine;
  }
  outColor = vec4((color + glow) * vAirT + vAirL, 1.0);
}`;

const shadeVertex = `
in vec4 anchor;
in vec4 block;
out vec2 vAt;
flat out vec3 vBlock;
flat out vec3 vRay;
flat out vec2 vDark;
${skyGLSL}
${terrainShadowGLSL}
${cloudShadowGLSL}
${worldGLSL}
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vec2 spot = nearest(anchor.xz);
  float dist = distance(vec3(spot.x, anchor.y, spot.y), camPos);
  if (dist > 3200.0) return;
  vec2 flatSun = normalize(scatterSun.xz + vec2(1e-4, 0.0));
  float rise = max(scatterSun.y / max(length(scatterSun.xz), 1e-3), 0.12);
  float reach = min(block.z / rise, 150.0);
  float r = length(block.xy);
  vec2 along = -flatSun;
  vec2 side = vec2(-along.y, along.x);
  vec2 o = along * mix(-r - 3.0, r + reach + 2.0, position.x) + side * (r + 3.0) * position.y;
  vec2 at = spot + o;
  vec3 irr = lightIrradiance(anchor.y) * terrainShadow(vec3(spot.x, anchor.y + 2.0, spot.y)) * cloudShadow(vec3(spot.x, anchor.y, spot.y));
  float sun = dot(irr, vec3(0.3333)) * max(scatterSun.y, 0.0) * 0.3183;
  float sky = dot(ambSky, vec3(0.3333)) * 2.0;
  float c = cos(anchor.w);
  float s = sin(anchor.w);
  vAt = vec2(o.x * c + o.y * s, -o.x * s + o.y * c);
  vRay = vec3(flatSun.x * c + flatSun.y * s, rise, -flatSun.x * s + flatSun.y * c);
  vBlock = block.xyz;
  vDark = vec2(sky / (sky + sun), 1.0 - smoothstep(2200.0, 3200.0, dist));
  float reachLod = max(abs(at.x - camPos.x), abs(at.y - camPos.z));
  float lod = max(log2(max(reachLod / (0.81 * 64.0 * texelSize), 1.0)), 0.0);
  vec3 world = lowered(vec3(at.x, groundAt(at, lod) + 0.5 + dist * 0.0012, at.y));
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const shadeFragment = `
in vec2 vAt;
flat in vec3 vBlock;
flat in vec3 vRay;
flat in vec2 vDark;
out highp vec4 outColor;
void main() {
  vec3 o = vec3(vAt.x, 0.2, vAt.y);
  vec3 size = vec3(vBlock.x, vBlock.z * 0.5, vBlock.y);
  o.y -= size.y;
  vec3 inv = 1.0 / (vRay + vec3(1e-5));
  vec3 a = (-size - o) * inv;
  vec3 b = (size - o) * inv;
  vec3 lo = min(a, b);
  vec3 hi = max(a, b);
  float enter = max(max(lo.x, lo.y), max(lo.z, 0.0));
  float leave = min(hi.x, min(hi.y, hi.z));
  float s = smoothstep(0.0, 1.2 + enter * 0.03, leave - enter);
  vec2 gap = max(abs(vAt) - vBlock.xy, 0.0);
  float contact = exp(-length(gap) * 0.9) * 0.45;
  float light = mix(1.0, vDark.x, s) * (1.0 - contact);
  outColor = vec4(vec3(mix(1.0, light, vDark.y)), 1.0);
}`;

function shadeGeometry() {
  const { houses, spires, lighthouse: l } = terrainState.places;
  const list = [
    ...houses.map(([x, y, z, yaw, kind, w, d, tall]) => [x, y, z, yaw, w / 2, d / 2, kind === 2 ? tall * 1.2 : tall + (kind === 3 ? 0 : d * 0.25)]),
    ...spires.map(([x, y, z, r, tall]) => [x, y, z, 0.4, r * 0.8, r * 0.8, tall]),
    [l.x, l.y, l.z, 0, 3.6, 3.6, 32],
  ];
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('anchor', new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap((o) => o.slice(0, 4))), 4));
  g.setAttribute('block', new THREE.InstancedBufferAttribute(Float32Array.from(list.flatMap((o) => [o[4], o[5], o[6], 0])), 4));
  g.instanceCount = list.length;
  return g;
}

export class Landmarks {
  constructor(shared, level) {
    this.group = new THREE.Group();
    this.parts = [];
    this.add(
      buildObjects(level),
      new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms: shared, side: THREE.DoubleSide }),
      -0.5,
    );
    if (level !== 'low') {
      const material = new THREE.ShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: shadeVertex,
        fragmentShader: shadeFragment,
        uniforms: shared,
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -8,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.DstColorFactor,
        blendDst: THREE.ZeroFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
      });
      this.add(shadeGeometry(), material, -2);
    }
  }

  add(geometry, material, order) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    this.group.add(mesh);
    this.parts.push(mesh);
  }

  dispose() {
    this.parts.forEach((m) => {
      m.geometry.dispose();
      m.material.dispose();
    });
  }
}
