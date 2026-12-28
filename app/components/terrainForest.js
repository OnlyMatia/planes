import * as THREE from 'three';
import { QUALITY } from './settings.js';
import { skyGLSL } from './sky.js';
import { battleClearGLSL } from './battleClear.js';
import { BASE_SITE, FOREST, TERRAIN } from './terrain.js';
import { craterGLSL } from './terrainCraters.js';
import { regionGLSL } from './terrainRegion.js';
import { cloudShadowGLSL } from './terrainShader.js';
import { terrainShadowGLSL } from './terrainShadow.js';

const SKIRTS = 8;
const SPOKES = 9;
const TRUNK_SIDES = 4;
const RING = SPOKES + 1;
const VERTS = SKIRTS * RING * 2 + (TRUNK_SIDES + 1) * 2;
const SPECIES = 4;
const FRAMES = 5;
const FALL = [[2, 1.25, 0.5], [2.1, 0.88, 0.4], [1.75, 0.55, 0.36], [1.1, 1.05, 0.8], [1.5, 1.2, 0.6]];
const ROWS = SPECIES + 6;
const EXTENT = 0.56;
const CLUMP_SIZE = 38;
const SPACING = 8;
const CLUMP_SPACING = 32;
const MIDDLE_SPACING = 16;
const GROVE = 128;
const COVER = 0.82;
const SHIFT = 0.45;

function forestQuality(level) {
  const amount = (QUALITY[level] || QUALITY.high).trees ?? 1;
  const reach = Math.pow(amount, 0.7);
  const near = amount > 0.5;
  return {
    mesh: near ? 160 * reach : 0,
    trees: 700 * reach,
    middle: 1950 * reach,
    clumps: 6200 * reach,
    shadows: near ? 420 * reach : 0,
    longShadows: near ? 1500 * reach : 0,
    cell: amount > 0.9 ? 160 : near ? 128 : 96,
  };
}

function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const SHAPES = [
  { base: 0.07, top: 1, trunk: 0.014, radius: (t) => 0.175 * Math.pow(1 - t, 0.82) + 0.012, drop: 0.075, inner: 0.16, ragged: 0.12, leaf: 0 },
  { base: 0.1, top: 1, trunk: 0.013, radius: (t) => 0.125 * Math.pow(1 - t, 0.62) + 0.012, drop: 0.05, inner: 0.18, ragged: 0.2, leaf: 0 },
  { base: 0.34, top: 1, trunk: 0.017, radius: (t) => 0.2 * Math.pow(Math.sin(Math.PI * (0.16 + 0.8 * t)), 0.8) + 0.01, drop: 0.012, inner: 0.1, ragged: 0.34, leaf: 0 },
  { base: 0.1, top: 0.99, trunk: 0.022, radius: (t) => 0.34 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.1 + 0.9 * Math.pow(t, 0.86))), 0.6) + 0.004, drop: 0, inner: 1, ragged: 0.27, leaf: 1 },
];

function treeTables() {
  const data = new Float32Array(VERTS * SPECIES * 2 * 4);
  const index = [];
  for (let s = 0; s < SKIRTS; s++) {
    for (let k = 0; k < SPOKES; k++) {
      const a = s * RING * 2 + k * 2;
      index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  }
  const trunkAt = SKIRTS * RING * 2;
  for (let k = 0; k < TRUNK_SIDES; k++) {
    const a = trunkAt + k * 2;
    index.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
  }
  const put = (row, v, p, n, u, along) => {
    const o = (row * 2 * VERTS + v) * 4;
    const q = ((row * 2 + 1) * VERTS + v) * 4;
    data[o] = p[0];
    data[o + 1] = p[1];
    data[o + 2] = p[2];
    data[o + 3] = along;
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    data[q] = n[0] / l;
    data[q + 1] = n[1] / l;
    data[q + 2] = n[2] / l;
    data[q + 3] = u;
  };
  SHAPES.forEach((shape, row) => {
    const rand = seeded(row * 77 + 5);
    const lumps = Array.from({ length: (SKIRTS + 1) * SPOKES }, () => 1 + (rand() - 0.5) * 2 * shape.ragged);
    const span = shape.top - shape.base;
    const lean = [(rand() - 0.5) * 0.03, (rand() - 0.5) * 0.03];
    for (let s = 0; s < SKIRTS; s++) {
      const t0 = Math.pow(s / SKIRTS, 0.92);
      const t1 = Math.pow((s + 1) / SKIRTS, 0.92);
      const spin = shape.leaf ? 0 : rand() * 6.28;
      for (let k = 0; k <= SPOKES; k++) {
        const kk = k % SPOKES;
        const ang = (k / SPOKES) * Math.PI * 2 + spin;
        const c = Math.cos(ang);
        const z = Math.sin(ang);
        const v = (s * RING + k) * 2;
        const u = s * 3.17 + k / SPOKES;
        if (shape.leaf) {
          const r0 = shape.radius(t0) * lumps[s * SPOKES + kk];
          const r1 = s === SKIRTS - 1 ? 0.002 : shape.radius(t1) * lumps[(s + 1) * SPOKES + kk];
          const y0 = shape.base + span * t0 + (lumps[s * SPOKES + ((kk + 3) % SPOKES)] - 1) * 0.09;
          const y1 = s === SKIRTS - 1 ? shape.top : shape.base + span * t1 + (lumps[(s + 1) * SPOKES + ((kk + 3) % SPOKES)] - 1) * 0.09;
          const n0 = [c, (t0 - 0.42) * 2, z];
          const n1 = [c * (s === SKIRTS - 1 ? 0.05 : 1), (t1 - 0.42) * 2, z * (s === SKIRTS - 1 ? 0.05 : 1)];
          put(row, v, [c * r1, y1, z * r1], n1, u, 0.5);
          put(row, v + 1, [c * r0, y0, z * r0], n0, u, 0.5);
          continue;
        }
        const radius = shape.radius(t0) * lumps[s * SPOKES + kk];
        const y = shape.base + span * t0;
        const rise = Math.max(span * (t1 - t0) * 1.5, radius * 0.5);
        const outer = [c * radius + lean[0] * t0, y - shape.drop * (radius / 0.17), z * radius + lean[1] * t0];
        const inner = [c * radius * shape.inner + lean[0] * t1, Math.min(y + rise, 1), z * radius * shape.inner + lean[1] * t1];
        put(row, v, inner, [c * 0.75, 0.75, z * 0.75], u, 0);
        put(row, v + 1, outer, [c * 0.9, 0.5, z * 0.9], u, 1);
      }
    }
    for (let k = 0; k <= TRUNK_SIDES; k++) {
      const ang = (k / TRUNK_SIDES) * Math.PI * 2;
      const c = Math.cos(ang);
      const z = Math.sin(ang);
      const v = trunkAt + k * 2;
      put(row, v, [c * shape.trunk * 1.5, -0.04, z * shape.trunk * 1.5], [c, 0, z], 0, -1);
      put(row, v + 1, [c * shape.trunk * 0.5, 0.82, z * shape.trunk * 0.5], [c, 0, z], 1, -1);
    }
  });
  const texture = new THREE.DataTexture(data, VERTS, SPECIES * 2, THREE.RGBAFormat, THREE.FloatType);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.needsUpdate = true;
  return { texture, index };
}

const treeSurfaceGLSL = `
float leafHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}

float leafNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(leafHash(i), leafHash(i + vec3(1, 0, 0)), f.x), mix(leafHash(i + vec3(0, 1, 0)), leafHash(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(leafHash(i + vec3(0, 0, 1)), leafHash(i + vec3(1, 0, 1)), f.x), mix(leafHash(i + vec3(0, 1, 1)), leafHash(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}

vec4 treeSurface(float species, vec3 p, float u, float along, float facing, inout vec3 n, out float ao) {
  ao = 1.0;
  if (along < -0.5) {
    ao = 0.45 + 0.3 * (1.0 - p.y);
    return vec4(vec3(0.075, 0.055, 0.04) * (0.7 + 0.6 * leafNoise(p * vec3(180.0, 26.0, 180.0))), 1.0);
  }
  float radial = length(p.xz);
  if (species > 2.5) {
    float a = leafNoise(p * 9.0);
    float b = leafNoise(p * 27.0);
    float c = leafNoise(p * 66.0);
    float d = leafNoise(p * 150.0);
    float lump = a * 0.36 + b * 0.32 + c * 0.2 + d * 0.12;
    float cut = 0.36 + 0.26 * (1.0 - smoothstep(0.0, 0.6, facing));
    if (lump < cut) return vec4(0.0);
    n = normalize(n * 0.8 + (vec3(leafNoise(p * 27.0 + 7.0), b, leafNoise(p * 27.0 + 19.0)) - 0.5) * 2.0 + (d - 0.5) * 0.7);
    ao = clamp((lump - 0.33) * 3.2 * (0.55 + 0.6 * p.y), 0.05, 1.0);
    return vec4(mix(vec3(0.022, 0.034, 0.011), vec3(0.068, 0.088, 0.028), clamp((lump - 0.36) * 3.0, 0.0, 1.0)) * (0.8 + 0.4 * d), 1.0);
  }
  float skirt = floor(u / 3.17 + 0.02);
  float turn = u - skirt * 3.17;
  float count = species < 0.5 ? 15.0 : species < 1.5 ? 13.0 : 10.0;
  float x = turn * count;
  float id = floor(x);
  float r = leafHash(vec3(id, skirt, species * 5.0 + 1.0));
  float side = abs(x - id - 0.5) * 2.0;
  float twig = abs(fract(along * 6.0 - side * 1.3 + r) - 0.5) * 2.0;
  float width = mix(1.35, 0.3, along * along) * (0.6 + 0.4 * twig);
  float reach = 0.72 + 0.28 * r;
  if (side > width || along > reach) return vec4(0.0);
  float tip = along / reach;
  n = normalize(n + vec3(0.0, 0.5 * (1.0 - side), 0.0) + (vec3(r, twig, side) - 0.5) * 0.45);
  ao = clamp(0.16 + 0.72 * tip + 0.2 * (1.0 - side) * tip, 0.0, 1.0);
  vec3 dark = species < 0.5 ? vec3(0.014, 0.026, 0.013) : species < 1.5 ? vec3(0.018, 0.032, 0.018) : vec3(0.024, 0.034, 0.014);
  vec3 light = species < 0.5 ? vec3(0.036, 0.058, 0.026) : species < 1.5 ? vec3(0.036, 0.062, 0.036) : vec3(0.06, 0.076, 0.03);
  return vec4(mix(dark, light, tip * (0.6 + 0.4 * twig)) * (0.8 + 0.4 * r), 1.0);
}`;

const bakeVertex = `
uniform sampler2D treeTex;
uniform float species;
uniform vec4 place;
uniform float turn;
out vec3 vObj;
out vec3 vNormal2;
out float vU;
out float vAlong;
out float vAlt;
out vec3 vCrown;
void main() {
  int v = gl_VertexID;
  vec4 a = texelFetch(treeTex, ivec2(v, int(species) * 2), 0);
  vec4 b = texelFetch(treeTex, ivec2(v, int(species) * 2 + 1), 0);
  float c = cos(turn);
  float s = sin(turn);
  mat2 m = mat2(c, s, -s, c);
  vec3 p = a.xyz;
  p.xz = m * p.xz;
  vec3 n = b.xyz;
  n.xz = m * n.xz;
  vObj = a.xyz;
  vNormal2 = n;
  vCrown = normalize(vec3(p.x, (p.y - 0.34) * 0.42, p.z) + vec3(1e-4));
  vU = b.w;
  vAlong = a.w;
  vAlt = p.y * place.w + place.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(p * place.w + place.xyz, 1.0);
}`;

const bakeFragment = `
uniform float species;
uniform float shade;
uniform vec3 tone;
in vec3 vObj;
in vec3 vNormal2;
in float vU;
in float vAlong;
in float vAlt;
in vec3 vCrown;
layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outNormal;
${treeSurfaceGLSL}
void main() {
  vec3 n = normalize(vNormal2);
  vec3 view = normalize((viewMatrix * vec4(n, 0.0)).xyz);
  float ao;
  vec4 s = treeSurface(species, vObj, vU, vAlong, abs(view.z), n, ao);
  if (s.a < 0.5) discard;
  if (vAlong > -0.5) n = normalize(mix(n, vCrown, 0.6));
  view = normalize((viewMatrix * vec4(n, 0.0)).xyz);
  if (view.z < 0.0) view.z = -view.z * 0.5;
  view = normalize(view);
  ao *= mix(1.0, smoothstep(-0.12, 0.75, vAlt), shade);
  outColor = vec4(sqrt(s.rgb * tone * 4.0), 1.0);
  outNormal = vec4(view.xy * 0.5 + 0.5, ao, 1.0);
}`;

export const commonVertex = `
uniform sampler2D heightTex;
uniform sampler2D forestTex;
uniform vec3 camPos;
uniform vec2 gridOrigin;
uniform float gridSize;
uniform float worldSize;
uniform float texelSize;
uniform vec4 ranges;
uniform float gap;
uniform float swell;
uniform vec4 band;

${skyGLSL}
${terrainShadowGLSL}
${cloudShadowGLSL}
${regionGLSL}
${craterGLSL}
${battleClearGLSL}

uvec4 pcg(uvec4 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.w;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v.w += v.y * v.z;
  v ^= v >> 16u;
  v.x += v.y * v.w;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v.w += v.y * v.z;
  return v;
}

vec4 cellRandom(vec2 cell, float spacing, uint salt) {
  float period = worldSize / spacing;
  uvec2 c = uvec2(mod(cell, period) + 0.5);
  return vec4(pcg(uvec4(c, salt, 77u)) >> 8u) / 16777216.0;
}

vec2 cellAt(float spacing) {
  float id = float(gl_InstanceID);
  float row = floor((id + 0.5) / gridSize);
  return gridOrigin + vec2(id - row * gridSize, row);
}

float surfaceAt(vec2 xz, float lod) {
  vec2 g = textureLod(heightTex, xz / worldSize, lod).rg;
  return max(g.x, g.y);
}

float forestAt(vec2 xz, float lod) {
  return textureLod(forestTex, xz / worldSize, lod).r * ${(255 / 252).toFixed(6)};
}

float frostAt(vec3 climate, float h) {
  return max(smoothstep(0.3, 0.75, climate.y) * smoothstep(1000.0, 1250.0, h), smoothstep(1750.0, 2050.0, h) * 0.6);
}

vec3 lowered(vec3 p) {
  vec2 o = p.xz - camPos.xz;
  p.y -= dot(o, o) / 12720000.0;
  return p;
}

struct Tree {
  vec3 base;
  float size;
  float dist;
  float species;
  float grow;
  vec4 r;
  vec4 q;
  vec3 normal;
  vec3 climate;
  float burnt;
};

float groveAt(vec2 xz, float least) {
  vec2 cell = floor(xz / ${GROVE.toFixed(1)});
  vec4 g = cellRandom(cell, ${GROVE.toFixed(1)}, 5u);
  if (g.w > 0.7) return 0.0;
  vec2 centre = (cell + 0.25 + 0.5 * g.xy) * ${GROVE.toFixed(1)};
  float reach = mix(9.0, 46.0, g.z * g.z);
  if (reach < least) return 0.0;
  vec2 o = xz - centre;
  float wob = 1.0 + 0.28 * sin(atan(o.y, o.x) * 3.0 + g.x * 20.0);
  return 1.0 - smoothstep(reach * 0.75, reach, length(o) * wob);
}

bool findTree(out Tree t) {
  vec2 cell = cellAt(gap);
  t.r = cellRandom(cell, gap, 3u);
  vec2 xz = (cell + 0.5 + (t.r.xy - 0.5) * 0.94) * gap;
  float d = forestAt(xz, 0.0);
  float keep = smoothstep(${FOREST.start.toFixed(3)}, ${FOREST.full.toFixed(3)}, d);
  bool lone = t.r.z > keep * 0.97;
  t.climate = climateAt(xz);
  t.q = cellRandom(cell, gap, 9u);
  bool hedge = false;
  if (lone) {
    float luck = fract(t.r.z * 57.31 + t.r.w * 13.7);
    Parcel p = parcelAt(xz);
    if (p.inside > 0.0) {
      if (p.edge > gap * 0.575 || luck > 0.78) return false;
      hedge = true;
      xz = p.snap + (t.r.xy - 0.5) * 1.6;
    } else {
      float grove = groveAt(xz, 0.0) * (1.0 - t.climate.x);
      if (luck > mix(0.027 * swell * swell, 0.6, grove)) return false;
    }
  }
  vec2 gw = textureLod(heightTex, xz / worldSize, 0.0).rg;
  float h = max(gw.x, gw.y);
  vec2 climb = vec2(surfaceAt(xz + vec2(texelSize * 0.5, 0.0), 0.0) - surfaceAt(xz - vec2(texelSize * 0.5, 0.0), 0.0), surfaceAt(xz + vec2(0.0, texelSize * 0.5), 0.0) - surfaceAt(xz - vec2(0.0, texelSize * 0.5), 0.0)) / texelSize;
  float steep = length(climb);
  if (steep > 1.25) return false;
  t.base = vec3(xz.x, h - 0.35 - steep * 0.4, xz.y);
  t.normal = normalize(vec3(-climb.x, 1.0, -climb.y));
  t.dist = distance(camPos, t.base);
  if (roadDistance(xz) < (hedge ? 5.0 : 7.5)) return false;
  t.burnt = 0.0;
  if (inBattle(xz)) return false;
  if (dentCount > 0.5) {
    float hit = dentNear(xz).x;
    if (hit < 1.4) return false;
    t.burnt = 1.0 - smoothstep(1.7, 2.1, hit + t.r.w * 0.3);
  }
  float high = smoothstep(900.0, 1650.0, h);
  float mixW = clamp(0.3 - high * 0.45 + 0.75 * t.climate.z - t.climate.y + (t.q.y - 0.5) * 0.5, 0.0, 1.0);
  float leafy = mixW * 0.9;
  float rest = (t.q.x - leafy) / max(1.0 - leafy, 0.01);
  t.species = rest < 0.0 ? 3.0 : rest < 0.58 ? 0.0 : rest < 0.84 ? 1.0 : 2.0;
  t.size = ${FOREST.height.toFixed(1)} * mix(0.62, 1.42, t.q.z) * mix(0.6, 1.0, keep) * mix(1.0, 0.72, smoothstep(1350.0, 1850.0, h));
  if (t.species > 2.5) t.size *= 0.78;
  t.size *= swell;
  if (lone) {
    vec2 site = xz - vec2(${BASE_SITE.x.toFixed(1)}, ${BASE_SITE.z.toFixed(1)});
    site -= worldSize * floor(site / worldSize + 0.5);
    if (gw.x - gw.y < 0.7 || h > 1900.0 || steep > 0.85 || length(site) < ${(BASE_SITE.radius + 180).toFixed(1)}) return false;
    if (hedge) {
      t.species = t.q.x < 0.9 ? 3.0 : 0.0;
      t.size = (t.q.y > 0.88 ? mix(9.0, 14.0, t.q.z) : mix(2.4, 4.6, t.q.z)) * swell;
    } else if (t.climate.x > 0.5) {
      t.species = t.q.x < 0.7 ? 3.0 : 1.0;
      t.size = mix(1.4, 4.2, t.q.z * t.q.z);
    } else if (t.q.z < 0.4) {
      t.species = 3.0;
      t.size = mix(1.8, 4.4, t.q.z * 2.5);
    }
  }
  if (t.climate.x > 0.4 && !lone) {
    t.species = t.q.x < 0.6 ? 3.0 : 1.0;
    t.size *= 0.5;
  }
  t.grow = 1.0;
  return true;
}

vec3 hue(vec4 q, float species, vec3 climate) {
  vec3 c = mix(vec3(0.86, 0.94, 0.92), vec3(1.1, 1.03, 0.84), q.w);
  float turn = fract(q.w * 7.7 + q.x * 3.1);
  vec3 fall = turn < 0.4 ? vec3(2.3, 1.35, 0.5) : turn < 0.75 ? vec3(2.5, 0.92, 0.38) : vec3(2.1, 0.55, 0.36);
  if (species > 2.5) c = mix(c, fall, step(q.y, 0.06 + 0.86 * climate.z) * 0.85);
  else if (species > 1.5) c = mix(c, vec3(1.9, 1.3, 0.55), step(q.y, climate.z) * 0.8);
  return mix(c, vec3(1.45, 1.2, 1.05), climate.x);
}`;

const lightGLSL = `
vec3 leafLight(vec3 albedo, vec3 n, float ao, vec3 V, vec3 irr) {
  float nl = dot(n, scatterSun);
  float front = max(nl, 0.0) * 0.98 + 0.08 * max(nl * 0.5 + 0.5, 0.0);
  float through = pow(max(dot(-V, scatterSun), 0.0), 4.0) * 0.38 + 0.08 * max(-nl, 0.0);
  float open = 0.25 + 0.75 * ao;
  vec3 direct = irr * 0.3183 * (front * open + through * ao * vec3(1.0, 1.15, 0.5));
  vec3 ambient = mix(ambGround, ambSky, n.y * 0.5 + 0.5) * 2.5 * (0.12 + 0.88 * ao);
  vec3 wet = vec3(1.0 - 0.3 * wetness);
  vec3 color = albedo * wet * (direct + ambient + envFlash * vec3(0.6, 0.65, 0.8) * 1.4 * ao);
  vec3 H = normalize(V + scatterSun);
  color += irr * pow(max(dot(n, H), 0.0), 24.0) * (0.006 + 0.03 * wetness) * ao * max(nl, 0.0);
  return color;
}`;

const meshVertex = `
uniform sampler2D treeTex;
out vec3 vObj;
out vec3 vNormal2;
out vec3 vCrown;
out float vU;
out float vAlong;
out vec3 vWorld;
out vec3 vAirT;
out vec3 vAirL;
flat out vec3 vIrr;
flat out vec3 vHue;
flat out vec3 vKind;
${commonVertex}
void main() {
  Tree t;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (!findTree(t)) return;
  float limit = ranges.x * (0.86 + 0.14 * t.r.w);
  if (t.dist > limit) return;
  int v = gl_VertexID;
  vec4 a = texelFetch(treeTex, ivec2(v, int(t.species) * 2), 0);
  vec4 b = texelFetch(treeTex, ivec2(v, int(t.species) * 2 + 1), 0);
  float turn = t.q.w * 6.2831853;
  mat2 m = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
  vec3 p = a.xyz;
  p.xz = m * p.xz;
  vec3 n = b.xyz;
  n.xz = m * n.xz;
  vCrown = normalize(vec3(p.x, (p.y - 0.34) * 0.42, p.z) + vec3(1e-4));
  p *= t.size;
  float push = a.y * a.y * t.size * (0.008 + 0.022 * rainAmount);
  float sway = sin(envTime * 1.35 + t.r.x * 6.28 + t.base.x * 0.02) + 0.5 * sin(envTime * 2.9 + t.r.y * 6.28);
  p.xz += vec2(0.8, 0.6) * push * (sway + 0.7);
  p.y += sin(envTime * 3.1 + b.w * 9.0) * max(a.w, 0.0) * 0.004 * t.size;
  vec3 world = lowered(t.base + p);
  vObj = a.xyz;
  vNormal2 = n;
  vU = b.w;
  vAlong = a.w;
  vWorld = world;
  vKind = vec3(t.species, smoothstep(${FOREST.start.toFixed(3)}, ${FOREST.full.toFixed(3)}, forestAt(t.base.xz, 0.0)), frostAt(t.climate, t.base.y));
  vHue = hue(t.q, t.species, t.climate) * (1.0 - 0.9 * t.burnt);
  if (t.burnt > 0.5 && a.w > -0.5) return;
  vIrr = lightIrradiance(t.base.y) * terrainShadow(t.base + vec3(0.0, t.size * 0.7, 0.0)) * cloudShadow(t.base);
  vAirL = aerialPerspective(camPos, world, vAirT);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const meshFragment = `
in vec3 vObj;
in vec3 vNormal2;
in vec3 vCrown;
in float vU;
in float vAlong;
in vec3 vWorld;
in vec3 vAirT;
in vec3 vAirL;
flat in vec3 vIrr;
flat in vec3 vHue;
flat in vec3 vKind;
uniform vec3 camPos;
out highp vec4 outColor;
${skyGLSL}
${treeSurfaceGLSL}
${lightGLSL}
void main() {
  vec3 V = normalize(camPos - vWorld);
  vec3 n = normalize(vNormal2);
  float ao;
  vec4 s = treeSurface(vKind.x, vObj, vU, vAlong, abs(dot(n, V)), n, ao);
  if (s.a < 0.5) discard;
  if (vAlong > -0.5) n = normalize(mix(n, vCrown, 0.6));
  if (dot(n, V) < 0.0) n = normalize(n - V * dot(n, V) * 1.5);
  ao *= mix(1.0, smoothstep(-0.12, 0.75, vObj.y), 0.75 * vKind.y);
  vec3 tint = s.rgb * vHue * 1.48;
  if (vAlong > -0.5) tint = mix(tint, vec3(0.62, 0.67, 0.74), vKind.z * smoothstep(0.42, 0.95, n.y * 0.8 + ao * 0.4 - 0.12) * 0.42);
  vec3 color = leafLight(tint, n, ao, V, vIrr);
  outColor = vec4(color * vAirT + vAirL, 1.0);
}`;

const cardVertex = `
out vec2 vCard;
flat out vec3 vCell;
out vec3 vAirT;
out vec3 vAirL;
flat out vec3 vIrr;
flat out vec4 vHue;
flat out vec3 vRight;
flat out vec3 vUp;
flat out vec3 vFacing;
${commonVertex}
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  Tree t;
  float row;
  float extent;
  vec3 middle;
  float shade;
  t.burnt = 0.0;
  #ifdef CLUMPS
  vec2 cell = cellAt(${CLUMP_SPACING.toFixed(1)});
  t.r = cellRandom(cell, ${CLUMP_SPACING.toFixed(1)}, 21u);
  t.q = cellRandom(cell, ${CLUMP_SPACING.toFixed(1)}, 33u);
  vec2 xz = (cell + vec2(0.5 + 0.5 * mod(cell.y, 2.0), 0.5) + (t.r.xy - 0.5) * 1.05) * ${CLUMP_SPACING.toFixed(1)};
  float keep = smoothstep(${FOREST.start.toFixed(3)}, ${FOREST.full.toFixed(3)}, forestAt(xz, 0.0));
  t.climate = climateAt(xz);
  vec2 pool = textureLod(heightTex, xz / worldSize, 0.0).rg;
  if (pool.y > pool.x - 1.5) return;
  if (keep < 0.1) keep = groveAt(xz, 15.0) * (1.0 - t.climate.x) * step(parcelAt(xz).inside, 0.5) * 0.9;
  if (t.r.z > keep * 1.25 - 0.12) return;
  float d2 = max(abs(xz.x - camPos.x), abs(xz.y - camPos.z));
  float level = max(log2(max(d2 / (0.81 * 64.0 * texelSize), 1.0)), 0.0);
  float h = surfaceAt(xz, level);
  float low = min(min(surfaceAt(xz + vec2(17.0, 0.0), level), surfaceAt(xz - vec2(17.0, 0.0), level)), min(surfaceAt(xz + vec2(0.0, 17.0), level), surfaceAt(xz - vec2(0.0, 17.0), level)));
  if (h - low > 20.0) return;
  h = mix(h, low, 0.55);
  t.base = vec3(xz.x, h, xz.y);
  t.dist = distance(camPos, t.base);
  t.grow = smoothstep(band.x, band.y, t.dist) * (1.0 - smoothstep(ranges.z * (0.74 + 0.1 * t.r.w), ranges.z * (0.88 + 0.1 * t.r.w), t.dist));
  if (t.grow <= 0.01) return;
  float high = smoothstep(900.0, 1650.0, h);
  float rough = t.q.x + high * 0.45 + 0.35 - 0.95 * t.climate.z + t.climate.y;
  if (t.climate.x > 0.4) return;
  if (dentCount > 0.5) {
    vec2 hit = dentNear(xz);
    if (hit.y > 0.0 && (hit.x * hit.y < hit.y * 1.25 + 5.0)) return;
  }
  bool gold = fract(t.q.y * 5.3 + t.q.x) < t.climate.z * 0.95;
  row = ${SPECIES.toFixed(1)} + (rough < 0.36 ? (gold ? 5.0 : 3.0) : rough < 0.66 ? (gold ? 4.0 : 2.0) : t.q.y < 0.5 ? 0.0 : 1.0);
  t.species = 0.0;
  float full = ${(CLUMP_SIZE / 2).toFixed(1)} * mix(0.74, 1.3, t.q.z) * mix(0.6, 1.0, keep);
  extent = full * mix(0.35, 1.0, t.grow);
  middle = t.base + vec3(0.0, full * 0.42 * (2.0 * t.grow - 1.0), 0.0);
  shade = 0.0;
  #else
  if (!findTree(t)) return;
  if (gap < 9.0 && t.dist <= ranges.x * (0.86 + 0.14 * t.r.w)) return;
  t.grow = 1.0 - smoothstep(band.z * (0.86 + 0.14 * t.r.w), band.w * (0.86 + 0.14 * t.r.w), t.dist);
  if (gap > 9.0) t.grow *= smoothstep(band.x * (0.9 + 0.2 * t.r.w), band.y * (0.9 + 0.2 * t.r.w), t.dist);
  if (t.grow <= 0.01) return;
  t.size *= mix(0.2, 1.0, t.grow);
  row = t.species;
  extent = t.size * ${EXTENT.toFixed(2)};
  middle = t.base + vec3(0.0, t.size * 0.5, 0.0);
  shade = smoothstep(${FOREST.start.toFixed(3)}, ${FOREST.full.toFixed(3)}, forestAt(t.base.xz, 0.0));
  #endif
  middle = lowered(middle);
  vec3 dir = camPos - middle;
  float reach = length(dir);
  dir /= reach;
  float flatten = max(dir.y, 0.0);
  float elevation = asin(clamp(flatten, 0.0, 1.0)) / 1.5707963;
  float frame = clamp(floor(elevation * ${(FRAMES - 1).toFixed(1)} + 0.5 + (t.q.w - 0.5) * 0.5), 0.0, ${(FRAMES - 1).toFixed(1)});
  vec3 facing = normalize(vec3(dir.x, flatten, dir.z) + vec3(1e-4, 0.0, 0.0));
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), facing));
  vec3 up = cross(facing, right);
  vec2 corner = position.xy;
  float sway = sin(envTime * 1.35 + t.r.x * 6.28 + t.base.x * 0.02) + 0.5 * sin(envTime * 2.9 + t.r.y * 6.28);
  vec3 world = middle + (right * corner.x + up * corner.y) * extent + facing * extent * 0.35;
  world.xz += vec2(0.8, 0.6) * max(corner.y, 0.0) * extent * 0.016 * (0.4 + rainAmount) * (sway + 0.7);
  float flip = t.q.y > 0.5 ? -1.0 : 1.0;
  vCard = vec2(corner.x * flip, corner.y) * 0.5 + 0.5;
  vCell = vec3(frame, row, frostAt(t.climate, t.base.y));
  vRight = right * flip;
  vUp = up;
  vFacing = facing;
  vHue = vec4(hue(t.q, t.species, t.climate) * (1.0 - 0.9 * t.burnt), shade);
  vIrr = lightIrradiance(t.base.y) * terrainShadow(t.base + vec3(0.0, extent, 0.0)) * cloudShadow(t.base);
  vAirL = aerialPerspective(camPos, world, vAirT);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const cardFragment = `
in vec2 vCard;
flat in vec3 vCell;
in vec3 vAirT;
in vec3 vAirL;
flat in vec3 vIrr;
flat in vec4 vHue;
flat in vec3 vRight;
flat in vec3 vUp;
flat in vec3 vFacing;
uniform sampler2D cardColor;
uniform sampler2D cardNormal;
uniform float cardCell;
out highp vec4 outColor;
${skyGLSL}
${lightGLSL}
void main() {
  vec2 grid = vec2(${FRAMES.toFixed(1)}, ${ROWS.toFixed(1)});
  vec2 uv = (vCell.xy + clamp(vCard, 0.01, 0.99)) / grid;
  vec2 gx = dFdx(vCard);
  vec2 gy = dFdy(vCard);
  float lod = clamp(log2(max(length(gx), length(gy)) * cardCell) - 0.35, 0.0, 5.0);
  vec4 c = textureLod(cardColor, uv, lod);
  float cut = mix(0.42, 0.2, clamp(lod / 3.0, 0.0, 1.0));
  if (c.a < cut) discard;
  vec3 root = c.rgb / c.a;
  vec3 albedo = root * root * 0.37;
  vec4 s = textureLod(cardNormal, uv, lod) / max(c.a, 0.05);
  vec2 q = s.xy * 2.0 - 1.0;
  vec3 n = normalize(vRight * q.x + vUp * q.y + vFacing * sqrt(max(1.0 - dot(q, q), 0.02)));
  float ao = s.z * mix(1.0, smoothstep(-0.08, 0.78, vCard.y), 0.7 * vHue.a);
  vec3 tint = mix(albedo * vHue.rgb, vec3(0.72, 0.76, 0.82), vCell.z * smoothstep(0.42, 0.95, n.y * 0.8 + ao * 0.4 - 0.12) * 0.42);
  vec3 color = leafLight(tint, n, ao, vFacing, vIrr);
  outColor = vec4(color * vAirT + vAirL, 1.0);
}`;

const shadowVertex = `
out vec2 vCard;
flat out vec2 vCell;
flat out vec2 vDark;
${commonVertex}
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  Tree t;
  if (!findTree(t)) return;
  float fade = (1.0 - smoothstep(band.z, band.w, t.dist)) * (gap > 9.0 ? smoothstep(band.x, band.y, t.dist) : 1.0);
  if (fade <= 0.0) return;
  vec3 n = t.normal;
  float nl = dot(n, scatterSun);
  if (nl < 0.1) return;
  vec3 irr = lightIrradiance(t.base.y) * terrainShadow(t.base + vec3(0.0, 2.0, 0.0)) * cloudShadow(t.base);
  float sun = dot(irr, vec3(0.3333)) * nl * 0.3183;
  float sky = dot(ambSky, vec3(0.3333)) * 2.0;
  float dark = sky / (sky + sun);
  if (dark > 0.93) return;
  vec3 facing = normalize(vec3(scatterSun.x, max(scatterSun.y, 0.0), scatterSun.z));
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), facing));
  vec3 up = cross(facing, right);
  vec2 corner = position.xy;
  float extent = t.size * ${EXTENT.toFixed(2)};
  vec3 p = vec3(0.0, t.size * 0.5, 0.0) + (right * corner.x + up * corner.y) * extent;
  p -= scatterSun * dot(p, n) / max(nl, 0.24);
  vec3 world = t.base + p + n * 0.7;
  world = lowered(world);
  float elevation = asin(clamp(facing.y, 0.0, 1.0)) / 1.5707963;
  vCell = vec2(clamp(floor(elevation * ${(FRAMES - 1).toFixed(1)} + 0.5), 0.0, ${(FRAMES - 1).toFixed(1)}), t.species);
  vCard = corner * 0.5 + 0.5;
  vDark = vec2(dark, fade * smoothstep(0.1, 0.26, nl) * 0.9);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const shadowFragment = `
in vec2 vCard;
flat in vec2 vCell;
flat in vec2 vDark;
uniform sampler2D cardColor;
out highp vec4 outColor;
void main() {
  vec2 uv = (vCell + clamp(vCard, 0.01, 0.99)) / vec2(${FRAMES.toFixed(1)}, ${ROWS.toFixed(1)});
  float a = textureLod(cardColor, uv, 2.0).a;
  a = smoothstep(0.12, 0.7, a) * vDark.y;
  if (a < 0.01) discard;
  outColor = vec4(vec3(mix(1.0, vDark.x, a)), 1.0);
}`;

function cardGeometry() {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
}

function bakeCards(gl, treeTex, index, cell) {
  const width = FRAMES * cell;
  const height = ROWS * cell;
  const target = new THREE.WebGLRenderTarget(width, height, {
    count: 2,
    type: THREE.UnsignedByteType,
    format: THREE.RGBAFormat,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(VERTS * 3), 3));
  geometry.setIndex(index);
  const tone = new THREE.Color();
  const place = new THREE.Vector4();
  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: bakeVertex,
    fragmentShader: bakeFragment,
    side: THREE.DoubleSide,
    uniforms: { treeTex: { value: treeTex }, species: { value: 0 }, place: { value: place }, turn: { value: 0 }, shade: { value: 0 }, tone: { value: tone } },
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 20);
  const previous = gl.getRenderTarget();
  const auto = gl.autoClear;
  const clearColor = gl.getClearColor(new THREE.Color());
  const clearAlpha = gl.getClearAlpha();
  gl.setRenderTarget(target);
  gl.setClearColor(0x000000, 0);
  gl.clear();
  gl.autoClear = false;
  target.textures.forEach((t) => (t.generateMipmaps = false));
  const u = material.uniforms;
  const view = (frame, row, y) => {
    const e = (frame / (FRAMES - 1)) * (Math.PI / 2);
    camera.position.set(0, y + Math.sin(e) * 6, Math.cos(e) * 6);
    camera.up.set(0, Math.cos(e), -Math.sin(e));
    camera.lookAt(0, y, 0);
    camera.updateMatrixWorld();
    target.viewport.set(frame * cell, row * cell, cell, cell);
    target.scissor.set(frame * cell, row * cell, cell, cell);
    target.scissorTest = true;
    gl.setRenderTarget(target);
  };
  const lens = (extent) => {
    camera.left = -extent;
    camera.right = extent;
    camera.top = extent;
    camera.bottom = -extent;
    camera.updateProjectionMatrix();
  };
  for (let row = 0; row < SPECIES; row++) {
    lens(EXTENT);
    u.species.value = row;
    u.shade.value = 0;
    u.turn.value = 0.4;
    tone.setRGB(1, 1, 1);
    place.set(0, 0, 0, 1);
    for (let frame = 0; frame < FRAMES; frame++) {
      view(frame, row, 0.5);
      gl.render(scene, camera);
    }
  }
  for (let k = 0; k < ROWS - SPECIES; k++) {
    const rand = seeded(400 + k * 31);
    const trees = [];
    const count = 17;
    for (let i = 0; i < count; i++) {
      const a = i * 2.399 + rand() * 0.5;
      const r = Math.sqrt((i + 0.5) / count) * 0.78;
      const pick = rand();
      const species = k === 3 || k === 5 ? (pick < 0.75 ? 3 : 0) : k === 2 || k === 4 ? (pick < 0.4 ? 3 : pick < 0.8 ? 0 : 2) : pick < 0.55 ? 0 : pick < 0.88 ? 1 : 2;
      const size = (species === 3 ? 0.62 : 0.8) * (0.72 + 0.5 * rand());
      const fall = k > 3 && species > 1 ? FALL[Math.floor(rand() * FALL.length)] : null;
      trees.push([Math.cos(a) * r, Math.sin(a) * r, size, species, rand() * 6.28, rand(), fall]);
    }
    lens(1);
    u.shade.value = 0.85;
    for (let frame = 0; frame < FRAMES; frame++) {
      view(frame, SPECIES + k, 0.42);
      for (const [x, z, size, species, turn, c, fall] of trees) {
        u.species.value = species;
        u.turn.value = turn;
        if (fall) tone.setRGB(fall[0], fall[1], fall[2]);
        else tone.setRGB(0.88 + 0.3 * c, 0.95 + 0.1 * c, 0.95 - 0.12 * c);
        place.set(x, 0, z, size);
        gl.render(scene, camera);
      }
    }
  }
  target.textures.forEach((t) => (t.generateMipmaps = true));
  target.scissorTest = false;
  target.viewport.set(0, 0, width, height);
  mesh.visible = false;
  gl.setRenderTarget(target);
  gl.render(scene, camera);
  gl.setRenderTarget(previous);
  gl.setClearColor(clearColor, clearAlpha);
  gl.autoClear = auto;
  geometry.dispose();
  material.dispose();
  return target;
}

const forward = new THREE.Vector3();

export class Forest {
  constructor(gl, shared, level) {
    const quality = forestQuality(level);
    this.quality = quality;
    this.group = new THREE.Group();
    this.layers = [];
    const { texture, index } = treeTables();
    this.treeTex = texture;
    this.cards = bakeCards(gl, texture, index, quality.cell);
    this.ranges = new THREE.Vector4(quality.mesh, quality.trees, quality.clumps, quality.shadows);
    shared.treeFar.value = quality.clumps;
    const uniforms = {
      ...shared,
      treeTex: { value: texture },
      cardColor: { value: this.cards.textures[0] },
      cardNormal: { value: this.cards.textures[1] },
      cardCell: { value: quality.cell },
      ranges: { value: this.ranges },
    };
    if (quality.mesh > 0) {
      const geometry = new THREE.InstancedBufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(VERTS * 3), 3));
      geometry.setIndex(index);
      this.add(geometry, meshVertex, meshFragment, uniforms, quality.mesh, SPACING, 1, [0, 0, 1, 2], { side: THREE.DoubleSide });
    }
    const { trees, middle, clumps, shadows, longShadows } = quality;
    const both = { side: THREE.DoubleSide };
    this.add(cardGeometry(), cardVertex, cardFragment, uniforms, trees, SPACING, 1, [0, 0, trees * 0.86, trees], both);
    this.add(cardGeometry(), cardVertex, cardFragment, uniforms, middle, MIDDLE_SPACING, 1.6, [trees * 0.72, trees * 0.92, middle * 0.84, middle], both);
    this.add(cardGeometry(), cardVertex, cardFragment, uniforms, clumps, CLUMP_SPACING, 1, [middle * 0.72, middle * 0.94, 0, 0], { ...both, defines: { CLUMPS: 1 } });
    if (shadows > 0) {
      const dark = {
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -8,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.DstColorFactor,
        blendDst: THREE.ZeroFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
      };
      this.add(cardGeometry(), shadowVertex, shadowFragment, uniforms, shadows, SPACING, 1, [0, 0, shadows * 0.76, shadows], dark);
      this.add(cardGeometry(), shadowVertex, shadowFragment, uniforms, longShadows, MIDDLE_SPACING, 1.6, [shadows * 0.72, shadows, longShadows * 0.76, longShadows], dark);
    }
  }

  add(geometry, vertexShader, fragmentShader, uniforms, radius, spacing, swell, band, options) {
    const size = Math.ceil((radius * COVER * 2) / spacing);
    geometry.instanceCount = size * size;
    const material = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader,
      fragmentShader,
      uniforms: { ...uniforms, gridOrigin: { value: new THREE.Vector2() }, gridSize: { value: size }, gap: { value: spacing }, swell: { value: swell }, band: { value: new THREE.Vector4(...band) } },
      ...options,
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = -1;
    this.group.add(mesh);
    this.layers.push({ mesh, material, geometry, radius, spacing, size });
  }

  update(camera) {
    camera.getWorldDirection(forward);
    for (const layer of this.layers) {
      const { radius, spacing, size, material, mesh } = layer;
      mesh.visible = camera.position.y < TERRAIN.maxHeight + radius;
      const cx = camera.position.x + forward.x * radius * SHIFT;
      const cz = camera.position.z + forward.z * radius * SHIFT;
      material.uniforms.gridOrigin.value.set(Math.floor(cx / spacing - size / 2), Math.floor(cz / spacing - size / 2));
    }
  }

  dispose() {
    this.layers.forEach((l) => {
      l.geometry.dispose();
      l.material.dispose();
    });
    this.cards.dispose();
    this.treeTex.dispose();
  }
}
