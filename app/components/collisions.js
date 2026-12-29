import * as THREE from 'three';
import { air } from './airState.js';
import { base, hitsBase } from './base.js';
import { damageTarget, destroyEnemy, game, killPlayer } from './game.js';
import { playFlyby } from './sfx.js';

const GRACE = 1.5;
const inverse = new THREE.Quaternion();
const center = new THREE.Vector3();
const extent = new THREE.Vector3();
const local = new THREE.Vector3();
const relative = new THREE.Vector3();
const step = new THREE.Vector3();
const since = new WeakMap();
const flyby = new WeakMap();

function reach(body) {
  return body.hit ? body.hit.radius : body.hitRadius;
}

function boxesTouch(a, b, shift) {
  if (!a.hit || !b.hit) return true;
  inverse.copy(b.hitQuat).invert();
  for (const box of a.hit.boxes) {
    box.getCenter(center);
    box.getSize(extent);
    const r = Math.min(extent.x, extent.y, extent.z) * 0.5;
    local.copy(center).applyQuaternion(a.hitQuat).add(a.position).add(shift).sub(b.position).applyQuaternion(inverse);
    for (const other of b.hit.boxes) if (other.distanceToPoint(local) < r) return true;
  }
  return false;
}

function collide(a, b, dt) {
  const range = reach(a) + reach(b);
  relative.subVectors(a.velocity, b.velocity).multiplyScalar(dt);
  const travel = relative.length();
  if (a.position.distanceToSquared(b.position) > (range + travel) ** 2) return false;
  const samples = Math.min(6, 1 + Math.ceil(travel / 1.5));
  for (let i = 0; i < samples; i++) {
    step.copy(relative).multiplyScalar(-i / samples);
    if (boxesTouch(a, b, step) || boxesTouch(b, a, step.negate())) return true;
  }
  return false;
}

function settled(body, alive) {
  if (!alive) {
    since.delete(body);
    return false;
  }
  if (!since.has(body)) since.set(body, game.time);
  const start = since.get(body);
  if (start > game.time) since.set(body, game.time);
  return game.time - start > GRACE;
}

function passBy(enemy, d) {
  const p = game.player;
  if (d > 70 || game.time - (flyby.get(enemy) ?? -10) < 3) return;
  const speed = relative.subVectors(enemy.velocity, p.velocity).length();
  if (speed < 90) return;
  flyby.set(enemy, game.time);
  playFlyby(enemy.position, Math.min(1, speed / 300));
}

export function updateCollisions(dt) {
  if (dt <= 0 || game.result) return;
  const p = game.player;
  const list = game.enemies;
  const ready = settled(p, !p.dead);
  if (base.ready && game.mode !== 'fleet') {
    if (!p.dead && hitsBase(p.position, 2.5)) {
      killPlayer();
      return;
    }
    for (const e of list) if (e.alive && !e.takeoff && hitsBase(e.position, 1)) destroyEnemy(e, null);
  }
  for (const e of list) e.solid = settled(e, e.alive && !e.takeoff);
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (!a.alive || !a.solid) continue;
    if (!p.dead) {
      passBy(a, a.position.distanceTo(p.position));
      if (ready && collide(a, p, dt)) {
        if (air.on && (a.pilot || !air.host)) damageTarget(a, 99, -1, a.position);
        else destroyEnemy(a, a.team === p.team ? null : -1);
        killPlayer();
        continue;
      }
    }
    if (air.on && !air.host) continue;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (!b.alive || !b.solid || !collide(a, b, dt)) continue;
      destroyEnemy(a, null);
      destroyEnemy(b, null);
      break;
    }
  }
}
