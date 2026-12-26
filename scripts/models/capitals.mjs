import { box, cylinder, Kit, lathe, nozzle, roundedBox, sphere, superLoft, T, THREE, torus } from './kit.mjs';

const PI = Math.PI;
const UNIT = new THREE.BoxGeometry(1, 1, 1);

function rng(seed) {
  let s = seed >>> 0;
  return (min = 0, max = 1) => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return min + (s / 4294967296) * (max - min);
  };
}

function boxCollider(min, max) {
  return [...min, ...max];
}

function ringColliders(x, radius, tube, out) {
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * PI * 2;
    const y = Math.sin(a) * radius;
    const z = Math.cos(a) * radius;
    const h = tube + radius * 0.27;
    out.push(boxCollider([x - tube, y - h, z - h], [x + tube, y + h, z + h]));
  }
}

function capitalKit() {
  const k = new Kit({ uvScale: 1 / 70, crease: 34 });
  k.minHit = Infinity;
  return k;
}

function engineCluster(k, x, centers, radius, length) {
  for (const [y, z] of centers) {
    k.within(T([x, y, z], [0, PI / 2, 0]), () => {
      k.add('dark', nozzle(radius, length, { flare: 1.18, segments: 48 }));
      k.add('glow', cylinder(radius * 0.88, radius * 0.88, 2, 48), T([0, 0, -length * 0.18]));
      k.add('secondary', lathe([[0, 0], [radius * 0.34, radius * 0.12], [radius * 0.38, radius * 0.5], [0, radius * 1.3]], 32), T([0, 0, -length * 0.14], [PI, 0, 0]));
      k.add('dark', torus(radius * 1.2, radius * 0.08, 12, 64), T([0, 0, -length * 0.98]));
    });
  }
}

function pickGreeble(rand) {
  const r = rand();
  return r < 0.45 ? 'hull' : r < 0.85 ? 'secondary' : 'dark';
}

function clustered(rand, count, region, emit) {
  let cx = 0;
  let cy = 0;
  let left = 0;
  for (let i = 0; i < count; i++) {
    if (left <= 0) {
      cx = rand(region[0], region[1]);
      cy = rand(region[2], region[3]);
      left = Math.floor(rand(5, 12));
    }
    left -= 1;
    emit(Math.min(region[1], Math.max(region[0], cx + rand(-70, 70))), Math.min(region[3], Math.max(region[2], cy + rand(-45, 45))), i);
  }
}

function greebleTop(k, rand, count, region, y) {
  const items = { hull: [], secondary: [], dark: [] };
  clustered(rand, count, region, (x, z) => {
    const h = rand(3, 16);
    const strip = rand() < 0.2;
    items[pickGreeble(rand)].push([x, y + h / 2, z, strip ? rand(90, 200) : rand(14, 60), strip ? rand(3, 6) : h, strip ? rand(6, 12) : rand(12, 45)]);
  });
  for (const [mat, list] of Object.entries(items)) {
    k.scatter(mat, UNIT, list.length, (p, q, s, i) => {
      const [x, yy, z, sx, sy, sz] = list[i];
      p.set(x, yy, z);
      s.set(sx, sy, sz);
    });
  }
}

function greebleSide(k, rand, count, region, z) {
  const dir = Math.sign(z);
  const items = { hull: [], secondary: [], dark: [] };
  clustered(rand, count, region, (x, y) => {
    const d = rand(3, 14);
    items[pickGreeble(rand)].push([x, y, z + (dir * d) / 2, rand(14, 80), rand(8, 36), d]);
  });
  for (const [mat, list] of Object.entries(items)) {
    k.scatter(mat, UNIT, list.length, (p, q, s, i) => {
      const [x, y, zz, sx, sy, sz] = list[i];
      p.set(x, y, zz);
      s.set(sx, sy, sz);
    });
  }
}

function windows(k, rand, count, place) {
  k.scatter('lights', UNIT, count, (p, q, s, i) => {
    place(p, i);
    s.set(7, 3.5, 3.5);
  });
}

function decorGun(k, x, y, z, scale = 1) {
  k.within(T([x, y, z], [0, 0, 0], scale), () => {
    k.add('secondary', cylinder(150, 170, 60, 48, 'y'), T([0, 30, 0]));
    k.add('dark', roundedBox(300, 110, 260, 30), T([20, 115, 0]));
    k.add('accent', box(200, 6, 30), T([20, 172, 0]));
    for (const s of [-1, 1]) {
      k.add('dark', cylinder(22, 26, 520, 24, 'x'), T([400, 120, s * 60]));
      k.add('secondary', cylinder(32, 32, 60, 24, 'x'), T([640, 120, s * 60]));
    }
  });
}

export function buildBastion() {
  const k = capitalKit();
  const rand = rng(7);
  const colliders = [];
  const spine = [];
  spine.push({ z: 3500, w: 70, h: 64 }, { z: 3420, w: 170, h: 150, e: 2.3 }, { z: 3150, w: 250, h: 225 }, { z: 2800, w: 292, h: 262 });
  for (let x = 2600; x > -2400; x -= 500) {
    spine.push({ z: x, w: 300, h: 270 }, { z: x - 470, w: 300, h: 270 }, { z: x - 480, w: 286, h: 258 }, { z: x - 492, w: 286, h: 258 });
  }
  spine.push({ z: -2420, w: 300, h: 270 }, { z: -2600, w: 330, h: 300 });
  k.within(T([0, 0, 0], [0, PI / 2, 0]), () => {
    k.add('hull', superLoft(spine.map((s) => ({ e: 3.2, bottom: 0.92, ...s })), { segments: 96, uvScale: 1 / 70 }), undefined, { uv: 'keep' });
    k.add('secondary', superLoft(
      [
        { z: 3200, w: 60, h: 30, y: 230 },
        { z: 3000, w: 110, h: 50, y: 250 },
        { z: -2400, w: 110, h: 50, y: 250 },
        { z: -2450, w: 70, h: 30, y: 250 },
      ].map((s) => ({ e: 3, ...s })),
      { segments: 40, uvScale: 1 / 70 },
    ), undefined, { uv: 'keep' });
    k.add('secondary', superLoft(
      [
        { z: 3000, w: 60, h: 30, y: -230 },
        { z: 2800, w: 120, h: 50, y: -240 },
        { z: -2400, w: 120, h: 50, y: -240 },
        { z: -2450, w: 70, h: 30, y: -240 },
      ].map((s) => ({ e: 3, ...s })),
      { segments: 40, uvScale: 1 / 70 },
    ), undefined, { uv: 'keep' });
  });
  k.add('accent', box(5200, 6, 30), T([300, 302, 0]));
  k.add('dark', cylinder(12, 30, 380, 24, 'x'), T([3640, 0, 0]));
  k.add('secondary', sphere(48, 24, 12), T([3470, 0, 0]));
  for (const [y, z] of [[160, 160], [-160, 160], [160, -160], [-160, -160]]) k.add('dark', cylinder(5, 9, 300, 10, 'x'), T([3420, y * 0.7, z * 0.7]));
  colliders.push(boxCollider([-2600, -300, -330], [3150, 300, 330]), boxCollider([3150, -230, -250], [3520, 230, 250]));

  for (const x of [-1700, -250, 1250]) {
    k.add('secondary', torus(780, 70, 24, 160), T([x, 0, 0], [0, PI / 2, 0]));
    k.add('dark', torus(780, 74, 6, 160, PI * 2), T([x, 0, 0], [0, PI / 2, 0], [1, 1, 0.35]));
    for (let s = 0; s < 6; s++) {
      const a = PI / 6 + (s * PI) / 3;
      k.within(T([x, 0, 0], [a, 0, 0]), () => {
        k.add('secondary', roundedBox(70, 450, 90, 18), T([0, 505, 0]));
        k.add('dark', box(40, 380, 100), T([0, 505, 0]));
      });
    }
    ringColliders(x, 780, 80, colliders);
    windows(k, rand, 520, (p) => {
      const a = rand(0, PI * 2);
      const r = 852;
      p.set(x + rand(-40, 40), Math.sin(a) * r, Math.cos(a) * r);
    });
  }

  for (const side of [1, -1]) {
    k.add('secondary', roundedBox(3000, 300, 270, 40), T([200, -10, side * 430]));
    k.add('hull', roundedBox(2800, 60, 300, 20), T([200, 150, side * 430]));
    k.add('accent', box(2700, 10, 8), T([200, 120, side * 568]));
    for (let i = 0; i < 6; i++) {
      const x = -1050 + i * 460;
      k.add('dark', box(320, 130, 12), T([x, -40, side * 566]));
      k.add('lights', box(300, 6, 4), T([x, 28, side * 571]));
      k.add('glow', box(290, 100, 4), T([x, -40, side * 561]));
    }
    greebleSide(k, rand, 200, [-1250, 1650, -150, 130], side * 566);
    greebleSide(k, rand, 160, [-2500, -1350, -200, 200], side * 300);
    greebleSide(k, rand, 160, [1750, 3000, -200, 200], side * 300);
    windows(k, rand, 900, (p) => p.set(rand(-1250, 1650), rand(70, 140), side * 572));
    windows(k, rand, 1100, (p) => p.set(rand(-2400, 3000), rand(-60, 120), side * 304));
    colliders.push(boxCollider([-1300, -160, side > 0 ? 290 : -570], [1700, 190, side > 0 ? 570 : -290]));
  }

  k.add('secondary', roundedBox(420, 200, 260, 30), T([550, 360, 0]));
  k.add('hull', roundedBox(320, 160, 220, 26), T([520, 530, 0]));
  k.add('secondary', roundedBox(220, 70, 420, 20), T([540, 640, 0]));
  k.add('lights', box(4, 18, 380), T([652, 645, 0]));
  k.add('accent', box(180, 6, 400), T([540, 677, 0]));
  for (const [x, z, h] of [[460, 60, 260], [500, -70, 200], [600, 0, 320]]) k.add('dark', cylinder(4, 7, h, 8, 'y'), T([x, 680 + h / 2, z]));
  k.add('secondary', sphere(36, 20, 12), T([430, 700, 0]));
  windows(k, rand, 260, (p) => {
    const face = rand() < 0.5 ? 1 : -1;
    p.set(rand(380, 700), rand(280, 600), face * rand(112, 132));
  });
  colliders.push(boxCollider([330, 260, -220], [770, 700, 220]));

  k.add('reactor', sphere(120, 48, 24), T([-900, 290, 0]));
  k.add('dark', torus(150, 14, 12, 64), T([-900, 330, 0], [PI / 2, 0, 0]));
  for (let i = 0; i < 4; i++) {
    const a = (i * PI) / 2 + PI / 4;
    k.add('dark', roundedBox(30, 90, 30, 8), T([-900 + Math.cos(a) * 140, 330, Math.sin(a) * 140]));
  }
  colliders.push(boxCollider([-1060, 250, -160], [-740, 450, 160]));

  k.add('secondary', roundedBox(520, 780, 880, 60), T([-2850, 0, 0]));
  k.add('hull', roundedBox(460, 60, 920, 20), T([-2850, 400, 0]));
  for (const y of [-1, 1]) for (let i = 0; i < 5; i++) k.add('dark', box(380, 160, 8), T([-2800, y * 470, -300 + i * 150]));
  engineCluster(k, -3110, [[200, -280], [200, 0], [200, 280], [-200, -280], [-200, 0], [-200, 280]], 120, 260);
  colliders.push(boxCollider([-3120, -420, -460], [-2580, 560, 460]), boxCollider([-3420, -340, -420], [-3110, 340, 420]));

  greebleTop(k, rand, 750, [-2500, 3000, -170, 170], 266);
  greebleTop(k, rand, 350, [-2500, 3000, -170, 170], -262);
  greebleTop(k, rand, 160, [-3080, -2620, -400, 400], 390);
  windows(k, rand, 500, (p) => p.set(rand(-2400, 3000), 272, rand(-120, 120) > 0 ? rand(140, 200) : -rand(140, 200)));
  windows(k, rand, 200, (p) => p.set(rand(-3090, -2620), rand(-350, 350), (rand() < 0.5 ? 1 : -1) * 442));

  return {
    kit: k,
    info: {
      turretMounts: [
        [[2300, 272, 0], [0, 1, 0]],
        [[1700, 272, 0], [0, 1, 0]],
        [[150, 272, 0], [0, 1, 0]],
        [[-1350, 272, 0], [0, 1, 0]],
        [[1030, 0, 568], [0, 0, 1]],
        [[-820, 0, 568], [0, 0, 1]],
        [[1030, 0, -568], [0, 0, -1]],
        [[-820, 0, -568], [0, 0, -1]],
      ],
      weakPoint: [-900, 380, 0],
      colliders,
      spawn: [500, 1150, 1500],
    },
  };
}

export function buildKolos() {
  const k = capitalKit();
  const rand = rng(11);
  const colliders = [];
  const hull = [
    { z: 3200, w: 300, h: 120, y: -30, e: 4 },
    { z: 3120, w: 470, h: 200, y: -15 },
    { z: 2900, w: 620, h: 280, y: 0 },
    { z: 2500, w: 690, h: 310, y: 0 },
  ];
  for (let x = 2200; x > -2000; x -= 700) hull.push({ z: x, w: 720, h: 320 }, { z: x - 660, w: 720, h: 320 }, { z: x - 672, w: 700, h: 306 }, { z: x - 688, w: 700, h: 306 });
  hull.push({ z: -2100, w: 720, h: 320 }, { z: -2380, w: 660, h: 300 }, { z: -2440, w: 620, h: 280 });
  k.within(T([0, 0, 0], [0, PI / 2, 0]), () => {
    k.add('hull', superLoft(hull.map((s) => ({ e: 6, bottom: 0.8, ...s })), { segments: 112, uvScale: 1 / 70 }), undefined, { uv: 'keep' });
  });
  colliders.push(boxCollider([-2450, -270, -740], [3120, 330, 740]), boxCollider([3120, -170, -500], [3220, 110, 500]));

  for (const side of [1, -1]) {
    k.add('secondary', roundedBox(4600, 230, 60, 22), T([200, 0, side * 728]));
    k.add('accent', box(4400, 10, 10), T([200, 128, side * 760]));
    for (let i = 0; i < 9; i++) k.add('dark', box(30, 200, 70), T([-2000 + i * 520, 0, side * 740]));
    windows(k, rand, 1600, (p) => p.set(rand(-2200, 2600), rand(-90, 100), side * 760));
    greebleSide(k, rand, 300, [-2300, 2800, -230, 110], side * 724);
    for (let i = 0; i < 4; i++) {
      k.add('secondary', box(14, 200, 240), T([-2150 + i * 110, 430, side * (200 + i * 70)]));
    }

    k.within(T([0, -60, side * 940], [0, PI / 2, 0]), () => {
      k.add('secondary', superLoft(
        [
          { z: 1350, w: 120, h: 120 },
          { z: 1300, w: 160, h: 160 },
          { z: 1100, w: 175, h: 175 },
          { z: -1700, w: 175, h: 175 },
          { z: -1850, w: 150, h: 150 },
        ].map((s) => ({ e: 2.2, ...s })),
        { segments: 64, uvScale: 1 / 70 },
      ), undefined, { uv: 'keep' });
      for (const z of [800, 0, -800]) k.add('dark', torus(177, 8, 6, 64), T([0, 0, z]));
    });
    k.add('dark', cylinder(110, 110, 6, 48, 'x'), T([1352, -60, side * 940]));
    k.add('accent', box(2600, 8, 40), T([-200, 116, side * 940]));
    engineCluster(k, -1850, [[-60, side * 940]], 130, 220);
    for (const x of [-1200, -200, 800]) k.add('dark', roundedBox(220, 90, 260, 20), T([x, -60, side * 800]));
    windows(k, rand, 300, (p) => {
      const a = rand(-0.9, 0.9);
      p.set(rand(-1600, 1100), -60 + Math.sin(a) * 178, side * (940 + Math.cos(a) * 178));
    });
    colliders.push(boxCollider([-2120, -250, side > 0 ? 740 : -1130], [1370, 130, side > 0 ? 1130 : -740]));
  }

  k.add('secondary', roundedBox(2000, 170, 1000, 40), T([-500, 400, 0]));
  k.add('hull', roundedBox(1300, 150, 760, 36), T([-550, 555, 0]));
  k.add('secondary', roundedBox(700, 130, 460, 30), T([-500, 690, 0]));
  k.add('hull', roundedBox(300, 330, 260, 26), T([-900, 910, 0]));
  k.add('secondary', roundedBox(200, 60, 540, 18), T([-880, 1075, 0]));
  k.add('lights', box(4, 18, 500), T([-778, 1080, 0]));
  k.add('accent', box(900, 8, 30), T([-500, 760, 0]));
  for (const [x, z, h] of [[-960, 60, 360], [-860, -80, 280], [-1000, -20, 220]]) k.add('dark', cylinder(5, 9, h, 8, 'y'), T([x, 1105 + h / 2, z]));
  k.add('secondary', sphere(50, 24, 12), T([-1120, 1110, 0]));
  for (const [y, half, x0, x1] of [[400, 500, -1490, 490], [555, 380, -1190, 90], [690, 230, -840, -160]]) {
    windows(k, rand, 420, (p) => p.set(rand(x0, x1), y + rand(-50, 50), (rand() < 0.5 ? 1 : -1) * (half + 3)));
    greebleTop(k, rand, 120, [x0, x1, -half + 40, half - 40], y + (y === 400 ? 85 : y === 555 ? 75 : 65));
  }
  colliders.push(
    boxCollider([-1510, 310, -510], [510, 490, 510]),
    boxCollider([-1210, 480, -390], [110, 630, 390]),
    boxCollider([-860, 620, -240], [-140, 760, 240]),
    boxCollider([-1060, 740, -280], [-740, 1110, 280]),
    boxCollider([-1370, 750, -190], [-1130, 960, 190]),
    boxCollider([-2170, 320, -480], [-1810, 540, 480]),
  );

  decorGun(k, 2350, 322, 0);
  decorGun(k, 1750, 322, 0, 0.85);
  colliders.push(boxCollider([2190, 320, -170], [3020, 460, 170]), boxCollider([1610, 320, -150], [2320, 440, 150]));

  k.add('reactor', sphere(120, 48, 24), T([900, 300, 0]));
  k.add('dark', torus(150, 14, 12, 64), T([900, 340, 0], [PI / 2, 0, 0]));
  for (let i = 0; i < 6; i++) {
    const a = (i * PI) / 3;
    k.add('dark', roundedBox(26, 100, 26, 8), T([900 + Math.cos(a) * 150, 340, Math.sin(a) * 150]));
  }
  colliders.push(boxCollider([740, 300, -170], [1060, 460, 170]));

  k.add('secondary', roundedBox(300, 620, 1300, 50), T([-2560, 0, 0]));
  engineCluster(k, -2710, [[150, -300], [150, 300], [-150, -300], [-150, 300]], 135, 260);
  colliders.push(boxCollider([-2720, -320, -660], [-2400, 320, 660]), boxCollider([-3000, -300, -460], [-2710, 300, 460]));

  k.add('dark', box(1400, 12, 500), T([300, -262, 0]));
  k.add('glow', box(1360, 4, 460), T([300, -258, 0]));
  greebleTop(k, rand, 800, [-2300, 3000, -620, 620], 318);
  greebleTop(k, rand, 350, [-2300, 2800, -600, 600], -262);
  k.add('secondary', roundedBox(4300, 50, 180, 18), T([150, 338, 0]));
  k.add('accent', box(4100, 6, 24), T([150, 364, 0]));
  k.add('secondary', roundedBox(4200, 110, 320, 30), T([100, -290, 0]));
  k.add('hull', roundedBox(240, 360, 760, 40), T([3080, -30, 0]));
  for (let i = 0; i < 5; i++) k.add('dark', box(12, 220, 50), T([3202, -30, -280 + i * 140]));
  k.add('hull', roundedBox(220, 120, 360, 30), T([-1250, 820, 0]));
  k.add('secondary', sphere(70, 24, 12), T([-1250, 900, 0], [0.5, 0, 0], [1, 0.3, 1]));
  windows(k, rand, 400, (p) => p.set(rand(-2300, 3000), 322, (rand() < 0.5 ? 1 : -1) * rand(560, 680)));

  return {
    kit: k,
    info: {
      turretMounts: [
        [[2850, 322, 0], [0, 1, 0]],
        [[1300, 322, 420], [0, 1, 0]],
        [[1300, 322, -420], [0, 1, 0]],
        [[-500, 757, 0], [0, 1, 0]],
        [[800, -60, 1118], [0, 0, 1]],
        [[-1000, -60, 1118], [0, 0, 1]],
        [[800, -60, -1118], [0, 0, -1]],
        [[-1000, -60, -1118], [0, 0, -1]],
      ],
      weakPoint: [900, 400, 0],
      colliders,
      spawn: [-200, 1350, -1700],
    },
  };
}

export function buildTurret() {
  const base = capitalKit();
  base.add('secondary', cylinder(20, 24, 10, 40, 'y'), T([0, 5, 0]));
  base.add('dark', cylinder(14, 16, 8, 32, 'y'), T([0, 13, 0]));
  base.add('accent', torus(22, 1.5, 6, 48), T([0, 10, 0], [PI / 2, 0, 0]));
  const head = capitalKit();
  head.add('dark', roundedBox(28, 15, 30, 4), T([0, 0, 0]));
  head.add('secondary', roundedBox(22, 6, 22, 2.5), T([0, 9, -3]));
  head.add('secondary', box(30, 3, 4), T([0, 0, 15]));
  for (const s of [1, -1]) {
    head.add('dark', cylinder(2, 2.4, 40, 16), T([s * 6, 1, 32]));
    head.add('dark', cylinder(3, 3, 7, 16), T([s * 6, 1, 50]));
    head.add('glow', sphere(1.9, 12, 8), T([s * 6, 1, 54]));
  }
  return { base, head };
}

export const CAPITAL_BUILDERS = { bastion: buildBastion, kolos: buildKolos };
