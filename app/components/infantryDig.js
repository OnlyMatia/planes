import * as THREE from 'three';
import { FIELD } from './infantryMaps.js';

const CELL = 0.5;
const EDGE = 8;
const U0 = FIELD.u0 - EDGE;
const V0 = FIELD.v0 - EDGE;
const W = Math.round((FIELD.u1 - FIELD.u0 + EDGE * 2) / CELL);
const H = Math.round((FIELD.v1 - FIELD.v0 + EDGE * 2) / CELL);
const MASK = 8;
const MW = Math.ceil(W / MASK);
const MH = Math.ceil(H / MASK);
const DEEPEST = 1.6;
const UPLOAD_STEP = 4;

const height = new Float32Array(W * H);
const ground = new Float32Array(W * H);
const paint = new Float32Array(W * H);
const mask = new Uint8Array(MW * MH);
const data = new Uint16Array(W * H * 2);
const texture = new THREE.DataTexture(data, W, H, THREE.RGFormat, THREE.HalfFloatType);
texture.magFilter = THREE.LinearFilter;
texture.minFilter = THREE.LinearMipmapLinearFilter;
texture.generateMipmaps = true;
texture.needsUpdate = true;

export const dig = { ready: false, version: 0, touched: [] };
export const digUniforms = { digTex: { value: texture }, digOn: { value: 0 }, digLook: { value: 0 } };

export const digGLSL = `
uniform sampler2D digTex;
uniform float digOn;
uniform float digLook;

vec2 digPlace(vec2 xz) {
  vec2 d = xz - battleAt.xy;
  d -= worldSize * floor(d / worldSize + 0.5);
  return vec2(d.x * battleAt.z - d.y * battleAt.w, d.x * battleAt.w + d.y * battleAt.z);
}

vec2 digRead(vec2 xz, float lod) {
  if (digOn < 0.5) return vec2(0.0);
  vec2 q = digPlace(xz) / vec2(${(W * CELL).toFixed(1)}, ${(H * CELL).toFixed(1)}) + 0.5;
  if (min(q.x, q.y) < 0.0 || max(q.x, q.y) > 1.0) return vec2(0.0);
  return textureLod(digTex, q, lod).rg;
}
`;

function put(k) {
  data[k * 2] = THREE.DataUtils.toHalfFloat(height[k]);
  data[k * 2 + 1] = THREE.DataUtils.toHalfFloat(paint[k]);
}

export function clearDig() {
  height.fill(0);
  ground.fill(0);
  paint.fill(0);
  mask.fill(0);
  dig.ready = true;
}

function range(lo, hi, from, count) {
  return [Math.max(1, Math.floor((lo - from) / CELL)), Math.min(count - 2, Math.ceil((hi - from) / CELL))];
}

function each(u0, u1, v0, v1, visit) {
  const [i0, i1] = range(u0, u1, U0, W);
  const [j0, j1] = range(v0, v1, V0, H);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) visit(j * W + i, U0 + (i + 0.5) * CELL, V0 + (j + 0.5) * CELL);
}

function read(list, u, v) {
  const x = (u - U0) / CELL - 0.5;
  const z = (v - V0) / CELL - 0.5;
  const i = Math.floor(x);
  const j = Math.floor(z);
  if (i < 0 || j < 0 || i >= W - 1 || j >= H - 1) return 0;
  const k = j * W + i;
  const s = x - i;
  const a = list[k] + (list[k + 1] - list[k]) * s;
  const b = list[k + W] + (list[k + W + 1] - list[k + W]) * s;
  return a + (b - a) * (z - j);
}

export function digAt(u, v) {
  return dig.ready ? read(height, u, v) : 0;
}

export function depthAt(u, v) {
  return dig.ready ? read(ground, u, v) - read(height, u, v) : 0;
}

export function paintAt(u, v) {
  return dig.ready ? read(paint, u, v) : 0;
}

export function dugNear(u, v) {
  if (!dig.ready) return false;
  const i = Math.floor((u - U0) / (CELL * MASK));
  const j = Math.floor((v - V0) / (CELL * MASK));
  return i >= 0 && j >= 0 && i < MW && j < MH && mask[j * MW + i] === 1;
}

const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export function levelPad(u, v, hw, hd, r, soft, goal, natural) {
  const c = Math.cos(r);
  const s = Math.sin(r);
  const reach = Math.hypot(hw, hd) + soft;
  each(u - reach, u + reach, v - reach, v + reach, (k, x, z) => {
    const du = x - u;
    const dv = z - v;
    const a = Math.max(Math.abs(du * c - dv * s) - hw, 0);
    const b = Math.max(Math.abs(du * s + dv * c) - hd, 0);
    const w = 1 - smooth(Math.hypot(a, b) / soft);
    if (w > 0) height[k] += (goal - natural(x, z) - height[k]) * w;
  });
}

export function levelLine(points, half, soft, natural) {
  const near = new Map();
  const reach = half + soft;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const du = b.u - a.u;
    const dv = b.v - a.v;
    const l = du * du + dv * dv || 1;
    each(Math.min(a.u, b.u) - reach, Math.max(a.u, b.u) + reach, Math.min(a.v, b.v) - reach, Math.max(a.v, b.v) + reach, (k, x, z) => {
      const t = Math.min(1, Math.max(0, ((x - a.u) * du + (z - a.v) * dv) / l));
      const d = Math.hypot(x - a.u - du * t, z - a.v - dv * t);
      const held = near.get(k);
      if (d >= reach || (held && held[0] <= d)) return;
      near.set(k, [d, a.y + (b.y - a.y) * t - natural(x, z)]);
    });
  }
  for (const [k, [d, goal]] of near) height[k] += (goal - height[k]) * (1 - smooth((d - half) / soft));
}

export function paintLine(points, half, amount, soft = 0.8) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const du = b.u - a.u;
    const dv = b.v - a.v;
    const l = du * du + dv * dv || 1;
    const reach = half + soft;
    each(Math.min(a.u, b.u) - reach, Math.max(a.u, b.u) + reach, Math.min(a.v, b.v) - reach, Math.max(a.v, b.v) + reach, (k, x, z) => {
      const t = Math.min(1, Math.max(0, ((x - a.u) * du + (z - a.v) * dv) / l));
      const w = 1 - smooth((Math.hypot(x - a.u - du * t, z - a.v - dv * t) - half) / soft);
      if (w > 0 && Math.abs(amount) * w > Math.abs(paint[k])) paint[k] = amount * w;
    });
  }
}

export function paintBox(u0, u1, v0, v1, amount) {
  each(u0, u1, v0, v1, (k, x, z) => {
    if (x >= u0 && x <= u1 && z >= v0 && z <= v1) paint[k] = amount;
  });
}

export function sealGround() {
  ground.set(height);
}

export function carveTrenches(lines, { half = 0.95, wall = 0.42, deep = 1.2, bank = 0.18 } = {}) {
  const gap = new Float32Array(W * H).fill(99);
  const depth = new Float32Array(W * H);
  const reach = half + wall + 1.7;
  for (const { points, ramp = 3.4 } of lines) {
    let total = 0;
    for (let i = 1; i < points.length; i++) total += Math.hypot(points[i].u - points[i - 1].u, points[i].v - points[i - 1].v);
    let gone = 0;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      const du = b.u - a.u;
      const dv = b.v - a.v;
      const l = Math.hypot(du, dv) || 1;
      const start = gone;
      gone += l;
      each(Math.min(a.u, b.u) - reach, Math.max(a.u, b.u) + reach, Math.min(a.v, b.v) - reach, Math.max(a.v, b.v) + reach, (k, x, z) => {
        const t = Math.min(1, Math.max(0, ((x - a.u) * du + (z - a.v) * dv) / (l * l)));
        const d = Math.hypot(x - a.u - du * t, z - a.v - dv * t);
        const along = start + t * l;
        const full = Math.min(1, along / ramp, (total - along) / ramp);
        const here = Math.max(0, 1 - Math.max(0, d - half) / wall) * full;
        if (here > depth[k]) depth[k] = here;
        if (d < gap[k]) gap[k] = d;
      });
    }
  }
  for (let k = 0; k < W * H; k++) {
    if (gap[k] > reach) continue;
    if (depth[k] > 0) height[k] -= depth[k] * deep;
    const out = gap[k] - half - wall;
    if (depth[k] === 0 && out >= 0) height[k] += bank * smooth(out / 0.25) * (1 - smooth((out - 0.4) / 1.2));
    paint[k] = Math.max(paint[k], 1 - smooth((out - 0.5) / 1.1));
  }
}

export function shellHole(u, v, radius, deep) {
  const reach = radius * 1.7;
  each(u - reach, u + reach, v - reach, v + reach, (k, x, z) => {
    const t = Math.hypot(x - u, z - v) / radius;
    if (t > 1.7) return;
    if (t < 1) height[k] -= deep * (1 - t * t) ** 1.2;
    height[k] += deep * 0.24 * Math.exp(-(((t - 1.1) / 0.24) ** 2));
    paint[k] = Math.max(paint[k], 1 - smooth((t - 1) / 0.6));
  });
}

function remask(i0, i1, j0, j1) {
  for (let j = Math.max(0, j0); j <= Math.min(MH - 1, j1); j++) {
    for (let i = Math.max(0, i0); i <= Math.min(MW - 1, i1); i++) {
      let on = 0;
      for (let q = Math.max(0, j * MASK - 2); q < Math.min(H, (j + 1) * MASK + 2) && !on; q++) {
        for (let p = Math.max(0, i * MASK - 2); p < Math.min(W, (i + 1) * MASK + 2); p++) {
          const k = q * W + p;
          if (Math.abs(height[k] - ground[k]) > 0.22) {
            on = 1;
            break;
          }
        }
      }
      mask[j * MW + i] = on;
    }
  }
}

export function finishDig() {
  remask(0, MW - 1, 0, MH - 1);
  for (let k = 0; k < W * H; k++) put(k);
  texture.clearUpdateRanges();
  texture.needsUpdate = true;
  dig.version += 1;
  dig.touched.length = 0;
}

function send(u0, u1, v0, v1) {
  const [i0, i1] = range(u0, u1, U0, W);
  const [j0, j1] = range(v0, v1, V0, H);
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) put(j * W + i);
    texture.addUpdateRange((j * W + i0) * UPLOAD_STEP, (i1 - i0 + 1) * UPLOAD_STEP);
  }
  texture.needsUpdate = true;
}

export function digStroke(u, v, amount = 0.55, radius = 1) {
  if (!dig.ready || paintAt(u, v) < -0.35) return false;
  const reach = radius + 1.3;
  let moved = 0;
  each(u - reach, u + reach, v - reach, v + reach, (k, x, z) => {
    const d = Math.hypot(x - u, z - v);
    const down = ground[k] - height[k];
    if (d < radius) {
      const w = 1 - smooth((d - radius * 0.55) / (radius * 0.45));
      const take = Math.min(amount * w, Math.max(0, DEEPEST - down));
      height[k] -= take;
      moved += take;
      paint[k] = Math.max(paint[k], w > 0.1 ? 1 : 0);
    } else if (d < reach && down < 0.15 && down > -0.34) {
      const w = 1 - smooth((d - radius) / 1.3);
      height[k] += 0.075 * w;
      paint[k] = Math.max(paint[k], w);
    }
  });
  if (moved < 0.15) return false;
  const from = (x, o) => Math.floor((x - o) / (CELL * MASK));
  remask(from(u - reach, U0) - 1, from(u + reach, U0) + 1, from(v - reach, V0) - 1, from(v + reach, V0) + 1);
  send(u - reach, u + reach, v - reach, v + reach);
  dig.touched.push({ u, v, reach });
  return true;
}

export function rutAt(u, v) {
  if (!dig.ready || paintAt(u, v) < -0.2) return;
  each(u - 0.3, u + 0.3, v - 0.3, v + 0.3, (k) => {
    if (paint[k] < 0.6) {
      paint[k] = Math.max(paint[k], 0.62);
      height[k] -= 0.05;
    }
  });
  send(u - 0.8, u + 0.8, v - 0.8, v + 0.8);
}
