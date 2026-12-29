import * as THREE from 'three';
import { air, mine } from './airState.js';
import { isPhased, takeShot } from './arsenal.js';
import { arcBetween, clearEnergyFx, ENERGY, flashAt, scorchAt } from './energyFx.js';
import { spawnExplosion } from './explosions.js';
import { damageTarget, game } from './game.js';
import { bulletMark, crater } from './groundHits.js';
import { insideCapital } from './hull.js';
import { playSnap } from './sfx.js';
import { playLanceCharge, playLanceFire, playPlasmaBurst } from './sfxTiers.js';
import { TERRAIN, terrainHeight } from './terrain.js';

const AI_DUEL_DAMAGE = 2.4;
export const SLUG_SIZE = 2.2;
export const STREAK_SLOTS = 10;
export const STREAK_LIFE = 0.5;
const STREAK_LENGTH = 900;
export const BEAM_SLOTS = 28;
export const LANCE_FADE = 0.42;
const BEAM_HOLD = 0.11;
const BEAM_GRIP = 3.5;
const LANCE_GRIP = 7;
const LANCE_CHAIN = 170;
const AI_CHARGE = 2.2;
const PLASMA_FUSE = 7;
const REACH = { pulse: 2300, plasma: 1700 };

export const playerHit = { at: -10, killAt: -10 };

export function markPlayerHit(target) {
  playerHit.at = game.time;
  if (!target.alive) playerHit.killAt = game.time;
}

function createPool(size) {
  const pool = Array.from({ length: size }, () => ({
    active: false,
    owner: -1,
    team: 0,
    damage: 0.12,
    size: 1,
    life: 0,
    speed: 0,
    travel: 0,
    serial: 0,
    fresh: false,
    kind: 'shell',
    splash: 0,
    splashDamage: 0,
    soft: 1,
    position: new THREE.Vector3(),
    previous: new THREE.Vector3(),
    direction: new THREE.Vector3(0, 0, 1),
  }));
  pool.next = 0;
  return pool;
}

export const playerBolts = createPool(520);
export const enemyBolts = createPool(520);

export const streaks = Array.from({ length: STREAK_SLOTS }, () => ({
  active: false,
  hostile: false,
  age: 0,
  bolt: null,
  serial: 0,
  from: new THREE.Vector3(),
  to: new THREE.Vector3(),
  direction: new THREE.Vector3(),
}));

export const beams = Array.from({ length: BEAM_SLOTS }, () => ({
  active: false,
  lance: false,
  phase: 'hold',
  hostile: false,
  body: null,
  owner: -1,
  team: 0,
  age: 0,
  until: 0,
  charge: 0,
  reach: 1500,
  fade: 800,
  damage: 0,
  soft: 1,
  width: 0.3,
  hit: false,
  sparkAt: 0,
  scorchAt: 0,
  target: null,
  muzzle: new THREE.Vector3(),
  aim: new THREE.Vector3(0, 0, 1),
  from: new THREE.Vector3(),
  to: new THREE.Vector3(),
  direction: new THREE.Vector3(0, 0, 1),
}));

let serials = 0;

function takeBolt(pool) {
  const n = pool.length;
  let oldest = pool[0];
  for (let i = 0; i < n; i++) {
    const k = (pool.next + i) % n;
    const b = pool[k];
    if (!b.active) {
      pool.next = (k + 1) % n;
      return b;
    }
    if (b.life < oldest.life) oldest = b;
  }
  return oldest;
}

function startStreak(bolt, hostile) {
  let s = streaks[0];
  for (const x of streaks) {
    if (!x.active) {
      s = x;
      break;
    }
    if (x.age > s.age) s = x;
  }
  s.active = true;
  s.hostile = hostile;
  s.age = 0;
  s.bolt = bolt;
  s.serial = bolt.serial;
  s.from.copy(bolt.position);
  s.to.copy(bolt.position);
  s.direction.copy(bolt.direction);
}

export function fireBolt(pool, origin, direction, speed, life, owner, damage = 0.12, size = 1, team = null, forced = null) {
  if (air.on && !air.applying) {
    if (!mine(owner)) {
      takeShot(owner);
      return;
    }
    air.shoot(origin, direction, speed, life, owner, damage, size, forced);
  }
  const body = forced ? null : air.applying ? air.body : takeShot(owner);
  const gun = body && body.fit ? body.fit.gun : null;
  const kind = forced || (gun && gun.kind) || 'shell';
  if (kind === 'beam' || kind === 'lance') {
    openBeam(kind, body, gun, origin, direction, damage, pool === enemyBolts);
    return;
  }
  const bolt = takeBolt(pool);
  bolt.kind = kind;
  bolt.splash = gun ? gun.splash || 0 : 0;
  bolt.splashDamage = gun ? gun.splashDamage || 0 : 0;
  bolt.soft = gun ? gun.soft || 1 : 1;
  if (REACH[kind]) life = Math.min(life * 2, REACH[kind] / speed);
  serials += 1;
  bolt.active = true;
  bolt.owner = owner;
  bolt.team = team === null ? (owner === -1 ? 0 : 100 + owner) : team;
  bolt.damage = damage;
  bolt.size = size;
  bolt.life = life;
  bolt.speed = speed;
  bolt.travel = 0;
  bolt.serial = serials;
  bolt.fresh = true;
  bolt.snapped = false;
  bolt.position.copy(origin);
  bolt.previous.copy(origin);
  bolt.direction.copy(direction).normalize();
  if (kind === 'shell' && size >= SLUG_SIZE) startStreak(bolt, pool === enemyBolts);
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
  bolt.travel += bolt.speed * dt;
  bolt.life -= dt;
  if (bolt.life <= 0) bolt.active = false;
  return bolt.active;
}

function hurt(target, amount, owner, point, soft = 1) {
  const player = target.kind === 'player';
  const duel = game.mode !== 'fleet' && owner >= 0 && target.kind === 'ship' ? AI_DUEL_DAMAGE : 1;
  damageTarget(target, amount * (player && owner !== -1 ? soft : 1) * duel, owner, point);
  if (owner === -1) markPlayerHit(target);
}

export function eachFoe(team, owner, visit) {
  const p = game.player;
  if (!p.dead && p.team !== team && p.id !== owner && !isPhased(p)) visit(p);
  for (const e of game.enemies) if (e.alive && e.team !== team && e.id !== owner && !isPhased(e)) visit(e);
  for (const tu of game.turrets) if (tu.alive && tu.team !== team) visit(tu);
}

export function eachBody(team, owner, visit) {
  const p = game.player;
  if (!p.dead && p.id !== owner && !isPhased(p)) visit(p);
  for (const e of game.enemies) if (e.alive && e.id !== owner && !isPhased(e)) visit(e);
  for (const tu of game.turrets) if (tu.alive && tu.id !== owner && (tu.team !== team || owner === -1)) visit(tu);
}

export function friendInLine(team, id, from, direction, reach) {
  if (game.mode === 'ffa') return false;
  const p = game.player;
  for (let i = -1; i < game.enemies.length; i++) {
    const c = i < 0 ? p : game.enemies[i];
    if (c.team !== team || c.id === id || !c.alive || c.dead) continue;
    rel.subVectors(c.position, from);
    const along = rel.dot(direction);
    if (along < 4 || along > reach) continue;
    const wide = 11 + along * 0.022;
    if (rel.lengthSq() - along * along < wide * wide) return true;
  }
  return false;
}

function sizeOf(target) {
  return target.kind === 'player' ? 6 : target.hitRadius || 8;
}

const splash = { bolt: null, direct: null };

function splashOn(target) {
  const b = splash.bolt;
  if (target === splash.direct) return;
  const d = Math.max(0, target.position.distanceTo(b.position) - sizeOf(target) * 0.5);
  if (d < b.splash) hurt(target, b.splashDamage * (1 - 0.75 * (d / b.splash)), b.owner, target.position, b.soft);
}

function burst(bolt, direct = null) {
  bolt.active = false;
  splash.bolt = bolt;
  splash.direct = direct;
  eachBody(bolt.team, bolt.owner, splashOn);
  splash.bolt = null;
  splash.direct = null;
  const color = ENERGY.plasma[bolt.team === game.player.team ? 'own' : 'foe'];
  flashAt(bolt.position, bolt.splash * 1.1, color, 0.42, 1.6);
  spawnExplosion(bolt.position, 0.55);
  scorchAt(bolt.position, bolt.splash * 0.3, 1);
  crater(bolt.position, Math.max(3.5, bolt.splash * 0.34), Math.max(1.2, bolt.splash * 0.11));
  playPlasmaBurst(bolt.position);
}

function land(bolt, target) {
  if (bolt.kind === 'plasma') {
    hurt(target, bolt.damage, bolt.owner, bolt.position, bolt.soft);
    burst(bolt, target);
    return;
  }
  bolt.active = false;
  hurt(target, bolt.damage, bolt.owner, bolt.position, bolt.soft);
}

function touches(bolt, target) {
  if (bolt.kind === 'plasma') return segmentHitsSphere(bolt.previous, bolt.position, target.position, (target.team === bolt.team ? 0 : PLASMA_FUSE) + sizeOf(target) * 0.5);
  return target.kind === 'turret' ? segmentHitsSphere(bolt.previous, bolt.position, target.position, target.hitRadius) : segmentHitsTarget(bolt.previous, bolt.position, target);
}

function collide(bolt) {
  const p = game.player;
  if (!bolt.snapped && bolt.owner !== -1 && !p.dead && segmentHitsSphere(bolt.previous, bolt.position, p.position, 26)) {
    bolt.snapped = true;
    playSnap(bolt.position);
  }
  if (!p.dead && bolt.owner !== p.id && !isPhased(p) && touches(bolt, p)) {
    land(bolt, p);
    return;
  }
  for (const e of game.enemies) {
    if (!e.alive || e.id === bolt.owner || isPhased(e)) continue;
    if (touches(bolt, e)) {
      land(bolt, e);
      return;
    }
  }
  for (const tu of game.turrets) {
    if (!tu.alive || tu.id === bolt.owner || (tu.team === bolt.team && bolt.owner !== -1)) continue;
    if (touches(bolt, tu)) {
      land(bolt, tu);
      return;
    }
  }
  const walled = game.capitals.length ? insideCapital(bolt.position, 0) : bolt.position.y < TERRAIN.maxHeight && bolt.position.y < terrainHeight(bolt.position.x, bolt.position.z);
  if (!walled) return;
  if (bolt.kind === 'plasma') {
    burst(bolt);
    return;
  }
  bolt.active = false;
  if (bolt.kind === 'pulse') scorchAt(bolt.position, 0.9, 0.7);
  bulletMark(bolt.position, bolt.size, bolt.kind === 'pulse' ? 1 : 0.35);
}

const probe = new THREE.Vector3();
const tip = new THREE.Vector3();

function blockedAt(from, direction, d) {
  probe.copy(from).addScaledVector(direction, d);
  if (game.mode === 'fleet') return insideCapital(probe, 0);
  return probe.y < TERRAIN.maxHeight && probe.y < terrainHeight(probe.x, probe.z);
}

function wallDistance(from, direction, reach) {
  const space = game.mode === 'fleet';
  if (space ? !game.capitals.length : direction.y >= 0 && from.y > TERRAIN.maxHeight) return reach;
  const stride = space ? 90 : 45;
  for (let d = stride; d < reach + stride; d += stride) {
    if (!blockedAt(from, direction, Math.min(d, reach))) continue;
    let near = d - stride;
    let far = Math.min(d, reach);
    for (let i = 0; i < 6; i++) {
      const mid = (near + far) / 2;
      if (blockedAt(from, direction, mid)) far = mid;
      else near = mid;
    }
    return far;
  }
  return reach;
}

const scan = { beam: null, grip: 0, best: null, distance: 0, list: [], count: 0 };

function scanFoe(target) {
  const b = scan.beam;
  rel.subVectors(target.position, b.from);
  const along = rel.dot(b.direction);
  if (along < 0 || along > scan.distance + sizeOf(target)) return;
  tip.copy(b.from).addScaledVector(b.direction, Math.min(scan.distance, along + sizeOf(target)));
  const near = Math.sqrt(Math.max(0, rel.lengthSq() - along * along));
  const grip = target.team === b.team ? 0.5 : scan.grip;
  if (near > grip && !(target.hit && segmentHitsTarget(b.from, tip, target)) && near > sizeOf(target) * 0.6 + grip * 0.4) return;
  const d = Math.max(1, along - sizeOf(target) * 0.4);
  if (b.lance) {
    scan.list[scan.count] = target;
    scan.count += 1;
  } else if (!scan.best || d < scan.distance) {
    scan.best = target;
    scan.distance = d;
  }
}

function placeBeam(b) {
  const body = b.body;
  const frame = body.hitQuat || body.quaternion;
  b.from.copy(b.muzzle).applyQuaternion(frame).add(body.position);
  b.direction.copy(b.aim).applyQuaternion(body.quaternion).normalize();
}

function traceBeam(b) {
  scan.beam = b;
  scan.grip = b.lance ? LANCE_GRIP : BEAM_GRIP;
  scan.best = null;
  scan.count = 0;
  const wall = wallDistance(b.from, b.direction, b.reach);
  scan.distance = wall;
  eachBody(b.team, b.owner, scanFoe);
  b.hit = scan.best !== null || wall < b.reach;
  b.target = scan.best;
  b.to.copy(b.from).addScaledVector(b.direction, scan.distance);
  scan.beam = null;
  return wall < b.reach && !scan.best;
}

function slotFor(body, lance) {
  let free = null;
  let old = beams[0];
  for (const b of beams) {
    if (!lance && b.active && !b.lance && b.body === body) return b;
    if (!b.active && !free) free = b;
    if (b.age > old.age) old = b;
  }
  return free || old;
}

function openBeam(kind, body, gun, origin, direction, damage, hostile) {
  const lance = kind === 'lance';
  const b = slotFor(body, lance);
  if (!b.active || b.body !== body || b.lance !== lance) {
    b.age = 0;
    b.sparkAt = 0;
    b.scorchAt = 0;
  }
  b.active = true;
  b.lance = lance;
  b.hostile = hostile;
  b.body = body;
  b.owner = body.id;
  b.team = body.team;
  b.damage = damage;
  b.soft = gun.soft || 1;
  b.reach = gun.reach;
  b.fade = gun.fade || gun.reach;
  b.width = lance ? 0.9 : 0.34;
  inv.copy(body.hitQuat || body.quaternion).invert();
  b.muzzle.copy(origin).sub(body.position).applyQuaternion(inv);
  inv.copy(body.quaternion).invert();
  b.aim.copy(direction).normalize().applyQuaternion(inv);
  if (lance) {
    b.phase = 'charge';
    b.age = 0;
    b.charge = gun.charge * (body.kind === 'player' ? 1 : AI_CHARGE);
    placeBeam(b);
    b.to.copy(b.from);
    playLanceCharge(body.kind === 'player' ? null : body.position, b.charge);
    return;
  }
  b.phase = 'hold';
  b.until = game.time + Math.max(BEAM_HOLD, gun.interval * 1.6);
  placeBeam(b);
  traceBeam(b);
  if (!b.target) return;
  const d = b.from.distanceTo(b.to);
  const fall = d < b.fade ? 1 : THREE.MathUtils.lerp(1, 0.35, (d - b.fade) / Math.max(1, b.reach - b.fade));
  hurt(b.target, damage * fall, b.owner, b.to, b.soft);
}

const chain = { from: null, best: null, d: 0 };

function chainFoe(target) {
  if (scan.list.indexOf(target) >= 0) return;
  const d = target.position.distanceTo(chain.from);
  if (d < chain.d) {
    chain.d = d;
    chain.best = target;
  }
}

function discharge(b) {
  const color = ENERGY.lance[b.hostile ? 'foe' : 'own'];
  const grounded = traceBeam(b);
  const n = scan.count;
  for (let i = 0; i < n; i++) {
    const target = scan.list[i];
    hurt(target, b.damage, b.owner, target.position, b.soft);
    flashAt(target.position, 26, color, 0.3, 1.5);
    chain.from = target.position;
    chain.best = null;
    chain.d = LANCE_CHAIN;
    eachFoe(b.team, b.owner, chainFoe);
    if (chain.best) {
      for (let k = 0; k < 3; k++) arcBetween(target.position, chain.best.position, color, 0.35, 0.22, 0.16);
      hurt(chain.best, b.damage * 0.35, b.owner, chain.best.position, b.soft);
    }
  }
  scan.list.length = 0;
  scan.count = 0;
  if (grounded) {
    spawnExplosion(b.to, 1.1);
    scorchAt(b.to, 9, 1.4);
    crater(b.to, 9, 4.5);
    flashAt(b.to, 34, color, 0.35, 1.6);
  }
  b.phase = 'fade';
  b.age = 0;
  flashAt(b.from, 2.6, color, 0.14, 0.9);
  playLanceFire(b.body.kind === 'player' ? null : b.from);
}

function updateBeams(dt) {
  const t = game.time;
  for (const b of beams) {
    if (!b.active) continue;
    b.age += dt;
    const body = b.body;
    const gone = !body.alive || body.dead;
    if (b.phase === 'fade') {
      if (b.age >= LANCE_FADE) b.active = false;
      continue;
    }
    if (gone || (!b.lance && t > b.until)) {
      b.active = false;
      continue;
    }
    placeBeam(b);
    if (b.lance) {
      b.to.copy(b.from);
      if (b.age >= b.charge) discharge(b);
      continue;
    }
    const grounded = traceBeam(b);
    if (!b.hit) continue;
    if (t >= b.sparkAt) {
      b.sparkAt = t + 0.07;
      const color = ENERGY.beam[b.hostile ? 'foe' : 'own'];
      flashAt(b.to, 3.2 + Math.random() * 2.4, color, 0.1, 1.5);
      if (b.target) arcBetween(b.to, probe.copy(b.to).addScaledVector(tip.randomDirection(), 5), color, 0.07, 0.07, 0.4);
      else if (Math.random() < 0.3) spawnExplosion(b.to, 0.2);
    }
    if (grounded && t >= b.scorchAt) {
      b.scorchAt = t + 0.05;
      scorchAt(b.to, 1.7, 1);
      bulletMark(b.to, 1, 1);
    }
  }
}

function updateStreaks(dt) {
  for (const s of streaks) {
    if (!s.active) continue;
    s.age += dt;
    if (s.age >= STREAK_LIFE) {
      s.active = false;
      s.bolt = null;
      continue;
    }
    if (!s.bolt) continue;
    if (s.bolt.serial !== s.serial) {
      s.bolt = null;
      continue;
    }
    s.to.copy(s.bolt.position);
    if (s.from.distanceToSquared(s.to) > STREAK_LENGTH * STREAK_LENGTH) s.from.copy(s.to).addScaledVector(s.direction, -STREAK_LENGTH);
    if (!s.bolt.active) s.bolt = null;
  }
}

function step(bolt, dt) {
  if (advance(bolt, dt)) collide(bolt);
  else if (bolt.kind === 'plasma') burst(bolt);
}

export function updateBolts(dt) {
  if (dt <= 0) return;
  for (const bolt of playerBolts) if (bolt.active) step(bolt, dt);
  for (const bolt of enemyBolts) if (bolt.active) step(bolt, dt);
  updateBeams(dt);
  updateStreaks(dt);
}

export function clearBolts() {
  clearEnergyFx();
  for (const b of playerBolts) b.active = false;
  for (const b of enemyBolts) b.active = false;
  for (const s of streaks) {
    s.active = false;
    s.bolt = null;
  }
  for (const b of beams) {
    b.active = false;
    b.body = null;
    b.target = null;
  }
  playerHit.at = -10;
  playerHit.killAt = -10;
}
