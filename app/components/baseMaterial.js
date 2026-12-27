import * as THREE from 'three';
import { skyGLSL, skyUniforms } from './sky.js';

export const MAX_STRUCTURES = 160;
export const SITE_HALF = 1000;
export const SHADOW_HALF = 960;

export const baseUniforms = {
  baseState: { value: new Float32Array(MAX_STRUCTURES) },
  baseNoise: { value: null },
  baseSite: { value: null },
  baseShadow: { value: null },
  baseShadowMatrix: { value: new THREE.Matrix4() },
  baseShadowSize: { value: 2048 },
  baseNight: { value: 0 },
  baseWet: { value: 0 },
  baseCore: { value: 0 },
  baseTime: { value: 0 },
  baseSun: { value: new THREE.Color(1, 1, 1) },
  baseCloud: { value: null },
};

let noiseTexture = null;

function lattice(period, seed) {
  const out = new Float32Array(period * period);
  let s = seed;
  for (let i = 0; i < out.length; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    out[i] = s / 4294967296;
  }
  return out;
}

function octave(field, n, px, py, amplitude, seed) {
  const grid = lattice(Math.max(px, py), seed);
  const row = Math.max(px, py);
  for (let y = 0; y < n; y++) {
    const fy = (y / n) * py;
    const y0 = Math.floor(fy);
    const ty = fy - y0;
    const sy = ty * ty * (3 - 2 * ty);
    const y1 = (y0 + 1) % py;
    for (let x = 0; x < n; x++) {
      const fx = (x / n) * px;
      const x0 = Math.floor(fx);
      const tx = fx - x0;
      const sx = tx * tx * (3 - 2 * tx);
      const x1 = (x0 + 1) % px;
      const a = grid[y0 * row + x0] + (grid[y0 * row + x1] - grid[y0 * row + x0]) * sx;
      const b = grid[y1 * row + x0] + (grid[y1 * row + x1] - grid[y1 * row + x0]) * sx;
      field[y * n + x] += (a + (b - a) * sy) * amplitude;
    }
  }
}

function stretch(field) {
  let lo = Infinity;
  let hi = -Infinity;
  for (const v of field) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  for (let i = 0; i < field.length; i++) field[i] = (field[i] - lo) / (hi - lo);
}

export function baseNoiseTexture() {
  if (noiseTexture) return noiseTexture;
  const n = 512;
  const fine = new Float32Array(n * n);
  const broad = new Float32Array(n * n);
  const streak = new Float32Array(n * n);
  const crack = new Float32Array(n * n);
  [8, 16, 32, 64, 128, 256].forEach((p, i) => octave(fine, n, p, p, 0.72 ** i, 11 + i));
  [4, 8, 16, 32].forEach((p, i) => octave(broad, n, p, p, 0.55 ** i, 31 + i));
  [32, 64, 128].forEach((p, i) => octave(streak, n, p, 4 * (i + 1), 0.7 ** i, 51 + i));
  [6, 12, 24, 48].forEach((p, i) => octave(crack, n, p, p, 0.6 ** i, 71 + i));
  stretch(fine);
  stretch(broad);
  stretch(streak);
  stretch(crack);
  const data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    data[i * 4] = fine[i] * 255;
    data[i * 4 + 1] = broad[i] * 255;
    data[i * 4 + 2] = streak[i] * 255;
    data[i * 4 + 3] = Math.min(1, Math.abs(crack[i] - 0.5) * 60) * 255;
  }
  noiseTexture = new THREE.DataTexture(data, n, n);
  noiseTexture.wrapS = THREE.RepeatWrapping;
  noiseTexture.wrapT = THREE.RepeatWrapping;
  noiseTexture.magFilter = THREE.LinearFilter;
  noiseTexture.minFilter = THREE.LinearMipmapLinearFilter;
  noiseTexture.generateMipmaps = true;
  noiseTexture.anisotropy = 8;
  noiseTexture.needsUpdate = true;
  baseUniforms.baseNoise.value = noiseTexture;
  return noiseTexture;
}

const airVertexPars = `
#include <common>
${skyGLSL}
varying vec3 vBaseAirT;
varying vec3 vBaseAirL;
varying vec3 vBaseWorld;
`;

const airVertex = `
#include <fog_vertex>
vec4 basePlace = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
basePlace = instanceMatrix * basePlace;
#endif
vBaseWorld = (modelMatrix * basePlace).xyz;
vBaseAirL = aerialPerspective(cameraPosition, vBaseWorld, vBaseAirT);
`;

const projectVertex = `
vec4 mvPosition = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
mvPosition = instanceMatrix * mvPosition;
#endif
mvPosition = modelMatrix * mvPosition;
vec2 baseAway = mvPosition.xz - cameraPosition.xz;
mvPosition.y += length(baseAway) * 0.00035 - dot(baseAway, baseAway) / 12720000.0;
mvPosition = viewMatrix * mvPosition;
gl_Position = projectionMatrix * mvPosition;
`;

const sharedFragment = `
uniform sampler2D baseNoise;
uniform sampler2D baseSite;
uniform sampler2D baseShadow;
uniform sampler2D baseCloud;
uniform vec3 baseSun;
uniform mat4 baseShadowMatrix;
uniform float baseShadowSize;
uniform float baseNight;
uniform float baseWet;
uniform float baseTime;
varying vec3 vBaseAirT;
varying vec3 vBaseAirL;
varying vec3 vBaseWorld;

float baseDepth(vec2 uv) {
  return texture2D(baseShadow, uv).r;
}

float baseSunlit(vec3 world, vec3 n) {
  vec4 p = baseShadowMatrix * vec4(world + n * 0.7, 1.0);
  vec3 q = p.xyz * 0.5 + 0.5;
  vec2 edge = smoothstep(vec2(0.0), vec2(0.02), q.xy) * smoothstep(vec2(0.0), vec2(0.02), 1.0 - q.xy);
  float inside = edge.x * edge.y;
  if (inside <= 0.0 || q.z >= 1.0) return 1.0;
  float z = q.z - 0.0007;
  vec2 cell = q.xy * baseShadowSize - 0.5;
  vec2 f = fract(cell);
  vec2 at = (floor(cell) + 0.5) / baseShadowSize;
  float s = 1.0 / baseShadowSize;
  float sum = 0.0;
  for (int j = -1; j <= 2; j++) {
    for (int i = -1; i <= 2; i++) {
      vec2 o = vec2(float(i), float(j));
      vec2 w = max(vec2(0.0), 1.0 - abs(o - f) / 2.0);
      sum += w.x * w.y * step(z, baseDepth(at + o * s));
    }
  }
  return mix(1.0, clamp(sum / 4.0, 0.0, 1.0), inside);
}

vec3 baseBump(vec3 n, vec3 view, float h) {
  vec3 dx = dFdx(view);
  vec3 dy = dFdy(view);
  vec3 r1 = cross(dy, n);
  vec3 r2 = cross(n, dx);
  float det = dot(dx, r1);
  vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  vec3 bent = abs(det) * n - grad;
  float size = length(bent);
  return size > 1e-12 && size < 1e12 ? bent / size : n;
}

float baseHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
`;

const shadowedLights = THREE.ShaderChunk.lights_fragment_begin.replace(
  'getDirectionalLightInfo( directionalLight, directLight );',
  'getDirectionalLightInfo( directionalLight, directLight ); directLight.color = baseSun * baseLit;',
);

const airFragment = `
outgoingLight = outgoingLight * vBaseAirT + vBaseAirL;
#include <opaque_fragment>
`;

function patch(shader, { vertexPars, vertexBegin, fragmentPars, color, normal, emissive, occlusion, finish = airFragment }) {
  Object.assign(shader.uniforms, skyUniforms(), baseUniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', airVertexPars + vertexPars)
    .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertexBegin}`)
    .replace('#include <project_vertex>', projectVertex)
    .replace('#include <fog_vertex>', airVertex);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${sharedFragment}${fragmentPars}`)
    .replace('#include <color_fragment>', color)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = surfaceRough;')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = surfaceMetal;')
    .replace('#include <normal_fragment_maps>', normal)
    .replace('#include <emissivemap_fragment>', emissive)
    .replace('#include <lights_fragment_begin>', `vec3 baseUp = normalize((vec4(normal, 0.0) * viewMatrix).xyz);\nfloat baseCast = baseSunlit(vBaseWorld, baseUp);\nfloat baseLit = baseCast * texture2D(baseCloud, (vBaseWorld.xz - SITE_CENTER) / SITE_SPAN + 0.5).r;\n${shadowedLights}`)
    .replace('#include <aomap_fragment>', `reflectedLight.indirectDiffuse *= ${occlusion};\nreflectedLight.indirectSpecular *= ${occlusion};`)
    .replace('#include <opaque_fragment>', finish);
}

const structureVertexPars = `
attribute vec4 aTone;
attribute vec4 aSurf;
attribute vec3 aInfo;
attribute vec2 aPlan;
uniform float baseState[${MAX_STRUCTURES}];
varying vec4 vTone;
varying vec4 vSurf;
varying vec2 vPlan;
varying vec2 vInfo;
varying float vHeat;
`;

function structureVertex(wreck) {
  return `
float baseWrecked = baseState[int(aInfo.x + 0.5)];
vTone = aTone;
vSurf = aSurf * vec4(1.0, 1.0, 32.0, 1.0);
vPlan = aPlan;
vInfo = aInfo.yz;
vHeat = max(0.0, baseWrecked - 1.0);
if (${wreck ? 'baseWrecked < 0.5' : 'baseWrecked > 0.5'}) transformed = vec3(0.0, -9000.0, 0.0);
`;
}

const structureFragmentPars = `
uniform float baseCore;
varying vec4 vTone;
varying vec4 vSurf;
varying vec2 vPlan;
varying vec2 vInfo;
varying float vHeat;
`;

const structureColor = `
vec3 tone = vTone.rgb * vTone.rgb;
float surfaceRough = vSurf.x;
float surfaceMetal = vSurf.y;
int kind = int(vSurf.z + 0.5);
float occlusion = vTone.a;
vec3 glow = vec3(0.0);
float bumpHeight = 0.0;
vec2 m = vPlan;
float footprint = max(length(fwidth(m)), 1e-4);
vec4 nA = texture2D(baseNoise, m / 9.7);
vec4 nB = texture2D(baseNoise, m / 2.3 + vec2(0.31, 0.17));
vec4 nC = texture2D(baseNoise, vec2(m.x / 7.0, m.y / 31.0));
vec3 flatN = normalize(cross(dFdx(vBaseWorld), dFdy(vBaseWorld)));
float upright = 1.0 - smoothstep(0.35, 0.75, abs(flatN.y));
float low = 1.0 - smoothstep(0.0, 1.6, vInfo.y);
float streak = smoothstep(0.52, 0.86, nC.b) * upright;
if (kind == 1) {
  tone *= 0.74 + 0.5 * mix(nA.r, nB.r, 0.4);
  tone *= mix(1.0, 0.8, smoothstep(0.45, 0.75, nA.g));
  tone = mix(tone, tone * vec3(0.5, 0.46, 0.41), streak * 0.6);
  vec2 slab = abs(fract(m / vec2(6.0, 3.0) + 0.5) - 0.5) * vec2(6.0, 3.0);
  float joint = 1.0 - smoothstep(0.02, 0.05 + footprint, min(slab.x, slab.y));
  tone *= 1.0 - 0.45 * joint * clamp(0.12 / footprint, 0.0, 1.0);
  bumpHeight = nB.r * 0.035;
} else if (kind == 2) {
  float wave = m.x * 6.2831853 / 0.42;
  float seen = clamp(0.16 / footprint - 0.5, 0.0, 1.0);
  bumpHeight = sin(wave) * 0.03 * seen;
  tone *= 0.8 + 0.34 * nA.r;
  tone *= mix(1.0, 0.86 + 0.28 * step(0.5, fract(m.x / 4.2)) * nA.g, 0.6);
  vec3 rust = vec3(0.19, 0.075, 0.032);
  tone = mix(tone, rust, clamp(streak * 0.55 * smoothstep(0.4, 0.8, nA.g) + low * 0.25, 0.0, 0.75) * upright + (1.0 - upright) * smoothstep(0.66, 0.92, nA.g) * 0.35);
  float lap = 1.0 - smoothstep(0.02, 0.05 + footprint, abs(fract(m.y / 5.2) - 0.5) * 5.2);
  tone *= 1.0 - 0.35 * lap * clamp(0.15 / footprint, 0.0, 1.0);
  surfaceRough = mix(surfaceRough, 0.85, streak * 0.6);
} else if (kind == 3) {
  tone *= 0.82 + 0.3 * nA.r;
  tone = mix(tone, tone * vec3(0.55, 0.47, 0.4), streak * 0.5 + low * 0.3);
  tone = mix(tone, vec3(0.16, 0.085, 0.045), smoothstep(0.8, 0.94, nB.r) * 0.6);
  bumpHeight = nB.r * 0.008;
} else if (kind == 4) {
  vec3 grass = mix(vec3(0.075, 0.095, 0.034), vec3(0.15, 0.125, 0.06), nA.g);
  tone = mix(grass, vec3(0.15, 0.115, 0.075), smoothstep(0.6, 0.85, nB.g) * 0.7) * (0.6 + 0.8 * nB.r);
  bumpHeight = nB.r * 0.16;
} else if (kind == 5) {
  tone *= 0.35 + 1.1 * nB.r * nA.r;
  bumpHeight = nB.r * 0.09;
  float ember = smoothstep(0.62, 0.9, nB.g * 0.5 + nA.r * 0.5 + 0.08 * sin(baseTime * 2.3 + m.x)) * vHeat;
  glow = vec3(5.0, 1.15, 0.16) * ember * ember;
} else if (kind == 6) {
  vec2 pane = floor(m / vec2(1.9, 1.7));
  float lit = step(0.52, baseHash(pane + vInfo.x));
  glow = mix(vec3(1.9, 1.15, 0.5), vec3(1.2, 1.35, 1.5), step(0.8, baseHash(pane.yx))) * lit * baseNight * (0.6 + 0.6 * nA.r);
  tone *= 0.7 + 0.5 * nA.g;
} else if (kind == 7) {
  float on = vSurf.w > 0.8 ? 1.0 : 0.12 + 0.88 * baseNight;
  glow = tone * 9.0 * on;
  tone *= 0.4;
} else if (kind == 8) {
  float bars = step(0.5, fract((m.x + m.y) / 1.6));
  tone = mix(vec3(0.02), vec3(0.55, 0.36, 0.03), bars) * (0.7 + 0.5 * nA.r);
} else if (kind == 9) {
  glow = vec3(6.5, 2.1, 0.5) * baseCore * (0.65 + 0.35 * sin(baseTime * 5.0 + m.y * 2.0)) * (0.5 + nB.r);
} else if (kind == 10) {
  tone *= 0.55 + 0.75 * nB.r;
  bumpHeight = nB.r * 0.05;
}
tone *= mix(1.0, 0.68, baseWet * (1.0 - surfaceMetal) * clamp(flatN.y + 0.4, 0.2, 1.0));
surfaceRough = mix(surfaceRough, surfaceRough * 0.45, baseWet * clamp(flatN.y, 0.15, 1.0));
vec2 spot = vBaseWorld.xz;
diffuseColor.rgb = tone;
`;

const structureNormal = `
if (bumpHeight != 0.0) normal = baseBump(normal, -vViewPosition, bumpHeight * clamp(0.3 / footprint, 0.0, 1.0));
`;

const structureEmissive = `
vec2 siteAt = (vBaseWorld.xz - SITE_CENTER) / SITE_SPAN + 0.5;
vec4 site = texture2D(baseSite, siteAt);
float reach = exp(-max(vInfo.y - 3.0, 0.0) / 9.0);
totalEmissiveRadiance = glow + tone * vec3(1.0, 0.82, 0.58) * site.g * 1.5 * baseNight * reach * (0.4 + 0.6 * occlusion);
`;

const CLOUD_CELLS = 20;
let cloudCursor = 0;

export function cloudShadeTexture() {
  if (!baseUniforms.baseCloud.value) {
    const tex = new THREE.DataTexture(new Uint8Array(CLOUD_CELLS * CLOUD_CELLS).fill(255), CLOUD_CELLS, CLOUD_CELLS, THREE.RedFormat);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.unpackAlignment = 1;
    tex.needsUpdate = true;
    baseUniforms.baseCloud.value = tex;
  }
  return baseUniforms.baseCloud.value;
}

export function shadeClouds(cells, lightAt) {
  const tex = cloudShadeTexture();
  const total = CLOUD_CELLS * CLOUD_CELLS;
  for (let n = 0; n < cells; n++) {
    const i = cloudCursor % CLOUD_CELLS;
    const j = Math.floor(cloudCursor / CLOUD_CELLS);
    const light = lightAt(((i + 0.5) / CLOUD_CELLS - 0.5) * 2 * SITE_HALF, ((j + 0.5) / CLOUD_CELLS - 0.5) * 2 * SITE_HALF);
    const old = tex.image.data[cloudCursor];
    tex.image.data[cloudCursor] = cells >= total ? light * 255 : old + (light * 255 - old) * 0.5;
    cloudCursor = (cloudCursor + 1) % total;
  }
  tex.needsUpdate = true;
}

export const CLOUD_CELL_COUNT = CLOUD_CELLS * CLOUD_CELLS;

export function createStructureMaterial({ wreck = false, center, instanced = false } = {}) {
  baseNoiseTexture();
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, metalness: 0, side: wreck ? THREE.DoubleSide : THREE.FrontSide });
  const constants = `\nconst vec2 SITE_CENTER = vec2(${center.x.toFixed(1)}, ${center.z.toFixed(1)});\nconst float SITE_SPAN = ${(SITE_HALF * 2).toFixed(1)};\n`;
  material.onBeforeCompile = (shader) =>
    patch(shader, {
      vertexPars: structureVertexPars,
      vertexBegin: structureVertex(wreck),
      fragmentPars: structureFragmentPars + constants,
      color: structureColor,
      normal: structureNormal,
      emissive: structureEmissive,
      occlusion: 'occlusion',
    });
  material.customProgramCacheKey = () => `base-structure-${wreck}-${instanced}`;
  return material;
}

const groundVertexPars = `
attribute vec4 aPlace;
attribute vec4 aPatch;
varying vec4 vPlace;
varying vec4 vPatch;
`;

const groundVertex = `
vPlace = aPlace;
vPatch = aPatch;
`;

const groundFragmentPars = `
varying vec4 vPlace;
varying vec4 vPatch;

float stripe(float x, float half_, float w) {
  return 1.0 - smoothstep(half_ - w * 0.5, half_ + w * 0.5, abs(x));
}

float boxMark(vec2 p, vec2 half_, vec2 w) {
  return stripe(p.x, half_.x, w.x) * stripe(p.y, half_.y, w.y);
}

float digit(vec2 p, float n, vec2 w) {
  float t = 0.5;
  float a = 0.0;
  float top = boxMark(p - vec2(0.0, 4.0), vec2(2.0, t), w);
  float mid = boxMark(p, vec2(2.0, t), w);
  float low = boxMark(p + vec2(0.0, 4.0), vec2(2.0, t), w);
  float lt = boxMark(p - vec2(-1.5, 2.0), vec2(t, 2.4), w);
  float rt = boxMark(p - vec2(1.5, 2.0), vec2(t, 2.4), w);
  float lb = boxMark(p - vec2(-1.5, -2.0), vec2(t, 2.4), w);
  float rb = boxMark(p - vec2(1.5, -2.0), vec2(t, 2.4), w);
  if (n < 0.5) a = max(max(top, low), max(max(lt, rt), max(lb, rb)));
  else if (n < 2.5) a = max(max(top, mid), max(max(low, rt), lb));
  else if (n < 5.5) a = max(max(top, mid), max(max(low, lt), rb));
  else a = max(top, max(rt, rb));
  return a;
}
`;

const groundColor = `
int kind = int(vPatch.z + 0.5);
vec2 p = vPlace.xy;
vec2 g = vPlace.zw;
vec2 size = vPatch.xy;
vec2 w = max(fwidth(p), vec2(1e-3));
float footprint = max(length(fwidth(g)), 1e-3);
vec4 nA = texture2D(baseNoise, g / 31.0);
vec4 nB = texture2D(baseNoise, g / 5.3 + vec2(0.4, 0.1));
vec4 nC = texture2D(baseNoise, g / 118.0);
vec4 nD = texture2D(baseNoise, vec2(g.x / 160.0, g.y / 9.0));
float grain = texture2D(baseNoise, g / 1.1).r;
float surfaceRough = 0.88;
float surfaceMetal = 0.0;
float occlusion = 1.0;
float bumpHeight = 0.0;
vec3 tone;
float white = 0.0;
float yellow = 0.0;
float red = 0.0;
float wear = smoothstep(0.32, 0.6, nB.r * 0.6 + nA.g * 0.4);
float crack = (1.0 - texture2D(baseNoise, g / 41.0).a) * smoothstep(0.52, 0.7, nC.g * 0.6 + nB.r * 0.4);
vec2 edgeDist = min(p, size - p);
if (kind == 0 || kind == 1) {
  tone = vec3(0.071, 0.071, 0.074) * (0.72 + 0.5 * nA.r) * (0.82 + 0.36 * nC.g);
  tone *= 0.86 + 0.28 * grain;
  float lane = abs(p.y - size.y * 0.5);
  if (kind == 0) {
    float half_ = size.x * 0.5;
    float fromEnd = half_ - abs(p.x - half_);
    float cross_ = p.y - size.y * 0.5;
    float touch = smoothstep(40.0, 130.0, fromEnd) * (1.0 - smoothstep(190.0, 330.0, fromEnd));
    float tyre = exp(-pow((abs(cross_) - 4.2) / 2.6, 2.0)) * (0.55 + 0.6 * nD.r);
    tone = mix(tone, vec3(0.021), clamp(touch * tyre * 1.05, 0.0, 0.88));
    float dash = stripe(mod(p.x - 20.0, 50.0) - 15.0, 15.0, w.x) * step(66.0, fromEnd);
    white = max(white, dash * stripe(cross_, 0.45, w.y));
    white = max(white, stripe(abs(cross_) - 20.6, 0.45, w.y));
    float bars = stripe(fract(abs(cross_) / 3.6) * 3.6 - 1.8, 0.92, w.y) * step(1.0, abs(cross_)) * step(abs(cross_), 18.0);
    white = max(white, bars * stripe(fromEnd - 21.0, 15.0, w.x));
    white = max(white, stripe(fromEnd - 4.0, 0.9, w.x));
    white = max(white, stripe(fromEnd - 205.0, 22.0, w.x) * stripe(abs(cross_) - 9.2, 3.0, w.y));
    white = max(white, stripe(fromEnd - 125.0, 11.0, w.x) * (stripe(abs(cross_) - 7.6, 0.8, w.y) + stripe(abs(cross_) - 10.4, 0.8, w.y) + stripe(abs(cross_) - 13.2, 0.8, w.y)));
    float near = step(p.x, half_);
    vec2 d = near > 0.5 ? vec2(cross_, fromEnd - 50.0) : vec2(-cross_, fromEnd - 50.0);
    float tens = near > 0.5 ? 0.0 : 2.0;
    float ones = near > 0.5 ? 7.0 : 5.0;
    white = max(white, digit(d + vec2(2.7, 0.0), tens, w.yx));
    white = max(white, digit(d - vec2(2.7, 0.0), ones, w.yx));
  } else {
    float x = vPatch.w > 0.5 ? p.x : size.x - p.x;
    float chevron = fract((x + lane) / 15.0) * 15.0 - 7.5;
    yellow = max(yellow, stripe(chevron, 0.75, max(w.x, w.y) * 1.5) * step(lane, 19.0));
  }
  float seam = 1.0 - smoothstep(0.03, 0.06 + footprint, abs(fract(p.y / 7.5) - 0.5) * 7.5);
  tone *= 1.0 - 0.28 * seam * clamp(0.2 / footprint, 0.0, 1.0);
  bumpHeight = grain * 0.02;
} else if (kind == 2 || kind == 3) {
  tone = vec3(0.105, 0.104, 0.101) * (0.75 + 0.42 * nA.r) * (0.82 + 0.34 * nC.g) * (0.9 + 0.2 * grain);
  float along = kind == 2 ? p.y - size.y * 0.5 : p.x - size.x * 0.5;
  float wide = kind == 2 ? w.y : w.x;
  if (vPatch.w < 0.5) {
    yellow = stripe(along, 0.16, wide);
    float side = (kind == 2 ? size.y : size.x) * 0.5 - 1.1;
    yellow = max(yellow, stripe(abs(along) - side, 0.1, wide) + stripe(abs(along) - side + 0.4, 0.1, wide));
    if (kind == 3) yellow = max(yellow, stripe(p.y - 9.0, 0.16, w.y) + stripe(p.y - 9.8, 0.16, w.y) * step(0.5, fract(p.x / 1.8)));
  }
  float rubber = exp(-pow((abs(along) - 2.6) / 1.1, 2.0)) * (0.3 + 0.4 * nD.r);
  tone = mix(tone, vec3(0.045), rubber * 0.5);
  bumpHeight = grain * 0.02;
} else if (kind == 4 || kind == 5) {
  tone = vec3(0.262, 0.254, 0.238) * (0.72 + 0.42 * nA.r) * (0.8 + 0.36 * nC.g) * (0.9 + 0.2 * grain);
  vec2 slab = g / 7.5;
  tone *= 0.88 + 0.22 * baseHash(floor(slab));
  vec2 j = abs(fract(slab) - 0.5);
  float joint = smoothstep(0.5 - (0.05 + footprint) / 7.5, 0.5, max(j.x, j.y));
  tone *= 1.0 - 0.42 * joint * clamp(0.3 / footprint, 0.0, 1.0);
  float oil = smoothstep(0.64, 0.84, nB.g * 0.55 + nA.g * 0.5);
  tone = mix(tone, tone * vec3(0.4, 0.38, 0.36), oil * 0.75);
  surfaceRough = mix(surfaceRough, 0.55, oil * 0.6);
  if (kind == 4) {
    float lane = p.y - 31.0;
    yellow = max(yellow, stripe(lane, 0.16, w.y));
    float stand = fract(p.x / 28.0 + 0.5) * 28.0 - 14.0;
    float zone = step(33.0, p.y) * step(p.y, 74.0);
    yellow = max(yellow, stripe(stand, 0.12, w.x) * zone);
    white = max(white, stripe(abs(stand) - 13.2, 0.1, w.x) * zone * step(0.4, fract(p.y / 2.0)));
    red = max(red, stripe(p.y - 74.5, 0.18, w.y));
    red = max(red, stripe(edgeDist.x - 1.4, 0.16, w.x));
    yellow = max(yellow, stripe(mod(p.x - 48.0, 96.0) - 48.0, 0.16, w.x) * step(74.5, p.y) * 0.9);
    tone = mix(tone, vec3(0.05), stripe(abs(lane) - 2.6, 0.5, 1.2) * 0.3 * nD.r);
  }
  bumpHeight = grain * 0.012;
} else if (kind == 6) {
  tone = vec3(0.23, 0.225, 0.215) * (0.72 + 0.45 * nA.r) * (0.9 + 0.2 * grain);
  vec2 c = p - size * 0.5;
  float r = length(c);
  float wr = max(w.x, w.y);
  white = max(white, stripe(r - 14.0, 0.45, wr));
  white = max(white, stripe(abs(c.x) - 3.2, 0.7, w.x) * step(abs(c.y), 5.2));
  white = max(white, stripe(c.y, 0.7, w.y) * step(abs(c.x), 3.2));
  yellow = max(yellow, stripe(r - 18.0, 0.3, wr));
} else {
  tone = vec3(0.09, 0.088, 0.084) * (0.75 + 0.45 * nA.r) * (0.88 + 0.24 * grain);
  float along = vPatch.w > 0.5 ? p.y : p.x;
  float across = vPatch.w > 0.5 ? p.x - size.x * 0.5 : p.y - size.y * 0.5;
  float half_ = (vPatch.w > 0.5 ? size.x : size.y) * 0.5;
  float wa = vPatch.w > 0.5 ? w.x : w.y;
  float wl = vPatch.w > 0.5 ? w.y : w.x;
  if (half_ < 6.0) {
    white = max(white, stripe(across, 0.08, wa) * stripe(mod(along, 9.0) - 1.5, 1.5, wl));
    white = max(white, stripe(abs(across) - half_ + 0.5, 0.07, wa) * 0.8);
  }
  float dust = smoothstep(half_ - 2.2, half_, abs(across) + nB.r * 1.6 - 0.6);
  tone = mix(tone, vec3(0.2, 0.155, 0.1), dust * 0.6);
  bumpHeight = grain * 0.02;
}
tone *= 1.0 - 0.4 * crack * clamp(0.12 / footprint, 0.0, 1.0);
float paint = 1.0 - 0.75 * wear * (kind == 0 ? 0.7 : 1.0);
tone = mix(tone, vec3(0.62, 0.62, 0.6), clamp(white, 0.0, 1.0) * paint);
tone = mix(tone, vec3(0.58, 0.38, 0.035), clamp(yellow, 0.0, 1.0) * paint);
tone = mix(tone, vec3(0.42, 0.045, 0.03), clamp(red, 0.0, 1.0) * paint);
float verge = smoothstep(0.02, 0.4, -min(edgeDist.x, edgeDist.y) + (nB.r - 0.5) * 0.5);
tone = mix(tone, mix(vec3(0.13, 0.108, 0.07), vec3(0.075, 0.078, 0.034), nB.g) * (0.55 + 0.9 * grain), verge);
vec4 site = texture2D(baseSite, (vBaseWorld.xz - SITE_CENTER) / SITE_SPAN + 0.5);
occlusion = site.r;
float puddle = smoothstep(0.55, 0.72, nC.g * 0.6 + nA.g * 0.4);
tone *= mix(1.0, 0.55, baseWet);
surfaceRough = mix(surfaceRough, mix(0.42, 0.06, puddle), baseWet);
bumpHeight *= 1.0 - baseWet * puddle;
diffuseColor.rgb = tone;
`;

const groundNormal = `
normal = baseBump(normal, -vViewPosition, bumpHeight * clamp(0.12 / footprint, 0.0, 1.0));
`;

const groundEmissive = `
totalEmissiveRadiance = tone * vec3(1.0, 0.82, 0.58) * site.g * 2.0 * baseNight;
`;

export function createGroundMaterial(center) {
  baseNoiseTexture();
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -8 });
  const constants = `\nconst vec2 SITE_CENTER = vec2(${center.x.toFixed(1)}, ${center.z.toFixed(1)});\nconst float SITE_SPAN = ${(SITE_HALF * 2).toFixed(1)};\n`;
  material.onBeforeCompile = (shader) =>
    patch(shader, {
      vertexPars: groundVertexPars,
      vertexBegin: groundVertex,
      fragmentPars: groundFragmentPars + constants,
      color: groundColor,
      normal: groundNormal,
      emissive: groundEmissive,
      occlusion: 'occlusion',
    });
  material.customProgramCacheKey = () => 'base-ground';
  return material;
}

const veilColor = `
vec2 at = vBaseWorld.xz - SITE_CENTER;
vec4 site = texture2D(baseSite, at / SITE_SPAN + 0.5);
vec4 nA = texture2D(baseNoise, at / 17.0);
vec4 nB = texture2D(baseNoise, at / 71.0);
float rim = 1.0 - smoothstep(SITE_SPAN * 0.4, SITE_SPAN * 0.49, max(abs(at.x), abs(at.y)));
float dirt = clamp(site.b * 1.3 - 0.35 + (nA.r - 0.5) * 0.7 + (nB.g - 0.5) * 0.5, 0.0, 1.0) * rim;
vec3 tone = mix(vec3(0.155, 0.12, 0.08), vec3(0.21, 0.17, 0.12), nA.g) * (0.7 + 0.5 * nA.r);
tone *= mix(1.0, 0.6, baseWet);
float surfaceRough = 0.95;
float surfaceMetal = 0.0;
float occlusion = site.r;
float soilCover = dirt * 0.74;
diffuseColor.rgb = tone;
`;

const veilFinish = `
float shade = 1.0 - (0.3 + 0.7 * baseCast) * (0.45 + 0.55 * site.r);
shade *= rim * (1.0 - baseNight * 0.55);
float cover = 1.0 - (1.0 - soilCover) * (1.0 - shade);
vec3 lamp = mix(vec3(0.075, 0.085, 0.04), tone, dirt) * vec3(1.0, 0.82, 0.58) * site.g * 2.0 * baseNight * rim;
gl_FragColor = vec4((outgoingLight * soilCover + lamp) * vBaseAirT + vBaseAirL * cover, cover);
`;

export function createVeilMaterial(center) {
  baseNoiseTexture();
  const material = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.95,
    metalness: 0,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -5,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });
  const constants = `\nconst vec2 SITE_CENTER = vec2(${center.x.toFixed(1)}, ${center.z.toFixed(1)});\nconst float SITE_SPAN = ${(SITE_HALF * 2).toFixed(1)};\n`;
  material.onBeforeCompile = (shader) =>
    patch(shader, { vertexPars: '', vertexBegin: '', fragmentPars: constants, color: veilColor, normal: '', emissive: '', occlusion: 'occlusion', finish: veilFinish });
  material.customProgramCacheKey = () => 'base-veil';
  return material;
}

export function createShadowMaterial(wreck = false) {
  return new THREE.ShaderMaterial({
    uniforms: { baseState: baseUniforms.baseState },
    vertexShader: `
      attribute vec3 aInfo;
      uniform float baseState[${MAX_STRUCTURES}];
      void main() {
        vec3 p = position;
        if (${wreck ? 'baseState[int(aInfo.x + 0.5)] < 0.5' : 'baseState[int(aInfo.x + 0.5)] > 0.5'}) p = vec3(0.0, -9000.0, 0.0);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `
      void main() {
        gl_FragColor = vec4(1.0);
      }`,
    colorWrite: false,
    side: THREE.DoubleSide,
  });
}

export function createLampMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...skyUniforms(), ...baseUniforms, lampScale: { value: 600 } },
    vertexShader: `
      #include <common>
      ${skyGLSL}
      attribute vec4 aLamp;
      attribute vec3 aGlow;
      uniform float baseNight;
      uniform float baseTime;
      uniform float lampScale;
      uniform float baseState[${MAX_STRUCTURES}];
      varying vec3 vGlow;
      void main() {
        vec3 transformed = position;
        ${projectVertex}
        vec3 airT;
        aerialPerspective(cameraPosition, (modelMatrix * vec4(position, 1.0)).xyz, airT);
        float depth = max(-mvPosition.z, 1.0);
        float drawn = aLamp.x * lampScale / depth;
        float size = max(drawn, 1.6);
        gl_PointSize = min(size, 90.0);
        float blink = aLamp.z > 0.5 ? smoothstep(0.55, 0.75, sin(baseTime * 3.1 + aLamp.z * 2.4)) : 1.0;
        float strength = mix(aLamp.y, 1.0, baseNight) * blink * min(1.0, 0.25 + drawn / 1.6);
        if (baseState[int(aLamp.w + 0.5)] > 0.5) strength = 0.0;
        vGlow = aGlow * strength * airT;
      }`,
    fragmentShader: `
      varying vec3 vGlow;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        if (r > 1.0) discard;
        float core = smoothstep(0.34, 0.12, r);
        float halo = (1.0 - r) * (1.0 - r) * 0.22;
        gl_FragColor = vec4(vGlow * (core + halo), 0.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });
}
