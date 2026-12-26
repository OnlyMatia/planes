import * as THREE from 'three';
import { env } from './environment.js';
import { atmosphereUniforms, scatterGLSL } from './scatter.js';

export const START_DIR = env.sunDir.clone();
export const FLASH_COLOR = new THREE.Color('#d6deff');

export const skyDiskUniforms = {
  sunDir: { value: env.sunDir },
  sunColor: { value: env.sunDisk },
  moonDir: { value: env.moonDir },
  moonColor: { value: env.moonDisk },
  starTurn: { value: 0 },
};

export const skyGLSL = `
${scatterGLSL}
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform vec3 moonDir;
uniform vec3 moonColor;
uniform float starTurn;
uniform float skyFlash;
uniform float sunDisk;

float skyHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

vec3 starField(vec3 d) {
  float c = cos(starTurn);
  float s = sin(starTurn);
  d = vec3(d.x * c - d.y * s, d.x * s + d.y * c, d.z);
  vec3 col = vec3(0.0);
  for (int layer = 0; layer < 2; layer++) {
    float scale = layer == 0 ? 90.0 : 190.0;
    vec3 q = d * scale;
    vec3 cell = floor(q);
    float h = skyHash(cell);
    float keep = layer == 0 ? 0.972 : 0.955;
    if (h > keep) {
      vec3 o = vec3(skyHash(cell + 7.1), skyHash(cell + 3.7), skyHash(cell + 11.9)) * 0.6 + 0.2;
      float r = length(q - cell - o);
      float power = pow((h - keep) / (1.0 - keep), 3.0) * (layer == 0 ? 1.0 : 0.32) + 0.08;
      float twinkle = 0.75 + 0.25 * sin(envTime * (2.0 + h * 40.0) + h * 400.0);
      vec3 tint = mix(vec3(1.0, 0.82, 0.66), vec3(0.72, 0.84, 1.0), skyHash(cell + 21.3));
      col += tint * power * twinkle * smoothstep(0.16, 0.02, r);
    }
  }
  float band = exp(-pow(dot(d, normalize(vec3(0.35, 0.42, 0.84))) * 3.6, 2.0));
  float lanes = 0.62 + 0.38 * sin(d.x * 17.0 + sin(d.y * 23.0) * 1.7) * sin(d.z * 13.0 + d.x * 9.0);
  col += vec3(0.011, 0.013, 0.018) * band * lanes;
  return col;
}

vec3 moonDiskColor(vec3 d) {
  float s = dot(d, moonDir);
  if (s < 0.99955) return moonColor * pow(max(s, 0.0), 900.0) * 0.02;
  vec3 side = normalize(cross(moonDir, vec3(0.0, 1.0, 0.0)));
  vec3 top = cross(side, moonDir);
  vec2 q = vec2(dot(d, side), dot(d, top)) / 0.0165;
  float r = length(q);
  float body = smoothstep(1.0, 0.94, r);
  float mare = 0.0;
  mare += smoothstep(0.42, 0.18, length(q - vec2(-0.28, 0.32)));
  mare += smoothstep(0.34, 0.12, length(q - vec2(0.22, 0.38))) * 0.8;
  mare += smoothstep(0.4, 0.15, length(q - vec2(-0.42, -0.08))) * 0.7;
  mare += smoothstep(0.26, 0.1, length(q - vec2(0.42, 0.02))) * 0.8;
  float crater = smoothstep(0.12, 0.05, length(q - vec2(-0.08, -0.62))) * 0.35;
  float grain = skyHash(vec3(floor(q * 22.0), 5.0)) * 0.08;
  float limb = sqrt(max(1.0 - r * r, 0.0));
  return moonColor * (body * (0.82 - min(mare, 1.0) * 0.34 + crater - grain) * (0.55 + 0.45 * limb) * 2.6 + 0.02);
}

vec3 skyColor(vec3 d) {
  vec3 col = skyRadiance(d);
  float above = smoothstep(-0.01, 0.03, d.y);
  if (sunDisk > 0.0) {
    float s = dot(d, sunDir);
    float disk = smoothstep(0.99996, 0.999985, s);
    float limb = 0.6 + 0.4 * smoothstep(0.99996, 0.999998, s);
    float clear = 1.0 - min(rainAmount * 1.2, 1.0);
    col += sunColor * disk * limb * 30.0 * sunDisk * step(0.0, d.y + 0.01) * (0.1 + 0.9 * clear);
    if (nightAmount > 0.0) {
      vec3 moon = moonDiskColor(d) * sunDisk * above;
      float cover = smoothstep(0.99985, 0.99988, dot(d, moonDir));
      col += moon * (0.25 + 0.75 * nightAmount);
      col += starField(d) * nightAmount * nightAmount * above * clear * 1.1 * (1.0 - cover);
    }
  }
  col += vec3(0.5, 0.55, 0.7) * skyFlash * (0.3 + 0.7 * smoothstep(-0.2, 0.4, d.y));
  return col;
}`;

export function skyUniforms() {
  return {
    ...atmosphereUniforms,
    ...skyDiskUniforms,
    skyFlash: { value: 0 },
    sunDisk: { value: 1 },
  };
}
