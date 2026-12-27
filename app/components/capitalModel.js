import * as THREE from 'three';
import { createPanelTextures } from './hullTextures.js';
import { CAPITAL_LAYOUT } from './modelLayout.js';
import { FLEET } from './modes.js';

export const CAPITAL_MODEL_URLS = { bastion: '/models/bastion.glb', kolos: '/models/kolos.glb' };
export const TURRET_MODEL_URLS = { bastion: '/models/turret-bastion.glb', kolos: '/models/turret-kolos.glb' };

const DESIGNS = {
  bastion: { hull: '#8b929c', secondary: '#4c535d', dark: '#1d2127', accent: '#2a6fb0', glow: new THREE.Color(1.2, 3.5, 8), reactor: new THREE.Color(1.5, 5, 9), lights: new THREE.Color(3, 3.4, 4) },
  kolos: { hull: '#5d5550', secondary: '#3a3430', dark: '#16120f', accent: '#a8321e', glow: new THREE.Color(8, 2.4, 0.6), reactor: new THREE.Color(9, 2.8, 0.8), lights: new THREE.Color(4, 3, 2) },
};

let textures = null;

function materialsFor(design) {
  if (!textures) {
    textures = createPanelTextures(23, 512);
    for (const key of ['map', 'roughnessMap', 'normalMap']) textures[key]?.repeat.multiplyScalar(FLEET.scale);
  }
  const d = DESIGNS[design];
  const t = textures;
  return {
    hull: new THREE.MeshStandardMaterial({ color: d.hull, map: t.map, roughnessMap: t.roughnessMap, normalMap: t.normalMap, roughness: 1, metalness: 0.45 }),
    secondary: new THREE.MeshStandardMaterial({ color: d.secondary, map: t.map, normalMap: t.normalMap, roughness: 0.75, metalness: 0.5 }),
    dark: new THREE.MeshStandardMaterial({ color: d.dark, roughness: 0.6, metalness: 0.6 }),
    accent: new THREE.MeshStandardMaterial({ color: d.accent, roughness: 0.5, metalness: 0.3 }),
    glow: new THREE.MeshBasicMaterial({ color: d.glow }),
    reactor: new THREE.MeshBasicMaterial({ color: d.reactor.clone() }),
    lights: new THREE.MeshBasicMaterial({ color: d.lights }),
    reactorBase: d.reactor,
  };
}

function toBox(b) {
  return new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5]));
}

export function capitalInfo(design) {
  const layout = CAPITAL_LAYOUT[design];
  const grow = (v) => v.map((n) => n * FLEET.scale);
  return {
    turretMounts: layout.turretMounts.map(([pos, normal]) => [grow(pos), normal]),
    weakPoint: grow(layout.weakPoint),
    spawn: grow(layout.spawn),
    turretHeadY: layout.turretHeadY * FLEET.turretScale,
    colliders: layout.colliders.map((b) => toBox(grow(b))),
  };
}

function applyMaterials(root, mat) {
  root.traverse((child) => {
    if (!child.isMesh) return;
    const material = mat[child.material && child.material.name];
    if (material) child.material = material;
    child.castShadow = false;
    child.receiveShadow = false;
  });
}

export function createCapitalModel(design, source = null) {
  const mat = materialsFor(design);
  const root = new THREE.Group();
  if (source) root.add(source.clone(true));
  root.scale.setScalar(FLEET.scale);
  applyMaterials(root, mat);
  return { root, info: capitalInfo(design), materials: mat, reactorMaterial: mat.reactor, reactorBase: mat.reactorBase };
}

export function createTurretModel(design, source, materials = null) {
  const group = source.clone(true);
  group.scale.setScalar(FLEET.turretScale);
  applyMaterials(group, materials || materialsFor(design));
  const head = group.getObjectByName('head') || new THREE.Group();
  return { group, head };
}
