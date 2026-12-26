import * as THREE from 'three';
import { FOREST, TERRAIN, terrainState } from './terrain.js';

export function buildHeightTexture() {
  const n = TERRAIN.size;
  const { heights, depth } = terrainState;
  const base = new Float32Array(n * n * 2);
  for (let k = 0; k < n * n; k++) {
    const d = (depth[k] - 128) * 0.25;
    base[k * 2] = heights[k] - Math.max(d, 0);
    base[k * 2 + 1] = heights[k] + Math.min(d, 0);
  }
  const mipmaps = [{ data: base, width: n, height: n }];
  let prev = base;
  let size = n;
  while (size > 1) {
    const next = size >> 1;
    const data = new Float32Array(next * next * 2);
    for (let j = 0; j < next; j++) {
      for (let i = 0; i < next; i++) {
        const a = (j * 2 * size + i * 2) * 2;
        const b = a + size * 2;
        const o = (j * next + i) * 2;
        data[o] = (prev[a] + prev[a + 2] + prev[b] + prev[b + 2]) * 0.25;
        data[o + 1] = (prev[a + 1] + prev[a + 3] + prev[b + 1] + prev[b + 3]) * 0.25;
      }
    }
    mipmaps.push({ data, width: next, height: next });
    prev = data;
    size = next;
  }
  const tex = new THREE.DataTexture(base, n, n, THREE.RGFormat, THREE.FloatType);
  tex.mipmaps = mipmaps;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

export function buildForestTexture() {
  const tex = new THREE.DataTexture(terrainState.forest, FOREST.size, FOREST.size, THREE.RedFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

function planes(list, size, format, mips) {
  const data = new Uint8Array(size * size * list.length);
  list.forEach((plane, c) => {
    for (let k = 0; k < plane.length; k++) data[k * list.length + c] = plane[k];
  });
  const tex = new THREE.DataTexture(data, size, size, format, THREE.UnsignedByteType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  tex.generateMipmaps = mips;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  return tex;
}

export function buildRoadTexture() {
  return planes(terrainState.road, TERRAIN.size, THREE.RGFormat, false);
}

export function buildRegionTexture() {
  return planes(terrainState.region, TERRAIN.regionSize, THREE.RGBAFormat, false);
}

export function villageUniform() {
  return Array.from({ length: 16 }, (_, k) => {
    const v = terrainState.places.villages[k];
    return new THREE.Vector3(v ? v[0] : 0, v ? v[1] : 0, v ? v[2] : 0);
  });
}

function seeded(seed) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export const STRATA_SPAN = 760;

export function buildStrataTexture() {
  const size = 1024;
  const data = new Uint8Array(size * 4);
  const rand = seeded(91);
  const jut = new Float32Array(size);
  const tone = new Float32Array(size);
  const warm = new Float32Array(size);
  const layer = (thin, thick, power, tint) => {
    let at = 0;
    while (at < size) {
      const len = Math.max(2, Math.round(thin + (thick - thin) * rand()));
      const p = rand();
      const c = rand() - 0.5;
      const w = rand() - 0.5;
      for (let k = at; k < Math.min(at + len, size); k++) {
        const t = (k - at) / len;
        const edge = Math.min(1, Math.min(t, 1 - t) * 6);
        jut[k] += power * p * (0.35 + 0.65 * edge);
        tone[k] += tint * c;
        warm[k] += tint * w;
      }
      at += len;
    }
  };
  layer(70, 170, 0.5, 0.5);
  layer(14, 46, 0.32, 0.42);
  layer(3, 11, 0.18, 0.3);
  for (let k = 0; k < size; k++) {
    const t = 0.5 + tone[k] * 0.26;
    const w = warm[k] * 0.12;
    data[k * 4] = THREE.MathUtils.clamp(t + w, 0, 1) * 255;
    data[k * 4 + 1] = THREE.MathUtils.clamp(t, 0, 1) * 255;
    data[k * 4 + 2] = THREE.MathUtils.clamp(t - w * 1.2, 0, 1) * 255;
    data[k * 4 + 3] = THREE.MathUtils.clamp(jut[k], 0, 1) * 255;
  }
  const tex = new THREE.DataTexture(data, size, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

const quadVertex = `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

const copyFragment = `
uniform sampler2D map;
varying vec2 vUv;
void main() {
  gl_FragColor = texture2D(map, vUv);
}`;

export function fullscreenTriangle() {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  return geometry;
}

export function buildMaterialArray(gl, sources, colorSpace, anisotropy) {
  const size = sources[0].image.width;
  const target = new THREE.WebGLArrayRenderTarget(size, size, sources.length, {
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    colorSpace,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    anisotropy,
  });
  const material = new THREE.ShaderMaterial({
    vertexShader: quadVertex,
    fragmentShader: copyFragment,
    uniforms: { map: { value: null } },
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const geometry = fullscreenTriangle();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  const camera = new THREE.Camera();
  const previous = gl.getRenderTarget();
  const auto = gl.autoClear;
  gl.autoClear = false;
  sources.forEach((tex, layer) => {
    tex.colorSpace = colorSpace;
    tex.flipY = false;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearFilter;
    tex.needsUpdate = true;
    material.uniforms.map.value = tex;
    target.texture.generateMipmaps = layer === sources.length - 1;
    gl.setRenderTarget(target, layer);
    gl.render(scene, camera);
    tex.dispose();
  });
  gl.setRenderTarget(previous);
  gl.autoClear = auto;
  geometry.dispose();
  material.dispose();
  return target;
}
