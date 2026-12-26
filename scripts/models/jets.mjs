import { box, cylinder, Kit, lathe, liftSurface, roundedBox, signedVolume, sphere, superLoft, T, THREE, torus } from './kit.mjs';

const PI = Math.PI;
const M = 0.7;
const UV = 0.21;
let coarse = false;

function monotone(xs, ys) {
  const n = xs.length;
  const d = [];
  const m = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  for (let i = 0; i < n; i++) {
    if (i === 0) m.push(d[0]);
    else if (i === n - 1) m.push(d[n - 2]);
    else if (d[i - 1] * d[i] <= 0) m.push(0);
    else {
      const h0 = xs[i] - xs[i - 1];
      const h1 = xs[i + 1] - xs[i];
      const w1 = 2 * h1 + h0;
      const w2 = h1 + 2 * h0;
      m.push((w1 + w2) / (w1 / d[i - 1] + w2 / d[i]));
    }
  }
  return (x) => {
    let i = 0;
    while (i < n - 2 && x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i];
    const t = Math.min(1, Math.max(0, (x - xs[i]) / h));
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

function centripetal(p0, p1, p2, p3, t) {
  const gap = (a, b) => Math.max(1e-4, Math.sqrt(Math.hypot(a[0] - b[0], a[1] - b[1])));
  const t1 = gap(p0, p1);
  const t2 = t1 + gap(p1, p2);
  const t3 = t2 + gap(p2, p3);
  const u = t1 + (t2 - t1) * t;
  const mix = (a, b, ta, tb) => a.map((v, i) => (v * (tb - u) + b[i] * (u - ta)) / (tb - ta));
  const a1 = mix(p0, p1, 0, t1);
  const a2 = mix(p1, p2, t1, t2);
  const a3 = mix(p2, p3, t2, t3);
  return mix(mix(a1, a2, 0, t2), mix(a2, a3, t1, t3), t1, t2);
}

const reflect = (a, b) => a.map((v, i) => 2 * v - b[i]);
const mirrorX = (p) => [-p[0], ...p.slice(1)];

function outline(points, corners, per, closed) {
  const n = points.length;
  const out = [];
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    let before;
    let after;
    if (corners.has(i)) before = reflect(a, b);
    else if (closed) before = points[(i - 1 + n) % n];
    else before = i === 0 ? mirrorX(points[1]) : points[i - 1];
    if (corners.has((i + 1) % n)) after = reflect(b, a);
    else if (closed) after = points[(i + 2) % n];
    else after = i + 1 === n - 1 ? mirrorX(points[n - 2]) : points[i + 2];
    for (let k = 0; k < per; k++) out.push(centripetal(before, a, b, after, k / per));
  }
  if (!closed) out.push(points[n - 1]);
  return out;
}

function skin(rings, { caps = [true, true], inward = false, uvScale = UV, wrap = true } = {}) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const n = rings[0].length;
  const cols = wrap ? n + 1 : n;
  let along = 0;
  rings.forEach((ring, i) => {
    if (i) {
      let sum = 0;
      for (let j = 0; j < n; j++) sum += Math.hypot(ring[j][0] - rings[i - 1][j][0], ring[j][1] - rings[i - 1][j][1], ring[j][2] - rings[i - 1][j][2]);
      along += sum / n;
    }
    let arc = 0;
    for (let j = 0; j < cols; j++) {
      const p = ring[j % n];
      if (j) {
        const q = ring[j - 1];
        arc += Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
      }
      positions.push(p[0], p[1], p[2]);
      uvs.push(arc * uvScale, along * uvScale);
    }
  });
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      const b = a + cols;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const side = indices.length;
  const cap = (index, flip) => {
    const ring = rings[index];
    const c = [0, 0, 0];
    for (const p of ring) for (let k = 0; k < 3; k++) c[k] += p[k] / n;
    const center = positions.length / 3;
    positions.push(...c);
    uvs.push(0, 0);
    const base = index * cols;
    for (let j = 0; j < cols - 1; j++) {
      if (flip) indices.push(base + j, center, base + j + 1);
      else indices.push(base + j, base + j + 1, center);
    }
  };
  cap(0, false);
  const afterStart = indices.length;
  cap(rings.length - 1, true);
  let g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  let flip = signedVolume(g.toNonIndexed()) < 0;
  if (inward) flip = !flip;
  let kept = indices.slice(0, side);
  if (caps[0]) kept = kept.concat(indices.slice(side, afterStart));
  if (caps[1]) kept = kept.concat(indices.slice(afterStart));
  if (flip) for (let i = 0; i < kept.length; i += 3) [kept[i + 1], kept[i + 2]] = [kept[i + 2], kept[i + 1]];
  g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(kept);
  return g;
}

function shapeRings(keys, { corners = [], per = 4, step = 0.35, closed = false, center = 0 } = {}) {
  const cs = new Set(corners);
  const ss = keys.map((k) => k.s);
  const count = keys[0].p.length;
  const curves = [];
  for (let i = 0; i < count; i++) {
    curves.push([0, 1, 2].map((axis) => monotone(ss, keys.map((k) => k.p[i][axis] ?? 0))));
  }
  const stations = [];
  for (let i = 0; i < ss.length - 1; i++) {
    const parts = Math.max(1, Math.round((ss[i + 1] - ss[i]) / step));
    for (let j = 0; j < parts; j++) stations.push(ss[i] + ((ss[i + 1] - ss[i]) * j) / parts);
  }
  stations.push(ss[ss.length - 1]);
  return stations.map((s) => {
    const control = curves.map((c) => [c[0](s), c[1](s), c[2](s)]);
    const line = outline(control, cs, per, closed);
    const half = line.map(([x, y, ds]) => [x, y, center - s - ds]);
    if (closed) return half;
    const other = half.slice(1, -1).reverse().map(([x, y, z]) => [-x, y, z]);
    return half.concat(other);
  });
}

function ductRings(lip, { depth = 2.2, shrink = 0.05, shift = [0, 0], taper = 0.8 } = {}) {
  const c = [0, 0, 0];
  for (const p of lip) for (let k = 0; k < 3; k++) c[k] += p[k] / lip.length;
  const back = Math.min(...lip.map((p) => p[2])) - depth;
  const at = (f, t, dz) => lip.map((p) => [c[0] + shift[0] * t + (p[0] - c[0]) * f, c[1] + shift[1] * t + (p[1] - c[1]) * f, p[2] + (back - p[2]) * t + dz]);
  return { rim: [lip, at(1 - shrink, 0, -0.02), at(1 - shrink * 1.3, 0.1, 0)], inner: [at(1 - shrink * 1.3, 0.1, 0), at(1 - shrink * 1.6, 0.45, 0), at(taper, 1, 0)] };
}

function quiet(fn) {
  const keep = Kit.debug;
  Kit.debug = false;
  const out = fn();
  Kit.debug = keep;
  return out;
}

function intake(k, lip, options) {
  const { rim, inner } = ductRings(lip, options);
  quiet(() => {
    k.add('hull', skin(rim, { inward: true, caps: [false, false] }), undefined, { uv: 'keep', hit: false });
    k.add('dark', skin(inner, { inward: true, caps: [false, true] }), undefined, { uv: 'keep', hit: false });
  });
}

const rayPoint = new THREE.Vector3();
const e1 = new THREE.Vector3();
const e2 = new THREE.Vector3();
const pv = new THREE.Vector3();
const tv = new THREE.Vector3();
const qv = new THREE.Vector3();

function cast(targets, origin, dir) {
  let best = Infinity;
  let hit = null;
  for (const g of targets) {
    const p = g.attributes.position.array;
    if (!g.boundingBox) g.computeBoundingBox();
    for (let i = 0; i < p.length; i += 9) {
      e1.set(p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]);
      e2.set(p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2]);
      pv.crossVectors(dir, e2);
      const det = e1.dot(pv);
      if (det < 1e-12) continue;
      tv.set(origin.x - p[i], origin.y - p[i + 1], origin.z - p[i + 2]);
      const u = tv.dot(pv) / det;
      if (u < -1e-5 || u > 1 + 1e-5) continue;
      qv.crossVectors(tv, e1);
      const v = dir.dot(qv) / det;
      if (v < -1e-5 || u + v > 1 + 1e-5) continue;
      const t = e2.dot(qv) / det;
      if (t > 0 && t < best) {
        best = t;
        const w = 1 - u - v;
        const nrm = g.attributes.normal.array;
        hit = {
          point: rayPoint.copy(dir).multiplyScalar(t).add(origin).clone(),
          normal: new THREE.Vector3(
            nrm[i] * w + nrm[i + 3] * u + nrm[i + 6] * v,
            nrm[i + 1] * w + nrm[i + 4] * u + nrm[i + 7] * v,
            nrm[i + 2] * w + nrm[i + 5] * u + nrm[i + 8] * v,
          ).normalize(),
        };
      }
    }
  }
  return hit;
}

function strip(k, targets, rays, { width = 0.03, lift = 0.006, material = 'seam' } = {}) {
  const frame = k.frame;
  const spin = new THREE.Matrix3().setFromMatrix4(frame);
  const hits = rays.map(([o, d]) => cast(targets, new THREE.Vector3(...o).applyMatrix4(frame), new THREE.Vector3(...d).applyMatrix3(spin).normalize()));
  const w = (width * M) / 2;
  const pos = [];
  const run = [];
  const flush = () => {
    if (run.length > 1) {
      const pairs = run.map((h, i) => {
        const a = run[Math.max(0, i - 1)].point;
        const b = run[Math.min(run.length - 1, i + 1)].point;
        const side = new THREE.Vector3().subVectors(b, a).cross(h.normal).normalize().multiplyScalar(w);
        const c = h.point.clone().addScaledVector(h.normal, lift * M);
        return [c.clone().add(side), c.clone().sub(side)];
      });
      for (let i = 0; i < pairs.length - 1; i++) {
        const [a, b] = pairs[i];
        const [c, d] = pairs[i + 1];
        for (const v of [a, c, b, b, c, d]) pos.push(v.x, v.y, v.z);
      }
    }
    run.length = 0;
  };
  for (const h of hits) {
    if (h) run.push(h);
    else flush();
  }
  flush();
  if (!pos.length) return;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  quiet(() => k.add(material, g, frame.clone().invert(), { hit: false, crease: 60 }));
}

function resample(points, step) {
  const out = [points[0]];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(...a.map((v, j) => b[j] - v)) / step));
    for (let j = 1; j <= n; j++) out.push(a.map((v, m) => v + ((b[m] - v) * j) / n));
  }
  return out;
}

function makeJet(length, options = {}) {
  const k = new Kit({ uvScale: UV / M, crease: 32, sliceLength: 1.5, pad: 0.35, minHit: 0.6, ...options.kit });
  const center = length * (options.balance ?? 0.52);
  const Z = (s) => center - s;
  const top = (targets, line, opts = {}) => strip(k, targets, resample(line, opts.step ?? 0.4).map(([x, s]) => [[x, 6, Z(s)], [0, -1, 0]]), opts);
  const bottom = (targets, line, opts = {}) => strip(k, targets, resample(line, opts.step ?? 0.4).map(([x, s]) => [[x, -6, Z(s)], [0, 1, 0]]), opts);
  const both = (targets, line, opts) => {
    top(targets, line, opts);
    bottom(targets, line, opts);
  };
  const flank = (targets, line, opts = {}) => strip(k, targets, resample(line, opts.step ?? 0.4).map(([y, s]) => [[8, y, Z(s)], [-1, 0, 0]]), opts);
  const inner = (targets, line, opts = {}) => strip(k, targets, resample(line, opts.step ?? 0.4).map(([y, s]) => [[-8, y, Z(s)], [1, 0, 0]]), opts);
  const hoop = (targets, s, y, a0, a1, opts = {}) => {
    const n = opts.count ?? 24;
    const rays = [];
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      const d = [Math.cos(a), Math.sin(a)];
      rays.push([[d[0] * 5, y + d[1] * 5, Z(s) + (opts.lean ? opts.lean(a) : 0)], [-d[0], -d[1], 0]]);
    }
    strip(k, targets, rays, opts);
  };
  const body = (material, keys, opts = {}) => {
    const rings = shapeRings(keys, { center, ...opts });
    const g = k.add(material, skin(rings, { caps: opts.caps }), undefined, { uv: 'keep', slices: opts.slices ?? null, hit: opts.hit ?? true, crease: opts.crease ?? null });
    return { g, rings };
  };
  const wing = (stations, opts = {}) =>
    k.add('hull', liftSurface(stations.map((st) => ({ ...st, z: Z(st.s), chord: st.end - st.s })), { points: opts.points ?? 13, vertical: !!opts.vertical, uvScale: UV, camber: opts.camber ?? 0 }), undefined, { uv: 'keep', slices: opts.slices ?? null, hit: opts.hit ?? true, crease: 30 });
  const mark = (name, x, y, s, dz = 0) => k.marker(name, [x, y, Z(s) + dz / M]);
  return { k, center, Z, top, bottom, both, flank, inner, hoop, body, wing, mark };
}

function petalNozzle(k, { x, y, z, radius, length, petals = 15, exit = 0.86, throat = 0.7, serrate = 0, groove = 0.03, material = 'metal', rot = 0 }) {
  const seg = petals * 4;
  const wave = (j) => {
    const f = (j % 4) / 4;
    return 1 - Math.abs(f * 2 - 1);
  };
  const ring = (r, dz, cut, tooth) =>
    Array.from({ length: seg }, (_, j) => {
      const a = rot + (j / seg) * PI * 2;
      const rr = r * (1 - cut * (j % 4 === 0 ? 1 : 0));
      return [x + Math.cos(a) * rr, y + Math.sin(a) * rr, z - dz - tooth * wave(j)];
    });
  quiet(() => k.add(
    material,
    skin(
      [
        ring(radius * 0.94, -0.12, 0, 0),
        ring(radius, 0, 0, 0),
        ring(radius * 1.0, length * 0.12, groove, 0),
        ring(radius * (0.45 + exit * 0.55), length * 0.55, groove, 0),
        ring(radius * exit, length * 0.97, groove, serrate),
        ring(radius * (exit - 0.045), length, 0, serrate),
        ring(radius * (exit - 0.08), length * 0.96, 0, serrate),
      ],
      { caps: [true, false] },
    ),
    undefined,
    { uv: 'keep', hit: false, crease: 16 },
  ));
  quiet(() =>
    k.add(
      'dark',
      skin(
        [
          ring(radius * (exit - 0.08), length * 0.96, 0, serrate),
          ring(radius * (exit * 0.6 + throat * 0.4 - 0.04), length * 0.6, 0.025, 0),
          ring(radius * throat, length * 0.25, 0.02, 0),
          ring(radius * throat * 1.02, -length * 0.25, 0, 0),
        ],
        { caps: [false, false], inward: true },
      ),
      undefined,
      { uv: 'keep', hit: false, crease: 24 },
    ),
  );
  k.add('engine', cylinder(radius * throat, radius * throat, 0.02, 32), T([x, y, z + length * 0.2]), { hit: false });
  k.add('dark', torus(radius * throat * 0.55, 0.03, 6, 28), T([x, y, z + length * 0.12]), { hit: false });
  k.add('dark', lathe([[0, 0], [radius * 0.2, radius * 0.1], [radius * 0.22, radius * 0.3], [0, radius * 0.75]], 18), T([x, y, z + length * 0.16], [PI, 0, 0]), { hit: false });
  k.marker('engine', [x, y, z - length - serrate - 0.25 / M]);
}

function crew(k, x, y, z, scale = 1) {
  if (coarse) return;
  k.within(T([x, y, z], [0, 0, 0], scale), () => {
    k.add('dark', roundedBox(0.46, 0.74, 0.16, 0.05), T([0, 0.3, -0.34], [-0.28, 0, 0]), { hit: false });
    k.add('secondary', roundedBox(0.32, 0.18, 0.18, 0.05), T([0, 0.66, -0.42], [-0.2, 0, 0]), { hit: false });
    k.add('secondary', roundedBox(0.44, 0.34, 0.24, 0.09), T([0, 0.2, -0.12], [-0.2, 0, 0]), { hit: false });
    k.add('secondary', sphere(0.15, 14, 10), T([0, 0.52, -0.14], [0, 0, 0], [1, 1.05, 1.12]), { hit: false });
    k.add('dark', sphere(0.12, 12, 8), T([0, 0.5, -0.05], [0, 0, 0], [1, 0.85, 0.95]), { hit: false });
  });
}

function lamp(k, material, pos, r = 0.05) {
  k.add(material, sphere(r, 10, 6), T(pos, [0, 0, 0], [0.7, 0.7, 1.6]), { hit: false });
}

function chined(w, t, b, sh = 0.45, cy = 0) {
  return [
    [0, t],
    [w * 0.36, t - (t - cy) * 0.1],
    [w * sh * 1.35, t - (t - cy) * 0.42],
    [w * 0.86, cy + (t - cy) * 0.2],
    [w, cy],
    [w * 0.9, cy + (b - cy) * 0.3],
    [w * 0.7, cy + (b - cy) * 0.75],
    [w * 0.42, b + (cy - b) * 0.015],
    [0, b],
  ];
}

function oval(w, t, b, { cy = null, e = 2, eb = null } = {}) {
  const c = cy ?? (t + b) / 2;
  return Array.from({ length: 9 }, (_, i) => {
    const a = PI / 2 - (i / 8) * PI;
    const s = Math.sin(a);
    const x = Math.cos(a);
    const p = 2 / (s < 0 ? eb ?? e : e);
    return [i === 0 || i === 8 ? 0 : w * Math.pow(Math.max(x, 0), p), c + Math.sign(s) * Math.pow(Math.abs(s), p) * (s > 0 ? t - c : c - b)];
  });
}

function boxy(x0, x1, y0, y1, r, rake = null) {
  const at = (x, y) => (rake ? [x, y, rake(x, y)] : [x, y]);
  const mx = (x0 + x1) / 2;
  const my = (y0 + y1) / 2;
  return [
    at(x0 + r, y1), at(mx, y1), at(x1 - r, y1),
    at(x1, y1 - r), at(x1, my), at(x1, y0 + r),
    at(x1 - r, y0), at(mx, y0), at(x0 + r, y0),
    at(x0, y0 + r), at(x0, my), at(x0, y1 - r),
  ];
}

function round(cx, cy, r, ry = r) {
  return Array.from({ length: 12 }, (_, i) => {
    const a = PI / 2 + PI / 6 - (i * PI) / 6;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * ry];
  });
}

function cabin(k, center, hullKeys, glassKeys, height = 0.03) {
  const roof = monotone(hullKeys.map((q) => q.s), hullKeys.map((q) => q.p[0][1]));
  const keys = glassKeys.slice(1, -1).map((q) => {
    const w = Math.max(...q.p.map((v) => v[0])) * 0.86;
    const h = roof(q.s) + height;
    return { s: q.s, p: [[0, h], [w * 0.6, h], [w, h - 0.02], [w, h - 0.3], [0, h - 0.3]] };
  });
  k.add('dark', skin(shapeRings(keys, { corners: [2, 3], per: 1, step: 0.8, center })), undefined, { hit: false });
}

function pylon(k, x, y, z, height, length) {
  k.add('secondary', superLoft([
    { z: z + length * 0.55, w: 0.01, h: height / 2, y: y - height / 2 },
    { z: z + length * 0.35, w: 0.06, h: height / 2, y: y - height / 2 },
    { z: z - length * 0.3, w: 0.06, h: height / 2, y: y - height / 2 },
    { z: z - length * 0.5, w: 0.01, h: height * 0.45, y: y - height * 0.45 },
  ].map((q) => ({ ...q, x, e: 6 })), { segments: 16 }), undefined, { hit: false });
}

export function buildF35() {
  const jet = makeJet(15.7, { balance: 0.55 });
  const { k, center, Z, top, bottom, both, flank, inner, hoop, body, wing, mark } = jet;
  k.push(T([0, 0, 0], [0, 0, 0], M));

  const P = chined;
  const hullKeys = [
    { s: 0, p: P(0.012, 0.0, -0.05, 0.45, -0.03) },
    { s: 0.12, p: P(0.085, 0.05, -0.1, 0.45, -0.025) },
    { s: 0.45, p: P(0.235, 0.13, -0.2, 0.45, -0.02) },
    { s: 1.1, p: P(0.45, 0.26, -0.36, 0.45, -0.01) },
    { s: 2.0, p: P(0.66, 0.4, -0.53) },
    { s: 3.0, p: P(0.83, 0.52, -0.69) },
    { s: 4.2, p: P(0.96, 0.62, -0.82) },
    { s: 5.2, p: P(1.04, 0.78, -0.92, 0.46) },
    { s: 5.75, p: P(1.08, 1.0, -0.98, 0.46) },
    { s: 6.6, p: P(1.16, 1.09, -1.05, 0.46) },
    { s: 8.2, p: P(1.25, 1.06, -1.1, 0.46) },
    { s: 10, p: P(1.25, 0.94, -1.05, 0.46) },
    { s: 11.8, p: P(1.12, 0.78, -0.9, 0.46) },
    { s: 13, p: P(0.86, 0.66, -0.76, 0.48) },
    { s: 13.75, p: P(0.68, 0.585, -0.66, 0.52, -0.03) },
  ];
  const hull = body(
    'hull',
    hullKeys,
    { corners: [4], per: 5, step: 0.36, slices: 8 },
  );

  const glassKeys = [
    { s: 2.62, p: [[0, 0.44], [0.05, 0.43], [0.09, 0.4], [0.1, 0.2], [0, 0.2]] },
    { s: 2.95, p: [[0, 0.68], [0.16, 0.65], [0.29, 0.52], [0.32, 0.25], [0, 0.25]] },
    { s: 3.5, p: [[0, 0.98], [0.23, 0.93], [0.41, 0.7], [0.45, 0.35], [0, 0.35]] },
    { s: 4.2, p: [[0, 1.16], [0.27, 1.1], [0.47, 0.82], [0.5, 0.4], [0, 0.4]] },
    { s: 4.9, p: [[0, 1.18], [0.28, 1.12], [0.48, 0.84], [0.5, 0.45], [0, 0.45]] },
    { s: 5.75, p: [[0, 1.08], [0.25, 1.03], [0.42, 0.8], [0.44, 0.5], [0, 0.5]] },
  ];
  const glass = body(
    'glass',
    glassKeys,
    { corners: [3], per: 5, step: 0.2, hit: true, slices: 2 },
  );
  hoop([glass.g], 3.92, 0.5, 0.1, PI - 0.1, { material: 'dark', width: 0.09, lift: 0.008, count: 28 });
  hoop([glass.g, hull.g], 5.62, 0.5, 0.05, PI - 0.05, { material: 'dark', width: 0.12, lift: 0.01, count: 28 });
  cabin(k, center, hullKeys, glassKeys);
  crew(k, 0, 0.36, Z(4.55), 0.95);
  k.add('dark', roundedBox(0.62, 0.2, 0.7, 0.08), T([0, 0.62, Z(3.62)], [0.16, 0, 0]), { hit: false });

  k.within(T([0, -0.5, Z(1.98)]), () => {
    k.add('dark', skin([
      [[-0.2, 0.06, 0.42], [0.2, 0.06, 0.42], [0.24, 0.06, -0.42], [-0.24, 0.06, -0.42]],
      [[-0.1, -0.12, 0.2], [0.1, -0.12, 0.2], [0.14, -0.15, -0.26], [-0.14, -0.15, -0.26]],
    ]), undefined, { hit: false, crease: 5 });
    k.add('glass', skin([
      [[-0.17, 0.0, 0.33], [0.17, 0.0, 0.33], [0.2, -0.03, -0.3], [-0.2, -0.03, -0.3]],
      [[-0.09, -0.135, 0.19], [0.09, -0.135, 0.19], [0.12, -0.17, -0.22], [-0.12, -0.17, -0.22]],
    ]), undefined, { hit: false, crease: 5 });
  });

  mark('drop', 0, -1.35, 8.2);
  mark('muzzle', 1.12, 0.62, 5.95);
  lamp(k, 'strobe', [0, 1.1, Z(7.6)], 0.05);

  const bay = [[0.12, 6.7], [0.42, 6.35], [0.72, 6.7], [0.84, 7.4], [0.84, 9.9], [0.66, 10.35], [0.4, 10.0], [0.12, 10.35]];
  bottom([hull.g], [[0, 6.5], [0, 11.6]], { width: 0.025 });
  bottom([hull.g], [[-0.62, 11.6], [-0.3, 11.95], [0, 11.6], [0.3, 11.95], [0.62, 11.6]]);
  hoop([hull.g], 1.55, 0, 0, PI * 2, { count: 40, lean: (a) => 0.12 * Math.abs(((a * 4) / PI) % 2 - 1) });
  hoop([hull.g], 6.35, 0, 0.3, PI - 0.3, { count: 26, lean: (a) => 0.18 * Math.abs(((a * 6) / PI) % 2 - 1) });
  hoop([hull.g], 9.4, 0, 0.45, PI - 0.45, { count: 26, lean: (a) => 0.18 * Math.abs(((a * 6) / PI) % 2 - 1) });
  hoop([hull.g], 12.6, 0, 0.3, PI - 0.3, { count: 26, lean: (a) => 0.18 * Math.abs(((a * 6) / PI) % 2 - 1) });
  top([hull.g], [[-0.2, 7.2], [0, 7.0], [0.2, 7.2], [0.26, 8.4], [0, 8.65], [-0.26, 8.4], [-0.2, 7.2]]);

  k.mirror((side) => {
    const nac = body(
      'hull',
      [
        { s: 5.0, p: [[0.9, 0.36, 0], [1.24, 0.3, 0.32], [1.62, 0.1, 0.72], [1.62, -0.26, 0.92], [1.44, -0.66, 0.86], [1.18, -0.86, 0.66], [0.92, -0.86, 0.5], [0.9, -0.3, 0.25]] },
        { s: 6.4, p: [[0.72, 0.62], [1.24, 0.42], [1.76, 0.07], [1.74, -0.28], [1.52, -0.76], [1.2, -0.98], [0.7, -0.98], [0.7, -0.2]] },
        { s: 8.2, p: [[0.7, 0.72], [1.28, 0.44], [1.84, 0.03], [1.8, -0.3], [1.54, -0.84], [1.18, -1.08], [0.6, -1.08], [0.6, -0.2]] },
        { s: 10.2, p: [[0.7, 0.68], [1.28, 0.42], [1.82, 0.03], [1.78, -0.25], [1.5, -0.74], [1.14, -0.98], [0.6, -0.98], [0.6, -0.2]] },
        { s: 12.2, p: [[0.66, 0.56], [1.22, 0.36], [1.74, 0.04], [1.7, -0.16], [1.4, -0.48], [1.04, -0.68], [0.6, -0.72], [0.6, -0.1]] },
        { s: 13.6, p: [[0.7, 0.32], [1.16, 0.24], [1.6, 0.03], [1.57, -0.1], [1.32, -0.28], [1.04, -0.36], [0.72, -0.36], [0.7, 0]] },
        { s: 14.55, p: [[0.94, 0.1], [1.16, 0.09], [1.44, 0.02], [1.42, -0.05], [1.28, -0.1], [1.12, -0.12], [0.96, -0.12], [0.94, 0]] },
      ],
      { corners: [0, 2, 6], per: 4, step: 0.4, closed: true, caps: [false, true], slices: 6 },
    );
    intake(k, nac.rings[0], { depth: 2.2, shrink: 0.07, shift: [-0.35, 0.1], taper: 0.7 });
    k.add('hull', sphere(1, 28, 18), T([0.92, -0.2, Z(5.95)], [0, 0.04, -0.1], [0.2, 0.4, 1.0]), { hit: false });

    const w = wing(
      [
        { x: 1.55, y: 0.02, s: 6.95, end: 12.15, t: 0.055 },
        { x: 3.2, y: 0.0, s: 8.07, end: 11.75, t: 0.05 },
        { x: 5.33, y: -0.03, s: 9.52, end: 11.2, t: 0.042 },
      ],
      { slices: 4 },
    );
    wing([
      { x: 1.05, y: 0.12, s: 5.35, end: 8.6, t: 0.045 },
      { x: 1.66, y: 0.08, s: 6.05, end: 8.6, t: 0.045 },
      { x: 1.95, y: 0.02, s: 7.2, end: 8.6, t: 0.045 },
    ], { hit: false });
    both([w], [[1.8, 10.95], [3.55, 10.55], [5.05, 10.25]]);
    both([w], [[3.55, 10.55], [3.55, 11.7]]);
    both([w], [[5.05, 10.25], [5.05, 11.3]]);
    both([w], [[1.95, 7.75], [5.12, 9.88]]);
    top([w], [[2.4, 9.0], [2.75, 9.35], [3.1, 9.2], [3.5, 9.9], [2.9, 10.3], [2.4, 10.1], [2.4, 9.0]], { width: 0.022 });
    lamp(k, side === 1 ? 'navLeft' : 'navRight', [5.28, 0.02, Z(9.85)], 0.055);
    mark('wingtip', 5.33, -0.03, 11.1);
    mark('pylon', 2.55, -0.16, 9.6);
    mark('pylon', 3.75, -0.14, 10.1);
    mark('pylon', 0.5, -1.12, 8.6);

    const stab = wing(
      [
        { x: 1.12, y: -0.02, s: 12.75, end: 15.15, t: 0.045 },
        { x: 1.5, y: -0.02, s: 12.95, end: 15.68, t: 0.045 },
        { x: 3.5, y: -0.05, s: 14.3, end: 15.2, t: 0.04 },
      ],
      { slices: 2 },
    );
    both([stab], [[1.62, 13.1], [1.62, 15.55]], { width: 0.03 });

    k.within(T([1.38, 0.12, 0], [0, 0, -0.36]), () => {
      const fin = wing(
        [
          { x: 0, y: -0.15, s: 10.75, end: 14.05, t: 0.05 },
          { x: 0, y: 2.45, s: 12.72, end: 14.0, t: 0.04 },
        ],
        { vertical: true, slices: 2 },
      );
      for (const line of [[[0.35, 13.2], [2.05, 13.42]], [[0.35, 13.2], [0.35, 14.05]], [[2.05, 13.42], [2.05, 14.0]], [[0.7, 11.75], [2.35, 13.0]]]) {
        flank([fin], line);
        inner([fin], line);
      }
    });

    if (side === 1) {
      k.add('hull', superLoft([
        { z: Z(5.75), w: 0.03, h: 0.03, y: 0.66 },
        { z: Z(6.15), w: 0.15, h: 0.13, y: 0.6 },
        { z: Z(7.2), w: 0.2, h: 0.17, y: 0.52 },
        { z: Z(8.6), w: 0.14, h: 0.1, y: 0.45 },
        { z: Z(9.3), w: 0.03, h: 0.03, y: 0.42 },
      ].map((q) => ({ ...q, x: 1.08, e: 2 })), { segments: 22, uvScale: UV }), undefined, { uv: 'keep', hit: false });
      k.add('dark', cylinder(0.045, 0.045, 0.2, 14), T([1.1, 0.64, Z(5.95)]), { hit: false });
    }
    bottom([hull.g, nac.g], [...bay, bay[0]]);
    bottom([hull.g, nac.g], [[0.95, 7.1], [1.25, 6.85], [1.4, 7.4], [1.4, 9.4], [1.15, 9.8], [0.95, 9.5], [0.95, 7.1]]);
    flank([nac.g], [[-0.45, 7.3], [-0.45, 9.6]]);
    top([hull.g, nac.g], [[0.75, 7.0], [1.15, 7.35], [1.6, 7.1]]);
    top([hull.g, nac.g], [[0.72, 10.3], [1.1, 10.65], [1.6, 10.35]]);
    flank([hull.g], [[0.1, 2.35], [0.22, 2.75], [0.22, 3.4], [0.1, 3.8]]);
    flank([hull.g], [[-0.2, 2.3], [-0.32, 2.7], [-0.32, 4.3], [-0.2, 4.6]]);
    k.add('dark', box(0.04, 0.1, 0.3), T([0.6, -0.28, Z(2.1)], [0, 0.22, 0.4]), { hit: false });
  });

  petalNozzle(k, { x: 0, y: -0.035, z: Z(13.72), radius: 0.66, length: 0.98, petals: 15, exit: 0.8, serrate: 0.17 });
  k.pop();
  return k;
}

export function buildF22() {
  const jet = makeJet(18.92, { balance: 0.54 });
  const { k, center, Z, top, bottom, both, flank, inner, hoop, body, wing, mark } = jet;
  k.push(T([0, 0, 0], [0, 0, 0], M));
  const P = chined;

  const hullKeys = [
    { s: 0, p: P(0.012, -0.03, -0.09, 0.5, -0.06) },
    { s: 0.14, p: P(0.1, 0.02, -0.14, 0.5, -0.055) },
    { s: 0.5, p: P(0.27, 0.1, -0.24, 0.5, -0.045) },
    { s: 1.2, p: P(0.5, 0.23, -0.39, 0.5, -0.03) },
    { s: 2.3, p: P(0.76, 0.37, -0.56, 0.5, -0.01) },
    { s: 3.5, p: P(0.94, 0.47, -0.7, 0.5) },
    { s: 5.0, p: P(1.04, 0.56, -0.82, 0.5) },
    { s: 6.3, p: P(1.08, 0.68, -0.92, 0.52) },
    { s: 7.4, p: P(1.14, 0.82, -1.0, 0.54) },
    { s: 9.2, p: P(1.24, 0.84, -1.04, 0.58) },
    { s: 11.5, p: P(1.3, 0.78, -1.02, 0.6) },
    { s: 13.5, p: P(1.3, 0.66, -0.86, 0.62) },
    { s: 15.3, p: P(1.24, 0.46, -0.56, 0.64) },
  ];
  const hull = body(
    'hull',
    hullKeys,
    { corners: [4], per: 5, step: 0.4, slices: 9 },
  );
  k.add('hull', superLoft([
    { z: Z(14.4), w: 0.3, h: 0.3, y: -0.02 },
    { z: Z(16.4), w: 0.17, h: 0.18, y: -0.03 },
    { z: Z(17.2), w: 0.03, h: 0.05, y: -0.03 },
  ].map((q) => ({ ...q, e: 3 })), { segments: 24, uvScale: UV }), undefined, { uv: 'keep', hit: false });

  const glassKeys = [
    { s: 3.15, p: [[0, 0.4], [0.04, 0.39], [0.08, 0.36], [0.09, 0.15], [0, 0.15]] },
    { s: 3.55, p: [[0, 0.68], [0.18, 0.64], [0.32, 0.5], [0.35, 0.2], [0, 0.2]] },
    { s: 4.2, p: [[0, 1.0], [0.27, 0.94], [0.47, 0.68], [0.5, 0.3], [0, 0.3]] },
    { s: 5.0, p: [[0, 1.17], [0.31, 1.1], [0.54, 0.78], [0.57, 0.35], [0, 0.35]] },
    { s: 5.8, p: [[0, 1.15], [0.31, 1.08], [0.54, 0.78], [0.57, 0.4], [0, 0.4]] },
    { s: 6.7, p: [[0, 0.98], [0.25, 0.93], [0.45, 0.74], [0.48, 0.45], [0, 0.45]] },
    { s: 7.35, p: [[0, 0.8], [0.12, 0.78], [0.22, 0.7], [0.24, 0.5], [0, 0.5]] },
  ];
  const glass = body(
    'glass',
    glassKeys,
    { corners: [3], per: 5, step: 0.22, slices: 2 },
  );
  hoop([glass.g], 6.75, 0.45, 0.2, PI - 0.2, { material: 'dark', width: 0.08, lift: 0.01, count: 28 });
  cabin(k, center, hullKeys, glassKeys);
  crew(k, 0, 0.34, Z(5.35), 0.98);
  k.add('dark', roundedBox(0.7, 0.2, 0.8, 0.08), T([0, 0.56, Z(4.35)], [0.14, 0, 0]), { hit: false });

  mark('drop', 0, -1.35, 9.6);
  mark('muzzle', -1.42, 0.62, 7.4);
  lamp(k, 'strobe', [0, 0.85, Z(9)], 0.05);

  bottom([hull.g], [[0, 7.0], [0, 12.2]], { width: 0.028 });
  hoop([hull.g], 1.95, 0, 0, PI * 2, { count: 40, lean: (a) => 0.14 * Math.abs(((a * 4) / PI) % 2 - 1) });
  for (const s of [8.2, 10.8, 13.4]) hoop([hull.g], s, 0, 0.4, PI - 0.4, { count: 26, lean: (a) => 0.22 * Math.abs(((a * 6) / PI) % 2 - 1) });
  top([hull.g], [[-0.22, 8.9], [0, 8.65], [0.22, 8.9], [0.26, 10.2], [0, 10.45], [-0.26, 10.2], [-0.22, 8.9]]);

  k.mirror((side) => {
    const nac = body(
      'hull',
      [
        { s: 5.65, p: [[1.12, 0.4, 0], [1.56, 0.26, 0.38], [2.0, 0.04, 0.8], [1.94, -0.38, 1.12], [1.78, -0.86, 1.42], [1.46, -0.92, 1.12], [1.12, -0.92, 0.78], [1.12, -0.3, 0.4]] },
        { s: 7.6, p: [[0.98, 0.66], [1.6, 0.42], [2.12, 0.02], [2.06, -0.42], [1.86, -0.96], [1.46, -1.04], [0.98, -1.04], [0.98, -0.2]] },
        { s: 9.6, p: [[0.9, 0.72], [1.62, 0.46], [2.2, 0.02], [2.14, -0.42], [1.92, -0.98], [1.46, -1.06], [0.9, -1.06], [0.9, -0.2]] },
        { s: 12, p: [[0.9, 0.68], [1.62, 0.46], [2.22, 0.03], [2.16, -0.34], [1.92, -0.82], [1.46, -0.92], [0.9, -0.94], [0.9, -0.2]] },
        { s: 14.2, p: [[0.9, 0.56], [1.6, 0.4], [2.2, 0.03], [2.14, -0.2], [1.86, -0.52], [1.44, -0.62], [0.9, -0.66], [0.9, -0.1]] },
        { s: 15.35, p: [[0.9, 0.44], [1.5, 0.32], [2.12, 0.02], [2.06, -0.14], [1.78, -0.36], [1.42, -0.44], [0.9, -0.5], [0.9, -0.1]] },
      ],
      { corners: [0, 2, 4, 6], per: 4, step: 0.45, closed: true, caps: [false, true], slices: 7 },
    );
    intake(k, nac.rings[0], { depth: 2.4, shrink: 0.06, shift: [-0.4, 0.1], taper: 0.7 });
    body(
      'hull',
      [
        { s: 13.8, p: boxy(1.42, 2.08, -0.36, 0.3, 0.12) },
        { s: 15.6, p: boxy(1.42, 2.04, -0.28, 0.22, 0.1) },
        { s: 17.0, p: boxy(1.46, 1.96, -0.16, 0.12, 0.06) },
        { s: 17.9, p: boxy(1.62, 1.84, -0.05, 0.03, 0.02) },
      ],
      { per: 2, step: 0.6, closed: true, slices: 2 },
    );

    const w = wing(
      [
        { x: 1.7, y: 0.03, s: 7.33, end: 13.95, t: 0.052 },
        { x: 2.05, y: 0.03, s: 7.65, end: 14.08, t: 0.052 },
        { x: 2.85, y: 0.01, s: 8.37, end: 14.78, t: 0.046 },
        { x: 5.6, y: -0.08, s: 10.84, end: 13.94, t: 0.042 },
        { x: 6.42, y: -0.11, s: 11.58, end: 13.68, t: 0.038 },
        { x: 6.78, y: -0.12, s: 11.9, end: 13.2, t: 0.036 },
      ],
      { slices: 5 },
    );
    wing([
      { x: 1.5, y: 0.2, s: 6.02, end: 9.2, t: 0.02 },
      { x: 2.03, y: 0.045, s: 6.5, end: 9.2, t: 0.02 },
      { x: 2.22, y: 0.03, s: 7.7, end: 9.2, t: 0.02 },
    ], { hit: false });
    both([w], [[2.95, 13.5], [6.35, 12.55]]);
    both([w], [[4.75, 13.0], [4.75, 14.2]]);
    both([w], [[2.95, 13.5], [2.95, 14.74]]);
    both([w], [[2.6, 8.75], [6.45, 12.2]]);
    top([w], [[2.7, 10.4], [3.1, 10.75], [3.45, 10.55], [3.95, 11.4], [3.3, 11.9], [2.7, 11.7], [2.7, 10.4]], { width: 0.022 });
    lamp(k, side === 1 ? 'navLeft' : 'navRight', [6.72, -0.08, Z(12.3)], 0.055);
    mark('wingtip', 6.78, -0.12, 13.1);
    mark('pylon', 3.4, -0.17, 11.2);
    mark('pylon', 4.7, -0.19, 11.9);
    mark('pylon', 0.5, -1.1, 9.4);

    const stab = wing(
      [
        { x: 1.6, y: -0.02, s: 14.05, end: 17.3, t: 0.042 },
        { x: 1.98, y: -0.02, s: 14.24, end: 17.75, t: 0.042 },
        { x: 2.75, y: -0.03, s: 14.93, end: 18.9, t: 0.04 },
        { x: 4.42, y: -0.06, s: 16.43, end: 17.45, t: 0.038 },
      ],
      { slices: 2 },
    );
    both([stab], [[2.18, 14.6], [2.18, 17.85]], { width: 0.03 });

    k.within(T([1.98, 0.02, 0], [0, 0, -0.49]), () => {
      const fin = wing(
        [
          { x: 0, y: 0, s: 11.1, end: 15.7, t: 0.05 },
          { x: 0, y: 2.72, s: 12.3, end: 14.55, t: 0.04 },
          { x: 0, y: 3.02, s: 12.62, end: 14.2, t: 0.036 },
        ],
        { vertical: true, slices: 3 },
      );
      for (const line of [[[0.45, 14.15], [2.1, 13.75]], [[0.45, 14.15], [0.45, 15.45]], [[2.1, 13.75], [2.1, 14.75]], [[0.5, 11.75], [2.9, 12.8]]]) {
        flank([fin], line);
        inner([fin], line);
      }
    });

    bottom([hull.g, nac.g], [[0.1, 7.3], [0.38, 6.95], [0.72, 7.3], [0.88, 8.0], [0.88, 11.0], [0.7, 11.5], [0.4, 11.1], [0.1, 11.5]]);
    flank([nac.g], [[-0.2, 7.9], [-0.14, 8.2], [-0.2, 8.5], [-0.2, 10.6], [-0.14, 10.9], [-0.2, 11.2], [-0.72, 11.0], [-0.72, 8.1], [-0.2, 7.9]], { width: 0.026 });
    top([hull.g, nac.g], [[0.75, 9.3], [1.2, 9.65], [2.0, 9.3]]);
    top([hull.g, nac.g], [[0.75, 12.1], [1.2, 12.45], [1.95, 12.1]]);
    flank([hull.g], [[0.1, 2.6], [0.22, 3.0], [0.22, 4.0], [0.1, 4.4]]);
    flank([hull.g], [[-0.2, 2.6], [-0.32, 3.1], [-0.32, 4.9], [-0.2, 5.3]]);
    if (side === -1) k.add('dark', roundedBox(0.12, 0.05, 0.6, 0.02), T([1.42, 0.55, Z(7.8)], [0.05, 0, -0.42]), { hit: false });
    for (let i = 0; i < 5; i++) k.add('dark', box(0.6, 0.02, 0.05), T([1.42, 0.575, Z(8.5 + i * 0.13)], [0, 0, -0.4]), { hit: false });

    const cx = 0.76;
    const half = 0.58;
    const flap = (sign) => {
      const edge = (x) => 16.65 + 0.55 * (1 - Math.abs(x - cx) / half);
      const y0 = sign > 0 ? 0.4 : -0.46;
      const y1 = sign > 0 ? 0.13 : -0.18;
      const xs = [cx - half, cx - half * 0.5, cx, cx + half * 0.5, cx + half];
      const rings = xs.map((x) => {
        const e = edge(x);
        return [
          [x, y0, Z(15.0)],
          [x, y0 * 0.55 + y1 * 0.45, Z(15.9)],
          [x, y1, Z(e)],
          [x, y1 - sign * 0.03, Z(e - 0.02)],
          [x, (y0 * 0.6 + y1 * 0.4) - sign * 0.17, Z(15.9)],
          [x, y0 - sign * 0.16, Z(15.0)],
        ];
      });
      k.add('metal', skin(rings), undefined, { uv: 'keep', hit: false, crease: 20 });
      for (const f of [-0.5, 0, 0.5]) {
        const x = cx + half * f;
        k.add('dark', box(0.02, 0.02, 1.2), T([x, (y0 + y1) / 2 + sign * 0.02, Z(15.95)], [Math.atan2(y0 - y1, 1.7), 0, 0]), { hit: false });
      }
    };
    flap(1);
    flap(-1);
    for (const x of [cx - half - 0.05, cx + half + 0.05]) {
      k.add('hull', skin([
        [[x - 0.05, 0.42, Z(14.9)], [x + 0.05, 0.42, Z(14.9)], [x + 0.05, -0.48, Z(14.9)], [x - 0.05, -0.48, Z(14.9)]],
        [[x - 0.04, 0.3, Z(15.9)], [x + 0.04, 0.3, Z(15.9)], [x + 0.04, -0.34, Z(15.9)], [x - 0.04, -0.34, Z(15.9)]],
        [[x - 0.02, 0.02, Z(16.75)], [x + 0.02, 0.02, Z(16.75)], [x + 0.02, -0.07, Z(16.75)], [x - 0.02, -0.07, Z(16.75)]],
      ]), undefined, { hit: false, crease: 20 });
    }
    k.add('dark', box(half * 2, 0.78, 0.04), T([cx, -0.03, Z(15.12)]), { hit: false });
    k.add('engine', box(half * 1.6, 0.34, 0.04), T([cx, -0.03, Z(15.2)]), { hit: false });
    mark('engine', cx, -0.03, 16.95, -0.25);
  });
  k.pop();
  return k;
}

export function buildSu35() {
  const jet = makeJet(21.9, { balance: 0.53, kit: { sliceLength: 1.7 } });
  const { k, center, Z, top, bottom, both, flank, inner, hoop, body, wing, mark } = jet;
  k.push(T([0, 0, 0], [0, 0, 0], M));

  const hullKeys = [
    { s: 0, p: oval(0.012, -0.65, -0.68) },
    { s: 0.12, p: oval(0.075, -0.6, -0.74) },
    { s: 0.5, p: oval(0.22, -0.46, -0.87) },
    { s: 1.3, p: oval(0.42, -0.22, -1.05) },
    { s: 2.4, p: oval(0.6, 0.06, -1.2) },
    { s: 3.6, p: oval(0.71, 0.33, -1.28) },
    { s: 4.8, p: oval(0.77, 0.54, -1.3, { cy: -0.4 }) },
    { s: 6.0, p: oval(0.84, 0.72, -1.27, { cy: -0.32 }) },
    { s: 7.2, p: oval(0.93, 1.0, -1.18, { cy: -0.24 }) },
    { s: 8.4, p: oval(1.06, 1.06, -1.02, { cy: -0.16 }) },
    { s: 10, p: oval(1.2, 0.95, -0.76, { cy: -0.05 }) },
    { s: 12, p: oval(1.25, 0.78, -0.52, { cy: 0 }) },
    { s: 14, p: oval(1.16, 0.62, -0.42, { cy: 0 }) },
    { s: 16, p: oval(0.9, 0.46, -0.38, { cy: 0 }) },
    { s: 17.6, p: oval(0.52, 0.33, -0.35, { e: 2.4 }) },
    { s: 19.2, p: oval(0.36, 0.25, -0.31, { e: 2.6 }) },
    { s: 21.2, p: oval(0.29, 0.18, -0.25, { e: 2.6 }) },
    { s: 21.75, p: oval(0.24, 0.13, -0.2, { e: 2.4 }) },
    { s: 21.9, p: oval(0.13, 0.05, -0.12, { e: 2 }) },
  ];
  const hull = body(
    'hull',
    hullKeys,
    { per: 4, step: 0.42, slices: 10 },
  );

  const D = (w, t, b, edge = 0.1) => [
    [0, t],
    [w * 0.42, t * 0.97],
    [w * 0.74, t * 0.66 + edge * 0.34],
    [w * 0.93, t * 0.2 + edge * 0.8],
    [w, edge],
    [w * 0.93, edge * 0.8 + b * 0.2],
    [w * 0.72, b * 0.8],
    [w * 0.4, b],
    [0, b],
  ];
  const deck = body(
    'hull',
    [
      { s: 5.7, p: D(0.72, 0.16, 0.0, 0.08) },
      { s: 6.3, p: D(0.98, 0.26, -0.06, 0.09) },
      { s: 7.2, p: D(1.3, 0.38, -0.14, 0.1) },
      { s: 8.3, p: D(1.68, 0.5, -0.24, 0.1) },
      { s: 9.4, p: D(2.06, 0.56, -0.32, 0.1) },
      { s: 10.4, p: D(2.42, 0.56, -0.36, 0.09) },
      { s: 12, p: D(2.56, 0.54, -0.36, 0.08) },
      { s: 14.5, p: D(2.56, 0.46, -0.32, 0.06) },
      { s: 16.4, p: D(2.4, 0.34, -0.26, 0.04) },
      { s: 17.8, p: D(2.0, 0.2, -0.2, 0.0) },
    ],
    { corners: [4], per: 4, step: 0.5, slices: 7 },
  );

  const glassKeys = [
    { s: 4.35, p: [[0, 0.42], [0.05, 0.41], [0.09, 0.36], [0.1, 0.1], [0, 0.1]] },
    { s: 4.8, p: [[0, 0.8], [0.2, 0.75], [0.36, 0.56], [0.39, 0.15], [0, 0.15]] },
    { s: 5.4, p: [[0, 1.12], [0.29, 1.05], [0.5, 0.76], [0.54, 0.25], [0, 0.25]] },
    { s: 6.1, p: [[0, 1.3], [0.33, 1.22], [0.57, 0.88], [0.61, 0.35], [0, 0.35]] },
    { s: 6.9, p: [[0, 1.27], [0.32, 1.2], [0.55, 0.9], [0.6, 0.45], [0, 0.45]] },
    { s: 7.8, p: [[0, 1.08], [0.24, 1.04], [0.42, 0.88], [0.46, 0.6], [0, 0.6]] },
  ];
  const glass = body(
    'glass',
    glassKeys,
    { corners: [3], per: 5, step: 0.22, slices: 2 },
  );
  hoop([glass.g, hull.g], 5.3, 0.45, -0.1, PI + 0.1, { material: 'dark', width: 0.09, lift: 0.01, count: 30 });
  hoop([glass.g, hull.g], 7.45, 0.55, 0.0, PI, { material: 'dark', width: 0.09, lift: 0.01, count: 26 });
  cabin(k, center, hullKeys, glassKeys);
  crew(k, 0, 0.5, Z(6.4), 1);
  k.add('dark', roundedBox(0.72, 0.2, 0.7, 0.08), T([0, 0.76, Z(5.5)], [0.2, 0, 0]), { hit: false });
  k.add('hull', superLoft([
    { z: Z(3.7), w: 0.09, h: 0.09 },
    { z: Z(4.0), w: 0.13, h: 0.12 },
    { z: Z(4.6), w: 0.03, h: 0.03 },
  ].map((q) => ({ ...q, x: -0.24, y: 0.44, e: 2 })), { segments: 18, uvScale: UV }), undefined, { uv: 'keep', hit: false });
  k.add('glass', sphere(0.135, 22, 14), T([-0.24, 0.47, Z(3.72)]), { hit: false });
  k.add('dark', torus(0.13, 0.018, 6, 24), T([-0.24, 0.47, Z(3.76)]), { hit: false });

  mark('drop', 0, -1.2, 11.5);
  mark('muzzle', -1.2, 0.2, 6.7);
  mark('pylon', 0, -0.6, 11.2);
  mark('pylon', 0, -0.46, 14.0);
  lamp(k, 'strobe', [0, 1.08, Z(9)], 0.05);

  hoop([hull.g], 2.7, -0.5, 0, PI * 2, { count: 36, width: 0.04 });
  hoop([hull.g], 4.1, -0.4, 0, PI * 2, { count: 36 });
  hoop([hull.g, deck.g], 8.6, 0, 0.3, PI - 0.3, { count: 26 });
  hoop([hull.g, deck.g], 11.4, 0, 0.2, PI - 0.2, { count: 30 });
  hoop([hull.g, deck.g], 14.2, 0, 0.2, PI - 0.2, { count: 30 });
  for (const s of [17.9, 19.6, 21.2]) hoop([hull.g], s, -0.04, 0, PI * 2, { count: 24 });
  top([hull.g], [[-0.3, 9.4], [0.3, 9.4], [0.3, 10.8], [-0.3, 10.8], [-0.3, 9.4]]);

  k.mirror((side) => {
    const rake = (x, y) => (-0.25 - y) * 0.62;
    const nac = body(
      'hull',
      [
        { s: 8.6, p: boxy(0.92, 2.0, -1.62, -0.28, 0.07, rake) },
        { s: 10.6, p: boxy(0.86, 2.06, -1.66, -0.1, 0.16) },
        { s: 12.8, p: boxy(0.82, 2.1, -1.52, 0.0, 0.36) },
        { s: 15, p: round(1.46, -0.62, 0.7, 0.74) },
        { s: 17, p: round(1.46, -0.46, 0.68, 0.68) },
        { s: 18.35, p: round(1.46, -0.38, 0.61, 0.61) },
      ],
      { per: 3, step: 0.45, closed: true, caps: [false, true], slices: 7 },
    );
    intake(k, nac.rings[0], { depth: 2.4, shrink: 0.08, shift: [0, 0.15], taper: 0.85 });
    petalNozzle(k, { x: 1.46, y: -0.38, z: Z(18.35), radius: 0.62, length: 1.55, petals: 16, exit: 0.88, throat: 0.72 });
    for (let i = 0; i < 4; i++) k.add('dark', box(0.03, 0.07, 0.5), T([2.09, -0.62 - i * 0.16, Z(10.9)]), { hit: false });

    const boom = body(
      'hull',
      [
        { s: 13.6, p: boxy(1.9, 2.5, -0.3, 0.32, 0.12) },
        { s: 15.5, p: boxy(1.98, 2.52, -0.36, 0.3, 0.14) },
        { s: 17.6, p: boxy(2.0, 2.5, -0.38, 0.2, 0.14) },
        { s: 18.9, p: boxy(2.08, 2.42, -0.32, 0.05, 0.1) },
        { s: 19.5, p: boxy(2.18, 2.34, -0.24, -0.1, 0.04) },
      ],
      { per: 2, step: 0.6, closed: true, slices: 3 },
    );

    const w = wing(
      [
        { x: 2.1, y: 0.06, s: 10.05, end: 15.72, t: 0.05 },
        { x: 4.6, y: -0.01, s: 12.32, end: 16.3, t: 0.046 },
        { x: 7.32, y: -0.08, s: 14.78, end: 16.95, t: 0.04 },
      ],
      { slices: 5 },
    );
    both([w], [[2.6, 14.75], [5.05, 15.35]]);
    both([w], [[2.6, 14.75], [2.6, 15.8]]);
    both([w], [[5.05, 15.35], [5.05, 16.35]]);
    both([w], [[2.6, 10.95], [7.2, 15.1]]);
    both([w], [[5.25, 14.0], [5.25, 16.35]], { width: 0.022 });
    top([w], [[2.9, 12.1], [3.8, 12.9], [3.8, 14.3], [2.9, 14.1], [2.9, 12.1]], { width: 0.022 });
    k.add('secondary', superLoft([
      { z: Z(14.0), w: 0.02, h: 0.02 },
      { z: Z(14.35), w: 0.07, h: 0.07 },
      { z: Z(17.05), w: 0.07, h: 0.07 },
      { z: Z(17.25), w: 0.03, h: 0.03 },
    ].map((q) => ({ ...q, x: 7.4, y: -0.08, e: 3 })), { segments: 16 }), undefined, {});
    k.add('dark', box(0.05, 0.05, 2.2), T([7.49, -0.08, Z(15.7)]), { hit: false });
    lamp(k, side === 1 ? 'navLeft' : 'navRight', [7.36, 0.01, Z(14.9)], 0.055);
    mark('wingtip', 7.45, -0.08, 17.1);
    pylon(k, 3.5, -0.02, Z(12.9), 0.32, 2.4);
    pylon(k, 5.0, -0.08, Z(14.0), 0.3, 2.1);
    mark('pylon', 3.5, -0.36, 12.9);
    mark('pylon', 5.0, -0.4, 14.0);
    mark('pylon', 1.46, -1.68, 11.8);

    const stab = wing(
      [
        { x: 2.3, y: -0.2, s: 16.75, end: 19.75, t: 0.045 },
        { x: 4.95, y: -0.24, s: 19.35, end: 20.75, t: 0.04 },
      ],
      { slices: 2 },
    );
    both([stab], [[2.62, 17.25], [2.62, 19.7]], { width: 0.03 });

    k.within(T([2.24, 0.12, 0]), () => {
      const fin = wing(
        [
          { x: 0, y: 0, s: 14.35, end: 17.95, t: 0.05 },
          { x: 0, y: 3.35, s: 17.05, end: 19.0, t: 0.042 },
          { x: 0, y: 3.62, s: 17.45, end: 19.08, t: 0.036 },
        ],
        { vertical: true, slices: 3 },
      );
      for (const line of [[[0.5, 17.1], [2.55, 17.95]], [[0.5, 17.1], [0.5, 18.1]], [[2.55, 17.95], [2.55, 18.75]], [[0.55, 15.05], [3.35, 17.35]], [[2.9, 16.95], [2.9, 18.85]]]) {
        flank([fin], line);
        inner([fin], line);
      }
    });

    bottom([hull.g, deck.g, nac.g], [[1.0, 11.4], [1.95, 11.4]]);
    bottom([hull.g, deck.g, nac.g], [[1.0, 13.6], [1.95, 13.6], [1.95, 16.4], [1.0, 16.4]]);
    flank([nac.g], [[-0.5, 12.2], [-0.5, 16.8]]);
    hoop([nac.g, boom.g], 17.3, -0.42, -PI / 2 + 0.4, 0.2, { count: 16 });
    flank([hull.g], [[0.0, 3.2], [0.0, 4.8], [-0.55, 5.0], [-0.55, 3.4], [0.0, 3.2]]);
    top([deck.g, hull.g], [[1.4, 8.9], [1.7, 10.4], [1.7, 13.4]]);
  });
  k.pop();
  return k;
}

export function buildF15E() {
  const jet = makeJet(19.43, { balance: 0.54, kit: { sliceLength: 1.6 } });
  const { k, center, Z, top, bottom, both, flank, inner, hoop, body, wing, mark } = jet;
  k.push(T([0, 0, 0], [0, 0, 0], M));

  const hullKeys = [
    { s: 0, p: oval(0.012, -0.12, -0.15) },
    { s: 0.12, p: oval(0.08, -0.05, -0.21) },
    { s: 0.5, p: oval(0.22, 0.09, -0.34) },
    { s: 1.3, p: oval(0.42, 0.3, -0.52) },
    { s: 2.3, p: oval(0.6, 0.48, -0.68) },
    { s: 3.4, p: oval(0.72, 0.6, -0.8, { e: 2.2 }) },
    { s: 4.8, p: oval(0.82, 0.7, -0.88, { e: 2.4 }) },
    { s: 6.4, p: oval(0.9, 0.8, -0.93, { e: 2.6 }) },
    { s: 7.6, p: oval(0.96, 1.0, -0.94, { e: 2.6 }) },
    { s: 8.6, p: oval(1.0, 1.06, -0.94, { e: 2.6 }) },
    { s: 10.5, p: oval(1.05, 0.96, -0.94, { e: 2.7 }) },
    { s: 13, p: oval(1.05, 0.8, -0.9, { e: 2.8 }) },
    { s: 15.2, p: oval(0.95, 0.6, -0.75, { e: 2.8 }) },
    { s: 17.2, p: oval(0.5, 0.24, -0.34, { e: 2.6 }) },
  ];
  const hull = body(
    'hull',
    hullKeys,
    { per: 4, step: 0.42, slices: 9 },
  );

  const E = (w, t, b, r = 0.16) => [
    [0, t],
    [w * 0.5, t],
    [w - r * 1.6, t - 0.02],
    [w - r * 0.2, t - r],
    [w, (t + b) / 2],
    [w - r * 0.1, b + r * 1.3],
    [w - r * 1.4, b + 0.02],
    [w * 0.5, b],
    [0, b],
  ];
  const trunk = body(
    'hull',
    [
      { s: 9.1, p: E(1.92, 0.66, -0.94) },
      { s: 11.5, p: E(1.9, 0.66, -0.94, 0.22) },
      { s: 14, p: E(1.72, 0.58, -0.86, 0.3) },
      { s: 15.6, p: E(1.5, 0.52, -0.74, 0.4) },
      { s: 16.5, p: E(1.36, 0.46, -0.66, 0.46) },
    ],
    { per: 3, step: 0.55, slices: 5 },
  );

  const glassKeys = [
    { s: 3.0, p: [[0, 0.5], [0.05, 0.49], [0.09, 0.44], [0.1, 0.2], [0, 0.2]] },
    { s: 3.5, p: [[0, 0.92], [0.21, 0.87], [0.37, 0.64], [0.4, 0.25], [0, 0.25]] },
    { s: 4.2, p: [[0, 1.28], [0.31, 1.2], [0.54, 0.86], [0.58, 0.3], [0, 0.3]] },
    { s: 5.2, p: [[0, 1.5], [0.36, 1.41], [0.62, 1.0], [0.66, 0.4], [0, 0.4]] },
    { s: 6.3, p: [[0, 1.52], [0.36, 1.43], [0.62, 1.04], [0.67, 0.45], [0, 0.45]] },
    { s: 7.3, p: [[0, 1.36], [0.31, 1.29], [0.54, 1.0], [0.6, 0.6], [0, 0.6]] },
    { s: 8.2, p: [[0, 1.05], [0.18, 1.02], [0.32, 0.92], [0.36, 0.7], [0, 0.7]] },
  ];
  const glass = body(
    'glass',
    glassKeys,
    { corners: [3], per: 5, step: 0.24, slices: 3 },
  );
  hoop([glass.g, hull.g], 4.05, 0.5, 0.0, PI, { material: 'dark', width: 0.1, lift: 0.01, count: 30 });
  hoop([glass.g, hull.g], 5.95, 0.5, 0.0, PI, { material: 'dark', width: 0.06, lift: 0.01, count: 30 });
  hoop([glass.g, hull.g], 7.35, 0.6, 0.05, PI - 0.05, { material: 'dark', width: 0.12, lift: 0.01, count: 26 });
  cabin(k, center, hullKeys, glassKeys);
  crew(k, 0, 0.62, Z(5.2), 1);
  crew(k, 0, 0.72, Z(6.75), 1);
  k.add('dark', roundedBox(0.76, 0.24, 0.7, 0.08), T([0, 0.84, Z(4.3)], [0.2, 0, 0]), { hit: false });
  k.add('dark', roundedBox(0.7, 0.4, 0.3, 0.08), T([0, 0.92, Z(5.95)]), { hit: false });
  top([hull.g], [[-0.42, 8.8], [0.42, 8.8], [0.42, 11.6], [0, 12.1], [-0.42, 11.6], [-0.42, 8.8]]);

  mark('drop', 0, -1.2, 10.4);
  mark('muzzle', -2.02, 0.56, 7.55);
  mark('pylon', 0, -1.0, 10.2);
  lamp(k, 'strobe', [0, 0.87, Z(12.4)], 0.05);
  pylon(k, 0, -0.9, Z(10.2), 0.2, 2.6);

  hoop([hull.g], 2.05, -0.08, 0, PI * 2, { count: 36, width: 0.04 });
  hoop([hull.g], 3.05, -0.08, 0, PI * 2, { count: 36 });
  flank([hull.g], [[0.2, 3.3], [0.2, 4.9], [-0.45, 4.9], [-0.45, 3.3], [0.2, 3.3]]);
  inner([hull.g], [[0.2, 3.3], [0.2, 4.9], [-0.45, 4.9], [-0.45, 3.3], [0.2, 3.3]]);
  for (const s of [9.0, 11.5, 13.6, 15.4]) hoop([hull.g, trunk.g], s, 0, 0.1, PI - 0.1, { count: 34 });
  for (const s of [9.0, 12.4, 14.6]) hoop([hull.g, trunk.g], s, 0, PI + 0.1, PI * 2 - 0.1, { count: 30 });
  bottom([trunk.g, hull.g], [[0, 12.4], [0, 16.2]], { width: 0.035 });

  k.mirror((side) => {
    const rake = (x, y) => (0.66 - y) * 0.88;
    const nac = body(
      'hull',
      [
        { s: 5.75, p: boxy(1.0, 1.94, -0.9, 0.66, 0.05, rake) },
        { s: 7.6, p: boxy(0.95, 1.96, -0.96, 0.67, 0.09) },
        { s: 9.4, p: boxy(0.85, 1.95, -0.95, 0.64, 0.14) },
      ],
      { per: 2, step: 0.45, closed: true, caps: [false, true], slices: 3 },
    );
    intake(k, nac.rings[0], { depth: 1.7, shrink: 0.06, shift: [0, 0], taper: 0.9 });
    k.add('secondary', box(0.84, 0.05, 1.7), T([1.47, 0.36, Z(7.1)], [-0.2, 0, 0]), { hit: false });

    body(
      'hull',
      [
        { s: 7.0, p: boxy(1.88, 1.96, -0.42, 0.02, 0.03) },
        { s: 7.5, p: boxy(1.9, 2.28, -0.72, 0.2, 0.16) },
        { s: 8.6, p: boxy(1.88, 2.52, -0.86, 0.32, 0.24) },
        { s: 11.6, p: boxy(1.6, 2.54, -0.86, 0.32, 0.3) },
        { s: 13.6, p: boxy(1.5, 2.34, -0.68, 0.26, 0.26) },
        { s: 14.8, p: boxy(1.44, 1.86, -0.38, 0.12, 0.1) },
      ],
      { per: 2, step: 0.45, closed: true, slices: 5 },
    );
    for (const s of [8.6, 10.2, 11.8]) {
      pylon(k, 2.24, -0.78, Z(s + 0.3), 0.18, 0.9);
      k.add('dark', box(0.05, 0.05, 0.6), T([2.42, -0.36, Z(s + 0.3)]), { hit: false });
    }

    const w = wing(
      [
        { x: 1.55, y: 0.5, s: 7.55, end: 14.32, t: 0.058 },
        { x: 3.6, y: 0.45, s: 9.6, end: 14.4, t: 0.05 },
        { x: 5.9, y: 0.38, s: 11.9, end: 14.55, t: 0.042 },
        { x: 6.53, y: 0.36, s: 12.53, end: 13.3, t: 0.05 },
      ],
      { slices: 5 },
    );
    both([w], [[2.05, 13.25], [3.75, 13.32]]);
    both([w], [[3.75, 13.32], [3.75, 14.38]]);
    both([w], [[2.05, 13.25], [2.05, 14.32]]);
    both([w], [[3.95, 13.6], [5.75, 13.68]]);
    both([w], [[3.95, 13.6], [3.95, 14.4]]);
    both([w], [[5.75, 13.68], [5.75, 14.5]]);
    both([w], [[2.2, 8.85], [6.0, 12.6]]);
    top([w], [[2.6, 10.1], [3.7, 11.2], [3.7, 12.9], [2.6, 12.8], [2.6, 10.1]], { width: 0.022 });
    lamp(k, side === 1 ? 'navLeft' : 'navRight', [6.45, 0.42, Z(12.75)], 0.055);
    mark('wingtip', 6.5, 0.36, 13.25);
    pylon(k, 3.75, 0.36, Z(11.8), 0.42, 2.8);
    mark('pylon', 3.75, -0.08, 11.8);
    mark('pylon', 2.24, -0.98, 9.2);
    mark('pylon', 2.24, -0.98, 11.8);

    k.add('secondary', superLoft([
      { z: Z(6.95), w: 0.06, h: 0.06 },
      { z: Z(7.1), w: 0.14, h: 0.14 },
      { z: Z(8.6), w: 0.15, h: 0.15 },
      { z: Z(8.8), w: 0.08, h: 0.08 },
    ].map((q) => ({ ...q, x: 1.35, y: -1.2, e: 2 })), { segments: 20 }), undefined, { hit: false });
    k.add('glass', sphere(0.12, 16, 10), T([1.35, -1.2, Z(6.98)]), { hit: false });
    k.add('secondary', box(0.07, 0.24, 0.8), T([1.35, -1.02, Z(7.9)]), { hit: false });

    const boom = body(
      'hull',
      [
        { s: 12.4, p: boxy(1.5, 1.92, -0.1, 0.52, 0.12) },
        { s: 14.4, p: boxy(1.48, 2.06, -0.22, 0.46, 0.14) },
        { s: 16.6, p: boxy(1.5, 2.08, -0.2, 0.3, 0.12) },
        { s: 18.0, p: boxy(1.62, 2.02, -0.1, 0.14, 0.06) },
      ],
      { per: 2, step: 0.6, closed: true, slices: 3 },
    );
    const stab = wing(
      [
        { x: 1.95, y: 0.04, s: 14.85, end: 18.05, t: 0.042 },
        { x: 3.05, y: 0.02, s: 16.17, end: 18.72, t: 0.04 },
        { x: 3.07, y: 0.02, s: 15.72, end: 18.73, t: 0.036 },
        { x: 4.32, y: -0.01, s: 17.22, end: 19.43, t: 0.034 },
      ],
      { slices: 2 },
    );
    both([stab], [[2.22, 15.35], [2.22, 18.15]], { width: 0.03 });

    k.within(T([1.78, 0.3, 0]), () => {
      const fin = wing(
        [
          { x: 0, y: 0, s: 12.75, end: 16.55, t: 0.05 },
          { x: 0, y: 3.2, s: 15.2, end: 16.7, t: 0.042 },
        ],
        { vertical: true, slices: 3 },
      );
      for (const line of [[[0.75, 15.65], [2.1, 15.85]], [[0.75, 15.65], [0.75, 16.6]], [[2.1, 15.85], [2.1, 16.65]], [[0.5, 13.45], [3.1, 15.5]]]) {
        flank([fin], line);
        inner([fin], line);
      }
      const r = side === 1 ? 0.12 : 0.085;
      k.add('secondary', superLoft([
        { z: Z(14.95), w: 0.02, h: 0.02 },
        { z: Z(15.2), w: r, h: r },
        { z: Z(16.95), w: r, h: r },
        { z: Z(17.15), w: r * 0.5, h: r * 0.5 },
      ].map((q) => ({ ...q, y: 3.24, e: 2 })), { segments: 18 }), undefined, { hit: false });
    });

    petalNozzle(k, { x: 0.74, y: -0.1, z: Z(16.45), radius: 0.63, length: 1.6, petals: 15, exit: 0.86, throat: 0.72, groove: 0.05 });
    k.add('secondary', torus(0.62, 0.035, 8, 40), T([0.74, -0.1, Z(16.5)]), { hit: false });
    bottom([trunk.g, nac.g], [[0.35, 12.4], [0.35, 15.6], [1.2, 15.6], [1.2, 12.4]]);
    hoop([boom.g], 15.8, 0.08, -1, 1, { count: 12 });
  });
  k.pop();
  return k;
}

class Rig extends Kit {
  constructor(options) {
    super(options);
    this.limbs = [];
  }

  limb(name, pivot, parent, draw) {
    const kit = new Kit({ uvScale: this.uvScale, crease: 24, sliceLength: 1.4, pad: 0.55, minHit: 0.6 });
    kit.push(T([0, 0, 0], [0, 0, 0], M));
    draw(kit);
    kit.pop();
    const base = parent ? this.limbs.find((l) => l.name === parent).world : [0, 0, 0];
    const local = pivot.map((v) => v * M);
    const world = local.map((v, i) => v + base[i]);
    const shift = new THREE.Vector3(...world);
    for (const b of kit.hitBoxes) this.hitBoxes.push(b.clone().translate(shift));
    for (const m of kit.markers) this.markers.push({ name: m.name, position: m.position.map((v, i) => +(v + world[i]).toFixed(4)) });
    this.limbs.push({ name, kit, local, world, parent });
  }

  build(materials, name) {
    const out = super.build(materials, name);
    const groups = {};
    for (const l of this.limbs) {
      const part = l.kit.build(materials, l.name);
      part.root.position.set(...l.local);
      groups[l.name] = part.root;
      (l.parent ? groups[l.parent] : out.root).add(part.root);
      out.tris += part.tris;
    }
    return out;
  }
}

function tube(points, radii, segments = 10, squash = 1) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const n = Math.max(6, points.length * 3);
  const frames = curve.computeFrenetFrames(n, false);
  const rings = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = curve.getPoint(t);
    const f = t * (radii.length - 1);
    const a = Math.min(radii.length - 2, Math.floor(f));
    const r = radii[a] + (radii[a + 1] - radii[a]) * (f - a);
    rings.push(
      Array.from({ length: segments }, (_, j) => {
        const g = (j / segments) * PI * 2;
        const v = p.clone().addScaledVector(frames.normals[i], Math.cos(g) * r).addScaledVector(frames.binormals[i], Math.sin(g) * r * squash);
        return [v.x, v.y, v.z];
      }),
    );
  }
  return skin(rings);
}

function feather(length, width, { sweep = 0.1, cut = 0.45, droop = 0.05, thick = 0.028 } = {}) {
  const at = [
    [0, 0.24],
    [0.1, 0.62],
    [0.28, 0.94],
    [0.55, 1],
    [0.78, 0.94],
    [0.92, 0.7],
    [1, 0.3],
  ];
  const rings = at.map(([t, f], i) => {
    const w = (width / 2) * f;
    const z = -length * t;
    const x = sweep * length * t * t;
    const y = -droop * length * t * t;
    const h = thick * (1 - t * 0.6);
    const lag = i >= 5 ? cut * width * 0.5 * (i === 6 ? 1 : 0.4) : 0;
    return [
      [x - w, y - h * 0.4, z + lag],
      [x - w * 0.16, y + h * 0.9, z + lag * 0.4],
      [x + w * 0.02, y + h * 1.9, z],
      [x + w * 0.2, y + h * 0.9, z],
      [x + w, y - h * 0.4, z],
      [x, y - h, z],
    ];
  });
  return skin(rings, { uvScale: UV * 1.6 });
}

function flatFeather(length, width, { sweep = 0.1, droop = 0.05 } = {}) {
  return skin([[0, 0.5], [0.6, 1], [1, 0.35]].map(([t, f]) => {
    const w = (width / 2) * f;
    const x = sweep * length * t * t;
    const y = -droop * length * t * t;
    return [[x - w, y, -length * t], [x, y + 0.05, -length * t], [x + w, y, -length * t], [x, y - 0.03, -length * t]];
  }));
}

function plume(k, material, root, yaw, pitch, roll, length, width, options) {
  k.add(material, coarse ? flatFeather(length, width, options) : feather(length, width, options), new THREE.Matrix4().makeTranslation(...root).multiply(new THREE.Matrix4().makeRotationY(yaw)).multiply(new THREE.Matrix4().makeRotationX(pitch)).multiply(new THREE.Matrix4().makeRotationZ(roll)), { uv: 'keep', hit: false, crease: 14 });
}

export function buildShrike() {
  const length = 12.6;
  const center = 5.2;
  const k = new Rig({ uvScale: UV / M, crease: 30, sliceLength: 1.4, pad: 0.35, minHit: 0.6 });
  const Z = (s) => center - s;
  const body = (material, keys, opts = {}) => {
    const rings = shapeRings(keys, { center, ...opts });
    return k.add(material, skin(rings, { caps: opts.caps }), undefined, { uv: 'keep', slices: opts.slices ?? null, hit: opts.hit ?? true, crease: opts.crease ?? null });
  };
  k.push(T([0, 0, 0], [0, 0, 0], M));

  const torso = body(
    'hull',
    [
      { s: 0.95, p: oval(0.3, 0.24, -0.34, { cy: -0.04 }) },
      { s: 1.25, p: oval(0.5, 0.5, -0.5, { cy: -0.02 }) },
      { s: 1.9, p: oval(0.7, 0.76, -0.66, { cy: 0.02, e: 2.2 }) },
      { s: 2.7, p: oval(0.82, 0.98, -0.82, { cy: 0.06, e: 2.3 }) },
      { s: 3.6, p: oval(1.08, 1.42, -1.02, { cy: 0.2, e: 2.4 }) },
      { s: 4.6, p: oval(1.28, 1.78, -1.16, { cy: 0.36, e: 2.5 }) },
      { s: 5.7, p: oval(1.24, 1.72, -1.12, { cy: 0.36, e: 2.5 }) },
      { s: 6.9, p: oval(1.02, 1.36, -0.88, { cy: 0.26, e: 2.4 }) },
      { s: 8.1, p: oval(0.74, 0.94, -0.52, { cy: 0.2, e: 2.3 }) },
      { s: 9.2, p: oval(0.5, 0.62, -0.18, { e: 2.2 }) },
      { s: 9.75, p: oval(0.3, 0.44, 0.0) },
    ],
    { per: 3, step: 0.34, slices: 7 },
  );

  body(
    'secondary',
    [
      { s: 0.0, p: [[0, -0.98], [0.02, -1.0], [0.03, -1.04], [0.02, -1.08], [0, -1.1]] },
      { s: 0.1, p: [[0, -0.7], [0.06, -0.76], [0.09, -0.88], [0.06, -1.0], [0, -1.04]] },
      { s: 0.3, p: [[0, -0.32], [0.12, -0.4], [0.18, -0.56], [0.13, -0.7], [0, -0.74]] },
      { s: 0.62, p: [[0, 0.0], [0.17, -0.08], [0.27, -0.28], [0.21, -0.46], [0, -0.5]] },
      { s: 1.0, p: [[0, 0.22], [0.23, 0.12], [0.36, -0.12], [0.3, -0.36], [0, -0.42]] },
      { s: 1.4, p: [[0, 0.42], [0.28, 0.32], [0.42, 0.0], [0.36, -0.34], [0, -0.42]] },
    ],
    { per: 3, step: 0.2, slices: 1 },
  );
  body(
    'dark',
    [
      { s: 0.42, p: [[0, -0.66], [0.1, -0.68], [0.13, -0.74], [0.1, -0.8], [0, -0.82]] },
      { s: 0.85, p: [[0, -0.5], [0.18, -0.52], [0.24, -0.6], [0.18, -0.68], [0, -0.7]] },
      { s: 1.5, p: [[0, -0.4], [0.24, -0.44], [0.34, -0.56], [0.26, -0.68], [0, -0.72]] },
      { s: 2.1, p: [[0, -0.5], [0.18, -0.54], [0.26, -0.62], [0.18, -0.7], [0, -0.72]] },
    ],
    { per: 3, step: 0.2, hit: false },
  );

  body(
    'glass',
    [
      { s: 1.25, p: oval(0.44, 0.42, 0.0) },
      { s: 1.6, p: oval(0.68, 0.72, 0.0, { cy: 0.26 }) },
      { s: 2.2, p: oval(0.82, 1.0, 0.02, { cy: 0.36, e: 2.3 }) },
      { s: 2.9, p: oval(0.88, 1.16, 0.1, { cy: 0.46, e: 2.3 }) },
      { s: 3.5, p: oval(0.82, 1.24, 0.25, { cy: 0.56 }) },
    ],
    { per: 3, step: 0.2, slices: 2 },
  );
  k.add('dark', skin(shapeRings([
    { s: 1.35, p: oval(0.4, 0.4, 0.0) },
    { s: 2.2, p: oval(0.73, 0.62, 0.0, { cy: 0.3 }) },
    { s: 3.3, p: oval(0.79, 0.72, 0.1, { cy: 0.4 }) },
  ], { per: 2, step: 0.6, center })), undefined, { hit: false });
  crew(k, 0, 0.42, Z(2.75), 0.86);
  body(
    'hull',
    [
      { s: 1.05, p: [[0, 0.36], [0.08, 0.34], [0.14, 0.3], [0.1, 0.24], [0, 0.22]] },
      { s: 1.45, p: [[0, 0.74], [0.16, 0.72], [0.3, 0.62], [0.24, 0.48], [0, 0.46]] },
      { s: 2.1, p: [[0, 1.06], [0.22, 1.05], [0.42, 0.95], [0.34, 0.78], [0, 0.76]] },
      { s: 2.9, p: [[0, 1.28], [0.3, 1.27], [0.6, 1.13], [0.5, 0.95], [0, 0.93]] },
      { s: 3.8, p: [[0, 1.58], [0.4, 1.55], [0.84, 1.28], [0.72, 1.05], [0, 1.02]] },
    ],
    { corners: [2], per: 4, step: 0.22, hit: false },
  );
  body(
    'accent',
    [
      { s: 4.0, p: oval(0.05, 1.62, 1.4) },
      { s: 4.6, p: oval(0.09, 1.9, 1.5) },
      { s: 5.8, p: oval(0.09, 1.82, 1.4) },
      { s: 7.4, p: oval(0.05, 1.28, 0.95) },
    ],
    { per: 2, step: 0.4, hit: false },
  );
  k.marker('drop', [0, -1.7, Z(5.4)]);
  lamp(k, 'strobe', [0, 1.92, Z(5.0)], 0.05);

  for (const s of [4.0, 5.2, 6.4, 7.6]) {
    const n = 30;
    const rays = [];
    for (let i = 0; i <= n; i++) {
      const a = PI * 0.95 + (PI * 1.1 * i) / n;
      rays.push([[Math.cos(a) * 5, 0.3 + Math.sin(a) * 5, Z(s) - 0.5 * Math.abs(Math.cos(a))], [-Math.cos(a), -Math.sin(a), 0]]);
    }
    strip(k, [torso], rays, { width: 0.035 });
  }

  k.mirror((side) => {
    k.add('hull', sphere(1, 24, 14), T([1.02, 0.82, Z(4.75)], [0.05, 0.12, -0.2], [0.56, 0.68, 1.3]));
    k.add('metal', cylinder(0.36, 0.36, 0.3, 28, 'x'), T([1.5, 0.92, Z(4.6)]), { hit: false });
    k.add('dark', torus(0.36, 0.05, 8, 28), T([1.6, 0.92, Z(4.6)], [0, PI / 2, 0]), { hit: false });
    k.add('dark', tube([[1.0, 1.35, Z(5.5)], [1.3, 1.42, Z(5.2)], [1.55, 1.15, Z(4.85)]], [0.06, 0.06, 0.05], 8), undefined, { hit: false });
    for (let i = 0; i < 4; i++) k.add('dark', box(0.05, 0.34, 0.07), T([1.2 - i * 0.05, 0.12, Z(5.9 + i * 0.22)], [0.4, 0, 0]), { hit: false });

    for (let row = 0; row < (coarse ? 0 : 3); row++) {
      for (let i = 0; i < 3; i++) {
        const s = 6.1 + row * 0.75;
        const a = 0.35 + i * 0.46;
        const w = 1.12 - row * 0.2;
        plume(k, 'hull', [Math.cos(a) * w * 0.98, 0.3 + Math.sin(a) * (1.12 - row * 0.26), Z(s)], -0.05, 0.2 + row * 0.03, a - PI / 2, 1.2, 0.62, { sweep: 0, droop: 0, cut: 0.1, thick: 0.03 });
      }
    }

    k.add('secondary', cylinder(0.06, 0.06, 1.2, 14), T([0.42, -0.72, Z(1.9)]), { hit: false });
    k.add('dark', cylinder(0.085, 0.085, 0.22, 14), T([0.42, -0.72, Z(1.32)]), { hit: false });
    k.add('secondary', roundedBox(0.24, 0.24, 0.9, 0.08), T([0.42, -0.74, Z(2.5)]), { hit: false });
    k.marker('muzzle', [0.42, -0.72, Z(1.15)]);

    k.add('hull', sphere(1, 20, 12), T([0.62, -0.96, Z(5.6)], [0.35, 0, 0.12], [0.3, 0.42, 0.95]), {});
    k.add('metal', tube([[0.64, -1.18, Z(6.1)], [0.66, -1.42, Z(5.5)], [0.66, -1.5, Z(4.7)]], [0.12, 0.09, 0.08], 10), undefined, { hit: false });
    k.add('dark', sphere(0.14, 14, 10), T([0.66, -1.5, Z(4.65)]), { hit: false });
    for (const f of coarse ? [0] : [-1, 0, 1]) {
      const x = 0.66 + f * 0.09;
      k.add('dark', tube([[x, -1.5, Z(4.65)], [x + f * 0.12, -1.42, Z(4.2)], [x + f * 0.2, -1.52, Z(3.8)], [x + f * 0.21, -1.76, Z(3.68)]], [0.08, 0.075, 0.055, 0.008], 8), undefined, { hit: false });
    }
    k.add('dark', tube([[0.66, -1.52, Z(4.75)], [0.66, -1.68, Z(5.0)], [0.66, -1.86, Z(4.96)]], [0.07, 0.055, 0.008], 8), undefined, { hit: false });
    k.marker('pylon', [0.95, -1.0, Z(4.6)]);
    k.marker('pylon', [0.3, -1.28, Z(5.2)]);
    if (side === 1) k.add('metal', cylinder(0.014, 0.02, 0.9, 8), T([0.3, 1.1, Z(7.9)], [-0.9, 0, 0]), { hit: false });
  });
  k.pop();

  const INNER = 3.5;
  const shoulder = [1.6, 0.92, Z(4.6)];
  const elbow = [INNER, 0.42, 0.35];
  for (const [name, flip] of [['L', 1], ['R', -1]]) {
    const wrap = (kit, fn) => (flip === 1 ? fn() : kit.within(T([0, 0, 0], [0, 0, 0], [-1, 1, 1]), fn));
    k.limb(`wing${name}`, [shoulder[0] * flip, shoulder[1], shoulder[2]], null, (w) =>
      wrap(w, () => {
        w.add('hull', liftSurface([
          { x: -0.1, y: 0, z: 0.62, chord: 1.7, t: 0.16 },
          { x: 1.2, y: 0.15, z: 0.72, chord: 1.6, t: 0.14 },
          { x: 2.6, y: 0.32, z: 0.78, chord: 1.4, t: 0.13 },
          { x: INNER, y: 0.42, z: 0.74, chord: 1.15, t: 0.13 },
        ], { points: 11, uvScale: UV }), undefined, { uv: 'keep', slices: 2 });
        w.add('metal', tube([[-0.15, 0, 0.1], [1.4, 0.14, 0.42], [INNER, 0.42, 0.35]], [0.17, 0.14, 0.15], 12), undefined, { hit: false });
        w.add('dark', cylinder(0.24, 0.24, 0.42, 22), T([INNER, 0.42, 0.35]), { hit: false });
        w.add('metal', cylinder(0.12, 0.12, 0.5, 18), T([INNER, 0.42, 0.35]), { hit: false });
        const n = 9;
        for (let i = 0; i < n; i++) {
          const t = i / (n - 1);
          const x = 0.1 + t * (INNER - 0.15);
          plume(w, 'hull', [x, t * 0.4 - 0.05 + i * 0.006, -0.3 + t * 0.08], 0.05 - t * 0.12, -0.02, 0.09, 2.55 + 0.35 * Math.sin(t * PI) - t * 0.1, 0.66, { sweep: 0.03, droop: 0.05 });
        }
        for (let i = 0; i < 8; i += coarse ? 2 : 1) {
          const t = i / 7;
          const x = 0.15 + t * (INNER - 0.25);
          plume(w, 'hull', [x, t * 0.4 + 0.06 + i * 0.006, 0.05 + t * 0.08], 0.04 - t * 0.1, -0.045, 0.09, 1.45, 0.62, { sweep: 0.03, droop: 0.04, cut: 0.2 });
        }
      }),
    );
    k.limb(`wingTip${name}`, [elbow[0] * flip, elbow[1], elbow[2]], `wing${name}`, (w) =>
      wrap(w, () => {
        w.add('hull', liftSurface([
          { x: -0.05, y: 0, z: 0.4, chord: 1.12, t: 0.13 },
          { x: 1.1, y: 0.03, z: 0.16, chord: 0.95, t: 0.12 },
          { x: 2.3, y: 0.02, z: -0.42, chord: 0.62, t: 0.12 },
        ], { points: 10, uvScale: UV }), undefined, { uv: 'keep', slices: 2 });
        w.add('metal', tube([[0, 0, 0], [1.2, 0.03, -0.1], [2.45, 0.02, -0.68]], [0.13, 0.1, 0.05], 10), undefined, { hit: false });
        const n = 9;
        for (let i = 0; i < n; i++) {
          const t = i / (n - 1);
          const x = 0.12 + t * 2.3;
          const z = -0.42 - t * t * 0.34;
          const yaw = -0.08 - 1.02 * Math.pow(t, 1.25);
          const len = 2.5 + 1.35 * Math.sin(Math.min(1, t * 1.15) * PI * 0.5) - 0.35 * t * t;
          plume(w, 'hull', [x, -0.04 + i * 0.012, z], yaw, -0.01, 0.08, len, 0.62 - t * 0.12, { sweep: -0.07 * t, droop: 0.02 - t * 0.06, cut: 0.7 });
        }
        for (let i = 0; i < 7; i += coarse ? 2 : 1) {
          const t = i / 6;
          const x = 0.12 + t * 2.1;
          plume(w, 'hull', [x, 0.07 + i * 0.008, -0.08 - t * t * 0.4], -0.06 - 0.8 * Math.pow(t, 1.3), -0.04, 0.08, 1.4, 0.56 - t * 0.06, { sweep: 0, droop: 0.03, cut: 0.3 });
        }
        w.add(name === 'L' ? 'navLeft' : 'navRight', sphere(0.06, 10, 6), T([2.42, 0.08, -0.42]), { hit: false });
        const tipYaw = -1.1;
        w.marker('wingtip', [2.42 - Math.sin(tipYaw) * 3.4, 0.1, -0.76 - Math.cos(tipYaw) * 3.4]);
      }),
    );
  }

  k.limb('tail', [0, 0.24, Z(9.45)], null, (w) => {
    w.add('metal', cylinder(0.24, 0.24, 0.7, 22, 'x'), T([0, 0, 0]), { hit: false });
    const n = 9;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      const a = (t - 0.5) * 2;
      const lift = 0.1 - Math.abs(a) * 0.08;
      plume(w, 'hull', [a * 0.3, lift, -0.1], -a * 0.62, -0.02, -a * 0.12, 3.05 - Math.abs(a) * 0.35, 0.72, { sweep: 0, droop: 0.015, cut: 0.25, thick: 0.034 });
    }
    for (let i = 0; i < 5; i++) {
      const a = (i / 4 - 0.5) * 2;
      plume(w, 'hull', [a * 0.24, 0.17 - Math.abs(a) * 0.06, 0.08], -a * 0.5, -0.05, -a * 0.12, 1.45, 0.6, { sweep: 0, droop: 0.02, cut: 0.15 });
    }
  });

  const pad = (x0, x1, y0, y1, z0, z1) => {
    for (const f of [1, -1]) k.hitBoxes.push(new THREE.Box3(new THREE.Vector3(Math.min(x0 * f, x1 * f), y0, z0), new THREE.Vector3(Math.max(x0 * f, x1 * f), y1, z1)).applyMatrix4(new THREE.Matrix4().makeScale(M, M, M)));
  };
  pad(1.6, 3.4, 0.2, 2.0, Z(7.6), Z(3.6));
  pad(3.4, 5.4, 0.4, 2.2, Z(7.6), Z(3.6));
  pad(5.4, 7.4, 0.5, 2.3, Z(8.0), Z(4.0));
  pad(7.4, 10.4, 0.5, 2.3, Z(8.0), Z(4.8));
  k.hitBoxes.push(new THREE.Box3(new THREE.Vector3(-1.7, -0.4, Z(length)), new THREE.Vector3(1.7, 0.9, Z(9.4))).applyMatrix4(new THREE.Matrix4().makeScale(M, M, M)));
  return k;
}

export function buildShrikeLod() {
  coarse = true;
  const k = buildShrike();
  coarse = false;
  return k;
}

export const LOD_BUILDERS = { orni: buildShrikeLod };

export const JET_BUILDERS = { f35: buildF35, f22: buildF22, su35: buildSu35, f15e: buildF15E, orni: buildShrike };
