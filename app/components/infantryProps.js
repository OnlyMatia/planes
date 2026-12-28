import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LOOK, readPrototypes } from './baseModel.js';
import { CHEST } from './fieldModels.js';
import { field } from './infantry.js';
import { PROPS } from './infantryLayout.js';
import { battle } from './infantryMaps.js';
import { addShape, groundAt, nav } from './infantryNav.js';
import { fallSpan, leftOf, styleOf } from './infantryNature.js';
import { MeshRay } from './meshRay.js';
import { createMolds, giveMold } from './propMolds.js';
import { Panes, withoutGlass } from './propPanes.js';
import { SITE } from './infantrySite.js';
import { bag, BARK, block, CLOTH, CONCRETE, crate, createPropMaterial, finish, METAL, moved, profile, rng, RUBBLE, sawn, STONE, stone, tinted, trunkPiece, WOOD } from './propKit.js';
import { TOWN_PROPS } from './townModel.js';
import { showHoles } from './infantryHoles.js';

function sandbags() {
  const r = rng(77);
  const parts = [];
  const tones = ['#8d8063', '#7f7356', '#978a6c', '#857a5e', '#756b50'];
  const rows = 6;
  for (let j = 0; j < rows; j++) {
    const deep = j < 3 ? 2 : 1;
    const y = 0.09 + j * 0.186;
    const shift = j % 2 ? 0.32 : 0;
    const count = j === rows - 1 ? 4 : 5;
    for (let k = 0; k < deep; k++) {
      for (let i = 0; i < count; i++) {
        const x = (i - (count - 1) / 2) * 0.645 + (shift - 0.16) * (j === rows - 1 ? 0.6 : 1);
        if (Math.abs(x) > 1.52) continue;
        const g = bag(0.67 * r(0.96, 1.04), 0.215, 0.42 * r(0.95, 1.06));
        g.rotateY(r(-0.09, 0.09));
        g.rotateZ(r(-0.035, 0.035));
        g.translate(x, y + r(-0.008, 0.008), deep === 2 ? (k - 0.5) * 0.42 : r(-0.05, 0.05));
        parts.push(tinted(g, tones[Math.floor(r(0, 5))], CLOTH, r(-0.12, 0.1)));
      }
    }
  }
  return parts;
}

function barrier() {
  const half = [[0.3, 0], [0.3, 0.1], [0.17, 0.32], [0.09, 0.94]];
  const points = [...half, ...half.slice().reverse().map(([x, y]) => [-x, y])];
  const parts = [];
  for (const x of [-0.92, 0.92]) {
    const g = profile(points, 1.74);
    g.translate(x, 0, 0);
    parts.push(tinted(g, x < 0 ? '#a29c8f' : '#989285', CONCRETE));
    for (const z of [-1, 1]) parts.push(block(0.34, 0.09, 0.02, x, 0.62, z * 0.142, '#b4432f', METAL));
  }
  return parts;
}

function crates() {
  return [...crate(1.34, 0.92, 1.16, -0.52, 0, 0.04, 0.05, '#8a6f48'), ...crate(1.02, 0.74, 0.92, 0.72, 0, -0.1, -0.22, '#7b633f'), ...crate(0.86, 0.46, 0.64, -0.46, 0.92, 0, 0.32, '#66704b')];
}

function hedgehog() {
  const parts = [];
  const length = 1.85;
  const beam = () => {
    const web = new THREE.BoxGeometry(0.03, 0.15, length);
    const top = new THREE.BoxGeometry(0.14, 0.025, length).translate(0, 0.08, 0);
    const low = new THREE.BoxGeometry(0.14, 0.025, length).translate(0, -0.08, 0);
    return mergeGeometries([web, top, low]);
  };
  const turns = [new THREE.Euler(0.62, 0, 0.2), new THREE.Euler(0.62, 2.094, 0.2), new THREE.Euler(0.62, 4.188, 0.2)];
  for (const e of turns) {
    const g = beam();
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(e));
    g.translate(0, 0.5, 0);
    parts.push(tinted(g, '#6a4a38', METAL));
  }
  return parts;
}

function fallenLog() {
  const parts = moved([trunkPiece(0.45, 0.36, 5.3, 14, '#5d4a35', 0.06), sawn(0.42, -2.64), sawn(0.33, 2.64)], 0, 0.4, 0);
  for (const [x, y, z, tilt, spinY] of [[-1.1, 0.78, 0.1, 0.35, 0.4], [0.7, 0.72, -0.16, -0.5, 2.2], [1.7, 0.62, 0.2, 0.2, 1.2]]) {
    const g = new THREE.CylinderGeometry(0.035, 0.075, 0.55, 6);
    g.translate(0, 0.22, 0);
    g.rotateX(tilt);
    g.rotateY(spinY);
    g.translate(x, y - 0.08, z);
    parts.push(tinted(g, '#54422f', BARK));
  }
  return parts;
}

function logPile() {
  const parts = [];
  const radius = 0.235;
  let seed = 3;
  for (const [row, count] of [[0, 4], [1, 3], [2, 2]]) {
    for (let i = 0; i < count; i++) {
      seed += 1;
      const k = 1 + 0.1 * Math.sin(seed * 5.1);
      const shift = 0.12 * Math.sin(seed * 2.7);
      parts.push(...moved([trunkPiece(radius * k, radius * k * 0.94, 4.4, 10, seed % 2 ? '#64503a' : '#57452f', 0.03), sawn(radius * k * 0.99, -2.2, '#bd9a66'), sawn(radius * k * 0.93, 2.2, '#b08c5a')], shift, radius + row * 0.41, (i - (count - 1) / 2) * 0.485));
    }
  }
  for (const x of [-1.5, 1.5]) for (const z of [-1.05, 1.05]) parts.push(block(0.11, 1.15, 0.11, x, 0.52, z, '#6b5337', BARK));
  return parts;
}

function tent() {
  const shell = profile([[1.7, 0], [1.62, 0.55], [0.06, 2.15], [-0.06, 2.15], [-1.62, 0.55], [-1.7, 0]], 4.3);
  const parts = [tinted(shell, '#59613f', CLOTH)];
  for (const s of [-1, 1]) {
    const door = new THREE.Shape();
    door.moveTo(-0.55, 0.02);
    door.lineTo(0.55, 0.02);
    door.lineTo(0.06, 1.75);
    door.lineTo(-0.06, 1.75);
    const g = new THREE.ShapeGeometry(door);
    g.rotateY((s * Math.PI) / 2);
    g.translate(s * 2.185, 0, 0);
    parts.push(tinted(g, '#23271a', CLOTH));
    parts.push(block(0.06, 2.3, 0.06, s * 2.24, 1.15, 0, '#7a6748', WOOD));
  }
  parts.push(block(4.7, 0.06, 0.06, 0, 2.2, 0, '#7a6748', WOOD));
  return parts;
}

function dugout() {
  const mound = profile([[3.8, -0.3], [3.45, 0.75], [2.9, 1.75], [2.3, 2.4], [-2.3, 2.4], [-2.9, 1.75], [-3.45, 0.75], [-3.8, -0.3]], 10.6);
  const parts = [tinted(mound, '#5b5a45', STONE)];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 8; i++) if (i < 4 || i > 5) parts.push(...moved([trunkPiece(0.15, 0.145, 8.4, 8, i % 2 ? '#6b5239' : '#5f4932', 0.02), sawn(0.145, -4.2), sawn(0.145, 4.2)], 0, 0.16 + i * 0.27, s * (3.62 - i * 0.02)));
    parts.push(block(8, 0.52, 0.1, 0, 1.4, s * 3.42, '#0d0f0e', METAL));
    for (const x of [-4, -1.4, 1.4, 4]) parts.push(block(0.24, 2.3, 0.3, x, 1.15, s * 3.62, '#57432d', BARK));
    for (let i = 0; i < 12; i++) {
      const g = bag(0.68, 0.2, 0.4);
      g.translate((i - 5.5) * 0.7, 2.46, s * 3.25);
      parts.push(tinted(g, i % 2 ? '#857a5e' : '#7a6f55', CLOTH));
    }
  }
  parts.push(block(0.08, 2.2, 0.08, 3.4, 3.4, 0.6, '#3a3d39', METAL));
  return parts;
}

export function pouchGeometry() {
  const parts = [block(0.44, 0.24, 0.26, 0, 0.12, 0, '#55603c', CLOTH), block(0.46, 0.05, 0.28, 0, 0.24, 0, '#444d30', CLOTH), block(0.1, 0.25, 0.275, -0.12, 0.125, 0, '#7be08a', METAL), block(0.1, 0.25, 0.275, 0.12, 0.125, 0, '#7be08a', METAL)];
  return finish(parts);
}

const KINDS = { 0: CONCRETE, 1: CONCRETE, 2: METAL, 3: METAL, 4: CONCRETE, 5: METAL, 10: CLOTH };

export const TOWER_STAIRS = { x0: -0.9, x1: 2.5, rest: 1, inner: 3.15, lane: 0.98, floor: 9.27, flights: 4, steps: 9 };

function towerStairs() {
  const { x0, x1, rest, inner, lane, floor, flights, steps } = TOWER_STAIRS;
  const parts = [];
  const rise = floor / flights;
  const outer = inner + lane + 0.06;
  const middle = (inner + outer) / 2;
  for (let k = 0; k < flights; k++) {
    const z = k % 2 ? inner : outer;
    const [from, to] = k % 2 ? [x1, x0] : [x0, x1];
    const run = (to - from) / steps;
    for (let i = 0; i < steps; i++) parts.push(block(Math.abs(run) + 0.05, 0.05, lane, from + run * (i + 0.5), rise * k + (rise * (i + 1)) / (steps + 1), z, '#7a6243', WOOD));
    const long = Math.hypot(to - from, rise);
    const tilt = Math.atan2(rise, to - from);
    for (const s of [-1, 1]) {
      const beam = new THREE.BoxGeometry(long, 0.2, 0.05).rotateZ(tilt).translate((from + to) / 2, rise * (k + 0.5) - 0.04, z + s * (lane / 2));
      parts.push(tinted(beam, '#565c58', METAL));
      const rail = new THREE.BoxGeometry(long, 0.05, 0.05).rotateZ(tilt).translate((from + to) / 2, rise * (k + 0.5) + 1, z + s * (lane / 2 - 0.01));
      parts.push(tinted(rail, '#7f8783', METAL));
      for (const t of [0.08, 0.5, 0.92]) parts.push(block(0.04, 1, 0.04, from + (to - from) * t, rise * (k + t) + 0.52, z + s * (lane / 2 - 0.01), '#7f8783', METAL));
    }
    const side = k % 2 ? -1 : 1;
    const at = to + (side * rest) / 2;
    const y = rise * (k + 1);
    parts.push(block(rest, 0.07, lane * 2 + 0.06, at, y - 0.035, middle, '#6f583b', WOOD));
    for (const h of [0.5, 1]) {
      parts.push(block(0.05, 0.05, lane * 2 + 0.06, to + side * rest, y + h, middle, '#7f8783', METAL));
      parts.push(block(rest, 0.05, 0.05, at, y + h, outer + lane / 2, '#7f8783', METAL));
      if (k < flights - 1) parts.push(block(rest, 0.05, 0.05, at, y + h, inner - lane / 2, '#7f8783', METAL));
    }
  }
  for (const x of [x0 - rest + 0.04, x1 + rest - 0.04]) for (const z of [inner - lane / 2, outer + lane / 2]) parts.push(block(0.11, x < 0 ? floor + 1 : rise * 3 + 1, 0.11, x, (x < 0 ? floor + 1 : rise * 3 + 1) / 2, z, '#565c58', METAL));
  const gate = [x0 - rest, x0];
  parts.push(block(rest, 0.07, inner - lane / 2 - 2.5, (gate[0] + gate[1]) / 2, floor - 0.035, (inner - lane / 2 + 2.5) / 2, '#6f583b', WOOD));
  return parts;
}

function fromBase(parts, type) {
  const out = [];
  const tower = type === 'watchtower';
  if (tower) {
    out.push(...towerStairs());
    const gap = [TOWER_STAIRS.x0 - TOWER_STAIRS.rest, TOWER_STAIRS.x0];
    for (const s of [-1, 1]) {
      if (s > 0) {
        for (const [a, c] of [[-2.1, gap[0] + 0.02], [gap[1] - 0.02, 2.1]]) if (c - a > 0.05) out.push(block(c - a, 0.92, 0.14, (a + c) / 2, 9.73, 2.03, '#aca48f', CONCRETE), block(c - a, 0.07, 0.24, (a + c) / 2, 10.22, 2.03, '#6f5a40', WOOD));
      } else out.push(block(4.2, 0.92, 0.14, 0, 9.73, s * 2.03, '#aca48f', CONCRETE), block(4.3, 0.07, 0.24, 0, 10.22, s * 2.03, '#6f5a40', WOOD));
      out.push(block(0.14, 0.92, 3.92, s * 2.03, 9.73, 0, '#a39b86', CONCRETE));
      for (const q of [-1, 1]) out.push(block(0.12, 0.4, 0.12, s * 2.03, 10.36, q * 2.03, '#7a7d7c', METAL));
      out.push(block(0.24, 0.07, 3.84, s * 2.03, 10.22, 0, '#6f5a40', WOOD));
    }
  }
  for (const p of parts) {
    if (tower && (p.name === 'glass' || p.name === 'plaster')) continue;
    const look = LOOK[p.name] || LOOK.steel;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p.position.slice(), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(p.normal.slice(), 3));
    g.setIndex(Array.from(p.index));
    tinted(g, look[0], KINDS[look[3]] ?? METAL);
    const c = g.attributes.color.array;
    for (let i = 0; i < p.count; i++) for (let k = 0; k < 3; k++) c[i * 3 + k] *= 0.35 + 0.65 * p.ao[i];
    out.push(g);
  }
  return finish(out);
}

const matrix = new THREE.Matrix4();
const place = new THREE.Vector3();
const turn = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

function fuelDrums() {
  const parts = [];
  for (const z of [-0.55, 0, 0.55]) parts.push(block(2.6, 0.1, 0.34, 0, 0.13, z, '#7d6444', WOOD));
  for (const x of [-1.1, 0, 1.1]) parts.push(block(0.12, 0.09, 1.5, x, 0.045, 0, '#6b5439', WOOD));
  const drum = (x, z, tone) => {
    const body = new THREE.CylinderGeometry(0.36, 0.36, 1, 20).translate(x, 0.68, z);
    parts.push(tinted(body, tone, METAL));
    for (const y of [0.2, 0.52, 0.84, 1.17]) parts.push(tinted(new THREE.CylinderGeometry(0.378, 0.378, 0.035, 20).translate(x, y, z), tone, METAL, -0.14));
    parts.push(tinted(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 10).translate(x + 0.19, 1.2, z), '#22252a', METAL));
    parts.push(tinted(new THREE.CylinderGeometry(0.366, 0.366, 0.16, 20, 1, true).translate(x, 0.68, z), '#e0b32e', METAL));
  };
  drum(-0.84, -0.38, '#a03222');
  drum(-0.08, -0.4, '#8f2c1f');
  drum(0.7, -0.37, '#a63726');
  drum(-0.46, 0.36, '#97301f');
  drum(0.32, 0.38, '#a03222');
  return parts;
}

const BUILDERS = { fuel: fuelDrums,  sandbags, barrier, crates, hedgehog, log: fallenLog, logpile: logPile, rock: () => [stone(2.4, 1.2, 1.75, 1.3)], boulder: () => [stone(3.3, 2.5, 2.6, 4.7), stone(1.5, 0.9, 1.3, 2.2).translate(1.35, -0.1, 0.9)], tent, dugout, chest: () => CHEST.body() };
const FROM_BASE = new Set(['truck', 'container', 'jeep', 'watchtower', 'antenna', 'generator']);
const LEANS = new Set(['sandbags', 'barrier', 'crates', 'hedgehog', 'log', 'rock', 'abatis', 'bigtrunk', 'wire', 'fence', 'hay', 'rubble', 'brokenwall', 'barricade', 'carwreck', 'bench', 'planter', 'duckboard', 'chest', 'jeep']);
const FAR = { lamp: 220, duckboard: 90, revet: 130, chest: 120, bench: 140, planter: 160, wire: 170, hedgehog: 200 };
const lean = new THREE.Quaternion();
const up = new THREE.Vector3();
const flat = new THREE.Vector3();
const tint = new THREE.Color();
const LID_OPEN = -1.9;
const HEAPS = 48;
const CAPS = 1600;
const SHELL_FROM = 26;

function poseProp(p, out) {
  const c = Math.cos(p.r);
  const s = Math.sin(p.r);
  let y = p.floor ? groundAt(p.floor[0], p.floor[1]) : groundAt(p.u, p.v);
  turn.setFromAxisAngle(UP, p.r);
  if (LEANS.has(p.type)) {
    const { w, d } = PROPS[p.type];
    const hw = w * 0.4;
    const hd = Math.max(0.4, d * 0.4);
    const a = groundAt(p.u + c * hw, p.v - s * hw);
    const b = groundAt(p.u - c * hw, p.v + s * hw);
    const e = groundAt(p.u + s * hd, p.v + c * hd);
    const f = groundAt(p.u - s * hd, p.v - c * hd);
    if (w > 3) y = (a + b) / 2;
    up.set(-(a - b) / (hw * 2), 1, -(e - f) / (hd * 2)).normalize();
    turn.multiply(lean.setFromUnitVectors(UP, up));
  }
  const sink = p.floor ? 0.02 : LEANS.has(p.type) || p.type === 'pillbox' ? 0.06 : 0;
  place.set(p.u, y - sink, p.v);
  flat.set(1, 1, 1);
  if (p.dead) {
    const age = field.time - p.fallAt;
    const k = Math.min(1, Math.max(0, age / fallSpan(p)));
    const style = styleOf(p);
    if (k >= 1) flat.set(0, 0, 0);
    else if (style === 'topple') {
      const yaw = p.fallYaw;
      turn.premultiply(lean.setFromAxisAngle(up.set(Math.cos(yaw), 0, -Math.sin(yaw)), (Math.PI / 2) * k ** 2.3));
    } else if (style === 'sink') {
      const { h } = PROPS[p.type];
      const jolt = Math.sin(age * 47) * 0.05 * (1 - k);
      place.x += jolt;
      place.z += Math.cos(age * 39) * 0.05 * (1 - k);
      place.y -= h * 1.04 * k * k;
      turn.multiply(lean.setFromAxisAngle(up.set(1, 0, 0), (p.id % 2 ? 1 : -1) * 0.07 * k)).multiply(lean.setFromAxisAngle(up.set(0, 0, 1), (p.id % 3 ? 1 : -1) * 0.06 * k));
    } else flat.set(1 + 0.25 * k, 1 - k * 0.92, 1 + 0.25 * k);
  }
  return out.compose(place, turn, flat);
}

function shellOf(geometry, storeys) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  const roof = storeys[storeys.length - 1] + 2.5;
  const p = geometry.attributes.position;
  const keep = [];
  for (let i = 0; i < p.count; i += 3) {
    const [x, y, z] = [p.getX(i) + p.getX(i + 1) + p.getX(i + 2), p.getY(i) + p.getY(i + 1) + p.getY(i + 2), p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2)].map((n) => n / 3);
    if (y > roof || Math.min(x - min.x, max.x - x, z - min.z, max.z - z) < 1.15) keep.push(i, i + 1, i + 2);
  }
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(geometry.attributes)) {
    const list = new Float32Array(keep.length * a.itemSize);
    keep.forEach((from, to) => {
      for (let k = 0; k < a.itemSize; k++) list[to * a.itemSize + k] = a.array[from * a.itemSize + k];
    });
    out.setAttribute(name, new THREE.BufferAttribute(list, a.itemSize));
  }
  return out;
}

function jagged() {
  const g = new THREE.BoxGeometry(1, 1, 1, 4, 5, 1).toNonIndexed();
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const n = Math.sin(x * 17.3 + y * 31.7) * Math.cos(y * 23.1 - x * 9.7);
    if (z > 0.4) p.setZ(i, z + 0.45 * n);
  }
  g.computeVertexNormals();
  return tinted(g, '#ffffff', RUBBLE);
}

const ends = [new THREE.Matrix4(), new THREE.Matrix4().makeRotationY(Math.PI / 2), new THREE.Matrix4().makeRotationX(-Math.PI / 2)];
const back = new THREE.Matrix4().makeRotationY(Math.PI);
const cap = new THREE.Matrix4();
const fit = new THREE.Matrix4();
const TORN = { stone: '#958a7b', wood: '#7d5f3e', metal: '#5a4a40', dirt: '#6f6248', cloth: '#6b6450' };

class Damage {
  constructor(group, material) {
    this.group = group;
    this.material = material;
    this.list = new Map();
    this.caps = new THREE.InstancedMesh(jagged(), material, CAPS);
    this.caps.count = 0;
    this.caps.frustumCulled = false;
    this.caps.castShadow = true;
    this.caps.receiveShadow = true;
    this.caps.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.caps.setColorAt(0, tint.set('#ffffff'));
    group.add(this.caps);
  }

  show(p) {
    if (!p.cut || !p.mesh) return;
    let own = this.list.get(p);
    const { carving, cut } = p;
    if (!own) {
      const geometry = new THREE.BufferGeometry();
      for (const [name, attribute] of Object.entries(carving.geometry.attributes)) geometry.setAttribute(name, attribute);
      const index = new THREE.BufferAttribute(new Uint32Array(carving.geometry.attributes.position.count), 1);
      geometry.setIndex(index);
      geometry.boundingSphere = carving.geometry.boundingSphere;
      const mesh = new THREE.InstancedMesh(geometry, this.material, 1);
      mesh.setMatrixAt(0, matrix.fromArray(p.body.m));
      mesh.setColorAt(0, tint.setRGB(0.92, 0.92, 0.92));
      mesh.computeBoundingSphere();
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.group.add(mesh);
      own = { mesh, index, near: true, light: true };
      this.list.set(p, own);
      this.swap(p, own, true);
    }
    own.light = carving.cells.every((c) => !c.at || !cut.gone[c.id]);
    if (!own.light && !own.near) this.swap(p, own, true);
    own.mesh.geometry.setDrawRange(0, carving.indexFor(cut.gone, own.index.array));
    own.index.needsUpdate = true;
  }

  swap(p, own, near) {
    own.near = near;
    own.mesh.visible = near;
    p.mesh.setMatrixAt(p.slot, near ? matrix.makeScale(0, 0, 0) : matrix.fromArray(p.body.m));
    p.mesh.instanceMatrix.needsUpdate = true;
  }

  sort(eye) {
    for (const [p, own] of this.list) {
      if (!own.light || p.dead) continue;
      const near = place.set(p.u, p.body.m[13], p.v).applyMatrix4(this.group.matrixWorld).distanceTo(eye) < (own.near ? 66 : 58);
      if (near !== own.near) this.swap(p, own, near);
    }
  }

  pose(p) {
    const own = this.list.get(p);
    if (!own) return false;
    if (!own.near) this.swap(p, own, true);
    own.mesh.frustumCulled = false;
    own.mesh.setMatrixAt(0, poseProp(p, matrix));
    own.mesh.instanceMatrix.needsUpdate = true;
    return true;
  }

  drop(p) {
    const own = this.list.get(p);
    if (!own) return;
    this.group.remove(own.mesh);
    for (const name of Object.keys(own.mesh.geometry.attributes)) own.mesh.geometry.deleteAttribute(name);
    own.mesh.geometry.dispose();
    own.mesh.dispose();
    this.list.delete(p);
  }

  edge() {
    let n = 0;
    for (const p of this.list.keys()) {
      if (p.dead) continue;
      const { gone } = p.cut;
      for (const c of p.carving.cells) {
        if (gone[c.id]) continue;
        for (const e of c.ends) {
          if (!gone[e.to] || n >= CAPS) continue;
          const { lo, hi, axis, way } = e;
          const [w, h] = axis === 0 ? [hi[2] - lo[2], hi[1] - lo[1]] : axis === 1 ? [hi[0] - lo[0], hi[2] - lo[2]] : [hi[0] - lo[0], hi[1] - lo[1]];
          cap.fromArray(p.body.m);
          fit.makeTranslation((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2);
          cap.multiply(fit).multiply(axis === 0 ? ends[1] : axis === 1 ? ends[2] : ends[0]);
          if (way < 0) cap.multiply(back);
          cap.multiply(fit.makeScale(w * 1.01, h * 1.01, 0.16));
          this.caps.setMatrixAt(n, cap);
          this.caps.setColorAt(n, tint.set(TORN[c.stuff] || TORN.stone));
          n += 1;
        }
      }
    }
    this.caps.count = n;
    this.caps.instanceMatrix.needsUpdate = true;
    this.caps.instanceColor.needsUpdate = true;
  }

  dispose() {
    for (const p of [...this.list.keys()]) this.drop(p);
    this.caps.geometry.dispose();
    this.caps.dispose();
  }
}

export function createProps(baseScene, origin) {
  const used = new Set(nav.props.map((p) => p.type));
  const protos = baseScene && [...used].some((t) => FROM_BASE.has(t)) ? readPrototypes(baseScene) : new Map();
  const shapes = {};
  for (const type of used) {
    const build = BUILDERS[type] || PROPS[type]?.build;
    if (build) shapes[type] = finish(build());
    else if (protos.has(type)) shapes[type] = fromBase(protos.get(type), type);
  }
  const material = createPropMaterial();
  const group = new THREE.Group();
  group.position.copy(origin);
  group.rotation.y = SITE.heading;
  group.updateMatrixWorld(true);
  const skins = {};
  for (const type of Object.keys(shapes)) if (nav.props.some((p) => p.type === type && p.solids.length)) skins[type] = new MeshRay(shapes[type]);
  const molds = createMolds(shapes);
  const bare = {};
  for (const type of Object.keys(shapes)) if (PROPS[type].panes?.length) bare[type] = withoutGlass(shapes[type], PROPS[type].panes);
  const shells = {};
  for (const type of Object.keys(shapes)) if (PROPS[type].storeys) shells[type] = shellOf(bare[type] || shapes[type], PROPS[type].storeys);
  const swaps = [];
  const buckets = new Map();
  for (const p of nav.props) {
    if (!shapes[p.type]) continue;
    let zone = 0;
    let best = Infinity;
    battle.route.forEach((s, i) => {
      const d = Math.hypot(p.u - s.u, p.v - s.v);
      if (d < best) {
        best = d;
        zone = i;
      }
    });
    if (battle.map.arena) zone = `${Math.floor((p.u + 102) / 68)}:${Math.floor((p.v + 156) / 78)}`;
    const key = `${p.type}:${zone}`;
    if (!buckets.has(key)) buckets.set(key, { type: p.type, list: [] });
    buckets.get(key).list.push(p);
  }
  const ruins = new THREE.InstancedMesh(finish(TOWN_PROPS.rubblepile.build()), material, HEAPS);
  ruins.count = 0;
  ruins.frustumCulled = false;
  ruins.castShadow = true;
  ruins.receiveShadow = true;
  ruins.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const heaps = [];
  const moving = new Set();
  const poseHeap = (q, i) => {
    const { w, d } = PROPS[q.type];
    const k = Math.min(1, Math.max(0, (field.time - q.fallAt) / fallSpan(q)));
    turn.setFromAxisAngle(UP, q.r);
    place.set(q.u, groundAt(q.u, q.v) - 0.03, q.v);
    flat.set((w / 6.5) * (0.7 + 0.35 * k), 0.24 * k + 0.001, (d / 5) * (0.7 + 0.35 * k));
    ruins.setMatrixAt(i, matrix.compose(place, turn, flat));
    ruins.instanceMatrix.needsUpdate = true;
  };
  const small = [];
  const bulk = new Map();
  for (const { type, list } of buckets.values()) {
    if (PROPS[type].still) {
      for (const p of list) {
        poseProp(p, matrix);
        if (skins[type] && !p.shape) addShape(p, skins[type], matrix);
        const high = matrix.elements[13];
        matrix.elements[13] = 0;
        const key = `${high.toFixed(2)}:${p.u > 0 ? 1 : 0}${p.v > 0 ? 1 : 0}`;
        if (!bulk.has(key)) bulk.set(key, { high, parts: [] });
        bulk.get(key).parts.push(shapes[type].clone().applyMatrix4(matrix));
      }
      continue;
    }
    const mesh = new THREE.InstancedMesh(bare[type] || shapes[type], material, list.length);
    list.forEach((p, i) => {
      p.mesh = mesh;
      p.slot = i;
      mesh.setMatrixAt(i, poseProp(p, matrix));
      if (skins[type] && !p.shape) addShape(p, skins[type], matrix);
      if (molds[type] && p.solids.length) giveMold(p, molds[type]);
      mesh.setColorAt(i, tint.setRGB(1, 1, 1));
    });
    mesh.computeBoundingSphere();
    if (PROPS[type].h > 6) mesh.boundingSphere.radius += PROPS[type].h;
    mesh.castShadow = type !== 'duckboard' && type !== 'wire';
    mesh.receiveShadow = true;
    if (shells[type]) {
      const far = new THREE.InstancedMesh(shells[type], material, 1);
      far.instanceMatrix = mesh.instanceMatrix;
      far.instanceColor = mesh.instanceColor;
      far.count = list.length;
      far.boundingSphere = mesh.boundingSphere;
      far.castShadow = true;
      far.receiveShadow = true;
      far.visible = false;
      swaps.push({ mesh, far, center: mesh.boundingSphere.center.clone().applyMatrix4(group.matrixWorld), radius: mesh.boundingSphere.radius });
      group.add(far);
    }
    if (FAR[type]) small.push({ mesh, far: FAR[type], center: mesh.boundingSphere.center.clone().applyMatrix4(group.matrixWorld), radius: mesh.boundingSphere.radius });
    group.add(mesh);
  }
  for (const { high, parts } of bulk.values()) {
    const mesh = new THREE.Mesh(finish(parts), material);
    for (const g of parts) g.dispose();
    mesh.position.y = high;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.updateMatrixWorld(true);
    group.add(mesh);
  }
  const panes = new Panes(group, nav.props);
  const { chests } = nav;
  const lidShape = finish(CHEST.lid());
  const lids = new THREE.InstancedMesh(lidShape, material, Math.max(1, chests.length));
  lids.count = chests.length;
  lids.frustumCulled = false;
  lids.castShadow = true;
  lids.receiveShadow = true;
  lids.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const hinge = new THREE.Vector3(...CHEST.hinge);
  const swing = new THREE.Matrix4();
  const shift = new THREE.Matrix4();
  const setLid = (c, i) => {
    poseProp(c, matrix);
    shift.makeTranslation(hinge.x, hinge.y, hinge.z);
    swing.makeRotationX(LID_OPEN * c.lid);
    lids.setMatrixAt(i, matrix.multiply(shift).multiply(swing));
    lids.instanceMatrix.needsUpdate = true;
  };
  chests.forEach(setLid);
  group.add(lids, ruins);
  const rough = createPropMaterial();
  rough.side = THREE.DoubleSide;
  rough.shadowSide = THREE.BackSide;
  const damage = new Damage(group, rough);
  const waiting = Object.values(molds);
  let warmAt = 0;
  let renewed = nav.renewed || 0;
  const renew = () => {
    renewed = nav.renewed;
    for (const p of [...damage.list.keys()]) damage.drop(p);
    damage.edge();
    moving.clear();
    heaps.length = 0;
    ruins.count = 0;
    for (const p of nav.props) {
      if (!p.mesh) continue;
      p.mesh.setMatrixAt(p.slot, poseProp(p, matrix));
      p.mesh.setColorAt(p.slot, tint.setRGB(1, 1, 1));
      p.mesh.instanceMatrix.needsUpdate = true;
      p.mesh.instanceColor.needsUpdate = true;
    }
    panes.renew();
    chests.forEach(setLid);
  };
  let triangles = 0;
  for (const m of group.children) triangles += (m.geometry.attributes.position.count / 3) * (m.count ?? 1);
  return {
    group,
    material,
    triangles,
    molds,
    update(dt, eye, wrecks, cuts) {
      if ((nav.renewed || 0) !== renewed) {
        wrecks.length = 0;
        cuts.length = 0;
        renew();
      }
      showHoles(origin, eye);
      if (cuts.length) {
        for (const p of new Set(cuts)) {
          damage.show(p);
          panes.show(p);
        }
        damage.edge();
        cuts.length = 0;
      }
      warmAt += 1;
      if (waiting.length && warmAt % 12 === 0) waiting.pop().get();
      if (warmAt % 15 === 0) damage.sort(eye);
      let fallen = false;
      for (const p of wrecks) {
        if (!p.mesh) continue;
        if (p.dead) {
          panes.show(p);
          fallen = true;
          moving.add(p);
          if (styleOf(p) === 'sink') {
            if (heaps.length >= HEAPS) heaps.shift();
            heaps.push(p);
            ruins.count = heaps.length;
            heaps.forEach(poseHeap);
          }
        }
        const shade = p.burnt ? 0.12 : 0.55 + 0.45 * leftOf(p);
        p.mesh.setColorAt(p.slot, tint.setRGB(shade, shade, shade));
        p.mesh.instanceColor.needsUpdate = true;
      }
      wrecks.length = 0;
      if (fallen) damage.edge();
      for (const p of moving) {
        if (!damage.pose(p)) {
          p.mesh.setMatrixAt(p.slot, poseProp(p, matrix));
          p.mesh.instanceMatrix.needsUpdate = true;
        }
        const heap = heaps.indexOf(p);
        if (heap >= 0) poseHeap(p, heap);
        if (p.type === 'chest') {
          const i = chests.indexOf(p);
          if (i >= 0) setLid(p, i);
        }
        if (field.time - p.fallAt > fallSpan(p) + 0.1) {
          moving.delete(p);
          damage.drop(p);
        }
      }
      chests.forEach((c, i) => {
        const goal = c.opening || c.seen ? 1 : 0;
        if (Math.abs(goal - c.lid) < 0.001) return;
        c.lid += Math.sign(goal - c.lid) * Math.min(Math.abs(goal - c.lid), dt * 1.7);
        setLid(c, i);
      });
      for (const s of swaps) {
        s.far.visible = s.center.distanceTo(eye) - s.radius > SHELL_FROM;
        s.mesh.visible = !s.far.visible;
      }
      for (const s of small) s.mesh.visible = s.center.distanceTo(eye) - s.radius < s.far;
    },
    dispose() {
      damage.dispose();
      panes.dispose();
      rough.dispose();
      for (const mold of Object.values(molds)) mold.dispose();
      for (const m of group.children) {
        if (m.isInstancedMesh) m.dispose();
        else m.geometry.dispose();
      }
      for (const g of [...Object.values(shapes), ...Object.values(bare), ...Object.values(shells)]) g.dispose();
      lidShape.dispose();
      ruins.geometry.dispose();
      material.dispose();
    },
  };
}
