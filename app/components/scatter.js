import * as THREE from 'three';

export const SUN_DIRECTION = new THREE.Vector3(-0.5, 0.62, -0.6).normalize();
export const SUN_E = 7.5;

const BETA_R = [5.802e-6, 13.558e-6, 33.1e-6];
const BETA_M = 7.0e-6;
const MIE_EXT = 1.11;
const H_R = 8000;
const H_M = 1300;
const G = 0.76;
const R_GROUND = 6360e3;
const R_TOP = 6420e3;
const GROUND_ALBEDO = [0.075, 0.09, 0.06];
const LUT_ALTITUDE = 2200;
const GROUND_ALTITUDE = 900;

export const SKY_LUT_WIDTH = 192;
export const SKY_LUT_HEIGHT = 96;

function rayleighPhase(mu) {
  return (3 / (16 * Math.PI)) * (1 + mu * mu);
}

function miePhase(mu) {
  const g2 = G * G;
  return ((3 * (1 - g2)) / (8 * Math.PI * (2 + g2))) * ((1 + mu * mu) / Math.pow(1 + g2 - 2 * G * mu, 1.5));
}

function sunOpticalDepth(altitude) {
  const r = R_GROUND + altitude;
  const mu = SUN_DIRECTION.y;
  const b = r * mu;
  const c = r * r - R_TOP * R_TOP;
  const length = -b + Math.sqrt(b * b - c);
  const steps = 8;
  const ds = length / steps;
  let odR = 0;
  let odM = 0;
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) * ds;
    const x = SUN_DIRECTION.x * t;
    const y = r + SUN_DIRECTION.y * t;
    const z = SUN_DIRECTION.z * t;
    const h = Math.sqrt(x * x + y * y + z * z) - R_GROUND;
    odR += Math.exp(-h / H_R) * ds;
    odM += Math.exp(-h / H_M) * ds;
  }
  return [odR, odM];
}

export function sunTransmittance(altitude) {
  const [odR, odM] = sunOpticalDepth(Math.max(altitude, 0));
  return BETA_R.map((b) => Math.exp(-(b * odR + BETA_M * MIE_EXT * odM)));
}

function integrate(dir, altitude, out) {
  const r0 = R_GROUND + altitude;
  const oy = r0;
  const b = oy * dir[1];
  const cTop = oy * oy - R_TOP * R_TOP;
  const tTop = -b + Math.sqrt(b * b - cTop);
  const cGround = oy * oy - R_GROUND * R_GROUND;
  const disc = b * b - cGround;
  let tEnd = tTop;
  let hitsGround = false;
  if (dir[1] < 0 && disc > 0) {
    const tg = -b - Math.sqrt(disc);
    if (tg > 0) {
      tEnd = tg;
      hitsGround = true;
    }
  }
  const mu = dir[0] * SUN_DIRECTION.x + dir[1] * SUN_DIRECTION.y + dir[2] * SUN_DIRECTION.z;
  const pr = rayleighPhase(mu);
  const pm = miePhase(mu);
  const steps = 28;
  let odR = 0;
  let odM = 0;
  let prevT = 0;
  const acc = [0, 0, 0];
  for (let i = 0; i < steps; i++) {
    const f = (i + 0.5) / steps;
    const t = tEnd * f * f;
    const tNext = tEnd * ((i + 1) / steps) ** 2;
    const ds = tNext - prevT;
    prevT = tNext;
    const x = dir[0] * t;
    const y = oy + dir[1] * t;
    const z = dir[2] * t;
    const h = Math.max(Math.sqrt(x * x + y * y + z * z) - R_GROUND, 0);
    const dR = Math.exp(-h / H_R);
    const dM = Math.exp(-h / H_M);
    odR += dR * ds * 0.5;
    odM += dM * ds * 0.5;
    const sun = sunOpticalDepth(h);
    for (let c = 0; c < 3; c++) {
      const tau = BETA_R[c] * (odR + sun[0]) + BETA_M * MIE_EXT * (odM + sun[1]);
      const view = Math.exp(-(BETA_R[c] * odR + BETA_M * MIE_EXT * odM));
      acc[c] += Math.exp(-tau) * (BETA_R[c] * dR * pr + BETA_M * dM * pm) * ds;
      acc[c] += (view * (BETA_R[c] * dR + BETA_M * dM) * MULTI_SCATTER[c] * ds) / SUN_E;
    }
    odR += dR * ds * 0.5;
    odM += dM * ds * 0.5;
  }
  for (let c = 0; c < 3; c++) out[c] = acc[c] * SUN_E;
  if (hitsGround) {
    const sunT = sunTransmittance(0);
    for (let c = 0; c < 3; c++) {
      const view = Math.exp(-(BETA_R[c] * odR + BETA_M * MIE_EXT * odM));
      const irradiance = SUN_E * sunT[c] * SUN_DIRECTION.y + SUN_E * 0.06;
      out[c] += ((GROUND_ALBEDO[c] * irradiance) / Math.PI) * view;
    }
  }
  return out;
}

function flatGround(dir, out) {
  const drop = LUT_ALTITUDE - GROUND_ALTITUDE;
  const d = Math.min(drop / Math.max(-dir[1], 1e-3), 60000);
  const sunT = sunTransmittance(GROUND_ALTITUDE);
  const mu = dir[0] * SUN_DIRECTION.x + dir[1] * SUN_DIRECTION.y + dir[2] * SUN_DIRECTION.z;
  const steps = 10;
  const acc = [0, 0, 0];
  for (let i = 0; i < steps; i++) {
    const t = ((i + 0.5) / steps) * d;
    const h = LUT_ALTITUDE + dir[1] * t;
    const [tv, ts, dR, dM] = aerialTerms(LUT_ALTITUDE, h, t);
    for (let c = 0; c < 3; c++) acc[c] += tv[c] * ts[c] * (BETA_R[c] * dR * rayleighPhase(mu) + BETA_M * dM * miePhase(mu));
  }
  const [tv] = aerialTerms(LUT_ALTITUDE, GROUND_ALTITUDE, d);
  for (let c = 0; c < 3; c++) {
    const irradiance = SUN_E * sunT[c] * SUN_DIRECTION.y * 0.85 + SUN_E * 0.07;
    out[c] = acc[c] * (d / steps) * SUN_E + ((GROUND_ALBEDO[c] * irradiance) / Math.PI) * tv[c] + AMBIENT_SCATTER[c] * (1 - tv[c]);
  }
  return out;
}

function densityOD(h0, h1, d, H) {
  const dh = h1 - h0;
  if (Math.abs(dh) < 1) return d * Math.exp(-h0 / H);
  return ((d * H) / dh) * (Math.exp(-h0 / H) - Math.exp(-h1 / H));
}

function aerialTerms(h0, h, t) {
  const odR = densityOD(h0, h, t, H_R);
  const odM = densityOD(h0, h, t, H_M);
  const dR = Math.exp(-h / H_R);
  const dM = Math.exp(-h / H_M);
  const sy = Math.max(SUN_DIRECTION.y, 0.02);
  const tv = BETA_R.map((b) => Math.exp(-(b * odR + BETA_M * MIE_EXT * odM)));
  const ts = BETA_R.map((b) => Math.exp(-(b * H_R * dR + BETA_M * MIE_EXT * H_M * dM) / sy));
  return [tv, ts, dR, dM];
}

const AMBIENT_SCATTER = [0.05, 0.075, 0.13];
const MULTI_SCATTER = [0.25, 0.32, 0.45];

function lutDirection(u, v, out) {
  const phi = (u - 0.5) * Math.PI * 2;
  const s = (v - 0.5) * 2;
  const e = Math.sign(s) * s * s * (Math.PI / 2);
  const ce = Math.cos(e);
  out[0] = Math.cos(phi) * ce;
  out[1] = Math.sin(e);
  out[2] = Math.sin(phi) * ce;
  return out;
}

let lut = null;

export function skyLutData() {
  if (lut) return lut;
  const data = new Float32Array(SKY_LUT_WIDTH * SKY_LUT_HEIGHT * 4);
  const dir = [0, 0, 0];
  const col = [0, 0, 0];
  for (let j = 0; j < SKY_LUT_HEIGHT; j++) {
    const v = (j + 0.5) / SKY_LUT_HEIGHT;
    for (let i = 0; i < SKY_LUT_WIDTH; i++) {
      const u = (i + 0.5) / SKY_LUT_WIDTH;
      lutDirection(u, v, dir);
      if (dir[1] < -0.002) flatGround(dir, col);
      else integrate(dir, LUT_ALTITUDE, col);
      const k = (j * SKY_LUT_WIDTH + i) * 4;
      data[k] = col[0];
      data[k + 1] = col[1];
      data[k + 2] = col[2];
      data[k + 3] = 1;
    }
  }
  lut = data;
  return lut;
}

let lutTexture = null;

export function skyLutTexture() {
  if (lutTexture) return lutTexture;
  const data = skyLutData();
  const half = new Uint16Array(data.length);
  for (let i = 0; i < data.length; i++) half[i] = THREE.DataUtils.toHalfFloat(Math.min(data[i], 60000));
  lutTexture = new THREE.DataTexture(half, SKY_LUT_WIDTH, SKY_LUT_HEIGHT, THREE.RGBAFormat, THREE.HalfFloatType);
  lutTexture.wrapS = THREE.RepeatWrapping;
  lutTexture.wrapT = THREE.ClampToEdgeWrapping;
  lutTexture.magFilter = THREE.LinearFilter;
  lutTexture.minFilter = THREE.LinearFilter;
  lutTexture.generateMipmaps = false;
  lutTexture.needsUpdate = true;
  return lutTexture;
}

function averageSky(minY, maxY) {
  const data = skyLutData();
  const sum = [0, 0, 0];
  let weight = 0;
  const dir = [0, 0, 0];
  for (let j = 0; j < SKY_LUT_HEIGHT; j++) {
    for (let i = 0; i < SKY_LUT_WIDTH; i += 2) {
      lutDirection((i + 0.5) / SKY_LUT_WIDTH, (j + 0.5) / SKY_LUT_HEIGHT, dir);
      if (dir[1] < minY || dir[1] > maxY) continue;
      const w = Math.abs(dir[1]) + 0.05;
      const k = (j * SKY_LUT_WIDTH + i) * 4;
      sum[0] += data[k] * w;
      sum[1] += data[k + 1] * w;
      sum[2] += data[k + 2] * w;
      weight += w;
    }
  }
  return new THREE.Color(sum[0] / weight, sum[1] / weight, sum[2] / weight);
}

let cachedAmbient = null;

export function skyAmbient() {
  if (cachedAmbient) return cachedAmbient;
  cachedAmbient = { sky: averageSky(0, 1), ground: averageSky(-1, -0.02), horizon: averageSky(0, 0.08) };
  return cachedAmbient;
}

export function sunLightColor(altitude = 2500) {
  const t = sunTransmittance(altitude);
  const c = new THREE.Color(t[0], t[1], t[2]);
  const peak = Math.max(t[0], t[1], t[2]);
  return { color: c.clone().multiplyScalar(1 / peak), intensity: SUN_E * peak };
}

export const scatterGLSL = `
const vec3 BETA_R = vec3(${BETA_R.map((b) => b.toExponential(4)).join(', ')});
const float BETA_M = ${BETA_M.toExponential(4)};
const float MIE_EXT = ${MIE_EXT.toFixed(3)};
const float H_R = ${H_R.toFixed(1)};
const float H_M = ${H_M.toFixed(1)};
const float MIE_G = ${G.toFixed(3)};
const vec3 AMBIENT_SCATTER = vec3(${AMBIENT_SCATTER.map((v) => v.toFixed(4)).join(', ')});
uniform vec3 scatterSun;
uniform float scatterE;
uniform sampler2D skyLut;

float densityOD(float h0, float h1, float d, float H) {
  float dh = h1 - h0;
  if (abs(dh) < 1.0) return d * exp(-h0 / H);
  return d * H / dh * (exp(-h0 / H) - exp(-h1 / H));
}

float rayleighPhase(float mu) {
  return 0.0596831 * (1.0 + mu * mu);
}

float miePhase(float mu) {
  float g2 = MIE_G * MIE_G;
  return 0.1193662 * (1.0 - g2) / (2.0 + g2) * (1.0 + mu * mu) / pow(1.0 + g2 - 2.0 * MIE_G * mu, 1.5);
}

vec3 aerialPerspective(vec3 cam, vec3 p, out vec3 transmittance) {
  vec3 v = p - cam;
  float d = max(length(v), 1e-3);
  vec3 dir = v / d;
  float mu = dot(dir, scatterSun);
  float pr = rayleighPhase(mu);
  float pm = miePhase(mu);
  float sy = max(scatterSun.y, 0.02);
  float h0 = max(cam.y, 0.0);
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 5; i++) {
    float t = d * (float(i) + 0.5) / 5.0;
    float h = max(h0 + dir.y * t, 0.0);
    float dR = exp(-h / H_R);
    float dM = exp(-h / H_M);
    vec3 tv = exp(-(BETA_R * densityOD(h0, h, t, H_R) + BETA_M * MIE_EXT * densityOD(h0, h, t, H_M)));
    vec3 ts = exp(-(BETA_R * H_R * dR + BETA_M * MIE_EXT * H_M * dM) / sy);
    acc += tv * ts * (BETA_R * dR * pr + BETA_M * dM * pm);
  }
  float h1 = max(p.y, 0.0);
  transmittance = exp(-(BETA_R * densityOD(h0, h1, d, H_R) + BETA_M * MIE_EXT * densityOD(h0, h1, d, H_M)));
  return acc * (d / 5.0) * scatterE + AMBIENT_SCATTER * (1.0 - transmittance);
}

vec2 skyLutUv(vec3 d) {
  float u = atan(d.z, d.x) / 6.2831853 + 0.5;
  float e = asin(clamp(d.y, -1.0, 1.0));
  float v = 0.5 + 0.5 * sign(e) * sqrt(abs(e) / 1.5707963);
  return vec2(u, v);
}

vec3 skyRadiance(vec3 d) {
  return texture2D(skyLut, skyLutUv(d)).rgb;
}
`;

export function scatterUniforms() {
  return {
    scatterSun: { value: SUN_DIRECTION.clone() },
    scatterE: { value: SUN_E },
    skyLut: { value: skyLutTexture() },
  };
}

export function terrainSunIrradiance(altitude) {
  const t = sunTransmittance(altitude);
  return new THREE.Color(t[0] * SUN_E, t[1] * SUN_E, t[2] * SUN_E);
}
