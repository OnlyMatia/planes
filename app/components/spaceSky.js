import * as THREE from 'three';

export const SPACE_SUN_DIR = new THREE.Vector3(0.55, 0.35, 0.2).normalize();
export const SPACE_SUN_COLOR = new THREE.Color('#fff1dc');
const PLANET_DIR = new THREE.Vector3(-0.35, -0.45, 0.8).normalize();

export const spaceGLSL = `
uniform vec3 sunDir;
uniform vec3 planetDir;

float hash31(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash31(i), hash31(i + vec3(1, 0, 0)), f.x), mix(hash31(i + vec3(0, 1, 0)), hash31(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash31(i + vec3(0, 0, 1)), hash31(i + vec3(1, 0, 1)), f.x), mix(hash31(i + vec3(0, 1, 1)), hash31(i + vec3(1, 1, 1)), f.x), f.y),
    f.z
  );
}

float fbm(vec3 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    s += vnoise(p) * a;
    p *= 2.03;
    a *= 0.5;
  }
  return s;
}

float stars(vec3 d, float scale, float threshold) {
  vec3 p = d * scale;
  vec3 cell = floor(p);
  float h = hash31(cell);
  if (h < threshold) return 0.0;
  vec3 center = cell + 0.5 + (vec3(hash31(cell + 3.1), hash31(cell + 7.7), hash31(cell + 1.3)) - 0.5) * 0.6;
  float dist = length(p - center);
  return smoothstep(0.18, 0.0, dist) * (h - threshold) / (1.0 - threshold);
}

vec3 spaceColor(vec3 d) {
  vec3 col = vec3(0.004, 0.005, 0.009);
  float n = fbm(d * 2.2 + vec3(4.0, 1.0, 7.0));
  float n2 = fbm(d * 4.5 - vec3(2.0));
  col += vec3(0.09, 0.03, 0.12) * pow(n, 3.0) * 1.4;
  col += vec3(0.02, 0.07, 0.11) * pow(n2, 4.0) * 1.6;
  col += vec3(1.0, 0.95, 0.9) * stars(d, 260.0, 0.985) * 3.0;
  col += vec3(0.8, 0.85, 1.0) * stars(d, 700.0, 0.992) * 1.6;
  float s = max(dot(d, sunDir), 0.0);
  col += vec3(1.0, 0.92, 0.8) * (pow(s, 600.0) * 30.0 + pow(s, 40.0) * 0.25 + pow(s, 6.0) * 0.03);

  float R = 0.42;
  float b = dot(d, planetDir);
  float c = 1.0 - R * R;
  float disc = b * b - c;
  if (disc > 0.0 && b > 0.0) {
    float t = b - sqrt(disc);
    vec3 hit = d * t;
    vec3 normal = normalize(hit - planetDir);
    float light = max(dot(normal, sunDir), 0.0);
    float bands = fbm(vec3(normal.y * 9.0, normal.x * 1.5, normal.z * 1.5));
    vec3 surface = mix(vec3(0.18, 0.12, 0.09), vec3(0.5, 0.38, 0.28), bands);
    surface = mix(surface, vec3(0.12, 0.2, 0.3), smoothstep(0.55, 0.75, fbm(normal * 4.0)));
    float rim = pow(1.0 - max(dot(normal, -d), 0.0), 3.0);
    col = surface * (light * 1.1 + 0.015) + vec3(0.3, 0.5, 0.9) * rim * (0.2 + light) * 0.8;
  } else {
    float edge = acos(clamp(b, -1.0, 1.0)) - asin(R);
    col += vec3(0.25, 0.45, 0.9) * exp(-max(edge, 0.0) * 60.0) * 0.25 * max(dot(planetDir, sunDir) + 0.6, 0.0);
  }
  return col;
}`;

export function spaceUniforms() {
  return {
    sunDir: { value: SPACE_SUN_DIR.clone() },
    planetDir: { value: PLANET_DIR.clone() },
  };
}
