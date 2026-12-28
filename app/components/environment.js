import * as THREE from 'three';

export const SUN_E = 7.5;
export const MOON_E = 0.62;
export const START_CLOCK = 0.378;

const SKY_TABLE = [
  [-18, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [-14, 0, 0, 0, 0, 0, 0, 2.418e-7, 2.672e-8, 6.798e-11, 0, 0, 0, 0, 0, 0],
  [-11, 0.000006343, 0.00001562, 0.00004416, 0.000006293, 0.00001056, 0.00002111, 0.00008449, 0.00009593, 0.0001372, 0, 0, 0, 0, 0, 0],
  [-9, 0.0001701, 0.0004432, 0.001267, 0.0001805, 0.0003029, 0.0006056, 0.001402, 0.002346, 0.003917, 0, 0, 0, 0, 0, 0],
  [-7, 0.0006048, 0.001493, 0.004181, 0.0005935, 0.000996, 0.001991, 0.00515, 0.008055, 0.01296, 0, 0, 0, 0, 0, 0],
  [-5, 0.00186, 0.003687, 0.009162, 0.001245, 0.00209, 0.004178, 0.01384, 0.01865, 0.02754, 0, 0, 0, 0, 0, 0],
  [-3.5, 0.004918, 0.007578, 0.0154, 0.001891, 0.003173, 0.006344, 0.02779, 0.03205, 0.04252, 0, 0, 0, 0, 0, 0],
  [-2, 0.0123, 0.01586, 0.02556, 0.002671, 0.004482, 0.008961, 0.06104, 0.05548, 0.06173, 0, 0, 0, 0.01343, 0.000359, 3.907e-8],
  [-1, 0.01991, 0.02473, 0.03518, 0.003835, 0.005544, 0.01096, 0.1158, 0.08636, 0.07793, 0.04208, 0.002485, 0.000001993, 0.1822, 0.02298, 0.0001247],
  [0, 0.0267, 0.03553, 0.04723, 0.007667, 0.007576, 0.01317, 0.1754, 0.1369, 0.09906, 0.194, 0.03148, 0.0003221, 0.3548, 0.09376, 0.00328],
  [1, 0.03187, 0.04641, 0.06149, 0.01219, 0.01111, 0.01578, 0.2225, 0.1973, 0.1285, 0.3386, 0.09444, 0.003784, 0.4879, 0.1917, 0.01821],
  [2, 0.0358, 0.05627, 0.07729, 0.01681, 0.01584, 0.01916, 0.2579, 0.2565, 0.1679, 0.4529, 0.1738, 0.01557, 0.5855, 0.2906, 0.04973],
  [3.5, 0.0402, 0.06869, 0.102, 0.02353, 0.02407, 0.0261, 0.2958, 0.3334, 0.2402, 0.5756, 0.2918, 0.05271, 0.685, 0.4167, 0.1191],
  [5, 0.04359, 0.07885, 0.1262, 0.03, 0.0328, 0.03499, 0.3222, 0.3956, 0.3192, 0.6581, 0.3918, 0.106, 0.7494, 0.5127, 0.197],
  [7.5, 0.04818, 0.09281, 0.1642, 0.04048, 0.04754, 0.05241, 0.3528, 0.4762, 0.4492, 0.7449, 0.5157, 0.2042, 0.8153, 0.6229, 0.3162],
  [10, 0.05225, 0.105, 0.1999, 0.0509, 0.06234, 0.07145, 0.3754, 0.5406, 0.5712, 0.7976, 0.6008, 0.2942, 0.8545, 0.6945, 0.4119],
  [15, 0.05929, 0.1255, 0.2621, 0.07123, 0.0908, 0.1085, 0.4083, 0.6389, 0.7769, 0.857, 0.7061, 0.4333, 0.8981, 0.7793, 0.5451],
  [20, 0.06009, 0.1287, 0.2742, 0.08507, 0.108, 0.1232, 0.4003, 0.6457, 0.8181, 0.8892, 0.7671, 0.5287, 0.9214, 0.8269, 0.6298],
  [30, 0.06085, 0.1321, 0.2885, 0.1116, 0.14, 0.1482, 0.3824, 0.639, 0.8511, 0.9225, 0.8334, 0.6452, 0.9452, 0.8775, 0.7276],
  [40, 0.06117, 0.1339, 0.2968, 0.1357, 0.1688, 0.169, 0.3644, 0.621, 0.8519, 0.9391, 0.8676, 0.7108, 0.9571, 0.9032, 0.7805],
  [50, 0.06131, 0.135, 0.3022, 0.1567, 0.1935, 0.1862, 0.3469, 0.5986, 0.8381, 0.9486, 0.8876, 0.7507, 0.9638, 0.918, 0.8121],
  [65, 0.0614, 0.1359, 0.3074, 0.1806, 0.2216, 0.2053, 0.3242, 0.5663, 0.8095, 0.9564, 0.9041, 0.7847, 0.9693, 0.9302, 0.8386],
  [90, 0.06111, 0.1362, 0.3102, 0.1966, 0.2404, 0.2178, 0.3071, 0.5409, 0.7839, 0.9603, 0.9126, 0.8027, 0.9721, 0.9365, 0.8525],
];
const REFERENCE = [0.0611, 0.1337, 0.2955];
const AIR_AMBIENT = [0.05, 0.075, 0.13];
const MOON_TINT = [0.62, 0.78, 1];
const NIGHT_FLOOR = [0.0042, 0.0058, 0.0096];
const DEG = 180 / Math.PI;

export const env = {
  clock: START_CLOCK,
  sunDir: new THREE.Vector3(),
  moonDir: new THREE.Vector3(),
  lightDir: new THREE.Vector3(),
  lightColor: new THREE.Color(1, 1, 1),
  lightIntensity: SUN_E,
  cloudLight: new THREE.Color(1, 1, 1),
  scatterLight: new THREE.Color(1, 1, 1),
  airAmbient: new THREE.Color(),
  ambientSky: new THREE.Color(),
  ambientGround: new THREE.Color(),
  sunDisk: new THREE.Color(),
  moonDisk: new THREE.Color(),
  exposure: 1,
  sunHeight: 38,
  day: 1,
  night: 0,
  dusk: 0,
  cloudy: 0,
  rain: 0,
  storm: 0,
  wet: 0,
  haze: 1,
  coverage: 0.47,
  visibility: 1,
  flash: 0,
  time: 0,
  weather: 'clear',
};

const sunRow = new Float64Array(15);
const moonRow = new Float64Array(15);

function sampleTable(degrees, out) {
  const last = SKY_TABLE.length - 1;
  if (degrees <= SKY_TABLE[0][0]) return out.fill(0);
  let i = 0;
  while (i < last - 1 && SKY_TABLE[i + 1][0] < degrees) i++;
  const a = SKY_TABLE[i];
  const b = SKY_TABLE[i + 1];
  const t = Math.min(1, Math.max(0, (degrees - a[0]) / (b[0] - a[0])));
  for (let k = 0; k < 15; k++) out[k] = a[k + 1] + (b[k + 1] - a[k + 1]) * t;
  return out;
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

const smoothstep = THREE.MathUtils.smoothstep;
const rgb = [0, 0, 0];

function write(color, r, g, b) {
  color.r = r;
  color.g = g;
  color.b = b;
}

export function placeSun(clock) {
  const a = (clock - 0.25) * Math.PI * 2;
  env.sunDir.set(-Math.cos(a) * 0.98, Math.sin(a) * 0.86, -Math.sin(a) * 0.51 - 0.05).normalize();
  const b = a + Math.PI + 0.32;
  env.moonDir.set(-Math.cos(b) * 0.98, Math.sin(b) * 0.8, Math.sin(b) * 0.6 + 0.08).normalize();
}

export function updateLight(altitude = 2000) {
  placeSun(env.clock);
  const el = Math.asin(env.sunDir.y) * DEG;
  const moonEl = Math.asin(env.moonDir.y) * DEG;
  sampleTable(el, sunRow);
  sampleTable(Math.max(moonEl, -18), moonRow);
  const overcast = Math.min(1, env.cloudy * 0.35 + env.rain * 0.65);
  const moonScale = MOON_E / SUN_E;
  const sunFade = smoothstep(el, -2.2, 0.6);
  const moonFade = (1 - smoothstep(el, -7.5, -3.6)) * smoothstep(moonEl, 0, 7);
  const useSun = el > -3.6;
  const dim = 1 - 0.78 * overcast;

  env.sunHeight = el;
  env.night = 1 - smoothstep(el, -8, 3);
  env.day = 1 - env.night;
  env.dusk = smoothstep(el, -9, -1) * (1 - smoothstep(el, 5, 17));
  env.lightDir.copy(useSun ? env.sunDir : env.moonDir);

  const h = Math.min(1, Math.max(0, (altitude - 1500) / 2500));
  let peak = 0;
  for (let c = 0; c < 3; c++) {
    const t = useSun ? mix(sunRow[9 + c], sunRow[12 + c], h) * SUN_E * sunFade : mix(moonRow[9 + c], moonRow[12 + c], h) * MOON_E * moonFade * MOON_TINT[c];
    rgb[c] = t * dim;
    peak = Math.max(peak, rgb[c]);
  }
  if (peak > 1e-5) write(env.lightColor, rgb[0] / peak, rgb[1] / peak, rgb[2] / peak);
  env.lightIntensity = peak;

  const source = useSun ? SUN_E * sunFade : MOON_E * moonFade;
  write(env.scatterLight, source * dim * (useSun ? 1 : MOON_TINT[0]), source * dim * (useSun ? 1 : MOON_TINT[1]), source * dim);
  for (let c = 0; c < 3; c++) {
    rgb[c] = useSun ? sunRow[12 + c] * SUN_E * sunFade : moonRow[12 + c] * MOON_E * moonFade * MOON_TINT[c];
    rgb[c] *= 1 - 0.6 * overcast;
  }
  write(env.cloudLight, rgb[0], rgb[1], rgb[2]);
  write(env.sunDisk, sunRow[12] * SUN_E, sunRow[13] * SUN_E, sunRow[14] * SUN_E);
  write(env.moonDisk, 0.95 * moonRow[12], 0.97 * moonRow[13], moonRow[14]);

  let sky = 0;
  let ground = 0;
  const moonUp = smoothstep(moonEl, -4, 8);
  for (let c = 0; c < 3; c++) {
    rgb[c] = sunRow[c] + moonRow[c] * moonScale * MOON_TINT[c] * moonUp + NIGHT_FLOOR[c];
    sky += rgb[c] * (c === 0 ? 0.2126 : c === 1 ? 0.7152 : 0.0722);
  }
  const greySky = sky * 0.56;
  write(env.ambientSky, mix(rgb[0], greySky * 0.93, overcast), mix(rgb[1], greySky * 0.99, overcast), mix(rgb[2], greySky * 1.1, overcast));

  const twilight = env.dusk * 0.16;
  for (let c = 0; c < 3; c++) rgb[c] = AIR_AMBIENT[c] * (rgb[c] / REFERENCE[c]) + sunRow[6 + c] * twilight;
  const grey = sky * 0.8;
  const fog = Math.min(1, overcast * 1.05);
  write(env.airAmbient, mix(rgb[0], grey * 0.95, fog), mix(rgb[1], grey, fog), mix(rgb[2], grey * 1.07, fog));

  for (let c = 0; c < 3; c++) {
    rgb[c] = sunRow[3 + c] + moonRow[3 + c] * moonScale * MOON_TINT[c] * moonUp + NIGHT_FLOOR[c] * 0.5;
    ground += rgb[c] * (c === 0 ? 0.2126 : c === 1 ? 0.7152 : 0.0722);
  }
  const greyGround = ground * 0.38;
  write(env.ambientGround, mix(rgb[0], greyGround, overcast), mix(rgb[1], greyGround, overcast), mix(rgb[2], greyGround * 0.98, overcast));

  env.exposure = mix(1, 2.1, env.night) * (1 + 0.28 * overcast) * (1 + 0.25 * env.dusk) * (1 + (0.16 + 0.62 * env.night) * (env.onFoot || 0));
  env.visibility = Math.max(0.35, (1 - 0.4 * env.night) * (1 - 0.42 * env.rain));
}

updateLight();
