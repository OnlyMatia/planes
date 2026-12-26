import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { modelUrls, stageGroup } from './shipModel.js';

export const SHIP_LOD_URLS = modelUrls('-lod');

export const SHIP_PARTS_LOD_URLS = modelUrls('-parts-lod', false);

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

function groupOf(object) {
  for (let node = object; node; node = node.parent) if (node.name && node.name.startsWith('part-')) return node.name.slice(5);
  return null;
}

function buildShape(scenes, allowed) {
  const parts = [];
  const ranges = [];
  const add = (child) => {
    if (!child.isMesh) return;
    const group = allowed ? groupOf(child) : null;
    if (group && !allowed.has(group)) return;
    const src = child.geometry;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', floatAttribute(src.attributes.position));
    g.setAttribute('normal', floatAttribute(src.attributes.normal));
    if (src.index) g.setIndex(Array.from(src.index.array));
    g.applyMatrix4(child.matrixWorld);
    ranges.push([child.material.name, src.attributes.position.count]);
    parts.push(g);
  };
  for (const scene of scenes) {
    scene.updateMatrixWorld(true);
    scene.traverse(add);
  }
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

function lodGroups(classId, stages) {
  const picked = ['core', 'gun0', 'missile0', stageGroup(classId, 'wings', stages.wings), stageGroup(classId, 'engine', stages.engine)];
  return new Set(picked.filter(Boolean));
}

export function createShipLod(classId, palette, scene, colors, { stages = null, parts = null } = {}) {
  const evolved = !!parts && !!stages && (stages.wings > 0 || stages.engine > 0);
  const form = evolved ? `${classId}-${stages.wings}${stages.engine}` : classId;
  const key = `${form}-${palette}`;
  let geometry = cache.get(key);
  if (!geometry) {
    if (!shapes.has(form)) shapes.set(form, evolved ? buildShape([scene, parts], lodGroups(classId, stages)) : buildShape([scene], null));
    geometry = paintShape(shapes.get(form), colors);
    cache.set(key, geometry);
    if (cache.size > MAX_PAINTED) cache.delete(cache.keys().next().value);
  }
  const mesh = new THREE.Mesh(geometry, lodMaterial());
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.visible = false;
  return mesh;
}

export function lodShape(classId) {
  const shape = shapes.get(classId);
  return shape ? shape.geometry : null;
}

export function ensureLodShape(classId, scene) {
  if (!shapes.has(classId)) shapes.set(classId, buildShape([scene], null));
  return shapes.get(classId).geometry;
}
