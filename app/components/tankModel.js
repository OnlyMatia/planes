import * as THREE from 'three';
import { Kit, box, extrude, frame, lathe, paint, rod, shell, side, slab, tileNoise, tube } from './meshKit.js';

const PI = Math.PI, H = PI / 2, TAU = PI * 2;
const AXLE = 1.4, PITCH = 0.2, TEETH = 10, PIN = 0.022;
const DRIVE_R = PITCH / (2 * Math.sin(PI / TEETH));
const ROAD = [1.95, 1.17, 0.39, -0.39, -1.17, -1.95], ROAD_R = 0.32, ROAD_Y = 0.394;
const ROLLERS = [-1.86, -0.62, 0.62, 1.86], ROLLER_R = 0.08, ROLLER_Y = 0.872;
const IDLER = { z: 2.8, y: 0.64, r: 0.27 }, DRIVE = { z: -2.8, y: 0.64 };
const TURRET = [0, 1.5, -0.1], BARREL = [0, 0.44, 0.86], ROOF = 0.88, HATCH = [0.55, ROOF, -0.45], HATCH_R = 0.34, MG_PITCH = [0, 0.3, 0.56];
const MUZZLE = 3.7, RECOIL = 0.35, SLOPE = Math.atan2(0.57, 1.48);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const mix = (a, b, t) => a + (b - a) * t;
const step = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

const olive = paint('#565b3a', 0.8, 0, 1, 0.3, 1), shade = paint('#464b32', 0.82, 0, 1, 0.35, 1), steel = paint('#37322e', 0.6, 0.6, 0, 0.62, 1), iron = paint('#2b2b2c', 0.5, 0.6, 0, 0.22, 1);
const rubber = paint('#1c1b1a', 0.93), rusty = paint('#4a3428', 0.86, 0.25, 0, 1, 0.3), wood = paint('#80603b', 0.86, 0, 0, 0, 0.4), log = paint('#4a3a28', 0.95), canvas = paint('#6b6244', 0.96), strap = paint('#3a3527', 0.9);
const glass = paint('#0b1216', 0.06, 0.4), lamp = paint('#8f9794', 0.16, 0.3), dark = paint('#060606', 0.95), red = paint('#7d1c14', 0.3), brass = paint('#7e6233', 0.42, 0.8), inside = paint('#5f635b', 0.8, 0, 0, 0.3, 0.4);
const LEAVES = ['#6b5226', '#6e4323', '#565c28', '#5c4325', '#7d6532'].map((c) => paint(c, 0.9));

function relax(m, weld = false) {
  const { p, i } = m, n = new Float64Array(p.length);
  for (let t = 0; t < i.length; t += 3) {
    const a = i[t] * 3, b = i[t + 1] * 3, c = i[t + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const k of [a, b, c]) { n[k] += x; n[k + 1] += y; n[k + 2] += z; }
  }
  if (weld) {
    const sums = new Map(), key = (k) => `${Math.round(p[k] * 1e4)},${Math.round(p[k + 1] * 1e4)},${Math.round(p[k + 2] * 1e4)}`;
    for (let k = 0; k < p.length; k += 3) { const s = sums.get(key(k)) || [0, 0, 0]; s[0] += n[k]; s[1] += n[k + 1]; s[2] += n[k + 2]; sums.set(key(k), s); }
    for (let k = 0; k < p.length; k += 3) { const s = sums.get(key(k)); n[k] = s[0]; n[k + 1] = s[1]; n[k + 2] = s[2]; }
  }
  for (let k = 0; k < n.length; k += 3) { const l = Math.hypot(n[k], n[k + 1], n[k + 2]) || 1; n[k] /= l; n[k + 1] /= l; n[k + 2] /= l; }
  m.n = Array.from(n);
  return m;
}

function facet(m) {
  const p = [], i = [];
  for (let k = 0; k < m.i.length; k++) { const a = m.i[k] * 3; p.push(m.p[a], m.p[a + 1], m.p[a + 2]); i.push(k); }
  return relax({ p, i });
}

function outward(m) {
  const { p, i } = m;
  let v = 0;
  for (let t = 0; t < i.length; t += 3) {
    const a = i[t] * 3, b = i[t + 1] * 3, c = i[t + 2] * 3;
    v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) + p[a + 1] * (p[b + 2] * p[c] - p[b] * p[c + 2]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  if (v < 0) for (let t = 0; t < i.length; t += 3) { const q = i[t + 1]; i[t + 1] = i[t + 2]; i[t + 2] = q; }
  return m;
}

function clip(pts, c) {
  if (!c) return pts;
  const n = pts.length, out = [];
  for (let k = 0; k < n; k++) {
    const b = pts[k];
    for (const o of [pts[(k + n - 1) % n], pts[(k + 1) % n]]) { const l = Math.hypot(o[0] - b[0], o[1] - b[1]) || 1, t = Math.min(c, l * 0.4) / l; out.push([mix(b[0], o[0], t), mix(b[1], o[1], t)]); }
  }
  return out;
}

function shrink(pts, d) {
  const n = pts.length;
  let area = 0;
  for (let k = 0; k < n; k++) { const q = pts[(k + 1) % n]; area += pts[k][0] * q[1] - q[0] * pts[k][1]; }
  const s = area < 0 ? -1 : 1;
  return pts.map((b, k) => {
    const a = pts[(k + n - 1) % n], c = pts[(k + 1) % n], l1 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, l2 = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
    const n1 = [-(b[1] - a[1]) / l1 * s, (b[0] - a[0]) / l1 * s], n2 = [-(c[1] - b[1]) / l2 * s, (c[0] - b[0]) / l2 * s], w = Math.max(0.35, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return [b[0] + (n1[0] + n2[0]) / w * d, b[1] + (n1[1] + n2[1]) / w * d];
  });
}

function prism(levels, bevel = 0.012, corner = bevel, opt = {}) {
  const L = levels.map((l) => ({ y: l.y, p: clip(l.p, corner) })), n = L[0].p.length, rings = [];
  const between = (a, b) => { const len = Math.max(1e-6, Math.hypot(b.y - a.y, b.p[0][0] - a.p[0][0], b.p[0][1] - a.p[0][1])), t = Math.min(0.45, bevel / len); return { y: mix(a.y, b.y, t), p: a.p.map((q, k) => [mix(q[0], b.p[k][0], t), mix(q[1], b.p[k][1], t)]) }; };
  const last = L.length - 1;
  rings.push({ y: L[0].y, p: shrink(L[0].p, bevel) });
  for (let k = 0; k <= last; k++) { if (k) rings.push(between(L[k], L[k - 1])); if (k < last) rings.push(between(L[k], L[k + 1])); }
  rings.push({ y: L[last].y, p: shrink(L[last].p, bevel) });
  const m = { p: [], i: [] }, put = opt.lie ? (q, y) => m.p.push(y, q[1], q[0]) : (q, y) => m.p.push(q[0], y, q[1]);
  for (const r of rings) for (const q of r.p) put(q, r.y);
  for (let r = 0; r < rings.length - 1; r++) for (let k = 0; k < n; k++) { const a = r * n + k, b = r * n + (k + 1) % n; m.i.push(a, b, b + n, a, b + n, a + n); }
  const flat = (r, hole) => {
    const pts = rings[r].p.map((q) => new THREE.Vector2(q[0], q[1])), holes = hole ? [hole.map((q) => new THREE.Vector2(q[0], q[1]))] : [];
    const base = m.p.length / 3;
    if (hole) for (const q of hole) put(q, rings[r].y);
    return THREE.ShapeUtils.triangulateShape(pts, holes).map((t) => t.map((v) => (v < n ? r * n + v : base + v - n)));
  };
  const turn = Math.sign(THREE.ShapeUtils.area(rings[0].p.map((q) => ({ x: q[0], y: q[1] })))) || 1;
  const face = (tris, up) => { for (const [a, b, c] of tris) if (up === turn > 0) m.i.push(a, b, c); else m.i.push(a, c, b); };
  const caps = [flat(0, null), flat(rings.length - 1, opt.hole)];
  const area = (t) => { const g = (v) => [m.p[v * 3 + (opt.lie ? 2 : 0)], m.p[v * 3 + (opt.lie ? 1 : 2)]], [a, b, c] = t.map(g); return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); };
  caps[0] = caps[0].map((t) => (area(t) * turn < 0 ? [t[0], t[2], t[1]] : t)); caps[1] = caps[1].map((t) => (area(t) * turn < 0 ? [t[0], t[2], t[1]] : t));
  face(caps[0], turn < 0); face(caps[1], turn > 0);
  return relax(outward(m));
}

const rect = (x0, x1, z0, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const hexa = (y0, a, y1, b, bevel) => prism([{ y: y0, p: rect(...a) }, { y: y1, p: rect(...b) }], bevel);
const across = (pts, w, bevel, corner) => prism([{ y: -w / 2, p: pts }, { y: w / 2, p: pts }], bevel, corner, { lie: true });

function dice(m, max) {
  let { i } = m;
  const p = m.p.slice(), n = Array.from(m.n);
  for (let round = 0; round < 8; round++) {
    const mids = new Map(), out = [];
    const long = (a, b) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]) > max;
    const mid = (a, b) => {
      const key = a < b ? a * 1e6 + b : b * 1e6 + a;
      if (mids.has(key)) return mids.get(key);
      const id = p.length / 3;
      for (const s of [p, n]) for (let k = 0; k < 3; k++) s.push((s[a * 3 + k] + s[b * 3 + k]) / 2);
      mids.set(key, id);
      return id;
    };
    const size = (a, b) => Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]);
    for (let t = 0; t < i.length; t += 3) {
      let [a, b, c] = [i[t], i[t + 1], i[t + 2]];
      const cut = [long(a, b), long(b, c), long(c, a)], many = cut[0] + cut[1] + cut[2];
      if (!many) { out.push(a, b, c); continue; }
      if (many === 3) { const x = mid(a, b), y = mid(b, c), z = mid(c, a); out.push(a, x, z, x, b, y, z, y, c, x, y, z); continue; }
      if (many === 1) { while (!long(a, b)) [a, b, c] = [b, c, a]; const x = mid(a, b); out.push(a, x, c, x, b, c); continue; }
      while (long(c, a)) [a, b, c] = [b, c, a];
      const x = mid(a, b), y = mid(b, c);
      out.push(x, b, y);
      if (size(a, y) < size(x, c)) out.push(a, x, y, a, y, c); else out.push(a, x, c, x, y, c);
    }
    const done = !mids.size;
    i = out;
    if (done) break;
  }
  return { p, n, i };
}

const bare = (m) => ({ p: m.p, n: m.n, i: m.i });

function soften(m, amp, freq) {
  const p = m.p.slice();
  for (let k = 0; k < p.length; k += 3) {
    const w = 1 + amp * (Math.sin(p[k] * freq + 1.3) * Math.sin(p[k + 1] * freq * 1.7 + 0.4) + 0.6 * Math.sin(p[k + 2] * freq * 1.3 + p[k] * freq * 0.7));
    p[k] *= w; p[k + 1] *= w;
  }
  return relax({ ...m, p }, true);
}

const BOLT = (() => {
  const m = { p: [0, 0, 0.0125], n: [0, 0, 1], i: [] };
  for (let k = 0; k < 6; k++) { const a = k / 6 * TAU, c = Math.cos(a), s = Math.sin(a); m.p.push(c * 0.0175, s * 0.0175, -0.001); m.n.push(c * 0.8, s * 0.8, 0.6); m.i.push(0, k + 1, (k + 1) % 6 + 1); }
  return m;
})();
const bolt = (k, at, s = 1, mat = shade) => k.add(BOLT, [...at.slice(0, 3), at[3] || 0, at[4] || 0, at[5] || 0, s], mat);
const outer = (k, x, y, z, s) => bolt(k, [x, y, z, 0, H, 0], s);
const ring = (r, n = 9, tilt = 0) => Array.from({ length: n }, (_, i) => { const a = i / (n - 1) * TAU; return [Math.cos(a) * r, Math.sin(a) * r * Math.cos(tilt), Math.sin(a) * r * Math.sin(tilt)]; });
const both = (k, fn) => { for (const m of [false, true]) { k.mirror = m; fn(m); } k.mirror = false; };
const nose = (x, s, h = 0) => [x, 0.93 + 0.57 * s + h * Math.cos(SLOPE), 3.2 - 1.48 * s + h * Math.sin(SLOPE), SLOPE, 0, 0];

function chest(k, w, h, d, at, mat = olive) {
  const M = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, at[3] || 0, 0)).setPosition(at[0], at[1], at[2]).multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z));
  k.add(box(w, h - 0.05, d, 0.012), M(0, h / 2 - 0.025, 0), mat);
  k.add(box(w + 0.018, 0.055, d + 0.018, 0.012), M(0, h - 0.03, 0), mat);
  for (const s of [-1, 1]) { k.add(slab(0.03, 0.07, 0.036), M(w / 2 + 0.006, h - 0.085, s * d * 0.3), iron); }
  k.add(tube([[0, 0, -0.07], [0.028, 0, -0.06], [0.028, 0, 0.06], [0, 0, 0.07]], 0.007, 4), M(w / 2, h * 0.45, 0), iron);
}

function periscope(k, at, turn = 0, s = 1) {
  const M = (x, y, z) => new THREE.Matrix4().makeRotationY(turn).scale(new THREE.Vector3(s, s, s)).setPosition(at[0] + (Math.sin(turn) * z + Math.cos(turn) * x) * s, at[1] + y * s, at[2] + (Math.cos(turn) * z - Math.sin(turn) * x) * s);
  k.add(box(0.17, 0.08, 0.1, 0.012, [0.92, 0.8, 0, -0.008]), M(0, 0.036, 0), olive);
  k.add(slab(0.128, 0.036, 0.012), M(0, 0.042, 0.044), glass);
}

function hook(k, at) {
  k.add(box(0.11, 0.13, 0.04, 0.012), at, shade);
  const M = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(at[3] || 0, at[4] || 0, 0)).setPosition(at[0], at[1], at[2]);
  k.add(tube([[0, 0.05, 0.01], [0, 0.045, 0.075], [0, 0.0, 0.105], [0, -0.05, 0.085], [0, -0.055, 0.045]], [0.022, 0.024, 0.026, 0.022, 0.015], 6, { up: [1, 0, 0] }), M, iron);
}

function litter(k, list) {
  list.forEach(([x, y, z, tilt = 0, roll = 0], i) => {
    const l = 0.07 + 0.035 * ((i * 0.37) % 1), w = l * (0.42 + 0.2 * ((i * 0.61) % 1)), m = { p: [0, 0.004, 0], n: [0, 1, 0], i: [] };
    [[0, l, 0.014], [w * 0.75, l * 0.4, 0.004], [w, -l * 0.25, 0.012], [w * 0.2, -l * 0.8, 0], [-w * 0.75, -l * 0.45, 0.016], [-w * 0.9, l * 0.25, 0.006]].forEach(([a, b, h], t) => { m.p.push(a, h, b); m.n.push(a * 3, 1, b * 3); m.i.push(0, t + 1, (t + 1) % 6 + 1); });
    k.add(m, new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tilt, 0, roll)).multiply(new THREE.Matrix4().makeRotationY(i * 2.4)).setPosition(x, y + 0.004, z), LEAVES[i % LEAVES.length]);
  });
}

const LINK = [[-0.084, -0.02], [0.084, -0.02], [0.09, 0.012], [0.03, 0.022], [0.014, 0.05], [-0.016, 0.05], [-0.09, 0.012]];
function strip(pts, w, ends = 3) {
  const m = { p: [], i: [] }, n = pts.length;
  for (const x of [-w / 2, w / 2]) for (const q of pts) m.p.push(x, q[1], q[0]);
  for (let k = 0; k < n; k++) { const b = (k + 1) % n; m.i.push(k, b, b + n, k, b + n, k + n); }
  for (let k = 1; k < n - 1; k++) { m.i.push(0, k + 1, k); m.i.push(n, n + k, n + k + 1); }
  outward(m);
  if (ends < 3) { const keep = m.i.slice(0, n * 6); for (let t = n * 6; t < m.i.length; t += 3) if ((m.i[t] < n ? 1 : 2) & ends) keep.push(m.i[t], m.i[t + 1], m.i[t + 2]); m.i = keep; }
  return facet(m);
}
const HORN = (() => {
  const m = slab(1, 1, 1), p = m.p.slice();
  for (let k = 0; k < p.length; k += 3) { const t = p[k + 1] < 0 ? 0.45 : 1; p[k] *= 0.046 * (0.4 + 0.6 * t); p[k + 2] *= 0.1 * t; p[k + 1] = p[k + 1] * 0.075 - 0.0565; }
  const i = [];
  for (let t = 0; t < m.i.length; t += 3) if (!(p[m.i[t] * 3 + 1] > -0.02 && p[m.i[t + 1] * 3 + 1] > -0.02 && p[m.i[t + 2] * 3 + 1] > -0.02)) i.push(m.i[t], m.i[t + 1], m.i[t + 2]);
  return facet({ p, i });
})();
const PADS = [strip(LINK, 0.2, 1), strip(LINK, 0.2, 2)], KNOT = strip([[0.07, -0.02], [0.13, -0.02], [0.13, 0.016], [0.07, 0.016]], 0.4, 0);

function shackle(k, where) {
  const M = where || new THREE.Matrix4(), at = (x) => new THREE.Matrix4().copy(M).multiply(new THREE.Matrix4().makeTranslation(x, 0, 0));
  PADS.forEach((pad, i) => k.add(pad, at(i ? 0.124 : -0.124), steel));
  k.add(KNOT, at(0), iron);
  k.add(HORN, at(0), steel);
}

function belt() {
  const loop = [{ ...DRIVE, r: DRIVE_R }, ...ROLLERS.map((z) => ({ z, y: ROLLER_Y, r: ROLLER_R + PIN })), { ...IDLER, r: IDLER.r + PIN }, ...ROAD.map((z) => ({ z, y: ROAD_Y, r: ROAD_R + PIN }))];
  const n = loop.length, leave = loop.map((a, k) => {
    const b = loop[(k + 1) % n], D = Math.hypot(b.z - a.z, b.y - a.y), dz = (b.z - a.z) / D, dy = (b.y - a.y) / D, s = (a.r - b.r) / D, c = Math.sqrt(1 - s * s);
    return Math.atan2(c * dz + s * dy, -c * dy + s * dz);
  });
  const pts = [];
  const put = (z, y) => { const l = pts[pts.length - 1]; pts.push([z, y, l ? l[2] + Math.hypot(z - l[0], y - l[1]) : 0]); };
  for (let k = 0; k < n; k++) {
    const c = loop[k], from = leave[(k + n - 1) % n];
    let sweep = (from - leave[k] + TAU * 2) % TAU;
    if (sweep > 5) sweep = 0;
    const m = Math.max(1, Math.ceil(sweep / 0.05));
    for (let j = 0; j <= m; j++) { const a = leave[k] + sweep * (1 - j / m); put(c.z + Math.cos(a) * c.r, c.y + Math.sin(a) * c.r); }
    const d = loop[(k + 1) % n], a = leave[k], p = [c.z + Math.cos(a) * c.r, c.y + Math.sin(a) * c.r], q = [d.z + Math.cos(a) * d.r, d.y + Math.sin(a) * d.r];
    const sag = k <= ROLLERS.length ? 0.021 * Math.min(1, Math.abs(q[0] - p[0]) / 1.2) : 0;
    for (let j = 1; j < 12; j++) { const f = j / 12; put(mix(p[0], q[0], f), mix(p[1], q[1], f) - sag * 4 * f * (1 - f)); }
  }
  put(pts[0][0], pts[0][1]);
  const total = pts[pts.length - 1][2], count = Math.round(total / PITCH), pins = [];
  for (let k = 0, j = 0; k < count; k++) {
    const want = k * total / count;
    while (pts[j + 1][2] < want) j++;
    const f = (want - pts[j][2]) / Math.max(1e-9, pts[j + 1][2] - pts[j][2]);
    pins.push([mix(pts[j][1], pts[j + 1][1], f), mix(pts[j][0], pts[j + 1][0], f)]);
  }
  let best = 9, phase = 0;
  for (const [y, z] of pins) { const a = Math.atan2(y - DRIVE.y, z - DRIVE.z), off = Math.abs(Math.abs(a) - PI); if (Math.hypot(y - DRIVE.y, z - DRIVE.z) < DRIVE_R * 1.03 && off < best) { best = off; phase = a; } }
  return { pins, count, pitch: total / count, phase };
}

function buildHull() {
  const k = new Kit();
  k.add(dice(across([[-2.62, 0.42], [2.5, 0.42], [3.2, 0.86], [3.2, 0.93], [1.72, 1.5], [-1.3, 1.5], [-1.36, 1.455], [-2.98, 1.42], [-3.12, 1.28], [-3.12, 0.98]], 2.24, 0.014, 0.012), 0.95), null, olive);
  both(k, () => {
    k.add(dice(hexa(1.07, [1.06, 1.46, -2.92, 2.66], 1.5, [1.06, 1.24, -2.86, 1.66], 0.014), 2.4), null, olive);
    k.add(dice(slab(0.6, 0.024, 5.58), 1.0), [1.39, 1.084, -0.36], olive);
    k.add(side([[2.41, 1.096], [2.8, 1.08], [3.08, 0.985], [3.25, 0.81], [3.3, 0.66], [3.28, 0.66], [3.23, 0.8], [3.065, 0.967], [2.79, 1.058], [2.41, 1.072]], 0.6, 0.005), [1.39, 0, 0], olive);
    k.add(side([[2.45, 1.1], [2.8, 1.09], [3.09, 0.995], [3.262, 0.815], [3.31, 0.67], [3.29, 0.67], [3.24, 0.81], [3.075, 0.977], [2.79, 1.068], [2.45, 1.08]], 0.03, 0.003), [1.66, 0, 0], shade);
    k.add(side([[-3.14, 1.096], [-3.26, 1.045], [-3.3, 0.86], [-3.28, 0.86], [-3.24, 1.03], [-3.13, 1.072]], 0.6, 0.004), [1.39, 0, 0], olive);
    for (let i = 0; i < 6; i++) k.add(slab(0.09, 0.1, 0.36), [1.13, ROAD_Y + 0.055, ROAD[i] + 0.15, 0.36, 0, 0], shade);
    for (let i = 0; i < 4; i++) k.add(slab(0.16, 0.07, 0.07), [1.17, ROLLER_Y, ROLLERS[i]], shade);
    k.add(lathe([[0, 0.17], [0.1, 0.15], [0.12, 0]], 12), [1.1, DRIVE.y, DRIVE.z, 0, H, 0], shade);
    k.add(box(0.1, 0.2, 0.34, 0.02), [1.14, IDLER.y, IDLER.z - 0.1], shade);
    k.add(slab(0.03, 0.05, 5.0), [1.69, 1.052, -0.15], shade);
  });
  k.add(box(0.5, 0.2, 0.014, 0.004), [1.39, 0.79, -3.285, 0.1, 0, 0.0], rubber);
  k.add(box(0.5, 0.2, 0.014, 0.004), [-1.37, 0.8, -3.27, 0.32, 0, 0.09], rubber);

  const panel = (first, last) => side([[-0.4, 0.23], [0.4, 0.23], [0.4, first ? -0.02 : -0.2], [first ? 0.2 : 0.37, -0.23], [last ? -0.2 : -0.37, -0.23], [-0.4, last ? -0.02 : -0.2]], 0.024, 0.006);
  both(k, (right) => {
    for (let i = 0; i < 6; i++) {
      if (!right && i === 4) { for (const z of [-0.27, 0.05]) k.add(slab(0.02, 0.07, 0.05), [1.7, 1.02, 1.94 - i * 0.822 + z], rusty); continue; }
      const z = 1.94 - i * 0.822, bent = right && i === 0;
      const M = new THREE.Matrix4().makeTranslation(1.69, 0.83, z);
      if (bent) M.makeRotationFromEuler(new THREE.Euler(0.075, 0.03, 0.05)).setPosition(1.7, 0.812, z + 0.02);
      const at = (y, dz) => new THREE.Matrix4().multiplyMatrices(M, new THREE.Matrix4().makeRotationY(H).setPosition(0.012, y, dz));
      k.add(panel(i === 0, i === 5), M, olive);
      k.add(slab(0.012, 0.035, 0.7), new THREE.Matrix4().multiplyMatrices(M, new THREE.Matrix4().makeTranslation(0.013, -0.135, 0)), shade);
      for (const dz of [-0.31, 0, 0.31]) k.add(BOLT, at(0.185, dz).scale(new THREE.Vector3(1.15, 1.15, 1.15)), shade);
      for (const dz of [-0.26, 0.26]) k.add(BOLT, at(0.02, dz), shade);
    }
  });

  both(k, () => {
    k.add(box(0.05, 0.1, 0.05, 0.008), [1.38, 1.14, 2.5], shade);
    k.add(lathe([[-0.1, 0], [-0.095, 0.045], [-0.04, 0.082], [0.03, 0.09], [0.038, 0.084], [0.03, 0.076]], 12), [1.38, 1.255, 2.53], olive);
    k.add(lathe([[0.028, 0.078], [0.042, 0.045], [0.048, 0]], 12), [1.38, 1.255, 2.53], lamp);
    for (const x of [-0.115, 0.115]) k.add(tube([[x, 1.09, 2.38], [x, 1.3, 2.36], [x, 1.385, 2.45], [x, 1.385, 2.62], [x, 1.31, 2.7], [x, 1.09, 2.7]], 0.0105, 5, { up: [1, 0, 0] }), [1.38, 0, 0], shade);
    for (const y of [1.215, 1.31]) k.add(slab(0.24, 0.014, 0.014), [1.38, y, 2.702], shade);
    hook(k, [0.72, 0.755, 3.02, -0.56, 0, 0]);
    hook(k, [0.74, 0.84, -3.06, 0.2, PI, 0]);
    k.add(tube([[-0.05, 0, 0], [-0.045, 0.055, 0], [0.045, 0.055, 0], [0.05, 0, 0]], 0.012, 5), nose(0.92, 0.1), shade);
  });
  k.add(box(2.02, 0.055, 0.022, 0.006), nose(0, 0.83, 0.02), shade);
  for (const x of [-0.9, -0.45, 0, 0.45, 0.9]) bolt(k, [x, 0.9, 3.203]);
  for (let i = 0; i < 5; i++) shackle(k, new THREE.Matrix4().makeRotationX(SLOPE).setPosition(...nose(-0.42 + i * PITCH, 0.4, 0.03).slice(0, 3)).multiply(new THREE.Matrix4().makeRotationY(H)));
  for (const s of [0.27, 0.53]) k.add(box(1.0, 0.02, 0.035, 0.005), nose(-0.06, s, 0.055), rusty);
  for (const [x, s] of [[0.47, 0.27], [0.47, 0.53], [-0.59, 0.27], [-0.59, 0.53]]) k.add(slab(0.03, 0.06, 0.035), nose(x, s, 0.03), shade);

  k.add(bare(lathe([[0, 0.27], [0.022, 0.265], [0.024, 0.245], [0.05, 0.235], [0.062, 0.21], [0.066, 0]], 18)), [0.42, 1.498, 1.3, -H, 0, 0], olive);
  k.add(tube([[-0.07, 0, 0], [-0.06, 0.04, 0], [0.06, 0.04, 0], [0.07, 0, 0]], 0.009, 5), [0.42, 1.56, 1.22], iron);
  k.add(box(0.2, 0.05, 0.07, 0.012), [0.42, 1.515, 1.03], shade);
  for (const [x, t] of [[0.17, -0.42], [0.42, 0], [0.67, 0.42]]) periscope(k, [x, 1.497, 1.63 - Math.abs(t) * 0.12], t);
  k.add(lathe([[0, 0.1], [0.03, 0.1], [0.06, 0.07], [0.07, 0]], 12), [-0.62, 1.498, 1.35, -H, 0, 0], shade);
  both(k, () => { k.add(tube([[0, 0, -0.05], [0, 0.06, -0.045], [0, 0.06, 0.045], [0, 0, 0.05]], 0.012, 5), [0.96, 1.5, 1.52], shade); });

  chest(k, 0.33, 0.34, 0.94, [1.485, 1.092, 1.4]);
  chest(k, 0.31, 0.27, 0.8, [1.49, 1.092, 0.44, 0.03], shade);
  chest(k, 0.33, 0.33, 1.12, [1.48, 1.092, -0.72]);
  k.mirror = true;
  chest(k, 0.33, 0.33, 1.1, [1.48, 1.092, -0.88]);
  chest(k, 0.3, 0.24, 0.5, [1.48, 1.092, 1.93], shade);
  k.add(rod(0.0, 0.86, 0.017, 8), [1.56, 1.17, 0.42], wood);
  k.add(tube([[-0.05, 0, 0], [0.05, 0, 0]], 0.016, 6), [1.56, 1.17, 0.42], wood);
  k.add(extrude([[-0.105, 0], [0.105, 0], [0.11, 0.17], [0.07, 0.25], [0, 0.285], [-0.07, 0.25], [-0.11, 0.17]], 0.012, 0.003), [1.56, 1.165, 1.24, H, 0, 0], iron);
  k.add(tube([[1.44, 1.16, -0.2], [1.44, 1.155, 0.9], [1.44, 1.16, 1.32], [1.445, 1.19, 1.4]], [0.013, 0.013, 0.013, 0.008], 6), null, iron);
  k.add(rod(-0.1, 0.62, 0.016, 8), [1.395, 1.27, 0.3], wood);
  k.add(box(0.075, 0.17, 0.075, 0.012), [1.395, 1.27, 0.95], iron);
  for (const z of [0.05, 0.62, 1.12]) { k.add(slab(0.25, 0.016, 0.035), [1.49, 1.2, z], strap); k.add(slab(0.02, 0.1, 0.035), [1.6, 1.15, z], shade); }
  k.mirror = false;

  k.add(tube([[0.94, 1.3, 2.32], [0.99, 1.36, 2.12], [1.05, 1.46, 1.84], [1.12, 1.523, 1.6], [1.15, 1.518, 1.1], [1.16, 1.516, 0.4], [1.15, 1.516, -0.3], [1.16, 1.516, -1.0], [1.1, 1.49, -1.4], [1.03, 1.468, -1.8], [1.0, 1.46, -2.3], [1.03, 1.452, -2.66]], 0.0165, 6), null, steel);
  k.add(tube(ring(0.06, 8), 0.0165, 5), [0.92, 1.283, 2.4, SLOPE - H, 0, 0], steel);
  k.add(tube(ring(0.06, 8), 0.0165, 5), [1.035, 1.45, -2.74, -H, 0, 0], steel);
  for (const z of [1.1, 0.1, -0.95]) k.add(box(0.09, 0.045, 0.05, 0.01), [1.155, 1.515, z], shade);

  both(k, () => {
    k.add(lathe([[-0.46, 0], [-0.46, 0.1], [-0.43, 0.125], [-0.38, 0.13], [0.38, 0.13], [0.43, 0.125], [0.46, 0.1], [0.46, 0]], 12), [1.44, 1.245, -2.2], rusty);
    for (const z of [-0.27, 0.27]) k.add(lathe([[-0.02, 0.131], [-0.02, 0.139], [0.02, 0.139], [0.02, 0.131]], 12), [1.44, 1.245, -2.2 + z], shade);
    k.add(shell(0.15, 0.15, -0.25, 1.75, -0.32, 0.32, 0.008, 6, { bevel: 0.002 }), [1.44, 1.245, -2.2, H, 0, 0], rusty);
    k.add(tube([[1.44, 1.245, -2.62], [1.44, 1.245, -2.82], [1.46, 1.27, -2.95], [1.5, 1.33, -3.08]], [0.05, 0.05, 0.052, 0.056], 10), null, rusty);
    k.add(lathe([[0, 0.047], [0.002, 0]], 10), [1.5005, 1.332, -3.0815, 0.42, PI + 0.3, 0], dark);
  });

  const deck = (z) => 1.4555 + (z + 1.36) * 0.0216;
  both(k, () => {
    k.add(slab(0.84, 0.012, 0.94), [0.54, deck(-2.22) + 0.004, -2.22, -0.0216, 0, 0], dark);
    k.add(frame([[-0.47, -0.52], [0.47, -0.52], [0.47, 0.52], [-0.47, 0.52]], [[-0.41, -0.46], [0.41, -0.46], [0.41, 0.46], [-0.41, 0.46]], 0.05, 0.008), [0.54, deck(-2.22) + 0.02, -2.22, H - 0.0216, 0, 0], olive);
    for (let i = 0; i < 12; i++) k.add(slab(0.83, 0.006, 0.062), [0.54, deck(-2.22) + 0.024, -2.622 + i * 0.0731, 0.62, 0, 0], shade);
    k.add(slab(0.03, 0.012, 0.93), [0.54, deck(-2.22) + 0.05, -2.22, -0.0216, 0, 0], shade);
    for (const [x, z] of [[0.11, -1.74], [0.97, -1.74], [0.11, -2.7], [0.97, -2.7]]) bolt(k, [x, deck(z) + 0.046, z, -H, 0, 0]);
    k.add(box(0.8, 0.02, 0.26, 0.006), [0.55, deck(-1.54) + 0.006, -1.54, -0.0216, 0, 0], olive);
    k.add(tube([[-0.07, 0, 0], [-0.06, 0.04, 0], [0.06, 0.04, 0], [0.07, 0, 0]], 0.009, 5), [0.36, deck(-1.54) + 0.014, -1.54], iron);
    k.add(lathe([[0, 0.085], [0.02, 0.085], [0.034, 0.07], [0.036, 0]], 12), [0.78, deck(-1.54) + 0.01, -1.54, -H, 0, 0], shade);
    k.add(box(0.15, 0.09, 0.05, 0.01), [0.98, 1.12, -3.135], shade);
    k.add(lathe([[0, 0.03], [0.012, 0.026], [0.016, 0]], 10), [1.01, 1.12, -3.16, 0, PI, 0], red);
    k.add(lathe([[0, 0.02], [0.012, 0.016], [0.014, 0]], 8), [0.94, 1.12, -3.16, 0, PI, 0], lamp);
  });
  k.add(box(0.1, 0.03, 0.9, 0.008), [0, deck(-2.22) + 0.012, -2.22, -0.0216, 0, 0], shade);
  k.add(box(0.26, 0.2, 0.07, 0.016), [0, 0.74, -2.93, 0.72, 0, 0], shade);
  k.add(tube([[-0.07, 0.03, 0], [-0.065, 0, -0.12], [0.065, 0, -0.12], [0.07, 0.03, 0]], 0.02, 6), [0, 0.74, -2.95], iron);
  k.add(soften(lathe([[-0.98, 0], [-0.98, 0.088], [-0.96, 0.098], [-0.4, 0.105], [0.1, 0.098], [0.6, 0.106], [0.95, 0.1], [0.98, 0.088], [0.98, 0]], 11), 0.03, 7), [0.02, 1.275, -3.235, 0, H, 0], log);
  for (const x of [-0.6, 0.62]) { k.add(lathe([[-0.02, 0.107], [-0.02, 0.115], [0.02, 0.115], [0.02, 0.107]], 11), [x, 1.275, -3.235, 0, H, 0], strap); k.add(box(0.05, 0.05, 0.16, 0.008), [x, 1.17, -3.17], shade); }

  litter(k, [[0.2, 1.505, 1.05], [-0.3, 1.502, 1.45], [0.75, 1.503, 1.05], [-0.8, 1.502, 1.1], [-0.93, 1.503, 1.62], [0.02, 1.445, -1.62], [0.3, 1.5, -2.0], [-0.44, 1.5, -2.42], [-0.7, 1.498, -2.1], [0.68, 1.49, -2.55], [-0.12, 1.45, -2.65], [0.08, 1.445, -2.8], [-0.85, 1.44, -2.82],
    [1.4, 1.098, 2.12], [1.56, 1.098, 0.88], [-1.55, 1.098, -0.18], [-1.6, 1.1, 2.4], [-1.5, 1.098, 1.52], [1.38, 1.098, -1.52], [1.42, 1.43, 1.2], [1.5, 1.36, 0.6], [-1.42, 1.42, -0.7], [-1.5, 1.42, -1.1],
    [0.7, 1.09, 2.79, SLOPE], [0.55, 1.35, 2.12, SLOPE], [-0.72, 1.28, 2.31, SLOPE]]);
  settle(k, 0.045, 0.78, [[lathe([[0, 0], [0, 1.0], [0.12, 1.15], [0.6, 1.0], [0.6, 0]], 14), [0, 1.53, -0.1, -H, 0, 0]], [slab(0.5, 0.5, 5.6), [1.39, 0.75, 0]], [slab(0.5, 0.5, 5.6), [-1.39, 0.75, 0]]]);
  return k;
}

const MID = [[0.4, 1.14], [1.2, 0.28], [1.18, -0.78], [0.86, -1.42]], TOP = [[0.34, 0.42], [0.98, 0.1], [0.99, -0.78], [0.78, -1.32]], LOW = [[0.4, 0.95], [1.0, 0.24], [1.0, -0.66], [0.78, -1.26]];
const doubled = (half) => [...half, ...half.slice().reverse().map(([x, z]) => [-x, z])];

function buildTurret() {
  const k = new Kit();
  const hole = Array.from({ length: 22 }, (_, i) => { const a = i / 22 * TAU; return [HATCH[0] + Math.cos(a) * 0.36, HATCH[2] + Math.sin(a) * 0.36]; });
  k.add(dice(prism([{ y: 0.1, p: doubled(LOW) }, { y: 0.26, p: doubled(MID) }, { y: ROOF, p: doubled(TOP) }], 0.018, 0.022, { hole }), 0.8), null, olive);
  k.add(lathe([[-0.03, 0.96], [0.03, 0.96], [0.13, 0.9]], 26), [0, 0, 0, -H, 0, 0], shade);
  const wall = (y, s, off, i = 0) => {
    const t = (y - 0.26) / (ROOF - 0.26), a = [mix(MID[i][0], TOP[i][0], t), mix(MID[i][1], TOP[i][1], t)], b = [mix(MID[i + 1][0], TOP[i + 1][0], t), mix(MID[i + 1][1], TOP[i + 1][1], t)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    return [mix(a[0], b[0], s) + n[0] * off, mix(a[1], b[1], s) + n[1] * off];
  };
  both(k, () => {
    for (const [s0, s1] of [[0.06, 0.5], [0.53, 0.97]]) {
      k.add(dice(prism([0.2, 0.3, 0.72].map((y, j) => { const o = [0.045, 0.1, 0.085][j]; return { y, p: [wall(y, s0, -0.03), wall(y, s1, -0.03), wall(y, s1, o), wall(y, s0, o)] }; }), 0.014, 0.014), 1), null, olive);
      for (const s of [0.2, 0.8]) for (const y of [0.36, 0.64]) { const q = wall(y, mix(s0, s1, s), 0.094 - (y - 0.3) * 0.036); k.add(BOLT, new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-0.5, 0.78, 0, 'YXZ')).setPosition(q[0], y, q[1]).scale(new THREE.Vector3(1.2, 1.2, 1.2)), shade); }
    }
    for (let i = 0; i < 4; i++) {
      const M = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-0.55, 0.75 + i * 0.17, 0, 'YXZ')).setPosition(1.17 - i * 0.004, 0.55 + (i % 2) * 0.008, 0.15 - i * 0.118);
      k.add(lathe([[-0.05, 0], [-0.03, 0.041], [0.17, 0.041], [0.175, 0.034]], 8), M, shade);
      k.add(lathe([[0.17, 0.035], [0.18, 0]], 8), M, rubber);
    }
    k.add(box(0.08, 0.1, 0.52, 0.014), [1.12, 0.5, -0.05, 0, 0.04, 0.26], shade);
    k.add(tube([[0.05, 0, -0.06], [0.05, 0.075, -0.05], [0.05, 0.075, 0.05], [0.05, 0, 0.06]], 0.013, 5), [0.72, 0.87, 0.12, 0, 0.5, 0], shade);
    k.add(tube([[0, 0, -0.06], [0, 0.075, -0.05], [0, 0.075, 0.05], [0, 0, 0.06]], 0.013, 5), [0.76, 0.87, -1.12, 0, -0.4, 0], shade);
  });
  chest(k, 0.17, 0.38, 0.62, [1.17, 0.3, -0.68, 0.0]);
  k.mirror = true;
  chest(k, 0.17, 0.3, 0.46, [1.17, 0.34, -0.72, 0.0], shade);
  k.mirror = false;
  for (const s of [-1, 1]) k.add(across([[-0.2, -0.24], [0.16, -0.24], [0.22, -0.1], [0.2, 0.08], [-0.04, 0.24], [-0.2, 0.24]], 0.1, 0.014), [s * 0.45, BARREL[1], BARREL[2] + 0.02], olive);

  k.add(lathe([[-0.01, 0.43], [0.03, 0.425], [0.045, 0.41], [0.045, 0.36], [0.035, HATCH_R], [-0.16, HATCH_R]], 24), [...HATCH, -H, 0, 0], olive);
  k.add(lathe([[-0.16, HATCH_R], [-0.8, HATCH_R]], 24), [...HATCH, -H, 0, 0], inside);
  k.add(lathe([[-0.8, HATCH_R], [-0.8, 0]], 24), [...HATCH, -H, 0, 0], dark);
  const lidAt = (x, y, z, rx = 0) => { const d = [-0.9, -0.436]; return new THREE.Matrix4().makeRotationY(Math.atan2(d[0], d[1])).multiply(new THREE.Matrix4().makeRotationX(rx).setPosition(x, y, z)).premultiply(new THREE.Matrix4().makeTranslation(...HATCH)); };
  k.add(bare(lathe([[0, 0], [0, 0.35], [0.012, 0.36], [0.03, 0.36], [0.036, 0.35], [0.036, 0.3]], 20)), lidAt(0, 0.045, 0.79, -H - 0.09), olive);
  k.add(bare(lathe([[0.034, 0.31], [0.06, 0.3], [0.066, 0.28], [0.066, 0]], 16)), lidAt(0, 0.045, 0.79, -H - 0.09), rubber);
  k.add(tube([[-0.08, 0, 0], [-0.07, 0.05, 0], [0.07, 0.05, 0], [0.08, 0, 0]], 0.011, 5), lidAt(0, 0.11, 0.85, -0.09), iron);
  for (const s of [-1, 1]) k.add(box(0.05, 0.075, 0.12, 0.012), lidAt(s * 0.12, 0.03, 0.445), shade);
  k.add(tube([[-0.17, 0.055, 0.43], [0.17, 0.055, 0.43]], 0.015, 6), lidAt(0, 0, 0), iron);

  const cup = [-0.52, ROOF, -0.08];
  k.add(bare(lathe([[-0.01, 0.3], [0.05, 0.29], [0.06, 0.25], [0.13, 0.235], [0.145, 0.2], [0.155, 0]], 18)), [...cup, -H, 0, 0], olive);
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; periscope(k, [cup[0] + Math.sin(a) * 0.262, ROOF + 0.045, cup[2] + Math.cos(a) * 0.262], a, 0.72); }
  k.add(tube([[-0.07, 0, 0], [-0.06, 0.04, 0], [0.06, 0.04, 0], [0.07, 0, 0]], 0.009, 5), [cup[0], ROOF + 0.15, cup[2] + 0.06], iron);
  k.add(box(0.3, 0.17, 0.3, 0.02, [0.9, 0.86, 0, -0.01]), [0.06, ROOF + 0.075, 0.14], olive);
  k.add(slab(0.18, 0.075, 0.02), [0.06, ROOF + 0.09, 0.281, -0.12, 0, 0], glass);
  k.add(box(0.32, 0.018, 0.14, 0.006), [0.06, ROOF + 0.168, 0.24, -0.06, 0, 0], shade);
  k.add(lathe([[0, 0.11], [0.05, 0.11], [0.055, 0.16], [0.075, 0.155], [0.105, 0.1], [0.115, 0]], 16), [-0.52, ROOF, -0.62, -H, 0, 0], shade);
  k.add(lathe([[0, 0.05], [0.03, 0.05], [0.035, 0.03], [0.1, 0.026], [0.105, 0.016], [0.17, 0.014], [0.175, 0.006]], 8), [-0.66, ROOF, -1.16, -H, 0, 0], iron);
  k.add(tube([[-0.66, ROOF + 0.17, -1.16], [-0.665, ROOF + 0.7, -1.175], [-0.68, ROOF + 1.25, -1.22], [-0.71, ROOF + 1.75, -1.31]], [0.007, 0.006, 0.005, 0.0035], 4), null, iron);

  const rail = (y, r = 0.013) => k.add(tube([[0.93, y, -1.1], [0.88, y, -1.5], [0.8, y, -1.9], [0.74, y, -1.96], [-0.74, y, -1.96], [-0.8, y, -1.9], [-0.88, y, -1.5], [-0.93, y, -1.1]], r, 5), null, shade);
  rail(0.24, 0.016); rail(0.44); rail(0.64, 0.016);
  for (const [x, z] of [[0.905, -1.3], [0.84, -1.7], [0.74, -1.96], [0.25, -1.96], [-0.25, -1.96], [-0.74, -1.96], [-0.84, -1.7], [-0.905, -1.3]]) k.add(slab(0.022, 0.42, 0.022), [x, 0.44, z], shade);
  for (let i = 0; i < 5; i++) k.add(slab(1.6 - i * 0.02, 0.014, 0.05), [0, 0.235, -1.5 - i * 0.105], shade);
  const roll = (l, r) => soften(lathe([[-l / 2 + 0.03, 0], [-l / 2, r * 0.42], [-l / 2 + 0.018, r * 0.62], [-l / 2, r * 0.86], [-l / 2 + 0.03, r], [l * 0.05, r * 0.97], [l / 2 - 0.03, r], [l / 2, r * 0.86], [l / 2 - 0.018, r * 0.6], [l / 2 - 0.01, 0]], 11), 0.028, 13);
  k.add(roll(1.3, 0.13), [-0.02, 0.385, -1.8, 0, H + 0.02, 0], canvas);
  k.add(roll(1.05, 0.115), [0.18, 0.39, -1.56, 0, H - 0.05, 0], paint('#58603f', 0.96));
  k.add(roll(1.15, 0.1), [-0.05, 0.58, -1.67, 0.0, H + 0.09, 0.0], paint('#7a6d4c', 0.96));
  for (const [x, y, z, r] of [[-0.42, 0.385, -1.8, 0.134], [0.4, 0.385, -1.8, 0.134], [0.3, 0.58, -1.69, 0.105], [-0.38, 0.58, -1.64, 0.105]]) k.add(lathe([[-0.018, r], [-0.018, r + 0.006], [0.018, r + 0.006], [0.018, r]], 12), [x, y, z, 0, H, 0], strap);
  k.add(box(0.15, 0.36, 0.28, 0.03), [-0.63, 0.43, -1.55, 0, 0.1, 0.02], shade);
  k.add(tube([[0, 0, -0.07], [0, 0.04, -0.05], [0, 0.04, 0.05], [0, 0, 0.07]], 0.012, 5), [-0.635, 0.6, -1.55, 0, 0.1, 0], shade);
  litter(k, [[0.1, ROOF, -0.05], [-0.3, ROOF, -1.05], [0.4, ROOF, -1.12], [-0.8, ROOF, -0.35], [-0.2, ROOF, 0.2], [0.72, ROOF, 0.05], [0.2, 0.5, -1.7], [-0.3, 0.7, -1.68], [0.6, 0.48, -1.63], [0.2, 0.72, 0.62, 0.78], [-0.27, 0.6, 0.77, 0.78]]);
  settle(k, 0.032, 0.78, [[box(0.7, 0.4, 0.5, 0.05), [0, BARREL[1], BARREL[2] + 0.12]]]);
  return k;
}

function buildMantlet() {
  const k = new Kit();
  k.add(dice(across([[-0.2, -0.2], [0.02, -0.255], [0.2, -0.235], [0.36, -0.14], [0.39, -0.05], [0.39, 0.08], [0.34, 0.16], [0.16, 0.25], [0.0, 0.26], [-0.2, 0.2]], 0.76, 0.02, 0.02), 1), null, olive);
  k.add(lathe([[0.3, 0.2], [0.4, 0.195], [0.44, 0.17], [0.54, 0.155], [0.56, 0.145], [0.56, 0.11], [0.5, 0.108]], 20), null, olive);
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU + 0.39; bolt(k, [Math.cos(a) * 0.178, Math.sin(a) * 0.178, 0.405, 0, 0, 0], 0.9); }
  k.add(lathe([[0.3, 0.05], [0.41, 0.046], [0.415, 0.026], [0.36, 0.022], [0.36, 0]], 12), [0.27, 0.02, 0], shade);
  k.add(lathe([[0.36, 0.024], [0.362, 0]], 10), [0.27, 0.02, 0], dark);
  k.add(box(0.13, 0.12, 0.1, 0.016), [-0.27, 0.05, 0.37], shade);
  k.add(lathe([[0, 0.032], [0.004, 0]], 12), [-0.27, 0.052, 0.42], glass);
  k.add(tube([[-0.05, 0, 0], [-0.045, 0.05, 0], [0.045, 0.05, 0], [0.05, 0, 0]], 0.012, 5), [0, 0.25, 0.09, 0.2, 0, 0], shade);
  settle(k, 0.03, 0.7, [[rod(0.4, 0.9, 0.1, 10), null]]);
  return k;
}

function buildBarrel() {
  const k = new Kit(), sleeve = (z0, z1, r0, r1) => k.add(lathe([[z0, r0 - 0.012], [z0 + 0.004, r0], [z1 - 0.004, r1], [z1, r1 - 0.012]], 18), null, olive);
  k.add(lathe([[0.1, 0.1], [0.98, 0.1], [1.0, 0.085]], 18), null, shade);
  sleeve(1.0, 1.66, 0.104, 0.1); sleeve(2.24, 2.76, 0.092, 0.088); sleeve(2.775, 3.24, 0.087, 0.083);
  k.add(lathe([[1.64, 0.085], [1.68, 0.115], [1.74, 0.138], [2.12, 0.134], [2.2, 0.112], [2.25, 0.085]], 20), null, olive);
  k.add(lathe([[1.6, 0.078], [3.3, 0.076]], 10), null, shade);
  for (const z of [1.16, 1.5, 2.36, 3.12]) k.add(lathe([[z - 0.014, 0.08], [z - 0.014, 0.108 - (z - 1) * 0.0075], [z + 0.014, 0.108 - (z - 1) * 0.0075], [z + 0.014, 0.08]], 13), null, shade);
  k.add(lathe([[3.22, 0.074], [3.7, 0.07]], 14), null, iron);
  k.add(lathe([[3.7, 0.07], [3.702, 0.062], [3.69, 0.05], [3.4, 0.048], [3.4, 0]], 14), null, dark);
  const oct = (w, h, c) => [[-w + c, -h], [w - c, -h], [w, -h + c], [w, h - c], [w - c, h], [-w + c, h], [-w, h - c], [-w, -h + c]];
  const slice = (z0, z1, w, h) => k.add(extrude(oct(w, h, 0.045), z1 - z0, 0.007), [0, 0, (z0 + z1) / 2], shade);
  slice(3.28, 3.36, 0.115, 0.098); slice(3.43, 3.48, 0.142, 0.098); slice(3.55, 3.62, 0.142, 0.098);
  k.add(lathe([[3.6, 0.09], [3.67, 0.088], [3.7, 0.078], [3.7, 0.066]], 14), null, shade);
  for (const s of [-1, 1]) k.add(box(0.12, 0.024, 0.32, 0.006), [0, s * 0.084, 3.45], shade);
  settle(k, 0.022, 0.6);
  return k;
}

function buildRing() {
  const k = new Kit();
  k.add(lathe([[0.05, 0.375], [0.05, 0.455], [0.082, 0.46], [0.09, 0.45], [0.09, 0.385], [0.05, 0.375]], 24), [0, 0, 0, -H, 0, 0], shade);
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.5; bolt(k, [Math.sin(a) * 0.42, 0.09, Math.cos(a) * 0.42, -H, 0, 0], 0.9, iron); }
  k.add(box(0.16, 0.05, 0.2, 0.012), [0, 0.085, 0.49], shade);
  k.add(across([[0.44, 0.09], [0.6, 0.09], [0.61, 0.17], [0.59, 0.22], [0.53, 0.22], [0.47, 0.16]], 0.07, 0.01), null, shade);
  for (const s of [-1, 1]) {
    k.add(across([[0.52, 0.19], [0.6, 0.19], [0.6, 0.32], [0.585, 0.34], [0.535, 0.34], [0.52, 0.32]], 0.018, 0.004), [s * 0.066, 0, 0], shade);
    k.add(lathe([[0, 0.022], [0.012, 0.02], [0.014, 0]], 8), [s * 0.075, MG_PITCH[1], MG_PITCH[2], 0, s * H, 0], iron);
  }
  k.add(slab(0.13, 0.03, 0.07), [0, 0.205, 0.56], shade);
  k.add(tube([[-0.2, 0.09, 0.39], [-0.2, 0.17, 0.4], [-0.14, 0.2, 0.42]], [0.01, 0.01, 0.016], 6, { dome: true }), null, iron);
  settle(k, 0.02, 0.6, [[box(0.1, 0.12, 0.5, 0.02), [0, 0.32, 0.55]]]);
  return k;
}

function buildGun() {
  const k = new Kit(), Y = 0.03;
  k.add(across([[-0.26, -0.045], [0.16, -0.045], [0.2, -0.02], [0.2, 0.07], [0.17, 0.088], [-0.22, 0.088], [-0.26, 0.07]], 0.092, 0.008), null, iron);
  k.add(box(0.1, 0.016, 0.22, 0.005), [0, 0.095, 0.02], iron);
  for (const s of [-1, 1]) for (const z of [-0.21, -0.02, 0.15]) k.add(BOLT, [s * 0.046, 0.01, z, 0, s * H, 0, 0.6], shade);
  k.add(lathe([[0, 0.05], [0.05, 0.05], [0.06, 0.036], [0.44, 0.036], [0.45, 0.028]], 14), [0, Y, 0.2], iron);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 4; j++) { const a = (j + (i % 2) * 0.5) / 4 * TAU; k.add(lathe([[0, 0.0115], [0.001, 0]], 6), new THREE.Matrix4().makeRotationZ(a).multiply(new THREE.Matrix4().makeRotationY(H).setPosition(0.0362, 0, 0.295 + i * 0.066)).premultiply(new THREE.Matrix4().makeTranslation(0, Y, 0)), dark); }
  k.add(lathe([[0.6, 0.019], [0.93, 0.0175], [0.935, 0.03], [0.945, 0.032], [1.02, 0.026], [1.02, 0.014], [0.97, 0.012], [0.97, 0]], 12), [0, Y, 0], iron);
  k.add(tube([[0, Y - 0.05, 0.22], [0, Y - 0.052, 0.55]], 0.012, 6), null, iron);
  k.add(box(0.14, 0.09, 0.03, 0.01), [0, 0.02, -0.27], iron);
  for (const s of [-1, 1]) {
    k.add(tube([[s * 0.05, 0.05, -0.28], [s * 0.075, 0.06, -0.33], [s * 0.078, 0.02, -0.345], [s * 0.076, -0.05, -0.335], [s * 0.05, -0.02, -0.28]], [0.009, 0.013, 0.018, 0.013, 0.009], 8), null, wood);
    k.add(across([[0.13, -0.14], [0.15, -0.14], [0.15, 0.14], [0.13, 0.14]], 0.2, 0.005), new THREE.Matrix4().makeRotationY(s * 0.3).setPosition(s * 0.155, 0.035, 0.09), olive);
    for (const y of [-0.06, 0.13]) bolt(k, [s * 0.18, y, 0.232, 0, s * 0.3, 0], 0.8);
  }
  k.add(slab(0.05, 0.02, 0.012), [0, 0.035, -0.295], brass);
  k.add(box(0.13, 0.17, 0.24, 0.012), [0.125, -0.04, -0.02], olive);
  k.add(box(0.138, 0.024, 0.25, 0.006), [0.125, 0.05, -0.02], shade);
  k.add(slab(0.05, 0.018, 0.075), [0.062, 0.07, -0.02, 0, 0, -0.45], brass);
  k.add(tube([[-0.05, 0.03, 0.03], [-0.085, 0.03, 0.03], [-0.1, 0.03, 0.03]], [0.009, 0.009, 0.014], 6, { dome: true }), null, iron);
  for (const s of [-1, 1]) k.add(slab(0.008, 0.04, 0.016), [s * 0.022, 0.12, -0.18], iron);
  k.add(slab(0.052, 0.008, 0.016), [0, 0.102, -0.18], iron);
  k.add(slab(0.006, 0.055, 0.012), [0, 0.09, 0.62], iron);
  k.add(tube(ring(0.024, 8), 0.0035, 4), [0, 0.128, 0.62], iron);
  settle(k, 0.014, 0.6);
  return k;
}

function buildWheels(phase) {
  const k = new Kit(), axles = [];
  const wheel = (y, z, radius, drive, fn) => both(k, (right) => { k.part = axles.length; axles.push([y, z, 1 / radius, (right ? 1 : 0) + (drive ? 2 : 0)]); fn((x, dy = 0, dz = 0, rx = 0) => new THREE.Matrix4().makeRotationX(rx).multiply(new THREE.Matrix4().makeTranslation(0, dy, dz)).multiply(new THREE.Matrix4().makeRotationY(H)).premultiply(new THREE.Matrix4().makeTranslation(AXLE + x, y, z))); });
  ROAD.forEach((z, w) => wheel(ROAD_Y, z, ROAD_R, false, (at) => {
    const spin = w * 1.3;
    k.add(bare(lathe([[0.045, 0.32], [0.19, 0.32], [0.204, 0.262]], 18)), at(0), rubber);
    k.add(bare(lathe([[0.204, 0.263], [0.115, 0.212], [0.118, 0.115], [0.185, 0.085], [0.2, 0]], 18)), at(0), olive);
    k.add(lathe([[-0.19, 0.32], [-0.045, 0.32], [-0.045, 0.1]], 12), at(0), rubber);
    for (let i = 0; i < 6; i++) { const a = spin + i / 6 * TAU; k.add(lathe([[0.1175, 0.033], [0.1185, 0]], 6), at(0, 0.162, 0, a), dark); k.add(BOLT, at(0.196, 0.052, 0, a + 0.4).scale(new THREE.Vector3(0.62, 0.62, 0.8)), steel); }
  }));
  const gear = [];
  for (let i = 0; i < TEETH; i++) for (const [o, r] of [[-0.3, DRIVE_R - 0.05], [-0.13, DRIVE_R + 0.012], [0.13, DRIVE_R + 0.012], [0.3, DRIVE_R - 0.05]]) { const a = phase + (i + 0.5 + o) / TEETH * TAU; gear.push([Math.cos(a) * r, Math.sin(a) * r]); }
  const n = gear.length, cog = { p: [], i: [] };
  for (const x of [-0.014, 0.014]) for (const q of gear) cog.p.push(x, q[1], q[0]);
  cog.p.push(0.014, 0, 0, -0.014, 0, 0);
  for (let k = 0; k < n; k++) { const b = (k + 1) % n; cog.i.push(k, b + n, b, k, k + n, b + n, n * 2, n + b, n + k, n * 2 + 1, k, b); }
  const cogs = [9, 6].map((skip) => facet({ p: cog.p, i: cog.i.filter((v, t) => { const q = t % 12; return q < 6 || (skip === 9 ? q >= 9 : q < 9); }) }));
  wheel(DRIVE.y, DRIVE.z, PITCH * TEETH / TAU, true, (at) => {
    cogs.forEach((cog, i) => k.add(cog, at(i ? 0.115 : -0.115).multiply(new THREE.Matrix4().makeRotationY(-H)), steel));
    k.add(bare(lathe([[0.13, 0.235], [0.15, 0.225], [0.1, 0.18], [0.11, 0.12], [0.215, 0.09], [0.23, 0]], 14)), at(0), olive);
    k.add(lathe([[-0.11, 0.2], [0.11, 0.2]], 12), at(0), shade);
    for (let i = 0; i < 9; i++) k.add(BOLT, at(0.14, 0.2, 0, i / 9 * TAU), steel);
  });
  wheel(IDLER.y, IDLER.z, IDLER.r, true, (at) => {
    k.add(bare(lathe([[0.05, 0.27], [0.185, 0.27], [0.19, 0.225], [0.11, 0.19], [0.115, 0.1], [0.19, 0.075], [0.195, 0]], 16)), at(0), olive);
    k.add(lathe([[-0.185, 0.27], [-0.06, 0.27], [-0.06, 0.1]], 12), at(0), olive);
    for (let i = 0; i < 5; i++) k.add(lathe([[0.1135, 0.034], [0.1145, 0]], 7), at(0, 0.146, 0, i / 5 * TAU), dark);
  });
  for (const z of ROLLERS) wheel(ROLLER_Y, z, ROLLER_R, false, (at) => { k.add(lathe([[-0.16, ROLLER_R], [0.16, ROLLER_R], [0.168, 0]], 9), at(0), rubber); });
  settle(k, 0.03, 0.7);
  return { kit: k, axles };
}

function settle(k, cell, strength, others = []) {
  const keep = ['p', 'n', 't', 'c', 's', 'o', 'i', 'a'].map((name) => [name, k[name].length]);
  for (const [m, at] of others) k.add(m, at, dark);
  k.bake(null, cell, 6, strength);
  for (const [name, n] of keep) k[name].length = n;
}

function cut(k, mud) {
  const g = k.geometry(), n = k.p.length / 3, a = new Uint8Array(n * 2);
  for (let v = 0; v < n; v++) { a[v * 2] = clamp(k.a[v], 0, 1) * 255; a[v * 2 + 1] = clamp(mud(k.p[v * 3 + 1], k.p[v * 3 + 2]), 0, 1) * 255; }
  g.setAttribute('aOcc', new THREE.BufferAttribute(a, 2, true));
  return g;
}

function grimeTexture() {
  const N = 256, a = tileNoise(N, 8, 13), b = tileNoise(N, 27, 29), c = tileNoise(N, 80, 47), d = tileNoise(N, 128, 5), e = tileNoise(N, 5, 91), f = tileNoise(N, 13, 63);
  const lines = new Float32Array(N * N), data = new Uint8Array(N * N * 4);
  let s = 77;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 90; i++) {
    let x = rnd() * N, y = rnd() * N;
    const t = (rnd() - 0.5) * 1.1 + (rnd() < 0.3 ? H : 0), len = 14 + rnd() * 70, power = 0.35 + rnd() * 0.65;
    for (let j = 0; j < len; j++) { x += Math.cos(t); y += Math.sin(t); const q = ((Math.floor(y) % N + N) % N) * N + (Math.floor(x) % N + N) % N; lines[q] = Math.max(lines[q], power * Math.sin(j / len * PI)); }
  }
  for (let q = 0; q < N * N; q++) {
    data[q * 4] = (a[q] * 0.42 + b[q] * 0.33 + c[q] * 0.25) * 255;
    data[q * 4 + 1] = (d[q] * 0.65 + c[q] * 0.35) * 255;
    data[q * 4 + 2] = lines[q] * 255;
    data[q * 4 + 3] = (e[q] * 0.56 + f[q] * 0.32 + b[q] * 0.12) * 255;
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

const HEAD = {
  still: '',
  wheel: 'attribute vec4 aAxle;\nuniform vec4 uSpin;\nvec2 rolled(vec2 q) { float w = (aAxle.w < 0.5 ? uSpin.x : aAxle.w < 1.5 ? uSpin.y : aAxle.w < 2.5 ? uSpin.z : uSpin.w) * aAxle.z; float c = cos(w), s = sin(w); return vec2(q.x * c - q.y * s, q.x * s + q.y * c); }',
  link: 'attribute vec4 aPinA;\nattribute vec4 aPinB;\nuniform vec4 uSlide;\nuniform float uLinks;\nvec2 run, side, spot;\nvoid lay() { float f = aPinB.z > 0.0 ? uSlide.x : uSlide.y; vec2 a = mix(aPinA.xy, aPinA.zw, f), b = mix(aPinA.zw, aPinB.xy, f); run = normalize(b - a); side = vec2(run.y, -run.x); spot = (a + b) * 0.5; }',
};
const NORMAL = {
  still: '#include <beginnormal_vertex>',
  wheel: 'vec3 objectNormal = vec3(normal.x, rolled(normal.yz));',
  link: 'lay();\nvec3 objectNormal = vec3(normal.x, side * normal.y + run * normal.z);',
};
const POINT = {
  still: '#include <begin_vertex>',
  wheel: 'vec3 transformed = vec3(position.x, aAxle.xy + rolled(position.yz - aAxle.xy));',
  link: `vec3 transformed = vec3(aPinB.z * ${AXLE.toFixed(2)} + position.x, spot + side * position.y + run * position.z);`,
};
const SPOT = {
  still: 'vSpot = position;\nvMetre = uv;',
  wheel: 'vSpot = position;\nvMetre = uv;',
  link: 'float own = mod(aPinB.w - (aPinB.z > 0.0 ? uSlide.z : uSlide.w), uLinks) + (aPinB.z > 0.0 ? 0.0 : 111.0);\nvSpot = position + vec3(own * 0.37, own * 1.71, own * 0.93);\nvMetre = uv + vec2(own * 0.317, own * 0.173);',
};

function makeMaterial(kind, shared) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: false, roughness: 1, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec4 aTone;\nattribute vec4 aSurf;\nattribute vec2 aOcc;\nvarying vec4 vTone;\nvarying vec4 vSurf;\nvarying vec2 vOcc;\nvarying vec2 vMetre;\nvarying vec3 vSpot;\nvarying vec3 vFace;\n${HEAD[kind]}`)
      .replace('#include <beginnormal_vertex>', NORMAL[kind])
      .replace('#include <begin_vertex>', `${POINT[kind]}\nvTone = aTone; vSurf = aSurf; vOcc = aOcc; vFace = objectNormal;\n${SPOT[kind]}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D uGrime;
uniform vec2 uHurt;
varying vec4 vTone;
varying vec4 vSurf;
varying vec2 vOcc;
varying vec2 vMetre;
varying vec3 vSpot;
varying vec3 vFace;
float hullHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1137, 0.0973)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
float hullNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hullHash(i), hullHash(i + vec3(1, 0, 0)), f.x), mix(hullHash(i + vec3(0, 1, 0)), hullHash(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(hullHash(i + vec3(0, 0, 1)), hullHash(i + vec3(1, 0, 1)), f.x), mix(hullHash(i + vec3(0, 1, 1)), hullHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`)
      .replace('#include <color_fragment>', `
        vec4 fine = texture2D(uGrime, vMetre * 3.1);
        vec4 broad = texture2D(uGrime, vMetre * 0.71 + 0.37);
        vec4 streak = texture2D(uGrime, vMetre * vec2(1.9, 0.16) + 0.13);
        float big = hullNoise(vSpot * 1.35 + 3.0), mid = hullNoise(vSpot * 3.7 + 11.0);
        float coat = step(0.5, vSurf.x), up = normalize(vFace).y, flatUp = smoothstep(0.35, 0.95, up), wall = 1.0 - smoothstep(0.35, 0.75, abs(up));
        float nook = 1.0 - vOcc.x, solid = smoothstep(0.12, 0.3, vTone.a);
        vec3 tone = vTone.rgb;
        float patches = smoothstep(0.5, 0.56, big * 0.68 + mid * 0.32 + (broad.r - 0.5) * 0.16);
        tone *= mix(vec3(1.0), vec3(0.58, 0.63, 0.6), patches * coat * 0.85);
        tone *= 0.78 + 0.44 * broad.r;
        tone = mix(tone, tone * 1.22 + 0.012, coat * flatUp * smoothstep(0.4, 0.75, broad.a));
        float bend = length(fwidth(normalize(vNormal))) / (length(fwidth(vViewPosition)) + 1e-5);
        float worn = smoothstep(16.0, 62.0, bend) * smoothstep(0.36, 0.6, broad.r * 0.5 + fine.r * 0.5) * vSurf.z;
        worn = max(worn, smoothstep(0.66, 0.72, fine.a * 0.55 + broad.a * 0.5) * 0.8 * coat);
        float rub = fine.b * smoothstep(0.42, 0.62, broad.a) * coat;
        vec3 bare = mix(vec3(0.05, 0.044, 0.04), vec3(0.2, 0.19, 0.18), smoothstep(0.4, 0.7, fine.r));
        tone = mix(tone, bare, worn * 0.78);
        tone = mix(tone, tone * 1.5 + 0.02, rub * 0.5);
        float rust = vSurf.y * smoothstep(0.62 - vSurf.y * 0.36, 0.86 - vSurf.y * 0.3, broad.r * 0.45 + fine.r * 0.25 + mid * 0.3 + worn * 0.1 * coat);
        rust = max(rust, coat * wall * smoothstep(0.6, 0.76, streak.r) * 0.42);
        tone = mix(tone, mix(vec3(0.085, 0.032, 0.012), vec3(0.24, 0.1, 0.038), fine.r), rust * 0.85);
        float dust = flatUp * (0.22 + 0.5 * smoothstep(0.3, 0.75, broad.a)) + nook * 0.35 + vOcc.y * (0.3 + 0.5 * broad.r);
        dust = clamp(dust + coat * wall * smoothstep(0.52, 0.8, streak.a) * 0.2, 0.0, 0.8) * solid * (1.0 - 0.7 * worn);
        tone = mix(tone, vec3(0.185, 0.147, 0.09) * (0.75 + 0.5 * fine.r), dust * 0.62);
        float moss = smoothstep(0.55, 0.7, mid * 0.42 + broad.r * 0.42 + nook * 0.34 + flatUp * 0.1 - vOcc.y * 0.2) * smoothstep(-0.15, 0.4, up + nook * 0.4) * solid * max(coat, smoothstep(0.52, 0.8, vTone.a));
        tone = mix(tone, mix(vec3(0.026, 0.036, 0.01), vec3(0.082, 0.1, 0.027), fine.r * 0.7 + fine.g * 0.3), moss * 0.88);
        float scorch = smoothstep(0.95 - uHurt.x * 0.85, 1.25 - uHurt.x * 0.75, big * 0.6 + mid * 0.4 + uHurt.x * 0.25) * step(0.001, uHurt.x);
        tone = mix(tone, tone * 0.62 + vec3(0.004), uHurt.x * 0.6);
        tone = mix(tone, vec3(0.012, 0.011, 0.01) * (0.7 + 0.8 * broad.r), scorch * 0.9);
        vec3 burnt = mix(vec3(0.007), vec3(0.03, 0.027, 0.025), broad.r * 0.6 + fine.r * 0.4);
        burnt = mix(burnt, vec3(0.062, 0.028, 0.014), smoothstep(0.58, 0.76, mid * 0.6 + fine.r * 0.4) * 0.5);
        burnt = mix(burnt, vec3(0.1, 0.095, 0.09), flatUp * smoothstep(0.5, 0.72, broad.a) * 0.55);
        tone = mix(tone, burnt * (1.0 - nook * 0.6), uHurt.y);
        float soot = max(uHurt.y, scorch * 0.9), matte = max(max(dust, moss), max(rust, soot));
        diffuseColor.rgb = tone;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(mix(mix(vTone.a + (broad.r - 0.5) * 0.3 * solid, 0.44, worn * 0.8), 0.95, matte), 0.04, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mix(mix(vSurf.w, 0.75, worn * 0.7), 0.0, matte * 0.9);')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectSpecular *= vOcc.x * vOcc.x;\nreflectedLight.directSpecular *= mix(1.0, vOcc.x, 0.6);')
      .replace('#include <normal_fragment_maps>', `
        float close = clamp(1.3 - length(fwidth(vMetre)) * 60.0, 0.0, 1.0);
        float bump = (broad.a * 0.0035 * coat + (fine.r * 0.0011 + fine.g * 0.0004) * close + moss * (0.006 + fine.r * 0.006 * close) - worn * 0.0008 + rust * fine.r * 0.0012 * close) * solid;
        vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
        vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
        float dt = dot(sx, r1) * faceDirection;
        vec3 slope = sign(dt) * (dFdx(bump) * r1 + dFdy(bump) * r2);
        normal = normalize(abs(dt) * normal - slope);`);
  };
  mat.customProgramCacheKey = () => `tank-${kind}-1`;
  return mat;
}

export function createTank() {
  const track = belt(), count = track.count;
  const shared = { uGrime: { value: grimeTexture() }, uHurt: { value: new THREE.Vector2() }, uSpin: { value: new THREE.Vector4() }, uSlide: { value: new THREE.Vector4() }, uLinks: { value: count } };
  const still = makeMaterial('still', shared), rolling = makeMaterial('wheel', shared), linked = makeMaterial('link', shared);
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${HEAD.link}`).replace('#include <begin_vertex>', `lay();\n${POINT.link}`);
  };
  depth.customProgramCacheKey = () => 'tank-link-depth-1';
  const trash = [shared.uGrime.value, still, rolling, linked, depth];
  const part = (geometry, material, parent, name) => {
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = true; m.receiveShadow = true; m.name = name;
    parent.add(m); trash.push(geometry);
    return m;
  };
  const node = (parent, at, name) => { const o = new THREE.Object3D(); o.position.set(...at); o.name = name; parent.add(o); return o; };
  const none = () => 0;

  const group = new THREE.Group();
  group.name = 'tank';
  const hull = node(group, [0, 0, 0], 'tank-hull');
  part(cut(buildHull(), (y) => step(1.15, 0.55, y)), still, hull, 'tank-hull-body');
  const turret = node(hull, TURRET, 'tank-turret');
  part(cut(buildTurret(), none), still, turret, 'tank-turret-body');
  const barrel = node(turret, BARREL, 'tank-barrel');
  part(cut(buildMantlet(), none), still, barrel, 'tank-mantlet');
  const slide = node(barrel, [0, 0, 0], 'tank-barrel-slide');
  part(cut(buildBarrel(), none), still, slide, 'tank-barrel-tube');
  const muzzle = node(slide, [0, 0, MUZZLE], 'tank-muzzle');
  const mg = node(turret, HATCH, 'tank-mg');
  part(cut(buildRing(), none), still, mg, 'tank-mg-ring');
  const mgPitch = node(mg, MG_PITCH, 'tank-mg-pitch');
  part(cut(buildGun(), none), still, mgPitch, 'tank-mg-gun');
  const mgMuzzle = node(mgPitch, [0, 0.03, 1.02], 'tank-mg-muzzle');

  const gear = node(group, [0, 0, 0], 'tank-gear'), { kit, axles } = buildWheels(track.phase);
  const wheels = cut(kit, (y) => 0.25 + 0.4 * step(0.9, 0.1, y)), spin = new Float32Array(kit.o.length * 4);
  kit.o.forEach((o, v) => spin.set(axles[o], v * 4));
  wheels.setAttribute('aAxle', new THREE.BufferAttribute(spin, 4));
  part(wheels, rolling, gear, 'tank-wheels');

  const one = new Kit();
  shackle(one);
  for (let v = 0; v < one.a.length; v++) { const o = step(-0.1, 0.045, one.p[v * 3 + 1]); one.a[v] = 0.45 + 0.55 * o; for (let c = 0; c < 3; c++) one.c[v * 4 + c] *= one.a[v]; }
  const base = cut(one, (y) => 0.55 - 0.45 * step(0.02, 0.05, y)), links = new THREE.InstancedBufferGeometry();
  for (const name of Object.keys(base.attributes)) links.setAttribute(name, base.attributes[name]);
  links.setIndex(base.index);
  const A = new Float32Array(count * 8), B = new Float32Array(count * 8), pin = (k) => track.pins[(k + count) % count];
  for (let s = 0; s < 2; s++) for (let k = 0; k < count; k++) { const o = (s * count + k) * 4; A.set([...pin(k), ...pin(k + 1)], o); B.set([...pin(k + 2), s ? -1 : 1, k], o); }
  links.setAttribute('aPinA', new THREE.InstancedBufferAttribute(A, 4)); links.setAttribute('aPinB', new THREE.InstancedBufferAttribute(B, 4));
  links.instanceCount = count * 2;
  links.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.52, 0), 3.65);
  links.boundingBox = new THREE.Box3(new THREE.Vector3(-1.7, 0, -3.2), new THREE.Vector3(1.7, 1.05, 3.2));
  part(links, linked, gear, 'tank-tracks').customDepthMaterial = depth;

  const far = [0, 0, 0, 0], limit = [0.42 * ROAD_R * TAU / 6, 0.45 * track.pitch];
  const spare = (v) => v - clamp(v, -0.03, 0.03);
  const roll = (v, dt, max) => clamp((v || 0) * dt, -max, max);
  function update(dt, state = {}) {
    const d = clamp(dt || 0, 0, 0.1);
    far[0] += roll(state.left, d, limit[0]); far[1] += roll(state.right, d, limit[0]);
    far[2] += roll(state.left, d, limit[1]); far[3] += roll(state.right, d, limit[1]);
    shared.uSpin.value.set(far[0], far[1], far[2] * PITCH / track.pitch, far[3] * PITCH / track.pitch);
    const a = far[2] / track.pitch, b = far[3] / track.pitch, fa = Math.floor(a), fb = Math.floor(b);
    shared.uSlide.value.set(a - fa, b - fb, ((fa % count) + count) % count, ((fb % count) + count) % count);
    gear.rotation.set(spare(hull.rotation.x), 0, spare(hull.rotation.z));
    slide.position.z = -RECOIL * clamp(state.recoil || 0, 0, 1);
    shared.uHurt.value.set(clamp(state.damage || 0, 0, 1), state.dead ? 1 : 0);
  }
  update(0);

  return { group, hull, turret, barrel, muzzle, mg, mgPitch, mgMuzzle, update, dispose() { for (const t of trash) t.dispose(); } };
}
