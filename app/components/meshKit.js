import { BufferAttribute, BufferGeometry, Color, Euler, Matrix4, Quaternion, ShapeUtils, Vector3 } from 'three';

const TAU = Math.PI * 2;

function smoothNormals(m) {
  const { p, i } = m;
  const n = new Float64Array(p.length);
  for (let t = 0; t < i.length; t += 3) {
    const a = i[t] * 3, b = i[t + 1] * 3, c = i[t + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const k of [a, b, c]) { n[k] += x; n[k + 1] += y; n[k + 2] += z; }
  }
  if (m.weld) for (const [a, b] of m.weld) {
    for (let k = 0; k < 3; k++) { const s = n[a * 3 + k] + n[b * 3 + k]; n[a * 3 + k] = s; n[b * 3 + k] = s; }
  }
  for (let k = 0; k < n.length; k += 3) {
    const l = Math.hypot(n[k], n[k + 1], n[k + 2]) || 1;
    n[k] /= l; n[k + 1] /= l; n[k + 2] /= l;
  }
  m.n = n;
  return m;
}

export function box(w, h, d, b = 0.004, top = null) {
  const m = { p: [], i: [] };
  b = Math.min(b, w * 0.49, h * 0.49, d * 0.49);
  const id = (sx, sy, sz, a) => ((sx > 0 ? 4 : 0) + (sy > 0 ? 2 : 0) + (sz > 0 ? 1 : 0)) * 3 + a;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) for (let a = 0; a < 3; a++) {
    let x = sx * (w / 2 - (a === 0 ? 0 : b));
    const y = sy * (h / 2 - (a === 1 ? 0 : b));
    let z = sz * (d / 2 - (a === 2 ? 0 : b));
    if (top) {
      const t = y / h + 0.5;
      x = x * (1 + (top[0] - 1) * t) + (top[2] || 0) * t;
      z = z * (1 + (top[1] - 1) * t) + (top[3] || 0) * t;
    }
    m.p.push(x, y, z);
  }
  const tri = (a, b2, c) => {
    const P = m.p, A = a * 3, B = b2 * 3, C = c * 3;
    const ux = P[B] - P[A], uy = P[B + 1] - P[A + 1], uz = P[B + 2] - P[A + 2];
    const vx = P[C] - P[A], vy = P[C + 1] - P[A + 1], vz = P[C + 2] - P[A + 2];
    const cx = top ? (top[2] || 0) / 2 : 0, cz = top ? (top[3] || 0) / 2 : 0;
    const d2 = (uy * vz - uz * vy) * (P[A] + P[B] + P[C] - 3 * cx) + (uz * vx - ux * vz) * (P[A + 1] + P[B + 1] + P[C + 1]) + (ux * vy - uy * vx) * (P[A + 2] + P[B + 2] + P[C + 2] - 3 * cz);
    if (d2 >= 0) m.i.push(a, b2, c); else m.i.push(a, c, b2);
  };
  const quad = (a, b2, c, e) => { tri(a, b2, c); tri(a, c, e); };
  for (const s of [-1, 1]) {
    quad(id(s, -1, -1, 0), id(s, 1, -1, 0), id(s, 1, 1, 0), id(s, -1, 1, 0));
    quad(id(-1, s, -1, 1), id(1, s, -1, 1), id(1, s, 1, 1), id(-1, s, 1, 1));
    quad(id(-1, -1, s, 2), id(1, -1, s, 2), id(1, 1, s, 2), id(-1, 1, s, 2));
    for (const t of [-1, 1]) {
      quad(id(s, t, -1, 0), id(s, t, 1, 0), id(s, t, 1, 1), id(s, t, -1, 1));
      quad(id(s, -1, t, 0), id(s, 1, t, 0), id(s, 1, t, 2), id(s, -1, t, 2));
      quad(id(-1, s, t, 1), id(1, s, t, 1), id(1, s, t, 2), id(-1, s, t, 2));
      for (const r of [-1, 1]) tri(id(s, t, r, 0), id(s, t, r, 1), id(s, t, r, 2));
    }
  }
  return smoothNormals(m);
}

export function slab(w, h, d) {
  const m = { p: [], n: [], i: [] };
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) {
    const base = m.p.length / 3, u = (a + 1) % 3, v = (a + 2) % 3, e = [w / 2, h / 2, d / 2];
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const q = [0, 0, 0], n = [0, 0, 0];
      q[a] = s * e[a]; q[u] = x * e[u]; q[v] = y * e[v]; n[a] = s;
      m.p.push(...q); m.n.push(...n);
    }
    if (s > 0) m.i.push(base, base + 1, base + 2, base, base + 2, base + 3); else m.i.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }
  return m;
}

export function open(m, axis, sign, band) {
  let e = -1e9;
  for (let k = axis; k < m.p.length; k += 3) e = Math.max(e, m.p[k] * sign);
  const i = [];
  for (let k = 0; k < m.i.length; k += 3) {
    let all = true;
    for (let j = 0; j < 3; j++) if (m.p[m.i[k + j] * 3 + axis] * sign < e - band * 1.05) all = false;
    if (!all) i.push(m.i[k], m.i[k + 1], m.i[k + 2]);
  }
  const p = m.p.slice();
  for (let k = axis; k < p.length; k += 3) if (p[k] * sign >= e - band * 1.05) p[k] = (e + band * 0.6) * sign;
  return { ...m, p, i };
}

function ccw(pts) {
  let a = 0;
  for (let k = 0; k < pts.length; k++) { const q = pts[(k + 1) % pts.length]; a += pts[k][0] * q[1] - q[0] * pts[k][1]; }
  return a < 0 ? pts.slice().reverse() : pts;
}

function chamfer(pts, c) {
  if (!c) return pts;
  const out = [];
  const n = pts.length;
  for (let k = 0; k < n; k++) {
    const a = pts[(k + n - 1) % n], b = pts[k], d = pts[(k + 1) % n];
    const cc = b[2] === undefined ? c : b[2];
    const la = Math.hypot(a[0] - b[0], a[1] - b[1]), ld = Math.hypot(d[0] - b[0], d[1] - b[1]);
    const dot = ((a[0] - b[0]) * (d[0] - b[0]) + (a[1] - b[1]) * (d[1] - b[1])) / (la * ld || 1);
    if (dot < -0.9 || cc <= 0) { out.push([b[0], b[1]]); continue; }
    const ca = Math.min(cc, la * 0.45), cd = Math.min(cc, ld * 0.45);
    out.push([b[0] + (a[0] - b[0]) / la * ca, b[1] + (a[1] - b[1]) / la * ca]);
    out.push([b[0] + (d[0] - b[0]) / ld * cd, b[1] + (d[1] - b[1]) / ld * cd]);
  }
  return out;
}

function inset(pts, d) {
  const n = pts.length;
  return pts.map((b, k) => {
    const a = pts[(k + n - 1) % n], c = pts[(k + 1) % n];
    const l1 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, l2 = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
    const n1 = [-(b[1] - a[1]) / l1, (b[0] - a[0]) / l1], n2 = [-(c[1] - b[1]) / l2, (c[0] - b[0]) / l2];
    const s = Math.max(0.35, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return [b[0] + (n1[0] + n2[0]) / s * d, b[1] + (n1[1] + n2[1]) / s * d];
  });
}

export function extrude(points, depth, bevel = 0.003, corner = 0) {
  const ring = chamfer(ccw(points), corner);
  const n = ring.length;
  bevel = Math.min(bevel, depth * 0.45);
  const small = inset(ring, bevel);
  const m = { p: [], i: [] };
  const h = depth / 2;
  for (const [r, z] of [[small, -h], [ring, -h + bevel], [ring, h - bevel], [small, h]]) for (const q of r) m.p.push(q[0], q[1], z);
  for (let r = 0; r < 3; r++) for (let k = 0; k < n; k++) {
    const a = r * n + k, b = r * n + (k + 1) % n;
    m.i.push(a, b, b + n, a, b + n, a + n);
  }
  const tris = ShapeUtils.triangulateShape(small.map((q) => new Vector3(q[0], q[1], 0)), []);
  for (const [a, b, c] of tris) { m.i.push(a, c, b); m.i.push(a + 3 * n, b + 3 * n, c + 3 * n); }
  return smoothNormals(m);
}

const SIDE = new Matrix4().set(0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1);

export function side(points, width, bevel, corner) {
  return transform(extrude(points, width, bevel, corner), SIDE);
}

export function frame(outer, inner, depth, bevel = 0.0015) {
  const O = ccw(outer), I = ccw(inner), n = O.length, h = depth / 2;
  const Os = inset(O, bevel), Is = inset(I, -bevel);
  const loops = [[Os, -h], [O, -h + bevel], [O, h - bevel], [Os, h], [Is, h], [I, h - bevel], [I, -h + bevel], [Is, -h]];
  const m = { p: [], i: [] };
  for (const [r, z] of loops) for (const q of r) m.p.push(q[0], q[1], z);
  for (let r = 0; r < 8; r++) for (let k = 0; k < n; k++) {
    const r2 = (r + 1) % 8;
    const a = r * n + k, b = r * n + (k + 1) % n, c = r2 * n + (k + 1) % n, d = r2 * n + k;
    m.i.push(a, b, c, a, c, d);
  }
  return smoothNormals(m);
}

export function sideFrame(outer, inner, width, bevel) {
  return transform(frame(outer, inner, width, bevel), SIDE);
}

export function roundRect(w, h, r, n = 3, cx = 0, cy = 0) {
  const out = [];
  for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let k = 0; k <= n; k++) {
    const a = (a0 + k / n) * Math.PI / 2;
    out.push([cx + sx * (w / 2 - r) + Math.cos(a) * r, cy + sy * (h / 2 - r) + Math.sin(a) * r]);
  }
  return out;
}

export function lathe(profile, segs = 12, start = 0) {
  const m = { p: [], i: [], n: [], t: [] };
  const N = profile.length;
  const nr = [];
  for (let k = 0; k < N - 1; k++) {
    const dz = profile[k + 1][0] - profile[k][0], dr = profile[k + 1][1] - profile[k][1], l = Math.hypot(dz, dr) || 1;
    nr.push([-dr / l, dz / l]);
  }
  let v = 0;
  const ring = (z, r, nz, nn, vv) => {
    const base = m.p.length / 3;
    for (let s = 0; s <= segs; s++) {
      const a = start + s / segs * TAU, c = Math.cos(a), q = Math.sin(a);
      m.p.push(c * r, q * r, z); m.n.push(c * nn, q * nn, nz); m.t.push(a * Math.max(r, 0.004), vv);
    }
    return base;
  };
  for (let k = 0; k < N - 1; k++) {
    const [z0, r0] = profile[k], [z1, r1] = profile[k + 1];
    const c = nr[k];
    const join = (o) => {
      if (!o || o[0] * c[0] + o[1] * c[1] < 0.8) return c;
      const l = Math.hypot(o[0] + c[0], o[1] + c[1]); return [(o[0] + c[0]) / l, (o[1] + c[1]) / l];
    };
    const na = join(nr[k - 1]), nb = join(nr[k + 1]);
    const len = Math.hypot(z1 - z0, r1 - r0);
    const a = ring(z0, r0, na[0], na[1], v), b = ring(z1, r1, nb[0], nb[1], v + len);
    v += len;
    for (let s = 0; s < segs; s++) {
      if (r0 > 1e-6) m.i.push(a + s, a + s + 1, b + s + 1);
      if (r1 > 1e-6) m.i.push(a + s, b + s + 1, b + s);
    }
  }
  return m;
}

export function rod(z0, z1, r, segs = 10, c = 0.0012) {
  c = Math.min(c, r * 0.5);
  return lathe([[z0, 0], [z0, r - c], [z0 + c, r], [z1 - c, r], [z1, r - c], [z1, 0]], segs);
}

export function loft(rings, segs = 12, capA = true, capB = true) {
  const m = { p: [], i: [], t: [], weld: [] };
  const rad = rings.reduce((s, r) => s + (r.rx + r.rz) / 2, 0) / rings.length;
  for (const r of rings) {
    const e = 2 / (r.e || 2);
    for (let s = 0; s <= segs; s++) {
      const a = s / segs * TAU + Math.PI, c = Math.cos(a), q = Math.sin(a);
      const x = Math.sign(q) * Math.pow(Math.abs(q), e) * r.rx, z = Math.sign(c) * Math.pow(Math.abs(c), e) * r.rz;
      const sk = r.f ? r.f(a) : 1;
      m.p.push((r.x || 0) + x * sk, r.y + (r.ty || 0) * z, (r.z || 0) + z * sk);
      m.t.push(a * rad, r.y);
    }
  }
  const w = segs + 1;
  const up = rings[rings.length - 1].y >= rings[0].y;
  const push = (a, b, c) => (up ? m.i.push(a, b, c) : m.i.push(a, c, b));
  for (let r = 0; r < rings.length - 1; r++) for (let s = 0; s < segs; s++) {
    const a = r * w + s;
    push(a, a + 1, a + w + 1); push(a, a + w + 1, a + w);
  }
  for (let r = 0; r < rings.length; r++) m.weld.push([r * w, r * w + segs]);
  const cap = (r, flip) => {
    const R = rings[r], base = m.p.length / 3;
    m.p.push(R.x || 0, R.y, R.z || 0); m.t.push(0, R.y);
    for (let s = 0; s < segs; s++) { const a = r * w + s; if (flip) push(base, a + 1, a); else push(base, a, a + 1); }
  };
  if (capA) cap(0, true);
  if (capB) cap(rings.length - 1, false);
  return smoothNormals(m);
}

export function ball(rx, ry, rz, segs = 10, rows = 6) {
  const rings = [];
  for (let k = 0; k <= rows; k++) {
    const a = (0.04 + 0.92 * k / rows) * Math.PI;
    rings.push({ y: -Math.cos(a) * ry, rx: Math.sin(a) * rx, rz: Math.sin(a) * rz });
  }
  return loft(rings, segs);
}

export function tube(points, radius, segs = 6, opt = {}) {
  const m = { p: [], i: [], t: [], weld: [] };
  const P = points.map((q) => new Vector3(q[0], q[1], q[2]));
  const n = P.length;
  const T = P.map((q, k) => new Vector3().subVectors(P[Math.min(n - 1, k + 1)], P[Math.max(0, k - 1)]).normalize());
  let u = new Vector3(...(opt.up || [0, 1, 0]));
  let len = 0;
  const flat = opt.flat || 1;
  for (let k = 0; k < n; k++) {
    if (k) len += P[k].distanceTo(P[k - 1]);
    u = u.clone().addScaledVector(T[k], -u.dot(T[k])).normalize();
    const v = new Vector3().crossVectors(T[k], u);
    const r = Array.isArray(radius) ? radius[k] : radius;
    for (let s = 0; s <= segs; s++) {
      const a = (s + (opt.turn || 0)) / segs * TAU, c = Math.cos(a) * r * flat, q = Math.sin(a) * r;
      m.p.push(P[k].x + u.x * c + v.x * q, P[k].y + u.y * c + v.y * q, P[k].z + u.z * c + v.z * q);
      m.t.push(a * r, len);
    }
    m.weld.push([k * (segs + 1), k * (segs + 1) + segs]);
  }
  const w = segs + 1;
  for (let k = 0; k < n - 1; k++) for (let s = 0; s < segs; s++) {
    const a = k * w + s;
    m.i.push(a, a + 1, a + w + 1, a, a + w + 1, a + w);
  }
  for (const [k, f] of [[0, 1], [n - 1, 0]]) {
    const base = m.p.length / 3, r = Array.isArray(radius) ? radius[k] : radius;
    const o = opt.dome ? r * (f ? -0.6 : 0.6) : 0;
    m.p.push(P[k].x + T[k].x * o, P[k].y + T[k].y * o, P[k].z + T[k].z * o); m.t.push(0, 0);
    for (let s = 0; s < segs; s++) { const a = k * w + s; if (f) m.i.push(base, a + 1, a); else m.i.push(base, a, a + 1); }
  }
  return smoothNormals(m);
}

export function shell(rx, rz, a0, a1, y0, y1, thick, segs = 10, opt = {}) {
  const m = { p: [], i: [] };
  const b = Math.min(thick * 0.45, opt.bevel || 0.004);
  const loop = [[b, 0], [thick - b, 0], [thick, b], [thick, -b], [thick - b, 0], [b, 0], [0, -b], [0, b]];
  const L = loop.length;
  for (let s = 0; s <= segs; s++) {
    const t = s / segs, a = a0 + (a1 - a0) * t;
    const c = Math.sin(a), q = Math.cos(a);
    const lo = typeof y0 === 'function' ? y0(a, t) : y0, hi = typeof y1 === 'function' ? y1(a, t) : y1;
    for (let k = 0; k < L; k++) {
      const top = k >= 3 && k <= 6;
      const y = (top ? hi : lo) + loop[k][1], tilt = (opt.tilt || 0) * (top ? 1 : 0);
      m.p.push(c * (rx + loop[k][0] + tilt), y, q * (rz + loop[k][0] + tilt));
    }
  }
  const f = a1 > a0;
  for (let s = 0; s < segs; s++) for (let k = 0; k < L; k++) {
    const a = s * L + k, d = s * L + (k + 1) % L;
    if (f) m.i.push(a, a + L, d + L, a, d + L, d); else m.i.push(a, d + L, a + L, a, d, d + L);
  }
  for (const [o, g] of [[0, 0], [segs * L, 1]]) for (let k = 1; k < L - 1; k++) {
    if ((g === 1) === f) m.i.push(o, o + k + 1, o + k); else m.i.push(o, o + k, o + k + 1);
  }
  return smoothNormals(m);
}

export function transform(m, M) {
  const v = new Vector3(), e = M.elements, p = [], n = [];
  const inv = new Matrix4().copy(M).invert().transpose().elements;
  for (let k = 0; k < m.p.length; k += 3) {
    v.set(m.p[k], m.p[k + 1], m.p[k + 2]).applyMatrix4(M); p.push(v.x, v.y, v.z);
    const x = m.n[k], y = m.n[k + 1], z = m.n[k + 2];
    const a = inv[0] * x + inv[4] * y + inv[8] * z, b = inv[1] * x + inv[5] * y + inv[9] * z, c = inv[2] * x + inv[6] * y + inv[10] * z;
    const l = Math.hypot(a, b, c) || 1; n.push(a / l, b / l, c / l);
  }
  const det = e[0] * (e[5] * e[10] - e[6] * e[9]) - e[4] * (e[1] * e[10] - e[2] * e[9]) + e[8] * (e[1] * e[6] - e[2] * e[5]);
  let i = m.i;
  if (det < 0) { i = i.slice(); for (let k = 0; k < i.length; k += 3) { const t = i[k + 1]; i[k + 1] = i[k + 2]; i[k + 2] = t; } }
  return { p, n, i, t: m.t };
}

export function xf(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  return new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz)), new Vector3(sx, sy, sz));
}

export function paint(hex, rough, metal = 0, a = 0, b = 0, c = 0) {
  const k = new Color(hex);
  return { c: [k.r, k.g, k.b], rough, s: [a, b, c, metal] };
}

export class Kit {
  constructor() { this.p = []; this.n = []; this.t = []; this.c = []; this.s = []; this.o = []; this.i = []; this.a = []; this.base = null; this.mirror = false; this.part = 0; }

  add(m, where, mat, part = this.part) {
    let M = where instanceof Matrix4 ? where : xf(...(where || []));
    if (this.base) M = new Matrix4().multiplyMatrices(this.base, M);
    if (this.mirror) M = new Matrix4().makeScale(-1, 1, 1).multiply(M);
    const q = transform(m, M);
    const map = new Map();
    const put = (v, ax) => {
      const key = v * 4 + ax;
      let id = map.get(key);
      if (id !== undefined) return id;
      id = this.p.length / 3;
      map.set(key, id);
      const x = q.p[v * 3], y = q.p[v * 3 + 1], z = q.p[v * 3 + 2];
      this.p.push(x, y, z); this.n.push(q.n[v * 3], q.n[v * 3 + 1], q.n[v * 3 + 2]);
      if (ax === 3) this.t.push(q.t[v * 2], q.t[v * 2 + 1]);
      else if (ax === 0) this.t.push(z, y); else if (ax === 1) this.t.push(z, x); else this.t.push(x, y);
      this.c.push(mat.c[0], mat.c[1], mat.c[2], mat.rough); this.s.push(...mat.s); this.o.push(part); this.a.push(1);
      return id;
    };
    for (let k = 0; k < q.i.length; k += 3) {
      let ax = 3;
      if (!q.t) {
        const a = q.i[k] * 3, b = q.i[k + 1] * 3, c = q.i[k + 2] * 3, P = q.p;
        const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
        const nx = Math.abs(uy * vz - uz * vy), ny = Math.abs(uz * vx - ux * vz), nz = Math.abs(ux * vy - uy * vx);
        ax = nx >= ny && nx >= nz ? 0 : ny >= nz ? 1 : 2;
      }
      this.i.push(put(q.i[k], ax), put(q.i[k + 1], ax), put(q.i[k + 2], ax));
    }
    return this;
  }

  bake(rest, cell, steps, strength) {
    const n = this.p.length / 3, W = new Float32Array(n * 3);
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let v = 0; v < n; v++) for (let k = 0; k < 3; k++) {
      const q = this.p[v * 3 + k] + (rest ? rest[this.o[v]][k] : 0);
      W[v * 3 + k] = q; if (q < lo[k]) lo[k] = q; if (q > hi[k]) hi[k] = q;
    }
    const pad = cell * (steps + 3);
    const dim = [0, 1, 2].map((k) => Math.ceil((hi[k] - lo[k] + pad * 2) / cell) + 1);
    const grid = new Uint8Array(dim[0] * dim[1] * dim[2]);
    const at = (x, y, z) => Math.floor((x - lo[0] + pad) / cell) + dim[0] * (Math.floor((y - lo[1] + pad) / cell) + dim[1] * Math.floor((z - lo[2] + pad) / cell));
    for (let t = 0; t < this.i.length; t += 3) {
      const a = this.i[t] * 3, b = this.i[t + 1] * 3, c = this.i[t + 2] * 3;
      const l1 = Math.hypot(W[b] - W[a], W[b + 1] - W[a + 1], W[b + 2] - W[a + 2]), l2 = Math.hypot(W[c] - W[a], W[c + 1] - W[a + 1], W[c + 2] - W[a + 2]);
      const nu = Math.min(80, Math.ceil(l1 / cell * 1.3) + 1), nv = Math.min(80, Math.ceil(l2 / cell * 1.3) + 1);
      for (let u = 0; u <= nu; u++) for (let v = 0; v <= nv; v++) {
        const f = u / nu, g = v / nv; if (f + g > 1.0001) continue;
        grid[at(W[a] + (W[b] - W[a]) * f + (W[c] - W[a]) * g, W[a + 1] + (W[b + 1] - W[a + 1]) * f + (W[c + 1] - W[a + 1]) * g, W[a + 2] + (W[b + 2] - W[a + 2]) * f + (W[c + 2] - W[a + 2]) * g)] = 1;
      }
    }
    const dirs = [];
    for (let k = 0; k < 26; k++) { const y = 1 - (k + 0.5) / 13, r = Math.sqrt(1 - y * y), a = k * 2.399963; dirs.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
    for (let v = 0; v < n; v++) {
      const nx = this.n[v * 3], ny = this.n[v * 3 + 1], nz = this.n[v * 3 + 2];
      const x = W[v * 3] + nx * cell * 1.7, y = W[v * 3 + 1] + ny * cell * 1.7, z = W[v * 3 + 2] + nz * cell * 1.7;
      let occ = 0, tot = 0;
      for (const d of dirs) {
        const w = d[0] * nx + d[1] * ny + d[2] * nz;
        if (w < 0.15) continue;
        tot += w;
        for (let s = 0; s <= steps; s++) if (grid[at(x + d[0] * s * cell, y + d[1] * s * cell, z + d[2] * s * cell)]) { occ += w * (1 - s / (steps + 2)); break; }
      }
      const ao = 1 - strength * Math.pow(occ / tot, 0.8);
      for (let k = 0; k < 3; k++) this.c[v * 4 + k] *= ao;
      this.a[v] = ao;
    }
    return this;
  }

  geometry(target = new BufferGeometry(), parts = false) {
    const half = (src) => { const a = new Uint16Array(src.length); for (let k = 0; k < a.length; k++) a[k] = Math.max(0, Math.min(1, src[k])) * 65535; return a; };
    const byte = (src) => { const a = new Uint8Array(src.length); for (let k = 0; k < a.length; k++) a[k] = Math.max(0, Math.min(1, src[k])) * 255; return a; };
    const nor = new Int16Array(this.n.length);
    for (let k = 0; k < nor.length; k++) nor[k] = this.n[k] * 32767;
    target.setAttribute('position', new BufferAttribute(new Float32Array(this.p), 3));
    target.setAttribute('normal', new BufferAttribute(nor, 3, true));
    target.setAttribute('uv', new BufferAttribute(new Float32Array(this.t), 2));
    target.setAttribute('aTone', new BufferAttribute(half(this.c), 4, true));
    target.setAttribute('aSurf', new BufferAttribute(byte(this.s), 4, true));
    if (!parts) target.setAttribute('aOcc', new BufferAttribute(byte(this.a), 1, true));
    if (parts) target.setAttribute('aPart', new BufferAttribute(new Float32Array(this.o), 1));
    target.setIndex(new BufferAttribute(this.p.length / 3 > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1));
    return target;
  }

  get triangles() { return this.i.length / 3; }
}

export function tileNoise(size, cells, seed) {
  let s = seed >>> 0 || 1;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const g = new Float32Array(cells * cells);
  for (let k = 0; k < g.length; k++) g[k] = rnd();
  const out = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = x / size * cells, v = y / size * cells;
    const i = Math.floor(u), j = Math.floor(v);
    let f = u - i, h = v - j;
    f = f * f * (3 - 2 * f); h = h * h * (3 - 2 * h);
    const a = g[(j % cells) * cells + i % cells], b = g[(j % cells) * cells + (i + 1) % cells];
    const c = g[((j + 1) % cells) * cells + i % cells], d = g[((j + 1) % cells) * cells + (i + 1) % cells];
    out[y * size + x] = a + (b - a) * f + (c - a + (a - b - c + d) * f) * h;
  }
  return out;
}
