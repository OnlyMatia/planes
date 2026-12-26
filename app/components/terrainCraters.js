import * as THREE from 'three';
import { buildDents, dents, DENT_CELL, DENT_FLOOR, DENT_ROWS, DENT_SHAPE, DENT_SIZE } from './terrainDents.js';

const f = (v) => v.toFixed(4);

const texture = new THREE.DataTexture(dents.data, DENT_SIZE, DENT_SIZE, THREE.RGBAFormat, THREE.FloatType);
texture.magFilter = THREE.NearestFilter;
texture.minFilter = THREE.NearestFilter;
texture.generateMipmaps = false;
texture.needsUpdate = true;

export const craterUniforms = {
  dentTex: { value: texture },
  dentCount: { value: 0 },
};

let last = -1;

export function updateCraters(now) {
  if (dents.dirty && (now - last > 0.12 || now < last)) buildDents();
  if (!dents.urgent) return;
  dents.urgent = false;
  last = now;
  texture.needsUpdate = true;
  craterUniforms.dentCount.value = dents.used;
}

export const craterGLSL = `
uniform sampler2D dentTex;
uniform float dentCount;

vec4 dentRead(int i, int row) {
  return texelFetch(dentTex, ivec2(i & ${DENT_SIZE - 1}, row + i / ${DENT_SIZE}), 0);
}

ivec2 dentCell(vec2 xz) {
  vec2 c = floor(mod(xz, worldSize) / ${f(DENT_CELL)});
  int h = (int(c.x) * 73 + int(c.y) * 179) & 8191;
  for (int k = 0; k < 24; k++) {
    vec4 s = dentRead((h + k) & 8191, 0);
    if (s.w < 0.5) break;
    if (s.x == c.x && s.y == c.y) return ivec2(int(s.z), int(s.w));
  }
  return ivec2(0);
}

int dentId(int k) {
  vec4 four = dentRead(k >> 2, ${DENT_ROWS.list});
  int c = k & 3;
  return int((c == 0 ? four.x : c == 1 ? four.y : c == 2 ? four.z : four.w) + 0.5);
}

vec2 dentOffset(vec2 xz, vec2 at) {
  vec2 d = xz - at;
  return d - worldSize * floor(d / worldSize + 0.5);
}

float dentWobble(float a, float seed) {
  float s = seed * 6.2831853;
  return 1.0 + 0.085 * sin(3.0 * a + s) + 0.055 * sin(5.0 * a + s * 2.7) + 0.035 * sin(9.0 * a + s * 5.1);
}

float dentShape(float t, float depth) {
  float e = (t - 1.1) / 0.25;
  float rim = 0.26 * depth * exp(-e * e) * (1.0 - smoothstep(1.3, ${f(DENT_SHAPE)}, t));
  return t < 1.0 ? rim - depth * pow(1.0 - t * t, 1.25) : rim;
}

float dentHeight(vec2 xz, float grain) {
  ivec2 c = dentCell(xz);
  float sum = 0.0;
  for (int k = 0; k < c.y; k++) {
    int id = dentId(c.x + k) * 4;
    vec4 a = dentRead(id, ${DENT_ROWS.items});
    vec2 d = dentOffset(xz, a.xy);
    if (dot(d, d) > a.w * a.w) continue;
    vec4 b = dentRead(id + 1, ${DENT_ROWS.items});
    if (b.x <= 0.0) break;
    vec4 e = dentRead(id + 2, ${DENT_ROWS.items});
    vec2 q = vec2(dot(d, e.yz) / e.w, d.y * e.y - d.x * e.z);
    float t = length(q) / (a.z * dentWobble(atan(q.y, q.x), b.y));
    if (t < ${f(DENT_SHAPE)}) sum += dentShape(t, b.x) * smoothstep(grain * 0.7, grain * 1.8, a.z);
  }
  return clamp(sum, -${f(DENT_FLOOR)}, 6.0);
}

vec2 dentNear(vec2 xz) {
  vec2 best = vec2(100.0, 0.0);
  ivec2 c = dentCell(xz);
  for (int k = 0; k < c.y; k++) {
    int id = dentId(c.x + k) * 4;
    vec4 a = dentRead(id, ${DENT_ROWS.items});
    vec2 d = dentOffset(xz, a.xy);
    if (dot(d, d) > a.w * a.w) continue;
    vec4 b = dentRead(id + 1, ${DENT_ROWS.items});
    if (b.x <= 0.0) break;
    vec4 e = dentRead(id + 2, ${DENT_ROWS.items});
    vec2 q = vec2(dot(d, e.yz) / e.w, d.y * e.y - d.x * e.z);
    float t = length(q) / (a.z * dentWobble(atan(q.y, q.x), b.y));
    if (t < best.x) best = vec2(t, a.z);
  }
  return best;
}`;

export const craterShadeGLSL = `
struct Dent {
  float height;
  vec2 slope;
  float soil;
  float dust;
  float scorch;
  float glow;
  float shade;
  float pit;
};

Dent dentShading(vec2 xz, float grain, float rough) {
  Dent o;
  o.height = 0.0;
  o.slope = vec2(0.0);
  o.soil = 0.0;
  o.dust = 0.0;
  o.scorch = 0.0;
  o.glow = 0.0;
  o.shade = 0.0;
  o.pit = 0.0;
  ivec2 c = dentCell(xz);
  float tanSun = max(scatterSun.y, 0.02) / max(length(scatterSun.xz), 1e-3);
  vec2 toSun = scatterSun.xz / max(length(scatterSun.xz), 1e-3);
  for (int k = 0; k < c.y; k++) {
    int id = dentId(c.x + k) * 4;
    vec4 a = dentRead(id, ${DENT_ROWS.items});
    vec2 d = dentOffset(xz, a.xy);
    if (dot(d, d) > a.w * a.w) continue;
    vec4 b = dentRead(id + 1, ${DENT_ROWS.items});
    vec4 e = dentRead(id + 2, ${DENT_ROWS.items});
    vec2 q = vec2(dot(d, e.yz) / e.w, d.y * e.y - d.x * e.z);
    float len = max(length(q), 1e-3);
    float ang = atan(q.y, q.x);
    float radius = a.z * dentWobble(ang, b.y);
    float t = len / radius;
    float jag = t * (0.62 + 0.74 * rough);
    float age = max(envTime - e.x, 0.0);
    float burn = b.z * (1.0 - smoothstep(b.x > 0.0 ? 0.12 : 0.3, b.x > 0.0 ? 0.82 : 1.0, jag));
    if (b.x > 0.0) {
      float h = dentShape(t, b.x);
      float dh = (dentShape(t + 0.03, b.x) - dentShape(max(t - 0.03, 0.0), b.x)) / (0.06 * radius);
      vec2 g = q / len * dh;
      g.x /= e.w;
      o.slope += vec2(g.x * e.y - g.y * e.z, g.x * e.z + g.y * e.y) * smoothstep(0.25, 1.0, a.z / grain);
      o.height += h;
      float s = b.y * 6.2831853;
      float ray = sin(ang * 7.0 + s * 3.0) * 0.45 + sin(ang * 12.0 + s * 7.0) * 0.35 + sin(ang * 21.0 + s * 11.0) * 0.25;
      float front = e.w > 1.05 ? 0.35 + 1.1 * max(q.x / len, 0.0) : 1.0;
      o.soil = max(o.soil, 1.0 - smoothstep(1.08, 1.3, jag));
      o.dust = max(o.dust, (smoothstep(0.05, 0.55, ray + rough * 0.9 - 0.42) * 0.95 + 0.12) * (1.0 - smoothstep(1.25, 2.38, t)) * front + (1.0 - smoothstep(1.2, 1.55, jag)) * 0.6);
      burn = max(burn, b.z * 0.42 * (1.0 - smoothstep(0.8, 1.8, t)) * smoothstep(0.42, 0.62, rough));
      o.pit = max(o.pit, 1.0 - smoothstep(0.2, 1.05, t));
      if (t < 1.2) {
        vec2 u = d / (radius * (e.w > 1.05 ? 1.35 : 1.0));
        float along = dot(u, toSun);
        float reach = (-along + sqrt(max(1.12 - dot(u, u) + along * along, 0.0))) * radius;
        float wall = b.x * 0.23 - h;
        o.shade = max(o.shade, smoothstep(-0.12, 0.12, wall / max(reach, 0.5) - tanSun));
      }
    }
    o.scorch = 1.0 - (1.0 - o.scorch) * (1.0 - clamp(burn, 0.0, 1.0));
    float cool = exp(-age * 0.3) * (1.0 - smoothstep(9.0, 14.0, age));
    o.glow = max(o.glow, b.w * cool * (1.0 - smoothstep(0.1, 0.92, jag)));
  }
  o.height = clamp(o.height, -${f(DENT_FLOOR)}, 6.0);
  return o;
}`;
