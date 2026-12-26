import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const SHIP_LOD_URLS = {
  fighter: '/models/fighter-lod.glb',
  interceptor: '/models/interceptor-lod.glb',
  gunship: '/models/gunship-lod.glb',
  bomber: '/models/bomber-lod.glb',
  raza: '/models/raza-lod.glb',
  konjic: '/models/konjic-lod.glb',
  narval: '/models/narval-lod.glb',
  jez: '/models/jez-lod.glb',
};

export const LOD_DISTANCE = 260;
export const DETAIL_DISTANCE = 900;

const cache = new Map();
let material = null;

function lodMaterial() {
  if (!material) material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.35 });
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

function buildGeometry(scene, colors) {
  scene.updateMatrixWorld(true);
  const parts = [];
  scene.traverse((child) => {
    if (!child.isMesh) return;
    const src = child.geometry;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', floatAttribute(src.attributes.position));
    g.setAttribute('normal', floatAttribute(src.attributes.normal));
    if (src.index) g.setIndex(Array.from(src.index.array));
    g.applyMatrix4(child.matrixWorld);
    const c = colors(child.material.name);
    const data = new Uint8Array(src.attributes.position.count * 3);
    for (let i = 0; i < data.length; i += 3) {
      data[i] = Math.min(255, c.r * 255);
      data[i + 1] = Math.min(255, c.g * 255);
      data[i + 2] = Math.min(255, c.b * 255);
    }
    g.setAttribute('color', new THREE.BufferAttribute(data, 3, true));
    parts.push(g);
  });
  const merged = mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  merged.computeBoundingSphere();
  return merged;
}

export function createShipLod(classId, palette, scene, colors) {
  const key = `${classId}-${palette}`;
  if (!cache.has(key)) cache.set(key, buildGeometry(scene, colors));
  const mesh = new THREE.Mesh(cache.get(key), lodMaterial());
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.visible = false;
  return mesh;
}
