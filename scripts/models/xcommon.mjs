import { bay, blades, channel, collar, emitter, energyRack, flatNozzle, ionDrive, lance, paddles, patch, pod, rail, revolve, ribbon, ringBand, rotary, throat } from './evolve.mjs';
import { box, cylinder, roundedBox, sphere, superLoft, T, THREE, torus } from './kit.mjs';
import { cabin, crew, lamp, M, makeJet, monotone, petalNozzle, PI, quiet, Rig, skin, UV } from './shape.mjs';

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function start(length, balance, options = {}) {
  const jet = makeJet(length, { balance, ...options });
  Object.setPrototypeOf(jet.k, Rig.prototype);
  jet.k.limbs = [];
  jet.k.push(T([0, 0, 0], [0, 0, 0], M));
  return jet;
}

export function sections(rows, make) {
  return rows.map(([s, ...rest]) => ({ s, p: make(...rest) }));
}

export function lens(w, t, b, { cy = 0, edge = 0.06, soft = 0.5 } = {}) {
  return [
    [0, t],
    [w * 0.3, t - (t - cy) * 0.1 * soft],
    [w * 0.58, t - (t - cy) * 0.42 * soft - (t - cy) * 0.05],
    [w * 0.84, cy + (t - cy) * 0.3 * soft + edge * 0.6],
    [w, cy],
    [w * 0.84, cy + (b - cy) * 0.3 * soft - edge * 0.6],
    [w * 0.58, b - (b - cy) * 0.42 * soft - (b - cy) * 0.05],
    [w * 0.3, b - (b - cy) * 0.1 * soft],
    [0, b],
  ];
}

export function planform(k, keys, { center, sub = 0.35, points = 16, material = 'hull', peak = 0.36, nose = 0.5, tail = 1, slices = 8, hit = true, crease = 30, from = null } = {}) {
  const xs = keys.map((q) => q.x);
  const curve = (get) => monotone(xs, keys.map(get));
  const le = curve((q) => q.s);
  const te = curve((q) => q.end);
  const y = curve((q) => q.y ?? 0);
  const up = curve((q) => q.up);
  const dn = curve((q) => q.dn);
  const stations = [];
  for (let i = 0; i < xs.length - 1; i++) {
    const n = Math.max(1, Math.round((xs[i + 1] - xs[i]) / sub));
    for (let j = 0; j < n; j++) stations.push(xs[i] + ((xs[i + 1] - xs[i]) * j) / n);
  }
  stations.push(xs[xs.length - 1]);
  const shape = (c) => {
    if (c <= 0 || c >= 1) return 0;
    if (c < peak) return Math.pow(Math.sin((c / peak) * PI * 0.5), nose * 2);
    const t = (c - peak) / (1 - peak);
    return Math.pow(Math.cos(t * PI * 0.5), tail);
  };
  const cs = [];
  for (let i = 0; i <= points; i++) cs.push((1 - Math.cos((i / points) * PI)) / 2);
  const ringAt = (x) => {
    const ax = Math.abs(x);
    const a = le(ax);
    const b = te(ax);
    const ring = [];
    for (let i = points; i >= 0; i--) ring.push([x, y(ax) + up(ax) * shape(cs[i]), center - lerp(a, b, cs[i])]);
    for (let i = 1; i < points; i++) ring.push([x, y(ax) - dn(ax) * shape(cs[i]), center - lerp(a, b, cs[i])]);
    return ring;
  };
  const all = from === null ? [...stations.slice(1).reverse().map((x) => -x), ...stations] : stations;
  const g = k.add(material, skin(all.map(ringAt)), undefined, { uv: 'triplanar', slices, hit, crease });
  const make = (sign) => {
    const raw = (s, x) => {
      const ax = Math.abs(x);
      const c = clamp((s - le(ax)) / (te(ax) - le(ax)), 0, 1);
      return [x, y(ax) + (sign > 0 ? up(ax) : -dn(ax)) * shape(c), center - s];
    };
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const f = (s, x, lift = 0) => {
      const p = raw(s, x);
      if (!lift) return p;
      const p1 = raw(s - 0.08, x);
      const p2 = raw(s + 0.08, x);
      const q1 = raw(s, x - 0.05);
      const q2 = raw(s, x + 0.05);
      a.set(p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]);
      b.set(q2[0] - q1[0], q2[1] - q1[1], q2[2] - q1[2]);
      a.cross(b).normalize();
      if (!Number.isFinite(a.x) || a.lengthSq() < 0.5) return p;
      return [p[0] + a.x * lift * f.sign, p[1] + a.y * lift * f.sign, p[2] + a.z * lift * f.sign];
    };
    f.sign = sign > 0 ? -1 : 1;
    return f;
  };
  return { g, top: make(1), bottom: make(-1), le, te, y, up, dn, shape, ringAt };
}

export function facets(k, material, verts, faces, { inside = [0, 0, 0], hit = true, slices = null } = {}) {
  const pos = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  const o = new THREE.Vector3(...inside);
  for (const face of faces) {
    const pts = face.map((i) => verts[i]);
    const mid = new THREE.Vector3();
    for (const p of pts) mid.add(a.set(...p));
    mid.divideScalar(pts.length);
    for (let i = 1; i < pts.length - 1; i++) {
      a.set(...pts[0]);
      b.set(...pts[i]);
      c.set(...pts[i + 1]);
      n.subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
      const flip = n.dot(new THREE.Vector3().subVectors(mid, o)) < 0;
      const tri = flip ? [pts[0], pts[i + 1], pts[i]] : [pts[0], pts[i], pts[i + 1]];
      for (const p of tri) pos.push(...p);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return quiet(() => k.add(material, g, undefined, { hit, slices, crease: 1 }));
}

const bump = (t, front = 0.38) => {
  if (t <= 0 || t >= 1) return 0;
  return t < front ? Math.sin((t / front) * PI * 0.5) : Math.cos(((t - front) / (1 - front)) * PI * 0.5);
};

export function bubble(jet, targets, roof, { s0, s1, w, rise, front = 0.4, sink = 0.34, frame = null, pilots = [], bow = 0.55, seat = 0.5, steps = 9, sill = true, square = 0.94 }) {
  const { k, center, Z, top, hoop } = jet;
  const keys = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const s = lerp(s0, s1, t);
    const u = i === 0 ? 0.04 : i === steps ? 0.985 : t;
    const h = roof(s) + rise * Math.pow(bump(u, front), 0.8);
    const ww = w * Math.pow(bump(u, front), bow);
    const base = roof(s) - sink;
    keys.push({ s, p: [[0, h], [ww * 0.56, h - (h - roof(s) + 0.05) * 0.1], [ww * square, lerp(roof(s) - 0.02, h, 0.42)], [ww, base + 0.05], [0, base]] });
  }
  const glass = jet.body('glass', keys, { corners: [3], per: 5, step: 0.24, slices: 2 });
  const hulls = keys.map((q) => ({ s: q.s, p: [[0, roof(q.s)]] }));
  cabin(k, center, hulls, keys, 0.035);
  for (const [s, y, scale = 1] of pilots) {
    crew(k, 0, roof(s) + y - seat, Z(s), scale);
    k.add('dark', roundedBox(w * 0.95, 0.2, 0.5, 0.07, 2), T([0, roof(s) + 0.02, Z(Math.max(s - 0.95, s0 + (s1 - s0) * 0.27))], [0.14, 0, 0]), { hit: false });
  }
  for (const s of frame || []) hoop([glass.g], s, roof(s) - 0.12, 0.12, PI - 0.12, { material: 'dark', width: 0.09, lift: 0.012, count: 26 });
  if (sill) {
    const line = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      line.push([w * Math.pow(bump(clamp(t, 0.03, 0.98), front), bow) * 1.0 + 0.05, lerp(s0 - 0.05, s1 + 0.05, t)]);
    }
    const loop = [[0, s0 - 0.12], ...line, [0, s1 + 0.12]];
    top(targets, loop, { width: 0.05, material: 'dark' });
    top(targets, loop.map(([x, s]) => [-x, s]), { width: 0.05, material: 'dark' });
  }
  return { glass, keys };
}

export function roofOf(keys, index = 0) {
  return monotone(keys.map((q) => q.s), keys.map((q) => q.p[index][1]));
}

export function nav(k, side, x, y, z, r = 0.055) {
  lamp(k, side === 1 ? 'navLeft' : 'navRight', [x, y, z], r);
}

function plate(a, b, lo, hi, openA = true, openB = true) {
  const w = hi - lo;
  const d = Math.min(0.55, (b - a) * 0.2);
  const rows = [];
  if (openA) rows.push([a, lo + w * 0.28, hi - w * 0.22], [a + d, lo, hi]);
  else rows.push([a, lo, hi]);
  if (openB) rows.push([b - d, lo, hi], [b, lo + w * 0.22, hi - w * 0.3]);
  else rows.push([b, lo, hi]);
  return rows;
}

export function armorSet(k, stage, zones, { both = true, spine = [] } = {}) {
  const draw = () => {
    for (const z of zones) {
      if ((z.from || 1) > stage) continue;
      const w = z.hi - z.lo;
      const len = z.b - z.a;
      const nu = z.nu || 5;
      if (stage === 1) {
        patch(k, z.f, plate(z.a + len * 0.14, z.b - len * 0.16, z.lo + w * 0.2, z.hi - w * 0.22), { material: 'plate', lift: 0.045, nu, step: 0.55 });
        continue;
      }
      const cuts = z.cuts || [z.a + len * 0.52];
      const marks = [z.a, ...cuts, z.b];
      const gap = 0.07;
      const lift = (stage === 3 ? 0.12 : 0.075) * (z.thick || 1);
      const grow = stage === 3 ? 0 : 0.08;
      for (let i = 0; i < marks.length - 1; i++) {
        const a = marks[i] + (i ? gap : 0);
        const b = marks[i + 1] - (i < marks.length - 2 ? gap : 0);
        patch(k, z.f, plate(a, b, z.lo + w * grow, z.hi - w * grow, i === 0, i === marks.length - 2), { material: z.material || 'hull', lift, bevel: 0.07, nu, step: 0.5 });
      }
      for (const c of cuts) {
        if (stage === 3) channel(k, z.f, [[c, z.lo + w * 0.06], [c, z.hi - w * 0.06]], { width: 0.035 });
        else ribbon(k, z.f, [[c, z.lo + w * 0.12], [c, z.hi - w * 0.12]], { width: 0.05, material: 'dark' });
      }
    }
    if (stage >= 2) for (const line of spine) {
      if (stage === 3) channel(k, line.f, line.path, { width: 0.04, lift: 0.03 });
      else ribbon(k, line.f, line.path, { width: 0.05, lift: 0.025, material: 'dark' });
    }
  };
  if (both) k.mirror(draw);
  else draw();
}

export function gunSet(k, Z, a, { port = null, scale = 1, single = true } = {}) {
  const tilt = a.tilt || 0;
  const c = scale;
  if (port) k.on('gun0', port);
  k.on('gun1', () => {
    const draw = () => {
      pod(k, 'plate', a.x, a.y, [[Z(a.s), 0.14 * c, 0.12 * c], [Z(a.s + 0.5 * c), 0.21 * c, 0.16 * c], [Z(a.s + 2 * c), 0.24 * c, 0.18 * c, -0.03], [Z(a.s + 3.6 * c), 0.03, 0.03, -0.08]], { e: 2.8, tilt: -tilt });
      k.within(T([a.x, a.y, 0], [0, 0, -tilt]), () => {
        rotary(k, 0, 0, Z(a.s - 0.8 * c), { length: 1.0 * c, radius: 0.11 * c });
        k.add('dark', cylinder(0.135 * c, 0.15 * c, 0.12, 20), T([0, 0, Z(a.s)]), { hit: false });
      });
    };
    if (single && a.x) k.within(new THREE.Matrix4().makeScale(-1, 1, 1), draw);
    else if (a.x) k.mirror(draw);
    else draw();
  });
  const pair = (fn) => (a.x ? k.mirror(fn) : fn());
  k.on('gun2', () => pair(() => {
    pod(k, 'plate', a.x, a.y, [[Z(a.s - 0.5 * c), 0.16 * c, 0.13 * c], [Z(a.s + 0.2 * c), 0.26 * c, 0.17 * c], [Z(a.s + 2.1 * c), 0.28 * c, 0.17 * c, -0.02], [Z(a.s + 4 * c), 0.03, 0.03, -0.1]], { e: 4, tilt: -tilt });
    emitter(k, a.x, a.y, Z(a.s - 2.1 * c), { length: 1.9 * c, radius: 0.11 * c, coils: 5 });
  }));
  k.on('gun3', () => pair(() => {
    pod(k, 'hull', a.x, a.y, [[Z(a.s - 1.4 * c), 0.13 * c, 0.13 * c], [Z(a.s - 0.5 * c), 0.32 * c, 0.22 * c], [Z(a.s + 2 * c), 0.34 * c, 0.22 * c, -0.02], [Z(a.s + 4.4 * c), 0.03, 0.03, -0.12]], { e: 4, tilt: -tilt });
    lance(k, a.x, a.y, Z(a.s - 4.4 * c), { length: 3.7 * c, radius: 0.16 * c, coils: 5 });
  }));
}

export function missileSet(k, Z, { rails = [], bays = [], racks = null, extra = [] }) {
  k.on('missile1', () => k.mirror(() => {
    for (const [x, y, s, o = {}] of rails) rail(k, x, y, Z(s), { length: 2.1, drop: 0.22, ...o });
    for (const [x, y, s] of extra) k.marker('pylon', [x, y, Z(s)]);
  }));
  k.on('missile2', () => k.mirror(() => {
    for (const [x, y, s, o = {}] of bays) bay(k, x, y, Z(s), { width: 0.5, height: 0.3, length: 4, ...o });
  }));
  k.on('missile3', () => k.mirror(() => {
    for (const [x, y, s, o = {}] of racks || bays) energyRack(k, x, y, Z(s), { length: 3.2, cells: 3, drop: 0.14, ...(o.rack || {}), tilt: o.tilt || 0 });
  }));
}

function fairing(k, Z, q, stage) {
  if (!q || stage < 2) return;
  const g = stage === 3 ? 1.15 : 1;
  const l = q.b - q.a;
  const a = stage === 3 ? q.a - l * 0.08 : q.a;
  pod(k, stage === 3 ? 'hull' : 'plate', q.x, q.y, [
    [Z(a), 0.03, 0.02],
    [Z(a + l * 0.1), q.w * 0.84 * g, q.h * 0.7 * g],
    [Z(a + l * 0.42), q.w * g, q.h * g],
    [Z(a + l * 0.8), q.w * 0.8 * g, q.h * 0.8 * g, -(q.drop || 0) * 0.5],
    [Z(q.b), 0.04, 0.03, -(q.drop || 0)],
  ], { e: 5, tilt: -(q.tilt || 0) });
  k.add(stage === 3 ? 'glow' : 'dark', box(q.w * 1.3, stage === 3 ? 0.06 : 0.1, 0.05), T([q.x, q.y + 0.035, Z(a + l * 0.022)], [0.6, 0, -(q.tilt || 0)]), { hit: false });
}

export function roundEngine(k, Z, { x, y, s, r, len = 1.5, petals = 15, ring = null, cowl = null, exit = 0.86, boosters = null, drive = {}, base = {} }) {
  const pair = (fn) => (x ? k.mirror(fn) : fn());
  const c = r / 0.66;
  k.on('engine0', () => pair(() => petalNozzle(k, { x, y, z: Z(s), radius: r, length: len, petals, exit, throat: 0.72, ...base })));
  k.on('engine1', () => pair(() => {
    revolve(k, 'plate', [x, y, Z(s)], [[r * 0.94, 0.12], [r * 1.12, -0.02], [r * 1.14, -0.3 * c], [r * 1.05, -0.42 * c]], { segments: 36 });
    paddles(k, { x, y, z: Z(s + 0.33 * c), radius: r * 1.1, length: len * 0.9, count: 12, exit: 0.86, gap: 0.05, taper: 0.6 });
    throat(k, { x, y, z: Z(s + 0.33 * c + len * 0.72), radius: r * 0.92, depth: len * 0.72 });
    k.marker('engine', [x, y, Z(s + 0.33 * c + len * 0.95) - 0.36]);
    if (ring) collar(k, ring, { grow: 0.05, depth: 0.55 });
  }));
  k.on('engine2', () => pair(() => {
    revolve(k, 'plate', [x, y, Z(s - 0.15)], [[r * 0.94, 0.12], [r * 1.2, -0.02], [r * 1.26, -0.42 * c], [r * 1.18, -0.58 * c], [r * 1.02, -0.6 * c]], { segments: 36 });
    revolve(k, 'glow', [x, y, Z(s + 0.42 * c)], [[r * 1.12, 0], [r * 1.12, -0.07]], { segments: 36 });
    paddles(k, { x, y, z: Z(s + 0.46 * c), radius: r * 1.18, length: len * 1.15, count: 8, exit: 0.8, gap: 0.12, taper: 0.4, thick: 0.1 * c });
    throat(k, { x, y, z: Z(s + 0.46 * c + len * 0.62), radius: r, depth: len * 0.62 });
    k.marker('engine', [x, y, Z(s + 0.46 * c + len * 0.95) - 0.36]);
    if (ring) collar(k, ring, { grow: 0.085, depth: 0.75, glow: true });
    fairing(k, Z, cowl, 2);
  }));
  k.on('engine3', () => pair(() => {
    ionDrive(k, { x, y, z: Z(s - 0.35), radius: r * 1.3, length: len * 1.7, rings: 3, vanes: 6, segments: 32, ...drive });
    k.marker('engine', [x, y, Z(s - 0.35 + len * 1.7) - 0.36]);
    if (ring) collar(k, ring, { grow: 0.12, depth: 0.95, glow: true });
    fairing(k, Z, cowl, 3);
    if (boosters) booster(k, Z, boosters);
  }));
}

export function booster(k, Z, { x, y, s, r = 0.34, len = 1.3, body = 2.4 }) {
  k.within(T([x, y, 0]), () => {
    pod(k, 'plate', 0, 0, [[Z(s - body), 0.03, 0.03], [Z(s - body * 0.78), r * 0.72, r * 0.72], [Z(s - body * 0.3), r * 1.04, r], [Z(s), r * 0.94, r * 0.9]], { e: 2.6, segments: 24 });
    ionDrive(k, { x: 0, y: 0, z: Z(s - 0.05), radius: r * 0.95, length: len, rings: 2, vanes: 4, segments: 20 });
    k.marker('engine', [0, 0, Z(s + len) - 0.36]);
  });
}

export function flatEngine(k, Z, { cx, half, s0, length, y0, y1, exit = 0.16, tooth = 0.5, ring = null, cowl = null, drive = {}, split = 3, boosters = null, stock = true, ringGrow = 1 }) {
  const pair = (fn) => (cx ? k.mirror(fn) : fn());
  const mid = (y0 + y1) / 2;
  const tall = y0 - y1;
  if (stock) k.on('engine0', () => pair(() => {
    flatNozzle(k, Z, { cx, half, s0, length, y0, y1, exit, tooth });
    k.marker('engine', [cx, mid, Z(s0 + length + tooth) - 0.3]);
  }));
  k.on('engine1', () => pair(() => {
    flatNozzle(k, Z, { cx, half: half * 1.05, s0: s0 - 0.05, length: length * 1.12, y0: y0 + 0.04, y1: y1 - 0.04, exit: exit * 1.25, tooth: tooth * 1.45, split: 2 });
    k.marker('engine', [cx, mid, Z(s0 + length * 1.12 + tooth) - 0.36]);
    if (ring) collar(k, ring, { grow: 0.05 * ringGrow, depth: 0.55 });
  }));
  k.on('engine2', () => pair(() => {
    flatNozzle(k, Z, { cx, half: half * 1.08, s0: s0 - 0.1, length: length * 1.35, y0: y0 + tall * 0.08, y1: y1 - tall * 0.08, exit: exit * 1.55, tooth: tooth * 0.8, split, glow: true });
    k.marker('engine', [cx, mid, Z(s0 + length * 1.35 + tooth * 0.5) - 0.36]);
    if (ring) collar(k, ring, { grow: 0.085 * ringGrow, depth: 0.75, glow: true });
    fairing(k, Z, cowl, 2);
  }));
  k.on('engine3', () => pair(() => {
    const radius = half * 1.32;
    ionDrive(k, { x: cx, y: mid, z: Z(s0 - 0.25), radius, length: length * 1.5, rings: 3, vanes: 6, squash: clamp((tall * 0.62) / radius, 0.42, 1), sides: 8, ...drive });
    k.marker('engine', [cx, mid, Z(s0 - 0.25 + length * 1.5) - 0.36]);
    if (ring) collar(k, ring, { grow: 0.12 * ringGrow, depth: 0.95, glow: true });
    fairing(k, Z, cowl, 3);
    if (boosters) booster(k, Z, boosters);
  }));
}

export function gearDoors(jet, targets, noseS, mainX, mainS, { nose = 0.24, main = 0.32, length = 1.6 } = {}) {
  const { bottom } = jet;
  const tooth = (x0, x1, a, b) => [[x0, a], [(x0 + x1) / 2, a - 0.16], [x1, a], [x1, b], [(x0 + x1) / 2, b + 0.16], [x0, b], [x0, a]];
  bottom(targets, tooth(-nose, nose, noseS, noseS + length));
  bottom(targets, [[0, noseS - 0.16], [0, noseS + length + 0.16]], { width: 0.022 });
  if (mainX) for (const sign of [1, -1]) bottom(targets, tooth(sign * (mainX - main), sign * (mainX + main), mainS, mainS + length * 1.15));
}

export function sensorEye(k, x, y, z, r = 0.12) {
  k.add('dark', cylinder(r * 1.25, r * 1.35, r * 0.5, 18, 'y'), T([x, y, z]), { hit: false });
  k.add('glass', sphere(r, 18, 10), T([x, y + r * 0.35, z]), { hit: false });
}

export function facetedEye(k, x, y, z, w = 0.3, l = 0.7, h = 0.16) {
  const v = [[-w, 0, l * 0.3], [0, 0, l * 0.6], [w, 0, l * 0.3], [w, 0, -l * 0.3], [0, 0, -l * 0.5], [-w, 0, -l * 0.3], [0, -h, l * 0.18], [0, -h, -l * 0.18]].map((p) => [p[0] + x, p[1] + y, p[2] + z]);
  facets(k, 'glass', v, [[0, 1, 6], [1, 2, 6], [2, 3, 7, 6], [3, 4, 7], [4, 5, 7], [5, 0, 6, 7]], { inside: [x, y + 0.1, z], hit: false });
}

export function vents(k, x, y, z, { count = 5, width = 0.55, step = 0.13, tilt = 0, pitch = 0 } = {}) {
  for (let i = 0; i < count; i++) k.add('dark', box(width, 0.025, 0.05), T([x, y, z - i * step], [pitch, 0, tilt]), { hit: false });
}

export function pitot(k, x, y, z, length = 0.8, r = 0.022) {
  k.add('metal', cylinder(r * 0.4, r, length, 8), T([x, y, z + length / 2]), { hit: false });
}

export function boosterAt(k, Z, x, y, s, r, bodyLength, len = r * 3.8) {
  booster(k, Z, { x, y, s, r, len, body: bodyLength });
}

export function ionTip(k, Z, x, y, s, r, len) {
  ionDrive(k, { x, y, z: Z(s), radius: r, length: len, rings: 2, vanes: 4, segments: 22 });
  k.marker('engine', [x, y, Z(s + len) - 0.36]);
}

export function crewAt(k, x, y, z, scale = 1) {
  crew(k, x, y, z, scale);
}

const UP = new THREE.Vector3(0, 1, 0);

export function slant(p, q) {
  const a = new THREE.Vector3(...p);
  const b = new THREE.Vector3(...q);
  const d = new THREE.Vector3().subVectors(b, a);
  const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
  return m.setPosition(a.add(b).multiplyScalar(0.5));
}

export function quad(p) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([p[0], p[2], p[1], p[0], p[3], p[2]].flat(), 3));
  return g;
}

export function facePlate(k, verts, face, inside, { inset = 0.2, lift = 0.08, bevel = 0.06, material = 'hull', glow = false } = {}) {
  const pts = face.map((i) => new THREE.Vector3(...verts[i]));
  const mid = new THREE.Vector3();
  for (const p of pts) mid.addScaledVector(p, 1 / pts.length);
  const n = new THREE.Vector3();
  for (let i = 0; i < pts.length; i++) n.add(new THREE.Vector3().subVectors(pts[i], mid).cross(new THREE.Vector3().subVectors(pts[(i + 1) % pts.length], mid)));
  n.normalize();
  if (n.dot(new THREE.Vector3().subVectors(mid, new THREE.Vector3(...inside))) < 0) {
    n.negate();
    pts.reverse();
  }
  const flat = pts.map((p) => {
    const q = p.clone().lerp(mid, inset);
    return q;
  });
  const reach = Math.min(...flat.map((p) => p.distanceTo(mid)));
  const ring = (h, pull) => flat.map((p) => p.clone().lerp(mid, pull / Math.max(reach, 0.2)).addScaledVector(n, h).toArray());
  quiet(() => {
    k.add(material, skin([ring(-0.05, 0), ring(lift * 0.5, 0), ring(lift, bevel)], { caps: [false, true] }), undefined, { hit: false, crease: 8 });
    if (glow) k.add('glow', skin([ring(0.004, -0.035), ring(0.016, -0.035), ring(0.016, 0.02)], { caps: [false, false] }), undefined, { hit: false, crease: 60 });
  });
}

export function crescent(jet, stage, rows, { cuts = [], edge = 0, glow = false, stagger = 0, fins = [], second = 0, sharp = false } = {}) {
  const { k, Z } = jet;
  const xs = rows.map((r) => r[0]);
  const of = (i) => monotone(xs, rows.map((r) => r[i]));
  const [y, a, b, h] = [1, 2, 3, 4].map(of);
  const xAt = (t) => lerp(xs[0], xs[xs.length - 1], 1 - Math.pow(1 - t, 1.5));
  const list = [];
  const n = 18;
  for (let i = 0; i <= n; i++) {
    const x = xAt(i / n);
    const chord = b(x) - a(x);
    list.push({ x, y: y(x), s: a(x), end: b(x), t: clamp((h(x) * 2) / chord, 0.012, 0.09) });
  }
  k.on(`wings${stage}`, () => k.mirror((side) => {
    const out = blades(k, Z, list, { cuts, edge, glow, stagger, gap: 0.12, slices: cuts.length ? 2 : 7, points: 13 });
    const last = xs[xs.length - 1];
    const limit = cuts[0] || last;
    const follow = (f, from, to) => {
      const line = [];
      for (let i = 0; i <= 10; i++) {
        const x = lerp(from, to, i / 10);
        line.push([x, lerp(a(x), b(x), f)]);
      }
      return line;
    };
    jet.both([out[0]], follow(0.14, 2.0, Math.min(limit - 0.15, last * 0.92)));
    jet.both([out[0]], follow(0.74, 2.6, Math.min(limit - 0.15, last * 0.9)));
    for (const x of [3.4, 5.0, 6.6]) if (x < limit - 0.2) jet.both([out[0]], [[x, lerp(a(x), b(x), 0.74)], [x, b(x) - 0.05]]);
    for (const x of [2.9, 4.4]) if (x < limit - 0.4) jet.top([out[0]], [[x, lerp(a(x), b(x), 0.3)], [x + 0.3, lerp(a(x), b(x), 0.34)], [x + 0.35, lerp(a(x), b(x), 0.58)], [x, lerp(a(x), b(x), 0.6)], [x, lerp(a(x), b(x), 0.3)]], { width: 0.024 });
    const tx = last * 0.985;
    nav(k, side, tx - 0.06, y(tx) + 0.05, Z(lerp(a(tx), b(tx), 0.35)));
    k.marker('wingtip', [last, y(last), Z(b(last) + stagger * cuts.length)]);
    for (const [x, tilt, s0, s1, tall, sweep] of fins) k.within(T([x, 0.08, 0], [0, 0, tilt]), () => {
      const [fin] = blades(k, Z, [
        { x: -0.1, s: s0, end: s1, t: 0.045 },
        { x: tall * 0.6, s: s0 + sweep * 0.75, end: s1 + sweep * 0.35, t: 0.04 },
        { x: tall, s: s0 + sweep * 1.6, end: s1 + sweep * 0.75, t: 0.034 },
      ], { edge, glow, vertical: true, cuts: stage === 3 ? [tall * 0.5] : [], gap: 0.09, slices: 2 });
      jet.flank([fin], [[0.4, s1 - 0.7], [tall * 0.85, s1 + sweep * 0.2]]);
      jet.inner([fin], [[0.4, s1 - 0.7], [tall * 0.85, s1 + sweep * 0.2]]);
    });
    if (second) {
      const inner = list.filter((q) => q.x < last * second && q.x > 1.8).map((q) => {
        const c = q.end - q.s;
        return { x: q.x, y: q.y + 0.42 + (q.x / last) * 0.5, s: q.s + c * 0.46 + 1.0, end: q.s + c * 0.72 + 1.2 + (q.x / last) * 0.9, t: 0.05 };
      });
      blades(k, Z, inner, { edge: edge * 0.9, glow, points: 9, slices: 2 });
      for (const q of [inner[1], inner[Math.floor(inner.length * 0.62)]]) k.add('plate', box(0.07, 0.62, 0.5), T([q.x, q.y - 0.28, Z((q.s + q.end) / 2)], [0.3, 0, 0]), { hit: false });
    }
  }));
}

export { bay, box, cabin, channel, collar, crew, cylinder, emitter, energyRack, ionDrive, lamp, lance, M, monotone, paddles, patch, PI, pod, quiet, rail, revolve, ribbon, ringBand, rotary, roundedBox, skin, sphere, superLoft, T, THREE, throat, torus, UV };
