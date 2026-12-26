import { blades, emitter, lance, paddles, revolve, ringBand, rotary, surface, throat } from './evolve.mjs';
import { liftSurface } from './kit.mjs';
import { boxy, chined, intake, round } from './shape.mjs';
import {
  armorSet, box, bubble, cylinder, gearDoors, ionDrive, lamp, missileSet, nav, PI, pod, roofOf, roundedBox, roundEngine, sections, skin, sphere, start, superLoft, T, torus, UV, vents,
} from './xcommon.mjs';

const TAU = PI * 2;

function rotorBlade(q, material, { root, tip, chord, sweep = 0.4, droop = 0.05, pitch = 0.12, curve = 0, glow = false, thick = 0.09 }) {
  const n = 7;
  const rows = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = root + (tip - root) * t;
    const c = chord * (t < 0.12 ? 0.62 + t * 3.2 : t > 0.86 ? 1 - (t - 0.86) * 4.2 : 1);
    const back = curve * Math.sin(t * PI) - (t > 0.8 ? sweep * Math.pow((t - 0.8) / 0.2, 1.6) : 0) - curve * 1.4 * t * t;
    rows.push({ x, y: -droop * t * t * tip * 0.1, z: c * 0.32 + back, chord: c, t: thick * (1 - 0.35 * t) });
  }
  q.within(T([0, 0, 0], [0, 0, 0]), () => {
    q.add(material, liftSurface(rows, { points: 6, uvScale: UV }), T([0, 0, 0], [pitch, 0, 0]), { uv: 'keep', hit: false, crease: 40 });
    if (glow) q.add('glow', liftSurface(rows.slice(3).map((r) => ({ ...r, z: r.z + 0.03, chord: r.chord * 0.09, t: 0.3 })), { points: 2 }), T([0, 0, 0], [pitch, 0, 0]), { hit: false });
    else q.add('accent', liftSurface(rows.slice(-2).map((r) => ({ ...r, y: r.y + 0.004, chord: r.chord * 1.01, t: r.t * 1.12 })), { points: 4 }), T([0, 0, 0], [pitch, 0, 0]), { hit: false });
  });
}

function liftRotor(k, name, count, y, z, { radius, chord, flip = 1, hub = 0.34, ...o }) {
  k.limb(`${name}_${count}`, [0, y, z], null, (q) => {
    q.add('dark', cylinder(hub * 0.9, hub, 0.2, 24, 'y'), undefined, { hit: false });
    q.add('metal', cylinder(hub * 0.5, hub * 0.8, 0.14, 20, 'y'), T([0, 0.16, 0]), { hit: false });
    q.add('metal', torus(hub * 0.96, 0.03, 8, 28), T([0, -0.02, 0], [PI / 2, 0, 0]), { hit: false });
    for (let i = 0; i < count; i++) q.within(T([0, 0, 0], [0, (i / count) * TAU, 0]), () => {
      const side = T([0, 0, 0], [0, 0, 0], [1, 1, flip]);
      q.within(side, () => {
        q.add('metal', roundedBox(0.62, 0.11, 0.2, 0.04, 2), T([hub + 0.2, 0, 0]), { hit: false });
        q.add('dark', cylinder(0.05, 0.05, 0.3, 8, 'y'), T([hub + 0.1, 0, 0.16]), { hit: false });
        rotorBlade(q, 'secondary', { root: hub + 0.42, tip: radius, chord, ...o });
      });
    });
  });
}

function rocketPod(k, x, y, z, { length = 1.9, radius = 0.21, tubes = 7 } = {}) {
  k.add('plate', superLoft([
    { z: z + length / 2, w: radius * 0.92, h: radius * 0.92 },
    { z: z + length / 2 - 0.12, w: radius, h: radius },
    { z: z - length / 2 + 0.3, w: radius, h: radius },
    { z: z - length / 2, w: radius * 0.7, h: radius * 0.7 },
  ].map((q) => ({ ...q, x, y, e: 2 })), { segments: 20 }), undefined, { hit: false });
  k.add('dark', cylinder(radius * 0.86, radius * 0.86, 0.02, 20), T([x, y, z + length / 2 + 0.005]), { hit: false });
  for (let i = 0; i < tubes; i++) {
    const a = (i / (tubes - 1)) * TAU;
    const r = i === tubes - 1 ? 0 : radius * 0.56;
    k.add('metal', cylinder(radius * 0.2, radius * 0.2, 0.05, 10, 'z', true), T([x + Math.cos(a) * r, y + Math.sin(a) * r, z + length / 2 + 0.02]), { hit: false });
  }
}

function chinTurret(k, y, z, r = 0.3) {
  k.add('plate', cylinder(r * 1.2, r * 1.05, 0.16, 24, 'y'), T([0, y + 0.05, z]), { hit: false });
  k.add('dark', sphere(r, 22, 14), T([0, y - 0.08, z], [0, 0, 0], [0.86, 0.9, 1.1]), { hit: false });
}

export function buildWasp() {
  const jet = start(12.6, 0.42);
  const { k, Z, top, flank, hoop, body, mark } = jet;
  const P = (w, t, b, cy = -0.2, sh = 0.52) => chined(w, t, b, sh, cy);
  const keys = sections([
    [0, 0.03, -0.42, -0.52, -0.47],
    [0.15, 0.17, -0.3, -0.62, -0.46],
    [0.6, 0.38, -0.08, -0.78, -0.42],
    [1.4, 0.56, 0.18, -0.94, -0.36],
    [2.6, 0.67, 0.42, -1.04, -0.28],
    [4.0, 0.74, 0.58, -1.08, -0.22],
    [5.4, 0.74, 0.66, -1.04, -0.16],
    [6.8, 0.62, 0.62, -0.82, -0.06],
    [8.2, 0.42, 0.5, -0.38, 0.06],
    [9.8, 0.29, 0.4, -0.08, 0.16],
    [11.2, 0.23, 0.35, 0.02, 0.18],
    [12.0, 0.2, 0.32, 0.05, 0.18],
  ], P);
  const hull = body('hull', keys, { corners: [4], per: 5, step: 0.3, slices: 7 });
  const roof = roofOf(keys);
  bubble(jet, [hull.g], roof, { s0: 0.62, s1: 4.7, w: 0.53, rise: 0.66, front: 0.56, sink: 0.3, frame: [1.75, 2.85, 3.95], pilots: [[1.95, 0.16, 0.86], [3.35, 0.3, 0.86]], bow: 0.5 });
  k.add('dark', sphere(0.17, 20, 12), T([0, -0.5, Z(0.1)]), { hit: false });
  k.add('glass', sphere(0.1, 16, 10), T([0.02, -0.5, Z(-0.03)]), { hit: false });
  hoop([hull.g], 5.1, -0.2, -0.9, PI + 0.9, { count: 26 });
  hoop([hull.g], 7.6, 0.05, 0, TAU, { count: 26 });
  gearDoors(jet, [hull.g], 2.0, 0, 0, { nose: 0.18, length: 1.1 });
  const mast = body('hull', [
    { s: 3.9, p: [[0, 0.62], [0.12, 0.6], [0.22, 0.54], [0.26, 0.4], [0, 0.4]] },
    { s: 4.5, p: [[0, 1.02], [0.26, 0.98], [0.42, 0.78], [0.46, 0.4], [0, 0.4]] },
    { s: 5.2, p: [[0, 1.2], [0.3, 1.15], [0.48, 0.9], [0.52, 0.4], [0, 0.4]] },
    { s: 6.2, p: [[0, 1.12], [0.26, 1.07], [0.42, 0.84], [0.46, 0.4], [0, 0.4]] },
    { s: 7.6, p: [[0, 0.7], [0.12, 0.67], [0.2, 0.58], [0.22, 0.3], [0, 0.3]] },
  ], { corners: [3], per: 4, step: 0.26, hit: false });
  hoop([mast.g], 5.9, 0.5, 0.35, PI - 0.35, { count: 20 });
  k.add('metal', cylinder(0.12, 0.17, 0.95, 20, 'y'), T([0, 1.6, Z(5.2)]), { hit: false });
  k.add('plate', superLoft([
    { z: 0.42, w: 0.02, h: 0.18 },
    { z: 0.18, w: 0.17, h: 0.22 },
    { z: -0.2, w: 0.17, h: 0.22 },
    { z: -0.62, w: 0.02, h: 0.14 },
  ].map((q) => ({ ...q, y: 1.78, e: 2.6 })), { segments: 20 }), T([0, 0, Z(5.2)]), { hit: false });
  k.add('plate', sphere(0.24, 20, 12), T([0, 2.24, Z(5.2)], [0, 0, 0], [1, 0.62, 1]), { hit: false });
  lamp(k, 'strobe', [0, -1.08, Z(4.6)], 0.045);
  lamp(k, 'strobe', [0, 0.52, Z(10.4)], 0.045);
  mark('drop', 0, -1.35, 5);
  let nac;
  k.mirror((side) => {
    const n = body('hull', [
      { s: 4.15, p: round(0.72, 0.5, 0.26, 0.28) },
      { s: 4.7, p: round(0.74, 0.5, 0.34, 0.35) },
      { s: 6.2, p: round(0.72, 0.5, 0.36, 0.36) },
      { s: 7.4, p: round(0.66, 0.46, 0.28, 0.28) },
    ], { per: 3, step: 0.35, closed: true, caps: [false, true], hit: false });
    nac ||= n;
    intake(k, n.rings[0], { depth: 0.9, shrink: 0.12, taper: 0.5 });
    k.add('metal', cylinder(0.02, 0.13, 0.3, 14), T([0.72, 0.5, Z(4.35)], [0, 0, 0]), { hit: false });
    flank([n.g], [[0.56, 5.0], [0.56, 6.6], [0.36, 6.5], [0.36, 5.1], [0.56, 5.0]], { width: 0.022 });
    flank([hull.g], [[0.1, 5.4], [0.1, 6.7], [-0.5, 6.4], [-0.5, 5.4], [0.1, 5.4]], { width: 0.024 });
    flank([hull.g], [[-0.42, 1.2], [-0.5, 2.4], [-0.5, 4.2], [-0.34, 4.8]], { width: 0.024 });
    vents(k, 0.62, 0.1, Z(5.7), { count: 5, width: 0.2, tilt: -1.2 });
    const [stab] = blades(k, Z, [
      { x: 0.12, y: 0.2, s: 9.7, end: 10.9, t: 0.08 },
      { x: 1.75, y: 0.28, s: 10.2, end: 11.0, t: 0.07 },
    ], { edge: 0, slices: 1 });
    jet.both([stab], [[0.4, 10.6], [1.65, 10.75]], { width: 0.024 });
    k.within(T([1.72, 0.28, 0], [0, 0, -0.16]), () => {
      const [fin] = blades(k, Z, [
        { x: -0.85, s: 10.9, end: 11.75, t: 0.06 },
        { x: 0, s: 10.0, end: 11.25, t: 0.07 },
        { x: 1.45, s: 11.1, end: 11.95, t: 0.055 },
      ], { edge: 0, vertical: true, slices: 1 });
      jet.flank([fin], [[0.2, 10.85], [1.3, 11.6]], { width: 0.024 });
      jet.inner([fin], [[0.2, 10.85], [1.3, 11.6]], { width: 0.024 });
    });
    k.on('gun0', () => {});
    k.on('missile0', () => {
      mark('pylon', 1.95, -0.95, 4.9);
      mark('pylon', 1.35, -0.95, 4.9);
    });
    nav(k, side, 1.95, 1.7, Z(11.6), 0.045);
    k.on('engine0', () => {
      k.add('metal', superLoft([
        { z: Z(6.7), w: 0.14, h: 0.16, x: 0.86, y: 0.5 },
        { z: Z(7.4), w: 0.17, h: 0.17, x: 1.0, y: 0.54 },
      ].map((q) => ({ ...q, e: 3 })), { segments: 18 }), undefined, { hit: false });
      k.add('dark', cylinder(0.13, 0.13, 0.03, 18), T([1.0, 0.54, Z(7.41)]), { hit: false });
      mark('engine', 1.0, 0.54, 7.55);
    });
  });
  k.group = 'core';
  const vent = blades(k, Z, [
    { x: -0.05, s: 10.4, end: 11.6, t: 0.08, y: 0 },
    { x: -1.1, s: 11.0, end: 11.7, t: 0.06, y: 0 },
  ].reverse(), { edge: 0, vertical: true, slices: 1 });
  jet.flank([vent[0]], [[-0.2, 11.0], [-0.9, 11.4]], { width: 0.024 });

  const stub = (stage, rows, o = {}) => k.on(`wings${stage}`, () => k.mirror((side) => {
    const [w] = blades(k, Z, rows.map(([x, y, a, b]) => ({ x, y, s: a, end: b, t: 0.1 })), { edge: 0, slices: 2, ...o });
    jet.both([w], [[0.95, rows[0][3] - 0.42], [rows.at(-1)[0] - 0.2, rows.at(-1)[3] - 0.32]], { width: 0.024 });
    const e = rows.at(-1);
    nav(k, side, e[0], e[1], Z(e[2] + 0.1), 0.045);
    k.marker('wingtip', [e[0], e[1], Z(e[3])]);
  }));
  stub(0, [[0.55, -0.2, 4.3, 5.7], [2.3, -0.48, 4.6, 5.6]]);
  stub(1, [[0.55, -0.2, 4.1, 5.9], [1.6, -0.36, 4.4, 5.8], [2.8, -0.5, 4.9, 5.9]]);
  stub(2, [[0.55, -0.2, 3.9, 6.0], [1.8, -0.36, 4.4, 6.0], [3.2, -0.3, 5.2, 6.3]], { edge: 0.04, glow: 'edge' });
  stub(3, [[0.55, -0.2, 3.6, 6.2], [1.8, -0.34, 4.3, 6.2], [2.9, -0.2, 5.0, 6.4], [3.6, 0.3, 5.9, 6.9]], { edge: 0.055, glow: true, cuts: [2.0], stagger: 0.1, gap: 0.1 });
  const rotors = [
    { count: 4, radius: 5.2, chord: 0.44 },
    { count: 4, radius: 5.5, chord: 0.52, sweep: 0.75, droop: 0.3 },
    { count: 5, radius: 5.7, chord: 0.52, sweep: 0.9, droop: 0.3, curve: 0.25, glow: true },
    { count: 6, radius: 6.0, chord: 0.56, sweep: 0.7, droop: 0.2, curve: 0.75, glow: true },
  ];
  rotors.forEach(({ count, ...o }, stage) => k.on(`wings${stage}`, () => {
    liftRotor(k, 'rotorA', count, 2.1, Z(5.2), { ...o });
    liftRotor(k, 'rotorB', count, 1.46, Z(5.2), { ...o, flip: -1 });
  }));

  const prop = (count, radius, chord, twist, material, glow) => k.limb(`pusherA_${count}`, [0, 0.19, Z(12.15)], null, (q) => {
    q.add('plate', superLoft([{ z: 0.16, w: 0.19, h: 0.19 }, { z: -0.1, w: 0.18, h: 0.18 }, { z: -0.42, w: 0.02, h: 0.02 }].map((v) => ({ ...v, e: 2 })), { segments: 20 }), undefined, { hit: false });
    for (let i = 0; i < count; i++) q.within(T([0, 0, 0], [0, 0, (i / count) * TAU]), () => {
      const rows = [0.14, 0.4, 0.75, 1].map((t, j) => ({ x: radius * t, y: 0, z: chord * [0.35, 0.5, 0.5, 0.3][j], chord: chord * [0.7, 1, 0.9, 0.45][j], t: 0.1 }));
      q.add(material, liftSurface(rows, { points: 5 }), T([0, 0, 0], [twist, 0, 0]), { hit: false, crease: 40 });
      if (glow) q.add('glow', liftSurface(rows.slice(1).map((r) => ({ ...r, z: r.z + 0.015, chord: r.chord * 0.14, t: 0.3 })), { points: 2 }), T([0, 0, 0], [twist, 0, 0]), { hit: false });
    });
  });
  const shroud = (r, s0, s1, material, glow) => {
    revolve(k, material, [0, 0.19, 0], [[r, Z(s0)], [r + 0.08, Z(s0) - 0.05], [r + 0.1, (Z(s0) + Z(s1)) / 2], [r + 0.03, Z(s1)], [r - 0.02, Z(s1) + 0.02], [r - 0.03, (Z(s0) + Z(s1)) / 2], [r, Z(s0)]], { segments: 40 });
    if (glow) ringBand(k, 'glow', [0, 0.19, Z(s0) - 0.3], r + 0.095, 0.06, 0.02, { segments: 40 });
    for (let i = 0; i < 4; i++) {
      const a = PI / 4 + (i * PI) / 2;
      k.add('plate', box(r - 0.1, 0.05, 0.3), T([Math.cos(a) * (r * 0.55), 0.19 + Math.sin(a) * (r * 0.55), Z(s0 + 0.22)], [0, 0, a]), { hit: false });
    }
  };
  const exhaust = (stage) => k.mirror(() => {
    const r = [0, 0.2, 0.24, 0.27][stage];
    pod(k, stage === 3 ? 'hull' : 'plate', 0.92, 0.54, [[Z(5.4), 0.03, 0.03], [Z(5.9), r * 1.1, r * 1.1], [Z(7.0), r * 1.25, r * 1.2], [Z(7.5), r, r]], { e: 2.6 });
    if (stage === 3) ionDrive(k, { x: 0.92, y: 0.54, z: Z(7.45), radius: 0.27, length: 1.0, rings: 2, vanes: 4, segments: 20 });
    else {
      paddles(k, { x: 0.92, y: 0.54, z: Z(7.45), radius: r, length: 0.5, count: 8, exit: 0.86, gap: 0.06, taper: 0.6, thick: 0.05, back: null });
      throat(k, { x: 0.92, y: 0.54, z: Z(7.85), radius: r * 0.84, depth: 0.4 });
    }
    k.marker('engine', [0.92, 0.54, Z(stage === 3 ? 8.45 : 8.0) - 0.3]);
  });
  k.on('engine0', () => prop(6, 1.15, 0.26, 0.75, 'secondary', false));
  k.on('engine1', () => {
    prop(8, 1.2, 0.27, 0.8, 'secondary', false);
    exhaust(1);
  });
  k.on('engine2', () => {
    prop(8, 1.16, 0.3, 0.8, 'metal', true);
    shroud(1.24, 11.6, 12.6, 'plate', false);
    exhaust(2);
  });
  k.on('engine3', () => {
    prop(10, 1.22, 0.3, 0.85, 'metal', true);
    shroud(1.32, 11.4, 12.8, 'hull', true);
    exhaust(3);
  });

  const f = surface(keys, hull.opts);
  const zones = [
    { f, a: 0.7, b: 4.6, lo: 0.42, hi: 0.72, cuts: [2.6] },
    { f, a: 4.9, b: 8.0, lo: 0.36, hi: 0.72, cuts: [6.3] },
    { f, a: 1.2, b: 6.0, lo: 0.75, hi: 0.94, cuts: [3.6] },
    { f, a: 8.3, b: 11.0, lo: 0.1, hi: 0.5, cuts: [9.7] },
  ];
  for (const stage of [1, 2, 3]) k.on(`armor${stage}`, () => {
    armorSet(k, stage, zones, { spine: stage > 1 ? [{ f, path: [[8.0, 0.02], [11.6, 0.02]] }] : [] });
    if (stage === 3) k.mirror(() => pod(k, 'plate', 0.8, -0.72, [[Z(2.6), 0.03, 0.04], [Z(3.2), 0.12, 0.2], [Z(5.2), 0.15, 0.24], [Z(6.6), 0.03, 0.05]], { e: 4, tilt: -0.3 }));
  });

  const gunZ = Z(1.35);
  for (const stage of [0, 1, 2, 3]) k.on(`gun${stage}`, () => {
    chinTurret(k, -0.96, gunZ, [0.24, 0.28, 0.3, 0.32][stage]);
    if (stage === 0) {
      k.add('dark', roundedBox(0.16, 0.16, 0.7, 0.04), T([0, -1.12, gunZ + 0.1]), { hit: false });
      k.add('metal', cylinder(0.035, 0.045, 1.3, 12), T([0, -1.12, gunZ + 0.9]), { hit: false });
      k.add('dark', cylinder(0.06, 0.06, 0.16, 12), T([0, -1.12, gunZ + 1.5]), { hit: false });
      k.marker('muzzle', [0, -1.12, gunZ + 1.75]);
    } else if (stage === 1) {
      k.add('dark', roundedBox(0.24, 0.24, 0.6, 0.06), T([0, -1.14, gunZ + 0.1]), { hit: false });
      rotary(k, 0, -1.14, gunZ + 1.75, { length: 1.35, radius: 0.13, barrels: 6 });
    } else if (stage === 2) {
      k.mirror(() => emitter(k, 0.2, -1.12, gunZ + 1.75, { length: 1.8, radius: 0.1, coils: 5 }));
    } else {
      k.mirror(() => {
        lance(k, 0.95, -0.78, Z(0.1), { length: 3.2, radius: 0.14, coils: 5 });
        pod(k, 'hull', 0.95, -0.78, [[Z(2.4), 0.1, 0.1], [Z(3.0), 0.24, 0.2], [Z(4.6), 0.24, 0.2], [Z(5.8), 0.03, 0.03]], { e: 4 });
      });
      emitter(k, 0, -1.12, gunZ + 1.4, { length: 1.4, radius: 0.1, coils: 4 });
    }
  });
  k.on('missile0', () => k.mirror(() => {
    rocketPod(k, 1.95, -0.8, Z(4.95), { length: 1.7 });
    k.add('plate', roundedBox(0.09, 0.26, 0.7, 0.03, 1), T([1.95, -0.54, Z(5.0)]), { hit: false });
    k.add('plate', roundedBox(0.09, 0.3, 0.7, 0.03, 1), T([1.35, -0.48, Z(5.0)]), { hit: false });
    for (const [dx, dy] of [[-0.1, 0], [0.1, 0], [-0.1, -0.2], [0.1, -0.2]]) k.add('secondary', superLoft([{ z: 0.72, w: 0.02, h: 0.02 }, { z: 0.6, w: 0.07, h: 0.07 }, { z: -0.7, w: 0.07, h: 0.07 }].map((q) => ({ ...q, e: 2 })), { segments: 12 }), T([1.35 + dx, -0.72 + dy, Z(4.95)]), { hit: false });
  }));
  missileSet(k, Z, {
    rails: [[1.35, -0.36, 5.0, { length: 1.5, drop: 0.2 }], [2.2, -0.48, 5.1, { length: 1.5, drop: 0.2 }]],
    bays: [[1.7, -0.36, 5.0, { width: 0.42, height: 0.36, length: 2.6, rack: { length: 2.1, cells: 3 } }]],
  });
  k.pop();
  return k;
}

function duct(q, r, tall, { material = 'hull', glow = false, vanes = 5, lip = 0.26 }) {
  const profile = [
    [r, tall * 0.42], [r + lip * 0.45, tall * 0.56], [r + lip * 0.95, tall * 0.4], [r + lip * 1.08, tall * 0.08], [r + lip * 0.8, -tall * 0.36], [r + lip * 0.24, -tall * 0.56], [r + 0.02, -tall * 0.54],
  ];
  const seg = 36;
  const ringOf = ([a, h]) => Array.from({ length: seg }, (_, j) => [Math.cos((j / seg) * TAU) * a, h, Math.sin((j / seg) * TAU) * a]);
  q.add(material, skin(profile.map(ringOf), { caps: [false, false] }), undefined, { uv: 'triplanar', hit: true, crease: 34 });
  q.add('dark', skin([[r + 0.02, -tall * 0.54], [r - 0.03, 0], [r, tall * 0.42]].map(ringOf), { caps: [false, false], inward: true }), undefined, { hit: false, crease: 34 });
  for (const h of [0.3, -0.24]) q.add('dark', torus(r + lip * (h > 0 ? 1.04 : 0.95), 0.02, 4, 36), T([0, tall * h, 0], [PI / 2, 0, 0]), { hit: false });
  if (glow) q.add('glow', torus(r + lip * 1.07, 0.035, 4, 40), T([0, tall * 0.05, 0], [PI / 2, 0, 0]), { hit: false });
  if (glow) q.add('glow', torus(r * 0.99, 0.03, 4, 40), T([0, -tall * 0.5, 0], [PI / 2, 0, 0]), { hit: false });
  for (let i = 0; i < vanes; i++) {
    const a = (i / vanes) * TAU + 0.3;
    q.add('plate', box(r * 0.8, tall * 0.42, 0.06), T([Math.cos(a) * r * 0.58, -tall * 0.24, -Math.sin(a) * r * 0.58], [0, a, 0]), { hit: false });
  }
  q.add('plate', cylinder(r * 0.2, r * 0.16, tall * 0.7, 24, 'y'), T([0, -tall * 0.16, 0]), { hit: false });
  q.add('dark', sphere(r * 0.16, 18, 10), T([0, -tall * 0.5, 0], [0, 0, 0], [1, 0.8, 1]), { hit: false });
}

export function buildMantis() {
  const jet = start(15.6, 0.44);
  const { k, Z, flank, hoop, body, mark } = jet;
  const P = (w, t, b, cy = -0.15, sh = 0.54) => chined(w, t, b, sh, cy);
  const keys = sections([
    [0, 0.05, -0.36, -0.5, -0.43],
    [0.2, 0.26, -0.18, -0.68, -0.42],
    [0.8, 0.5, 0.12, -0.92, -0.38],
    [1.8, 0.7, 0.42, -1.08, -0.3],
    [3.2, 0.88, 0.7, -1.18, -0.2],
    [4.8, 1.06, 0.92, -1.24, -0.12],
    [6.6, 1.2, 1.06, -1.22, -0.05],
    [8.2, 1.12, 1.0, -1.02, 0.02],
    [9.8, 0.82, 0.84, -0.56, 0.14],
    [11.4, 0.5, 0.7, -0.08, 0.28],
    [13.2, 0.36, 0.62, 0.14, 0.36],
    [15, 0.24, 0.54, 0.26, 0.4],
    [15.4, 0.12, 0.48, 0.34, 0.41],
  ], P);
  const hull = body('hull', keys, { corners: [4], per: 4, step: 0.42, slices: 8 });
  const roof = roofOf(keys);
  bubble(jet, [hull.g], roof, { s0: 0.7, s1: 5.4, w: 0.6, rise: 0.6, front: 0.5, sink: 0.32, frame: [1.9, 3.1, 4.3], pilots: [[2.1, 0.16, 0.94], [3.75, 0.26, 0.94]], bow: 0.42, square: 0.98 });
  k.mirror(() => k.add('plate', roundedBox(0.1, 0.34, 2.6, 0.04, 2), T([0.78, 0.5, Z(3.1)], [0.17, -0.09, -0.32]), { hit: false }));
  k.add('dark', sphere(0.24, 22, 14), T([0, -0.62, Z(0.28)]), { hit: false });
  k.add('glass', sphere(0.13, 16, 10), T([0.05, -0.62, Z(0.1)]), { hit: false });
  k.add('glass', sphere(0.07, 12, 8), T([-0.11, -0.58, Z(0.12)]), { hit: false });
  for (const s of [5.7, 8.7]) hoop([hull.g], s, 0, -0.9, PI + 0.9, { count: 26 });
  hoop([hull.g], 11.8, 0.3, 0, TAU, { count: 24 });
  gearDoors(jet, [hull.g], 2.6, 0, 0, { nose: 0.24, length: 1.4 });
  const deck = body('hull', [
    { s: 5.0, p: [[0, 0.98], [0.3, 0.95], [0.5, 0.86], [0.56, 0.6], [0, 0.6]] },
    { s: 5.8, p: [[0, 1.42], [0.44, 1.36], [0.72, 1.12], [0.8, 0.6], [0, 0.6]] },
    { s: 7.6, p: [[0, 1.5], [0.46, 1.43], [0.76, 1.16], [0.84, 0.6], [0, 0.6]] },
    { s: 9.4, p: [[0, 1.2], [0.34, 1.14], [0.56, 0.94], [0.62, 0.5], [0, 0.5]] },
    { s: 11.2, p: [[0, 0.76], [0.16, 0.73], [0.28, 0.66], [0.32, 0.4], [0, 0.4]] },
  ], { corners: [3], per: 4, step: 0.34, hit: false });
  hoop([deck.g], 6.6, 0.7, 0.3, PI - 0.3, { count: 22, lean: (a) => 0.16 * Math.abs(((a * 6) / PI) % 2 - 1) });
  k.add('dark', cylinder(0.02, 0.03, 0.9, 6, 'y'), T([0.2, 1.8, Z(8.3)], [-0.3, 0, 0]), { hit: false });
  lamp(k, 'strobe', [0, 1.52, Z(7.2)], 0.05);
  mark('drop', 0, -1.6, 6.6);
  let nac;
  k.mirror((side) => {
    const n = body('hull', [
      { s: 5.7, p: boxy(0.72, 1.36, 0.62, 1.3, 0.14, (x, y) => (y < 0.9 ? 0.3 : 0)) },
      { s: 6.6, p: boxy(0.66, 1.46, 0.5, 1.4, 0.2) },
      { s: 8.6, p: boxy(0.62, 1.42, 0.5, 1.38, 0.24) },
      { s: 9.9, p: round(1.02, 0.92, 0.38) },
    ], { per: 2, step: 0.4, closed: true, caps: [false, true], hit: false });
    nac ||= n;
    intake(k, n.rings[0], { depth: 1.5, shrink: 0.08, taper: 0.6 });
    flank([n.g], [[1.2, 7.0], [1.2, 8.6], [0.75, 8.5], [0.75, 7.1], [1.2, 7.0]], { width: 0.026 });
    flank([hull.g], [[0.2, 8.0], [0.2, 9.4], [-0.5, 9.0], [-0.6, 8.0], [0.2, 8.0]], { width: 0.026 });
    flank([hull.g], [[-0.5, 1.2], [-0.62, 2.6], [-0.62, 4.9], [-0.4, 5.5]], { width: 0.026 });
    vents(k, 1.04, 0.12, Z(8.8), { count: 5, width: 0.3, tilt: -1.3 });
    const [stab] = blades(k, Z, [
      { x: 0.1, y: 0.44, s: 13.2, end: 14.9, t: 0.08 },
      { x: 2.3, y: 0.5, s: 13.9, end: 15.0, t: 0.07 },
    ], { edge: 0, slices: 2 });
    jet.both([stab], [[0.5, 14.4], [2.15, 14.65]], { width: 0.026 });
    k.within(T([2.28, 0.5, 0], [0, 0, 0.24]), () => {
      const [fin] = blades(k, Z, [
        { x: -0.95, s: 14.7, end: 15.8, t: 0.06 },
        { x: 0, s: 13.7, end: 15.3, t: 0.07 },
        { x: 1.75, s: 15.0, end: 16.1, t: 0.055 },
      ], { edge: 0, vertical: true, slices: 1 });
      for (const side2 of ['flank', 'inner']) jet[side2]([fin], [[0.2, 14.8], [1.55, 15.65]], { width: 0.026 });
    });
    nav(k, side, 1.88, 2.18, Z(15.4), 0.05);
  });
  k.group = 'core';

  const forms = [
    { r: 1.72, tall: 1.0, count: 6, span: 4.35, lip: 0.24 },
    { r: 1.84, tall: 1.1, count: 7, span: 4.5, lip: 0.28 },
    { r: 1.96, tall: 1.2, count: 8, span: 4.7, lip: 0.32, glow: true },
    { r: 2.1, tall: 1.34, count: 9, span: 4.95, lip: 0.36, glow: true },
  ];
  forms.forEach(({ r, tall, count, span, lip, glow }, stage) => k.on(`wings${stage}`, () => {
    const pivotY = 0.72;
    const s = 6.7;
    k.mirror((side) => {
      const inner = span - r - lip;
      const [w] = blades(k, Z, [
        { x: 0.9, y: 0.62, s: 5.2 - stage * 0.15, end: 8.4, t: 0.13 },
        { x: inner * 0.8, y: 0.68, s: 5.7 - stage * 0.12, end: 7.8, t: 0.13 },
        { x: inner + 0.12, y: pivotY, s: 6.05, end: 7.35, t: 0.17 },
      ], { edge: glow ? 0.045 : 0, glow: 'edge', slices: 2 });
      jet.both([w], [[1.2, 7.7], [inner - 0.05, 7.05]], { width: 0.026 });
      jet.both([w], [[1.2, 5.9], [inner - 0.05, 6.4]], { width: 0.026 });
      k.add('metal', cylinder(0.24, 0.24, 0.3, 24, 'x'), T([inner + 0.06, pivotY, Z(s)]), { hit: false });
      if (stage >= 2) blades(k, Z, [
        { x: 0.95, y: -0.35, s: 5.6, end: 7.8, t: 0.08 },
        { x: 2.6 + stage * 0.25, y: -0.85 - stage * 0.1, s: 6.6, end: 7.8, t: 0.06 },
      ], { edge: 0.05, glow: 'edge', slices: 1 });
      k.marker('wingtip', [span + r + lip * 0.6, pivotY, Z(s + 0.6)]);
      void side;
    });
    for (const sign of [1, -1]) {
      const tag = sign > 0 ? 'L' : 'R';
      const wrap = (q, fn) => q.within(T([0, 0, 0], [0, 0, 0], [sign, 1, 1]), fn);
      k.limb(`fan${tag}_1`, [sign * span, pivotY, Z(s)], null, (q) => wrap(q, () => {
        duct(q, r, tall, { glow, lip, vanes: 5 });
        q.add('plate', roundedBox(0.34, tall * 0.62, 1.2, 0.1, 1), T([-(r + lip * 0.95), 0, 0]), { hit: false });
        q.add('plate', roundedBox(0.2, tall * 0.44, 0.8, 0.08, 1), T([r + lip * 0.98, 0, 0]), { hit: false });
        const R = r + lip * 0.7;
        const shell = [0.16, 0.32, 0.5, 0.68, 0.84, 0.97, 1.08].map((t, i) => {
          const x = R * t;
          const z = -Math.sqrt(Math.max(R * R - x * x, 0.02)) + 0.22;
          const tail = -R - (1.5 + stage * 0.35) * [0.22, 0.5, 0.8, 1, 0.98, 0.72, 0.28][i];
          return { x, y: 0.06 - 0.03 * i, z: t > 1 ? 0.2 - R * 0.35 : z, chord: (t > 1 ? 0.2 - R * 0.35 : z) - tail, t: 0.09 };
        });
        q.add('hull', liftSurface(shell, { points: 9, uvScale: UV }), undefined, { uv: 'keep', hit: false, crease: 34 });
        if (glow) q.add('glow', liftSurface(shell.slice(1, -1).map((v) => ({ ...v, z: v.z - v.chord + 0.06, chord: 0.08, t: 0.4 })), { points: 2 }), undefined, { hit: false });
        nav(q, sign, r + lip * 0.98 + 0.11, 0, 0.1, 0.05);
        if (stage >= 1) for (const a of [-0.9, 0.9]) q.add(stage === 3 ? 'plate' : 'hull', roundedBox(0.18, tall * 0.7, 1.0, 0.08, 1), T([Math.cos(a) * (r + lip * 1.0), 0, Math.sin(a) * (r + lip * 1.0)], [0, -a, 0]), { hit: false });
      }));
      k.limb(`blades${tag}_${count}`, [0, tall * 0.2, 0], `fan${tag}_1`, (q) => {
        q.add('metal', sphere(r * 0.2, 20, 12), T([0, 0.02, 0], [0, 0, 0], [1, 0.75, 1]), { hit: false });
        for (let i = 0; i < count; i++) q.within(T([0, 0, 0], [0, (i / count) * TAU, 0], [1, 1, sign]), () => {
          const rows = [0.16, 0.42, 0.75, 0.97].map((t, j) => ({ x: r * t, y: 0, z: 0.3 * [0.5, 0.62, 0.5, 0.2][j], chord: 0.52 * [0.8, 1.05, 1, 0.8][j], t: 0.09 }));
          q.add('secondary', liftSurface(rows, { points: 5 }), T([0, 0, 0], [0.42, 0, 0]), { hit: false, crease: 40 });
          if (glow) q.add('glow', liftSurface(rows.slice(1).map((v) => ({ ...v, z: v.z + 0.02, chord: v.chord * 0.1, t: 0.3 })), { points: 2 }), T([0, 0, 0], [0.42, 0, 0]), { hit: false });
        });
      });
    }
  }));

  roundEngine(k, Z, { x: 1.02, y: 0.92, s: 9.75, r: 0.36, len: 0.9, petals: 9, ring: nac.rings[0], cowl: { x: 1.04, y: 1.34, a: 6.4, b: 9.4, w: 0.26, h: 0.14, drop: 0.2 }, drive: { segments: 24, vanes: 4 } });

  const f = surface(keys, hull.opts);
  const g = surface(nac.keys, nac.opts);
  const zones = [
    { f, a: 0.7, b: 5.4, lo: 0.42, hi: 0.7, cuts: [2.8] },
    { f, a: 5.6, b: 9.6, lo: 0.4, hi: 0.74, cuts: [7.6] },
    { f, a: 1.4, b: 8.2, lo: 0.74, hi: 0.95, cuts: [3.6, 5.8] },
    { f, a: 10.2, b: 13.0, lo: 0.1, hi: 0.52, cuts: [11.6] },
    { f: g, a: 6.4, b: 9.2, lo: 0.02, hi: 0.3, cuts: [7.8] },
  ];
  for (const stage of [1, 2, 3]) k.on(`armor${stage}`, () => {
    armorSet(k, stage, zones.map((z) => ({ ...z, thick: 1.25 })));
    if (stage >= 2) k.mirror(() => k.add('hull', superLoft([
      { z: Z(1.2), w: 0.03, h: 0.2, x: 0.82, y: 0.28 },
      { z: Z(2.0), w: 0.07, h: 0.36, x: 0.96, y: 0.44 },
      { z: Z(4.2), w: 0.08, h: 0.4, x: 1.12, y: 0.62 },
      { z: Z(5.6), w: 0.03, h: 0.24, x: 1.14, y: 0.7 },
    ].map((q) => ({ ...q, e: 5 })), { segments: 16, uvScale: UV }), undefined, { uv: 'keep', hit: false }));
    if (stage === 3) k.mirror(() => pod(k, 'plate', 1.16, -0.86, [[Z(3.0), 0.04, 0.05], [Z(3.8), 0.16, 0.28], [Z(6.6), 0.2, 0.32], [Z(8.6), 0.04, 0.06]], { e: 4, tilt: -0.3 }));
  });

  const arm = (stage) => k.mirror(() => {
    const thick = [1, 1.12, 1.25, 1.4][stage];
    const reach = [0, 0.2, 0.45, 0.7][stage];
    const joint = [[1.0, -0.3, 6.0], [1.62, -0.72, 5.2], [1.78, -0.98, 3.8], [1.5, -1.02, 2.4 - reach]];
    const seg = (a, b, w, h, material) => {
      const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (Z(a[2]) + Z(b[2])) / 2];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const dz = Z(b[2]) - Z(a[2]);
      const len = Math.hypot(dx, dy, dz);
      k.add(material, roundedBox(w * thick, h * thick, len + 0.24, 0.08, 1), T(mid, [-Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0]), { hit: stage === 0 });
    };
    seg(joint[0], joint[1], 0.3, 0.4, 'plate');
    seg(joint[1], joint[2], 0.32, 0.42, 'hull');
    seg(joint[2], joint[3], 0.3, 0.36, 'hull');
    for (const [x, y, s] of joint.slice(1, 3)) k.add('metal', cylinder(0.2 * thick, 0.2 * thick, 0.42 * thick, 20, 'x'), T([x, y, Z(s)]), { hit: false });
    const [x, y, s] = joint[3];
    if (stage === 0) {
      k.add('dark', roundedBox(0.24, 0.24, 0.5, 0.05, 2), T([x, y, Z(s) + 0.1]), { hit: false });
      k.add('metal', cylinder(0.045, 0.06, 1.7, 14), T([x, y, Z(s) + 1.0]), { hit: false });
      k.add('dark', cylinder(0.085, 0.085, 0.24, 14), T([x, y, Z(s) + 1.8]), { hit: false });
      k.marker('muzzle', [x, y, Z(s) + 2.1]);
    } else if (stage === 1) {
      k.add('dark', cylinder(0.2, 0.22, 0.3, 20), T([x, y, Z(s) + 0.2]), { hit: false });
      rotary(k, x, y, Z(s) + 2.1, { length: 1.9, radius: 0.17, barrels: 6 });
    } else if (stage === 2) {
      emitter(k, x, y, Z(s) + 2.3, { length: 2.4, radius: 0.15, coils: 6 });
    } else {
      lance(k, x, y, Z(s) + 3.0, { length: 3.4, radius: 0.2, coils: 6 });
      k.add('glow', roundedBox(0.06, 0.08, 1.4, 0.02, 1), T([x + 0.24, y + 0.06, Z(s + 1.0)]), { hit: false });
    }
  });
  for (const stage of [0, 1, 2, 3]) k.on(`gun${stage}`, () => arm(stage));

  k.on('missile0', () => k.mirror(() => {
    k.add('plate', roundedBox(0.1, 0.4, 0.9, 0.03, 1), T([2.0, 0.28, Z(6.7)]), { hit: false });
    rocketPod(k, 2.0, -0.1, Z(6.6), { length: 2.2, radius: 0.3, tubes: 8 });
    k.marker('pylon', [2.0, -0.5, Z(6.4)]);
    k.marker('pylon', [0.6, -1.4, Z(6.4)]);
  }));
  missileSet(k, Z, {
    rails: [[1.62, 0.42, 6.8, { length: 1.8, drop: 0.34 }], [2.2, 0.46, 6.8, { length: 1.8, drop: 0.34 }]],
    bays: [[1.9, 0.44, 6.8, { width: 0.5, height: 0.6, length: 3.2, rack: { length: 2.6, cells: 3 } }], [0.6, -1.2, 6.2, { width: 0.4, height: 0.22, length: 3.4, rack: { length: 2.4, cells: 2 } }]],
  });
  k.pop();
  return k;
}

export const XROTORS = { wasp: buildWasp, mantis: buildMantis };
