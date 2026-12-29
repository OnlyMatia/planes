import * as THREE from 'three';
import { air, netId, puppet, tellAir } from './airState.js';
import { hasAux, isPhased, takeAux } from './arsenal.js';
import { markPlayerHit, segmentHitsSphere } from './bolts.js';
import { spawnExplosion } from './explosions.js';
import { clearFields, startTierAux, tierAuxUseful, updateFields } from './fields.js';
import { emitSmoke } from './flares.js';
import { damageTarget, game } from './game.js';
import { crater } from './groundHits.js';
import { insideCapital } from './hull.js';
import { playExplosion, playJammer, playMineArm, playMineBlast, playRocket } from './sfx.js';
import { terrainHeight } from './terrain.js';

export const ROCKET_SLOTS = 48;
export const MINE_SLOTS = 40;
export const BLAST_SLOTS = 16;
export const MINE_ARM_TIME = 0.6;
export const MINE_TRIGGER = 35;
const ROCKET_ACCEL = 1100;
const ROCKET_PROXIMITY = 6;
const ROCKET_SPREAD = 0.007;
const ROCKET_TRAIL = 0.03;
const ROCKET_CONVERGE = 450;
const AIM_COS = Math.cos((10 * Math.PI) / 180);
const MINE_DRAG = 1.5;
const MINE_SINK = 1.6;
const MINE_CONTACT = 13;
const DEFAULT_RAIL = new THREE.Vector3(2, -0.8, 0.5);

export const rockets = Array.from({ length: ROCKET_SLOTS }, () => ({
  active: false,
  owner: -1,
  team: 0,
  damage: 0,
  life: 0,
  topSpeed: 620,
  trailTimer: 0,
  position: new THREE.Vector3(),
  previous: new THREE.Vector3(),
  direction: new THREE.Vector3(0, 0, 1),
  velocity: new THREE.Vector3(),
  trailFrom: new THREE.Vector3(),
}));

export const mines = Array.from({ length: MINE_SLOTS }, () => ({
  active: false,
  armed: false,
  owner: -1,
  team: 0,
  damage: 0,
  radius: 70,
  age: 0,
  life: 0,
  alert: false,
  lit: false,
  nearest: Infinity,
  target: null,
  spin: 0,
  trailTimer: 0,
  position: new THREE.Vector3(),
  velocity: new THREE.Vector3(),
  trailFrom: new THREE.Vector3(),
}));

export const blasts = Array.from({ length: BLAST_SLOTS }, () => ({
  active: false,
  kind: 'mine',
  age: 0,
  duration: 1,
  radius: 70,
  body: null,
  position: new THREE.Vector3(),
}));

const jamPulse = new Map();
const forward = new THREE.Vector3();
const aim = new THREE.Vector3();
const point = new THREE.Vector3();
const offset = new THREE.Vector3();
const rel = new THREE.Vector3();
const behind = new THREE.Vector3();

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function takeSlot(list) {
  let oldest = list[0];
  for (const x of list) {
    if (!x.active) return x;
    if (x.life < oldest.life) oldest = x;
  }
  return oldest;
}

function spawnBlast(kind, position, radius, duration, body = null) {
  let b = blasts[0];
  for (const x of blasts) {
    if (!x.active) {
      b = x;
      break;
    }
    if (x.age / x.duration > b.age / b.duration) b = x;
  }
  b.active = true;
  b.kind = kind;
  b.age = 0;
  b.duration = duration;
  b.radius = radius;
  b.body = body;
  b.position.copy(position);
}

function aimDirection(body) {
  forward.set(0, 0, 1).applyQuaternion(body.quaternion);
  if (body.kind === 'player') return aim.copy(forward.dot(body.aim) > AIM_COS ? body.aim : forward);
  const target = body.target;
  if (target && target.alive) {
    const d = target.position.distanceTo(body.position);
    aim.copy(target.position).addScaledVector(target.velocity, d / (body.fit.aux.speed + 60)).sub(body.position).normalize();
    if (aim.dot(forward) > AIM_COS) return aim;
  }
  return aim.copy(forward);
}

function railOffset(body, index) {
  const flip = index % 2 === 0 ? 1 : -1;
  const list = body.pylons;
  if (list && list.length) {
    body.rocketRail = ((body.rocketRail ?? -1) + 1) % list.length;
    offset.copy(list[body.rocketRail]);
    offset.x = Math.max(Math.abs(offset.x), 1.2) * flip;
    return offset;
  }
  offset.copy(DEFAULT_RAIL);
  offset.x *= flip;
  return offset;
}

function fireRockets(body, count) {
  const spec = body.fit.aux;
  const frame = body.hitQuat || body.quaternion;
  aimDirection(body);
  point.copy(body.position).addScaledVector(aim, ROCKET_CONVERGE);
  for (let i = 0; i < count; i++) {
    const r = takeSlot(rockets);
    r.active = true;
    r.owner = body.id;
    r.team = body.team;
    r.damage = spec.damage;
    r.life = spec.life;
    r.topSpeed = spec.speed + body.velocity.length() * 0.5;
    r.position.copy(railOffset(body, i)).applyQuaternion(frame).add(body.position);
    r.previous.copy(r.position);
    r.direction.subVectors(point, r.position).normalize();
    r.direction.x += rand(-ROCKET_SPREAD, ROCKET_SPREAD);
    r.direction.y += rand(-ROCKET_SPREAD, ROCKET_SPREAD);
    r.direction.z += rand(-ROCKET_SPREAD, ROCKET_SPREAD);
    r.direction.normalize();
    r.velocity.copy(r.direction).multiplyScalar(body.velocity.length() + 60);
    r.trailTimer = 0;
    r.trailFrom.copy(r.position);
  }
  playRocket(body.kind === 'player' ? null : body.position);
}

function dropMine(body) {
  const spec = body.fit.aux;
  const m = takeSlot(mines);
  behind.set(0, 0, -1).applyQuaternion(body.quaternion);
  m.active = true;
  m.armed = false;
  m.owner = body.id;
  m.team = body.team;
  m.damage = spec.damage;
  m.radius = spec.radius;
  m.age = 0;
  m.life = spec.life;
  m.alert = false;
  m.lit = false;
  m.nearest = Infinity;
  m.target = null;
  m.spin = Math.random() * 6;
  m.position.copy(body.position).addScaledVector(behind, Math.min(body.hitRadius, 12) + 2);
  m.position.y -= 1.2;
  m.velocity.copy(body.velocity).multiplyScalar(0.5).addScaledVector(behind, 10);
  m.trailTimer = 0;
  m.trailFrom.copy(m.position);
  playMineArm(body.kind === 'player' ? null : m.position);
}

function startJammer(body) {
  const spec = body.fit.aux;
  body.jamUntil = game.time + spec.duration;
  jamPulse.set(body, game.time);
  playJammer(body.kind === 'player' ? null : body.position, spec.duration);
}

export function useAux(body) {
  if (!body || !body.fit || !body.ammo || !body.alive || body.dead) return false;
  const id = body.fit.aux.id;
  if (!body.fit.aux.active || (puppet(body) && !air.applying)) return false;
  const count = takeAux(body);
  if (!count) return false;
  tellAir('aux', netId(body.id));
  if (id === 'rockets') fireRockets(body, count);
  else if (id === 'mines') dropMine(body);
  else if (id === 'jammer') startJammer(body);
  else startTierAux(body);
  return true;
}

function chaserBehind(body) {
  forward.set(0, 0, 1).applyQuaternion(body.quaternion);
  const p = game.player;
  for (let i = -1; i < game.enemies.length; i++) {
    const c = i < 0 ? p : game.enemies[i];
    if (c === body || c.team === body.team || !c.alive || c.dead) continue;
    rel.subVectors(c.position, body.position);
    const d = rel.length();
    if (d < 60 || d > 380 || rel.dot(forward) > -0.92 * d) continue;
    behind.set(0, 0, 1).applyQuaternion(c.quaternion);
    if (behind.dot(rel) < -0.9 * d) return true;
  }
  return false;
}

export function auxUseful(body) {
  if (!hasAux(body)) return false;
  const id = body.fit.aux.id;
  if (id === 'mines') return chaserBehind(body);
  if (id === 'jammer') return false;
  if (id !== 'rockets') return tierAuxUseful(body);
  const target = body.target;
  if (!target || !target.alive || target.dead) return false;
  rel.subVectors(target.position, body.position);
  const d = rel.length();
  forward.set(0, 0, 1).applyQuaternion(body.quaternion);
  return d > 120 && d < (target.kind === 'turret' || target.role === 'heavy' ? 1100 : 600) && rel.dot(forward) > 0.985 * d;
}

function explodeRocket(r) {
  r.active = false;
  spawnExplosion(r.position, 0.45);
  playExplosion(r.position, 0.45);
}

function rocketStrike(r, target) {
  damageTarget(target, r.damage, r.owner, r.position);
  if (r.owner === -1) markPlayerHit(target);
  explodeRocket(r);
}

function rocketTouches(r, target) {
  return segmentHitsSphere(r.previous, r.position, target.position, target.hitRadius * 0.6 + (target.team === r.team ? 0 : ROCKET_PROXIMITY));
}

function rocketImpact(r) {
  const p = game.player;
  if (!p.dead && p.id !== r.owner && !isPhased(p) && rocketTouches(r, p)) return rocketStrike(r, p);
  for (const e of game.enemies) if (e.alive && e.id !== r.owner && rocketTouches(r, e)) return rocketStrike(r, e);
  for (const tu of game.turrets) if (tu.alive && (tu.team !== r.team || r.owner === -1) && rocketTouches(r, tu)) return rocketStrike(r, tu);
  if (r.life <= 0 || (game.capitals.length && insideCapital(r.position, 0))) return explodeRocket(r);
  if (game.mode !== 'fleet' && r.position.y < terrainHeight(r.position.x, r.position.z)) {
    crater(r.position, 5.5, 1.9);
    explodeRocket(r);
  }
}

function updateRocket(r, dt) {
  const space = game.mode === 'fleet';
  const speed = Math.min(Math.max(r.topSpeed, 1), r.velocity.length() + ROCKET_ACCEL * dt);
  r.velocity.copy(r.direction).multiplyScalar(speed);
  r.previous.copy(r.position);
  r.position.addScaledVector(r.velocity, dt);
  r.life -= dt;
  r.trailTimer += dt;
  if (r.trailTimer >= ROCKET_TRAIL) {
    r.trailTimer %= ROCKET_TRAIL;
    emitSmoke(r.trailFrom, r.position, r.velocity, 0.01, space ? 0.9 : 1.5, 0.28, space ? 1.6 : 2.6, space ? 0.28 : 0.6, 0.5);
    r.trailFrom.copy(r.position);
  }
  rocketImpact(r);
}

function explodeMine(m) {
  m.active = false;
  m.target = null;
  const apply = (target) => {
    const d = target.position.distanceTo(m.position);
    if (d > m.radius || isPhased(target)) return;
    damageTarget(target, m.damage * (0.3 + 1.2 * (1 - d / m.radius)), m.owner, target.position);
    if (m.owner === -1) markPlayerHit(target);
  };
  const p = game.player;
  if (!p.dead && p.id !== m.owner) apply(p);
  for (const e of game.enemies) if (e.alive && e.id !== m.owner) apply(e);
  crater(m.position, 9, 3);
  for (const tu of game.turrets) if (tu.alive && tu.team !== m.team) apply(tu);
  spawnExplosion(m.position, 1.5);
  spawnBlast('mine', m.position, m.radius * 0.8, 0.38);
  playMineBlast(m.position);
}

function sense(m) {
  let nearest = Infinity;
  let who = null;
  const p = game.player;
  for (let i = -1; i < game.enemies.length; i++) {
    const c = i < 0 ? p : game.enemies[i];
    if (c.team === m.team || c.id === m.owner || !c.alive || c.dead) continue;
    const d = c.position.distanceToSquared(m.position);
    if (d < nearest) {
      nearest = d;
      who = c;
    }
  }
  nearest = Math.sqrt(nearest);
  m.alert = nearest < 260;
  if (nearest < MINE_TRIGGER) {
    if (nearest < MINE_CONTACT || (m.target === who && nearest > m.nearest)) return true;
    m.target = who;
    m.nearest = nearest;
  } else if (m.target) {
    return true;
  }
  return false;
}

function updateMine(m, dt) {
  const space = game.mode === 'fleet';
  m.age += dt;
  m.life -= dt;
  m.spin += dt * 1.4;
  m.velocity.multiplyScalar(Math.exp(-MINE_DRAG * dt));
  if (!space) m.velocity.y -= MINE_SINK * MINE_DRAG * dt;
  m.position.addScaledVector(m.velocity, dt);
  m.trailTimer += dt;
  if (m.age < 1.4 && m.trailTimer > 0.05) {
    m.trailTimer = 0;
    emitSmoke(m.trailFrom, m.position, m.velocity, 0.1, 1.4, 0.35, 1.9, 0.5 * (1 - m.age / 1.4), 0);
    m.trailFrom.copy(m.position);
  }
  m.armed = m.age >= MINE_ARM_TIME;
  m.lit = m.armed && (m.age * (m.alert ? 9 : 2.2)) % 1 < 0.45;
  if (m.armed && sense(m)) {
    explodeMine(m);
    return;
  }
  if (m.life <= 0) {
    m.active = false;
    spawnExplosion(m.position, 0.3);
    return;
  }
  if (!space && m.position.y < terrainHeight(m.position.x, m.position.z)) explodeMine(m);
}

function updateJammers() {
  const t = game.time;
  for (const [body, at] of jamPulse) {
    if (!body.alive || body.dead || (body.jamUntil || 0) <= t || at > t + 1) {
      jamPulse.delete(body);
      continue;
    }
    if (t < at) continue;
    jamPulse.set(body, t + 0.55);
    spawnBlast('jam', body.position, body.kind === 'player' ? 5 : body.hitRadius * 2.2, 0.7, body);
  }
}

export function updateOrdnance(dt) {
  if (dt <= 0) return;
  updateFields(dt);
  for (const r of rockets) if (r.active) updateRocket(r, dt);
  for (const m of mines) if (m.active) updateMine(m, dt);
  if (jamPulse.size) updateJammers();
  for (const b of blasts) {
    if (!b.active) continue;
    b.age += dt;
    if (b.age >= b.duration) {
      b.active = false;
      b.body = null;
    } else if (b.body) b.position.copy(b.body.position);
  }
}

export function clearOrdnance() {
  clearFields();
  for (const r of rockets) r.active = false;
  for (const m of mines) {
    m.active = false;
    m.target = null;
  }
  for (const b of blasts) {
    b.active = false;
    b.body = null;
  }
  jamPulse.clear();
}
