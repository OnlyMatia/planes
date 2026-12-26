import * as THREE from 'three';
import { game } from './game.js';
import { terrainHeight } from './terrain.js';

export const SCORCH_SLOTS = 64;
export const FLASH_SLOTS = 32;
export const ARC_SLOTS = 32;
export const ARC_POINTS = 17;
export const SCORCH_LIFE = 26;

export const ENERGY = {
  pulse: { own: [0.25, 1.9, 4.2], foe: [4.4, 0.7, 0.25] },
  beam: { own: [0.2, 2.6, 2.2], foe: [4.6, 0.35, 0.18] },
  plasma: { own: [2.1, 0.55, 4.4], foe: [3.8, 1.5, 0.2] },
  lance: { own: [0.55, 1.4, 5.2], foe: [5.2, 0.5, 0.35] },
  emp: { own: [0.4, 1.7, 4.6], foe: [2.6, 1.1, 4.4] },
  gravity: { own: [1.5, 0.45, 4.2], foe: [3.6, 0.5, 1.6] },
};

const pool = (n, make) => Array.from({ length: n }, make);

export const scorches = pool(SCORCH_SLOTS, () => ({ active: false, age: 0, radius: 2, heat: 1, seed: 0, position: new THREE.Vector3() }));
export const glows = pool(FLASH_SLOTS, () => ({ active: false, age: 0, life: 0.2, radius: 5, power: 1, color: new THREE.Color(), position: new THREE.Vector3() }));
export const arcs = pool(ARC_SLOTS, () => ({
  active: false,
  age: 0,
  life: 0.1,
  width: 0.12,
  color: new THREE.Color(),
  points: pool(ARC_POINTS, () => new THREE.Vector3()),
}));

function oldest(list) {
  let best = list[0];
  for (const x of list) {
    if (!x.active) return x;
    if (x.age > best.age) best = x;
  }
  return best;
}

export function flashAt(position, radius, color, life = 0.18, power = 1) {
  const g = oldest(glows);
  g.active = true;
  g.age = 0;
  g.life = life;
  g.radius = radius;
  g.power = power;
  g.color.setRGB(color[0], color[1], color[2]);
  g.position.copy(position);
}

export function scorchAt(position, radius, heat = 1) {
  if (game.mode === 'fleet') return;
  const ground = terrainHeight(position.x, position.z);
  if (position.y - ground > radius * 1.5 + 2) return;
  const s = oldest(scorches);
  s.active = true;
  s.age = 0;
  s.radius = radius;
  s.heat = heat;
  s.seed = Math.random() * 50;
  s.position.set(position.x, ground, position.z);
}

const span = new THREE.Vector3();
const across = new THREE.Vector3();
const upward = new THREE.Vector3();

export function arcBetween(from, to, color, width = 0.12, life = 0.09, wild = 0.2) {
  const arc = oldest(arcs);
  arc.active = true;
  arc.age = 0;
  arc.life = life * (0.7 + Math.random() * 0.6);
  arc.width = width;
  arc.color.setRGB(color[0], color[1], color[2]);
  span.subVectors(to, from);
  const length = span.length();
  across.set(span.y, span.z, -span.x).cross(span).normalize();
  upward.crossVectors(span, across).normalize();
  const last = ARC_POINTS - 1;
  arc.points[0].copy(from);
  arc.points[last].copy(to);
  let swing = length * wild;
  for (let gap = last; gap > 1; gap /= 2) {
    for (let i = 0; i < last; i += gap) {
      arc.points[i + gap / 2]
        .addVectors(arc.points[i], arc.points[i + gap])
        .multiplyScalar(0.5)
        .addScaledVector(across, (Math.random() - 0.5) * swing)
        .addScaledVector(upward, (Math.random() - 0.5) * swing);
    }
    swing *= 0.52;
  }
}

const a = new THREE.Vector3();
const b = new THREE.Vector3();

function hullPoint(body, out) {
  const boxes = body.hit && body.hit.boxes;
  if (boxes && boxes.length) {
    const box = boxes[Math.floor(Math.random() * boxes.length)];
    out.set(
      box.min.x + Math.random() * (box.max.x - box.min.x),
      Math.random() < 0.5 ? box.min.y : box.max.y,
      box.min.z + Math.random() * (box.max.z - box.min.z),
    );
    return out.applyQuaternion(body.hitQuat || body.quaternion).add(body.position);
  }
  out.randomDirection().multiplyScalar((body.hitRadius || 8) * 0.8);
  return out.add(body.position);
}

export function crawl(body, color, amount = 1) {
  for (let i = 0; i < amount; i++) arcBetween(hullPoint(body, a), hullPoint(body, b), color, 0.1, 0.08, 0.35);
}

export function updateEnergyFx(dt) {
  if (dt <= 0) return;
  for (const s of scorches) if (s.active && (s.age += dt) >= SCORCH_LIFE) s.active = false;
  for (const g of glows) if (g.active && (g.age += dt) >= g.life) g.active = false;
  for (const x of arcs) if (x.active && (x.age += dt) >= x.life) x.active = false;
}

export function clearEnergyFx() {
  for (const list of [scorches, glows, arcs]) for (const x of list) x.active = false;
}
