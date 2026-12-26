import * as THREE from 'three';
import { env } from './environment.js';

export const SKY_LUT_WIDTH = 192;
export const SKY_LUT_HEIGHT = 96;

const BETA_R = [5.802e-6, 13.558e-6, 33.1e-6];
const BETA_M = 7.0e-6;
const MIE_EXT = 1.11;
const H_R = 8000;
const H_M = 1300;
const G = 0.76;

export const skyLutTarget = new THREE.WebGLRenderTarget(SKY_LUT_WIDTH, SKY_LUT_HEIGHT, {
  type: THREE.HalfFloatType,
  format: THREE.RGBAFormat,
  depthBuffer: false,
  wrapS: THREE.RepeatWrapping,
  wrapT: THREE.ClampToEdgeWrapping,
  minFilter: THREE.LinearFilter,
  magFilter: THREE.LinearFilter,
});

export const atmosphereUniforms = {
  scatterSun: { value: env.lightDir },
  scatterE: { value: env.scatterLight },
  airAmbient: { value: env.airAmbient },
  haze: { value: 1 },
  skyLut: { value: skyLutTarget.texture },
  ambSky: { value: env.ambientSky },
  ambGround: { value: env.ambientGround },
  wetness: { value: 0 },
  rainAmount: { value: 0 },
  nightAmount: { value: 0 },
  envFlash: { value: 0 },
  envTime: { value: 0 },
};

export const scatterGLSL = `
const vec3 BETA_R = vec3(${BETA_R.map((b) => b.toExponential(4)).join(', ')});
const float BETA_M = ${BETA_M.toExponential(4)};
const float MIE_EXT = ${MIE_EXT.toFixed(3)};
const float H_R = ${H_R.toFixed(1)};
const float H_M = ${H_M.toFixed(1)};
const float MIE_G = ${G.toFixed(3)};
uniform vec3 scatterSun;
uniform vec3 scatterE;
uniform vec3 airAmbient;
uniform float haze;
uniform sampler2D skyLut;
uniform vec3 ambSky;
uniform vec3 ambGround;
uniform float wetness;
uniform float rainAmount;
uniform float nightAmount;
uniform float envFlash;
uniform float envTime;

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

vec3 lightExtinction(float h) {
  float sy = max(scatterSun.y, 0.0) + 0.05 * (1.0 - clamp(scatterSun.y * 4.0, 0.0, 1.0));
  return exp(-(BETA_R * H_R * exp(-h / H_R) + BETA_M * min(haze, 5.0) * MIE_EXT * H_M * exp(-h / H_M)) / sy);
}

vec3 lightIrradiance(float height) {
  return lightExtinction(max(height, 0.0)) * scatterE;
}

vec3 aerialPerspective(vec3 cam, vec3 p, out vec3 transmittance) {
  vec3 v = p - cam;
  float d = max(length(v), 1e-3);
  vec3 dir = v / d;
  float mu = dot(dir, scatterSun);
  float pr = rayleighPhase(mu);
  float pm = miePhase(mu);
  float mie = BETA_M * haze;
  float h0 = max(cam.y, 0.0);
  vec3 acc = vec3(0.0);
  float previous = 0.0;
  for (int i = 0; i < 5; i++) {
    float f = (float(i) + 0.5) / 5.0;
    float next = (float(i) + 1.0) / 5.0;
    next *= next;
    float t = d * f * f;
    float h = max(h0 + dir.y * t, 0.0);
    float dR = exp(-h / H_R);
    float dM = exp(-h / H_M);
    vec3 tv = exp(-(BETA_R * densityOD(h0, h, t, H_R) + mie * MIE_EXT * densityOD(h0, h, t, H_M)));
    acc += tv * lightExtinction(h) * (BETA_R * dR * pr + mie * dM * pm) * (next - previous);
    previous = next;
  }
  float h1 = max(p.y, 0.0);
  transmittance = exp(-(BETA_R * densityOD(h0, h1, d, H_R) + mie * MIE_EXT * densityOD(h0, h1, d, H_M)));
  return acc * d * scatterE + (airAmbient + vec3(0.5, 0.56, 0.7) * envFlash) * (1.0 - transmittance);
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
