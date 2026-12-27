import { toWorld } from './baseLayout.js';
import { FIELD, onSurface, planGround } from './infantryLayout.js';
import { terrainHeight } from './terrain.js';

const CELL = 2;
const W = Math.ceil((FIELD.u1 - FIELD.u0) / CELL);
const H = Math.ceil((FIELD.v1 - FIELD.v0) / CELL);
const HASH = 16;
const HW = Math.ceil((FIELD.u1 - FIELD.u0 + 160) / HASH);
const HH = Math.ceil((FIELD.v1 - FIELD.v0 + 160) / HASH);
const HU = FIELD.u0 - 80;
const HV = FIELD.v0 - 80;
const STEP = 0.5;

export const nav = { ready: false, solids: [], props: [], covers: [], cells: [], blocked: null, cost: null, hard: null };
const at = { x: 0, z: 0 };
let stamp = 0;

export function buildNav() {
  const plan = planGround();
  nav.solids = plan.solids;
  nav.props = plan.props;
  nav.cells = Array.from({ length: HW * HH }, () => []);
  plan.solids.forEach((b) => {
    b.stamp = 0;
    toWorld(b.u, b.v, at);
    b.y = terrainHeight(at.x, at.z) + (onSurface(b.u, b.v) ? 0.36 : 0.05);
    const eu = Math.abs(b.c) * b.hw + Math.abs(b.s) * b.hd;
    const ev = Math.abs(b.s) * b.hw + Math.abs(b.c) * b.hd;
    for (let j = Math.max(0, Math.floor((b.v - ev - HV) / HASH)); j <= Math.min(HH - 1, Math.floor((b.v + ev - HV) / HASH)); j++) {
      for (let i = Math.max(0, Math.floor((b.u - eu - HU) / HASH)); i <= Math.min(HW - 1, Math.floor((b.u + eu - HU) / HASH)); i++) nav.cells[j * HW + i].push(b);
    }
  });
  nav.blocked = new Uint8Array(W * H);
  nav.hard = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const u = FIELD.u0 + (i + 0.5) * CELL;
      const v = FIELD.v0 + (j + 0.5) * CELL;
      if (solidNear(u, v, 0.55)) nav.blocked[j * W + i] = 1;
      if (onSurface(u, v)) nav.hard[j * W + i] = 1;
    }
  }
  nav.covers = plan.covers.filter((c) => c.u > FIELD.u0 && c.u < FIELD.u1 && c.v > FIELD.v0 && c.v < FIELD.v1 && !solidNear(c.u, c.v, 0.34));
  nav.ready = true;
  return nav;
}

function cellAt(u, v) {
  const i = Math.floor((u - HU) / HASH);
  const j = Math.floor((v - HV) / HASH);
  return i < 0 || j < 0 || i >= HW || j >= HH ? null : nav.cells[j * HW + i];
}

function solidNear(u, v, reach) {
  for (let oj = -1; oj <= 1; oj++) {
    for (let oi = -1; oi <= 1; oi++) {
      const cell = cellAt(u + oi * reach, v + oj * reach);
      if (!cell) continue;
      for (const b of cell) {
        if (b.h < STEP) continue;
        const du = u - b.u;
        const dv = v - b.v;
        const a = Math.max(Math.abs(du * b.c - dv * b.s) - b.hw, 0);
        const d = Math.max(Math.abs(du * b.s + dv * b.c) - b.hd, 0);
        if (a * a + d * d < reach * reach) return true;
      }
    }
  }
  return false;
}

export function isHard(u, v) {
  const i = Math.floor((u - FIELD.u0) / CELL);
  const j = Math.floor((v - FIELD.v0) / CELL);
  return i >= 0 && j >= 0 && i < W && j < H && nav.hard[j * W + i] === 1;
}

export function groundAt(u, v) {
  toWorld(u, v, at);
  return terrainHeight(at.x, at.z) + (isHard(u, v) ? 0.37 : 0.02);
}

export function floorAt(u, v, y, radius = 0.25) {
  let top = groundAt(u, v);
  const cell = cellAt(u, v);
  if (cell) {
    for (const b of cell) {
      const roof = b.y + b.h;
      if (roof <= top || roof > y + STEP) continue;
      const du = u - b.u;
      const dv = v - b.v;
      if (Math.abs(du * b.c - dv * b.s) < b.hw + radius && Math.abs(du * b.s + dv * b.c) < b.hd + radius) top = roof;
    }
  }
  return top;
}

export function pushOut(p, radius, y, height = 1.7) {
  let hit = false;
  for (let pass = 0; pass < 2; pass++) {
    for (let k = 0; k < 4; k++) {
      const cell = cellAt(p.u + (k & 1 ? radius : -radius), p.v + (k & 2 ? radius : -radius));
      if (!cell) continue;
      for (const b of cell) {
        if (b.y + b.h <= y + STEP || b.y > y + height) continue;
        const du = p.u - b.u;
        const dv = p.v - b.v;
        const x = du * b.c - dv * b.s;
        const z = du * b.s + dv * b.c;
        const ox = Math.abs(x) - b.hw;
        const oz = Math.abs(z) - b.hd;
        if (ox >= radius || oz >= radius) continue;
        let mx = 0;
        let mz = 0;
        if (ox > 0 && oz > 0) {
          const d = Math.hypot(ox, oz);
          if (d >= radius) continue;
          const push = (radius - d) / Math.max(d, 1e-4);
          mx = Math.sign(x) * ox * push;
          mz = Math.sign(z) * oz * push;
        } else if (ox > oz) mx = Math.sign(x || 1) * (radius - ox);
        else mz = Math.sign(z || 1) * (radius - oz);
        p.u += mx * b.c + mz * b.s;
        p.v += -mx * b.s + mz * b.c;
        hit = true;
      }
    }
  }
  const pad = 2;
  p.u = Math.min(FIELD.u1 - pad, Math.max(FIELD.u0 + pad, p.u));
  p.v = Math.min(FIELD.v1 - pad, Math.max(FIELD.v0 + pad, p.v));
  return hit;
}

export const ray = { distance: 0, solid: null, ground: false, nu: 0, ny: 1, nv: 0 };

function hitBox(b, u, y, v, du, dy, dv, limit) {
  const ru = u - b.u;
  const rv = v - b.v;
  const px = ru * b.c - rv * b.s;
  const pz = ru * b.s + rv * b.c;
  const dx = du * b.c - dv * b.s;
  const dz = du * b.s + dv * b.c;
  let near = 0;
  let far = limit;
  let axis = 0;
  const slab = (p, d, lo, hi, id) => {
    if (Math.abs(d) < 1e-9) return p >= lo && p <= hi;
    let a = (lo - p) / d;
    let c = (hi - p) / d;
    if (a > c) [a, c] = [c, a];
    if (a > near) {
      near = a;
      axis = id;
    }
    far = Math.min(far, c);
    return near <= far;
  };
  if (!slab(px, dx, -b.hw, b.hw, 1) || !slab(pz, dz, -b.hd, b.hd, 2) || !slab(y, dy, b.y - 2, b.y + b.h, 3)) return -1;
  if (near > 0) {
    if (axis === 1) {
      const k = -Math.sign(dx);
      ray.nu = k * b.c;
      ray.nv = -k * b.s;
      ray.ny = 0;
    } else if (axis === 2) {
      const k = -Math.sign(dz);
      ray.nu = k * b.s;
      ray.nv = k * b.c;
      ray.ny = 0;
    } else {
      ray.nu = 0;
      ray.nv = 0;
      ray.ny = 1;
    }
  }
  return near;
}

export function castRay(u, y, v, du, dy, dv, reach, withGround = true) {
  stamp += 1;
  let best = reach;
  ray.solid = null;
  ray.ground = false;
  let nu = 0;
  let ny = 1;
  let nv = 0;
  let i = Math.floor((u - HU) / HASH);
  let j = Math.floor((v - HV) / HASH);
  const si = du > 0 ? 1 : -1;
  const sj = dv > 0 ? 1 : -1;
  const iu = Math.abs(du) > 1e-9 ? HASH / Math.abs(du) : Infinity;
  const iv = Math.abs(dv) > 1e-9 ? HASH / Math.abs(dv) : Infinity;
  let tu = Math.abs(du) > 1e-9 ? (HU + (i + (du > 0 ? 1 : 0)) * HASH - u) / du : Infinity;
  let tv = Math.abs(dv) > 1e-9 ? (HV + (j + (dv > 0 ? 1 : 0)) * HASH - v) / dv : Infinity;
  let t = 0;
  while (t < best && i >= 0 && j >= 0 && i < HW && j < HH) {
    for (const b of nav.cells[j * HW + i]) {
      if (b.stamp === stamp) continue;
      b.stamp = stamp;
      const d = hitBox(b, u, y, v, du, dy, dv, best);
      if (d >= 0 && d < best) {
        best = d;
        ray.solid = b;
        nu = ray.nu;
        ny = ray.ny;
        nv = ray.nv;
      }
    }
    if (tu < tv) {
      t = tu;
      tu += iu;
      i += si;
    } else {
      t = tv;
      tv += iv;
      j += sj;
    }
  }
  if (withGround && dy < 0.02) {
    let last = 0;
    for (let d = 3; d < best + 3; d += d < 40 ? 3 : 8) {
      const k = Math.min(d, best);
      const h = groundAt(u + du * k, v + dv * k);
      if (y + dy * k < h) {
        let lo = last;
        let hi = k;
        for (let n = 0; n < 7; n++) {
          const m = (lo + hi) / 2;
          if (y + dy * m < groundAt(u + du * m, v + dv * m)) hi = m;
          else lo = m;
        }
        best = hi;
        ray.solid = null;
        ray.ground = true;
        nu = 0;
        ny = 1;
        nv = 0;
        break;
      }
      if (k >= best) break;
      last = k;
    }
  }
  ray.distance = best;
  ray.nu = nu;
  ray.ny = ny;
  ray.nv = nv;
  return best;
}

export function clearLine(au, ay, av, bu, by, bv) {
  const du = bu - au;
  const dy = by - ay;
  const dv = bv - av;
  const d = Math.sqrt(du * du + dy * dy + dv * dv);
  if (d < 0.01) return true;
  return castRay(au, ay, av, du / d, dy / d, dv / d, d, false) >= d - 0.01;
}

const N = W * H;
const cost = new Float32Array(N);
const parent = new Int32Array(N);
const seen = new Uint32Array(N);
const done = new Uint32Array(N);
const heap = new Int32Array(N);
const rank = new Float32Array(N);
let size = 0;
let search = 0;

function pushHeap(k) {
  let i = size++;
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (rank[heap[p]] <= rank[k]) break;
    heap[i] = heap[p];
    i = p;
  }
  heap[i] = k;
}

function popHeap() {
  const top = heap[0];
  const k = heap[--size];
  let i = 0;
  while (true) {
    let c = i * 2 + 1;
    if (c >= size) break;
    if (c + 1 < size && rank[heap[c + 1]] < rank[heap[c]]) c += 1;
    if (rank[heap[c]] >= rank[k]) break;
    heap[i] = heap[c];
    i = c;
  }
  heap[i] = k;
  return top;
}

function openCell(u, v) {
  const ci = Math.floor((u - FIELD.u0) / CELL);
  const cj = Math.floor((v - FIELD.v0) / CELL);
  for (let r = 0; r < 7; r++) {
    let best = -1;
    let bestD = Infinity;
    for (let j = cj - r; j <= cj + r; j++) {
      for (let i = ci - r; i <= ci + r; i++) {
        if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || i < 0 || j < 0 || i >= W || j >= H || nav.blocked[j * W + i]) continue;
        const d = (FIELD.u0 + (i + 0.5) * CELL - u) ** 2 + (FIELD.v0 + (j + 0.5) * CELL - v) ** 2;
        if (d < bestD) {
          bestD = d;
          best = j * W + i;
        }
      }
    }
    if (best >= 0) return best;
  }
  return -1;
}

function walkable(au, av, bu, bv) {
  const d = Math.hypot(bu - au, bv - av);
  const n = Math.ceil(d / 0.8);
  for (let k = 1; k < n; k++) {
    const t = k / n;
    const i = Math.floor((au + (bu - au) * t - FIELD.u0) / CELL);
    const j = Math.floor((av + (bv - av) * t - FIELD.v0) / CELL);
    if (nav.blocked[j * W + i]) return false;
  }
  return true;
}

export function findPath(au, av, bu, bv, out, wander = 0) {
  out.length = 0;
  const start = openCell(au, av);
  const goal = openCell(bu, bv);
  if (start < 0 || goal < 0) return false;
  search += 1;
  size = 0;
  const gi = goal % W;
  const gj = (goal / W) | 0;
  const guess = (k) => {
    const dx = Math.abs((k % W) - gi);
    const dy = Math.abs(((k / W) | 0) - gj);
    return dx > dy ? dx + 0.414 * dy : dy + 0.414 * dx;
  };
  cost[start] = 0;
  parent[start] = -1;
  seen[start] = search;
  rank[start] = guess(start);
  pushHeap(start);
  let found = false;
  let steps = 0;
  while (size > 0 && steps++ < 26000) {
    const k = popHeap();
    if (done[k] === search) continue;
    done[k] = search;
    if (k === goal) {
      found = true;
      break;
    }
    const ki = k % W;
    const kj = (k / W) | 0;
    for (let oj = -1; oj <= 1; oj++) {
      for (let oi = -1; oi <= 1; oi++) {
        if (!oi && !oj) continue;
        const i = ki + oi;
        const j = kj + oj;
        if (i < 0 || j < 0 || i >= W || j >= H) continue;
        const n = j * W + i;
        if (nav.blocked[n] || done[n] === search) continue;
        if (oi && oj && (nav.blocked[kj * W + i] || nav.blocked[j * W + ki])) continue;
        const noise = wander ? wander * (((Math.imul(n ^ (wander * 7919), 2654435761) >>> 24) & 255) / 255) : 0;
        const c = cost[k] + (oi && oj ? 1.414 : 1) * (1 + noise);
        if (seen[n] === search && c >= cost[n]) continue;
        seen[n] = search;
        cost[n] = c;
        parent[n] = k;
        rank[n] = c + guess(n);
        pushHeap(n);
      }
    }
  }
  if (!found) return false;
  const raw = [];
  for (let k = goal; k !== -1; k = parent[k]) raw.push(k);
  raw.reverse();
  let cu = au;
  let cv = av;
  let i = 0;
  while (i < raw.length) {
    let j = Math.min(raw.length - 1, i + 14);
    while (j > i) {
      const k = raw[j];
      if (walkable(cu, cv, FIELD.u0 + ((k % W) + 0.5) * CELL, FIELD.v0 + (((k / W) | 0) + 0.5) * CELL)) break;
      j -= 1;
    }
    const k = raw[j];
    cu = FIELD.u0 + ((k % W) + 0.5) * CELL;
    cv = FIELD.v0 + (((k / W) | 0) + 0.5) * CELL;
    out.push(cu, cv);
    i = j + 1;
  }
  out.push(bu, bv);
  return true;
}

export function blockedAt(u, v) {
  const i = Math.floor((u - FIELD.u0) / CELL);
  const j = Math.floor((v - FIELD.v0) / CELL);
  return i < 0 || j < 0 || i >= W || j >= H || nav.blocked[j * W + i] === 1;
}
