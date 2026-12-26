import * as THREE from 'three';
import { createPanelTextures } from './hullTextures.js';
import { SHIP_LAYOUT } from './modelLayout.js';

export const SHIP_MODEL_URLS = {
  fighter: '/models/fighter.glb',
  interceptor: '/models/interceptor.glb',
  gunship: '/models/gunship.glb',
  bomber: '/models/bomber.glb',
  raza: '/models/raza.glb',
  konjic: '/models/konjic.glb',
  narval: '/models/narval.glb',
  jez: '/models/jez.glb',
};

const PALETTES = {
  player: {
    hull: '#cfcbc2',
    secondary: '#6b7079',
    dark: '#1c1f24',
    accent: '#b4532e',
    glass: '#0e1c26',
    engine: new THREE.Color(1.4, 4.5, 8),
  },
  ally: {
    hull: '#9aa4b2',
    secondary: '#3e4a5c',
    dark: '#151a22',
    accent: '#2f7fd0',
    glass: '#0e1c26',
    engine: new THREE.Color(1.2, 3.8, 8),
  },
  enemy: {
    hull: '#34373e',
    secondary: '#1e2025',
    dark: '#0c0d10',
    accent: '#6e1410',
    glass: '#1c0606',
    engine: new THREE.Color(9, 2.2, 0.5),
  },
};

let textures = null;
const materialCache = {};

const LOD_COLORS = { fuselage: 'hull', wing: 'hull', fin: 'hull', nacelle: 'secondary', secondary: 'secondary', dark: 'dark', accent: 'accent', glass: 'glass' };
const lodColor = new THREE.Color();

export function paletteColor(palette) {
  const p = PALETTES[palette];
  return (name) => lodColor.set(LOD_COLORS[name] ? p[LOD_COLORS[name]] : name === 'metal' ? '#5c5f66' : '#101216');
}

function getMaterials(name) {
  if (materialCache[name]) return materialCache[name];
  if (!textures) {
    const base = createPanelTextures(11, 512);
    textures = { fuselage: base, wing: base, fin: base, nacelle: base };
  }
  const p = PALETTES[name];
  const coated = name === 'player';
  const Hull = coated ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const hull = (t, color) =>
    new Hull({
      color,
      map: t.map,
      roughnessMap: t.roughnessMap,
      normalMap: t.normalMap,
      normalScale: new THREE.Vector2(0.7, 0.7),
      roughness: 1,
      metalness: 0.35,
      ...(coated ? { clearcoat: 0.3, clearcoatRoughness: 0.35 } : {}),
    });
  const nacelle = hull(textures.nacelle, p.secondary);
  materialCache[name] = {
    fuselage: hull(textures.fuselage, p.hull),
    wing: hull(textures.wing, p.hull),
    fin: hull(textures.fin, p.hull),
    nacelle,
    secondary: new THREE.MeshStandardMaterial({ color: p.secondary, roughness: 0.6, metalness: 0.5 }),
    dark: new THREE.MeshStandardMaterial({ color: p.dark, roughness: 0.5, metalness: 0.6 }),
    accent: new THREE.MeshStandardMaterial({ color: p.accent, roughness: 0.5, metalness: 0.2 }),
    metal: new THREE.MeshStandardMaterial({ color: '#5c5f66', roughness: 0.28, metalness: 0.95 }),
    glass: coated
      ? new THREE.MeshPhysicalMaterial({ color: p.glass, roughness: 0.04, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 2 })
      : new THREE.MeshStandardMaterial({ color: p.glass, roughness: 0.06, metalness: 0.6, envMapIntensity: 2 }),
    engine: new THREE.MeshBasicMaterial({ color: p.engine }),
    navLeft: new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 0.25, 0.1) }),
    navRight: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 5, 0.6) }),
    strobe: new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5, 5) }),
  };
  return materialCache[name];
}

const specCache = {};

function toBox(b) {
  return new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5]));
}

export function shipSpec(classId) {
  if (specCache[classId]) return specCache[classId];
  const layout = SHIP_LAYOUT[classId] || SHIP_LAYOUT.fighter;
  const boxes = layout.hit.map(toBox);
  let radius = 0;
  for (const b of boxes) {
    radius = Math.max(radius, Math.hypot(Math.max(-b.min.x, b.max.x), Math.max(-b.min.y, b.max.y), Math.max(-b.min.z, b.max.z)));
  }
  let wingtips = (layout.wingtips || []).map((w) => new THREE.Vector3(...w));
  if (!wingtips.length) {
    let tip = null;
    for (const b of boxes) if (!tip || b.max.x > tip.max.x) tip = b;
    const x = tip ? tip.max.x : 4;
    const y = tip ? (tip.min.y + tip.max.y) * 0.5 : 0;
    const z = tip ? tip.min.z : -2;
    wingtips = [new THREE.Vector3(x, y, z), new THREE.Vector3(-x, y, z)];
  }
  specCache[classId] = {
    muzzles: layout.muzzles.map((m) => new THREE.Vector3(...m)),
    engines: layout.engines.map((e) => [...e]),
    wingtips,
    drop: new THREE.Vector3(...layout.drop),
    hit: { boxes, radius },
  };
  return specCache[classId];
}

export function scaleHitShape(hit, s) {
  return { boxes: hit.boxes.map((b) => new THREE.Box3(b.min.clone().multiplyScalar(s), b.max.clone().multiplyScalar(s))), radius: hit.radius * s };
}

export function createShip(classId = 'fighter', palette = 'player', { shadows = false, source = null } = {}) {
  const mats = getMaterials(palette);
  const root = source ? source.clone(true) : new THREE.Group();
  root.traverse((child) => {
    if (child !== root) {
      child.updateMatrix();
      child.matrixAutoUpdate = false;
    }
    if (!child.isMesh) return;
    const material = mats[child.material && child.material.name];
    if (material) child.material = material;
    child.castShadow = shadows && !child.material.isMeshBasicMaterial;
    child.receiveShadow = shadows && !child.material.isMeshBasicMaterial;
  });
  const spec = shipSpec(classId);
  return { root, spec: { ...spec, muzzles: spec.muzzles.map((m) => m.clone()), wingtips: spec.wingtips.map((w) => w.clone()), drop: spec.drop.clone() } };
}

export function setEngineIntensity(name, k) {
  const m = materialCache[name];
  if (m) m.engine.color.copy(PALETTES[name].engine).multiplyScalar(k);
}
