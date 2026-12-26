import { box, cylinder, Kit, lathe, liftSurface, nozzle, roundedBox, sphere, superLoft, T, torus } from './kit.mjs';

const PI = Math.PI;
const keep = { uv: 'keep' };
const plain = { hit: false };

function body(k, material, stations, segments = 56, slices = 8, defaults = {}) {
  k.add(material, superLoft(stations.map((s) => ({ e: 2.4, ...defaults, ...s })), { segments }), undefined, { uv: 'keep', slices });
}

function exhaust(k, pos, radius, length) {
  const [x, y, z] = pos;
  k.add('dark', nozzle(radius, length, { flare: 1.15 }), T(pos), plain);
  k.add('engine', cylinder(radius * 0.86, radius * 0.86, 0.02, 32), T([x, y, z - length * 0.15]), plain);
  k.add('metal', torus(radius * 1.12, radius * 0.1, 10, 40), T([x, y, z]), plain);
  k.marker('engine', [x, y, z - length - 0.25]);
}

function barrel(k, pos, length, radius) {
  const [x, y, z] = pos;
  k.add('metal', cylinder(radius, radius, length, 18), T([x, y, z + length / 2]), plain);
  k.add('dark', cylinder(radius * 1.6, radius * 1.6, length * 0.2, 18), T([x, y, z + length * 0.9]), plain);
  k.marker('muzzle', [x, y, z + length + 0.08]);
}

function dome(k, pos, scale) {
  k.add('glass', sphere(1, 48, 24, PI * 2, PI / 2), T(pos, [0, 0, 0], scale), plain);
  k.add('dark', torus(1, 0.03, 8, 64), T(pos, [PI / 2, 0, 0], [scale[0] * 1.01, scale[2] * 1.01, 1]), plain);
  k.add('dark', torus(1, 0.03, 8, 36, PI), T([pos[0], pos[1], pos[2] - scale[2] * 0.3], [0, 0, 0], [scale[0] * 0.965, scale[1] * 0.965, 1]), plain);
}

function light(k, side, pos) {
  k.add(side === 1 ? 'navLeft' : 'navRight', sphere(0.06, 12, 8), T(pos), plain);
}

export function buildRaza() {
  const k = new Kit({ sliceLength: 1.3 });
  body(k, 'fuselage', [
    { z: 4.1, w: 0.1, h: 0.05 },
    { z: 3.7, w: 0.62, h: 0.22 },
    { z: 2.7, w: 1.25, h: 0.42, y: 0.04 },
    { z: 1.0, w: 1.75, h: 0.58, y: 0.06 },
    { z: -1.0, w: 1.85, h: 0.55, y: 0.05 },
    { z: -2.7, w: 1.55, h: 0.36, y: 0.03 },
    { z: -3.6, w: 1.25, h: 0.2, y: 0.02 },
  ], 72, 7, { e: 2.1, bottom: 0.6 });
  dome(k, [0, 0.33, 1.95], [0.48, 0.38, 1.15]);
  k.add('secondary', superLoft([{ z: 0.5, w: 0.05, h: 0.03, y: 0.62 }, { z: 0, w: 0.2, h: 0.12, y: 0.6 }, { z: -2.8, w: 0.12, h: 0.06, y: 0.38 }], { segments: 24 }), undefined, { uv: 'keep', hit: false });
  k.add('strobe', sphere(0.05, 10, 8), T([0, 0.7, -0.6]), plain);
  k.add('metal', cylinder(0.02, 0.1, 3.6, 16), T([0, 0.05, -5.3], [0, PI, 0]), plain);
  k.marker('drop', [0, -0.7, -0.8]);
  k.mirror((side) => {
    k.add('wing', liftSurface([
      { x: 0.9, y: 0.05, z: 3.0, chord: 6.0, t: 0.1 },
      { x: 2.4, y: 0.12, z: 1.7, chord: 4.6, t: 0.085 },
      { x: 4.2, y: 0.3, z: -0.1, chord: 2.7, t: 0.07 },
      { x: 5.6, y: 0.62, z: -1.9, chord: 1.1, t: 0.06 },
      { x: 6.2, y: 0.9, z: -2.9, chord: 0.4, t: 0.05 },
    ], { points: 28 }), undefined, { uv: 'keep', slices: 6 });
    k.add('accent', box(2.6, 0.03, 0.12), T([3.2, 0.4, 0.05], [0, 0.78, 0.11]), plain);
    k.add('dark', roundedBox(0.62, 0.2, 1.1, 0.08), T([0.78, 0.52, 0.5], [0.12, 0, -0.1]), plain);
    k.add('dark', box(1.0, 0.05, 1.0), T([0.7, 0.22, -3.0]), plain);
    exhaust(k, [0.62, 0.04, -3.45], 0.3, 0.55);
    barrel(k, [1.5, -0.08, 2.5], 0.9, 0.05);
    k.marker('wingtip', [6.2, 0.9, -3.2]);
    light(k, side, [6.15, 0.93, -2.95]);
  });
  return k;
}

export function buildKonjic() {
  const k = new Kit({ sliceLength: 1.2 });
  body(k, 'fuselage', [
    { z: 4.4, w: 0.25, h: 0.25, y: 0.02 },
    { z: 4.0, w: 0.58, h: 0.56, y: 0.05 },
    { z: 3.0, w: 0.72, h: 0.7, y: 0.06 },
    { z: 1.8, w: 0.55, h: 0.58, y: 0.05 },
    { z: 0.4, w: 0.6, h: 0.62, y: 0.03 },
    { z: -1.4, w: 0.48, h: 0.5, y: 0.02 },
    { z: -2.6, w: 0.24, h: 0.26, y: 0.06 },
    { z: -6.2, w: 0.14, h: 0.15, y: 0.16 },
  ], 56, 9, { e: 2.1 });
  k.add('glass', sphere(1, 48, 28), T([0, 0.24, 3.45], [0, 0, 0], [0.62, 0.6, 1.0]), plain);
  k.add('dark', torus(1, 0.035, 8, 56), T([0, 0.24, 3.45], [0, 0, 0], [0.63, 0.61, 1]), plain);
  k.add('accent', cylinder(0.27, 0.27, 0.14, 32), T([0, 0.08, -2.8]), plain);
  k.add('accent', cylinder(0.22, 0.22, 0.14, 32), T([0, 0.1, -3.7]), plain);
  k.add('strobe', sphere(0.05, 10, 8), T([0, 0.7, 0.3]), plain);
  k.add('fin', liftSurface([{ x: 0, y: 0.1, z: -4.9, chord: 1.3, t: 0.08 }, { x: 0, y: 1.3, z: -5.7, chord: 0.6, t: 0.07 }], { vertical: true }), undefined, keep);
  k.marker('drop', [0, -0.9, 0]);
  k.mirror((side) => {
    k.add('wing', liftSurface([
      { x: 0.45, y: 0.32, z: 1.5, chord: 1.15, t: 0.08 },
      { x: 3.0, y: 0.5, z: 2.0, chord: 1.0, t: 0.06 },
      { x: 5.4, y: 0.62, z: 2.35, chord: 0.5, t: 0.05 },
    ]), undefined, { uv: 'keep', slices: 5 });
    k.add('wing', liftSurface([
      { x: 0.45, y: 0.18, z: -0.4, chord: 1.25, t: 0.08 },
      { x: 2.6, y: 0.1, z: -1.2, chord: 1.0, t: 0.06 },
      { x: 4.6, y: 0.02, z: -2.1, chord: 0.45, t: 0.05 },
    ]), undefined, { uv: 'keep', slices: 4 });
    k.add('accent', box(0.5, 0.05, 0.42), T([4.9, 0.63, 1.95], [0, -0.14, 0.05]), plain);
    k.add('accent', box(0.45, 0.05, 0.36), T([4.15, 0.07, -2.05], [0, 0.4, -0.04]), plain);
    k.add('nacelle', superLoft([
      { z: 1.0, w: 0.27, h: 0.27 },
      { z: 0.7, w: 0.36, h: 0.36 },
      { z: -1.3, w: 0.35, h: 0.35 },
      { z: -1.9, w: 0.27, h: 0.27 },
    ].map((s) => ({ ...s, x: 1.05, y: -0.25, e: 2 })), { segments: 36 }), undefined, keep);
    k.add('dark', cylinder(0.24, 0.24, 0.04, 28), T([1.05, -0.25, 1.01]), plain);
    exhaust(k, [1.05, -0.25, -1.85], 0.26, 0.5);
    barrel(k, [0.42, -0.4, 3.0], 1.1, 0.04);
    k.marker('wingtip', [5.4, 0.62, 1.9]);
    light(k, side, [5.42, 0.64, 2.05]);
  });
  return k;
}

export function buildNarval() {
  const k = new Kit({ sliceLength: 1.5 });
  body(k, 'fuselage', [
    { z: 4.2, w: 0.3, h: 0.42, y: -0.05 },
    { z: 3.6, w: 0.72, h: 0.8, y: 0 },
    { z: 2.0, w: 1.12, h: 1.12, y: 0.06 },
    { z: -0.5, w: 1.3, h: 1.22, y: 0.1 },
    { z: -3.0, w: 1.15, h: 1.05, y: 0.1 },
    { z: -4.6, w: 0.92, h: 0.86, y: 0.1 },
  ], 64, 7, { e: 2.6, bottom: 0.9 });
  dome(k, [0, 0.88, 1.7], [0.52, 0.44, 1.2]);
  k.add('secondary', superLoft([{ z: 4.6, w: 0.24, h: 0.24 }, { z: 4.2, w: 0.36, h: 0.36 }, { z: -1.5, w: 0.4, h: 0.4 }, { z: -2.1, w: 0.2, h: 0.2 }].map((s) => ({ ...s, y: -1.02, e: 2 })), { segments: 32 }), undefined, keep);
  k.add('metal', lathe([[0.09, 3.9], [0.11, 3.88], [0.17, 0.2], [0.2, 0]].reverse(), 28), T([0, -1.02, 4.5]), plain);
  for (const z of [5.1, 5.7, 6.3, 6.9]) k.add('dark', torus(0.19, 0.05, 10, 28), T([0, -1.02, z]), plain);
  k.add('accent', cylinder(0.17, 0.17, 0.35, 24), T([0, -1.02, 8.1]), plain);
  k.marker('muzzle', [0, -1.02, 8.5]);
  k.add('fin', liftSurface([{ x: 0, y: 1.0, z: -0.6, chord: 3.4, t: 0.09 }, { x: 0, y: 3.0, z: -3.0, chord: 1.5, t: 0.07 }], { vertical: true }), undefined, { uv: 'keep', slices: 3 });
  k.add('accent', box(0.12, 0.2, 1.1), T([0, 2.9, -3.7]), plain);
  k.add('strobe', sphere(0.06, 10, 8), T([0, 3.05, -3.6]), plain);
  exhaust(k, [0, 0.62, -4.55], 0.4, 0.7);
  k.marker('drop', [0, -1.7, -0.5]);
  k.mirror((side) => {
    k.add('wing', liftSurface([
      { x: 1.0, y: -0.1, z: 0.9, chord: 3.6, t: 0.1 },
      { x: 3.0, y: -0.55, z: -0.6, chord: 2.3, t: 0.08 },
      { x: 4.4, y: -0.9, z: -1.8, chord: 1.2, t: 0.07 },
    ]), undefined, { uv: 'keep', slices: 4 });
    k.add('secondary', roundedBox(0.3, 1.0, 2.6, 0.12), T([1.28, 0.1, 0.6]));
    k.add('dark', box(0.05, 0.7, 0.08), T([1.45, 0.1, 1.5]), plain);
    for (const z of [0.9, 0.5, 0.1]) k.add('dark', box(0.05, 0.6, 0.1), T([1.45, 0.1, z]), plain);
    k.add('accent', box(1.2, 0.04, 0.3), T([2.8, -0.38, -1.3], [0, 0.65, -0.24]), plain);
    exhaust(k, [0.48, -0.22, -4.55], 0.4, 0.7);
    k.marker('wingtip', [4.4, -0.9, -2.9]);
    light(k, side, [4.42, -0.86, -2.3]);
  });
  return k;
}

export function buildJez() {
  const k = new Kit({ sliceLength: 1.3 });
  body(k, 'fuselage', [
    { z: 3.0, w: 0.5, h: 0.42, y: -0.05 },
    { z: 2.6, w: 0.98, h: 0.86, y: 0 },
    { z: 1.4, w: 1.36, h: 1.18, y: 0.06 },
    { z: -0.2, w: 1.46, h: 1.26, y: 0.08 },
    { z: -1.8, w: 1.24, h: 1.08, y: 0.06 },
    { z: -3.0, w: 0.9, h: 0.82, y: 0.04 },
  ], 64, 6, { e: 2.5, bottom: 0.9 });
  dome(k, [0, 0.92, 0.9], [0.66, 0.56, 1.05]);
  k.add('nacelle', lathe([[1.98, -2.1], [2.06, -2.2], [2.2, -3.2], [2.1, -3.95], [2.02, -3.9], [1.96, -3.2], [1.98, -2.1]].reverse(), 72), undefined, { hit: true });
  k.add('accent', torus(2.17, 0.05, 8, 80), T([0, 0, -2.5]), plain);
  for (let i = 0; i < 6; i++) {
    const a = (i * PI) / 3 + PI / 6;
    k.add('secondary', roundedBox(0.12, 1.15, 0.9, 0.04), T([Math.cos(a) * 1.45, Math.sin(a) * 1.45, -2.8], [0, 0, a - PI / 2]), plain);
  }
  k.add('secondary', roundedBox(0.7, 0.16, 1.6, 0.06), T([0, 1.3, -1.1]), plain);
  k.add('strobe', sphere(0.06, 10, 8), T([0, 1.42, -1.6]), plain);
  k.add('metal', cylinder(0.012, 0.02, 1.0, 8, 'y'), T([0.25, 1.85, -1.3]), plain);
  k.marker('drop', [0, -1.6, -0.5]);
  k.mirror((side) => {
    k.add('wing', liftSurface([
      { x: 1.1, y: 0, z: 1.3, chord: 2.6, t: 0.16 },
      { x: 3.0, y: -0.1, z: 0.9, chord: 1.9, t: 0.14 },
    ]), undefined, { uv: 'keep', slices: 2 });
    k.add('secondary', roundedBox(0.36, 0.62, 2.0, 0.14), T([3.1, -0.1, 0.0]));
    for (const [x, y] of [[1.9, -0.36], [2.5, -0.38], [3.1, 0.12], [3.1, -0.32]]) barrel(k, [x, y, 0.95], x > 3 ? 1.1 : 0.85, 0.065);
    k.add('accent', box(0.38, 0.05, 1.3), T([3.1, 0.23, 0.0]), plain);
    for (const z of [1.9, 1.5, 1.1]) k.add('dark', box(0.05, 0.3, 0.22), T([1.34, 0.35, z]), plain);
    exhaust(k, [0.46, 0.04, -3.0], 0.42, 0.65);
    k.marker('wingtip', [3.3, -0.1, -0.95]);
    light(k, side, [3.3, 0.1, 0.5]);
  });
  return k;
}

export const SPECIAL_BUILDERS = { raza: buildRaza, konjic: buildKonjic, narval: buildNarval, jez: buildJez };
