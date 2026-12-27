import { box, cylinder, liftSurface, roundedBox, superLoft, T, THREE } from './kit.mjs';
import { M, PI, quiet, shapeRings, skin, UV } from './shape.mjs';

const lerp = (a, b, t) => a + (b - a) * t;
const at3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

function sampleRows(rows, s) {
  let i = 0;
  while (i < rows.length - 2 && s > rows[i + 1][0]) i++;
  const a = rows[i];
  const b = rows[i + 1];
  const t = Math.min(1, Math.max(0, (s - a[0]) / (b[0] - a[0])));
  return a.map((v, j) => lerp(v, b[j], t));
}

export function surface(keys, options) {
  const rings = shapeRings(keys, { ...options, step: 0.12 });
  const first = keys[0].s;
  const last = keys[keys.length - 1].s;
  const half = options.closed ? rings[0].length : rings[0].length / 2 + 1;
  const lines = rings.map((ring) => {
    const pts = ring.slice(0, half);
    if (options.closed) pts.push(ring[0]);
    const lengths = [0];
    for (let i = 1; i < pts.length; i++) lengths.push(lengths[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return { pts, lengths, total: lengths[lengths.length - 1] };
  });
  const stations = [];
  for (let i = 0; i < keys.length - 1; i++) {
    const parts = Math.max(1, Math.round((keys[i + 1].s - keys[i].s) / 0.12));
    for (let j = 0; j < parts; j++) stations.push(keys[i].s + ((keys[i + 1].s - keys[i].s) * j) / parts);
  }
  stations.push(last);
  const onLine = (line, u) => {
    const d = Math.min(1, Math.max(0, u)) * line.total;
    let i = 0;
    while (i < line.lengths.length - 2 && d > line.lengths[i + 1]) i++;
    const span = line.lengths[i + 1] - line.lengths[i] || 1;
    return at3(line.pts[i], line.pts[i + 1], (d - line.lengths[i]) / span);
  };
  const raw = (s, u) => {
    const v = Math.min(last, Math.max(first, s));
    let i = 0;
    while (i < stations.length - 2 && v > stations[i + 1]) i++;
    const t = (v - stations[i]) / (stations[i + 1] - stations[i]);
    return at3(onLine(lines[i], u), onLine(lines[i + 1], u), t);
  };
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const f = (s, u, lift = 0) => {
    const p = raw(s, u);
    if (!lift) return p;
    const p1 = raw(s - 0.12, u);
    const p2 = raw(s + 0.12, u);
    const q1 = raw(s, u - 0.012);
    const q2 = raw(s, u + 0.012);
    a.set(p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]);
    b.set(q2[0] - q1[0], q2[1] - q1[1], q2[2] - q1[2]);
    a.cross(b).normalize();
    if (!Number.isFinite(a.x) || a.lengthSq() < 0.5) return p;
    return [p[0] + a.x * lift * f.sign, p[1] + a.y * lift * f.sign, p[2] + a.z * lift * f.sign];
  };
  f.sign = 1;
  const mid = (first + last) / 2;
  const line = lines[Math.floor(lines.length / 2)];
  const c = [0, 0];
  for (const p of line.pts) {
    c[0] += options.closed ? p[0] / line.pts.length : 0;
    c[1] += p[1] / line.pts.length;
  }
  const u = options.closed ? 0.3 : 0.25;
  const p0 = f(mid, u);
  const p1 = f(mid, u, 0.1);
  if ((p1[0] - p0[0]) * (p0[0] - c[0]) + (p1[1] - p0[1]) * (p0[1] - c[1]) < 0) f.sign = -1;
  f.range = [first, last];
  return f;
}

export function patch(k, f, rows, { lift = 0.06, bevel = 0.05, material = 'hull', step = 0.4, nu = 6, ends = 1, sink = 0.05, hit = false } = {}) {
  const s0 = rows[0][0];
  const s1 = rows[rows.length - 1][0];
  const inner = new Set(rows.slice(1, -1).map((r) => r[0]));
  const along = [];
  const n = Math.max(1, Math.round((s1 - s0) / step));
  for (let i = 0; i <= n; i++) along.push(s0 + ((s1 - s0) * i) / n);
  for (const s of inner) {
    const j = along.findIndex((v, i) => i > 0 && i < along.length - 1 && Math.abs(v - s) < (s1 - s0) / n / 2);
    if (j >= 0) along[j] = s;
    else along.push(s);
  }
  along.sort((a, b) => a - b);
  const rowsAt = [
    { s: s0, h: -sink },
    { s: s0, h: lift * 0.45 },
    { s: s0 + bevel * ends, h: lift },
    ...along.filter((s) => s > s0 + bevel * ends + 0.04 && s < s1 - bevel * ends - 0.04).map((s) => ({ s, h: lift })),
    { s: s1 - bevel * ends, h: lift },
    { s: s1, h: lift * 0.45 },
    { s: s1, h: -sink },
  ];
  const grid = rowsAt.map(({ s, h }) => {
    const [, lo, hi] = sampleRows(rows, s);
    const a = f(s, lo);
    const b = f(s, hi);
    const width = Math.max(0.05, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
    const e = Math.min(0.3, bevel / width) * (hi - lo);
    const us = [[lo, -sink], [lo, h < 0 ? h : Math.min(h, lift * 0.45)], [lo + e, h]];
    for (let j = 1; j < nu; j++) us.push([lerp(lo + e, hi - e, j / nu), h]);
    us.push([hi - e, h], [hi, h < 0 ? h : Math.min(h, lift * 0.45)], [hi, -sink]);
    return us.map(([u, l]) => f(s, u, l));
  });
  const pos = [];
  const cols = grid[0].length;
  const push = (...v) => v.forEach((p) => pos.push(p[0], p[1], p[2]));
  for (let i = 0; i < grid.length - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = grid[i][j];
      const b = grid[i + 1][j];
      const c = grid[i][j + 1];
      const d = grid[i + 1][j + 1];
      if (f.sign > 0) push(a, b, c, b, d, c);
      else push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return quiet(() => k.add(material, g, undefined, { hit, slices: 1 }));
}

export function ribbon(k, f, path, { width = 0.05, lift = 0.02, material = 'glow', step = 0.25 } = {}) {
  const pts = [];
  for (let i = 0; i < path.length - 1; i++) {
    const [s0, u0] = path[i];
    const [s1, u1] = path[i + 1];
    const a = f(s0, u0);
    const b = f(s1, u1);
    const n = Math.max(1, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / step));
    for (let j = i ? 1 : 0; j <= n; j++) pts.push([lerp(s0, s1, j / n), lerp(u0, u1, j / n)]);
  }
  const p = pts.map(([s, u]) => new THREE.Vector3(...f(s, u, lift)));
  const q = pts.map(([s, u]) => new THREE.Vector3(...f(s, u)));
  const pos = [];
  const pairs = p.map((c, i) => {
    const t = new THREE.Vector3().subVectors(p[Math.min(p.length - 1, i + 1)], p[Math.max(0, i - 1)]);
    const normal = new THREE.Vector3().subVectors(c, q[i]).normalize();
    const side = t.cross(normal).normalize().multiplyScalar(width / 2);
    return [c.clone().add(side), c.clone().sub(side)];
  });
  for (let i = 0; i < pairs.length - 1; i++) {
    const [a, b] = pairs[i];
    const [c, d] = pairs[i + 1];
    for (const v of [a, c, b, b, c, d]) pos.push(v.x, v.y, v.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  quiet(() => k.add(material, g, undefined, { hit: false, crease: 60 }));
}

export function channel(k, f, path, { width = 0.05, lift = 0.02, rim = 2.6 } = {}) {
  ribbon(k, f, path, { width: width * rim, lift, material: 'dark' });
  ribbon(k, f, path, { width, lift: lift + 0.008 });
}

function between(stations, x) {
  let i = 0;
  while (i < stations.length - 2 && x > stations[i + 1].x + 1e-6) i++;
  const a = stations[i];
  const b = stations[i + 1];
  const t = Math.min(1, Math.max(0, (x - a.x) / (b.x - a.x)));
  return { x, y: lerp(a.y ?? 0, b.y ?? 0, t), s: lerp(a.s, b.s, t), end: lerp(a.end, b.end, t), t: lerp(a.t, b.t, t), rake: lerp(a.rake || 0, b.rake || 0, t) };
}

function turn(st, vertical) {
  return vertical ? { ...st, y: st.x, x: st.y ?? 0 } : st;
}

export function blades(k, Z, stations, { cuts = [], gap = 0.09, stagger = 0, edge = 0.05, glow = true, material = 'hull', vertical = false, points = 11, slices = null, hit = true, rake = 0 } = {}) {
  if (rake) {
    const from = stations[0].x;
    const full = cuts.length ? cuts[0] : stations[stations.length - 1].x;
    stations = stations.map((q) => ({ ...q, rake: rake * Math.min(1, (q.x - from) / (full - from)) }));
    for (const c of cuts) if (!stations.some((q) => Math.abs(q.x - c) < 0.02)) stations = [...stations, between(stations, c)].sort((a, b) => a.x - b.x);
  }
  const x0 = stations[0].x;
  const x1 = stations[stations.length - 1].x;
  const marks = [x0, ...cuts, x1];
  const out = [];
  const lift = (list, material2, options = {}) =>
    k.add(material2, liftSurface(list.map((q) => {
      const p = turn(q, vertical);
      return { ...p, z: Z(q.s), chord: q.end - q.s };
    }), { points: options.points ?? points, vertical, uvScale: UV }), undefined, { uv: 'keep', crease: 30, hit: options.hit ?? false, slices: options.slices ?? null });
  const lap = Math.min(0.03, gap * 0.25);
  for (let i = 0; i < marks.length - 1; i++) {
    const a = marks[i] - (i ? lap : 0);
    const b = marks[i + 1];
    const shift = (q) => ({ ...q, s: q.s + stagger * i, end: q.end + stagger * i });
    const list = [between(stations, a), ...stations.filter((q) => q.x > a + 0.02 && q.x < b - 0.02), between(stations, b)].map(shift);
    out.push(lift(list, material, { hit, slices }));
    if (edge) {
      lift(list.map((q) => ({ ...q, s: q.s - edge * 0.55, end: q.s + edge * 1.1, t: 0.34 })), glow === true || glow === 'edge' ? 'glow' : 'metal', { points: 3 });
    }
    if (i && glow) {
      const band = (half, from, to, over) => [between(stations, marks[i] - half), between(stations, marks[i] + half)].map((q) => {
        const c = q.end - q.s;
        const m = stagger * (i - 0.5);
        return { ...q, s: q.s + c * from + m, end: q.end - c * to + m, t: q.t * over };
      });
      lift(band(gap * 0.62, 0.03, 0.05, 1.36), 'dark', { points });
      if (glow !== 'edge') lift(band(gap * 0.22, 0.07, 0.1, 1.72), 'glow', { points: 9 });
    }
  }
  return out;
}

export function revolve(k, material, [x, y, z], profile, { segments = 32, inward = false, caps = [false, false], squash = 1, crease = 26, from = 0, sides = 0 } = {}) {
  const n = sides || segments;
  const rings = profile.map(([r, dz]) => Array.from({ length: n }, (_, j) => {
    const a = from + (j / n) * PI * 2;
    return [x + Math.cos(a) * r, y + Math.sin(a) * r * squash, z + dz];
  }));
  return quiet(() => k.add(material, skin(rings, { caps, inward }), undefined, { uv: 'triplanar', hit: false, crease }));
}

export function ringBand(k, material, at, r, width, thick, options = {}) {
  return revolve(k, material, at, [[r, width / 2], [r + thick, width / 2 - thick * 0.4], [r + thick, -width / 2 + thick * 0.4], [r, -width / 2]], options);
}

export function paddles(k, { x, y, z, radius, length, count = 8, gap = 0.12, exit = 0.92, thick = 0.09, material = 'metal', rot = 0, taper = 0.45, back = 'dark' }) {
  const across = Math.max(3, Math.round(48 / count));
  const rows = [
    [0, 1, 1],
    [0.18, 1.03, 1],
    [0.55, lerp(1, exit, 0.45), 1],
    [0.84, lerp(1, exit, 0.88), lerp(1, taper, 0.35)],
    [1, exit, taper],
  ];
  for (let i = 0; i < count; i++) {
    const c = rot + ((i + 0.5) / count) * PI * 2;
    const half = (PI / count) * (1 - gap);
    const ring = (t, f, w, inset = 0) => {
      const r = radius * f - inset;
      const th = thick * (1 - 0.45 * t);
      const pts = [];
      for (let j = 0; j <= across; j++) {
        const a = c + half * w * (1 - (2 * j) / across);
        pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r, z - t * length]);
      }
      for (let j = across; j >= 0; j--) {
        const a = c + half * w * (1 - (2 * j) / across) * 0.97;
        pts.push([x + Math.cos(a) * (r - th), y + Math.sin(a) * (r - th), z - t * length]);
      }
      return pts;
    };
    quiet(() => k.add(material, skin(rows.map(([t, f, w]) => ring(t, f, w))), undefined, { hit: false, crease: 28 }));
    if (back) {
      const mid = c;
      const r = radius * 1.015;
      const w = 0.16 * radius;
      const strip = [0.12, 0.4, 0.7].map((t) => {
        const f = t < 0.55 ? lerp(1.03, lerp(1, exit, 0.45), (t - 0.18) / 0.37) : lerp(lerp(1, exit, 0.45), lerp(1, exit, 0.88), (t - 0.55) / 0.29);
        const rr = r * f + 0.012;
        const px = -Math.sin(mid) * w * 0.5;
        const py = Math.cos(mid) * w * 0.5;
        const cx = x + Math.cos(mid) * rr;
        const cy = y + Math.sin(mid) * rr;
        const cz = z - t * length;
        const ix = -Math.cos(mid) * 0.05;
        const iy = -Math.sin(mid) * 0.05;
        return [[cx + px, cy + py, cz], [cx - px, cy - py, cz], [cx - px + ix, cy - py + iy, cz], [cx + px + ix, cy + py + iy, cz]];
      });
      quiet(() => k.add(back, skin(strip), undefined, { hit: false, crease: 20 }));
    }
  }
}

export function throat(k, { x, y, z, radius, depth, glowAt = 0.55, ring = true, sides = 0, squash = 1 }) {
  revolve(k, 'dark', [x, y, z], [[radius, 0], [radius * 0.9, depth * 0.35], [radius * 0.74, depth]], { inward: true, sides, squash });
  revolve(k, 'dark', [x, y, z], [[0.001, depth * 1.02], [radius * 0.76, depth * 1.02]], { sides, squash });
  quiet(() => k.add('engine', cylinder(radius * 0.7, radius * 0.7, 0.03, sides || 28), T([x, y, z + depth * 0.92], [0, 0, 0], [1, squash, 1]), { hit: false }));
  if (ring) ringBand(k, 'dark', [x, y, z + depth * glowAt], radius * 0.34, 0.12, 0.05, { segments: 20, squash });
}

export function ionDrive(k, { x, y, z, radius, length, rings = 3, vanes = 6, squash = 1, sides = 0, segments = 32 }) {
  const R = radius;
  const L = length;
  const opt = { segments, squash, sides, from: sides ? PI / sides : 0 };
  revolve(k, 'plate', [x, y, z], [[R * 0.98, 0.18], [R * 1.05, 0.02], [R * 1.05, -L * 0.1], [R * 0.9, -L * 0.13]], opt);
  const n = rings;
  const a = 0.13;
  const b = 0.62;
  for (let i = 0; i < n; i++) {
    const t0 = lerp(a, b, i / n);
    const t1 = lerp(a, b, (i + 1) / n);
    const r = R * lerp(0.9, 0.78, i / n);
    revolve(k, 'glow', [x, y, z], [[r, -L * t0], [r, -L * lerp(t0, t1, 0.36)]], opt);
    revolve(k, 'plate', [x, y, z], [
      [r * 0.97, -L * lerp(t0, t1, 0.34)],
      [r * 1.12, -L * lerp(t0, t1, 0.4)],
      [r * 1.14, -L * lerp(t0, t1, 0.62)],
      [r * 1.08, -L * lerp(t0, t1, 0.94)],
      [r * 0.92, -L * t1],
    ], opt);
  }
  const r2 = R * 0.78;
  revolve(k, 'metal', [x, y, z], [
    [r2 * 0.96, -L * 0.62],
    [r2 * 1.16, -L * 0.68],
    [r2 * 1.22, -L * 0.9],
    [r2 * 1.14, -L],
    [r2 * 1.04, -L * 0.985],
  ], opt);
  revolve(k, 'dark', [x, y, z], [[r2 * 1.04, -L * 0.985], [r2 * 0.98, -L * 0.8], [r2 * 0.84, -L * 0.5], [r2 * 0.8, -L * 0.42]], { ...opt, inward: true });
  revolve(k, 'glow', [x, y, z], [[r2 * 1.0, -L * 0.9], [r2 * 0.985, -L * 0.85]], { ...opt, inward: true });
  quiet(() => {
    k.add('engine', cylinder(r2 * 0.9, r2 * 0.9, 0.03, sides || segments), T([x, y, z - L * 0.68], [0, 0, sides ? PI / sides : 0], [1, 1, 1]).multiply(T([0, 0, 0], [0, 0, 0], [1, sides ? 1 : squash, 1])), { hit: false });
    for (let i = 0; i < vanes; i++) {
      const q = (i / vanes) * PI * 2 + PI / vanes;
      const d = r2 * 0.62;
      k.add('dark', box(r2 * 0.72, 0.045, L * 0.14), T([x + Math.cos(q) * d, y + Math.sin(q) * d * squash, z - L * 0.77], [0, 0, Math.atan2(Math.sin(q) * squash, Math.cos(q))], [squash < 1 ? 0.5 + 0.5 * Math.abs(Math.cos(q)) + (1 - Math.abs(Math.cos(q))) * (squash - 0.5) : 1, 1, 1]), { hit: false });
    }
  });
  revolve(k, 'metal', [x, y, z], [[R * 0.24, -L * 0.6], [R * 0.22, -L * 0.74], [R * 0.12, -L * 0.9], [0.001, -L * 1.02]], { segments: 18, squash });
  ringBand(k, 'glow', [x, y, z - L * 0.79], R * 0.2, 0.05, 0.02, { segments: 18, squash });
}

export function flatNozzle(k, Z, { cx, half, s0, length, y0 = 0.42, y1 = -0.48, exit = 0.16, tooth = 0.5, split = 1, glow = false }) {
  const mid = (y0 + y1) / 2;
  for (const sign of [1, -1]) {
    const y = sign > 0 ? y0 : y1;
    const ye = mid + sign * exit;
    for (let i = 0; i < split; i++) {
      const g = split > 1 ? 0.03 : 0;
      const a = cx - half + ((2 * half) / split) * i + g;
      const b = cx - half + ((2 * half) / split) * (i + 1) - g;
      const c = (a + b) / 2;
      const h = (b - a) / 2;
      const edge = (x) => s0 + length + tooth * (1 - Math.abs(x - c) / h);
      const rings = [a, (a + c) / 2, c, (c + b) / 2, b].map((x) => {
        const e = edge(x);
        return [
          [x, y, Z(s0)],
          [x, lerp(y, ye, 0.42), Z(s0 + length * 0.5)],
          [x, ye, Z(e)],
          [x, ye - sign * 0.03, Z(e - 0.02)],
          [x, lerp(y, ye, 0.42) - sign * 0.16, Z(s0 + length * 0.5)],
          [x, y - sign * 0.16, Z(s0)],
        ];
      });
      quiet(() => {
        k.add('plate', skin(rings), undefined, { uv: 'keep', hit: false, crease: 20 });
        const tilt = Math.atan2(y - ye, length) * 1;
        for (const f of split > 1 ? [0] : [-0.5, 0, 0.5]) k.add('dark', box(split > 1 ? h * 0.7 : 0.05, 0.03, length * 0.62), T([c + h * f, lerp(y, ye, 0.46) + sign * 0.015, Z(s0 + length * 0.5)], [tilt, 0, 0]), { hit: false });
        if (glow) k.add('glow', box(h * 1.5, 0.03, 0.06), T([c, y - sign * 0.005, Z(s0 + 0.16)]), { hit: false });
      });
    }
  }
  for (const x of [cx - half - 0.045, cx + half + 0.045]) {
    const side = (w, t, b, s) => [[x - w, t, Z(s)], [x + w, t, Z(s)], [x + w, b, Z(s)], [x - w, b, Z(s)]];
    quiet(() => k.add('plate', skin([side(0.05, y0 + 0.02, y1 - 0.02, s0 - 0.1), side(0.045, lerp(y0, mid, 0.25), lerp(y1, mid, 0.25), s0 + length * 0.55), side(0.02, mid + 0.06, mid - 0.06, s0 + length * 1.02)]), undefined, { hit: false, crease: 20 }));
  }
  k.add('dark', box(half * 2, (y0 - y1) * 0.9, 0.04), T([cx, mid, Z(s0 + 0.12)]), { hit: false });
  k.add('engine', box(half * 1.6, (y0 - y1) * 0.42, 0.04), T([cx, mid, Z(s0 + 0.2)]), { hit: false });
}

export function collar(k, ring, { material = 'plate', grow = 0.07, depth = 0.6, ahead = 0.03, glow = false } = {}) {
  const c = [0, 0, 0];
  for (const p of ring) for (let i = 0; i < 3; i++) c[i] += p[i] / ring.length;
  const size = Math.max(...ring.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])));
  const at = (g, dz) => ring.map((p) => {
    const dx = p[0] - c[0];
    const dy = p[1] - c[1];
    const d = Math.hypot(dx, dy) || 1;
    return [p[0] + (dx / d) * g * size, p[1] + (dy / d) * g * size, p[2] + dz];
  });
  quiet(() => {
    k.add(material, skin([at(-0.03, ahead * 0.6), at(0.0, ahead), at(grow, -depth * 0.12), at(grow * 1.15, -depth * 0.6), at(-0.05, -depth)], { caps: [false, false] }), undefined, { hit: false, crease: 24 });
    k.add('dark', skin([at(-0.03, ahead * 0.6), at(-0.09, -0.12), at(-0.12, -0.5)], { caps: [false, false], inward: true }), undefined, { hit: false, crease: 24 });
    if (glow) k.add('glow', skin([at(grow * 1.2, -depth * 0.34), at(grow * 1.24, -depth * 0.36), at(grow * 1.24, -depth * 0.44), at(grow * 1.2, -depth * 0.46)], { caps: [false, false] }), undefined, { hit: false });
  });
}

export function pod(k, material, x, y, zs, { e = 3, segments = 20, tilt = 0 } = {}) {
  k.within(T([x, y, 0], [0, 0, tilt]), () => {
    k.add(material, superLoft(zs.map(([z, w, h, dy = 0, dx = 0]) => ({ z, w, h, y: dy, x: dx, e })), { segments, uvScale: UV }), undefined, { uv: 'keep', hit: false, crease: 24 });
  });
}

export function rotary(k, x, y, z, { length = 1, radius = 0.1, barrels = 5 } = {}) {
  for (let i = 0; i < barrels; i++) {
    const a = (i / barrels) * PI * 2;
    k.add('metal', cylinder(radius * 0.26, radius * 0.26, length, 8), T([x + Math.cos(a) * radius * 0.6, y + Math.sin(a) * radius * 0.6, z - length / 2]), { hit: false });
  }
  for (const f of [0.08, 0.5]) k.add('dark', cylinder(radius, radius, 0.07, 18), T([x, y, z - length * f]), { hit: false });
  k.marker('muzzle', [x, y, z + 0.15]);
}

export function emitter(k, x, y, z, { length = 1.6, radius = 0.11, coils = 5 } = {}) {
  for (const f of [1, -1]) {
    k.add('dark', superLoft([
      { z, w: radius * 0.75, h: radius * 0.18, y: f * radius * 0.62, x: 0, e: 6 },
      { z: z - length * 0.12, w: radius * 0.95, h: radius * 0.34, y: f * radius * 0.72, x: 0, e: 6 },
      { z: z - length, w: radius * 1.05, h: radius * 0.42, y: f * radius * 0.78, x: 0, e: 6 },
    ], { segments: 12 }), T([x, y, 0]), { hit: false });
  }
  k.add('glow', box(radius * 0.7, radius * 0.5, length * 0.92), T([x, y, z - length * 0.52]), { hit: false });
  for (let i = 0; i < coils; i++) {
    const t = 0.24 + (i / coils) * 0.72;
    k.add('metal', roundedBox(radius * 2.5, radius * 2.7, length * 0.055, radius * 0.4, 1), T([x, y, z - length * t]), { hit: false });
  }
  k.marker('muzzle', [x, y, z + 0.1]);
}

export function lance(k, x, y, z, { length = 3, radius = 0.13, coils = 4, tilt = 0 } = {}) {
  k.within(T([x, y, 0], [0, 0, tilt]), () => {
    for (const f of [1, -1]) {
      k.add('plate', superLoft([
        { z, w: radius * 0.12, h: radius * 0.1, y: f * radius * 1.25 },
        { z: z - length * 0.16, w: radius * 0.42, h: radius * 0.34, y: f * radius * 1.3 },
        { z: z - length * 0.55, w: radius * 0.62, h: radius * 0.5, y: f * radius * 1.35 },
        { z: z - length, w: radius * 0.8, h: radius * 0.7, y: f * radius * 1.2 },
      ].map((q) => ({ ...q, x: 0, e: 4 })), { segments: 14 }), undefined, { hit: false });
    }
    k.add('glow', cylinder(radius * 0.2, radius * 0.42, length * 0.86, 10), T([0, 0, z - length * 0.5]), { hit: false });
    for (let i = 0; i < coils; i++) {
      const t = 0.42 + (i / coils) * 0.52;
      ringBand(k, 'dark', [0, 0, z - length * t], radius * 0.62, 0.1, radius * 0.34, { sides: 8, crease: 10 });
    }
    k.marker('muzzle', [0, 0, z + 0.05]);
  });
}

export function missile(k, x, y, z, { length = 2.6, radius = 0.085, span = 0.24 } = {}) {
  k.add('secondary', superLoft([
    { z: z + length / 2, w: 0.01, h: 0.01 },
    { z: z + length / 2 - 0.16, w: radius * 0.7, h: radius * 0.7 },
    { z: z + length / 2 - 0.4, w: radius, h: radius },
    { z: z - length / 2, w: radius, h: radius },
  ].map((q) => ({ ...q, x, y, e: 2 })), { segments: 14 }), undefined, { hit: false });
  k.add('dark', cylinder(radius * 1.03, radius * 1.03, 0.08, 14), T([x, y, z + length / 2 - 0.44]), { hit: false });
  for (const r of [PI / 4, -PI / 4]) {
    k.add('secondary', box(span * 2, 0.014, 0.3), T([x, y, z - length / 2 + 0.2], [0, 0, r]), { hit: false });
    k.add('secondary', box(span * 1.5, 0.014, 0.2), T([x, y, z + length * 0.16], [0, 0, r]), { hit: false });
  }
}

export function rail(k, x, y, z, { length = 2, drop = 0.3, load = true } = {}) {
  k.add('plate', superLoft([
    { z: z + length * 0.5, w: 0.015, h: drop / 2 },
    { z: z + length * 0.3, w: 0.07, h: drop / 2 },
    { z: z - length * 0.34, w: 0.07, h: drop / 2 },
    { z: z - length * 0.5, w: 0.015, h: drop / 2 },
  ].map((q) => ({ ...q, x, y: y - drop / 2, e: 5 })), { segments: 14 }), undefined, { hit: false });
  k.add('dark', roundedBox(0.12, 0.09, length * 1.05, 0.03, 1), T([x, y - drop - 0.02, z]), { hit: false });
  if (load) missile(k, x, y - drop - 0.17, z + 0.1, { length: length * 1.25 });
  k.marker('pylon', [x, y - drop - 0.3, z]);
}

export function bay(k, x, y, z, { width = 0.42, height = 0.3, length = 3.4, tilt = 0, glow = false } = {}) {
  k.within(T([x, y, z], [0, 0, tilt]), () => {
    const L = length / 2;
    const ring = (w, top, bottom, zz) => [[-w, top, zz], [w, top, zz], [w * 1.04, lerp(top, bottom, 0.45), zz], [w * 0.7, bottom, zz], [-w * 0.7, bottom, zz], [-w * 1.04, lerp(top, bottom, 0.45), zz]];
    quiet(() => {
      k.add('hull', skin([ring(width * 0.35, 0.02, -0.03, L), ring(width * 0.8, 0.02, -height * 0.72, L * 0.62), ring(width, 0.02, -height, L * 0.3), ring(width, 0.02, -height, -L * 0.45), ring(width * 0.75, 0.02, -height * 0.55, -L * 0.8), ring(width * 0.3, 0.02, -0.03, -L)]), undefined, { hit: false, crease: 12 });
      k.add('dark', box(0.03, 0.02, length * 0.42), T([0, -height - 0.005, -L * 0.08]), { hit: false });
      for (const d of [L * 0.34, -L * 0.5]) k.add('dark', box(width * 1.36, 0.02, 0.035), T([0, -height - 0.005, d]), { hit: false });
      if (glow) k.add('glow', box(width * 0.7, 0.03, 0.05), T([0, -height * 0.8, L * 0.52], [0.7, 0, 0]), { hit: false });
    });
    k.marker('pylon', [0, -height - 0.15, 0]);
  });
}

export function energyRack(k, x, y, z, { length = 2.6, cells = 3, tilt = 0, spread = 0.26, drop = 0.16 } = {}) {
  k.within(T([x, y, z], [0, 0, tilt]), () => {
    const w = ((cells - 1) * spread) / 2;
    for (const f of [0.33, -0.36]) {
      k.add('plate', roundedBox(w * 2 + 0.36, 0.1, 0.24, 0.04, 1), T([0, -drop + 0.06, length * f]), { hit: false });
      for (let i = 0; i < cells; i++) k.add('dark', roundedBox(0.2, 0.17, 0.16, 0.05, 1), T([-w + i * spread, -drop - 0.02, length * f]), { hit: false });
    }
    k.add('dark', roundedBox(w * 1.3 + 0.12, 0.16, length * 0.86, 0.05, 1), T([0, -drop * 0.35, 0]), { hit: false });
    for (let i = 0; i < cells; i++) {
      const cx = -w + i * spread;
      k.add('glow', cylinder(0.052, 0.052, length * 0.72, 10), T([cx, -drop - 0.03, -0.02 * length]), { hit: false });
      k.add('plate', superLoft([
        { z: length * 0.58, w: 0.008, h: 0.008 },
        { z: length * 0.46, w: 0.055, h: 0.055 },
        { z: length * 0.36, w: 0.08, h: 0.08 },
      ].map((q) => ({ ...q, x: cx, y: -drop - 0.03, e: 2 })), { segments: 10 }), undefined, { hit: false });
      k.add('plate', cylinder(0.075, 0.05, 0.22, 10), T([cx, -drop - 0.03, -length * 0.43]), { hit: false });
    }
    k.marker('pylon', [0, -drop - 0.3, 0]);
  });
}

export { T };
export const scaled = (v) => v / M;

const QUILLS = {
  feather: [[0, 0.62], [0.08, 0.8], [0.3, 1], [0.62, 0.94], [0.86, 0.62], [1, 0.06]],
  blade: [[0, 0.7], [0.1, 0.84], [0.34, 1], [0.66, 0.78], [0.88, 0.42], [1, 0.04]],
};

function quillRings(length, width, { sweep, droop, thick, back = 0.42, from = 0, to = 1, inset = 0, shape = 'feather' }) {
  return QUILLS[shape].map(([t, f]) => {
    const w = (width / 2) * f;
    const x = sweep * length * t * t;
    const y = -droop * length * t * t;
    const h = thick * (1 - 0.55 * t);
    const lag = t > 0.6 ? (t - 0.6) * back * width : 0;
    const l = -w + inset;
    const a = l + (2 * w) * from;
    const b = l + (2 * w) * to;
    return [
      [x + a, y, -length * t + lag * (from < 0.5 ? 1 : 0)],
      [x + lerp(a, b, 0.24), y + h, -length * t + lag * 0.5],
      [x + lerp(a, b, 0.72), y + h, -length * t],
      [x + b, y, -length * t],
      [x + lerp(a, b, 0.72), y - h, -length * t],
      [x + lerp(a, b, 0.24), y - h, -length * t + lag * 0.5],
    ];
  });
}

export function quill(k, root, yaw, pitch, roll, length, width, { material = 'hull', glow = false, sweep = 0, droop = 0.03, thick = 0.03, side = 1, shape = 'feather' } = {}) {
  const m = new THREE.Matrix4().makeTranslation(...root).multiply(new THREE.Matrix4().makeRotationY(yaw)).multiply(new THREE.Matrix4().makeRotationX(pitch)).multiply(new THREE.Matrix4().makeRotationZ(roll));
  const o = { sweep, droop, thick, shape };
  quiet(() => {
    k.add(material, skin(quillRings(length, width, o), { uvScale: UV * 1.6 }), m, { uv: 'keep', hit: false, crease: 14 });
    if (glow) {
      const e = quillRings(length * 0.985, width, { ...o, thick: thick * 0.5 }).slice(1, -1);
      const line = e.map((r) => {
        const p = side > 0 ? r[3] : r[0];
        const w = 0.05;
        return [[p[0] + side * w, p[1], p[2]], [p[0] - side * 0.012, p[1] + 0.014, p[2]], [p[0] - side * 0.012, p[1] - 0.014, p[2]]];
      });
      k.add('glow', skin(line), m, { hit: false, crease: 60 });
    }
  });
}
