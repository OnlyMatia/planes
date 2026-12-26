import { box, cylinder, extrude, Kit, lathe, liftSurface, nozzle, roundedBox, sphere, superLoft, T, torus } from './kit.mjs';

const PI = Math.PI;

function canopy(k, pos, scale, frameScale = 1) {
  k.add('glass', sphere(1, 48, 24, PI * 2, PI / 2), T(pos, [0, 0, 0], scale), { hit: false });
  const [sx, sy, sz] = scale;
  k.add('dark', torus(1, 0.028 * frameScale, 8, 64), T(pos, [PI / 2, 0, 0], [sx * 1.01, sz * 1.01, 1 / Math.max(sx, sz)]), { hit: false });
  k.add('dark', torus(1, 0.024 * frameScale, 8, 40, PI), T(pos, [0, PI / 2, 0], [sz * 1.005, sy * 1.005, 1]), { hit: false });
  for (const f of [-0.35, 0.3]) {
    const r = Math.sqrt(1 - f * f);
    k.add('dark', torus(1, 0.022 * frameScale, 8, 32, PI), T([pos[0], pos[1], pos[2] + f * sz], [0, 0, 0], [sx * r * 1.01, sy * r * 1.01, 1]), { hit: false });
  }
}

function gun(k, pos, length, radius, { muzzle = true, housing = null } = {}) {
  const [x, y, z] = pos;
  if (housing) k.add('secondary', roundedBox(housing[0], housing[1], housing[2], Math.min(housing[0], housing[1]) * 0.3), T([x, y, z - housing[2] * 0.3]));
  k.add('metal', cylinder(radius, radius, length, 20), T([x, y, z + length / 2]), { hit: false });
  k.add('dark', cylinder(radius * 1.6, radius * 1.6, length * 0.18, 20), T([x, y, z + length * 0.92]), { hit: false });
  k.add('dark', torus(radius * 1.3, radius * 0.35, 8, 20), T([x, y, z + length * 0.55]), { hit: false });
  if (muzzle) k.marker('muzzle', [x, y, z + length + 0.08]);
}

function engineBell(k, pos, radius, length, { flare = 1.15, marker = true, cone = true } = {}) {
  const [x, y, z] = pos;
  k.add('dark', nozzle(radius, length, { flare }), T(pos), { hit: false });
  k.add('engine', cylinder(radius * 0.86, radius * 0.86, 0.02, 32), T([x, y, z - length * 0.15]), { hit: false });
  if (cone) k.add('metal', lathe([[0, 0], [radius * 0.32, radius * 0.1], [radius * 0.36, radius * 0.4], [0, radius * 1.2]], 24), T([x, y, z - length * 0.12], [PI, 0, 0]), { hit: false });
  if (marker) k.marker('engine', [x, y, z - length - 0.25]);
}

function missile(k, pos, length = 1.8, radius = 0.09) {
  const [x, y, z] = pos;
  k.add('secondary', superLoft(
    [
      { z: z + length / 2 + radius * 2.4, w: 0.004, h: 0.004 },
      { z: z + length / 2 + radius * 1.2, w: radius * 0.7, h: radius * 0.7 },
      { z: z + length / 2, w: radius, h: radius },
      { z: z - length / 2, w: radius, h: radius },
    ].map((s) => ({ ...s, x, y, e: 2 })),
    { segments: 20 },
  ), undefined, { uv: 'keep', hit: false });
  k.add('accent', cylinder(radius * 1.03, radius * 1.03, length * 0.08, 20), T([x, y, z + length * 0.28]), { hit: false });
  for (let i = 0; i < 4; i++) {
    const a = PI / 4 + (i * PI) / 2;
    k.add('dark', box(0.012, radius * 2.2, length * 0.18), T([x + Math.cos(a) * radius * 1.4, y + Math.sin(a) * radius * 1.4, z - length * 0.4], [0, 0, a - PI / 2]), { hit: false });
  }
}

function navLight(k, side, pos, r = 0.06) {
  k.add(side === 1 ? 'navLeft' : 'navRight', sphere(r, 12, 8), T(pos), { hit: false });
}

function vents(k, x, y, z0, count, gap, size = [0.03, 0.12, 0.3]) {
  for (let i = 0; i < count; i++) k.add('dark', box(...size), T([x, y, z0 - i * gap]), { hit: false });
}

export function buildFighter() {
  const k = new Kit();
  k.add(
    'fuselage',
    superLoft(
      [
        { z: 5.35, w: 0.02, h: 0.02, y: 0.02 },
        { z: 5.05, w: 0.16, h: 0.13, y: 0.02 },
        { z: 4.45, w: 0.36, h: 0.28, y: 0.05 },
        { z: 3.5, w: 0.56, h: 0.42, y: 0.08 },
        { z: 2.3, w: 0.74, h: 0.53, y: 0.1, e: 2.7 },
        { z: 1.0, w: 0.92, h: 0.58, y: 0.09, e: 3 },
        { z: -0.6, w: 1.04, h: 0.6, y: 0.07, e: 3.1 },
        { z: -2.3, w: 1.0, h: 0.57, y: 0.05, e: 3.1 },
        { z: -3.6, w: 0.9, h: 0.5, y: 0.04, e: 3 },
        { z: -4.35, w: 0.84, h: 0.45, y: 0.04, e: 3 },
      ].map((s) => ({ e: 2.4, bottom: 0.72, ...s })),
      { segments: 64 },
    ),
    undefined,
    { uv: 'keep', slices: 8 },
  );
  canopy(k, [0, 0.5, 2.05], [0.42, 0.4, 1.3]);
  k.add('secondary', roundedBox(0.38, 0.22, 3.4, 0.08), T([0, 0.6, -1.7]));
  k.add('accent', box(0.1, 0.02, 3.1), T([0, 0.72, -1.7]), { hit: false });
  k.add('metal', cylinder(0.012, 0.018, 0.8, 8), T([0, 0.95, -2.9], [-1.1, 0, 0]), { hit: false });
  k.add('strobe', sphere(0.05, 10, 8), T([0, 0.73, -3.4]), { hit: false });
  k.add('metal', cylinder(0.018, 0.025, 0.75, 10), T([0, 0.04, 5.65]), { hit: false });
  k.add('dark', sphere(0.15, 20, 12), T([0, -0.33, 3.7], [0, 0, 0], [1, 0.6, 1.4]), { hit: false });
  k.add('dark', roundedBox(0.7, 0.08, 1.8, 0.03), T([0, -0.4, 0.2]), { hit: false });
  k.add('dark', box(1.4, 0.75, 0.05), T([0, 0.05, -4.36]), { hit: false });
  k.marker('drop', [0, -0.85, -1]);

  k.mirror((side) => {
    k.add(
      'wing',
      liftSurface([
        { x: 0.75, y: -0.04, z: 1.3, chord: 4.7, t: 0.065 },
        { x: 2.2, y: -0.12, z: -0.25, chord: 3.05, t: 0.055 },
        { x: 4.55, y: -0.24, z: -1.55, chord: 1.55, t: 0.05 },
      ]),
      undefined,
      { uv: 'keep', slices: 5 },
    );
    k.add(
      'secondary',
      liftSurface([
        { x: 2.45, y: -0.14, z: -3.32, chord: 0.55, t: 0.06 },
        { x: 4.4, y: -0.24, z: -3.12, chord: 0.48, t: 0.06 },
      ]),
      undefined,
      { uv: 'keep', hit: false },
    );
    k.add('accent', box(1.3, 0.025, 0.18), T([3.1, -0.08, -1.2], [0, -0.62, 0]), { hit: false });
    k.add('accent', box(0.9, 0.025, 0.14), T([3.35, -0.09, -1.55], [0, -0.62, 0]), { hit: false });
    k.add('secondary', superLoft(
      [
        { z: 0.75, w: 0.02, h: 0.02 },
        { z: 0.45, w: 0.12, h: 0.12 },
        { z: 0.1, w: 0.15, h: 0.15 },
        { z: -2.8, w: 0.15, h: 0.15 },
        { z: -3.1, w: 0.11, h: 0.11 },
      ].map((s) => ({ ...s, x: 4.72, y: -0.24, e: 2 })),
      { segments: 24 },
    ), undefined, { uv: 'keep', slices: 3 });
    gun(k, [4.72, -0.24, 0.6], 1.35, 0.045);
    navLight(k, side, [4.72, -0.05, -1.6]);
    k.marker('wingtip', [4.86, -0.24, -2.45]);
    k.add('dark', roundedBox(0.09, 0.24, 1.1, 0.03), T([2.7, -0.3, -1.1]), { hit: false });
    missile(k, [2.7, -0.52, -1.0], 1.9, 0.095);
    k.add('dark', roundedBox(0.5, 0.52, 1.5, 0.12), T([0.98, 0.0, 0.85]));
    k.add('dark', box(0.32, 0.36, 0.04), T([0.98, 0.0, 1.62]), { hit: false });
    k.add('secondary', box(0.04, 0.44, 1.2), T([1.24, 0.0, 0.85]), { hit: false });
    vents(k, 1.06, 0.22, -1.1, 4, 0.32);
    k.within(T([0.56, 0.48, -2.35], [0, 0, -0.36]), () => {
      k.add(
        'fin',
        liftSurface(
          [
            { x: 0, y: 0, z: -1.2, chord: 2.5, t: 0.08 },
            { x: 0, y: 1.75, z: -2.85, chord: 1.05, t: 0.06 },
          ],
          { vertical: true },
        ),
        undefined,
        { uv: 'keep', slices: 3 },
      );
      k.add('accent', box(0.07, 0.12, 0.8), T([0, 1.68, -3.2]), { hit: false });
      k.add('secondary', box(0.07, 0.7, 0.35), T([0, 0.8, -3.6], [0.38, 0, 0]), { hit: false });
    });
    k.within(T([0.48, -0.32, -2.7], [0, 0, PI + 0.55]), () => {
      k.add('fin', liftSurface([{ x: 0, y: 0, z: -0.4, chord: 1.6, t: 0.08 }, { x: 0, y: 0.55, z: -1.2, chord: 0.7, t: 0.06 }], { vertical: true }), undefined, { uv: 'keep' });
    });
    engineBell(k, [0.44, 0.04, -4.3], 0.33, 0.75);
    k.add('metal', torus(0.4, 0.035, 10, 40), T([0.44, 0.04, -4.32]), { hit: false });
    k.add('dark', box(0.06, 0.08, 0.22), T([0.4, 0.24, 4.1]), { hit: false });
    k.add('dark', box(0.06, 0.08, 0.22), T([0.44, -0.04, 3.95]), { hit: false });
  });
  return k;
}

export function buildInterceptor() {
  const k = new Kit({ sliceLength: 1.2 });
  k.add(
    'fuselage',
    superLoft(
      [
        { z: 6.1, w: 0.015, h: 0.015 },
        { z: 5.6, w: 0.12, h: 0.11, y: 0.0 },
        { z: 4.6, w: 0.28, h: 0.26, y: 0.02 },
        { z: 3.2, w: 0.42, h: 0.39, y: 0.04 },
        { z: 1.6, w: 0.49, h: 0.46, y: 0.05 },
        { z: 0, w: 0.5, h: 0.47, y: 0.04 },
        { z: -1.5, w: 0.54, h: 0.5, y: 0.03 },
        { z: -2.5, w: 0.63, h: 0.57, y: 0.02 },
        { z: -3.5, w: 0.65, h: 0.58, y: 0.02 },
        { z: -4.1, w: 0.6, h: 0.54, y: 0.02 },
      ].map((s) => ({ e: 2.25, bottom: 0.85, ...s })),
      { segments: 56 },
    ),
    undefined,
    { uv: 'keep', slices: 9 },
  );
  canopy(k, [0, 0.36, 2.25], [0.3, 0.33, 1.45], 0.8);
  k.add('dark', roundedBox(0.52, 0.22, 1.1, 0.08), T([0, -0.38, 1.4]));
  k.add('dark', box(0.4, 0.14, 0.04), T([0, -0.38, 1.96]), { hit: false });
  k.add('accent', box(0.07, 0.02, 3.0), T([0, 0.51, -0.6]), { hit: false });
  k.add('metal', cylinder(0.014, 0.02, 0.75, 10), T([0, 0, 6.45]), { hit: false });
  k.add('strobe', sphere(0.04, 10, 8), T([0, 0.6, -2.6]), { hit: false });
  k.add('metal', torus(0.66, 0.05, 12, 48), T([0, 0.02, -4.05]), { hit: false });
  engineBell(k, [0, 0.02, -4.05], 0.5, 1.0, { flare: 1.12 });
  k.add('nacelle', cylinder(0.62, 0.62, 0.35, 48), T([0, 0.02, -3.85]), { hit: false });
  k.within(T([0, 0.45, -1.6]), () => {
    k.add('fin', liftSurface([{ x: 0, y: 0, z: 0, chord: 2.3, t: 0.07 }, { x: 0, y: 1.05, z: -1.55, chord: 0.85, t: 0.06 }], { vertical: true }), undefined, { uv: 'keep', slices: 2 });
    k.add('accent', box(0.065, 0.1, 0.6), T([0, 1.0, -1.95]), { hit: false });
  });
  k.marker('drop', [0, -0.6, -1]);

  k.mirror((side) => {
    k.add(
      'wing',
      liftSurface([
        { x: 0.42, y: -0.06, z: 0.9, chord: 3.5, t: 0.055 },
        { x: 3.3, y: -0.44, z: -1.55, chord: 1.15, t: 0.045 },
      ]),
      undefined,
      { uv: 'keep', slices: 3 },
    );
    k.add('accent', box(2.2, 0.022, 0.14), T([1.86, -0.17, -0.7], [0, 0.7, -0.13]), { hit: false });
    k.within(T([3.32, -0.44, -1.6], [0, 0, PI - 0.25]), () => {
      k.add('fin', liftSurface([{ x: 0, y: 0, z: 0.15, chord: 1.15, t: 0.06 }, { x: 0, y: 0.5, z: -0.2, chord: 0.6, t: 0.05 }], { vertical: true }), undefined, { uv: 'keep' });
    });
    navLight(k, side, [3.34, -0.36, -1.7], 0.05);
    k.marker('wingtip', [3.36, -0.46, -2.3]);
    k.add(
      'wing',
      liftSurface([
        { x: 0.26, y: 0.08, z: 4.1, chord: 0.95, t: 0.06 },
        { x: 1.2, y: 0.02, z: 3.6, chord: 0.42, t: 0.05 },
      ]),
      undefined,
      { uv: 'keep' },
    );
    k.add('nacelle', superLoft(
      [
        { z: -1.0, w: 0.02, h: 0.02 },
        { z: -1.35, w: 0.14, h: 0.14 },
        { z: -3.6, w: 0.15, h: 0.15 },
      ].map((s) => ({ ...s, x: 0.42, y: 0.42, e: 2 })),
      { segments: 24, capEnd: true },
    ), undefined, { uv: 'keep' });
    engineBell(k, [0.42, 0.42, -3.6], 0.13, 0.32, { cone: false });
    gun(k, [0.55, -0.15, 1.4], 1.5, 0.045, { housing: [0.16, 0.2, 1.2] });
    k.within(T([0.38, -0.38, -2.9], [0, 0, PI + 0.6]), () => {
      k.add('fin', liftSurface([{ x: 0, y: 0, z: 0, chord: 1.5, t: 0.07 }, { x: 0, y: 0.7, z: -0.75, chord: 0.7, t: 0.05 }], { vertical: true }), undefined, { uv: 'keep' });
    });
    vents(k, 0.5, 0.18, 0.4, 5, 0.25, [0.025, 0.1, 0.18]);
  });
  return k;
}

export function buildGunship() {
  const k = new Kit({ sliceLength: 1.6 });
  k.add(
    'fuselage',
    superLoft(
      [
        { z: 7.9, w: 0.5, h: 0.28, y: -0.15, e: 3 },
        { z: 7.4, w: 1.35, h: 0.62, y: -0.05 },
        { z: 6.0, w: 2.25, h: 0.98, y: 0.02 },
        { z: 3.8, w: 2.7, h: 1.18, y: 0.08 },
        { z: -1.0, w: 2.82, h: 1.24, y: 0.1 },
        { z: -4.6, w: 2.72, h: 1.2, y: 0.1 },
        { z: -6.1, w: 2.45, h: 1.06, y: 0.08 },
        { z: -6.75, w: 2.25, h: 0.96, y: 0.08 },
      ].map((s) => ({ e: 4.2, bottom: 0.82, ...s })),
      { segments: 72 },
    ),
    undefined,
    { uv: 'keep', slices: 10 },
  );
  for (const [z, len] of [[2.4, 2.6], [-0.7, 2.8], [-3.9, 2.6]]) {
    k.add('secondary', roundedBox(3.7, 0.16, len, 0.07), T([0, 1.31, z]));
    k.add('dark', box(3.0, 0.03, 0.06), T([0, 1.4, z + len / 2 - 0.2]), { hit: false });
  }
  k.add('secondary', roundedBox(1.9, 0.8, 2.7, 0.22), T([0, 1.55, 4.55]));
  k.add('glass', box(1.55, 0.38, 0.05), T([0, 1.62, 5.86], [-0.62, 0, 0]), { hit: false });
  k.add('dark', box(1.62, 0.06, 0.06), T([0, 1.84, 5.74], [-0.62, 0, 0]), { hit: false });
  k.add('accent', box(1.3, 0.025, 2.1), T([0, 1.96, 4.35]), { hit: false });
  k.add('dark', box(4.6, 1.4, 0.06), T([0, 0.15, -6.78]), { hit: false });
  k.add('strobe', sphere(0.08, 10, 8), T([0, 2.0, 3.5]), { hit: false });
  k.add('secondary', sphere(0.6, 28, 14), T([0, 1.6, -5.4], [-0.5, 0, 0], [1, 0.22, 1]), { hit: false });
  k.add('metal', cylinder(0.03, 0.03, 1.1, 8, 'y'), T([0, 1.95, -5.45]), { hit: false });
  k.marker('drop', [0, -1.5, -2]);

  for (const [z, fire] of [[0.8, true], [-3.1, false]]) {
    k.add('secondary', cylinder(0.85, 0.95, 0.35, 40, 'y'), T([0, 1.55, z]));
    k.add('dark', roundedBox(1.2, 0.55, 1.4, 0.14), T([0, 1.95, z + 0.1]));
    k.add('accent', box(0.9, 0.02, 0.5), T([0, 2.23, z - 0.25]), { hit: false });
    for (const s of [1, -1]) {
      k.add('metal', cylinder(0.08, 0.08, 1.9, 16), T([s * 0.28, 1.98, z + 1.6]), { hit: false });
      k.add('dark', cylinder(0.12, 0.12, 0.3, 16), T([s * 0.28, 1.98, z + 2.45]), { hit: false });
      if (fire) k.marker('muzzle', [s * 0.28, 1.98, z + 2.65]);
    }
  }

  k.mirror((side) => {
    k.add(
      'wing',
      liftSurface([
        { x: 2.4, y: -0.05, z: 1.9, chord: 3.6, t: 0.13 },
        { x: 4.3, y: -0.1, z: 1.4, chord: 2.9, t: 0.12 },
      ]),
      undefined,
      { uv: 'keep', slices: 2 },
    );
    k.add(
      'nacelle',
      superLoft(
        [
          { z: 3.3, w: 0.62, h: 0.62 },
          { z: 3.0, w: 0.82, h: 0.82 },
          { z: 1.8, w: 0.9, h: 0.9 },
          { z: -2.0, w: 0.9, h: 0.9 },
          { z: -2.9, w: 0.76, h: 0.76 },
        ].map((s) => ({ ...s, x: 4.3, y: -0.1, e: 2.15 })),
        { segments: 48 },
      ),
      undefined,
      { uv: 'keep', slices: 4 },
    );
    k.add('dark', cylinder(0.55, 0.55, 0.05, 40), T([4.3, -0.1, 3.31]), { hit: false });
    k.add('metal', lathe([[0, 0], [0.3, 0.1], [0.32, 0.4], [0, 0.6]], 24), T([4.3, -0.1, 2.95]), { hit: false });
    k.add('metal', torus(0.7, 0.07, 12, 48), T([4.3, -0.1, 3.3]), { hit: false });
    for (const z of [1.2, -0.2, -1.6]) k.add('dark', torus(0.905, 0.025, 6, 48), T([4.3, -0.1, z]), { hit: false });
    engineBell(k, [4.3, -0.1, -2.85], 0.66, 1.0);
    navLight(k, side, [4.3, 0.84, 1.5], 0.09);
    k.marker('wingtip', [5.18, -0.1, -2.2]);
    k.add('dark', roundedBox(0.28, 1.5, 9.4, 0.08), T([2.82, -0.05, -0.6]));
    for (const z of [3.2, 1.0, -1.2, -3.4]) k.add('secondary', box(0.06, 0.9, 1.8), T([2.97, 0.0, z]), { hit: false });
    k.add('accent', box(0.22, 0.04, 7.0), T([2.3, 1.3, -1.0]), { hit: false });
    engineBell(k, [1.15, 0.25, -6.75], 0.48, 0.75);
    gun(k, [0.95, -0.82, 6.6], 2.3, 0.13, { housing: [0.55, 0.5, 1.8] });
    k.add('dark', roundedBox(0.55, 0.4, 0.9, 0.1), T([1.6, 1.4, -5.2]), { hit: false });
    vents(k, 2.86, 0.55, 5.2, 4, 0.35, [0.04, 0.2, 0.26]);
  });
  return k;
}

export function buildBomber() {
  const k = new Kit({ sliceLength: 1.5 });
  k.add(
    'fuselage',
    superLoft(
      [
        { z: 5.9, w: 0.12, h: 0.12, y: -0.08 },
        { z: 5.45, w: 0.52, h: 0.47, y: -0.02 },
        { z: 4.3, w: 0.92, h: 0.82, y: 0.04 },
        { z: 2.6, w: 1.12, h: 0.98, y: 0.05 },
        { z: -1.0, w: 1.16, h: 1.02, y: 0.05 },
        { z: -3.6, w: 0.96, h: 0.82, y: 0.12 },
        { z: -5.0, w: 0.6, h: 0.56, y: 0.2 },
        { z: -5.65, w: 0.38, h: 0.36, y: 0.22 },
      ].map((s) => ({ e: 2.5, bottom: 0.88, ...s })),
      { segments: 64 },
    ),
    undefined,
    { uv: 'keep', slices: 8 },
  );
  k.add('glass', sphere(0.46, 32, 16), T([0, -0.14, 5.35], [0, 0, 0], [1, 0.85, 1.05]), { hit: false });
  for (const a of [-0.5, 0, 0.5]) k.add('dark', torus(0.47, 0.02, 6, 32, PI), T([0, -0.14, 5.35], [0, PI / 2 + a, 0], [1, 0.86, 1.06]), { hit: false });
  canopy(k, [0, 0.82, 3.25], [0.56, 0.46, 1.3]);
  k.add('glass', sphere(0.36, 28, 14, PI * 2, PI / 2), T([0, 1.03, -1.7]), { hit: false });
  k.add('dark', torus(0.37, 0.04, 8, 32), T([0, 1.03, -1.7], [PI / 2, 0, 0]), { hit: false });
  for (const s of [1, -1]) k.add('metal', cylinder(0.04, 0.04, 1.1, 10), T([s * 0.12, 1.18, -2.3]), { hit: false });
  k.add('dark', roundedBox(1.32, 0.16, 4.0, 0.05), T([0, -0.97, -0.4]));
  k.add('accent', box(0.03, 0.02, 3.8), T([0, -1.06, -0.4]), { hit: false });
  for (const z of [1.2, -0.4, -2.0]) k.add('secondary', box(1.25, 0.02, 0.04), T([0, -1.06, z]), { hit: false });
  k.add('accent', box(0.12, 0.03, 3.4), T([0, 1.05, 0.6]), { hit: false });
  k.add('strobe', sphere(0.06, 10, 8), T([0, 1.03, -3.1]), { hit: false });
  k.add('dark', cylinder(0.3, 0.3, 0.05, 32), T([0, 0.22, -5.67]), { hit: false });
  k.add(
    'wing',
    liftSurface([
      { x: -1.95, y: 0.6, z: -3.7, chord: 1.2, t: 0.08 },
      { x: 1.95, y: 0.6, z: -3.7, chord: 1.2, t: 0.08 },
    ]),
    undefined,
    { uv: 'keep', slices: 3 },
  );
  k.marker('drop', [0, -1.45, -0.5]);

  k.mirror((side) => {
    k.add(
      'wing',
      liftSurface([
        { x: 0.95, y: 0.58, z: 1.45, chord: 3.1, t: 0.12 },
        { x: 3.6, y: 0.7, z: 0.95, chord: 2.35, t: 0.105 },
        { x: 6.05, y: 0.84, z: 0.4, chord: 1.45, t: 0.09 },
      ]),
      undefined,
      { uv: 'keep', slices: 5 },
    );
    k.add('secondary', liftSurface([{ x: 3.8, y: 0.66, z: -1.42, chord: 0.5, t: 0.08 }, { x: 5.8, y: 0.8, z: -1.05, chord: 0.42, t: 0.08 }]), undefined, { uv: 'keep', hit: false });
    k.add('accent', box(0.9, 0.03, 0.5), T([5.2, 0.86, -0.1], [0, -0.17, 0.06]), { hit: false });
    navLight(k, side, [6.08, 0.88, -0.35], 0.07);
    k.marker('wingtip', [6.1, 0.84, -0.75]);
    k.add(
      'nacelle',
      superLoft(
        [
          { z: 2.75, w: 0.4, h: 0.4 },
          { z: 2.5, w: 0.56, h: 0.56 },
          { z: 1.5, w: 0.62, h: 0.62 },
          { z: -1.6, w: 0.6, h: 0.6 },
          { z: -2.3, w: 0.5, h: 0.5 },
        ].map((s) => ({ ...s, x: 2.75, y: 0.12, e: 2.15 })),
        { segments: 44 },
      ),
      undefined,
      { uv: 'keep', slices: 4 },
    );
    k.add('dark', cylinder(0.38, 0.38, 0.05, 32), T([2.75, 0.12, 2.76]), { hit: false });
    k.add('metal', torus(0.48, 0.05, 10, 40), T([2.75, 0.12, 2.74]), { hit: false });
    k.add('secondary', roundedBox(0.2, 0.5, 2.2, 0.06), T([2.75, 0.55, 0.4]), { hit: false });
    for (const z of [1.0, -0.6]) k.add('dark', torus(0.615, 0.02, 6, 40), T([2.75, 0.12, z]), { hit: false });
    engineBell(k, [2.75, 0.12, -2.25], 0.44, 0.75);
    k.within(T([1.95, 0.6, -3.4]), () => {
      k.add('fin', liftSurface([{ x: 0, y: 0, z: 0.1, chord: 1.6, t: 0.08 }, { x: 0, y: 1.6, z: -0.6, chord: 0.9, t: 0.07 }], { vertical: true }), undefined, { uv: 'keep', slices: 2 });
      k.add('fin', liftSurface([{ x: 0, y: 0, z: 0.1, chord: 1.3, t: 0.08 }, { x: 0, y: -0.6, z: -0.2, chord: 0.8, t: 0.07 }].reverse(), { vertical: true }), undefined, { uv: 'keep' });
      k.add('accent', box(0.08, 0.12, 0.7), T([0, 1.55, -1.1]), { hit: false });
    });
    gun(k, [0.36, -0.42, 4.9], 1.05, 0.055, { housing: [0.2, 0.22, 0.8] });
    vents(k, 1.08, 0.3, 2.0, 5, 0.3, [0.04, 0.14, 0.2]);
    k.add('dark', roundedBox(0.25, 0.3, 1.0, 0.06), T([1.05, -0.3, 3.6]), { hit: false });
  });
  return k;
}

export const FIGHTER_BUILDERS = { fighter: buildFighter, interceptor: buildInterceptor, gunship: buildGunship, bomber: buildBomber };
