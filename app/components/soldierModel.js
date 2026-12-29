import { HERO_TONES } from './heroTones.js';
import * as THREE from 'three';
import { Kit, ball, box, extrude, lathe, loft, open, paint, rod, shell, side, sideFrame, slab, tileNoise, tube } from './meshKit.js';

const HIPS = 0, CHEST = 1, HEAD = 2, UAL = 3, LAL = 4, HAL = 5, UAR = 6, LAR = 7, HAR = 8, THL = 9, SHL = 10, FTL = 11, THR = 12, SHR = 13, FTR = 14, GUN = 15, MAG = 16, NADE = 17;
const PARTS = 18;
const TEXELS = PARTS * 3;
const STRIDE = TEXELS * 4;
const THIGH = 0.43, SHIN = 0.42, ANKLE = 0.085, UPPER = 0.285, FORE = 0.25;
const SHX = 0.182, SHY = 0.365, NECK = 0.44, HIPX = 0.092;
const MUZZLE = [0, 0.062, 0.53];
const PI = Math.PI;

const REST = [];
REST[HIPS] = [0, 0.95, 0]; REST[CHEST] = [0, 1.05, 0]; REST[HEAD] = [0, 1.49, 0];
REST[UAL] = [0.23, 1.415, 0]; REST[LAL] = [0.23, 1.13, 0]; REST[HAL] = [0.23, 0.88, 0];
REST[UAR] = [-0.23, 1.415, 0]; REST[LAR] = [-0.23, 1.13, 0]; REST[HAR] = [-0.23, 0.88, 0];
REST[THL] = [0.1, 0.92, 0]; REST[SHL] = [0.1, 0.49, 0]; REST[FTL] = [0.1, 0.07, 0];
REST[THR] = [-0.1, 0.92, 0]; REST[SHR] = [-0.1, 0.49, 0]; REST[FTR] = [-0.1, 0.07, 0];
const SMALL = [null, [0.8, 0.78, 0.4], [0.3, 0.26, 0.34]];
REST[GUN] = [0, 1.2, 1]; REST[MAG] = [0, 1.2, 1]; REST[NADE] = [0, 0.4, 1];

let shared = null;

function buildLimbs(k, right) {
  const cloth = paint('#ffffff', 0.92, 0, 1), dim = paint('#d6d6d6', 0.9, 0, 1), band = paint('#ffffff', 0.7, 0, 0, 0, 1);
  const glove = paint('#26282a', 0.82), rubber = paint('#1b1c1e', 0.62), boot = paint('#2c2620', 0.7), sole = paint('#121212', 0.9), gear = paint('#e6e6e6', 0.85, 0, 0, 1);
  const UA = right ? UAR : UAL, LA = right ? LAR : LAL, HA = right ? HAR : HAL, TH = right ? THR : THL, SH = right ? SHR : SHL, FT = right ? FTR : FTL;
  k.mirror = right;
  const wr = (a) => 1 + 0.035 * Math.sin(a * 3 + 1);
  k.add(loft([
    { y: 0.06, rx: 0.026, rz: 0.03, x: -0.012 }, { y: 0.042, rx: 0.046, rz: 0.052, x: -0.006 }, { y: 0.0, rx: 0.064, rz: 0.071 }, { y: -0.07, rx: 0.061, rz: 0.068, f: wr },
    { y: -0.17, rx: 0.053, rz: 0.06 }, { y: -0.24, rx: 0.052, rz: 0.057, f: wr }, { y: -0.31, rx: 0.042, rz: 0.046 },
  ], 8, true, false), [0.004, 0, 0], cloth, UA);
  k.add(loft([{ y: -0.082, rx: 0.062, rz: 0.068 }, { y: -0.088, rx: 0.068, rz: 0.075 }, { y: -0.182, rx: 0.062, rz: 0.069 }, { y: -0.188, rx: 0.055, rz: 0.061 }], 8, false, false), [0.004, 0, 0], band, UA);
  k.add(loft([
    { y: 0.036, rx: 0.036, rz: 0.038 }, { y: 0.01, rx: 0.052, rz: 0.054 }, { y: -0.05, rx: 0.053, rz: 0.054, f: wr }, { y: -0.13, rx: 0.045, rz: 0.046 }, { y: -0.215, rx: 0.039, rz: 0.041 },
  ], 8, true, false), null, cloth, LA);
  k.add(loft([{ y: 0.056, rx: 0.026, rz: 0.012, e: 2.6 }, { y: 0.043, rx: 0.042, rz: 0.022, e: 2.8 }, { y: -0.05, rx: 0.044, rz: 0.024, e: 2.8 }, { y: -0.066, rx: 0.028, rz: 0.012, e: 2.6 }], 7), [0, 0, -0.042, 0.06, 0, 0], rubber, LA);
  k.add(loft([{ y: -0.2, rx: 0.036, rz: 0.036 }, { y: -0.206, rx: 0.042, rz: 0.043 }, { y: -0.232, rx: 0.038, rz: 0.039 }, { y: -0.262, rx: 0.027, rz: 0.029 }], 9, false, true), null, glove, LA);
  k.add(loft([{ y: -0.026, rx: 0.018, rz: 0.018 }, { y: -0.006, rx: 0.029, rz: 0.025, e: 2.2 }, { y: 0.035, rx: 0.04, rz: 0.022, e: 2.8 }, { y: 0.085, rx: 0.045, rz: 0.018, e: 2.8 }, { y: 0.1, rx: 0.04, rz: 0.012, e: 2.6 }], 8, false, true), [0, 0, 0, PI / 2, 0, 0], glove, HA);
  k.add(slab(0.066, 0.01, 0.04), [0, 0.021, 0.065, 0.06, 0, 0], rubber, HA);
  for (const [x, l, c] of [[-0.023, 1, right ? 0.45 : 1], [0.02, 0.94, 1]]) {
    let y = 0, z = 0.088, a = 0.25 * c;
    const pts = [[x, y, z - 0.012]];
    for (const [len, turn] of [[0.034, 0.55], [0.032, 1.1], [0.036, 1.05]]) { a += turn * c; y -= Math.sin(a) * len * l; z += Math.cos(a) * len * l; pts.push([x, y, z]); }
    k.add(tube(pts, [0.0125, 0.0125, 0.0116, 0.0088], 5, { up: [1, 0, 0], flat: 1.75, dome: true }), null, glove, HA);
  }
  k.add(tube([[-0.028, -0.004, 0.022], [-0.05, -0.016, 0.055], [-0.036, -0.05, 0.092]], [0.016, 0.0145, 0.009], 5, { dome: true }), null, glove, HA);

  k.add(loft([
    { y: 0.075, rx: 0.05, rz: 0.055, x: -0.012 }, { y: 0.045, rx: 0.083, rz: 0.09, x: -0.006 }, { y: -0.03, rx: 0.09, rz: 0.1 }, { y: -0.15, rx: 0.082, rz: 0.091, f: wr },
    { y: -0.29, rx: 0.068, rz: 0.075, z: 0.004 }, { y: -0.4, rx: 0.059, rz: 0.064, z: 0.002, f: wr }, { y: -0.465, rx: 0.042, rz: 0.046 },
  ], 10, false, false), null, cloth, TH);
  k.add(open(box(0.044, 0.17, 0.115, 0.012, [0.9, 1]), 0, -1, 0.012), [0.078, -0.21, 0, 0, 0, 0.05], dim, TH);
  k.add(loft([
    { y: 0.04, rx: 0.046, rz: 0.048 }, { y: 0.01, rx: 0.058, rz: 0.061 }, { y: -0.12, rx: 0.06, rz: 0.069, z: -0.013, f: wr },
    { y: -0.22, rx: 0.056, rz: 0.062, z: -0.01 }, { y: -0.275, rx: 0.059, rz: 0.064, z: -0.004, f: wr }, { y: -0.3, rx: 0.045, rz: 0.049 },
  ], 9, true, false), null, cloth, SH);
  k.add(loft([{ y: -0.28, rx: 0.045, rz: 0.049 }, { y: -0.295, rx: 0.051, rz: 0.056 }, { y: -0.38, rx: 0.046, rz: 0.055, z: 0.002 }, { y: -0.45, rx: 0.036, rz: 0.046 }], 9, false, true), null, boot, SH);
  k.add(loft([{ y: 0.07, rx: 0.036, rz: 0.014, e: 3 }, { y: 0.055, rx: 0.055, rz: 0.028, e: 3 }, { y: 0.0, rx: 0.06, rz: 0.036, e: 3 }, { y: -0.055, rx: 0.052, rz: 0.028, e: 3 }, { y: -0.075, rx: 0.032, rz: 0.012, e: 3 }], 8), [0, 0.006, 0.045], rubber, SH);
  k.add(loft([{ y: -0.026, rx: 0.062, rz: 0.068 }, { y: -0.058, rx: 0.063, rz: 0.071, z: -0.006 }], 9, false, false), [0, 0, 0.001], rubber, SH);
  k.add(loft([
    { y: -0.085, rx: 0.028, rz: 0.03, z: -0.012, e: 2.4 }, { y: -0.07, rx: 0.041, rz: 0.045, z: -0.006, e: 2.5 }, { y: 0.02, rx: 0.044, rz: 0.05, z: -0.004, e: 2.4 }, { y: 0.085, rx: 0.05, rz: 0.035, z: 0.015, e: 2.5 },
    { y: 0.165, rx: 0.046, rz: 0.026, z: 0.023, e: 2.6 }, { y: 0.192, rx: 0.028, rz: 0.015, z: 0.03, e: 2.4 },
  ], 9), [0, -0.022, 0, PI / 2, 0, 0], boot, FT);
  k.add(extrude([[-0.03, -0.09], [0.028, -0.09], [0.043, 0.02], [0.052, 0.12], [0.03, 0.195], [-0.03, 0.188], [-0.053, 0.1], [-0.041, 0.02]], 0.03, 0.005), [0, -0.07, 0, PI / 2, 0, 0, 1, 1, -1], sole, FT);
  k.mirror = false;
  if (right) {
    k.add(open(box(0.034, 0.15, 0.085, 0.01, [1, 1.25]), 0, 1, 0.01), [-0.098, -0.13, 0.01, 0, 0, -0.05], gear, TH);
    k.add(box(0.026, 0.07, 0.034, 0.008), [-0.104, -0.03, -0.02, -0.35, 0, -0.05], rubber, TH);
  } else k.add(open(box(0.054, 0.12, 0.1, 0.014, [1.15, 1.1]), 0, -1, 0.014), [0.098, -0.09, -0.01, 0, 0, 0.05], gear, TH);
}

function buildTorso(k) {
  const cloth = paint('#ffffff', 0.92, 0, 1), gear = paint('#ffffff', 0.86, 0, 0, 1), gear2 = paint('#c4c4c4', 0.86, 0, 0, 1), gear3 = paint('#e2e2e2', 0.84, 0, 0, 1);
  const dark = paint('#1c1e20', 0.6), metal = paint('#4a4d50', 0.42, 0.7), band = paint('#ffffff', 0.7, 0, 0, 0, 1), scarf = paint('#cfcfcf', 0.95, 0, 1);
  const pouch = (w, h, d, b, top) => open(box(w, h, d, b, top), 2, -1, b);
  k.add(loft([
    { y: -0.115, rx: 0.07, rz: 0.075 }, { y: -0.09, rx: 0.13, rz: 0.105 }, { y: -0.03, rx: 0.163, rz: 0.122 }, { y: 0.05, rx: 0.156, rz: 0.114 }, { y: 0.15, rx: 0.13, rz: 0.09 },
  ], 12, true, false), null, cloth, HIPS);
  k.add(loft([{ y: 0.05, rx: 0.15, rz: 0.11, e: 2.3 }, { y: 0.054, rx: 0.168, rz: 0.127, e: 2.3 }, { y: 0.1, rx: 0.165, rz: 0.124, e: 2.3 }, { y: 0.104, rx: 0.15, rz: 0.11, e: 2.3 }], 13, false, false), null, dark, HIPS);
  k.add(slab(0.05, 0.036, 0.014), [0, 0.077, 0.126], metal, HIPS);
  k.add(open(box(0.055, 0.1, 0.09, 0.012, [1.05, 1.05]), 0, -1, 0.012), [0.172, 0.05, -0.02, 0, -0.1, 0.05], gear, HIPS);
  k.add(open(box(0.05, 0.085, 0.075, 0.012, [1.05, 1.05]), 0, 1, 0.012), [-0.172, 0.055, 0.0, 0, 0.1, -0.05], gear3, HIPS);
  k.add(pouch(0.15, 0.085, 0.06, 0.014), [0, 0.06, -0.142, 0, PI, 0], gear3, HIPS);
  k.add(pouch(0.065, 0.075, 0.045, 0.01), [0.1, 0.065, 0.118, 0, 0.55, 0], gear2, HIPS);

  k.add(loft([{ y: -0.07, rx: 0.12, rz: 0.085 }, { y: -0.03, rx: 0.147, rz: 0.106 }, { y: 0.04, rx: 0.152, rz: 0.112 }], 13, true, false), null, cloth, CHEST);
  k.add(loft([
    { y: 0.25, rx: 0.168, rz: 0.118 }, { y: 0.325, rx: 0.172, rz: 0.107 }, { y: 0.375, rx: 0.148, rz: 0.09, z: -0.005 }, { y: 0.415, rx: 0.1, rz: 0.078, z: -0.002 }, { y: 0.44, rx: 0.07, rz: 0.07, z: 0 },
  ], 12, false, false), null, cloth, CHEST);
  k.add(loft([{ y: 0.38, rx: 0.1, rz: 0.088 }, { y: 0.405, rx: 0.094, rz: 0.09 }, { y: 0.45, rx: 0.078, rz: 0.08, z: 0.004 }, { y: 0.485, rx: 0.068, rz: 0.074, z: 0.008 }], 11, false, true), null, scarf, CHEST);
  k.add(loft([
    { y: 0.015, rx: 0.15, rz: 0.108, e: 2.5 }, { y: 0.02, rx: 0.172, rz: 0.134, e: 2.5 }, { y: 0.12, rx: 0.18, rz: 0.144, e: 2.6 }, { y: 0.25, rx: 0.183, rz: 0.146, e: 2.6 }, { y: 0.305, rx: 0.155, rz: 0.136, e: 2.6 }, { y: 0.31, rx: 0.13, rz: 0.1, e: 2.5 },
  ], 14, false, false), null, gear, CHEST);
  k.add(pouch(0.235, 0.17, 0.03, 0.012, [0.86, 1]), [0, 0.27, 0.142, -0.06, 0, 0], gear3, CHEST);
  k.add(pouch(0.12, 0.062, 0.026, 0.007), [-0.03, 0.288, 0.164, -0.06, 0, 0], gear, CHEST);
  k.add(slab(0.046, 0.024, 0.008), [0.068, 0.315, 0.158, -0.06, 0, 0], band, CHEST);
  for (const x of [-0.083, 0, 0.083]) {
    k.add(pouch(0.072, 0.125, 0.04, 0.009), [x, 0.092, 0.162 - Math.abs(x) * 0.16, 0, x * 2.2, 0], gear, CHEST);
    k.add(slab(0.075, 0.042, 0.044), [x, 0.137, 0.164 - Math.abs(x) * 0.16, 0.05, x * 2.2, 0], gear2, CHEST);
  }
  for (const s of [-1, 1]) {
    k.add(tube([[s * 0.088, 0.27, 0.138], [s * 0.1, 0.35, 0.12], [s * 0.103, 0.4, 0.055], [s * 0.103, 0.405, -0.02], [s * 0.095, 0.33, -0.12]], 0.013, 4, { up: [1, 0, 0], flat: 2.9, turn: 0.5 }), null, gear3, CHEST);
    k.add(open(box(0.05, 0.12, 0.12, 0.014), 0, -s, 0.014), [s * 0.178, 0.1, -0.005, 0, 0, s * -0.04], gear2, CHEST);
  }
  k.add(pouch(0.05, 0.095, 0.036, 0.008), [0.112, 0.3, 0.15, 0, 0.3, 0], dark, CHEST);
  k.add(tube([[0.13, 0.34, 0.145], [0.142, 0.42, 0.12], [0.15, 0.53, 0.085]], [0.006, 0.0045, 0.003], 3), null, dark, CHEST);
  k.add(loft([
    { y: 0.0, rx: 0.12, rz: 0.055, e: 3.4 }, { y: 0.015, rx: 0.145, rz: 0.078, e: 3.6 }, { y: 0.15, rx: 0.155, rz: 0.085, e: 3.6 }, { y: 0.31, rx: 0.145, rz: 0.075, e: 3.4 }, { y: 0.375, rx: 0.12, rz: 0.056, e: 3 }, { y: 0.392, rx: 0.08, rz: 0.03, e: 2.6 },
  ], 12), [0, 0.005, -0.203], gear, CHEST);
  k.add(pouch(0.21, 0.13, 0.05, 0.018, [0.95, 0.9]), [0, 0.105, -0.312, 0, PI, 0], gear3, CHEST);
  k.add(pouch(0.22, 0.035, 0.058, 0.01), [0, 0.182, -0.31, 0.08, PI, 0], gear2, CHEST);
  k.add(slab(0.115, 0.075, 0.012), [0, 0.27, -0.301, 0.07, 0, 0], band, CHEST);
  for (const s of [-1, 1]) {
    k.add(open(box(0.05, 0.17, 0.1, 0.016), 0, -s, 0.016), [s * 0.165, 0.11, -0.215], gear3, CHEST);
    k.add(slab(0.022, 0.3, 0.008), [s * 0.09, 0.2, -0.302, 0.02, 0, 0], gear2, CHEST);
  }
  k.add(lathe([[-0.16, 0], [-0.16, 0.034], [-0.15, 0.045], [0.15, 0.045], [0.16, 0.034], [0.16, 0]], 8), [0, -0.032, -0.23, 0, PI / 2, 0], scarf, CHEST);
}

function helmetGrid(vs, os, segs) {
  const m = { p: [], n: [], i: [], t: [] };
  const limit = (a) => { const f = Math.cos(a); return 1.47 + 0.25 * Math.max(0, -f) + 0.23 * Math.pow(Math.sin(a), 2) - 0.02 * Math.max(0, f); };
  const pt = (a, v, o) => { const l = limit(a) * v, q = Math.sin(l); return [Math.sin(a) * q * (0.114 + o), 0.142 + Math.cos(l) * (0.122 + o), -0.004 + Math.cos(a) * q * (0.138 + o)]; };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  vs.forEach((v, r) => {
    for (let s = 0; s <= segs; s++) {
      const a = s / segs * PI * 2, q = pt(a, v, os[r]);
      const lo = Math.max(0, r - 1), hi = Math.min(vs.length - 1, r + 1);
      const u = sub(pt(a + 0.02, v, os[r]), pt(a - 0.02, v, os[r])), w = sub(pt(a, vs[hi], os[hi]), pt(a, vs[lo], os[lo]));
      let n = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
      if (v < 0.01) n = [0, 1, 0];
      const l = Math.hypot(...n) || 1;
      m.p.push(...q); m.n.push(n[0] / l, n[1] / l, n[2] / l); m.t.push(q[0] + 0.3, q[2] + q[1] * 0.6);
    }
  });
  for (let r = 0; r < vs.length - 1; r++) for (let s = 0; s < segs; s++) {
    const a = r * (segs + 1) + s, b = a + segs + 1;
    if (vs[r] > 0.01) m.i.push(a, b + 1, a + 1);
    m.i.push(a, b, b + 1);
  }
  return m;
}

function buildHead(k) {
  const cover = paint('#f4f4f4', 0.9, 0, 1), knit = paint('#b0b0b0', 0.96, 0, 0, 1), dark = paint('#17191b', 0.5), rubber = paint('#202225', 0.75), band = paint('#ffffff', 0.7, 0, 0, 0, 1);
  const glass = paint('#1a2733', 0.08, 0.55), gear = paint('#b8b8b8', 0.85, 0, 0, 1), wrap = paint('#e0e0e0', 0.95, 0, 1);
  const jaw = (a) => 1 + 0.07 * Math.pow(Math.max(0, Math.cos(a)), 6);
  k.add(loft([
    { y: -0.045, rx: 0.06, rz: 0.062, z: 0.004 }, { y: 0.008, rx: 0.056, rz: 0.066, z: 0.012 }, { y: 0.034, rx: 0.06, rz: 0.083, z: 0.018, f: jaw }, { y: 0.075, rx: 0.069, rz: 0.091, z: 0.015, f: jaw }, { y: 0.12, rx: 0.076, rz: 0.096, z: 0.01 }, { y: 0.17, rx: 0.076, rz: 0.095, z: 0.004 },
  ], 12, false, false), null, knit, HEAD);
  k.add(loft([{ y: -0.05, rx: 0.07, rz: 0.075, z: 0.008 }, { y: -0.012, rx: 0.073, rz: 0.084, z: 0.012 }, { y: 0.026, rx: 0.07, rz: 0.093, z: 0.02, f: jaw }, { y: 0.052, rx: 0.072, rz: 0.096, z: 0.02, f: jaw }, { y: 0.056, rx: 0.062, rz: 0.084, z: 0.016 }], 12, false, false), null, wrap, HEAD);
  k.add(helmetGrid([0.001, 0.25, 0.48, 0.72, 0.98, 1.02, 0.99], [0, 0, 0, 0, 0.001, -0.004, -0.02], 17), null, cover, HEAD);
  k.add(helmetGrid([0.64, 0.655, 0.83, 0.845], [-0.002, 0.006, 0.006, -0.002], 17), null, band, HEAD);
  k.add(open(box(0.036, 0.042, 0.022, 0.005, [0.8, 0.7]), 2, -1, 0.005), [0, 0.2, 0.128, -0.45, 0, 0], dark, HEAD);
  k.add(slab(0.06, 0.05, 0.018), [0, 0.16, -0.146, 0.2, 0, 0], gear, HEAD);
  k.add(shell(0.074, 0.098, -1.3, 1.3, 0.09, 0.143, 0.016, 6, { bevel: 0.005 }), [0, 0, 0.012], rubber, HEAD);
  k.add(shell(0.078, 0.104, -0.98, 0.98, 0.099, 0.137, 0.014, 6, { bevel: 0.005 }), [0, 0, 0.012], glass, HEAD);
  for (const s of [-1, 1]) {
    k.add(lathe([[0, 0.034], [0.022, 0.035], [0.034, 0.02], [0.034, 0]], 8), [s * 0.074, 0.088, 0.0, 0, s * PI / 2, 0, 1, 1.2, 1], dark, HEAD);
    k.add(slab(0.012, 0.022, 0.085), [s * 0.119, 0.155, 0.01, 0.05, 0, 0], dark, HEAD);
  }
  k.add(tube([[0.1, 0.075, 0.02], [0.092, 0.058, 0.075], [0.045, 0.053, 0.122]], [0.004, 0.004, 0.008], 4, { dome: true }), null, dark, HEAD);
}

function buildGun(k) {
  const steel = paint('#26282b', 0.42, 0.75), poly = paint('#1d1e20', 0.62), tan = paint('#ffffff', 0.7, 0, 0, 1), glass = paint('#2a1a40', 0.08, 0.6), mag = paint('#2b2d2f', 0.55);
  k.part = GUN;
  k.add(side([[-0.1, 0.035], [0.12, 0.035], [0.12, 0.078], [0.1, 0.084], [-0.085, 0.084], [-0.1, 0.07]], 0.042, 0.006), null, steel);
  k.add(side([[-0.085, 0.006], [0.02, 0.006], [0.045, -0.018], [0.112, -0.012], [0.112, 0.04], [-0.095, 0.04]], 0.036, 0.005), null, poly);
  k.add(side([[-0.035, 0.012], [0.012, 0.012], [-0.012, -0.082], [-0.05, -0.078]], 0.03, 0.008, 0.008), null, poly);
  k.add(sideFrame([[0.006, 0.01], [0.012, -0.03], [0.05, -0.03], [0.058, 0.01]], [[0.012, 0.006], [0.017, -0.024], [0.046, -0.024], [0.052, 0.006]], 0.012, 0.002), null, poly);
  k.add(loft([{ y: 0.115, rx: 0.022, rz: 0.024, e: 3 }, { y: 0.125, rx: 0.026, rz: 0.029, e: 3 }, { y: 0.33, rx: 0.025, rz: 0.028, e: 3 }, { y: 0.34, rx: 0.018, rz: 0.02, e: 3 }], 8), [0, 0.058, 0, PI / 2, 0, 0], tan);
  k.add(slab(0.02, 0.012, 0.42), [0, 0.09, 0.115], steel);
  k.add(lathe([[0.33, 0.0095], [0.455, 0.0095], [0.457, 0.015], [0.525, 0.015], [0.53, 0.011], [0.53, 0.004], [0.5, 0]], 7), [0, 0.062, 0], steel);
  k.add(slab(0.018, 0.03, 0.026), [0, 0.072, 0.375], steel);
  k.add(rod(-0.2, -0.09, 0.014, 7), [0, 0.058, 0], steel);
  k.add(side([[-0.3, -0.04], [-0.3, 0.075], [-0.285, 0.082], [-0.16, 0.078], [-0.155, 0.045], [-0.2, 0.03], [-0.27, -0.045]], 0.034, 0.007), null, tan);
  k.add(slab(0.036, 0.125, 0.014), [0, 0.018, -0.306], poly);
  k.add(slab(0.02, 0.03, 0.05), [0, 0.108, 0.0], steel);
  k.add(lathe([[-0.035, 0], [-0.035, 0.016], [-0.032, 0.02], [0.032, 0.02], [0.035, 0.016], [0.035, 0]], 7), [0, 0.142, 0], poly);
  k.add(lathe([[0, 0.0165], [0.001, 0]], 7), [0, 0.142, 0.0355], glass);
  k.add(lathe([[0, 0.0165], [0.001, 0]], 7), [0, 0.13, -0.0355, 0, PI, 0], glass);
  k.add(slab(0.016, 0.026, 0.055), [-0.032, 0.062, 0.29], poly);
  k.add(box(0.03, 0.05, 0.03, 0.008, [1.05, 1.2]), [0, 0.012, 0.24, 0.12, 0, 0], poly);
  k.add(slab(0.004, 0.02, 0.05), [-0.021, 0.064, 0.04], paint('#77797c', 0.3, 0.9));
  k.part = MAG;
  k.add(side([[0.052, 0.02], [0.104, 0.024], [0.112, -0.06], [0.13, -0.135], [0.082, -0.15], [0.062, -0.07]], 0.025, 0.004), null, mag);
  k.part = NADE;
  k.add(ball(0.03, 0.038, 0.03, 7, 3), null, paint('#4b5340', 0.6));
  k.add(slab(0.02, 0.03, 0.02), [0, 0.045, 0, 0, 0, 0], paint('#55585a', 0.4, 0.7));
  k.part = 0;
}

export function buildSoldierGeometry() {
  const k = new Kit();
  buildTorso(k); buildHead(k); buildLimbs(k, false); buildLimbs(k, true); buildGun(k);
  k.bake(REST, 0.024, 5, 0.72);
  return k;
}

function camoTexture() {
  const N = 128;
  const a = tileNoise(N, 5, 11), b = tileNoise(N, 11, 23), c = tileNoise(N, 24, 5), d = tileNoise(N, 6, 77), e = tileNoise(N, 13, 91), g = tileNoise(N, 64, 41), h = tileNoise(N, 4, 303);
  const data = new Uint8Array(N * N * 4);
  const step = (v, t, w) => Math.max(0, Math.min(1, (v - t) / w + 0.5)) * 255;
  for (let k = 0; k < N * N; k++) {
    data[k * 4] = step(a[k] * 0.55 + b[k] * 0.33 + c[k] * 0.12, 0.54, 0.035);
    data[k * 4 + 1] = step(d[k] * 0.5 + e[k] * 0.35 + c[k] * 0.15, 0.6, 0.035);
    data[k * 4 + 2] = step(e[k] * 0.45 + b[(k + 777) % (N * N)] * 0.4 + c[k] * 0.15, 0.63, 0.035);
    data[k * 4 + 3] = (0.35 * g[k] + 0.3 * c[k] + 0.35 * h[k]) * 255;
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

const HEAD_VERTEX = `
attribute float aPart;
attribute vec4 iInfo;
uniform highp sampler2D uBones;
vec4 bone0, bone1, bone2;
void readBones() {
  int row = int(iInfo.w + 0.5);
  int col = int(aPart + 0.5) * 3;
  bone0 = texelFetch(uBones, ivec2(col, row), 0);
  bone1 = texelFetch(uBones, ivec2(col + 1, row), 0);
  bone2 = texelFetch(uBones, ivec2(col + 2, row), 0);
}
`;
const POSITION = `
vec4 rigid = vec4(position, 1.0);
vec3 transformed = vec3(dot(bone0, rigid), dot(bone1, rigid), dot(bone2, rigid));
`;

const col = (h) => new THREE.Color(h);
const PALETTE = {
  uCamo: { value: [col('#46566b'), col('#1d2838'), col('#30415a'), col('#75869a'), col('#ad9867'), col('#5c5f33'), col('#76603f'), col('#cbb98d')] },
  uGear: { value: [col('#1b2431'), col('#685a3a')] },
  uBand: { value: [col('#3fb6f7'), col('#d8161b')] },
  uHero: { value: HERO_TONES.map(col) },
};

function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function smooth(a, b, v) { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
function mix(a, b, t) { return a + (b - a) * t; }

export function strideLength(speed) { return mix(1.5, 2.6, clamp((speed - 1.6) / 4.4, 0, 1)); }

const B = new Float64Array(64 * 12);
let ox = 0, oy = 0, oz = 0;

function orient(o, yaw, pitch, roll, twist) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  let x = cr, y = sr, z = 0;
  let y2 = y * cp + z * sp, z2 = -y * sp + z * cp;
  let xx = x * cy + z2 * sy, xy = y2, xz = -x * sy + z2 * cy;
  x = -sr; y = cr; z = 0;
  y2 = y * cp; z2 = -y * sp;
  const yx = x * cy + z2 * sy, yy = y2, yz = -x * sy + z2 * cy;
  let zx = cp * sy, zy = sp, zz = cp * cy;
  if (twist) {
    const ct = Math.cos(twist), st = Math.sin(twist);
    const ax = xx * ct - zx * st, ay = xy * ct - zy * st, az = xz * ct - zz * st;
    zx = xx * st + zx * ct; zy = xy * st + zy * ct; zz = xz * st + zz * ct;
    xx = ax; xy = ay; xz = az;
  }
  B[o] = xx; B[o + 1] = xy; B[o + 2] = xz; B[o + 3] = yx; B[o + 4] = yy; B[o + 5] = yz; B[o + 6] = zx; B[o + 7] = zy; B[o + 8] = zz;
}

function place(o, x, y, z) { B[o + 9] = x; B[o + 10] = y; B[o + 11] = z; }

function point(o, x, y, z) {
  ox = B[o] * x + B[o + 3] * y + B[o + 6] * z + B[o + 9];
  oy = B[o + 1] * x + B[o + 4] * y + B[o + 7] * z + B[o + 10];
  oz = B[o + 2] * x + B[o + 5] * y + B[o + 8] * z + B[o + 11];
}

function mul(d, a, b) {
  for (let c = 0; c < 12; c += 3) {
    const x = B[b + c], y = B[b + c + 1], z = B[b + c + 2];
    const t = c === 9 ? 1 : 0;
    B[d + c] = B[a] * x + B[a + 3] * y + B[a + 6] * z + t * B[a + 9];
    B[d + c + 1] = B[a + 1] * x + B[a + 4] * y + B[a + 7] * z + t * B[a + 10];
    B[d + c + 2] = B[a + 2] * x + B[a + 5] * y + B[a + 8] * z + t * B[a + 11];
  }
}

function ortho(o) {
  let zx = B[o + 6], zy = B[o + 7], zz = B[o + 8];
  let l = 1 / (Math.sqrt(zx * zx + zy * zy + zz * zz) || 1); zx *= l; zy *= l; zz *= l;
  let yx = B[o + 3], yy = B[o + 4], yz = B[o + 5];
  const d = yx * zx + yy * zy + yz * zz; yx -= d * zx; yy -= d * zy; yz -= d * zz;
  l = Math.sqrt(yx * yx + yy * yy + yz * yz);
  if (l < 1e-4) { yx = 0; yy = -zz; yz = zy; l = Math.sqrt(yy * yy + yz * yz) || 1; }
  l = 1 / l; yx *= l; yy *= l; yz *= l;
  B[o] = yy * zz - yz * zy; B[o + 1] = yz * zx - yx * zz; B[o + 2] = yx * zy - yy * zx;
  B[o + 3] = yx; B[o + 4] = yy; B[o + 5] = yz; B[o + 6] = zx; B[o + 7] = zy; B[o + 8] = zz;
}

function blend(o, b, t) {
  if (t <= 0) return;
  for (let k = 0; k < 12; k++) B[o + k] += (B[b + k] - B[o + k]) * t;
  ortho(o);
}

function limb(hi, lo, ax, ay, az, tx, ty, tz, l1, l2, px, py, pz, sign) {
  let dx = tx - ax, dy = ty - ay, dz = tz - az;
  let len = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-4;
  dx /= len; dy /= len; dz /= len;
  len = clamp(len, 0.09, (l1 + l2) * 0.997);
  tx = ax + dx * len; ty = ay + dy * len; tz = az + dz * len;
  const along = (l1 * l1 + len * len - l2 * l2) / (2 * len);
  const h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  let q = px * dx + py * dy + pz * dz;
  px -= q * dx; py -= q * dy; pz -= q * dz;
  q = Math.sqrt(px * px + py * py + pz * pz);
  if (q < 1e-4) { px = 0; py = -dz; pz = dy; q = Math.sqrt(py * py + pz * pz) || 1; }
  px /= q; py /= q; pz /= q;
  const kx = ax + dx * along + px * h, ky = ay + dy * along + py * h, kz = az + dz * along + pz * h;
  let yx = (ax - kx) / l1, yy = (ay - ky) / l1, yz = (az - kz) / l1;
  let xx = (yy * pz - yz * py) * sign, xy = (yz * px - yx * pz) * sign, xz = (yx * py - yy * px) * sign;
  q = 1 / (Math.sqrt(xx * xx + xy * xy + xz * xz) || 1); xx *= q; xy *= q; xz *= q;
  B[hi] = xx; B[hi + 1] = xy; B[hi + 2] = xz; B[hi + 3] = yx; B[hi + 4] = yy; B[hi + 5] = yz;
  B[hi + 6] = xy * yz - xz * yy; B[hi + 7] = xz * yx - xx * yz; B[hi + 8] = xx * yy - xy * yx;
  B[hi + 9] = ax; B[hi + 10] = ay; B[hi + 11] = az;
  yx = (kx - tx) / l2; yy = (ky - ty) / l2; yz = (kz - tz) / l2;
  B[lo] = xx; B[lo + 1] = xy; B[lo + 2] = xz; B[lo + 3] = yx; B[lo + 4] = yy; B[lo + 5] = yz;
  B[lo + 6] = xy * yz - xz * yy; B[lo + 7] = xz * yx - xx * yz; B[lo + 8] = xx * yy - xy * yx;
  B[lo + 9] = kx; B[lo + 10] = ky; B[lo + 11] = kz;
  ox = tx; oy = ty; oz = tz;
}

const at = (n) => n * 12;
const F1 = at(20), F2 = at(21), F3 = at(22), F4 = at(23), T1 = at(24), T2 = at(25), W = at(26);
const C_LOW = at(30), C_RUN = at(31), C_LOAD = at(32), C_THROW = at(33), G_HR = at(34), G_HL = at(35), G_HM = at(36), HM_INV = at(37), C_POUCH = at(38), C_GREN = at(39), H_NADE = at(40);

function constant(o, x, y, z, dx, dy, dz, ux, uy, uz) {
  B[o + 3] = ux; B[o + 4] = uy; B[o + 5] = uz; B[o + 6] = dx; B[o + 7] = dy; B[o + 8] = dz; place(o, x, y, z); ortho(o);
}
function invert(d, a) {
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) B[d + c * 3 + r] = B[a + r * 3 + c];
  const x = B[a + 9], y = B[a + 10], z = B[a + 11];
  for (let r = 0; r < 3; r++) B[d + 9 + r] = -(B[a + r * 3] * x + B[a + r * 3 + 1] * y + B[a + r * 3 + 2] * z);
}

constant(C_LOW, 0.02, 0.135, 0.29, 0.58, -0.58, 0.56, 0.2, 0.75, 0.55);
constant(C_RUN, -0.055, 0.12, 0.265, 0.86, -0.3, 0.42, 0.2, 0.9, 0.3);
constant(C_LOAD, -0.1, 0.2, 0.25, 0.36, 0.26, 0.9, -0.35, 0.9, -0.1);
constant(C_THROW, -0.17, 0.12, 0.23, 0.22, -0.2, 0.95, 0, 1, 0.2);
constant(G_HR, -0.03, -0.022, -0.082, 0.14, -0.12, 1, -1, 0.02, 0.16);
constant(G_HL, 0.066, 0.0, 0.205, -0.78, 0.3, 0.5, -0.55, -0.85, 0.05);
constant(G_HM, 0.045, -0.095, 0.01, -0.1, -0.05, 1, 1, 0.1, 0.1);
constant(C_POUCH, 0.1, 0.1, 0.25, -0.35, -0.55, -0.75, 0.3, -0.75, 0.55);
constant(C_GREN, 0.15, 0.17, 0.25, -0.7, -0.2, -0.6, 0.2, -0.5, 0.8);
constant(H_NADE, 0, -0.045, 0.085, 0, 0, 1, -1, 0, 0);
invert(HM_INV, G_HM);

function footTarget(sgn, p, amp, duty, run, w, dirX, dirZ, fwd, yaw, cy, sy, out) {
  let off, phi, lift = 0;
  if (p < duty) {
    const u = p / duty;
    off = amp * (1 - 2 * u);
    phi = u < 0.18 ? 0.36 * (1 - u / 0.18) : u > 0.5 ? -0.85 * Math.pow((u - 0.5) / 0.5, 1.6) : 0;
  } else {
    const v = (p - duty) / (1 - duty);
    const m = -2 * amp * Math.min(1.4, (1 - duty) / duty);
    const v2 = v * v, v3 = v2 * v;
    off = -amp * (2 * v3 - 3 * v2 + 1) + amp * (3 * v2 - 2 * v3) + m * (v3 - 2 * v2 + v) + m * (v3 - v2);
    const peak = -0.85 - 0.75 * run;
    phi = v < 0.25 ? mix(-0.85, peak, smooth(0, 0.25, v)) : mix(peak, 0.36, smooth(0.25, 0.95, v));
    lift = mix(0.075, 0.27, run) * Math.sin(PI * Math.pow(v, 0.75));
  }
  phi *= fwd < 0 ? fwd : mix(0.35, 1, fwd);
  if (fwd < 0) phi = clamp(phi, -0.6, 0.4);
  const bx = sgn * mix(0.095, 0.07, run);
  out[0] = cy * bx + dirX * off; out[1] = lift; out[2] = -sy * bx + dirZ * off; out[3] = phi; out[4] = yaw;
}
const foot = new Float64Array(5);

function solve(s, seed) {
  const mx = s.moveX || 0, mz = s.moveZ || 0, crouch = clamp(s.crouch || 0, 0, 1), aimIn = clamp(s.aim || 0, 0, 1), fall = clamp(s.fall || 0, 0, 1), prone = clamp(s.crawl || 0, 0, 1), side2 = ((s.fallSide || 1) < 0 ? -1 : 1) * (1 - prone);
  const drag = (s.stride || 0), pull = Math.sin(drag);
  const time = (s.time || 0) + seed * 40, reload = clamp(s.reload || 0, 0, 1), throwing = clamp(s.throwing || 0, 0, 1), recoil = clamp(s.recoil || 0, 0, 1), hurt = clamp(s.hurt || 0, 0, 1), pitch = clamp(s.pitch || 0, -1.2, 1.2);
  const speed = Math.sqrt(mx * mx + mz * mz);
  const down = smooth(0, 0.3, fall), live = 1 - down;
  const w = smooth(0.1, 0.9, speed) * live;
  const run = smooth(2.4, 5.4, speed) * (1 - crouch * 0.7);
  const dirX = speed > 1e-3 ? mx / speed : 0, dirZ = speed > 1e-3 ? mz / speed : 1;
  const theta = Math.atan2(dirX, dirZ), at2 = Math.abs(theta);
  const back = smooth(1.75, 2.3, at2);
  const lead = mix(theta, theta - Math.sign(theta) * PI, back) * 0.52 * w;
  const rw = smooth(0, 0.12, reload) * (1 - smooth(0.9, 1, reload)), tw = smooth(0, 0.12, throwing) * (1 - smooth(0.82, 1, throwing));
  const aim = aimIn * (1 - rw) * (1 - tw) * live;
  const kneel = crouch * (1 - w);
  const breath = Math.sin(time * 1.7), sway = Math.sin(time * 0.83 + 1);
  const ph = (s.stride || 0) / (2 * PI), p0 = ph - Math.floor(ph);
  const duty = mix(0.62, 0.36, run);
  const beat = 2 * PI * (p0 - duty / 2);
  const amp = strideLength(speed) * duty * 0.5 * w * mix(1, 0.9, crouch);
  const blade = -0.38 * aim * (1 - 0.35 * w) - 0.12 * live * (1 - w);
  const hipYaw = lead + blade * 0.7 * (1 - w * 0.8) - 0.13 * w * Math.cos(2 * PI * p0) * dirZ;
  let py = mix(0.9 - 0.02 * aim * (1 - w) - 0.018 * w - 0.03 * run * w, mix(0.475, 0.635, w), crouch) + 0.03;
  py += w * (Math.cos(2 * beat) * mix(0.016, -0.034, run)) + 0.003 * breath * (1 - w);
  let px = w * 0.02 * (1 - run * 0.6) * Math.cos(beat) + 0.012 * sway * (1 - w) * (1 - kneel), pz = -0.05 * kneel - 0.02 * run * w;
  let lean = 0.03 + 0.07 * aim + w * dirZ * mix(0.05, 0.2, run) + crouch * mix(0.14, 0.34, w) + 0.3 * hurt * live - pitch * 0.32 * live * (1 - crouch * 0.3) - 0.04 * recoil;
  let tilt = -0.05 * w * dirX * mix(0.5, 1.6, run) + 0.12 * hurt * Math.sin(seed * 50);
  let chestYaw = blade + lead * 0.25 + w * mix(0.07, 0.16, run) * Math.cos(2 * PI * p0) * dirZ * (1 - aim * 0.7);
  if (throwing > 0) chestYaw += tw * (mix(0, 0.62, smooth(0.15, 0.42, throwing)) - 1.05 * smooth(0.45, 0.62, throwing));
  const a = smooth(0, 0.42, fall), b = smooth(0.26, 0.84, fall), settle = fall > 0.84 ? Math.sin((fall - 0.84) / 0.16 * PI) * 0.02 : 0;
  py = mix(mix(py, 0.545, a), 0.165 + 0.02 * prone + 0.012 * prone * Math.abs(pull), b) + settle;
  pz = mix(mix(pz, 0.04, a), 0.02, b); px = mix(px, side2 * 0.03, b);
  const hipLean = mix(mix(lean * 0.45, 0.12, down), 1.5, b);
  const roll = Math.cos(beat) * 0.045 * w * (1 - run * 0.4);
  orient(0, hipYaw * live + side2 * 0.3 * b, -hipLean, roll, -side2 * 0.22 * b + prone * b * 0.16 * pull);
  place(0, px, py, pz);
  point(0, 0, 0.1, 0);
  const cx = ox, cyy = oy, cz = oz;
  lean = mix(mix(lean, 0.42, a), 1.46 - 0.3 * prone, smooth(0.2, 0.82, fall));
  orient(12, side2 * 0.42 * b, -lean, tilt * live, chestYaw * live - side2 * 0.2 * b - prone * b * 0.2 * pull);
  place(12, cx, cyy + 0.002 * breath * live, cz);
  point(12, 0, NECK, 0.004);
  const hx = ox - 0.026 * aim, hy = oy - 0.03 * aim, hz = oz + 0.036 * aim + 0.02 * run * w;
  const headPitch = mix(pitch * 0.92 - 0.03 - 0.05 * aim - 0.3 * hurt + 0.02 * breath * (1 - aim), mix(-0.75, -1.42 + 1.3 * prone, b), smooth(0, 0.4, fall));
  orient(24, mix(0.04 * sway * (1 - aim) + 0.28 * rw * 0.6, side2 * 0.35, b), headPitch - 0.35 * rw, 0.2 * aim * live, side2 * 1.05 * b);
  place(24, hx, hy, hz);

  for (let k = 0; k < 2; k++) {
    const sgn = k ? -1 : 1, TH = at(k ? THR : THL), SH = at(k ? SHR : SHL), FT = at(k ? FTR : FTL);
    const cy = Math.cos(hipYaw), sy = Math.sin(hipYaw);
    let ix = k ? -0.125 - 0.02 * aim : 0.11, iz = k ? -0.05 - 0.15 * aim : 0.05 + 0.12 * aim, iy = 0, ip = 0, iyaw = k ? -0.42 : 0.16;
    ix = mix(ix, k ? -0.135 : 0.13, kneel); iz = mix(iz, k ? -0.4 : 0.27, kneel); iy = 0; ip = k ? -1.12 * kneel : 0; iyaw = mix(iyaw, k ? -0.12 : 0.1, kneel);
    if (w > 0) {
      const p = k ? (p0 + 0.5) % 1 : p0;
      footTarget(sgn, p, amp, duty, run, w, dirX, dirZ, dirZ, hipYaw * 0.85 + sgn * 0.08, cy, sy, foot);
      ix = mix(ix, foot[0], w); iy = mix(iy, foot[1], w); iz = mix(iz, foot[2], w); ip = mix(ip, foot[3], w); iyaw = mix(iyaw, foot[4], w);
    }
    const push = Math.max(0, sgn * pull) * prone;
    const bent = Math.max(sgn === side2 ? 1 : 0, 0);
    let poleX = Math.sin(iyaw * 0.6 + hipYaw * 0.4) + sgn * 0.1, poleY = 0, poleZ = Math.cos(iyaw * 0.6 + hipYaw * 0.4);
    const pivot = ip < 0 ? 0.115 + 0.06 * Math.min(1, -ip) : -0.07;
    orient(FT, iyaw, ip, 0, 0);
    let fx = ix + Math.sin(iyaw) * pivot, fz = iz + Math.cos(iyaw) * pivot;
    let ax = fx + B[FT + 3] * ANKLE - B[FT + 6] * pivot, ay = iy + B[FT + 4] * ANKLE - B[FT + 7] * pivot, az = fz + B[FT + 5] * ANKLE - B[FT + 8] * pivot;
    if (fall > 0) {
      const gx = mix(sgn * 0.12, sgn * (0.13 + 0.2 * push) + bent * side2 * 0.16 - side2 * 0.12, b), gy = mix(0.2, 0.085, b), gz = mix(-0.3, (bent ? -0.62 : -0.815) + 0.34 * push, b);
      const q = smooth(0.02, 0.4, fall);
      ax = mix(ax, gx, q); ay = mix(ay, gy, q); az = mix(az, gz, q);
      orient(FT, mix(iyaw, sgn * 0.35 + side2 * 0.25, q), mix(ip, mix(-1.0, -2.72, b), q), 0, 0);
      poleX = mix(poleX, sgn * 1.4, b); poleY = 0; poleZ = mix(poleZ, 0.25, b);
    }
    point(0, sgn * HIPX, -0.03, 0);
    limb(TH, SH, ox, oy, oz, ax, ay, az, THIGH, SHIN, poleX, poleY, poleZ, 1);
    place(FT, ox, oy, oz);
  }

  mul(F1, 12, C_LOW);
  mul(T1, 12, C_RUN);
  blend(F1, T1, w * smooth(3.2, 5, speed) * (1 - crouch));
  if (aim > 0) {
    point(12, -0.09, 0.39, 0.128);
    const kick = recoil * 0.028;
    const jig = 0.006 * w, bx = Math.cos(beat) * jig, by = Math.cos(2 * beat) * jig;
    B[T1] = 1; B[T1 + 1] = 0; B[T1 + 2] = 0;
    const up = pitch + recoil * 0.045 + 0.004 * breath, cu = Math.cos(up), su = Math.sin(up);
    B[T1 + 3] = 0; B[T1 + 4] = cu; B[T1 + 5] = -su; B[T1 + 6] = 0; B[T1 + 7] = su; B[T1 + 8] = cu;
    place(T1, ox + bx, oy + by - cu * 0.004 + su * (0.3 - kick), oz + su * 0.004 + cu * (0.3 - kick));
    blend(F1, T1, aim);
  }
  if (rw > 0) { mul(T1, 12, C_LOAD); blend(F1, T1, rw); }
  if (tw > 0) { mul(T1, 12, C_THROW); blend(F1, T1, tw); }
  if (hurt > 0) B[F1 + 10] -= 0.05 * hurt * live;
  mul(F2, F1, G_HR);
  mul(F3, F1, G_HL);
  const G = at(GUN), M = at(MAG), N = at(NADE), HL = at(HAL), HR = at(HAR);
  for (let k = 0; k < 12; k++) { B[G + k] = B[F1 + k]; B[M + k] = B[F1 + k]; B[N + k] = 0; }
  if (reload > 0) {
    mul(T1, F1, G_HM); mul(T2, 12, C_POUCH);
    const toMag = smooth(0.03, 0.16, reload) * (1 - smooth(0.82, 0.96, reload));
    const toPouch = smooth(0.2, 0.42, reload) * (1 - smooth(0.52, 0.76, reload));
    blend(F3, T1, toMag); blend(F3, T2, toPouch);
    if (reload > 0.17 && reload < 0.8) mul(M, F3, HM_INV);
  }
  if (throwing > 0) {
    mul(T1, 12, C_GREN);
    blend(F3, T1, smooth(0, 0.16, throwing) * (1 - smooth(0.86, 1, throwing)));
    const up = smooth(0.2, 0.44, throwing) * (1 - smooth(0.66, 0.88, throwing));
    const fwd = smooth(0.46, 0.62, throwing);
    const an = mix(-0.75, 1.35, fwd);
    const rad = 0.46;
    constant(T1, 0.23 - 0.1 * fwd, 1.0 + py - 0.93 + 0.36 + Math.cos(an) * rad * 0.85, Math.sin(an) * rad + 0.02, -0.15, mix(0.75, -0.75, fwd), mix(-0.5, 0.8, fwd), 0, mix(0.5, 0.75, fwd), mix(0.9, 0.7, fwd));
    blend(F3, T1, up);
    if (throwing > 0.12 && throwing < 0.57) mul(N, F3, H_NADE);
  }
  if (fall > 0) {
    const g = smooth(0.1, 0.72, fall);
    constant(T1, -side2 * 0.34 - 0.3 * prone, 0.036 + 0.02 * prone, 0.62 + prone * (0.06 - 0.17 * pull), 0.35 * side2 + 0.1 * prone, 0.0, 0.94, 1, 0.12, 0);
    const lift = Math.sin(g * PI) * 0.06;
    blend(F1, T1, g); B[F1 + 10] += lift;
    for (let k = 0; k < 12; k++) { B[G + k] = B[F1 + k]; B[M + k] = B[F1 + k]; }
    for (let k = 0; k < 2; k++) {
      const sgn = k ? -1 : 1, far = sgn === side2;
      const H = k ? F2 : F3;
      const q = smooth(0.12, 0.5, fall);
      const x0 = sgn * 0.26, y0 = 0.62, z0 = 0.3;
      const swing = sgn * pull;
      const x1 = mix(far ? side2 * 0.42 : -side2 * 0.3, sgn * 0.27, prone), y1 = 0.075 + 0.07 * prone * Math.max(0, sgn * Math.cos(drag)), z1 = mix(far ? 0.72 : 0.0, 0.66 + 0.19 * swing, prone);
      constant(T2, mix(x0, x1, b), mix(y0, y1, b), mix(z0, z1, b), far ? -0.2 * sgn : 0.2 * sgn, mix(-0.4, -0.06, b), far || prone > 0.5 ? 1 : mix(0.8, -0.9, b), 0, 1, 0.1);
      blend(H, T2, q);
    }
  }
  if (s.small) {
    const [wide, tall, long] = SMALL[s.small];
    for (let k = 0; k < 3; k++) { B[G + k] *= wide; B[G + 3 + k] *= tall; B[G + 6 + k] *= long; }
    for (let k = 0; k < 12; k++) B[M + k] = 0;
  }
  for (let k = 0; k < 2; k++) {
    const sgn = k ? -1 : 1, H = k ? F2 : F3, U = at(k ? UAR : UAL), L = at(k ? LAR : LAL), D = k ? HR : HL;
    point(12, sgn * SHX, SHY, 0.0);
    const sx = ox, sy = oy, sz = oz;
    const up2 = k ? 0 : tw * smooth(0.2, 0.44, throwing) * (1 - smooth(0.66, 0.88, throwing));
    let ex = sgn * mix(k ? 0.62 : 0.5, 1.1, up2), ey = mix(-0.85, 0.15, up2), ez = mix(mix(-0.55, k ? -0.12 : 0.05, aim), -0.3, up2);
    if (b > 0) { ex = mix(ex, sgn * 1.2, b); ey = mix(ey, 0.12, b); ez = mix(ez, sgn === side2 ? 0.3 : -0.1, b); }
    limb(U, L, sx, sy, sz, B[H + 9], B[H + 10], B[H + 11], UPPER, FORE, ex, ey, ez, -1);
    for (let c = 0; c < 9; c++) B[D + c] = B[H + c];
    place(D, ox, oy, oz);
  }
}

export function createCrowd(max = 48) {
  if (!shared) {
    const kit = buildSoldierGeometry();
    shared = { kit };
  }
  const geometry = shared.kit.geometry(new THREE.InstancedBufferGeometry(), true);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  geometry.boundingBox = new THREE.Box3(new THREE.Vector3(-1e6, -1e6, -1e6), new THREE.Vector3(1e6, 1e6, 1e6));
  const info = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
  info.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < max; i++) info.array[i * 4 + 3] = i;
  geometry.setAttribute('iInfo', info);
  geometry.instanceCount = 0;
  const data = new Float32Array(max * STRIDE);
  const bones = new THREE.DataTexture(data, TEXELS, max, THREE.RGBAFormat, THREE.FloatType);
  bones.needsUpdate = true;
  const camo = camoTexture();
  const uniforms = { uBones: { value: bones }, uCamoMap: { value: camo }, ...PALETTE };
  const material = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${HEAD_VERTEX}\nattribute vec4 aTone;\nattribute vec4 aSurf;\nvarying vec4 vTone;\nvarying vec4 vSurf;\nvarying vec2 vCamoUv;\nvarying vec3 vInfo;`)
      .replace('#include <beginnormal_vertex>', 'readBones();\nvec3 objectNormal = vec3(dot(bone0.xyz, normal), dot(bone1.xyz, normal), dot(bone2.xyz, normal));\nvTone = aTone; vSurf = aSurf; vCamoUv = uv * 1.55 + iInfo.y * vec2(7.31, 3.17) + aPart * vec2(0.37, 0.21); vInfo = iInfo.xyz;')
      .replace('#include <begin_vertex>', POSITION);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uCamoMap;\nuniform vec3 uCamo[8];\nuniform vec3 uGear[2];\nuniform vec3 uBand[2];\nuniform vec3 uHero[8];\nvarying vec4 vTone;\nvarying vec4 vSurf;\nvarying vec2 vCamoUv;\nvarying vec3 vInfo;')
      .replace('#include <color_fragment>', `
        vec4 pat = texture2D(uCamoMap, vCamoUv);
        float side = step(0.5, vInfo.x);
        vec3 cloth = mix(uCamo[0], uCamo[4], side);
        cloth = mix(cloth, mix(uCamo[1], uCamo[5], side), pat.r);
        cloth = mix(cloth, mix(uCamo[2], uCamo[6], side), pat.g);
        cloth = mix(cloth, mix(uCamo[3], uCamo[7], side), pat.b);
        vec3 bandColor = mix(uBand[0], uBand[1], side);
        float hero = floor(vInfo.z / 10.0 + 0.001);
        vec3 gear = mix(uGear[0], uGear[1], side);
        if (hero > 0.5) {
          vec3 own = uHero[int(hero + 0.5) - 1];
          cloth = mix(vec3(0.035, 0.038, 0.045), vec3(0.1, 0.105, 0.115), pat.g);
          cloth = mix(cloth, own * 0.75, pat.b * 0.85);
          gear = own * 0.62;
        }
        vec3 tint = vec3(1.0);
        tint = mix(tint, cloth, vSurf.x);
        tint = mix(tint, gear, vSurf.y);
        tint = mix(tint, bandColor, vSurf.z);
        diffuseColor.rgb *= vTone.rgb * tint * mix(1.0, mod(vInfo.z, 10.0), max(vSurf.x, vSurf.y)) * (0.8 + 0.4 * pat.a);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vTone.a + (pat.a - 0.5) * 0.18, 0.05, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.w;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += bandColor * vSurf.z * 0.12;');
  };
  material.customProgramCacheKey = () => 'soldier-crowd-2';
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (sh) => {
    sh.uniforms.uBones = uniforms.uBones;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>\n${HEAD_VERTEX}`).replace('#include <begin_vertex>', `readBones();\n${POSITION}`);
  };
  depth.customProgramCacheKey = () => 'soldier-crowd-depth-1';
  const mesh = new THREE.Mesh(geometry, material);
  mesh.customDepthMaterial = depth;
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  mesh.visible = false;
  const used = new Uint8Array(max);
  let dirty = true, infoDirty = true;

  function set(i, s) {
    const seed = s.seed || 0;
    solve(s, seed);
    const q = Math.sin(seed * 91.7) * 0.5 + 0.5;
    const scale = 0.965 + 0.07 * q;
    const yaw = s.yaw || 0, pos = s.position;
    const cy = Math.cos(yaw) * scale, sy = Math.sin(yaw) * scale;
    let o = i * STRIDE;
    for (let p = 0; p < PARTS; p++) {
      const b = p * 12;
      const x0 = B[b], x1 = B[b + 1], x2 = B[b + 2], y0 = B[b + 3], y1 = B[b + 4], y2 = B[b + 5], z0 = B[b + 6], z1 = B[b + 7], z2 = B[b + 8], t0 = B[b + 9], t1 = B[b + 10], t2 = B[b + 11];
      data[o] = cy * x0 + sy * x2; data[o + 1] = cy * y0 + sy * y2; data[o + 2] = cy * z0 + sy * z2; data[o + 3] = cy * t0 + sy * t2 + pos.x;
      data[o + 4] = scale * x1; data[o + 5] = scale * y1; data[o + 6] = scale * z1; data[o + 7] = scale * t1 + pos.y;
      data[o + 8] = cy * x2 - sy * x0; data[o + 9] = cy * y2 - sy * y0; data[o + 10] = cy * z2 - sy * z0; data[o + 11] = cy * t2 - sy * t0 + pos.z;
      o += 12;
    }
    used[i] = 1; dirty = true;
    const arr = info.array, j = i * 4, team = s.team ? 1 : 0, sd = Math.fround(seed), br = Math.fround(0.88 + 0.24 * (Math.sin(seed * 37.3) * 0.5 + 0.5) + 10 * (s.hero || 0));
    if (arr[j] !== team || arr[j + 1] !== sd || arr[j + 2] !== br) { arr[j] = team; arr[j + 1] = sd; arr[j + 2] = br; infoDirty = true; }
  }

  return {
    mesh,
    triangles: shared.kit.triangles,
    set,
    hide(i) {
      if (!used[i]) return;
      used[i] = 0; dirty = true;
      data.fill(0, i * STRIDE, (i + 1) * STRIDE);
    },
    commit() {
      if (!dirty) return;
      let n = max;
      while (n > 0 && !used[n - 1]) n--;
      geometry.instanceCount = n;
      mesh.visible = n > 0;
      bones.needsUpdate = true;
      if (infoDirty) info.needsUpdate = true;
      dirty = false; infoDirty = false;
    },
    muzzle(i, out) {
      const o = i * STRIDE + GUN * 12, [x, y, z] = MUZZLE;
      return out.set(data[o] * x + data[o + 1] * y + data[o + 2] * z + data[o + 3], data[o + 4] * x + data[o + 5] * y + data[o + 6] * z + data[o + 7], data[o + 8] * x + data[o + 9] * y + data[o + 10] * z + data[o + 11]);
    },
    dispose() { geometry.dispose(); material.dispose(); depth.dispose(); bones.dispose(); camo.dispose(); mesh.removeFromParent(); },
    bones: data,
  };
}
