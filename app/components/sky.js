import * as THREE from 'three';
import { scatterGLSL, scatterUniforms, skyAmbient, SUN_DIRECTION, sunLightColor } from './scatter.js';

export const SUN_DIR = SUN_DIRECTION;
const sun = sunLightColor(2500);
export const SUN_COLOR = sun.color;
export const SUN_INTENSITY = sun.intensity;
const ambient = skyAmbient();
export const AMBIENT_TOP = ambient.sky.clone();
export const AMBIENT_BOTTOM = ambient.ground.clone();
export const HAZE_COLOR = ambient.horizon.clone();
export const FLASH_COLOR = new THREE.Color('#d6deff');

export const skyGLSL = `
${scatterGLSL}
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform float skyFlash;
uniform float sunDisk;

vec3 skyColor(vec3 d) {
  vec3 col = skyRadiance(d);
  float s = dot(d, sunDir);
  float disk = smoothstep(0.999978, 0.999992, s);
  float limb = 0.6 + 0.4 * smoothstep(0.999978, 0.9999985, s);
  col += sunColor * disk * limb * 30.0 * sunDisk * step(0.0, d.y + 0.01);
  col += vec3(0.5, 0.55, 0.7) * skyFlash * (0.3 + 0.7 * smoothstep(-0.2, 0.4, d.y));
  return col;
}`;

export function skyUniforms() {
  return {
    ...scatterUniforms(),
    sunDir: { value: SUN_DIR.clone() },
    sunColor: { value: SUN_COLOR.clone().multiplyScalar(SUN_INTENSITY) },
    skyFlash: { value: 0 },
    sunDisk: { value: 1 },
  };
}
