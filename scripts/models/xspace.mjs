import { blades, channel, collar, emitter, ionDrive, lance, revolve, ribbon, ringBand, rotary, surface, throat } from './evolve.mjs';
import { chined } from './shape.mjs';
import {
  armorSet, box, bubble, cylinder, gunSet, lamp, lens, lerp, missileSet, monotone, nav, PI, pod, quiet, roofOf, roundedBox, sections, skin, sphere, start, superLoft, T, THREE, torus, UV,
} from './xcommon.mjs';

const TAU = PI * 2;
const P = chined;

function spar(k, Z, material, path, { lift = 0, wide = null, tall = null, step = 0.6, chamfer = 0.3, hit = true, slices = 4, caps = [true, true], crease = 26, side = 0 } = {}) {
  const ts = path.map((_, i) => i);
  const at = [0, 1, 2, 3, 4].map((i) => monotone(ts, path.map((p) => p[i] ?? 0)));
  let total = 0;
  for (let i = 1; i < path.length; i++) total += Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
  const n = Math.max(4, Math.round(total / step));
  const rings = [];
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * (path.length - 1);
    const e = 0.02;
    const r = at[0](t);
    const s = at[1](t);
    const dr = at[0](Math.min(path.length - 1, t + e)) - at[0](Math.max(0, t - e));
    const ds = at[1](Math.min(path.length - 1, t + e)) - at[1](Math.max(0, t - e));
    const l = Math.hypot(dr, ds) || 1;
    const nr = ds / l;
    const ns = -dr / l;
    const w = (wide ?? at[2](t)) / 2;
    const h = (tall ?? at[3](t)) / 2;
    const push = lift ? lift * (at[3](t) / 2) + 0.012 : 0;
    const c = Math.min(w, h) * chamfer * 2;
    const dx = side * at[2](t) * 0.5;
    const pts = [[w - c, h], [w, h - c], [w, -h + c], [w - c, -h], [-w + c, -h], [-w, -h + c], [-w, h - c], [-w + c, h]];
    rings.push(pts.map(([x, y]) => [x + dx + at[4](t), r + nr * (y + push), Z(s) - ns * (y + push)]));
  }
  return quiet(() => k.add(material, skin(rings, { caps }), undefined, { hit, slices, crease }));
}

function around(k, y, angle, fn) {
  k.within(T([0, y, 0], [0, 0, angle - PI / 2]), fn);
}

function energyRing(k, name, y, z, { R, tube, blocks, glow = 0.5, material = 'plate' }) {
  k.limb(name, [0, y, z], null, (q) => {
    q.add('glow', torus(R, tube * glow, 6, 48), undefined, { hit: false });
    const span = R * (TAU / blocks);
    for (let i = 0; i < blocks; i++) {
      const a = (i / blocks) * TAU;
      q.within(T([Math.cos(a) * R, Math.sin(a) * R, 0], [0, 0, a]), () => {
        q.add(material, cylinder(tube * 1.2, tube * 1.2, span * 0.56, 8, 'y'), undefined, { hit: false, crease: 20 });
        if (tube > 0.17) q.add('dark', cylinder(tube * 1.34, tube * 1.34, span * 0.14, 8, 'y'), undefined, { hit: false, crease: 20 });
      });
    }
  });
}

function band(k, Z, material, path, t, length, grow = 0.05) {
  const ts = path.map((_, i) => i);
  const at = [0, 1, 2, 3].map((i) => monotone(ts, path.map((p) => p[i])));
  const speed = Math.hypot(at[0](t + 0.05) - at[0](t - 0.05), at[1](t + 0.05) - at[1](t - 0.05)) / 0.1;
  const d = length / 2 / speed;
  const rows = [t - d, t, t + d].map((v) => [at[0](v), at[1](v), at[2](v) + grow * 2, at[3](v) + grow * 2]);
  spar(k, Z, material, rows, { step: length, hit: false });
}

function drive(k, Z, x, y, s, r, len, stage, extra = {}) {
  ionDrive(k, { x, y, z: Z(s), radius: r, length: len, rings: r > 0.35 ? Math.min(4, 2 + Math.floor(stage / 2)) : 1, vanes: 4 + (stage > 1 ? 2 : 0), segments: r > 0.5 ? 30 : 20, ...extra });
  k.marker('engine', [x, y, Z(s + len) - 0.3]);
}

function gunPair(k, Z, stage, x, y, s, c = 1, tilt = 0) {
  k.mirror(() => {
    if (stage === 0) {
      pod(k, 'plate', x, y, [[Z(s), 0.08 * c, 0.08 * c], [Z(s + 0.4), 0.16 * c, 0.13 * c], [Z(s + 1.8), 0.17 * c, 0.14 * c], [Z(s + 3), 0.03, 0.03]], { e: 3, tilt: -tilt });
      k.add('metal', cylinder(0.045 * c, 0.055 * c, 1.2 * c, 12), T([x, y, Z(s) + 0.5 * c]), { hit: false });
      k.add('glow', cylinder(0.058 * c, 0.058 * c, 0.08, 12), T([x, y, Z(s) + 0.85 * c]), { hit: false });
      k.marker('muzzle', [x, y, Z(s) + 1.2 * c]);
    } else if (stage === 1) {
      pod(k, 'plate', x, y, [[Z(s), 0.14 * c, 0.13 * c], [Z(s + 0.5), 0.22 * c, 0.17 * c], [Z(s + 2), 0.24 * c, 0.18 * c], [Z(s + 3.6), 0.03, 0.03]], { e: 3, tilt: -tilt });
      rotary(k, x, y, Z(s) + 1.1 * c, { length: 1.3 * c, radius: 0.13 * c });
    } else if (stage === 2) {
      pod(k, 'plate', x, y, [[Z(s - 0.4), 0.16 * c, 0.14 * c], [Z(s + 0.3), 0.27 * c, 0.19 * c], [Z(s + 2.2), 0.28 * c, 0.19 * c], [Z(s + 4), 0.03, 0.03]], { e: 4, tilt: -tilt });
      emitter(k, x, y, Z(s) + 2.1 * c, { length: 2.0 * c, radius: 0.125 * c, coils: 5 });
    } else {
      pod(k, 'hull', x, y, [[Z(s - 1), 0.14 * c, 0.14 * c], [Z(s), 0.33 * c, 0.24 * c], [Z(s + 2.4), 0.35 * c, 0.24 * c], [Z(s + 4.6), 0.03, 0.03]], { e: 4, tilt: -tilt });
      lance(k, x, y, Z(s) + 4.2 * c, { length: 4.0 * c, radius: 0.18 * c, coils: 6 });
    }
  });
}

export function buildVanta() {
  const jet = start(19.4, 0.56);
  const { k, Z, top, bottom, hoop, body, mark } = jet;
  const half = ([s, xi, xr, xo, t, b]) => ({ s, p: [[xi, t * 0.62], [xr, t], [lerp(xr, xo, 0.5), t * 0.52], [xo, 0], [lerp(xr, xo, 0.5), -b * 0.52], [xr, -b], [xi, -b * 0.62], [xi, 0]] });
  const rows = [
    [0, 0.5, 0.54, 0.58, 0.03, 0.03],
    [0.7, 0.42, 0.55, 0.74, 0.12, 0.1],
    [2.2, 0.34, 0.6, 0.98, 0.26, 0.2],
    [4.6, 0.32, 0.7, 1.28, 0.44, 0.34],
    [7.6, 0.36, 0.84, 1.62, 0.62, 0.48],
    [10.6, 0.44, 0.98, 1.92, 0.7, 0.54],
    [13.6, 0.52, 1.06, 1.98, 0.64, 0.5],
    [16.2, 0.62, 1.04, 1.7, 0.42, 0.34],
    [18.4, 0.78, 0.98, 1.24, 0.16, 0.14],
    [19.3, 0.9, 0.95, 1.0, 0.03, 0.03],
  ];
  const keys = rows.map(half);
  let hull;
  k.mirror((side) => {
    const h = body('hull', keys, { corners: [0, 1, 3, 5, 6], per: 3, step: 0.42, closed: true, slices: 9 });
    hull ||= h;
    top([h.g], [[0.75, 3.4], [1.0, 4.0], [1.0, 6.4], [0.72, 7.0]]);
    top([h.g], [[1.05, 8.0], [1.45, 8.5], [1.5, 11.2], [1.1, 11.8], [1.05, 8.0]]);
    top([h.g], [[0.6, 12.8], [1.2, 13.3], [1.9, 12.9]]);
    top([h.g], [[0.68, 15.4], [1.1, 15.8], [1.7, 15.4]]);
    bottom([h.g], [[0.5, 6.4], [0.9, 6.0], [1.4, 6.4], [1.6, 10.6], [1.0, 11.1], [0.6, 10.6], [0.5, 6.4]]);
    bottom([h.g], [[0.6, 13.0], [1.2, 13.5], [1.8, 13.0]]);
    k.add('dark', roundedBox(0.05, 0.2, 1.5, 0.02, 1), T([1.36, 0.29, Z(9.6)], [0, -0.1, 0.62]), { hit: false });
    k.within(T([0, 0, 0]), () => {
      for (let i = 0; i < 6; i++) k.add('dark', box(0.5, 0.03, 0.05), T([1.4, 0.44, Z(12.2 + i * 0.15)], [0, 0, -0.62]), { hit: false });
    });
    nav(k, side, 1.0, 0.05, Z(18.9), 0.045);
  });
  k.group = 'core';
  k.add('glow', cylinder(0.075, 0.12, 12.6, 14), T([0, 0, Z(8.2)]), { hit: false });
  for (let i = 0; i < 15; i++) {
    const s = 2.2 + i * 0.92;
    const w = 0.33 + 0.16 * (i / 15);
    ringBand(k, 'dark', [0, 0, Z(s)], 0.16 + 0.004 * i, 0.16, 0.07, { segments: 14 });
    k.add('plate', box(w * 2, 0.07, 0.16), T([0, 0, Z(s)]), { hit: false });
  }
  const cabinKeys = sections([
    [4.4, 0.05, 0.42, 0.24, 0.5, 0.3],
    [5.2, 0.34, 0.66, 0.1, 0.5, 0.36],
    [6.6, 0.5, 0.84, 0.06, 0.5, 0.42],
    [8.6, 0.56, 0.98, 0.06, 0.5, 0.48],
    [11, 0.5, 0.98, 0.08, 0.5, 0.48],
    [13.6, 0.38, 0.84, 0.12, 0.5, 0.42],
    [15.8, 0.26, 0.58, 0.16, 0.5, 0.36],
  ], P);
  const cab = body('hull', cabinKeys, { corners: [4], per: 4, step: 0.4, slices: 4 });
  const roof = roofOf(cabinKeys);
  bubble(jet, [cab.g], roof, { s0: 4.9, s1: 9.4, w: 0.42, rise: 0.42, front: 0.46, sink: 0.24, frame: [8.6], pilots: [[7.1, 0.02, 0.84]], bow: 0.5 });
  hoop([cab.g], 11.4, 0.5, 0.2, PI - 0.2, { count: 20 });
  lamp(k, 'strobe', [0, 1.0, Z(10.2)], 0.045);
  mark('drop', 0, -1.1, 9.6);
  const f = surface(hull.keys, hull.opts);

  const wingForms = [
    { rows: [[1.55, 0, 12.0, 16.0], [2.6, 0.02, 11.4, 14.6], [4.4, 0.08, 9.6, 11.9], [5.7, 0.12, 7.9, 9.3]], cuts: [], edge: 0.035, tail: [[-0.62, 13.2, 2.6]] },
    { rows: [[1.55, 0, 11.6, 16.4], [2.8, 0.02, 11.0, 14.9], [4.9, 0.1, 8.8, 11.6], [6.5, 0.16, 6.6, 8.2]], cuts: [], edge: 0.045, tail: [[-0.62, 12.8, 3.1]] },
    { rows: [[1.5, 0, 11.2, 16.8], [3.0, 0.04, 10.4, 15.2], [5.4, 0.16, 7.8, 11.2], [7.3, 0.3, 5.0, 7.0]], cuts: [3.4], edge: 0.055, tail: [[-0.55, 12.4, 3.4], [-2.5, 13.0, 2.3]] },
    { rows: [[1.5, 0, 10.8, 17.2], [3.0, 0.06, 9.8, 15.6], [5.0, 0.18, 7.8, 12.4], [6.8, 0.4, 5.4, 9.0], [8.2, 0.75, 3.0, 5.2]], cuts: [2.9, 4.7, 6.5], edge: 0.075, stagger: -0.12, tail: [[-0.5, 12.0, 4.1], [-1.15, 13.4, 3.0], [-2.5, 12.6, 2.9]] },
  ];
  wingForms.forEach((q, stage) => k.on(`wings${stage}`, () => k.mirror((side) => {
    const list = blades(k, Z, q.rows.map(([x, y, a, b], i) => ({ x, y, s: a, end: b, t: 0.055 - i * 0.006 })), { cuts: q.cuts, edge: q.edge, glow: stage === 3 ? true : 'edge', gap: 0.12, stagger: q.stagger || 0, slices: 3 });
    const [r0, r1] = [q.rows[0], q.rows[1]];
    jet.both([list[0]], [[1.95, r0[3] - 0.75], [r1[0], r1[3] - 0.6], [Math.min(q.cuts[0] || 9, q.rows[2][0]) - 0.15, lerp(r1[3], q.rows[2][3], 0.7) - 0.45]]);
    jet.both([list[0]], [[2.1, r0[2] + 0.5], [2.5, r0[2] + 1.0], [2.5, r0[3] - 2.2], [2.1, r0[3] - 1.8], [2.1, r0[2] + 0.5]], { width: 0.026 });
    const tip = q.rows.at(-1);
    nav(k, side, tip[0] - 0.04, tip[1] + 0.03, Z(lerp(tip[2], tip[3], 0.4)));
    k.marker('wingtip', [tip[0], tip[1], Z(tip[3])]);
    for (const [tilt, a, h] of q.tail) k.within(T([1.15, tilt < -2 ? -0.12 : 0.16, 0], [0, 0, tilt]), () => {
      const [fin] = blades(k, Z, [
        { x: 0, s: a, end: a + 4.2, t: 0.05 },
        { x: h * 0.6, s: a + 2.6, end: a + 5.4, t: 0.04 },
        { x: h, s: a + 4.9, end: a + 6.4, t: 0.03 },
      ], { edge: q.edge, glow: 'edge', vertical: true, slices: 2 });
      if (tilt > -2) for (const s of ['flank', 'inner']) jet[s]([fin], [[0.5, a + 3.5], [h * 0.9, a + 5.4]], { width: 0.026 });
    });
  })));

  [[0.6, 2.3], [0.68, 2.8], [0.76, 3.3], [0.86, 4.0]].forEach(([r, len], stage) => k.on(`engine${stage}`, () => {
    drive(k, Z, 0, 0.05, 15.3, r, len, stage + 1);
    revolve(k, 'plate', [0, 0.05, 0], [[r * 0.9, Z(14.2)], [r * 1.1, Z(14.6)], [r * 1.12, Z(15.2)], [r, Z(15.4)]], { segments: 30 });
    if (stage) k.mirror(() => {
      const x = 1.28;
      const rr = 0.2 + stage * 0.045;
      drive(k, Z, x, 0, 17.0, rr, 0.9 + stage * 0.35, stage);
      if (stage > 1) pod(k, 'plate', x, 0.42, [[Z(11.6), 0.03, 0.03], [Z(12.4), 0.2, 0.12], [Z(15), 0.28, 0.22, -0.1], [Z(17.2), 0.2, 0.2, -0.3]], { e: 4, tilt: -0.5 });
      if (stage === 3) k.add('glow', box(0.3, 0.05, 0.05), T([x, 0.52, Z(12.2)], [0.5, 0, -0.5]), { hit: false });
    });
  }));

  const zones = [
    { f, a: 1.0, b: 6.6, lo: 0.17, hi: 0.36, cuts: [3.8], nu: 3 },
    { f, a: 7.2, b: 15.6, lo: 0.17, hi: 0.36, cuts: [9.8, 12.8], nu: 3 },
    { f, a: 2.0, b: 9.6, lo: 0.42, hi: 0.6, cuts: [5.6], nu: 3 },
    { f, a: 10.2, b: 16.4, lo: 0.42, hi: 0.6, cuts: [13.2], nu: 3 },
  ];
  for (const stage of [1, 2, 3]) k.on(`armor${stage}`, () => {
    armorSet(k, stage, zones, { spine: stage === 3 ? [{ f, path: [[1.2, 0.13], [17.2, 0.13]] }, { f, path: [[1.0, 0.395], [18, 0.395]] }] : [{ f, path: [[2, 0.13], [16.6, 0.13]] }] });
    if (stage > 1) k.mirror(() => blades(k, Z, [
      { x: 0.92, y: 0, s: 1.4, end: 6.8, t: 0.05 },
      { x: 1.55, y: -0.02, s: 4.0, end: 7.6, t: 0.045 },
      { x: 1.9, y: -0.04, s: 6.2, end: 8.0, t: 0.04 },
    ], { edge: 0.04, glow: stage === 3 ? 'edge' : false, material: 'plate', hit: false }));
  });
  for (const stage of [0, 1, 2, 3]) k.on(`gun${stage}`, () => gunPair(k, Z, stage, 1.28, -0.26, 6.2, 0.95));
  k.on('missile0', () => k.mirror(() => {
    k.marker('pylon', [2.6, -0.3, Z(12.2)]);
    k.marker('pylon', [3.6, -0.25, Z(11.4)]);
    k.marker('pylon', [1.1, -0.8, Z(9)]);
  }));
  missileSet(k, Z, {
    rails: [[2.5, -0.06, 12.6], [3.7, -0.04, 11.4, { length: 1.8 }]],
    extra: [[1.1, -0.8, 9]],
    bays: [[2.6, -0.04, 12.7, { width: 0.42, height: 0.32, length: 3.6, rack: { cells: 2 } }], [1.05, -0.46, 9.4, { width: 0.42, height: 0.22, length: 4.4, rack: { cells: 2 } }]],
  });
  k.pop();
  return k;
}

export function buildHelion() {
  const jet = start(16.8, 0.5);
  const { k, Z, top, bottom, flank, hoop, body, mark } = jet;
  const hard = (w, t, b, cy, cut = 0.36) => [
    [0, t],
    [w * cut * 0.8, t - (t - cy) * 0.02],
    [w * cut * 1.5, t - (t - cy) * 0.16],
    [w * 0.84, cy + (t - cy) * 0.34],
    [w, cy],
    [w * 0.93, cy - (cy - b) * 0.36],
    [w * 0.74, b + (cy - b) * 0.16],
    [w * 0.36, b + (cy - b) * 0.01],
    [0, b],
  ];
  const keys = sections([
    [0, 0.06, -0.3, -0.42, -0.35],
    [0.3, 0.3, -0.12, -0.58, -0.34],
    [1.1, 0.72, 0.16, -0.8, -0.3],
    [2.2, 1.14, 0.46, -0.98, -0.22],
    [3.6, 1.5, 0.78, -1.12, -0.12],
    [5.2, 1.78, 1.02, -1.22, -0.04],
    [6.8, 1.8, 1.1, -1.18, 0],
    [8.0, 1.5, 0.98, -1.0, 0],
    [9.0, 1.08, 0.78, -0.76, 0],
  ], hard);
  const hull = body('hull', keys, { corners: [2, 4, 6], per: 4, step: 0.36, slices: 6 });
  const roof = roofOf(keys);
  bubble(jet, [hull.g], roof, { s0: 1.5, s1: 5.6, w: 0.66, rise: 0.56, front: 0.44, frame: [4.9], pilots: [[3.5, 0.06, 1]], bow: 0.44 });
  hoop([hull.g], 6.0, 0, 0.45, PI - 0.45, { count: 26, lean: (a) => 0.2 * Math.abs(((a * 6) / PI) % 2 - 1) });
  hoop([hull.g], 1.2, -0.25, 0, TAU, { count: 40 });
  bottom([hull.g], [[-0.6, 4.0], [0, 3.6], [0.6, 4.0], [0.7, 7.0], [0, 7.4], [-0.7, 7.0], [-0.6, 4.0]]);
  k.mirror(() => {
    flank([hull.g], [[0.2, 4.2], [0.36, 4.8], [0.36, 6.4], [0.2, 7.0]]);
    flank([hull.g], [[-0.4, 2.2], [-0.62, 3.2], [-0.62, 5.8], [-0.4, 6.8]]);
    k.add('plate', superLoft([
      { z: Z(0.7), w: 0.03, h: 0.06, x: 0.62, y: -0.5 },
      { z: Z(1.3), w: 0.14, h: 0.2, x: 0.86, y: -0.5 },
      { z: Z(3.2), w: 0.2, h: 0.3, x: 1.42, y: -0.5 },
      { z: Z(5.2), w: 0.14, h: 0.24, x: 1.72, y: -0.46 },
      { z: Z(6.4), w: 0.03, h: 0.06, x: 1.72, y: -0.4 },
    ].map((q) => ({ ...q, e: 5 })), { segments: 16, uvScale: UV }), undefined, { hit: false });
    ribbon(k, surface(keys, hull.opts), [[0.8, 0.44], [2.4, 0.445], [6.8, 0.445]], { width: 0.05, lift: 0.014 });
  });
  const cy = 0.1;
  const rs = 11.4;
  const R = 2.75;
  revolve(k, 'plate', [0, cy, 0], [[0.96, Z(8.4)], [1.04, Z(8.9)], [0.94, Z(9.3)], [0.6, Z(9.5)]], { segments: 34 });
  revolve(k, 'dark', [0, cy, 0], [[0.62, Z(9.48)], [0.5, Z(9.2)], [0.2, Z(9.1)]], { segments: 34 });
  revolve(k, 'hull', [0, cy, 0], [[0.98, Z(8.3)], [1.5, Z(9.1)], [1.98, Z(10.2)], [2.16, Z(11.4)], [2.08, Z(12.5)], [1.78, Z(13.9)], [1.52, Z(14.9)]], { segments: 40 });
  revolve(k, 'plate', [0, cy, 0], [[1.5, Z(14.7)], [1.62, Z(14.8)], [1.56, Z(15.3)], [1.42, Z(15.34)]], { segments: 40 });
  revolve(k, 'dark', [0, cy, 0], [[1.42, Z(15.34)], [1.4, Z(14.6)], [1.24, Z(13.6)]], { segments: 40, inward: true });
  revolve(k, 'dark', [0, cy, 0], [[1.3, Z(13.52)], [0.001, Z(13.52)]], { segments: 40 });
  k.add('engine', cylinder(1.02, 1.02, 0.05, 32), T([0, cy, Z(13.62)]), { hit: false });
  ringBand(k, 'glow', [0, cy, Z(12.5)], 2.06, 0.09, 0.04, { segments: 40 });
  lamp(k, 'strobe', [0, 1.1, Z(6.6)], 0.05);
  mark('drop', 0, -1.7, 6.4);
  const claw = [
    [0.7, 6.0, 0.9, 0.5],
    [1.55, 7.4, 1.35, 0.66],
    [2.85, 9.2, 1.4, 0.72],
    [3.5, 11.2, 1.24, 0.74],
    [3.3, 13.4, 1.0, 0.68],
    [2.6, 15.4, 0.7, 0.5],
    [1.75, 16.8, 0.3, 0.2],
  ];
  const angles = [PI / 2, PI / 2 + TAU / 3, PI / 2 - TAU / 3];
  const claws = [];
  for (const a of angles) around(k, cy, a, () => {
    claws.push(spar(k, Z, 'hull', claw, { slices: 6 }));
    spar(k, Z, 'dark', claw.slice(1, 6), { lift: 1, wide: 0.34, tall: 0.04, hit: false, caps: [false, false], step: 0.8 });
    spar(k, Z, 'glow', claw.slice(1, 6), { lift: 1.02, wide: 0.12, tall: 0.06, hit: false, caps: [false, false], step: 0.8 });
    for (const s of [-1, 1]) spar(k, Z, 'plate', claw.slice(1, 6).map(([r, s2, w, h]) => [r, s2, w, h]), { side: s * 0.99, wide: 0.1, tall: 0.26, hit: false, step: 0.8 });
    for (const t of [1.35, 2.5, 3.55, 4.5]) band(k, Z, 'dark', claw, t, 0.16, 0.035);
    for (const t of [1.6, 3.3]) band(k, Z, 'plate', claw, t, 0.5, 0.045);
    k.add('plate', roundedBox(0.7, 0.42, 1.2, 0.1, 1), T([0, 2.98, Z(rs)]), { hit: false });
    k.add('glow', roundedBox(0.44, 0.06, 0.8, 0.02, 1), T([0, 2.76, Z(rs)]), { hit: false });
  });

  const forms = [
    { blocks: 12, tube: 0.19, tip: 0.3, len: 1.2 },
    { blocks: 12, tube: 0.23, tip: 0.36, len: 1.5 },
    { blocks: 16, tube: 0.25, tip: 0.42, len: 1.8, inner: true },
    { blocks: 18, tube: 0.28, tip: 0.5, len: 2.3, inner: true, outer: true },
  ];
  forms.forEach(({ blocks, tube, tip, len, inner, outer }, stage) => k.on(`engine${stage}`, () => {
    energyRing(k, `ringA_${blocks}`, cy, Z(rs), { R: R - 0.22, tube, blocks, glow: 0.62 });
    if (inner) energyRing(k, `ringB_${blocks}`, cy, Z(rs - 0.1), { R: R - 0.95, tube: tube * 0.62, blocks: 8, glow: 0.7, material: 'metal' });
    if (outer) energyRing(k, `ringC_${blocks}`, cy, Z(rs + 2.1), { R: R - 0.75, tube: tube * 0.6, blocks: 10, glow: 0.8, material: 'metal' });
    for (const a of angles) around(k, cy, a, () => {
      k.within(T([0, 2.95, Z(13.6)], [0.36, 0, 0]), () => {
        ionDrive(k, { x: 0, y: 0, z: 0, radius: tip, length: len, rings: 2, vanes: 4, segments: 18 });
        k.marker('engine', [0, 0, -len - 0.3]);
      });
    });
    k.marker('engine', [0, cy, Z(15.2)]);
  }));

  const wings = [
    { rows: [[1.3, -0.1, 3.8, 8.2], [2.8, -0.16, 5.2, 8.6], [4.6, -0.5, 7.0, 9.4], [5.4, -0.86, 8.4, 9.8]], cuts: [], edge: 0.04 },
    { rows: [[1.3, -0.1, 3.4, 8.6], [3.0, -0.16, 4.9, 9.2], [5.2, -0.55, 7.2, 10.4], [6.2, -1.0, 9.0, 10.9]], cuts: [], edge: 0.05 },
    { rows: [[1.3, -0.1, 3.0, 8.8], [3.1, -0.14, 4.6, 9.8], [5.6, -0.55, 7.2, 11.4], [7.0, -1.2, 9.8, 12.2]], cuts: [3.6], edge: 0.06 },
    { rows: [[1.3, -0.1, 2.6, 9.0], [3.1, -0.1, 4.2, 10.2], [5.2, -0.36, 6.4, 11.6], [7.0, -0.95, 9.0, 12.8], [8.0, -1.7, 11.6, 13.8]], cuts: [3.0, 4.8, 6.6], edge: 0.08, stagger: 0.12 },
  ];
  wings.forEach((q, stage) => k.on(`wings${stage}`, () => k.mirror((side) => {
    const list = blades(k, Z, q.rows.map(([x, y, a, b], i) => ({ x, y, s: a, end: b, t: 0.12 - i * 0.016 })), { cuts: q.cuts, edge: q.edge, glow: stage === 3 ? true : 'edge', gap: 0.13, stagger: q.stagger || 0, slices: 3 });
    jet.both([list[0]], [[1.9, q.rows[0][3] - 0.6], [2.8, q.rows[1][3] - 0.55]]);
    jet.both([list[0]], [[2.0, q.rows[0][2] + 1.4], [2.7, q.rows[0][2] + 2.2], [2.7, 7.4], [2.0, 7.2], [2.0, q.rows[0][2] + 1.4]], { width: 0.028 });
    const e = q.rows.at(-1);
    nav(k, side, e[0], e[1] + 0.02, Z(lerp(e[2], e[3], 0.4)));
    k.marker('wingtip', [e[0], e[1], Z(e[3])]);
    const m = q.rows[2];
    k.add('plate', superLoft([
      { z: Z(m[2] - 0.7), w: 0.03, h: 0.05 },
      { z: Z(m[2] + 0.2), w: 0.24, h: 0.24 },
      { z: Z(m[3] - 0.5), w: 0.26, h: 0.26 },
      { z: Z(m[3] + 0.6), w: 0.05, h: 0.06 },
    ].map((v) => ({ ...v, x: m[0] - 0.35, y: m[1] + 0.06, e: 4 })), { segments: 18 }), undefined, { hit: false });
    if (stage >= 1) k.within(T([1.0, 0.9, 0], [0, 0, -0.5]), () => blades(k, Z, [
      { x: 0, s: 5.2, end: 8.8, t: 0.07 },
      { x: 1.2 + stage * 0.45, s: 7.6, end: 10.2 + stage * 0.4, t: 0.05 },
    ], { edge: q.edge, glow: 'edge', vertical: true, slices: 1 }));
  })));

  const f = surface(keys, hull.opts);
  const zones = [
    { f, a: 0.7, b: 6.6, lo: 0.53, hi: 0.86, cuts: [2.6, 4.6], thick: 1.3 },
    { f, a: 1.4, b: 6.2, lo: 0.33, hi: 0.47, cuts: [3.8], thick: 1.3 },
    { f, a: 6.0, b: 8.6, lo: 0.06, hi: 0.28, cuts: [7.3], thick: 1.3 },
  ];
  for (const stage of [1, 2, 3]) k.on(`armor${stage}`, () => {
    armorSet(k, stage, zones);
    for (const a of angles) around(k, cy, a, () => {
      const over = claw.slice(1, 6).map(([r, s, w, h]) => [r + 0.02, s, w + 0.1, h + 0.1]);
      for (const s of [-1, 1]) spar(k, Z, stage === 1 ? 'plate' : 'hull', over.slice(0, stage === 1 ? 3 : 5).map(([r, s2, w, h]) => [r + h * 0.42, s2, w * 0.3, 0.1 + stage * 0.05, s * w * 0.34]), { hit: false, step: 0.9 });
      if (stage === 3) spar(k, Z, 'plate', [[3.9, 8.6, 0.1, 0.1], [4.3, 10.4, 0.36, 0.3], [4.25, 12.4, 0.3, 0.26], [3.7, 14.6, 0.06, 0.06]], { hit: false });
    });
  });
  for (const stage of [0, 1, 2, 3]) k.on(`gun${stage}`, () => gunPair(k, Z, stage, 1.72, 0.32, 3.6, 1.15, 0.3));
  k.on('missile0', () => k.mirror(() => {
    k.marker('pylon', [2.6, -0.6, Z(7)]);
    k.marker('pylon', [3.6, -0.75, Z(8)]);
    k.marker('pylon', [0.8, -1.5, Z(6)]);
  }));
  missileSet(k, Z, {
    rails: [[2.5, -0.38, 7.2], [3.7, -0.52, 8.2]],
    extra: [[0.8, -1.5, 6]],
    bays: [[2.6, -0.34, 7.4, { width: 0.52, height: 0.4, length: 3.6, rack: { cells: 2 } }], [0.8, -1.08, 5.6, { width: 0.5, height: 0.26, length: 3.6, rack: { cells: 2 } }]],
  });
  k.pop();
  return k;
}

function sickle(q, rows, pivot, { edge = 0.05, glow = 'edge', cuts = [], stagger = 0, points = 11 } = {}) {
  const [px, py, ps] = pivot;
  const zq = (s) => ps - s;
  const xs = rows.map((r) => r[0]);
  const of = (i) => monotone(xs, rows.map((r) => r[i]));
  const [y, a, b, h] = [1, 2, 3, 4].map(of);
  const list = [];
  const n = 12;
  for (let i = 0; i <= n; i++) {
    const x = lerp(xs[0], xs[xs.length - 1], 1 - Math.pow(1 - i / n, 1.5));
    const c = b(x) - a(x);
    list.push({ x: x - px, y: y(x) - py, s: a(x), end: b(x), t: Math.min(0.14, Math.max(0.014, (h(x) * 2) / c)) });
  }
  return blades(q, zq, list, { edge, glow, cuts: cuts.map((v) => v - px), stagger, points, slices: 3, gap: 0.12 });
}

function filament(k, Z, from, to, bend, r = 0.03) {
  const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(from[0], from[1], Z(from[2])), new THREE.Vector3((from[0] + to[0]) / 2, (from[1] + to[1]) / 2 + bend, Z((from[2] + to[2]) / 2)), new THREE.Vector3(to[0], to[1], Z(to[2])));
  k.add('glow', new THREE.TubeGeometry(curve, 10, r, 5, false), undefined, { hit: false });
}

export function buildEidolon() {
  const jet = start(16.4, 0.52);
  const { k, Z, top, bottom, hoop, body, mark } = jet;
  const keys = sections([
    [2.0, 0.02, 0.1, 0.02, { cy: 0.06, edge: 0.005 }],
    [2.3, 0.16, 0.24, -0.08, { cy: 0.05, edge: 0.02 }],
    [3.2, 0.46, 0.46, -0.28, { cy: 0.02 }],
    [4.6, 0.72, 0.66, -0.46, {}],
    [6.4, 0.86, 0.76, -0.56, {}],
    [8.4, 0.8, 0.7, -0.52, {}],
    [10.4, 0.6, 0.54, -0.38, {}],
    [12, 0.44, 0.42, -0.28, {}],
  ], (w, t, b, o) => lens(w, t, b, { soft: 0.75, ...o }));
  const hull = body('hull', keys, { corners: [], per: 5, step: 0.3, slices: 6 });
  const roof = roofOf(keys);
  bubble(jet, [hull.g], roof, { s0: 3.0, s1: 7.4, w: 0.52, rise: 0.46, front: 0.46, sink: 0.26, frame: null, pilots: [[5.2, 0.02, 0.9]], bow: 0.55 });
  for (const s of [8.0, 9.6]) hoop([hull.g], s, 0.05, 0, TAU, { count: 34, lean: (a) => 0.14 * Math.cos(a * 2) });
  bottom([hull.g], [[-0.3, 5.0], [0, 4.7], [0.3, 5.0], [0.3, 7.6], [0, 7.9], [-0.3, 7.6], [-0.3, 5.0]]);
  const f = surface(keys, hull.opts);
  for (const u of [0.36, 0.62]) k.mirror(() => ribbon(k, f, [[3.4, u], [6, u + 0.02], [11.4, u - 0.02]], { width: 0.04, lift: 0.014 }));
  lamp(k, 'strobe', [0, 0.74, Z(8.6)], 0.045);
  mark('drop', 0, -1.1, 7);
  k.limb('floatN', [0, 0.02, Z(1.0)], null, (q) => {
    q.add('hull', superLoft([
      { z: 1.05, w: 0.015, h: 0.015, y: -0.02 },
      { z: 0.5, w: 0.13, h: 0.1 },
      { z: -0.2, w: 0.3, h: 0.19, y: 0.03 },
      { z: -0.7, w: 0.36, h: 0.22, y: 0.05 },
    ].map((v) => ({ ...v, e: 2.2 })), { segments: 26, uvScale: UV }), undefined, { uv: 'keep' });
    q.add('glow', sphere(0.16, 18, 10), T([0, 0.05, -0.74], [0, 0, 0], [1.6, 1, 0.5]), { hit: false });
  });
  k.add('dark', superLoft([
    { z: Z(1.3), w: 0.2, h: 0.12, y: 0.05 },
    { z: Z(1.75), w: 0.31, h: 0.18, y: 0.06 },
    { z: Z(2.3), w: 0.3, h: 0.19, y: 0.07 },
    { z: Z(3.0), w: 0.3, h: 0.2, y: 0.08 },
  ].map((v) => ({ ...v, e: 2.2 })), { segments: 26, uvScale: UV }), undefined, { hit: false });
  k.add('hull', superLoft([
    { z: Z(1.86), w: 0.33, h: 0.2, y: 0.06 },
    { z: Z(2.2), w: 0.37, h: 0.22, y: 0.07 },
    { z: Z(2.8), w: 0.42, h: 0.27, y: 0.08 },
    { z: Z(3.5), w: 0.48, h: 0.32, y: 0.09 },
  ].map((v) => ({ ...v, e: 2.2 })), { segments: 26, uvScale: UV }), undefined, { hit: false });

  const spread = (g, up, lag) => [
    [[0.45, 0.02, 4.5, 7.2, 0.13], [2.3, 0.2, 4.9, 7.0, 0.12], [3.9 * g, 0.62 * up, 6.2 + lag, 7.9 + lag, 0.09], [5.2 * g, 1.3 * up, 8.4 + lag, 9.6 + lag, 0.05], [5.9 * g, 1.85 * up, 10.4 + lag, 11.0 + lag, 0.015]],
    [[0.45, 0.0, 7.4, 9.9, 0.12], [2.5, 0.1, 7.7, 9.7, 0.11], [4.2 * g, 0.36 * up, 9.0 + lag, 10.7 + lag, 0.085], [5.6 * g, 0.78 * up, 11.2 + lag, 12.4 + lag, 0.05], [6.4 * g, 1.1 * up, 13.4 + lag, 14.0 + lag, 0.015]],
    [[0.3, -0.02, 9.9, 12.0, 0.1], [2.2, -0.04, 10.4, 12.1, 0.09], [3.6 * g, 0.02, 11.7 + lag, 13.2 + lag, 0.07], [4.7 * g, 0.14 * up, 13.8 + lag, 14.8 + lag, 0.04], [5.3 * g, 0.24 * up, 15.8 + lag, 16.4 + lag, 0.012]],
  ];
  const crest = (h, a) => [[-0.2, 0.0, a - 0.2, a + 2.8, 0.1], [h * 0.4, 0.05, a + 0.8, a + 3.5, 0.085], [h * 0.75, 0.16, a + 2.4, a + 4.4, 0.05], [h, 0.34, a + 4.4, a + 5.2, 0.012]];
  const forms = [
    { g: 1, up: 1, lag: 0, edge: 0.05, fins: 1.9 },
    { g: 1.12, up: 1.1, lag: 0.4, edge: 0.055, fins: 2.3, fourth: true },
    { g: 1.24, up: 1.25, lag: 0.9, edge: 0.065, fins: 2.7, fourth: true },
    { g: 1.4, up: 1.5, lag: 1.5, edge: 0.08, fins: 3.3, fourth: true, halo: true },
  ];
  forms.forEach((q, stage) => k.on(`wings${stage}`, () => {
    const petals = spread(q.g, q.up, q.lag);
    if (q.fourth) petals.push([[0.4, -0.2, 5.8, 7.9, 0.09], [2.2, -0.62, 6.6, 8.3, 0.08], [3.4 * q.g, -1.08, 8.4 + q.lag, 9.6 + q.lag, 0.05], [4.2 * q.g, -1.46, 10.6 + q.lag, 11.2 + q.lag, 0.012]]);
    petals.forEach((rows, i) => {
      const mid = rows[1];
      const pivot = [mid[0], mid[1], (mid[2] + mid[3]) / 2];
      for (const sign of [1, -1]) k.limb(`float${'ABCD'[i]}${sign > 0 ? 'L' : 'R'}`, [sign * pivot[0], pivot[1], Z(pivot[2])], null, (limb) => limb.within(T([0, 0, 0], [0, 0, 0], [sign, 1, 1]), () => {
        const out = sickle(limb, rows, pivot, { edge: q.edge, cuts: stage === 3 && i < 2 ? [rows[2][0]] : [], stagger: 0.1 });
        jet.k.hitBoxes.length += 0;
        if (i === 1) nav(limb, sign, rows[4][0] - pivot[0] - 0.08, rows[4][1] - pivot[1] + 0.03, pivot[2] - rows[4][2] - 0.1);
        void out;
      }));
      k.mirror(() => {
        filament(k, Z, [0.6, 0.05, pivot[2] - 0.5], [rows[0][0] + 0.2, rows[0][1], rows[0][2] + 0.7], 0.12);
        filament(k, Z, [0.55, 0.0, pivot[2] + 0.4], [rows[0][0] + 0.2, rows[0][1], rows[0][3] - 0.5], -0.1);
        if (i === 1) k.marker('wingtip', [rows[4][0], rows[4][1], Z(rows[4][3])]);
      });
    });
    for (const [sign, tag] of [[1, 'L'], [-1, 'R']]) k.limb(`floatT${tag}`, [sign * 0.55, 0.75, Z(10.4)], null, (limb) => limb.within(T([0, 0, 0], [0, 0, 0], [sign, 1, 1]), () => limb.within(T([0, 0, 0], [0, 0, 1.0]), () => sickle(limb, crest(q.fins, 8.6).map(([x, y, a, b, h]) => [x, -y, a, b, h]), [0, 0, 10.4], { edge: q.edge }))));
    if (q.halo) energyRing(k, 'ringD_0', 0.05, Z(7.6), { R: 1.75, tube: 0.05, blocks: 14, glow: 0.9, material: 'metal' });
  }));

  [[0.4, 1.5, 0.95], [0.46, 1.9, 1.08], [0.52, 2.3, 1.22], [0.6, 3.0, 1.4]].forEach(([r, len, halo], stage) => k.on(`engine${stage}`, () => {
    drive(k, Z, 0, 0.06, 11.8, r, len, stage + 1);
    for (let i = 0; i < 3; i++) around(k, 0.06, PI / 2 + (i / 3) * TAU, () => k.add('plate', roundedBox(0.09, halo - r + 0.1, 0.7, 0.03, 1), T([0, (halo + r) / 2, Z(13.2 + stage * 0.2)]), { hit: false }));
    energyRing(k, `ringA_${stage}`, 0.06, Z(13.2 + stage * 0.2), { R: halo, tube: 0.075 + stage * 0.012, blocks: 9 + stage * 3, glow: 0.8 });
    if (stage) k.mirror(() => {
      const x = 0.78 + stage * 0.05;
      pod(k, 'plate', x, -0.34, [[Z(8.6), 0.03, 0.03], [Z(9.4), 0.13 + stage * 0.02, 0.13 + stage * 0.02], [Z(11.2), 0.16 + stage * 0.03, 0.16 + stage * 0.03]], { e: 2.4 });
      drive(k, Z, x, -0.34, 11.1, 0.15 + stage * 0.035, 0.6 + stage * 0.25, stage);
    });
  }));

  const zones = [
    { f, a: 3.2, b: 7.6, lo: 0.56, hi: 0.84, cuts: [5.2], nu: 5 },
    { f, a: 7.8, b: 11.4, lo: 0.06, hi: 0.32, cuts: [9.6], nu: 5 },
    { f, a: 7.9, b: 11.4, lo: 0.4, hi: 0.6, cuts: [9.6], nu: 4 },
    { f, a: 3.4, b: 7.2, lo: 0.4, hi: 0.52, cuts: [5.3], nu: 3 },
  ];
  for (const stage of [1, 2, 3]) k.on(`armor${stage}`, () => {
    armorSet(k, stage, zones, { spine: stage === 3 ? [{ f, path: [[7.7, 0.02], [11.7, 0.02]] }] : [] });
    if (stage > 1) for (const sign of [1, -1]) for (const [i, s] of [[0, 4.2], [1, 6.6], [2, 9.0]].slice(0, stage)) k.limb(`floatP${i}${sign > 0 ? 'L' : 'R'}`, [sign * 0.88, -0.42, Z(s)], null, (limb) => {
      limb.add('hull', superLoft([{ z: 1.05, w: 0.03, h: 0.03 }, { z: 0.6, w: 0.1, h: 0.22 }, { z: -0.6, w: 0.12, h: 0.27 }, { z: -1.05, w: 0.03, h: 0.05 }].map((v) => ({ ...v, e: 4 })), { segments: 14 }), T([0, 0, 0], [0, 0, sign * 0.7]), { hit: false });
      if (stage === 3) limb.add('glow', box(0.03, 0.04, 1.3), T([sign * 0.14, 0.03, 0], [0, 0, sign * 0.7]), { hit: false });
    });
  });
  for (const stage of [0, 1, 2, 3]) k.on(`gun${stage}`, () => gunPair(k, Z, stage, 0.98, -0.2, 4.4, 0.85));
  k.on('missile0', () => k.mirror(() => {
    k.marker('pylon', [2.2, -0.3, Z(8.6)]);
    k.marker('pylon', [3.2, -0.2, Z(9.6)]);
    k.marker('pylon', [0.4, -0.9, Z(6.6)]);
  }));
  missileSet(k, Z, {
    rails: [[2.0, -0.02, 8.7, { length: 1.7 }], [3.0, 0.06, 9.4, { length: 1.7 }]],
    extra: [[0.4, -0.9, 6.6]],
    bays: [[2.3, 0.0, 8.8, { width: 0.4, height: 0.28, length: 2.8, rack: { length: 2.4 } }], [0.45, -0.5, 7.2, { width: 0.3, height: 0.2, length: 3.4, rack: { length: 2.6, cells: 2 } }]],
  });
  k.pop();
  return k;
}

export function buildQuasar() {
  const jet = start(24, 0.54);
  const { k, Z, top, bottom, flank, hoop, body, mark } = jet;
  const keys = sections([
    [0, 0.012, -0.1, -0.16, 0.5, -0.13],
    [0.2, 0.1, -0.04, -0.22, 0.5, -0.12],
    [1, 0.34, 0.12, -0.4, 0.5, -0.1],
    [2.8, 0.72, 0.42, -0.66, 0.5, -0.06],
    [5, 1.08, 0.74, -0.88, 0.52, -0.02],
    [7.4, 1.4, 1.0, -1.04, 0.54, 0],
    [9.6, 1.52, 1.08, -1.08, 0.56, 0],
    [11.2, 1.34, 0.92, -0.92, 0.58, 0],
    [12.3, 0.9, 0.6, -0.6, 0.6, 0],
  ], P);
  const hull = body('hull', keys, { corners: [4], per: 4, step: 0.5, slices: 8 });
  const roof = roofOf(keys);
  bubble(jet, [hull.g], roof, { s0: 3.6, s1: 8.4, w: 0.64, rise: 0.58, front: 0.42, frame: [7.5], pilots: [[5.9, 0.08, 1.04]], bow: 0.5 });
  const f = surface(keys, hull.opts);
  k.mirror(() => {
    ribbon(k, f, [[1.2, 0.44], [4, 0.45], [9.8, 0.45]], { width: 0.05, lift: 0.014 });
    for (const [a, b] of [[1.6, 3.2], [4, 6], [7, 9]]) flank([hull.g], [[-0.3, a], [-0.44, a + 0.5], [-0.44, b], [-0.3, b + 0.4]]);
  });
  hoop([hull.g], 2.2, -0.05, 0, TAU, { count: 40, lean: (a) => 0.16 * Math.abs(((a * 4) / PI) % 2 - 1) });
  hoop([hull.g], 9.4, 0, 0.45, PI - 0.45, { count: 24, lean: (a) => 0.24 * Math.abs(((a * 6) / PI) % 2 - 1) });
  bottom([hull.g], [[-0.55, 5.4], [0, 5.0], [0.55, 5.4], [0.7, 9.4], [0, 9.9], [-0.7, 9.4], [-0.55, 5.4]]);
  lamp(k, 'strobe', [0, 1.1, Z(9.2)], 0.05);
  mark('drop', 0, -1.7, 9);
  const cy = 0.12;
  const star = 15.4;
  revolve(k, 'plate', [0, cy, 0], [[0.92, Z(11.6)], [1.06, Z(12.2)], [0.98, Z(12.6)], [0.7, Z(12.8)]], { segments: 34 });
  revolve(k, 'dark', [0, cy, 0], [[0.72, Z(12.78)], [0.5, Z(12.5)], [0.02, Z(12.4)]], { segments: 34 });
  k.add('metal', cylinder(0.05, 0.16, 1.2, 14), T([0, cy, Z(13.2)], [0, PI, 0]), { hit: false });
  revolve(k, 'hull', [0, cy, 0], [[0.98, Z(9.4)], [1.5, Z(10.8)], [2.05, Z(12.2)], [2.5, Z(13.8)], [2.72, Z(15.6)], [2.72, Z(17.2)], [2.58, Z(18.4)]], { segments: 48 });
  revolve(k, 'plate', [0, cy, 0], [[2.56, Z(18.2)], [2.7, Z(18.3)], [2.6, Z(18.9)], [2.46, Z(18.94)]], { segments: 48 });
  revolve(k, 'dark', [0, cy, 0], [[2.46, Z(18.94)], [2.58, Z(17.2)], [2.58, Z(15.6)], [2.36, Z(13.9)], [1.9, Z(12.6)], [0.9, Z(12.3)]], { segments: 48, inward: true });
  ringBand(k, 'glow', [0, cy, Z(18.0)], 2.62, 0.08, 0.05, { segments: 48 });
  const petal = [
    [0.9, 9.6, 0.7, 0.3],
    [1.75, 11.2, 1.25, 0.46],
    [2.75, 13.2, 1.55, 0.5],
    [3.3, 15.8, 1.36, 0.46],
    [3.6, 18.6, 0.9, 0.36],
    [3.85, 21.6, 0.1, 0.06],
  ];
  const angles = [0.5, 1.5, 2.5, 3.5, 4.5, 5.5].map((i) => (i / 6) * TAU);
  for (const a of angles) around(k, cy, a, () => {
    spar(k, Z, 'hull', petal, { slices: 5 });
    spar(k, Z, 'dark', petal.slice(1), { lift: 1, wide: 0.26, tall: 0.03, hit: false, caps: [false, false], step: 0.8 });
    spar(k, Z, 'glow', petal.slice(1), { lift: 1.02, wide: 0.08, tall: 0.05, hit: false, caps: [false, false], step: 0.8 });
    for (const s of [-1, 1]) spar(k, Z, 'accent', petal.slice(1), { side: s * 0.99, wide: 0.06, tall: 0.14, hit: false, step: 0.9 });
    for (const t of [1.5, 2.6, 3.6]) band(k, Z, 'dark', petal, t, 0.12, 0.025);
    band(k, Z, 'plate', petal, 2.1, 0.55, 0.035);
    spar(k, Z, 'plate', [[1.9, 13.6, 0.12, 0.1], [2.5, 14.4, 0.24, 0.2], [2.9, 15.4, 0.3, 0.2]], { hit: false });
    k.add('glow', sphere(0.09, 12, 8), T([0, 1.84, Z(13.52)]), { hit: false });
  });

  const forms = [
    { r: 1.05, tip: 0.36, len: 1.7, blocks: 14, tube: 0.1 },
    { r: 1.18, tip: 0.42, len: 2.1, blocks: 16, tube: 0.12 },
    { r: 1.3, tip: 0.48, len: 2.6, blocks: 18, tube: 0.13, extra: true },
    { r: 1.45, tip: 0.56, len: 3.4, blocks: 20, tube: 0.14, extra: true, corona: true },
  ];
  forms.forEach(({ r, tip, len, blocks, tube, extra, corona }, stage) => k.on(`engine${stage}`, () => {
    k.add('engine', sphere(r * 0.84, 28, 18), T([0, cy, Z(star)]), { hit: false });
    k.limb(`starA_${stage}`, [0, cy, Z(star)], null, (q) => {
      for (let i = 0; i < 10; i++) {
        const t = Math.acos(1 - (2 * (i + 0.5)) / 10);
        const p = i * 2.4;
        const n = new THREE.Vector3(Math.sin(t) * Math.cos(p), Math.sin(t) * Math.sin(p), Math.cos(t));
        const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n)).setPosition(n.clone().multiplyScalar(r * 1.08));
        q.add('metal', cylinder(r * 0.24, r * 0.3, 0.07, 6), m, { hit: false, crease: 10 });
        q.add('glow', torus(r * 0.16, 0.02, 4, 6), m.clone().multiply(T([0, 0, 0.04])), { hit: false });
      }
    });
    energyRing(k, `ringA_${blocks}`, cy, Z(star), { R: r + 0.62, tube, blocks, glow: 0.7 });
    k.limb(`gyroB_${stage}`, [0, cy, Z(star)], null, (q) => q.within(T([0, 0, 0], [0.5, 0.9, 0]), () => {
      q.add('metal', torus(r + 0.32, 0.05, 6, 48), undefined, { hit: false });
      q.add('glow', torus(r + 0.32, 0.028, 4, 48), T([0, 0, 0.05]), { hit: false });
      for (let i = 0; i < 4; i++) q.add('plate', roundedBox(0.2, 0.34, 0.2, 0.05, 1), T([Math.cos((i * PI) / 2) * (r + 0.32), Math.sin((i * PI) / 2) * (r + 0.32), 0], [0, 0, (i * PI) / 2]), { hit: false });
    }));
    if (extra) energyRing(k, `ringD_${blocks}`, cy, Z(star + 2.6), { R: r + 0.75, tube: tube * 0.8, blocks: 12, glow: 0.8, material: 'metal' });
    if (corona) energyRing(k, `ringB_${blocks}`, cy, Z(star + 4.2), { R: r + 0.4, tube: tube * 0.7, blocks: 10, glow: 0.8, material: 'metal' });
    for (const a of angles) around(k, cy, a, () => {
      k.within(T([0, 3.02 - tip * 0.5, Z(17.2)], [-0.06, 0, 0]), () => {
        pod(k, 'plate', 0, 0, [[2.6, 0.03, 0.03], [1.9, tip * 0.7, tip * 0.7], [0.7, tip * 1.02, tip], [0, tip * 0.95, tip * 0.95]], { e: 2.4, segments: 16 });
        ionDrive(k, { x: 0, y: 0, z: 0, radius: tip, length: len, rings: 1, vanes: 3, segments: 16 });
        k.marker('engine', [0, 0, -len - 0.3]);
      });
      if (corona) k.add('plate', superLoft([{ z: Z(15.4), w: 0.03, h: 0.05 }, { z: Z(16.6), w: 0.12, h: 0.24 }, { z: Z(18.4), w: 0.1, h: 0.2 }, { z: Z(22.6), w: 0.02, h: 0.02 }].map((v, i) => ({ ...v, y: 3.8 + i * 0.12, e: 4 })), { segments: 10 }), undefined, { hit: false });
    });
  }));

  const wings = [
    { rows: [[2.6, -0.2, 11.8, 18.2], [4.0, -0.3, 13.0, 18.6], [6.2, -0.46, 15.8, 19.6], [8.0, -0.4, 19.0, 21.4], [8.5, -0.34, 20.8, 22.0]], cuts: [], edge: 0.05, canard: [[1.0, 0, 3.6, 7.2], [2.0, 0.05, 5.2, 7.6], [3.1, 0.16, 7.2, 8.4]] },
    { rows: [[2.6, -0.2, 11.2, 18.6], [4.2, -0.3, 12.6, 19.2], [6.8, -0.5, 15.8, 20.6], [9.0, -0.42, 19.8, 22.6], [9.5, -0.36, 21.8, 23.2]], cuts: [], edge: 0.06, canard: [[1.0, 0, 3.2, 7.4], [2.2, 0.05, 5.0, 7.9], [3.6, 0.2, 7.4, 8.9]] },
    { rows: [[2.5, -0.2, 10.6, 18.8], [4.3, -0.28, 12.2, 19.8], [7.2, -0.4, 15.8, 21.6], [9.8, -0.1, 20.6, 24.0], [10.4, 0.06, 22.8, 24.8]], cuts: [4.9], edge: 0.07, canard: [[1.0, 0, 2.8, 7.6], [2.4, 0.06, 4.8, 8.2], [4.1, 0.3, 7.8, 9.6]], fin: 3.2 },
    { rows: [[2.5, -0.2, 9.8, 19.2], [4.3, -0.26, 11.6, 20.4], [6.6, -0.26, 14.4, 21.2], [8.8, 0.08, 17.8, 23.4], [10.8, 0.9, 21.8, 26.0], [11.4, 1.3, 24.4, 27.0]], cuts: [4.2, 6.4, 8.6], edge: 0.09, stagger: 0.14, canard: [[1.0, 0, 2.2, 7.8], [2.6, 0.08, 4.4, 8.6], [4.8, 0.5, 8.2, 10.6]], fin: 4.2 },
  ];
  wings.forEach((q, stage) => k.on(`wings${stage}`, () => k.mirror((side) => {
    const root = q.rows[0];
    const list = blades(k, Z, [{ x: 1.1, y: root[1] * 0.4, s: root[2] - 1.6, end: 13.2, t: 0.05 }, ...q.rows.map(([x, y, a, b], i) => ({ x, y, s: a, end: b, t: 0.05 - i * 0.004 }))], { cuts: q.cuts, edge: q.edge, glow: stage === 3 ? true : 'edge', gap: 0.14, stagger: q.stagger || 0, slices: 3 });
    jet.both([list[0]], [[2.9, q.rows[0][3] - 0.9], [4.0, q.rows[1][3] - 0.8]]);
    jet.both([list[0]], [[3.0, q.rows[0][2] + 1.2], [3.9, q.rows[0][2] + 2.2]]);
    jet.both([list[0]], [[3.2, 14.6], [3.8, 15.2], [3.8, 17.0], [3.2, 17.4], [3.2, 14.6]], { width: 0.03 });
    if (list[1]) jet.both([list[1]], [[q.cuts[0] + 0.3, q.rows[1][3] - 0.6], [q.cuts[0] + 1.6, q.rows[2][3] - 1.2]]);
    const e = q.rows.at(-1);
    nav(k, side, e[0] - 0.05, e[1] + 0.04, Z(lerp(e[2], e[3], 0.4)));
    k.marker('wingtip', [e[0], e[1], Z(e[3] + (q.stagger || 0) * 3)]);
    blades(k, Z, [{ x: 0.2, y: 0, s: q.canard[0][2] - 0.6, end: q.canard[0][3] - 0.1, t: 0.045 }, ...q.canard.map(([x, y, a, b]) => ({ x, y, s: a, end: b, t: 0.045 }))], { edge: q.edge * 0.8, glow: 'edge', cuts: stage === 3 ? [2.9] : [], slices: 2 });
    if (q.fin) k.within(T([1.7, 2.7, 0], [0, 0, -0.42]), () => blades(k, Z, [
      { x: -0.2, s: 13.6, end: 19.4, t: 0.045 },
      { x: q.fin * 0.6, s: 17.0, end: 21.0, t: 0.036 },
      { x: q.fin, s: 20.2, end: 22.4, t: 0.026 },
    ], { edge: q.edge * 0.8, glow: 'edge', vertical: true, cuts: stage === 3 ? [q.fin * 0.45] : [], gap: 0.12, slices: 2 }));
  })));

  const zones = [
    { f, a: 1.4, b: 9.6, lo: 0.54, hi: 0.86, cuts: [4.0, 6.8] },
    { f, a: 1.2, b: 3.4, lo: 0.14, hi: 0.4, cuts: [2.3] },
    { f, a: 3.9, b: 8.4, lo: 0.31, hi: 0.42, cuts: [6.2] },
    { f, a: 8.8, b: 11.8, lo: 0.06, hi: 0.36, cuts: [10.4] },
  ];
  for (const stage of [1, 2, 3]) k.on(`armor${stage}`, () => {
    armorSet(k, stage, zones);
    for (const a of angles) around(k, cy, a, () => {
      const rows = petal.slice(1, stage === 1 ? 4 : 6);
      for (const s of [-1, 1]) spar(k, Z, stage === 1 ? 'plate' : 'hull', rows.map(([r, s2, w, h]) => [r + h * 0.5, s2, w * 0.3, 0.08 + stage * 0.05, s * w * 0.33]), { hit: false, step: 1.1 });
      if (stage === 3) spar(k, Z, 'plate', [[3.3, 12.4, 0.06, 0.08], [3.7, 14.2, 0.24, 0.26], [3.8, 16.6, 0.22, 0.24], [3.6, 18.8, 0.05, 0.06]], { hit: false });
    });
  });
  for (const stage of [0, 1, 2, 3]) k.on(`gun${stage}`, () => {
    gunPair(k, Z, stage, 1.62, -0.34, 6.4, 1.2, -0.3);
    if (stage > 1) gunPair(k, Z, 1, 1.18, 0.86, 8.4, 0.8, 0.4);
  });
  k.on('missile0', () => k.mirror(() => {
    k.marker('pylon', [3.6, -0.6, Z(15)]);
    k.marker('pylon', [5.0, -0.7, Z(16.6)]);
    k.marker('pylon', [0.8, -1.4, Z(8)]);
  }));
  missileSet(k, Z, {
    rails: [[3.7, -0.36, 15.6, { length: 2.4 }], [5.0, -0.44, 17, { length: 2.2 }]],
    extra: [[0.8, -1.4, 8]],
    bays: [[4.2, -0.38, 16.2, { width: 0.6, height: 0.42, length: 4.8, rack: { cells: 2 } }], [0.7, -1.0, 8, { width: 0.5, height: 0.24, length: 4.6, rack: { cells: 2 } }]],
  });
  k.pop();
  return k;
}

export const XSPACE = { vanta: buildVanta, helion: buildHelion, eidolon: buildEidolon, quasar: buildQuasar };
