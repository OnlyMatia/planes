import * as THREE from 'three';
import { segmentHitsSphere } from './bolts.js';
import { canSee } from './cloudField.js';
import { spawnExplosion } from './explosions.js';
import { activeSalvo, deployFlares, emitSmoke, flaresReady, nearestFlare } from './flares.js';
import { damageTarget, game, MISSILE_DAMAGE } from './game.js';
import { insideCapital } from './hull.js';
import { playBeep, playExplosion, playMissile } from './sfx.js';
import { terrainHeight } from './terrain.js';

export const MISSILE_SLOTS = 24;
export const TRAIL_LENGTH = 110;
export const LOCK_TIME = 3;
export const LOCK_RANGE = 1800;
export const MISSILE_COOLDOWN = 1.5;
const LOCK_CONE = Math.cos(THREE.MathUtils.degToRad(9));
const MISSILE_SPEED = 430;
const MISSILE_ACCEL = 320;
const MISSILE_TURN = 3.0;
const MISSILE_LIFE = 7;
const PROXIMITY = 12;
const AI_MISSILE_SPEED = 350;
const AI_MISSILE_ACCEL = 240;
const AI_MISSILE_TURN = 1;
const AI_SEEKER_LAG = 0.28;
const AI_MISSILE_LIFE = 7;
const AI_PROXIMITY = 8;
const AI_SEEKER_CONE = Math.cos(THREE.MathUtils.degToRad(55));
const AI_MISSILE_LIMIT = 8;
const PLAYER_THREAT_LIMIT = 2;
const PLAYER_MISSILE_DAMAGE = 0.53;
const DECOY_RANGE = 900;
const DECOY_TURN = 4;
const DECOY_TIME = 2.5;
const DECOY_FUSE = 14;
const PLAYER_DECOY_CHANCE = 0.85;
const AI_DECOY_CHANCE = 0.6;
const AI_FLARE_RANGE = 500;
const TRAIL_LIFE = 2.5;
const TRAIL_INTERVAL = TRAIL_LIFE / TRAIL_LENGTH;
const LAUNCH_OFFSET = new THREE.Vector3(0, -0.8, 1.2);

export const lock = { target: null, progress: 0, locked: false, grace: 0, beepAt: 0 };

export const playerHit = { at: -10 };

export const missiles = Array.from({ length: MISSILE_SLOTS }, () => ({
  active: false,
  owner: -1,
  team: 0,
  age: 0,
  life: 0,
  target: null,
  decoyed: false,
  decoy: null,
  decoySerial: 0,
  rolledSalvo: 0,
  decoyPoint: new THREE.Vector3(),
  position: new THREE.Vector3(),
  previous: new THREE.Vector3(),
  velocity: new THREE.Vector3(),
  seenPosition: new THREE.Vector3(),
  seenVelocity: new THREE.Vector3(),
  trailFrom: new THREE.Vector3(),
  trailTimer: 0,
}));

const incoming = { distance: 0, count: 0, position: new THREE.Vector3() };

const toEnemy = new THREE.Vector3();
const dir = new THREE.Vector3();
const desired = new THREE.Vector3();
const axis = new THREE.Vector3();
const aimPoint = new THREE.Vector3();

function inLockCone(enemy) {
  const p = game.player;
  toEnemy.subVectors(enemy.position, p.position);
  const d = toEnemy.length();
  if (d > LOCK_RANGE || d < 1) return false;
  return toEnemy.divideScalar(d).dot(p.aim) > LOCK_CONE;
}

function lockable(visit) {
  const p = game.player;
  for (const e of game.enemies) if (e.alive && e.team !== p.team) visit(e);
  for (const tu of game.turrets) if (tu.alive && tu.team !== p.team) visit(tu);
}

export function updateLock(dt) {
  const t = game.time;
  const p = game.player;
  if (p.dead) {
    lock.target = null;
    lock.progress = 0;
    lock.locked = false;
    return;
  }
  for (const e of game.enemies) {
    if (!e.alive || e.team === p.team) continue;
    if (t >= (e.nextPlayerLos || 0)) {
      e.playerCanSee = canSee(p.position, e.position);
      e.nextPlayerLos = t + 0.2 + Math.random() * 0.1;
    }
  }

  const current = lock.target;
  const currentOk = current && current.alive && current.playerCanSee !== false && inLockCone(current);
  if (currentOk) {
    lock.grace = 0;
    lock.progress = Math.min(1, lock.progress + dt / LOCK_TIME);
  } else if (current && current.alive && lock.grace < 0.4) {
    lock.grace += dt;
    lock.progress = Math.max(0, lock.progress - dt * 0.5);
  } else {
    let best = null;
    let bestDot = LOCK_CONE;
    lockable((e) => {
      if (e.playerCanSee === false) return;
      toEnemy.subVectors(e.position, p.position);
      const d = toEnemy.length();
      if (d > LOCK_RANGE) return;
      const dot = toEnemy.divideScalar(d).dot(p.aim);
      if (dot > bestDot) {
        bestDot = dot;
        best = e;
      }
    });
    lock.target = best;
    lock.progress = 0;
    lock.grace = 0;
  }

  const wasLocked = lock.locked;
  lock.locked = !!lock.target && lock.progress >= 1;
  if (lock.locked && !wasLocked) playBeep(1320, 0.3, 0.06);
  if (lock.target && !lock.locked && t >= lock.beepAt && dt > 0) {
    playBeep(880, 0.05, 0.04);
    lock.beepAt = t + 0.4 - lock.progress * 0.25;
  }
}

function launch(owner, shooter, forward, target, life) {
  const m = missiles.find((x) => !x.active);
  if (!m) return null;
  m.active = true;
  m.owner = owner;
  m.team = shooter.team;
  m.age = 0;
  m.life = life;
  m.target = target;
  m.decoyed = false;
  m.decoy = null;
  m.rolledSalvo = 0;
  m.position.copy(LAUNCH_OFFSET).applyQuaternion(shooter.quaternion).add(shooter.position);
  m.previous.copy(m.position);
  m.velocity.copy(shooter.velocity).addScaledVector(forward, 40);
  if (target) {
    m.seenPosition.copy(target.position);
    m.seenVelocity.copy(target.velocity);
  }
  m.trailFrom.copy(m.position);
  m.trailTimer = 0;
  return m;
}

export function fireMissile() {
  const t = game.time;
  if (t < game.missileReadyAt) return;
  const p = game.player;
  if (!launch(-1, p, p.forward, lock.locked ? lock.target : null, MISSILE_LIFE)) return;
  game.missileReadyAt = t + MISSILE_COOLDOWN;
  if (lock.locked) {
    lock.progress = 0;
    lock.locked = false;
  }
  playMissile();
}

export function fireEnemyMissile(enemy, target) {
  if (!enemy || !enemy.alive || !target || !target.alive || target.dead || target.team === enemy.team) return false;
  let live = 0;
  let threats = 0;
  for (const m of missiles) {
    if (!m.active || m.owner === -1) continue;
    live += 1;
    if (m.target && m.target.kind === 'player') threats += 1;
  }
  if (live >= AI_MISSILE_LIMIT || (target.kind === 'player' && threats >= PLAYER_THREAT_LIMIT)) return false;
  dir.set(0, 0, 1).applyQuaternion(enemy.quaternion);
  const m = launch(enemy.id, enemy, dir, target, AI_MISSILE_LIFE);
  if (!m) return false;
  playMissile(m.position);
  return true;
}

export function clearMissiles() {
  for (const m of missiles) {
    m.active = false;
    m.target = null;
    m.decoy = null;
  }
  game.player.incoming = null;
  playerHit.at = -10;
}

function detonate(m) {
  m.active = false;
  spawnExplosion(m.position, 0.6);
  playExplosion(m.position, 0.6);
}

function turnToward(point, position, rate) {
  desired.subVectors(point, position).normalize();
  const angle = dir.angleTo(desired);
  if (angle < 1e-4) return;
  axis.crossVectors(dir, desired);
  if (axis.lengthSq() > 1e-10) dir.applyAxisAngle(axis.normalize(), Math.min(angle, rate));
}

function tryDecoy(m, distance) {
  if (distance > DECOY_RANGE) return;
  const salvo = activeSalvo(m.target);
  if (!salvo || salvo === m.rolledSalvo) return;
  const flare = nearestFlare(salvo, m.position);
  if (!flare) return;
  m.rolledSalvo = salvo;
  if (Math.random() >= (m.target.kind === 'player' ? PLAYER_DECOY_CHANCE : AI_DECOY_CHANCE)) return;
  m.decoyed = true;
  m.target = null;
  m.decoy = flare;
  m.decoySerial = flare.serial;
  m.decoyPoint.copy(flare.position);
  m.life = Math.min(m.life, DECOY_TIME);
}

function reactWithFlares(ship, distance) {
  if (distance > AI_FLARE_RANGE || !flaresReady(ship)) return;
  const t = game.time;
  if (!ship.flareReactAt || t - ship.flareReactAt > 1 || ship.flareReactAt - t > 1) {
    ship.flareReactAt = t + 0.15 + Math.random() * 0.65;
  } else if (t >= ship.flareReactAt) {
    ship.flareReactAt = 0;
    deployFlares(ship);
  }
}

function strikes(m, target, margin, proximity) {
  return segmentHitsSphere(m.previous, m.position, target.position, Math.max(proximity, target.hitRadius + margin));
}

function impact(m) {
  const p = game.player;
  const proximity = m.owner === -1 ? PROXIMITY : AI_PROXIMITY;
  if (!p.dead && m.owner !== p.id && m.team !== p.team && strikes(m, p, 3, proximity)) {
    damageTarget(p, PLAYER_MISSILE_DAMAGE, m.owner, m.position);
    spawnExplosion(m.position, 0.6);
    playExplosion(m.position, 0.6);
    return true;
  }
  for (const e of game.enemies) {
    if (!e.alive || e.team === m.team || e.id === m.owner || !strikes(m, e, 3, proximity)) continue;
    damageTarget(e, (MISSILE_DAMAGE * e.armor) / Math.max(1, e.armor * 0.8), m.owner, m.position);
    return true;
  }
  for (const tu of game.turrets) {
    if (!tu.alive || tu.team === m.team || !strikes(m, tu, 3, proximity)) continue;
    damageTarget(tu, MISSILE_DAMAGE * 1.2, m.owner, m.position);
    return true;
  }
  return false;
}

function guide(m, speed, dt) {
  const own = m.owner === -1;
  if (m.decoyed) {
    if (m.decoy && m.decoy.active && m.decoy.serial === m.decoySerial) m.decoyPoint.copy(m.decoy.position);
    else m.decoy = null;
    turnToward(m.decoyPoint, m.position, DECOY_TURN * dt);
    return;
  }
  const target = m.target;
  if (!target || !target.alive) {
    m.target = null;
    return;
  }
  const d = m.position.distanceTo(target.position);
  if (target.kind !== 'turret') {
    if (target.kind === 'ship') reactWithFlares(target, d);
    tryDecoy(m, d);
    if (m.decoyed) return;
  }
  if (!own && m.age > 0.6 && toEnemy.subVectors(target.position, m.position).dot(dir) < d * AI_SEEKER_CONE) {
    m.target = null;
    return;
  }
  if (own) {
    aimPoint.copy(target.position).addScaledVector(target.velocity, d / speed);
  } else {
    const track = 1 - Math.exp(-dt / AI_SEEKER_LAG);
    m.seenVelocity.lerp(target.velocity, track);
    m.seenPosition.addScaledVector(m.seenVelocity, dt).lerp(target.position, track);
    aimPoint.copy(m.seenPosition).addScaledVector(m.seenVelocity, d / speed);
  }
  turnToward(aimPoint, m.position, (own ? MISSILE_TURN : AI_MISSILE_TURN) * dt);
  if (target.kind === 'ship' && d < 450 && target.mode !== 'evade' && Math.random() < dt * 1.5) {
    target.mode = 'evade';
    target.modeUntil = game.time + 1.2;
    target.evade.randomDirection();
  }
}

function leaveTrail(m, dt) {
  m.trailTimer += dt;
  if (m.trailTimer < TRAIL_INTERVAL) return;
  m.trailTimer %= TRAIL_INTERVAL;
  const space = game.mode === 'fleet';
  emitSmoke(m.trailFrom, m.position, m.velocity, 0.015, space ? TRAIL_LIFE * 0.6 : TRAIL_LIFE, 0.35, space ? 2.2 : 4, space ? 0.22 : 0.6, 1);
  m.trailFrom.copy(m.position);
}

function trackIncoming() {
  const p = game.player;
  let count = 0;
  let nearest = Infinity;
  if (!p.dead) {
    for (const m of missiles) {
      if (!m.active || m.target !== p) continue;
      count += 1;
      const d = m.position.distanceTo(p.position);
      if (d < nearest) {
        nearest = d;
        incoming.position.copy(m.position);
      }
    }
  }
  incoming.count = count;
  incoming.distance = nearest;
  p.incoming = count ? incoming : null;
}

export function updateMissiles(dt) {
  if (dt <= 0) return;
  for (const m of missiles) {
    if (!m.active) continue;
    const own = m.owner === -1;
    m.age += dt;
    const speed = Math.min(own ? MISSILE_SPEED : AI_MISSILE_SPEED, m.velocity.length() + (own ? MISSILE_ACCEL : AI_MISSILE_ACCEL) * dt);
    dir.copy(m.velocity).normalize();
    guide(m, speed, dt);
    m.velocity.copy(dir).multiplyScalar(speed);
    m.previous.copy(m.position);
    m.position.addScaledVector(m.velocity, dt);
    m.life -= dt;
    leaveTrail(m, dt);

    if (m.decoyed) {
      if (m.life <= 0 || segmentHitsSphere(m.previous, m.position, m.decoyPoint, DECOY_FUSE)) detonate(m);
    } else if (impact(m)) {
      m.active = false;
      if (own) playerHit.at = game.time;
    } else if (m.life <= 0 || (!own && game.capitals.length && insideCapital(m.position, 0))) {
      detonate(m);
    }
    if (m.active && m.position.y < terrainHeight(m.position.x, m.position.z)) detonate(m);
  }
  trackIncoming();
}
