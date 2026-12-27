import * as THREE from 'three';
import { BASE_HEADING, FLOODS, heightAt, PARKED, PERIMETER, RUNWAYS, SURFACES, toLocal, toWorld, wallGap } from './baseLayout.js';
import { MAX_STRUCTURES, SITE_HALF } from './baseMaterial.js';
import { BASE_SITE, terrainHeight } from './terrain.js';

export const BASE_MODEL_URLS = ['/models/base.glb', '/models/base-lod.glb'];
export const STATIC_INDEX = MAX_STRUCTURES - 1;
const KIND = { plain: 0, concrete: 1, sheet: 2, paint: 3, earth: 4, char: 5, glass: 6, lamp: 7, hazard: 8, core: 9, cloth: 10 };

export const LOOK = {
  concrete: ['#a39e93', 0.92, 0, KIND.concrete],
  concreteLight: ['#b5b0a4', 0.9, 0, KIND.concrete],
  plaster: ['#aca48f', 0.92, 0, KIND.concrete],
  burntConcrete: ['#6e675d', 0.96, 0, KIND.char],
  armor: ['#7d7b70', 0.86, 0.05, KIND.concrete],
  hangarRoof: ['#79806f', 0.62, 0.35, KIND.sheet],
  hangarWall: ['#8d9384', 0.66, 0.25, KIND.sheet],
  roofTin: ['#6d5b4e', 0.7, 0.25, KIND.sheet],
  roofFlat: ['#77736a', 0.95, 0, KIND.concrete],
  container: ['#5a6a52', 0.65, 0.3, KIND.sheet],
  door: ['#5f6a5b', 0.6, 0.35, KIND.paint],
  steel: ['#7a7d7c', 0.55, 0.65, KIND.paint],
  dark: ['#2c2e2f', 0.6, 0.45, KIND.paint],
  olive: ['#5b5f43', 0.72, 0.15, KIND.paint],
  white: ['#d3d2ca', 0.6, 0.1, KIND.paint],
  tank: ['#c9c6ba', 0.5, 0.3, KIND.paint],
  tankBand: ['#a9a69b', 0.5, 0.4, KIND.paint],
  pipe: ['#8f8b7c', 0.5, 0.5, KIND.paint],
  red: ['#93291d', 0.6, 0.15, KIND.paint],
  yellow: ['#b98f1f', 0.6, 0.15, KIND.paint],
  hazardRed: ['#a63322', 0.62, 0.1, KIND.paint],
  trim: ['#c4c0b2', 0.8, 0, KIND.paint],
  glass: ['#1d272c', 0.12, 0.2, KIND.glass],
  glassCab: ['#1a2b2e', 0.06, 0.25, KIND.glass],
  hazard: ['#c09a20', 0.7, 0, KIND.hazard],
  earth: ['#5a5a34', 1, 0, KIND.earth],
  sandbag: ['#857a63', 1, 0, KIND.cloth],
  canvas: ['#5a5c41', 0.95, 0, KIND.cloth],
  rubber: ['#1b1b1b', 0.95, 0, KIND.plain],
  char: ['#3a342f', 0.98, 0, KIND.char],
  rust: ['#643c28', 0.92, 0.2, KIND.char],
  core: ['#ffb070', 0.5, 0, KIND.core],
  lampWarm: ['#ffd9a0', 0.5, 0, KIND.lamp],
  lampCool: ['#dfeaff', 0.5, 0, KIND.lamp, 1],
  lampFlood: ['#ffe9c4', 0.5, 0, KIND.lamp],
  lampRed: ['#ff2a18', 0.5, 0, KIND.lamp, 1],
};
const TINTS = [null, ['#7b3f2c'], ['#44586b']];
const JET_TONE = { hull: '#5c666e', fuselage: '#5c666e', wing: '#566069', fin: '#525c65', nacelle: '#454c52', secondary: '#454c52', dark: '#24272a', metal: '#5a5a58', glass: '#1b2326', accent: '#4a3a32' };

const color = new THREE.Color();

function tone(hex, out, at, ao) {
  color.set(hex);
  out[at] = Math.round(Math.sqrt(color.r) * 255);
  out[at + 1] = Math.round(Math.sqrt(color.g) * 255);
  out[at + 2] = Math.round(Math.sqrt(color.b) * 255);
  out[at + 3] = Math.round(ao * 255);
}

function readMesh(mesh, toRoot) {
  const g = mesh.geometry;
  const count = g.attributes.position.count;
  const matrix = new THREE.Matrix4().multiplyMatrices(toRoot, mesh.matrixWorld);
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const plan = new Float32Array(count * 2);
  const ao = new Float32Array(count).fill(1);
  const v = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(matrix).toArray(position, i * 3);
    v.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(normalMatrix).normalize().toArray(normal, i * 3);
    if (g.attributes.uv) {
      plan[i * 2] = g.attributes.uv.getX(i);
      plan[i * 2 + 1] = g.attributes.uv.getY(i);
    } else {
      const side = Math.abs(normal[i * 3]) > Math.abs(normal[i * 3 + 2]);
      plan[i * 2] = position[i * 3] * (side ? 0.3 : 1) + position[i * 3 + 2] * (side ? 1 : 0.3);
      plan[i * 2 + 1] = position[i * 3 + 1] + position[i * 3 + 2] * 0.7;
    }
    if (g.attributes.color) ao[i] = g.attributes.color.getX(i);
  }
  return { name: mesh.material.name, count, position, normal, plan, ao, index: g.index.array };
}

export function readPrototypes(scene) {
  scene.updateMatrixWorld(true);
  const out = new Map();
  const visit = (node) => {
    const meshes = [];
    node.traverse((c) => {
      if (c.isMesh) meshes.push(c);
    });
    if (!meshes.length) return;
    const inverse = new THREE.Matrix4();
    out.set(node.name, meshes.map((m) => readMesh(m, inverse)));
  };
  let top = scene;
  while (top.children.length === 1 && !top.children[0].isMesh) top = top.children[0];
  top.children.forEach(visit);
  return out;
}

export function readJet(scene) {
  scene.updateMatrixWorld(true);
  const parts = [];
  scene.traverse((c) => {
    if (c.isMesh) parts.push(readMesh(c, new THREE.Matrix4()));
  });
  return parts;
}

function lowest(parts) {
  let y = Infinity;
  for (const p of parts) for (let i = 1; i < p.position.length; i += 3) y = Math.min(y, p.position[i]);
  return y;
}

export function compile(items) {
  let vertices = 0;
  let indices = 0;
  for (const it of items) {
    for (const p of it.parts) {
      vertices += p.count;
      indices += p.index.length;
    }
  }
  const position = new Float32Array(vertices * 3);
  const normal = new Int8Array(vertices * 4);
  const tones = new Uint8Array(vertices * 4);
  const surf = new Uint8Array(vertices * 4);
  const info = new Float32Array(vertices * 3);
  const plan = new Float32Array(vertices * 2);
  const index = new Uint32Array(indices);
  const v = new THREE.Vector3();
  let at = 0;
  let k = 0;
  for (const it of items) {
    const m = it.matrix.elements;
    for (const p of it.parts) {
      const look = it.jet ? [JET_TONE[p.name] || '#50585f', 0.55, 0.3, KIND.paint] : LOOK[p.name] || LOOK.steel;
      const tint = it.tint && p.name === 'container' ? TINTS[it.tint] : null;
      const hex = tint ? tint[0] : look[0];
      for (let i = 0; i < p.index.length; i++) index[k++] = p.index[i] + at;
      for (let i = 0; i < p.count; i++, at++) {
        const x = p.position[i * 3];
        const y = p.position[i * 3 + 1];
        const z = p.position[i * 3 + 2];
        v.set(x, y, z).applyMatrix4(it.matrix).toArray(position, at * 3);
        const nx = p.normal[i * 3];
        const ny = p.normal[i * 3 + 1];
        const nz = p.normal[i * 3 + 2];
        const wx = m[0] * nx + m[4] * ny + m[8] * nz;
        const wy = m[1] * nx + m[5] * ny + m[9] * nz;
        const wz = m[2] * nx + m[6] * ny + m[10] * nz;
        const l = 127 / (Math.hypot(wx, wy, wz) || 1);
        normal[at * 4] = wx * l;
        normal[at * 4 + 1] = wy * l;
        normal[at * 4 + 2] = wz * l;
        tone(hex, tones, at * 4, p.ao[i]);
        surf[at * 4] = look[1] * 255;
        surf[at * 4 + 1] = look[2] * 255;
        surf[at * 4 + 2] = Math.round((look[3] / 32) * 255);
        surf[at * 4 + 3] = look[4] ? 255 : 0;
        info[at * 3] = it.index ?? STATIC_INDEX;
        info[at * 3 + 1] = it.seed || 0;
        info[at * 3 + 2] = y;
        plan[at * 2] = p.plan[i * 2];
        plan[at * 2 + 1] = p.plan[i * 2 + 1];
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
  g.setAttribute('aTone', new THREE.BufferAttribute(tones, 4, true));
  g.setAttribute('aSurf', new THREE.BufferAttribute(surf, 4, true));
  g.setAttribute('aInfo', new THREE.BufferAttribute(info, 3));
  g.setAttribute('aPlan', new THREE.BufferAttribute(plan, 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeBoundingSphere();
  return g;
}

const matrix = new THREE.Matrix4();
const place = new THREE.Vector3();
const turn = new THREE.Quaternion();
const one = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);

function pose(x, y, z, heading, origin, scale = 1) {
  place.set(x - origin.x, y - origin.y, z - origin.z);
  turn.setFromAxisAngle(UP, heading);
  return new THREE.Matrix4().compose(place, turn, scale === 1 ? one : new THREE.Vector3(scale, scale, scale));
}

const PROTO = { gun: 'gunBase', sam: 'samBase' };
const WRECK = { gun: 'gunBaseWreck', sam: 'samBaseWreck', jeep: 'truckWreck', container: 'truckWreck' };

function wallRuns() {
  const runs = [];
  const add = (u, v, r) => runs.push([u, v, r]);
  const U = PERIMETER.u;
  const V0 = PERIMETER.v0;
  const V1 = PERIMETER.v1;
  for (let u = -U + 5; u < U; u += 10) {
    add(u, V0, 0);
    if (!wallGap(u)) add(u, V1, 0);
  }
  for (let v = V0 + 5; v < V1; v += 10) {
    if (RUNWAYS.every((way) => Math.abs(v - way.v) > 34)) {
      add(-U, v, Math.PI / 2);
      add(U, v, Math.PI / 2);
    }
  }
  return runs;
}

export function assembleBase(structures, protos, jets, origin, { detail = true, wrecks = false } = {}) {
  const items = [];
  const at = { x: 0, z: 0 };
  structures.forEach((s, i) => {
    const type = s.kind || s.type;
    const name = PROTO[type] || type;
    const parts = protos.get(wrecks ? WRECK[type] || `${name}Wreck` : name);
    if (!parts) return;
    items.push({ parts, matrix: pose(s.x, s.y, s.z, s.heading, origin), index: i, seed: (i * 7.31) % 40, tint: s.tint });
  });
  if (wrecks) {
    const bent = protos.get('helicopterWreck');
    const parked = structures.length;
    PARKED.forEach((p, i) => {
      if (p.inside || !bent) return;
      toWorld(p.u, p.v, at);
      items.push({ parts: bent, matrix: pose(at.x, terrainHeight(at.x, at.z) + 0.4, at.z, BASE_HEADING + p.r, origin, 1.3), index: parked + i });
    });
    return compile(items);
  }
  FLOODS.forEach(([u, v]) => {
    toWorld(u, v, at);
    const inward = Math.atan2(-u * 0.4 - 20, 60 - v);
    items.push({ parts: protos.get('mast'), matrix: pose(at.x, terrainHeight(at.x, at.z), at.z, BASE_HEADING + inward, origin) });
  });
  const gate = structures.find((s) => s.type === 'gatehouse');
  if (gate) {
    const wall = protos.get('wall');
    for (const [u, v, r] of wallRuns()) {
      toWorld(u, v, at);
      items.push({ parts: wall, matrix: pose(at.x, terrainHeight(at.x, at.z) - 0.1, at.z, BASE_HEADING + r, origin) });
    }
  }
  PARKED.forEach((p, i) => {
    const parts = jets.get(p.jet);
    if (!parts) return;
    toWorld(p.u, p.v, at);
    const hangar = p.inside ? structures.findIndex((s) => s.kind === 'hangar' && Math.hypot(s.x - at.x, s.z - at.z) < 30) : -1;
    const lift = p.inside && hangar >= 0 ? structures[hangar].y + 0.1 : terrainHeight(at.x, at.z) + 0.38;
    items.push({ parts, jet: true, matrix: pose(at.x, lift - lowest(parts) + 0.7, at.z, BASE_HEADING + p.r, origin), index: hangar >= 0 ? hangar : structures.length + i });
    if (!detail) return;
    items.push({ parts: gearParts(), matrix: pose(at.x, lift, at.z, BASE_HEADING + p.r, origin), index: hangar >= 0 ? hangar : structures.length + i });
  });
  return compile(items);
}

let gear = null;

function gearParts() {
  if (gear) return gear;
  const build = (geometry, name, x, y, z) => {
    const g = geometry.toNonIndexed().translate(x, y, z);
    const count = g.attributes.position.count;
    return { name, count, position: g.attributes.position.array, normal: g.attributes.normal.array, plan: new Float32Array(count * 2), ao: new Float32Array(count).fill(0.7), index: Array.from({ length: count }, (_, i) => i) };
  };
  gear = [];
  for (const [x, z] of [[0, 4.4], [-1.9, -1.4], [1.9, -1.4]]) {
    gear.push(build(new THREE.CylinderGeometry(0.42, 0.42, 0.34, 14).rotateZ(Math.PI / 2), 'rubber', x, 0.42, z));
    gear.push(build(new THREE.CylinderGeometry(0.09, 0.09, 1.6, 8), 'steel', x, 1.1, z));
  }
  return gear;
}

const SURFACE_KIND = { runway: 0, blast: 1, taxi: 2, link: 3, apron: 4, pad: 5, helipad: 6, road: 7 };

const SHOULDER = 1.7;

export function buildGround(origin) {
  const position = [];
  const normal = [];
  const spot = [];
  const patch = [];
  const index = [];
  const at = { x: 0, z: 0 };
  let base = 0;
  for (const s of SURFACES) {
    const w = s.u1 - s.u0;
    const h = s.v1 - s.v0;
    const nu = Math.max(1, Math.ceil(w / 14));
    const nv = Math.max(1, Math.ceil(h / 14));
    const flag = s.kind === 'road' ? (s.along === 'v' ? 1 : 0) : s.flip || s.plain ? 1 : 0;
    const lift = s.kind === 'road' ? 0.3 : 0.36;
    const skirt = 0.62;
    const put = (u, v, drop) => {
      toWorld(u, v, at);
      position.push(at.x - origin.x, terrainHeight(at.x, at.z) + lift - drop - origin.y, at.z - origin.z);
      const e = 9;
      const nx = (heightAt(u - e, v) - heightAt(u + e, v)) / (2 * e);
      const nz = (heightAt(u, v - e) - heightAt(u, v + e)) / (2 * e);
      place.set(nx, 1, nz).applyAxisAngle(UP, BASE_HEADING).normalize();
      normal.push(place.x, place.y, place.z);
      spot.push(u - s.u0, v - s.v0, u, v);
      patch.push(w, h, SURFACE_KIND[s.kind], flag);
    };
    for (let j = -1; j <= nv + 1; j++) {
      for (let i = -1; i <= nu + 1; i++) {
        const edge = i < 0 || j < 0 || i > nu || j > nv;
        const u = s.u0 + (w * Math.min(nu, Math.max(0, i))) / nu + (i < 0 ? -SHOULDER : i > nu ? SHOULDER : 0);
        const v = s.v0 + (h * Math.min(nv, Math.max(0, j))) / nv + (j < 0 ? -SHOULDER : j > nv ? SHOULDER : 0);
        put(u, v, edge ? skirt : 0);
      }
    }
    const row = nu + 3;
    for (let j = 0; j < nv + 2; j++) {
      for (let i = 0; i < nu + 2; i++) {
        const a = base + j * row + i;
        index.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
      }
    }
    base += row * (nv + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('aPlace', new THREE.Float32BufferAttribute(spot, 4));
  g.setAttribute('aPatch', new THREE.Float32BufferAttribute(patch, 4));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

export function buildVeil(origin) {
  const n = 96;
  const position = [];
  const normal = [];
  const index = [];
  for (let j = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++) {
      const x = BASE_SITE.x + (i / n - 0.5) * 2 * SITE_HALF;
      const z = BASE_SITE.z + (j / n - 0.5) * 2 * SITE_HALF;
      const e = 14;
      position.push(x - origin.x, terrainHeight(x, z) + 0.16 - origin.y, z - origin.z);
      place.set(terrainHeight(x - e, z) - terrainHeight(x + e, z), 2 * e, terrainHeight(x, z - e) - terrainHeight(x, z + e)).normalize();
      normal.push(place.x, place.y, place.z);
    }
  }
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i;
      index.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

const SOLID = { hangar: [67, 54], fuel: [30, 30], bunker: [66, 52], radar: [15, 15], tower: [35, 32], igloo: [30, 34], barracks: [48, 13], workshop: [56, 23], generator: [14, 8], container: [6, 3], gatehouse: [7, 5], watertower: [6, 6], watchtower: [5, 5], truck: [8, 3], tanker: [8, 3], jeep: [4, 2], helicopter: [3, 10], gun: [15, 15], sam: [20, 20] };

export function buildSiteMap(structures) {
  const n = 768;
  const span = SITE_HALF * 2;
  const data = new Uint8Array(n * n * 4);
  const ao = new Float32Array(n * n).fill(1);
  const lamp = new Float32Array(n * n);
  const dirt = new Float32Array(n * n);
  const px = (x) => ((x - BASE_SITE.x) / span + 0.5) * n - 0.5;
  const pz = (z) => ((z - BASE_SITE.z) / span + 0.5) * n - 0.5;
  const step = span / n;
  const spread = (x, z, reach, visit) => {
    const ci = px(x);
    const cj = pz(z);
    const r = reach / step;
    for (let j = Math.max(0, Math.floor(cj - r)); j <= Math.min(n - 1, Math.ceil(cj + r)); j++) {
      for (let i = Math.max(0, Math.floor(ci - r)); i <= Math.min(n - 1, Math.ceil(ci + r)); i++) visit(j * n + i, (i - ci) * step, (j - cj) * step);
    }
  };
  const outside = (dx, dz, heading, w, d) => {
    const c = Math.cos(heading);
    const s = Math.sin(heading);
    const a = Math.max(Math.abs(dx * c - dz * s) - w / 2, 0);
    const b = Math.max(Math.abs(dx * s + dz * c) - d / 2, 0);
    return Math.hypot(a, b);
  };
  for (const s of structures) {
    const box = SOLID[s.kind || s.type];
    if (!box) continue;
    const size = Math.max(box[0], box[1]);
    const fall = Math.min(6, 1 + size * 0.09);
    spread(s.x, s.z, size * 0.8 + 34, (k, dx, dz) => {
      const out = outside(dx, dz, s.heading, box[0], box[1]);
      ao[k] = Math.min(ao[k], 1 - 0.55 * Math.exp(-out / fall));
      dirt[k] = Math.max(dirt[k], Math.exp(-out / 9) * 0.95);
    });
  }
  const local = { u: 0, v: 0 };
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = BASE_SITE.x + ((i + 0.5) / n - 0.5) * span;
      const z = BASE_SITE.z + ((j + 0.5) / n - 0.5) * span;
      toLocal(x, z, local);
      const k = j * n + i;
      for (const s of SURFACES) {
        const a = Math.max(s.u0 - local.u, local.u - s.u1, 0);
        const b = Math.max(s.v0 - local.v, local.v - s.v1, 0);
        if (a > 40 || b > 40) continue;
        dirt[k] = Math.max(dirt[k], Math.exp(-Math.hypot(a, b) / (s.kind === 'road' ? 5 : 8)) * 0.9);
      }
    }
  }
  const at = { x: 0, z: 0 };
  const shine = (u, v, reach, power) => {
    toWorld(u, v, at);
    spread(at.x, at.z, reach * 4, (k, dx, dz) => {
      const d2 = (dx * dx + dz * dz) / (reach * reach);
      lamp[k] += power / (1 + d2) ** 2;
    });
  };
  for (const [u, v] of FLOODS) {
    const l = Math.hypot(-u * 0.4 - 20, 60 - v) || 1;
    shine(u + ((-u * 0.4 - 20) / l) * 16, v + ((60 - v) / l) * 16, 30, 0.75);
  }
  for (const s of structures) {
    toLocal(s.x, s.z, local);
    if (s.kind === 'hangar') shine(local.u, local.v - 28, 22, 0.7);
    if (s.type === 'workshop') shine(local.u, local.v - 16, 20, 0.4);
    if (s.type === 'barracks') shine(local.u, local.v + 9, 14, 0.2);
    if (s.type === 'gatehouse') shine(local.u + 8, local.v, 16, 0.6);
    if (s.kind === 'bunker') for (const du of [-26, 26]) shine(local.u + du, local.v - 32, 20, 0.45);
  }
  for (let k = 0; k < n * n; k++) {
    data[k * 4] = ao[k] * 255;
    data[k * 4 + 1] = Math.min(1, lamp[k]) * 255;
    data[k * 4 + 2] = Math.min(1, dirt[k]) * 255;
    data[k * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, n, n);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export function buildLamps(structures, origin) {
  const position = [];
  const lamp = [];
  const glow = [];
  const at = { x: 0, z: 0 };
  const add = (x, y, z, size, day, blink, rgb, index = STATIC_INDEX) => {
    position.push(x - origin.x, y - origin.y, z - origin.z);
    lamp.push(size, day, blink, index);
    glow.push(...rgb);
  };
  const ground = (u, v, up, size, day, rgb, blink = 0) => {
    toWorld(u, v, at);
    add(at.x, terrainHeight(at.x, at.z) + up, at.z, size, day, blink, rgb);
  };
  const WHITE = [7, 6.4, 5.2];
  const AMBER = [8, 4.2, 0.9];
  const BLUE = [0.5, 1.6, 8];
  const GREEN = [0.9, 7, 2.2];
  const RED = [8, 0.7, 0.35];
  for (const way of RUNWAYS) {
    const half = way.length / 2;
    const side = way.width / 2 + 1.6;
    for (let u = -half; u <= half + 1; u += 30) {
      for (const s of [-1, 1]) ground(u, way.v + s * side, 0.7, 1.5, 0.12, Math.abs(u) > half - 130 ? AMBER : WHITE);
    }
    for (let i = -7; i <= 7; i++) {
      ground(-half - 2.5, way.v + i * 3.1, 0.6, 1.4, 0.18, GREEN);
      ground(half + 2.5, way.v + i * 3.1, 0.6, 1.4, 0.18, RED);
    }
    for (const s of [-1, 1]) {
      for (let k = 1; k <= 6; k++) {
        const u = s * (half + 58 + k * 26);
        for (let i = -2; i <= 2; i++) ground(u, way.v + i * 1.8, 1.3, 1.6, 0.2, WHITE, k % 3 === 0 && i === 0 ? 0.6 : 0);
        if (k === 3) for (let i = 3; i <= 9; i++) for (const w of [-1, 1]) ground(u, way.v + w * i * 1.8, 1.3, 1.6, 0.2, WHITE);
      }
      for (let i = 0; i < 4; i++) ground(s * (half - 210), way.v + side + 6 + i * 3, 0.9, 1.6, 0.4, i < 2 ? RED : WHITE);
    }
  }
  for (let u = -770; u <= 770; u += 30) for (const v of [-96.4, -71.6]) ground(u, v, 0.5, 1, 0.05, BLUE);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ground(278 + Math.cos(a) * 18.6, 54 + Math.sin(a) * 18.6, 0.6, 1, 0.08, i % 2 ? GREEN : AMBER);
  }
  FLOODS.forEach(([u, v]) => {
    const inward = Math.atan2(-u * 0.4 - 20, 60 - v);
    for (let i = 0; i < 4; i++) {
      const x = -2.1 + i * 1.4;
      ground(u + Math.cos(inward) * x + Math.sin(inward) * 0.9, v - Math.sin(inward) * x + Math.cos(inward) * 0.9, 25, 2.6, 0.02, [10, 8.2, 5.4]);
    }
  });
  const local = { u: 0, v: 0 };
  const TOPS = { tower: [[0, 40.4, -8, 0.9]], radar: [[5, 17.2, 5, 0.4], [-5, 17.2, -5, 0.4]], watertower: [[0, 26, 0, 1.3]], antenna: [[0, 48.4, 0, 1.7], [0, 28, 1.3, 0]], hangar: [[-32, 12, -26, 0], [32, 12, -26, 0]], bunker: [[-20, 26.6, -14.5, 0.2], [20, 26.6, 14.5, 0.2]], fuel: [[-18, 16, -15, 1.1], [21, 14, -14, 1.1]], watchtower: [[0, 13.8, 0, 0]], workshop: [[-28, 12, 0, 0]] };
  structures.forEach((s, i) => {
    const list = TOPS[s.kind || s.type];
    if (!list) return;
    const c = Math.cos(s.heading);
    const n = Math.sin(s.heading);
    for (const [x, y, z, blink] of list) add(s.x + x * c + z * n, s.y + y, s.z - x * n + z * c, 1.5, 0.35, blink, RED, i);
  });
  toLocal(origin.x, origin.z, local);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('aLamp', new THREE.Float32BufferAttribute(lamp, 4));
  g.setAttribute('aGlow', new THREE.Float32BufferAttribute(glow, 3));
  g.computeBoundingSphere();
  return g;
}

export function partGeometry(protos, name, index = STATIC_INDEX) {
  return compile([{ parts: protos.get(name), matrix: matrix.identity().clone(), index, seed: 3 }]);
}
