import * as THREE from 'three';
import { createPanelTextures } from './hullTextures.js';
import { DEFAULT_PAINT } from './loadout.js';
import { SHIP_LAYOUT } from './modelLayout.js';
import { applyPaint, averagePaint, createPaintMaterial, paintKey, preparePaintSpace } from './paint.js';

const SHIP_IDS = ['f35', 'f22', 'su35', 'f15e', 'orni', 'bomber'];

export const SHIP_MODEL_URLS = Object.fromEntries(SHIP_IDS.map((id) => [id, `/models/${id}.glb`]));

const PALETTES = {
  player: {
    paint: DEFAULT_PAINT.f35,
    dark: '#1a1d21',
    accent: null,
    glass: '#0e1c26',
    engine: new THREE.Color(1.4, 4.5, 8),
  },
  ally: {
    paint: { primary: '#7f8ea3', secondary: '#4a5b74', pattern: 'twotone' },
    dark: '#151a22',
    accent: '#2f7fd0',
    glass: '#0e1c26',
    engine: new THREE.Color(1.2, 3.8, 8),
  },
  enemy: {
    paint: { primary: '#3d4046', secondary: '#5c2a22', pattern: 'splinter' },
    dark: '#0f1013',
    accent: '#7a2018',
    glass: '#1c0a08',
    engine: new THREE.Color(9, 2.2, 0.5),
  },
};

const MATTE = {
  f35: { matte: 0.24, clearcoat: 0.05, detail: 0.5 },
  f22: { matte: 0.2, clearcoat: 0.08, detail: 0.5 },
  su35: { matte: 0.06, clearcoat: 0.3, detail: 0.75 },
  f15e: { matte: 0.14, clearcoat: 0.18, detail: 0.8 },
  orni: { matte: 0.02, clearcoat: 0.35, detail: 0.85 },
};

const CANOPY = { f35: '#3a2f1e', f22: '#6b4a16', su35: '#12242e', f15e: '#141d24', orni: '#2c1c08' };

const HULL = new Set(['hull', 'fuselage', 'wing', 'fin', 'nacelle']);
const FLAT = new Set(['seam', 'glass']);
const MAX_SETS = 40;

const isPainted = (name) => HULL.has(name);
const neutral = new THREE.Color('#4b5057');
const lodColor = new THREE.Color();

let textures = null;
const commonCache = {};
const canopyCache = {};
const paintSets = new Map();

function resolvePaint(palette, classId, paint) {
  if (paint && paint.primary && paint.secondary) return paint;
  if (palette === 'player') return DEFAULT_PAINT[classId] || PALETTES.player.paint;
  return (PALETTES[palette] || PALETTES.enemy).paint;
}

function tintSecondary(color, paint) {
  return color.set(paint.secondary).lerp(neutral, 0.55);
}

function tintAccent(color, palette, paint) {
  return color.set((PALETTES[palette] || PALETTES.enemy).accent || paint.secondary);
}

export function lodColors(palette, paint, classId) {
  const used = resolvePaint(palette, classId, paint);
  const p = PALETTES[palette] || PALETTES.enemy;
  return (name) => {
    if (isPainted(name)) return averagePaint(used, lodColor);
    if (name === 'secondary') return tintSecondary(lodColor, used);
    if (name === 'accent') return tintAccent(lodColor, palette, used);
    if (name === 'dark') return lodColor.set(p.dark);
    if (name === 'glass') return lodColor.set(p.glass);
    if (name === 'metal') return lodColor.set('#5c5f66');
    return lodColor.set('#101216');
  };
}

export function paletteColor(palette) {
  return lodColors(palette, null, null);
}

function commonMaterials(name) {
  if (commonCache[name]) return commonCache[name];
  const p = PALETTES[name];
  commonCache[name] = {
    dark: new THREE.MeshStandardMaterial({ color: p.dark, roughness: 0.62, metalness: 0.4 }),
    metal: new THREE.MeshStandardMaterial({ color: '#57534d', roughness: 0.46, metalness: 0.88 }),
    seam: new THREE.MeshStandardMaterial({ color: '#111316', roughness: 0.9, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    glass: new THREE.MeshStandardMaterial({ color: p.glass, roughness: 0.06, metalness: 0.6, envMapIntensity: 2 }),
    engine: new THREE.MeshBasicMaterial({ color: p.engine }),
    navLeft: new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 0.25, 0.1) }),
    navRight: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 5, 0.6) }),
    strobe: new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 5, 5) }),
  };
  return commonCache[name];
}

function canopy(classId) {
  if (!canopyCache[classId]) {
    canopyCache[classId] = new THREE.MeshPhysicalMaterial({
      color: CANOPY[classId] || '#12242e',
      roughness: 0.04,
      metalness: 0.35,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      envMapIntensity: 2,
      transparent: true,
      opacity: 0.62,
    });
  }
  return canopyCache[classId];
}

function colorSet(set, palette, paint) {
  applyPaint(set.hull, paint);
  tintSecondary(set.secondary.color, paint);
  tintAccent(set.accent.color, palette, paint);
}

function createSet(palette, classId, paint) {
  if (!textures) textures = createPanelTextures(11, 512);
  const owned = palette === 'player';
  const set = {
    hull: createPaintMaterial(textures, owned ? { physical: true, ...MATTE[classId] } : { matte: 0.12 }),
    secondary: new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0.4 }),
    accent: new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.2 }),
  };
  colorSet(set, palette, paint);
  return set;
}

function sharedSet(palette, paint) {
  const key = `${palette}-${paintKey(paint)}`;
  let set = paintSets.get(key);
  if (set) paintSets.delete(key);
  else set = createSet(palette, null, paint);
  paintSets.set(key, set);
  if (paintSets.size > MAX_SETS) paintSets.delete(paintSets.keys().next().value);
  return set;
}

const specCache = {};

function toBox(b) {
  return new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5]));
}

export function shipSpec(classId) {
  const id = SHIP_LAYOUT[classId] ? classId : 'f35';
  if (specCache[id]) return specCache[id];
  const layout = SHIP_LAYOUT[id];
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
  specCache[id] = {
    muzzles: layout.muzzles.map((m) => new THREE.Vector3(...m)),
    engines: layout.engines.map((e) => [...e]),
    wingtips,
    pylons: (layout.pylons || []).map((p) => new THREE.Vector3(...p)),
    drop: new THREE.Vector3(...layout.drop),
    hit: { boxes, radius },
  };
  return specCache[id];
}

export function scaleHitShape(hit, s) {
  return { boxes: hit.boxes.map((b) => new THREE.Box3(b.min.clone().multiplyScalar(s), b.max.clone().multiplyScalar(s))), radius: hit.radius * s };
}

const NODE_NAMES = ['wingL', 'wingR', 'wingTipL', 'wingTipR', 'tail'];
const TAU = Math.PI * 2;
const still = () => {};
const clamp01 = (v) => Math.min(1, Math.max(0, v));

function wingBeat(nodes) {
  const { wingL, wingR, wingTipL, wingTipR, tail } = nodes;
  let phase = Math.random() * TAU;
  let swing = 0.3;
  let rate = 2.2;
  let lean = 0;
  let nose = 0;
  return ({ time = 0, dt = 0, throttle = 0.5, boost = 0, flapping = true, bank = 0, pitch = 0 }) => {
    const push = clamp01(boost);
    const drive = flapping === false ? 0 : Math.max(push, clamp01((throttle - 0.12) / 0.38)) * (typeof flapping === 'number' ? clamp01(flapping) : 1);
    const ease = 1 - Math.exp(-dt * 4);
    swing += ((0.035 + drive * (0.4 + 0.16 * push)) - swing) * ease;
    rate += ((1.1 + drive * (1.1 + 2.8 * push)) - rate) * ease;
    lean += (Math.max(-1, Math.min(1, bank)) - lean) * ease;
    nose += (Math.max(-1, Math.min(1, pitch)) - nose) * ease;
    phase = (phase + dt * rate * TAU) % TAU;
    const beat = Math.sin(phase);
    const lift = Math.cos(phase);
    const rise = Math.max(0, lift);
    const sway = Math.sin(time * 1.3) * 0.015;
    const root = 0.07 + swing * (beat * 1.02 + 0.08) + sway;
    const tip = -0.05 + swing * (0.85 * Math.sin(phase - 0.95) - 0.55 * rise);
    const twist = -swing * 0.34 * lift;
    const sweep = -swing * 0.2 * rise;
    wingL.rotation.set(twist - lean * 0.12, sweep, root - lean * 0.12);
    wingR.rotation.set(twist + lean * 0.12, -sweep, -root - lean * 0.12);
    wingTipL.rotation.set(twist * 0.7 - lean * 0.1, sweep * 1.4, tip);
    wingTipR.rotation.set(twist * 0.7 + lean * 0.1, -sweep * 1.4, -tip);
    tail.rotation.set(nose * 0.3 - swing * 0.1 * lift, lean * 0.12, lean * 0.42);
  };
}

export function createShip(classId = 'f35', palette = 'player', { shadows = false, source = null, paint = null } = {}) {
  const name = PALETTES[palette] ? palette : 'enemy';
  const owned = name === 'player';
  const first = resolvePaint(name, classId, paint);
  const common = commonMaterials(name);
  let set = owned ? createSet(name, classId, first) : sharedSet(name, first);
  if (source) preparePaintSpace(source, isPainted);
  const root = source ? source.clone(true) : new THREE.Group();
  const nodes = {};
  const painted = [];
  root.traverse((child) => {
    if (NODE_NAMES.includes(child.name) && !child.isMesh) nodes[child.name] = child;
    else if (child !== root) {
      child.updateMatrix();
      child.matrixAutoUpdate = false;
    }
    if (!child.isMesh) return;
    const part = child.material && child.material.name;
    const slot = isPainted(part) ? 'hull' : part;
    if (set[slot]) {
      child.material = set[slot];
      painted.push([child, slot]);
    } else if (owned && slot === 'glass') child.material = canopy(classId);
    else if (common[slot]) child.material = common[slot];
    const solid = !child.material.isMeshBasicMaterial;
    child.castShadow = shadows && solid && !FLAT.has(slot);
    child.receiveShadow = shadows && solid;
  });
  const spec = shipSpec(classId);
  return {
    root,
    spec: {
      ...spec,
      muzzles: spec.muzzles.map((m) => m.clone()),
      wingtips: spec.wingtips.map((w) => w.clone()),
      pylons: spec.pylons.map((p) => p.clone()),
      drop: spec.drop.clone(),
    },
    setPaint(next) {
      const wanted = resolvePaint(name, classId, next);
      if (owned) {
        colorSet(set, name, wanted);
        return;
      }
      set = sharedSet(name, wanted);
      for (const [mesh, slot] of painted) mesh.material = set[slot];
    },
    animate: NODE_NAMES.every((n) => nodes[n]) ? wingBeat(nodes) : still,
  };
}

export function setEngineIntensity(name, k) {
  const m = commonCache[name];
  if (m) m.engine.color.copy(PALETTES[name].engine).multiplyScalar(k);
}
