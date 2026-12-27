import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const { decodeCover, decodeHeights, obstacleTopAt, terrainHeight, terrainState, treeTopAt } = await import(path.join(root, 'app/components/terrain.js'));

const read = (name) => fs.readFileSync(path.join(root, 'public/terrain', name));
const cover = decodeCover(new Uint8Array(zlib.gunzipSync(read('cover.bin'))));
const places = JSON.parse(read('places.json').toString());
terrainState.heights = decodeHeights(new Uint8Array(zlib.gunzipSync(read('height.bin'))));
terrainState.depth = cover.depth;
terrainState.forest = cover.forest;
terrainState.places = places;
terrainState.active = true;

const WORLD = 40960;
const N = 1024;
const CELL = WORLD / N;
const MASK = N - 1;
const STEP = 40;
const GATES = 20;
const LEAD = 1400;
const TAIL = 1300;
const MIN_RADIUS = 265;
const MAX_SLOPE = 0.3;
const CREST = 1900;
const SIDE = 50;
const BELOW = 46;

const wrapDelta = (d) => d - WORLD * Math.round(d / WORLD);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const crossings = [...places.bridges, places.viaduct];

function deckAt(x, z) {
  let top = -1e9;
  for (const [bx, by, bz, yaw, length] of crossings) {
    const dx = wrapDelta(x - bx);
    const dz = wrapDelta(z - bz);
    if (Math.abs(dx) > length || Math.abs(dz) > length) continue;
    const along = Math.abs(dx * Math.cos(yaw) + dz * Math.sin(yaw));
    const across = Math.abs(dz * Math.cos(yaw) - dx * Math.sin(yaw));
    if (along < length / 2 + 5 && across < 12) top = Math.max(top, by + 2);
  }
  return top;
}

function wireAt(x, z) {
  let top = -1e9;
  for (let k = 0; k + 1 < places.pylons.length; k++) {
    const [ax, ay, az] = places.pylons[k];
    const [bx, by, bz] = places.pylons[k + 1];
    const ex = wrapDelta(bx - ax);
    const ez = wrapDelta(bz - az);
    const px = wrapDelta(x - ax);
    const pz = wrapDelta(z - az);
    const t = clamp((px * ex + pz * ez) / (ex * ex + ez * ez), 0, 1);
    if (Math.hypot(px - ex * t, pz - ez * t) < 14) top = Math.max(top, ay + (by - ay) * t + 34);
  }
  return top;
}

function solidAt(x, z) {
  return Math.max(terrainHeight(x, z) + Math.max(obstacleTopAt(x, z), treeTopAt(x, z)), deckAt(x, z));
}

const ground = new Float32Array(N * N);
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) ground[j * N + i] = terrainHeight((i + 0.5) * CELL, (j + 0.5) * CELL);

function square(src, r, best) {
  const rows = new Float32Array(N * N);
  const out = new Float32Array(N * N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    let m = src[j * N + i];
    for (let k = -r; k <= r; k++) m = best(m, src[j * N + ((i + k) & MASK)]);
    rows[j * N + i] = m;
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    let m = rows[j * N + i];
    for (let k = -r; k <= r; k++) m = best(m, rows[((j + k) & MASK) * N + i]);
    out[j * N + i] = m;
  }
  return out;
}

function blur(src, r) {
  const rows = new Float32Array(N * N);
  const out = new Float32Array(N * N);
  const n = 2 * r + 1;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    let m = 0;
    for (let k = -r; k <= r; k++) m += src[j * N + ((i + k) & MASK)];
    rows[j * N + i] = m / n;
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    let m = 0;
    for (let k = -r; k <= r; k++) m += rows[((j + k) & MASK) * N + i];
    out[j * N + i] = m / n;
  }
  return out;
}

const wide = square(ground, 1, Math.max);
const floorNear = blur(square(ground, 16, Math.min), 6);
const soft = blur(wide, 1);

function sample(field, x, z) {
  const fx = x / CELL - 0.5;
  const fz = z / CELL - 0.5;
  const x0 = Math.floor(fx);
  const z0 = Math.floor(fz);
  const tx = fx - x0;
  const tz = fz - z0;
  const a = field[(z0 & MASK) * N + (x0 & MASK)] * (1 - tx) + field[(z0 & MASK) * N + ((x0 + 1) & MASK)] * tx;
  const b = field[((z0 + 1) & MASK) * N + (x0 & MASK)] * (1 - tx) + field[((z0 + 1) & MASK) * N + ((x0 + 1) & MASK)] * tx;
  return a * (1 - tz) + b * tz;
}

class Heap {
  constructor() {
    this.key = [];
    this.id = [];
    this.last = 0;
  }

  push(k, v) {
    let i = this.key.length;
    this.key.push(k);
    this.id.push(v);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.key[p] <= k) break;
      this.key[i] = this.key[p];
      this.id[i] = this.id[p];
      i = p;
    }
    this.key[i] = k;
    this.id[i] = v;
  }

  pop() {
    const top = this.id[0];
    this.last = this.key[0];
    const k = this.key.pop();
    const v = this.id.pop();
    const n = this.key.length;
    if (n > 0) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && this.key[c + 1] < this.key[c]) c += 1;
        if (this.key[c] >= k) break;
        this.key[i] = this.key[c];
        this.id[i] = this.id[c];
        i = c;
      }
      this.key[i] = k;
      this.id[i] = v;
    }
    return top;
  }
}

const DIRS = [];
for (let dj = -2; dj <= 2; dj++) {
  for (let di = -2; di <= 2; di++) {
    if (Math.max(Math.abs(di), Math.abs(dj)) === 1 || Math.abs(di) + Math.abs(dj) === 3) DIRS.push([di, dj, Math.hypot(di, dj) * CELL]);
  }
}

const cellOf = (x, z) => (Math.floor(z / CELL) & MASK) * N + (Math.floor(x / CELL) & MASK);

function route(from, to) {
  const start = cellOf(from[0], from[1]);
  const goal = cellOf(to[0], to[1]);
  const dist = new Float64Array(N * N).fill(Infinity);
  const prev = new Int32Array(N * N).fill(-1);
  const heap = new Heap();
  dist[start] = 0;
  heap.push(0, start);
  while (heap.key.length) {
    const c = heap.pop();
    if (c === goal) break;
    if (heap.last > dist[c]) continue;
    const i = c & MASK;
    const j = c >> 10;
    for (const [di, dj, len] of DIRS) {
      const n = ((j + dj) & MASK) * N + ((i + di) & MASK);
      const above = Math.max(0, wide[n] - floorNear[n]);
      const climb = Math.abs(wide[n] - wide[c]) / len;
      const cost = dist[c] + len * (1 + above / 45 + Math.max(0, climb - 0.25) * 4);
      if (cost < dist[n]) {
        dist[n] = cost;
        prev[n] = c;
        heap.push(cost, n);
      }
    }
  }
  const list = [];
  for (let c = goal; c >= 0; c = prev[c]) list.push([((c & MASK) + 0.5) * CELL, ((c >> 10) + 0.5) * CELL]);
  return list.reverse();
}

function trace(via) {
  const out = [];
  let last = via[0];
  for (let k = 0; k + 1 < via.length; k++) {
    let piece;
    if (via[k + 1][2] === 'line') {
      const dx = wrapDelta(via[k + 1][0] - via[k][0]);
      const dz = wrapDelta(via[k + 1][1] - via[k][1]);
      const n = Math.max(1, Math.round(Math.hypot(dx, dz) / 60));
      piece = Array.from({ length: n + 1 }, (_, i) => [via[k][0] + (dx * i) / n, via[k][1] + (dz * i) / n]);
    } else piece = route(via[k], via[k + 1]);
    for (const [x, z] of piece) {
      const p = [last[0] + wrapDelta(x - last[0]), last[1] + wrapDelta(z - last[1])];
      if (out.length === 0 || Math.hypot(p[0] - last[0], p[1] - last[1]) > 5) out.push(p);
      last = p;
    }
  }
  return out;
}

function resample(points, step) {
  let total = 0;
  const at = [0];
  for (let i = 1; i < points.length; i++) {
    total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
    at.push(total);
  }
  const n = Math.max(2, Math.round(total / step));
  const out = [];
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const s = (total * i) / n;
    while (k + 2 < at.length && at[k + 1] < s) k += 1;
    const t = clamp((s - at[k]) / Math.max(1e-6, at[k + 1] - at[k]), 0, 1);
    out.push([points[k][0] + (points[k + 1][0] - points[k][0]) * t, points[k][1] + (points[k + 1][1] - points[k][1]) * t]);
  }
  return out;
}

function radiusAt(p, i, reach = 2) {
  const a = p[Math.max(0, i - reach)];
  const b = p[i];
  const c = p[Math.min(p.length - 1, i + reach)];
  const ux = b[0] - a[0];
  const uz = b[1] - a[1];
  const vx = c[0] - b[0];
  const vz = c[1] - b[1];
  const cross = ux * vz - uz * vx;
  const l = Math.hypot(ux, uz) * Math.hypot(vx, vz) * Math.hypot(c[0] - a[0], c[1] - a[1]);
  return Math.abs(cross) < 1e-6 ? 1e6 : l / (2 * Math.abs(cross));
}

function limitCurve(points, minimum) {
  let p = points;
  for (let r = 0; r < 600; r++) {
    const n = p.length;
    const hot = new Uint8Array(n);
    let worst = Infinity;
    for (let i = 2; i < n - 2; i++) {
      const radius = radiusAt(p, i, 2);
      worst = Math.min(worst, radius);
      if (radius < minimum) for (let k = -6; k <= 6; k++) if (i + k > 1 && i + k < n - 2) hot[i + k] = 1;
    }
    if (worst >= minimum) break;
    const next = p.map((q) => [q[0], q[1]]);
    for (let i = 2; i < n - 2; i++) {
      if (!hot[i]) continue;
      next[i][0] += ((p[i - 1][0] + p[i + 1][0]) * 0.5 - p[i][0]) * 0.6;
      next[i][1] += ((p[i - 1][1] + p[i + 1][1]) * 0.5 - p[i][1]) * 0.6;
    }
    p = r % 15 === 14 ? resample(next, STEP) : next;
  }
  return resample(p, STEP);
}

function pinWeight(pins, x, z) {
  let w = 0;
  let near = null;
  for (const pin of pins) {
    const k = 1 - Math.hypot(wrapDelta(x - pin.x), wrapDelta(z - pin.z)) / pin.reach;
    if (k > w) {
      w = k;
      near = pin;
    }
  }
  return near ? { w, pin: near } : null;
}

function relax(points, pins, rounds = 900) {
  let p = resample(points, STEP);
  for (let r = 0; r < rounds; r++) {
    if (r % 12 === 0) p = resample(p, STEP);
    const n = p.length;
    const heat = Math.min(1, (rounds - r) / (rounds * 0.35));
    const next = p.map((q) => [q[0], q[1]]);
    for (let i = 2; i < n - 2; i++) {
      const [x, z] = p[i];
      const tx = p[i + 1][0] - p[i - 1][0];
      const tz = p[i + 1][1] - p[i - 1][1];
      const l = Math.hypot(tx, tz) || 1;
      const nx = -tz / l;
      const nz = tx / l;
      const e = 45;
      const slope = (sample(soft, x + nx * e, z + nz * e) - sample(soft, x - nx * e, z - nz * e)) / (2 * e);
      let push = -clamp(slope, -1, 1) * 7 * heat;
      const hold = pinWeight(pins, x, z);
      if (hold) {
        const off = wrapDelta(hold.pin.x - x) * hold.pin.nx + wrapDelta(hold.pin.z - z) * hold.pin.nz;
        next[i][0] += hold.pin.nx * off * 0.5 * Math.min(1, hold.w * 2);
        next[i][1] += hold.pin.nz * off * 0.5 * Math.min(1, hold.w * 2);
        push *= 1 - Math.min(1, hold.w * 1.6);
      }
      next[i][0] += nx * push;
      next[i][1] += nz * push;
      const tight = clamp((MIN_RADIUS * 1.25 - radiusAt(p, i, 3)) / 90, 0, 1);
      const k = 0.16 + 0.34 * tight;
      const mx = (p[i - 1][0] + p[i + 1][0]) * 0.5;
      const mz = (p[i - 1][1] + p[i + 1][1]) * 0.5;
      const fx = (p[i - 2][0] + p[i + 2][0]) * 0.5;
      const fz = (p[i - 2][1] + p[i + 2][1]) * 0.5;
      const bx = mx + (mx - fx) * 0.33 * (1 - tight);
      const bz = mz + (mz - fz) * 0.33 * (1 - tight);
      next[i][0] += (bx - x) * k * 2;
      next[i][1] += (bz - z) * k * 2;
    }
    p = next;
  }
  return limitCurve(resample(p, STEP), MIN_RADIUS);
}

function fair(points, pins, limit, rounds) {
  const p = points.map((q) => [q[0], q[1]]);
  const n = p.length;
  const slack = points.map((q) => {
    let k = limit;
    for (const pin of pins) k = Math.min(k, Math.max(1.5, (Math.hypot(wrapDelta(q[0] - pin.x), wrapDelta(q[1] - pin.z)) - 160) * 0.12));
    return k;
  });
  for (let r = 0; r < rounds; r++) {
    for (let i = 2; i < n - 2; i++) {
      for (let k = 0; k < 2; k++) p[i][k] -= 0.11 * (p[i - 2][k] - 4 * p[i - 1][k] + 6 * p[i][k] - 4 * p[i + 1][k] + p[i + 2][k]);
      const dx = p[i][0] - points[i][0];
      const dz = p[i][1] - points[i][1];
      const d = Math.hypot(dx, dz);
      if (d > slack[i]) {
        p[i][0] = points[i][0] + (dx / d) * slack[i];
        p[i][1] = points[i][1] + (dz / d) * slack[i];
      }
    }
  }
  return resample(p, STEP);
}

function sideways(p, i) {
  const a = p[Math.max(0, i - 1)];
  const b = p[Math.min(p.length - 1, i + 1)];
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
}

function room(p, i, sign, y) {
  const [nx, nz] = sideways(p, i);
  for (let s = 5; s < 400; s += 5) if (solidAt(p[i][0] + nx * s * sign, p[i][1] + nz * s * sign) > y - 12) return s;
  return 400;
}

function weaveLine(line, weave) {
  const n = line.length;
  const out = line.map((q) => [q[0], q[1]]);
  for (const w of weave) {
    const from = w.from * n;
    const to = w.to * n;
    const waves = Math.max(1, Math.round(((to - from) * STEP) / w.length));
    for (let i = Math.max(1, Math.ceil(from)); i < Math.min(n - 1, to); i++) {
      const t = (i - from) / (to - from);
      const swing = Math.sin(t * waves * Math.PI * 2) * Math.min(1, t * waves * 2, (1 - t) * waves * 2);
      const y = solidAt(line[i][0], line[i][1]) + BELOW + 8;
      const free = Math.max(0, room(line, i, Math.sign(swing) || 1, y) - 75);
      const off = Math.sign(swing) * Math.min(Math.abs(swing) * w.amp, free);
      const [nx, nz] = sideways(line, i);
      out[i][0] += nx * off;
      out[i][1] += nz * off;
    }
  }
  return resample(out, STEP);
}

function sideTop(p, i, reach) {
  const [nx, nz] = sideways(p, i);
  let near = -1e9;
  let far = -1e9;
  for (let f = -20; f <= 20; f += 10) {
    for (let s = -reach; s <= reach; s += 5) {
      const h = solidAt(p[i][0] + nx * s + nz * f, p[i][1] + nz * s - nx * f);
      if (Math.abs(s) <= 20) near = Math.max(near, h);
      far = Math.max(far, h);
    }
  }
  return { near, far };
}

function pinDip(pins, x, z) {
  let k = 0;
  for (const pin of pins) k = Math.max(k, clamp((640 - Math.hypot(wrapDelta(x - pin.x), wrapDelta(z - pin.z))) / 460, 0, 1));
  return k * k * (3 - 2 * k);
}

function profile(p, pins) {
  const n = p.length;
  const need = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const [x, z] = p[i];
    const dip = pinDip(pins, x, z);
    const top = sideTop(p, i, SIDE - 22 * dip);
    need[i] = Math.max(top.near + (BELOW + 8) * (1 - dip) + 21 * dip, top.far + 12, wireAt(x, z) + 25);
    for (const pin of pins) if (Math.hypot(wrapDelta(x - pin.x), wrapDelta(z - pin.z)) < pin.hold) need[i] = pin.y;
  }
  const grade = MAX_SLOPE * 0.95;
  const drop = Array.from({ length: n }, (_, k) => {
    const d = k * STEP;
    return d < CREST * grade ? (d * d) / (2 * CREST) : grade * d - (CREST * grade * grade) / 2;
  });
  let y = need.map((_, i) => {
    let top = -1e9;
    for (let j = 0; j < n; j++) top = Math.max(top, need[j] - drop[Math.abs(i - j)]);
    return top;
  });
  for (let round = 0; round < 60; round++) {
    for (let k = 0; k < (round ? 6 : 14); k++) {
      const s = Float64Array.from(y);
      for (let i = 1; i < n - 1; i++) s[i] = y[i] * 0.5 + (y[i - 1] + y[i + 1]) * 0.25;
      y = s;
    }
    let worst = 0;
    for (let i = 0; i < n; i++) {
      if (y[i] >= need[i]) continue;
      worst = Math.max(worst, need[i] - y[i]);
      const lift = need[i] - y[i] + 1;
      for (let k = -14; k <= 14; k++) if (i + k >= 0 && i + k < n) y[i + k] += lift * 0.2 * (1 + Math.cos((Math.PI * k) / 15));
    }
    if (worst < 1) break;
  }
  return y;
}

const arches = places.arches;

function pinFor([x, y, z, yaw, half, tall]) {
  return { x, z, base: y, y: y + tall * 0.47, reach: 520, hold: 70, nx: Math.cos(yaw), nz: Math.sin(yaw), half, tall };
}

function archPoint([x, , z, yaw], side) {
  return [x - Math.sin(yaw) * side, z + Math.cos(yaw) * side, 'line'];
}

function curvePoint(p, i, u) {
  const n = p.length;
  const a = p[Math.max(0, i - 1)];
  const b = p[i];
  const c = p[Math.min(n - 1, i + 1)];
  const d = p[Math.min(n - 1, i + 2)];
  const u2 = u * u;
  const u3 = u2 * u;
  return [0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u3));
}

function evenly(p) {
  const fine = [p[0]];
  const at = [0];
  let total = 0;
  for (let i = 0; i + 1 < p.length; i++) {
    for (let k = 1; k <= 8; k++) {
      const q = curvePoint(p, i, k / 8);
      const last = fine[fine.length - 1];
      total += Math.hypot(q[0] - last[0], q[1] - last[1], q[2] - last[2]);
      fine.push(q);
      at.push(total);
    }
  }
  const n = Math.round(total / STEP);
  const points = [];
  let j = 0;
  for (let i = 0; i <= n; i++) {
    const s = (total * i) / n;
    while (j + 2 < at.length && at[j + 1] < s) j += 1;
    const u = clamp((s - at[j]) / Math.max(1e-6, at[j + 1] - at[j]), 0, 1);
    points.push([0, 1, 2].map((k) => fine[j][k] + (fine[j + 1][k] - fine[j][k]) * u));
  }
  return { points, step: total / n };
}

function build(c) {
  const pins = (c.arches || []).map((k) => pinFor(arches[k]));
  const via = c.via.map((v) => (v.arch !== undefined ? archPoint(arches[v.arch], v.side || 0) : [v[0] * 40, v[1] * 40]));
  const calm = fair(relax(trace(via), pins), pins, 45, 3000);
  const swung = limitCurve(fair(c.weave ? weaveLine(calm, c.weave) : calm, pins, 22, 1500), MIN_RADIUS);
  const line = fair(swung, pins, 14, 260).slice(7, -7);
  const y = profile(line, pins);
  let mx = 0;
  let mz = 0;
  for (const q of line) {
    mx += q[0] / line.length;
    mz += q[1] / line.length;
  }
  const sx = -WORLD * Math.round(mx / WORLD);
  const sz = -WORLD * Math.round(mz / WORLD);
  const even = evenly(line.map((q, i) => [q[0] + sx, y[i], q[1] + sz]));
  const t = { ...c, pins, step: even.step, line: even.points.map((q) => [q[0], q[2]]), y: even.points.map((q) => q[1]) };
  t.start = Math.round(LEAD / STEP);
  t.end = t.line.length - 1 - Math.round(TAIL / STEP);
  t.gates = placeGates(t);
  return t;
}

function sightline(t, i, j) {
  const [ax, az] = t.line[i];
  const [bx, bz] = t.line[j];
  const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 25);
  for (let k = 1; k < n; k++) {
    const f = k / n;
    if (terrainHeight(ax + (bx - ax) * f, az + (bz - az) * f) > t.y[i] + (t.y[j] - t.y[i]) * f) return false;
  }
  return true;
}

function nearest(t, x, z) {
  let best = Infinity;
  let at = 0;
  t.line.forEach((q, i) => {
    const d = Math.hypot(wrapDelta(q[0] - x), wrapDelta(q[1] - z));
    if (d < best) {
      best = d;
      at = i;
    }
  });
  return at;
}

function landmarks(t) {
  const marks = [];
  for (const pin of t.pins) {
    t.narrow = nearest(t, pin.x, pin.z);
    marks.push([t.narrow - 8, 1.6], [t.narrow + 8, 1.6]);
  }
  if (t.dam) marks.push([nearest(t, places.dam.x, places.dam.z) + 1, 2]);
  let top = 0;
  for (let i = t.start; i < t.end; i++) if (t.y[i] > t.y[top]) top = i;
  if (t.y[top] - t.y[t.start] > 300) marks.push([top, 1.2]);
  return marks;
}

function gateFits(t, i, r) {
  const [nx, nz] = sideways(t.line, i);
  for (let k = 0; k < 40; k++) {
    const a = (k / 40) * Math.PI * 2;
    const s = Math.cos(a) * (r + 3);
    if (solidAt(t.line[i][0] + nx * s, t.line[i][1] + nz * s) > t.y[i] + Math.sin(a) * (r + 3)) return false;
  }
  return true;
}

function placeGates(t) {
  const mean = (t.end - t.start) / GATES;
  const low = Math.ceil(mean * 0.62);
  const high = Math.floor(mean * 1.42);
  const marks = landmarks(t);
  const local = new Float64Array(t.line.length);
  for (let i = t.start; i <= t.end; i++) {
    const bend = 300 / radiusAt(t.line, i, 3);
    let c = bend * bend * 0.35;
    for (const [at, gain] of marks) c -= gain * Math.exp(-(((i - at) / 1.6) ** 2));
    if (t.narrow && Math.abs(i - t.narrow) < 6) c += 4;
    local[i] = c;
  }
  const cost = Array.from({ length: GATES }, () => new Float64Array(t.end + 1).fill(Infinity));
  const from = Array.from({ length: GATES }, () => new Int32Array(t.end + 1).fill(-1));
  for (let i = t.start + low; i <= t.start + high; i++) cost[0][i] = local[i];
  for (let g = 1; g < GATES; g++) {
    for (let i = t.start; i <= t.end; i++) {
      if (cost[g - 1][i] === Infinity) continue;
      for (let j = i + low; j <= Math.min(t.end, i + high); j++) {
        if (g === GATES - 1 && j !== t.end) continue;
        const spread = (j - i - mean) / mean;
        const c = cost[g - 1][i] + local[j] + spread * spread * 3 + (sightline(t, i, j) ? 0 : 0.9);
        if (c < cost[g][j]) {
          cost[g][j] = c;
          from[g][j] = i;
        }
      }
    }
  }
  const picks = [];
  for (let g = GATES - 1, i = t.end; g >= 0; g--) {
    picks.push(i);
    i = from[g][i];
  }
  return picks.reverse().map((i) => {
    const free = Math.min(room(t.line, i, 1, t.y[i]), room(t.line, i, -1, t.y[i]));
    let r = clamp(Math.round(free * 0.34), 42, 60);
    while (r > 42 && !gateFits(t, i, r)) r -= 1;
    return { i, r, fits: gateFits(t, i, r) };
  });
}

function describe(t) {
  const { line, y } = t;
  const n = line.length;
  const d = { name: t.name, km: ((n - 1) * STEP) / 1000, minR: Infinity, maxSlope: 0, minVertical: Infinity, below: Infinity, side: Infinity, canyonShare: 0, meanDepth: 0, turnShare: 0, y: [Math.round(Math.min(...y)), Math.round(Math.max(...y))] };
  for (let i = 0; i < n; i++) {
    const [x, z] = line[i];
    const [nx, nz] = sideways(line, i);
    const r = radiusAt(line, i);
    if (i > 1 && i < n - 2) d.minR = Math.min(d.minR, r);
    if (r < 480) d.turnShare += 1 / n;
    if (i > 0) d.maxSlope = Math.max(d.maxSlope, Math.abs(y[i] - y[i - 1]) / STEP);
    if (i > 2 && i < n - 3) d.minVertical = Math.min(d.minVertical, (9 * STEP * STEP) / Math.max(1e-6, Math.abs(y[i - 3] + y[i + 3] - 2 * y[i])));
    d.below = Math.min(d.below, y[i] - solidAt(x, z));
    d.side = Math.min(d.side, room(line, i, 1, y[i] + 12), room(line, i, -1, y[i] + 12));
    const rim = (sign) => Math.max(...[80, 160, 240, 320, 400, 480, 560].map((s) => solidAt(x + nx * s * sign, z + nz * s * sign)));
    const deep = Math.min(rim(1), rim(-1)) - y[i];
    d.meanDepth += clamp(deep, 0, 500) / n;
    if (deep > 60) d.canyonShare += 1 / n;
  }
  for (const key of ['minR', 'minVertical', 'below', 'side', 'meanDepth']) d[key] = Math.round(d[key]);
  for (const key of ['maxSlope', 'canyonShare', 'turnShare']) d[key] = +d[key].toFixed(2);
  return d;
}

function score(t, d) {
  const km = ((t.end - t.start) * STEP) / 1000;
  const seen = t.gates.filter((g, k) => k > 0 && sightline(t, t.gates[k - 1].i, g.i)).length;
  let value = d.canyonShare * 100 + Math.min(d.meanDepth, 320) / 5 + Math.min(d.turnShare, 0.3) * 150 + Math.min(d.y[1] - d.y[0], 1000) / 25;
  value += (t.pins.length ? 18 : 0) + (t.dam ? 18 : 0) + (seen / (GATES - 1)) * 20;
  value -= Math.max(0, km - 19, 15 - km) * 25;
  if (d.minR < 255) value -= (255 - d.minR) * 0.8;
  if (d.side < 45 && !t.pins.length) value -= 40;
  if (t.gates.some((g) => !g.fits)) value -= 60;
  return +value.toFixed(1);
}

function reportArch(t) {
  for (const pin of t.pins) {
    const i = nearest(t, pin.x, pin.z);
    const q = t.line[i];
    const b = t.line[i + 1];
    const off = wrapDelta(q[0] - pin.x) * pin.nx + wrapDelta(q[1] - pin.z) * pin.nz;
    const heading = ((b[0] - q[0]) * -pin.nz + (b[1] - q[1]) * pin.nx) / STEP;
    console.log('  arch at', i, 'off centre', off.toFixed(1), 'heading', heading.toFixed(3), 'above its base', (t.y[i] - pin.base).toFixed(1), 'opening', pin.tall);
  }
}

function pack(t) {
  const points = [];
  let last = [0, 0, 0];
  t.line.forEach((q, i) => {
    const now = [q[0], t.y[i], q[1]].map((v) => Math.round(v * 10));
    points.push(now[0] - last[0], now[1] - last[1], now[2] - last[2]);
    last = now;
  });
  return `  { id: '${t.id}', name: '${t.name}', step: ${t.step.toFixed(4)}, start: ${t.start}, narrow: ${t.narrow || 0}, gates: [${t.gates.map((g) => `[${g.i}, ${g.r}]`).join(', ')}], points: [${points.join(', ')}] },`;
}

const candidates = [
  {
    id: 'red',
    name: 'Red canyon',
    arches: [0],
    weave: [{ from: 0.72, to: 0.93, length: 1200, amp: 110 }],
    via: [[88, 462], [108, 482], [150, 489], [203, 445], [186, 398], { arch: 0, side: 1700 }, { arch: 0 }, { arch: 0, side: -1700 }, [318, 450], [286, 390], [270, 350], [318, 310], [308, 262], [288, 232]],
  },
  {
    id: 'dam',
    name: 'Dam run',
    dam: true,
    weave: [{ from: 0.66, to: 0.94, length: 1500, amp: 170 }],
    via: [[1012, 732], [1040, 745], [1061, 803], [1022, 850], [1032, 880], [1075, 900], [1130, 888], [1185, 870], [1230, 868], [1300, 860]],
  },
  {
    id: 'river',
    name: 'River canyon',
    weave: [{ from: 0.2, to: 0.33, length: 1200, amp: 90 }, { from: 0.42, to: 0.53, length: 1100, amp: 85 }, { from: 0.64, to: 0.8, length: 1150, amp: 85 }],
    via: [[905, 95], [950, 120], [1000, 155], [925, 205], [893, 240], [900, 275], [935, 303], [940, 350], [900, 385], [850, 395]],
  },
  {
    id: 'gorge',
    name: 'Storm gorge',
    weave: [{ from: 0.3, to: 0.56, length: 1200, amp: 115 }, { from: 0.68, to: 0.8, length: 1150, amp: 110 }],
    via: [[612, -28], [575, 50], [533, 95], [585, 165], [640, 215], [590, 290], [645, 366]],
  },
  {
    id: 'falls',
    name: 'Seven falls',
    weave: [{ from: 0.3, to: 0.42, length: 1300, amp: 110 }],
    via: [[250, 780], [262, 822], [200, 858], [230, 890], [285, 870], [325, 940], [400, 975], [420, 1010], [425, 1045]],
  },
  {
    id: 'pass',
    name: 'High pass',
    via: [[580, 45], [535, 100], [560, 110], [600, 118], [655, 145], [705, 205], [722, 250], [755, 330], [735, 385]],
  },
];

const survey = process.argv[2] === 'survey';
const wanted = survey && process.argv[3] ? process.argv[3].split(',') : null;
const built = [];
for (const c of candidates) {
  if (wanted && !wanted.includes(c.id)) continue;
  const t = build(c);
  const d = describe(t);
  t.score = score(t, d);
  built.push(t);
  console.log(t.score, 'race km', (((t.end - t.start) * STEP) / 1000).toFixed(1), JSON.stringify(d));
  console.log('  gates', t.gates.map((g) => `${g.i}:${g.r}${g.fits ? '' : '!'}`).join(' '));
  reportArch(t);
}

if (!survey) {
  const best = [...built].sort((a, b) => b.score - a.score).slice(0, 3);
  const body = `import * as THREE from 'three';\n\nconst BAKED = [\n${best.map(pack).join('\n')}\n];\n`;
  const file = path.join(root, 'app/components/raceTrack.js');
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const mark = old.indexOf('];\n');
  fs.writeFileSync(file, body + (mark >= 0 ? old.slice(mark + 3) : ''));
  console.log('baked', best.map((t) => t.name).join(', '));
}
