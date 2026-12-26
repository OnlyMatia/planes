import * as THREE from 'three';
import { insideCapital } from './hull.js';
import { damageTarget, game } from './game.js';
import { TERRAIN, terrainHeight } from './terrain.js';

const AI_DUEL_DAMAGE = 2.4;

function createPool(size) {
  return Array.from({ length: size }, () => ({
    active: false,
    owner: -1,
    team: 0,
    damage: 0.12,
    size: 1,
    life: 0,
    speed: 0,
    position: new THREE.Vector3(),
    previous: new THREE.Vector3(),
    direction: new THREE.Vector3(0, 0, 1),
  }));
}

export const playerBolts = createPool(260);
export const enemyBolts = createPool(520);

export function fireBolt(pool, origin, direction, speed, life, owner, damage = 0.12, size = 1, team = null) {
  let bolt = pool.find((b) => !b.active);
  if (!bolt) bolt = pool.reduce((a, b) => (a.life < b.life ? a : b));
  bolt.active = true;
  bolt.owner = owner;
  bolt.team = team === null ? (owner === -1 ? 0 : 100 + owner) : team;
  bolt.damage = damage;
  bolt.size = size;
  bolt.life = life;
  bolt.speed = speed;
  bolt.position.copy(origin);
  bolt.previous.copy(origin);
  bolt.direction.copy(direction).normalize();
}

export function teamPool(team) {
  return team === 0 ? playerBolts : enemyBolts;
}

const seg = new THREE.Vector3();
const rel = new THREE.Vector3();
const closest = new THREE.Vector3();

export function segmentHitsSphere(a, b, center, radius) {
  seg.subVectors(b, a);
  const len2 = seg.lengthSq();
  const t = len2 > 0 ? THREE.MathUtils.clamp(rel.subVectors(center, a).dot(seg) / len2, 0, 1) : 0;
  closest.copy(a).addScaledVector(seg, t);
  return closest.distanceToSquared(center) < radius * radius;
}

const inv = new THREE.Quaternion();
const la = new THREE.Vector3();
const lb = new THREE.Vector3();
const AXES = ['x', 'y', 'z'];

function segmentHitsBox(a, b, box) {
  let tmin = 0;
  let tmax = 1;
  for (const ax of AXES) {
    const d = b[ax] - a[ax];
    if (Math.abs(d) < 1e-8) {
      if (a[ax] < box.min[ax] || a[ax] > box.max[ax]) return false;
      continue;
    }
    let t1 = (box.min[ax] - a[ax]) / d;
    let t2 = (box.max[ax] - a[ax]) / d;
    if (t1 > t2) [t1, t2] = [t2, t1];
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return false;
  }
  return true;
}

export function segmentHitsTarget(a, b, target) {
  const shape = target.hit;
  if (!shape || !target.hitQuat) return segmentHitsSphere(a, b, target.position, target.hitRadius);
  if (!segmentHitsSphere(a, b, target.position, shape.radius)) return false;
  inv.copy(target.hitQuat).invert();
  la.copy(a).sub(target.position).applyQuaternion(inv);
  lb.copy(b).sub(target.position).applyQuaternion(inv);
  for (const box of shape.boxes) if (segmentHitsBox(la, lb, box)) return true;
  return false;
}

function advance(bolt, dt) {
  bolt.previous.copy(bolt.position);
  bolt.position.addScaledVector(bolt.direction, bolt.speed * dt);
  bolt.life -= dt;
  if (bolt.life <= 0) bolt.active = false;
  return bolt.active;
}

function collide(bolt) {
  const p = game.player;
  if (!p.dead && bolt.team !== p.team && segmentHitsTarget(bolt.previous, bolt.position, p)) {
    bolt.active = false;
    damageTarget(p, bolt.damage, bolt.owner, bolt.position);
    return;
  }
  for (const e of game.enemies) {
    if (!e.alive || e.team === bolt.team || e.id === bolt.owner) continue;
    if (segmentHitsTarget(bolt.previous, bolt.position, e)) {
      bolt.active = false;
      const duel = game.mode !== 'fleet' && bolt.owner >= 0 ? AI_DUEL_DAMAGE : 1;
      damageTarget(e, bolt.damage * duel, bolt.owner, bolt.position);
      return;
    }
  }
  for (const tu of game.turrets) {
    if (!tu.alive || tu.team === bolt.team) continue;
    if (segmentHitsSphere(bolt.previous, bolt.position, tu.position, tu.hitRadius)) {
      bolt.active = false;
      damageTarget(tu, bolt.damage, bolt.owner, bolt.position);
      return;
    }
  }
  if (game.capitals.length && insideCapital(bolt.position, 0)) bolt.active = false;
  else if (bolt.position.y < TERRAIN.maxHeight && bolt.position.y < terrainHeight(bolt.position.x, bolt.position.z)) bolt.active = false;
}

export function updateBolts(dt) {
  if (dt <= 0) return;
  for (const bolt of playerBolts) if (bolt.active && advance(bolt, dt)) collide(bolt);
  for (const bolt of enemyBolts) if (bolt.active && advance(bolt, dt)) collide(bolt);
}

export function clearBolts() {
  for (const b of playerBolts) b.active = false;
  for (const b of enemyBolts) b.active = false;
}
