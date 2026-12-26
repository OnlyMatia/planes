import * as THREE from 'three';

export const ENGINE_RADII = {
  fighter: [0.38, 0.38],
  interceptor: [0.56, 0.15, 0.15],
  gunship: [0.76, 0.55, 0.76, 0.55],
  bomber: [0.5, 0.5],
  raza: [0.35, 0.35],
  konjic: [0.3, 0.3],
  narval: [0.46, 0.46, 0.46],
  jez: [0.48, 0.48],
};

export const NOZZLE_OFFSET = 0.23;

export function engineRadii(engines, classId, radii, scale = 1) {
  const table = radii || (classId && ENGINE_RADII[classId]) || null;
  return engines.map((_, i) => (table && table[i] != null ? table[i] : 0.4) * scale);
}

export function createPlumeGeometry() {
  const g = new THREE.CylinderGeometry(1, 1, 1, 20, 1, false);
  g.rotateX(Math.PI / 2);
  g.translate(0, 0, -0.5);
  return g;
}

const vertexShader = `
uniform vec3 dims;
varying vec3 vLocal;
varying vec3 vCam;
void main() {
  vLocal = position * dims;
  vCam = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz * dims;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const fragmentShader = `
uniform vec3 dims;
uniform float radius;
uniform float core;
uniform float flame;
uniform float diamonds;
uniform float time;
uniform float seed;
uniform vec3 coreColor;
uniform vec3 flameColor;
uniform vec3 diamondColor;
varying vec3 vLocal;
varying vec3 vCam;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

vec3 emission(vec3 p, float L) {
  float s = -p.z;
  float r = length(p.xy);
  float u = s / L;
  float R = radius;
  float turb = vnoise(vec2(s * 3.0 / R - time * 45.0, atan(p.y, p.x) * 1.5 + seed));
  float rc = R * mix(0.8, 0.3, clamp(u * 1.6, 0.0, 1.0));
  float c = exp(-r * r / (rc * rc) * 2.4) * exp(-u * 3.2);
  float ro = R * mix(0.85, 1.55, u) * (0.9 + 0.2 * turb);
  float fl = exp(-r * r / (ro * ro) * 2.2) * smoothstep(0.0, 0.07, u) * (1.0 - smoothstep(0.4, 1.0, u)) * (0.65 + 0.35 * turb);
  float dia = 0.0;
  for (int k = 0; k < 5; k++) {
    float fk = float(k);
    float sk = R * (1.0 + 2.0 * fk);
    float a = R * (0.62 - 0.04 * fk);
    float b = R * (0.5 - 0.06 * fk);
    float d = abs(s - sk) / a + r / b;
    dia += smoothstep(1.0, 0.1, d) * pow(0.8, fk);
  }
  dia *= 1.0 - smoothstep(0.7, 0.95, u);
  return coreColor * c * core + flameColor * fl * flame + diamondColor * dia * diamonds;
}

void main() {
  float L = dims.z;
  float Rb = dims.x;
  vec3 rd = normalize(vLocal - vCam);
  vec3 ro = vCam;
  float a = dot(rd.xy, rd.xy);
  float t0 = -1e9;
  float t1 = 1e9;
  if (a > 1e-7) {
    float b = 2.0 * dot(ro.xy, rd.xy);
    float c = dot(ro.xy, ro.xy) - Rb * Rb;
    float disc = b * b - 4.0 * a * c;
    if (disc <= 0.0) discard;
    float sq = sqrt(disc);
    t0 = (-b - sq) / (2.0 * a);
    t1 = (-b + sq) / (2.0 * a);
  } else if (dot(ro.xy, ro.xy) > Rb * Rb) {
    discard;
  }
  float tz0 = -1e9;
  float tz1 = 1e9;
  if (abs(rd.z) > 1e-6) {
    float za = (0.0 - ro.z) / rd.z;
    float zb = (-L - ro.z) / rd.z;
    tz0 = min(za, zb);
    tz1 = max(za, zb);
  } else if (ro.z > 0.0 || ro.z < -L) {
    discard;
  }
  float tn = max(max(t0, tz0), 0.0);
  float tf = min(t1, tz1);
  if (tf <= tn) discard;
  float dt = (tf - tn) / 24.0;
  float jitter = hash(gl_FragCoord.xy + seed);
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 24; i++) {
    vec3 p = ro + rd * (tn + (float(i) + jitter) * dt);
    acc += emission(p, L);
  }
  acc *= dt * (0.4 / radius);
  gl_FragColor = vec4(acc, 1.0);
}`;

export function createPlumeMaterial(radius, seed, color) {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      dims: { value: new THREE.Vector3(1, 1, 1) },
      radius: { value: radius },
      core: { value: 0 },
      flame: { value: 0 },
      diamonds: { value: 0 },
      time: { value: 0 },
      seed: { value: seed },
      coreColor: { value: new THREE.Color(0.55, 0.75, 1.0).multiplyScalar(10) },
      flameColor: { value: new THREE.Color(color).multiplyScalar(1.6) },
      diamondColor: { value: new THREE.Color(1.0, 0.9, 0.72).multiplyScalar(26) },
    },
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    fog: false,
  });
}
