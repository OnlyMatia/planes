import * as THREE from 'three';

export const PATTERN_IDS = ['solid', 'twotone', 'splinter', 'camo', 'digital', 'stripes', 'tiger', 'fade'];

export const PAINT_SPACE = 16;

export const ENEMY_PAINTS = [
  { primary: '#5b6470', secondary: '#2f353d', pattern: 'splinter' },
  { primary: '#6a6b4c', secondary: '#33382a', pattern: 'camo' },
  { primary: '#a08b66', secondary: '#5e4a34', pattern: 'camo' },
  { primary: '#4c5a68', secondary: '#23303f', pattern: 'digital' },
  { primary: '#3b3e44', secondary: '#6b2b22', pattern: 'tiger' },
  { primary: '#7d8790', secondary: '#48525d', pattern: 'twotone' },
  { primary: '#33383d', secondary: '#8a3a26', pattern: 'stripes' },
  { primary: '#8b7f6c', secondary: '#3a3430', pattern: 'fade' },
];

const COVERAGE = { solid: 0, twotone: 0.5, splinter: 0.5, camo: 0.46, digital: 0.46, stripes: 0.36, tiger: 0.34, fade: 0.5 };

export function patternIndex(pattern) {
  return Math.max(0, PATTERN_IDS.indexOf(pattern));
}

export function paintKey(paint) {
  return `${paint.primary}-${paint.secondary}-${paint.pattern}`;
}

const mixA = new THREE.Color();
const mixB = new THREE.Color();

export function averagePaint(paint, target) {
  mixA.set(paint.primary);
  mixB.set(paint.secondary);
  return target.copy(mixA).lerp(mixB, COVERAGE[paint.pattern] ?? 0);
}

const vertexHead = `
attribute vec4 paintPos;
varying vec3 vPaintPos;
varying vec3 vPaintNormal;
void main() {`;

const fragmentHead = `
uniform vec3 paintA;
uniform vec3 paintB;
uniform float paintPattern;
uniform float paintRough;
uniform float paintDetail;
varying vec3 vPaintPos;
varying vec3 vPaintNormal;

float paintHash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float paintNoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(paintHash(i), paintHash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(paintHash(i + vec3(0.0, 1.0, 0.0)), paintHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(paintHash(i + vec3(0.0, 0.0, 1.0)), paintHash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(paintHash(i + vec3(0.0, 1.0, 1.0)), paintHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z);
}

float paintEdge(float f) {
  float w = max(fwidth(f), 1e-4) * 0.8;
  return smoothstep(-w, w, f);
}

float paintWave(float t) {
  return abs(fract(t) - 0.5) * 4.0 - 1.0;
}

float paintPixel(vec2 cell, bool top) {
  vec3 c = top ? vec3(cell.x, 3.0, cell.y) : vec3(9.0, cell.x, cell.y);
  vec3 s = c * vec3(0.27, 0.3, 0.21) + vec3(6.4, 2.2, 13.1);
  return step(0.8, paintNoise(s) + 0.55 * paintNoise(s * 3.1 + 3.3));
}

float paintMaskAt(vec3 p, vec3 n) {
  float side = abs(p.x);
  if (paintPattern < 0.5) return 0.0;
  if (paintPattern < 1.5) {
    float wedge = paintEdge(side * 0.85 - p.z * 0.62 - 2.35 + p.y * 0.35);
    return max(wedge, paintEdge(-n.y - 0.2));
  }
  if (paintPattern < 2.5) {
    vec3 q = p + vec3(3.7, 1.3, 0.6);
    float f = paintWave(dot(q, vec3(0.21, 0.13, 0.1)));
    f += paintWave(dot(q, vec3(-0.13, 0.22, 0.19)) + 0.27);
    f += 0.7 * paintWave(dot(q, vec3(0.07, -0.18, 0.31)) + 0.61);
    return paintEdge(f - 0.05);
  }
  if (paintPattern < 3.5) {
    vec3 q = p * vec3(0.8, 0.85, 0.62) + vec3(11.3, 4.1, 7.7);
    float f = paintNoise(q) + 0.42 * paintNoise(q * 2.3 + 5.2);
    return paintEdge(f - 0.72);
  }
  if (paintPattern < 4.5) {
    bool top = abs(n.y) > 0.6;
    vec2 q = (top ? p.xz : p.yz) / 0.3;
    vec2 w = max(fwidth(q), vec2(1e-4));
    vec2 cell = floor(q) + 0.5;
    vec2 off = q - cell;
    vec2 gap = (0.5 - abs(off)) / w;
    vec2 next = gap.x < gap.y ? vec2(off.x < 0.0 ? -1.0 : 1.0, 0.0) : vec2(0.0, off.y < 0.0 ? -1.0 : 1.0);
    return mix(paintPixel(cell, top), paintPixel(cell + next, top), 0.5 * clamp(1.0 - 2.0 * min(gap.x, gap.y), 0.0, 1.0));
  }
  if (paintPattern < 5.5) {
    float t = (p.z + side * 0.62 + p.y * 0.85 + 0.45) / 2.1;
    return paintEdge(0.19 - abs(fract(t) - 0.5));
  }
  if (paintPattern < 6.5) {
    float bend = paintNoise(p * vec3(0.9, 0.9, 0.7) + 4.7);
    float t = p.z * 0.78 + side * 0.22 + p.y * 0.3 + bend * 0.85;
    float id = floor(t);
    float body = smoothstep(0.05, 1.5, side + max(0.0, abs(p.y) - 0.35) * 0.8 - 0.25 * fract(id * 0.37));
    float width = 0.36 * body * (0.35 + 1.1 * paintNoise(vec3(side * 0.8, p.y * 0.8, id * 3.1)));
    return paintEdge(width - abs(fract(t) - 0.5));
  }
  float soft = paintNoise(p * 1.4) * 0.9 + paintNoise(p * 4.5) * 0.35;
  return smoothstep(2.6, -3.4, p.z - side * 0.18 + soft - 0.6);
}
void main() {
  float paintMask = paintMaskAt(vPaintPos, normalize(vPaintNormal));`;

function patch(shader, uniforms) {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace('void main() {', vertexHead)
    .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n  vPaintPos = paintPos.xyz * ${PAINT_SPACE.toFixed(1)};\n  vPaintNormal = normal;`);
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', fragmentHead)
    .replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.rgb = mix(vec3(0.6), diffuseColor.rgb, paintDetail) * 1.62 * mix(paintA, paintB, paintMask);')
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = clamp(roughnessFactor + paintRough + paintMask * 0.07, 0.08, 1.0);');
}

export function createPaintMaterial(textures, { physical = false, matte = 0.12, clearcoat = 0.25, detail = 0.75 } = {}) {
  const Base = physical ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const material = new Base({
    color: '#ffffff',
    map: textures.map,
    roughnessMap: textures.roughnessMap,
    normalMap: textures.normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8).multiplyScalar(detail),
    roughness: 1,
    metalness: 0.28,
    ...(physical ? { clearcoat, clearcoatRoughness: 0.4 } : {}),
  });
  const uniforms = {
    paintA: { value: new THREE.Color('#808080') },
    paintB: { value: new THREE.Color('#404040') },
    paintPattern: { value: 0 },
    paintRough: { value: matte },
    paintDetail: { value: detail },
  };
  material.userData.paint = uniforms;
  material.onBeforeCompile = (shader) => patch(shader, uniforms);
  material.customProgramCacheKey = () => 'storm-paint-1';
  return material;
}

export function applyPaint(material, paint) {
  const u = material.userData.paint;
  u.paintA.value.set(paint.primary);
  u.paintB.value.set(paint.secondary);
  u.paintPattern.value = patternIndex(paint.pattern);
}

const ready = new WeakSet();
const relative = new THREE.Matrix4();
const rootInverse = new THREE.Matrix4();
const point = new THREE.Vector3();

export function preparePaintSpace(source, isPainted) {
  if (ready.has(source)) return;
  ready.add(source);
  source.updateWorldMatrix(true, true);
  rootInverse.copy(source.matrixWorld).invert();
  source.traverse((child) => {
    if (!child.isMesh || !isPainted(child.material?.name) || child.geometry.attributes.paintPos) return;
    relative.multiplyMatrices(rootInverse, child.matrixWorld);
    const position = child.geometry.attributes.position;
    const data = new Int16Array(position.count * 4);
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(relative).multiplyScalar(32767 / PAINT_SPACE).clampScalar(-32767, 32767);
      data[i * 4] = Math.round(point.x);
      data[i * 4 + 1] = Math.round(point.y);
      data[i * 4 + 2] = Math.round(point.z);
      data[i * 4 + 3] = 32767;
    }
    child.geometry.setAttribute('paintPos', new THREE.BufferAttribute(data, 4, true));
  });
}
