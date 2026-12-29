import { box, Kit, lathe, loft, paint, side, slab, tube } from './meshKit.js';
import { black, brass, bright, dark, grab, matte, pin, pistolGrip, poly, rubber, screw, slot, steel, trigger } from './weaponModel.js';

const PI = Math.PI;
const H = PI / 2;

function sidearm({ long, tall, wide, skin, frame, big }) {
  const k = new Kit();
  const Y = 0.05;
  pistolGrip(k, frame, 0.012, -0.012);
  for (let i = 1; i < k.p.length; i += 3) if (k.p[i] < 0.012) k.p[i] = 0.012 + (k.p[i] - 0.012) * 0.7;
  trigger(k, 0.014, 0.012, 0.042);
  k.add(side([[-0.05, 0.004], [-0.052, 0.026], [long - 0.012, 0.026], [long - 0.012, 0.014], [0.062, 0.012], [0.056, 0.002], [-0.02, -0.002]], wide * 0.92, 0.0024), null, frame);
  if (big) k.add(side([[0.07, 0.004], [0.07, 0.014], [long - 0.014, 0.014], [long - 0.02, 0.004]], wide * 0.8, 0.002), null, frame);
  for (const s of [-1, 1]) {
    pin(k, s * wide * 0.47, 0.016, -0.03, 0.0024);
    pin(k, s * wide * 0.47, 0.016, 0.03, 0.0024);
  }
  k.add(box(0.004, 0.008, 0.022, 0.001), [-wide * 0.5, 0.022, 0.004], screw);
  const b = new Kit();
  b.add(side([[-0.062, -tall / 2], [-0.064, tall / 2 - 0.004], [-0.058, tall / 2], [long - 0.006, tall / 2], [long, tall / 2 - 0.006], [long, -tall / 2]], wide, 0.0032), null, skin);
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) b.add(slab(0.0016, tall * 0.72, 0.0032), [s * wide * 0.5, 0.001, -0.05 + i * 0.0072], dark);
  if (big) for (let i = 0; i < 3; i++) for (const s of [-1, 1]) slot(b, s * wide * 0.5, 0.004, long - 0.05 + i * 0.014, 0.009, 0.008);
  b.add(box(wide * 0.52, 0.004, 0.034, 0.001), [wide * 0.14, tall / 2 - 0.003, 0.026], dark);
  b.add(box(wide * 0.62, 0.008, 0.009, 0.0014), [0, tall / 2 + 0.003, -0.053], black);
  b.add(slab(0.0034, 0.0058, 0.011), [0, tall / 2 + 0.0045, -0.053], dark);
  b.add(box(0.0036, 0.0076, 0.009, 0.001), [0, tall / 2 + 0.0034, long - 0.014], black);
  b.add(slab(0.0024, 0.0024, 0.0016), [0, tall / 2 + 0.0058, long - 0.0192], paint('#ff5a36', 0.5));
  for (const s of [-1, 1]) b.add(slab(0.002, 0.0024, 0.0016), [s * wide * 0.2, tall / 2 + 0.005, -0.0582], paint('#ff5a36', 0.5));
  k.add(lathe([[0.02, 0.0062], [long + 0.003, 0.0062], [long + 0.004, 0.0052], [long + 0.004, 0.0036], [long - 0.02, 0.0034], [long - 0.02, 0]], 14), [0, Y - 0.001, 0], bright);
  const m = new Kit();
  m.add(box(wide * 0.62, 0.07, 0.028, 0.002), [0, 0.003, 0, -0.3, 0, 0], matte);
  m.add(box(wide * 0.9, 0.007, 0.042, 0.002), [0, -0.031, -0.01, -0.3, 0, 0], rubber);
  m.add(box(0.008, 0.008, 0.022, 0.003), [0, 0.041, 0.012, -0.2, 0, 0], brass);
  const s = Y + tall / 2 + 0.0088;
  return {
    body: k, bolt: b, boltAt: [0, Y, 0], boltTravel: big ? 0.032 : 0.026, mag: m, magAt: [0, -0.041, -0.03], sidearm: true, right: grab([0, -0.031, 0.098], [0, -0.06, -0.022], [0.04, -0.16, 1], [-1, 0, 0.05]),
    sight: [0, s, -0.05], muzzle: [0, Y, long + 0.03],
    hip: [0.098, -0.148, -0.46, 0.015, 0.05, -0.03], aimZ: -0.44, sprint: [0.12, -0.24, -0.38, -0.55, 0.35, 0.1], load: [0.07, -0.1, -0.42, 0.34, 0.28, -0.42],
    left: grab([0, -0.034, 0.066], [0.006, -0.07, 0.014], [-0.86, 0.05, 0.5], [0.5, 0.18, 0.84]), magGrip: grab([0, -0.036, 0.085], [0, -0.05, 0], [-0.86, 0.4, 0.4], [-0.44, -0.9, 0]),
  };
}

const buildPistol = () => sidearm({ long: 0.13, tall: 0.031, wide: 0.026, skin: steel, frame: poly });
const buildMagnum = () => sidearm({ long: 0.182, tall: 0.04, wide: 0.031, skin: paint('#8d949b', 0.26, 0.95, 0, 0, 0.6), frame: paint('#5b3b27', 0.55, 0.1, 0, 0.6, 0.3), big: true });

const still = { sight: [0, 0, 0], muzzle: [0, 0, 0.2], hip: [0, 0, 0, 0, 0, 0], aimZ: 0, sprint: [0.02, -0.05, 0.03, -0.1, 0.1, 0.08], load: [0, 0, 0, 0, 0, 0] };

const arc = (cy, cz, r, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => {
  const a = a0 + ((a1 - a0) * i) / n;
  return [cz + Math.cos(a) * r, cy + Math.sin(a) * r];
});

function ring(k, z, y, r, thick, mat) {
  const points = Array.from({ length: 17 }, (_, i) => [0, y + Math.sin((i / 16) * PI * 2) * r, z + Math.cos((i / 16) * PI * 2) * r]);
  k.add(tube(points, points.map(() => thick), 8, { up: [1, 0, 0] }), null, mat);
}

function buildKarambit() {
  const k = new Kit();
  const teal = paint('#1c8f8a', 0.24, 0.95);
  const edge = paint('#d5f0ec', 0.16, 1);
  const grip = paint('#22262c', 0.62, 0.1, 0, 0.7, 0.4);
  const orange = paint('#e06a2c', 0.5, 0.2);
  k.add(side([[-0.05, 0.004], [-0.04, 0.013], [-0.012, 0.0155], [0.02, 0.013], [0.054, 0.016], [0.06, 0.004], [0.052, -0.013], [0.03, -0.0085], [0.012, -0.014], [-0.008, -0.009], [-0.026, -0.0145], [-0.046, -0.012]], 0.017, 0.0036), null, grip);
  k.add(side([[-0.046, 0], [-0.03, 0.0162], [0.052, 0.0172], [0.056, 0.012], [-0.03, 0.0115]], 0.006, 0.001), null, teal);
  for (const s of [-1, 1]) for (const z of [-0.03, 0.002, 0.036]) pin(k, s * 0.0086, 0.002, z, 0.0032, orange);
  ring(k, -0.064, -0.001, 0.0165, 0.0042, teal);
  const outer = arc(-0.078, 0.05, 0.094, 1.52, 0.12, 12);
  const inner = arc(-0.083, 0.044, 0.072, 0.3, 1.5, 9);
  k.add(side([...outer, [0.149, -0.081], ...inner], 0.0052, 0.0018), null, teal);
  const cut = arc(-0.083, 0.044, 0.0725, 0.3, 1.5, 9);
  const mid = arc(-0.081, 0.046, 0.08, 1.46, 0.27, 9);
  k.add(side([...mid, ...cut], 0.0028, 0.0008), null, edge);
  return { ...still, body: k, knife: 'karambit', pivot: [0, -0.001, -0.064] };
}

function buildFlip() {
  const k = new Kit();
  const shell = paint('#7d2f3f', 0.34, 0.5, 0, 0.3, 0.4);
  const bolster = paint('#c9a25a', 0.26, 0.95);
  k.add(side([[-0.066, 0.002], [-0.058, 0.0125], [-0.01, 0.0145], [0.05, 0.0105], [0.058, 0.002], [0.05, -0.0095], [0.02, -0.0085], [-0.02, -0.0145], [-0.054, -0.0125]], 0.0145, 0.003), null, shell);
  k.add(side([[0.03, 0.0126], [0.052, 0.0112], [0.0605, 0.001], [0.051, -0.0102], [0.032, -0.0098]], 0.016, 0.0024), null, bolster);
  k.add(side([[-0.0675, 0.002], [-0.059, 0.0132], [-0.044, 0.014], [-0.044, -0.014], [-0.055, -0.0132]], 0.016, 0.0024), null, bolster);
  for (const s of [-1, 1]) {
    pin(k, s * 0.0082, 0, 0.049, 0.0042, screw);
    for (const z of [-0.026, 0.014]) pin(k, s * 0.0073, 0, z, 0.0022, bolster);
  }
  const b = new Kit();
  b.add(side([[-0.006, -0.0075], [-0.006, 0.0085], [0.05, 0.0105], [0.082, 0.0125], [0.118, 0.0015], [0.09, -0.0065], [0.05, -0.0095], [0.012, -0.0095]], 0.0044, 0.0016), null, bright);
  b.add(side([[0.012, -0.0098], [0.05, -0.0099], [0.09, -0.0068], [0.117, 0.0012], [0.088, -0.0024], [0.05, -0.0055], [0.012, -0.0055]], 0.0024, 0.0006), null, paint('#eef3f6', 0.12, 1));
  b.add(side([[0.014, 0.0088], [0.014, 0.0145], [0.021, 0.015], [0.024, 0.0095]], 0.0044, 0.001), null, bright);
  b.add(slab(0.0048, 0.0022, 0.05), [0, 0.0055, 0.045], dark);
  return { ...still, body: k, blade: b, bladeAt: [0, 0, 0.049], knife: 'flip', pivot: [0, 0, 0.049] };
}

function buildBayonet() {
  const k = new Kit();
  const grip = paint('#3f4a35', 0.7, 0, 0, 0.8, 0.3);
  k.add(loft([{ y: -0.064, rx: 0.0095, rz: 0.0135, e: 2.8 }, { y: -0.05, rx: 0.0115, rz: 0.0155, e: 2.8 }, { y: -0.02, rx: 0.0105, rz: 0.014, e: 2.6 }, { y: 0.01, rx: 0.0115, rz: 0.0155, e: 2.6 }, { y: 0.04, rx: 0.0105, rz: 0.0145, e: 2.6 }, { y: 0.05, rx: 0.0115, rz: 0.0155, e: 2.8 }], 16), [0, 0, 0, H, 0, 0], grip);
  for (let i = 0; i < 6; i++) k.add(loft([{ y: -0.0012, rx: 0.0112, rz: 0.0152, e: 2.6 }, { y: 0.0012, rx: 0.0112, rz: 0.0152, e: 2.6 }], 16, false, false), [0, 0, -0.04 + i * 0.015, H, 0, 0], dark);
  k.add(side([[-0.074, -0.012], [-0.074, 0.013], [-0.062, 0.0145], [-0.062, -0.0135]], 0.021, 0.002), null, steel);
  k.add(side([[0.05, -0.027], [0.05, 0.02], [0.0565, 0.022], [0.0575, -0.024]], 0.02, 0.0018), null, steel);
  ring(k, 0.0535, 0.031, 0.0105, 0.0028, steel);
  k.add(side([[0.056, -0.0115], [0.056, 0.0115], [0.165, 0.0115], [0.215, -0.002], [0.186, -0.0115]], 0.0058, 0.002), null, matte);
  k.add(side([[0.064, -0.0117], [0.186, -0.0117], [0.214, -0.0025], [0.186, -0.0066], [0.064, -0.0066]], 0.0032, 0.0008), null, bright);
  k.add(slab(0.0062, 0.0036, 0.082), [0, 0.0045, 0.108], dark);
  for (let i = 0; i < 7; i++) k.add(slab(0.0052, 0.0034, 0.0034), [0, 0.0128, 0.07 + i * 0.0088], matte);
  return { ...still, body: k, knife: 'bayonet', pivot: [0, 0, 0.02] };
}

function channel(k, mat, dots) {
  k.add(side([[-0.108, -0.006], [-0.108, 0.006], [-0.1, 0.0085], [0.002, 0.0072], [0.006, 0], [0.002, -0.0072], [-0.1, -0.0085]], 0.0125, 0.0024), null, mat);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) pin(k, s * 0.0064, 0, -0.09 + i * 0.0195, 0.0036, dots);
}

function buildButterfly() {
  const violet = paint('#4a4fb8', 0.24, 0.95);
  const pale = paint('#cfd6ff', 0.2, 0.95);
  const a = new Kit();
  channel(a, violet, dark);
  a.add(box(0.014, 0.006, 0.008, 0.001), [0, 0, -0.11], bright);
  const c = new Kit();
  channel(c, violet, dark);
  const b = new Kit();
  b.add(side([[-0.004, -0.013], [-0.004, 0.013], [0.014, 0.0135], [0.02, 0.0095], [0.09, 0.0115], [0.13, 0.0005], [0.1, -0.0085], [0.02, -0.0105], [0.014, -0.0135]], 0.0044, 0.0016), null, pale);
  b.add(side([[0.022, -0.0107], [0.1, -0.0087], [0.129, 0.0003], [0.1, -0.0042], [0.022, -0.0062]], 0.0024, 0.0006), null, paint('#f4f6ff', 0.1, 1));
  for (const s of [-1, 1]) for (const y of [-0.0078, 0.0078]) pin(b, s * 0.0066, y, 0, 0.0034, bright);
  return { ...still, body: a, blade: b, wing: c, bladeAt: [0, 0, 0.055], knife: 'butterfly', pivot: [0, 0, 0.055], bodyAt: [0, -0.0078, 0.055], wingAt: [0, 0.0078, 0.055] };
}

export const SIDE = { pistol: buildPistol, magnum: buildMagnum, karambit: buildKarambit, flip: buildFlip, bayonet: buildBayonet, butterfly: buildButterfly };
