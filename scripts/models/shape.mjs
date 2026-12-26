import { box, cylinder, Kit, lathe, liftSurface, roundedBox, signedVolume, sphere, superLoft, T, THREE, torus } from './kit.mjs';

export const PI = Math.PI;
export const M = 0.7;
export const UV = 0.21;
let coarse = false;

export const isCoarse = () => coarse;

export function setCoarse(value) {
  coarse = value;
}

export function monotone(xs, ys) {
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

export function centripetal(p0, p1, p2, p3, t) {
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

export function outline(points, corners, per, closed) {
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

export function skin(rings, { caps = [true, true], inward = false, uvScale = UV, wrap = true } = {}) {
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

export function shapeRings(keys, { corners = [], per = 4, step = 0.35, closed = false, center = 0 } = {}) {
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

export function ductRings(lip, { depth = 2.2, shrink = 0.05, shift = [0, 0], taper = 0.8 } = {}) {
  const c = [0, 0, 0];
  for (const p of lip) for (let k = 0; k < 3; k++) c[k] += p[k] / lip.length;
  const back = Math.min(...lip.map((p) => p[2])) - depth;
  const at = (f, t, dz) => lip.map((p) => [c[0] + shift[0] * t + (p[0] - c[0]) * f, c[1] + shift[1] * t + (p[1] - c[1]) * f, p[2] + (back - p[2]) * t + dz]);
  return { rim: [lip, at(1 - shrink, 0, -0.02), at(1 - shrink * 1.3, 0.1, 0)], inner: [at(1 - shrink * 1.3, 0.1, 0), at(1 - shrink * 1.6, 0.45, 0), at(taper, 1, 0)] };
}

export function quiet(fn) {
  const keep = Kit.debug;
  Kit.debug = false;
  const out = fn();
  Kit.debug = keep;
  return out;
}

export function intake(k, lip, options) {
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

export function cast(targets, origin, dir) {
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

export function strip(k, targets, rays, { width = 0.03, lift = 0.006, material = 'seam' } = {}) {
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

export function resample(points, step) {
  const out = [points[0]];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(...a.map((v, j) => b[j] - v)) / step));
    for (let j = 1; j <= n; j++) out.push(a.map((v, m) => v + ((b[m] - v) * j) / n));
  }
  return out;
}

export function makeJet(length, options = {}) {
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
    return { g, rings, keys, opts: { ...opts, center } };
  };
  const wing = (stations, opts = {}) =>
    k.add('hull', liftSurface(stations.map((st) => ({ ...st, z: Z(st.s), chord: st.end - st.s })), { points: opts.points ?? 13, vertical: !!opts.vertical, uvScale: UV, camber: opts.camber ?? 0 }), undefined, { uv: 'keep', slices: opts.slices ?? null, hit: opts.hit ?? true, crease: 30 });
  const mark = (name, x, y, s, dz = 0) => k.marker(name, [x, y, Z(s) + dz / M]);
  return { k, center, Z, top, bottom, both, flank, inner, hoop, body, wing, mark };
}

export function petalNozzle(k, { x, y, z, radius, length, petals = 15, exit = 0.86, throat = 0.7, serrate = 0, groove = 0.03, material = 'metal', rot = 0 }) {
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

export function crew(k, x, y, z, scale = 1) {
  if (coarse) return;
  k.within(T([x, y, z], [0, 0, 0], scale), () => {
    k.add('dark', roundedBox(0.46, 0.74, 0.16, 0.05), T([0, 0.3, -0.34], [-0.28, 0, 0]), { hit: false });
    k.add('secondary', roundedBox(0.32, 0.18, 0.18, 0.05), T([0, 0.66, -0.42], [-0.2, 0, 0]), { hit: false });
    k.add('secondary', roundedBox(0.44, 0.34, 0.24, 0.09), T([0, 0.2, -0.12], [-0.2, 0, 0]), { hit: false });
    k.add('secondary', sphere(0.15, 14, 10), T([0, 0.52, -0.14], [0, 0, 0], [1, 1.05, 1.12]), { hit: false });
    k.add('dark', sphere(0.12, 12, 8), T([0, 0.5, -0.05], [0, 0, 0], [1, 0.85, 0.95]), { hit: false });
  });
}

export function lamp(k, material, pos, r = 0.05) {
  k.add(material, sphere(r, 10, 6), T(pos, [0, 0, 0], [0.7, 0.7, 1.6]), { hit: false });
}

export function chined(w, t, b, sh = 0.45, cy = 0) {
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

export function oval(w, t, b, { cy = null, e = 2, eb = null } = {}) {
  const c = cy ?? (t + b) / 2;
  return Array.from({ length: 9 }, (_, i) => {
    const a = PI / 2 - (i / 8) * PI;
    const s = Math.sin(a);
    const x = Math.cos(a);
    const p = 2 / (s < 0 ? eb ?? e : e);
    return [i === 0 || i === 8 ? 0 : w * Math.pow(Math.max(x, 0), p), c + Math.sign(s) * Math.pow(Math.abs(s), p) * (s > 0 ? t - c : c - b)];
  });
}

export function boxy(x0, x1, y0, y1, r, rake = null) {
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

export function round(cx, cy, r, ry = r) {
  return Array.from({ length: 12 }, (_, i) => {
    const a = PI / 2 + PI / 6 - (i * PI) / 6;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * ry];
  });
}

export function cabin(k, center, hullKeys, glassKeys, height = 0.03) {
  const roof = monotone(hullKeys.map((q) => q.s), hullKeys.map((q) => q.p[0][1]));
  const keys = glassKeys.slice(1, -1).map((q) => {
    const w = Math.max(...q.p.map((v) => v[0])) * 0.86;
    const h = roof(q.s) + height;
    return { s: q.s, p: [[0, h], [w * 0.6, h], [w, h - 0.02], [w, h - 0.3], [0, h - 0.3]] };
  });
  k.add('dark', skin(shapeRings(keys, { corners: [2, 3], per: 1, step: 0.8, center })), undefined, { hit: false });
}

export function pylon(k, x, y, z, height, length) {
  k.add('secondary', superLoft([
    { z: z + length * 0.55, w: 0.01, h: height / 2, y: y - height / 2 },
    { z: z + length * 0.35, w: 0.06, h: height / 2, y: y - height / 2 },
    { z: z - length * 0.3, w: 0.06, h: height / 2, y: y - height / 2 },
    { z: z - length * 0.5, w: 0.01, h: height * 0.45, y: y - height * 0.45 },
  ].map((q) => ({ ...q, x, e: 6 })), { segments: 16 }), undefined, { hit: false });
}

export class Rig extends Kit {
  constructor(options) {
    super(options);
    this.limbs = [];
  }

  limb(name, pivot, parent, draw) {
    const kit = new Kit({ uvScale: this.uvScale, crease: 24, sliceLength: 1.4, pad: 0.55, minHit: 0.6 });
    kit.push(T([0, 0, 0], [0, 0, 0], M));
    draw(kit);
    kit.pop();
    const group = this.group;
    const base = parent ? this.limbs.find((l) => l.name === parent && l.group === group).world : [0, 0, 0];
    const local = pivot.map((v) => v * M);
    const world = local.map((v, i) => v + base[i]);
    const shift = new THREE.Vector3(...world);
    for (const b of kit.hitBoxes) this.pushHit(b.clone().translate(shift));
    for (const m of kit.markers) this.markers.push({ name: m.name, group: this.group, position: m.position.map((v, i) => +(v + world[i]).toFixed(4)) });
    this.limbs.push({ name, kit, local, world, parent, group });
    this.parts[group] ||= {};
  }

  build(materials, name, keep = null) {
    const out = super.build(materials, name, keep);
    const groups = {};
    for (const l of this.limbs) {
      if (keep && !keep(l.group)) continue;
      const id = `${l.group}-${l.name}`;
      const part = l.kit.build(materials, id);
      part.root.name = l.group === 'wings0' ? l.name : id;
      part.root.position.set(...l.local);
      groups[id] = part.root;
      (l.parent ? groups[`${l.group}-${l.parent}`] : this.holders[l.group]).add(part.root);
      out.tris += part.tris;
      out.counts[l.group] = (out.counts[l.group] || 0) + part.tris;
    }
    return out;
  }
}

export function tube(points, radii, segments = 10, squash = 1) {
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

export function feather(length, width, { sweep = 0.1, cut = 0.45, droop = 0.05, thick = 0.028 } = {}) {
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

export function flatFeather(length, width, { sweep = 0.1, droop = 0.05 } = {}) {
  return skin([[0, 0.5], [0.6, 1], [1, 0.35]].map(([t, f]) => {
    const w = (width / 2) * f;
    const x = sweep * length * t * t;
    const y = -droop * length * t * t;
    return [[x - w, y, -length * t], [x, y + 0.05, -length * t], [x + w, y, -length * t], [x, y - 0.03, -length * t]];
  }));
}

export function plume(k, material, root, yaw, pitch, roll, length, width, options) {
  k.add(material, coarse ? flatFeather(length, width, options) : feather(length, width, options), new THREE.Matrix4().makeTranslation(...root).multiply(new THREE.Matrix4().makeRotationY(yaw)).multiply(new THREE.Matrix4().makeRotationX(pitch)).multiply(new THREE.Matrix4().makeRotationZ(roll)), { uv: 'keep', hit: false, crease: 14 });
}
