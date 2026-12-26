import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const SHIP_LOD_URLS = Object.fromEntries(['f35', 'f22', 'su35', 'f15e', 'orni', 'bomber'].map((id) => [id, `/models/${id}-lod.glb`]));

export const LOD_DISTANCE = 260;
export const DETAIL_DISTANCE = 900;

const MAX_PAINTED = 96;
const shapes = new Map();
const cache = new Map();
let material = null;

function lodMaterial() {
  if (!material) material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.28 });
  return material;
}

function floatAttribute(source) {
  const out = new Float32Array(source.count * 3);
  for (let i = 0; i < source.count; i++) {
    out[i * 3] = source.getX(i);
    out[i * 3 + 1] = source.getY(i);
    out[i * 3 + 2] = source.getZ(i);
  }
  return new THREE.BufferAttribute(out, 3);
}

function buildShape(scene) {
  scene.updateMatrixWorld(true);
  const parts = [];
  const ranges = [];
  scene.traverse((child) => {
    if (!child.isMesh) return;
    const src = child.geometry;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', floatAttribute(src.attributes.position));
    g.setAttribute('normal', floatAttribute(src.attributes.normal));
    if (src.index) g.setIndex(Array.from(src.index.array));
    g.applyMatrix4(child.matrixWorld);
    ranges.push([child.material.name, src.attributes.position.count]);
    parts.push(g);
  });
  const geometry = mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  geometry.computeBoundingSphere();
  return { geometry, ranges };
}

function paintShape({ geometry, ranges }, colors) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', geometry.attributes.position);
  g.setAttribute('normal', geometry.attributes.normal);
  g.setIndex(geometry.index);
  g.boundingSphere = geometry.boundingSphere;
  const data = new Uint8Array(geometry.attributes.position.count * 4);
  let at = 0;
  for (const [name, count] of ranges) {
    const c = colors(name);
    const r = Math.min(255, c.r * 255);
    const gr = Math.min(255, c.g * 255);
    const b = Math.min(255, c.b * 255);
    for (let i = 0; i < count; i++, at += 4) {
      data[at] = r;
      data[at + 1] = gr;
      data[at + 2] = b;
      data[at + 3] = 255;
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(data, 4, true));
  return g;
}

export function createShipLod(classId, palette, scene, colors) {
  const key = `${classId}-${palette}`;
  let geometry = cache.get(key);
  if (!geometry) {
    if (!shapes.has(classId)) shapes.set(classId, buildShape(scene));
    geometry = paintShape(shapes.get(classId), colors);
    cache.set(key, geometry);
    if (cache.size > MAX_PAINTED) cache.delete(cache.keys().next().value);
  }
  const mesh = new THREE.Mesh(geometry, lodMaterial());
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.visible = false;
  return mesh;
}
