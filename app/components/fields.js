import * as THREE from 'three';
import { isPhased, raiseShield } from './arsenal.js';
import { eachFoe, enemyBolts, fireBolt, markPlayerHit, playerBolts, teamPool } from './bolts.js';
import { arcBetween, crawl, ENERGY, flashAt, scorchAt } from './energyFx.js';
import { spawnExplosion } from './explosions.js';
import { damageTarget, game, isDisabled } from './game.js';
import { playBarrierHit, playDroneShot, playDrones, playEmp, playEmpHit, playHologram, playPhase, playShield, playWell, playWellBurst } from './sfxTiers.js';
import { crater } from './groundHits.js';
import { terrainHeight } from './terrain.js';

export const EMP_PLAYER_MAX = 2.5;
export const EMP_PLAYER_IMMUNE = 12;
const EMP_SHIP_IMMUNE = 3;
const EMP_HEAVY = 0.4;
export const FIELD_SLOTS = 28;
export const WELL_SLOTS = 6;
export const GHOST_SLOTS = 14;
export const DRONE_SLOTS = 14;
const WELL_PULL = 210;
const WELL_CORE = 14;
const DRONE_RANGE = 850;
const DRONE_SPEED = 1500;

const pool = (n, make) => Array.from({ length: n }, make);

export const fields = pool(FIELD_SLOTS, () => ({ active: false, kind: 'emp', age: 0, duration: 1, radius: 10, body: null, hostile: false, seed: 0, position: new THREE.Vector3() }));
export const wells = pool(WELL_SLOTS, () => ({ active: false, age: 0, hold: 2, radius: 180, damage: 3, owner: -1, team: 0, hostile: false, seed: 0, position: new THREE.Vector3(), drift: new THREE.Vector3() }));
export const ghosts = pool(GHOST_SLOTS, (_, i) => ({
  active: false,
  kind: 'decoy',
  id: -7000 - i,
  role: 'decoy',
  alive: false,
  team: 0,
  classId: 'f35',
  age: 0,
  life: 7,
  bait: true,
  turn: 0,
  rise: 0,
  hitRadius: 8,
  hostile: false,
  owner: null,
  fit: { stealth: 1 },
  position: new THREE.Vector3(),
  velocity: new THREE.Vector3(),
  forward: new THREE.Vector3(0, 0, 1),
  quaternion: new THREE.Quaternion(),
}));
export const drones = pool(DRONE_SLOTS, () => ({
  active: false,
  owner: null,
  slot: 0,
  count: 2,
  age: 0,
  life: 15,
  damage: 0.07,
  nextShot: 0,
  burst: 0,
  hostile: false,
  position: new THREE.Vector3(),
  velocity: new THREE.Vector3(),
  forward: new THREE.Vector3(0, 0, 1),
}));

export const missileHooks = { sweep: null, lure: null, threat: null, breakLock: null, last: null };

const rel = new THREE.Vector3();
const dir = new THREE.Vector3();
const spot = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const spin = new THREE.Quaternion();
const matrix = new THREE.Matrix4();
const rand = (min, max) => min + Math.random() * (max - min);
const reachOf = (body) => (body.kind === 'player' ? 6 : body.hitRadius || 8);

function take(list) {
  let best = list[0];
  for (const x of list) {
    if (!x.active) return x;
    if (x.age > best.age) best = x;
  }
  return best;
}

export function openField(kind, position, radius, duration, body = null, hostile = false) {
  const f = take(fields);
  f.active = true;
  f.kind = kind;
  f.age = 0;
  f.duration = duration;
  f.radius = radius;
  f.body = body;
  f.hostile = hostile;
  f.seed = Math.random() * 40;
  f.position.copy(position);
  return f;
}

export function applyEmp(target, seconds) {
  const t = game.time;
  if (seconds <= 0 || t < (target.empImmuneUntil || 0) || isPhased(target)) return 0;
  const player = target.kind === 'player';
  const time = player ? Math.min(EMP_PLAYER_MAX, seconds * 0.6) : target.role === 'heavy' ? seconds * EMP_HEAVY : seconds;
  if (isDisabled(target)) {
    if (!player) target.empUntil = Math.max(target.empUntil, t + time);
    return time;
  }
  target.empUntil = t + time;
  target.empImmuneUntil = t + time + (player ? EMP_PLAYER_IMMUNE : EMP_SHIP_IMMUNE);
  if (target.lockTime !== undefined) target.lockTime = 0;
  if (player) playEmpHit();
  return time;
}

const wave = { radius: 0, seconds: 0, damage: 0, owner: -1, position: new THREE.Vector3() };

function shockFoe(target) {
  const d = target.position.distanceTo(wave.position) - reachOf(target) * 0.5;
  if (d > wave.radius) return;
  const time = applyEmp(target, wave.seconds * (d > wave.radius * 0.75 ? 0.7 : 1));
  if (wave.damage) damageTarget(target, wave.damage * (target.kind === 'player' ? 0.5 : 1), wave.owner, target.position);
  if (wave.owner === -1) markPlayerHit(target);
  if (time) {
    const color = ENERGY.emp[wave.owner === -1 ? 'own' : 'foe'];
    spot.subVectors(target.position, wave.position);
    const far = spot.length();
    spot.multiplyScalar(Math.min(0.5, 24 / Math.max(far, 1))).add(wave.position);
    for (let i = 0; i < 2; i++) arcBetween(spot, target.position, color, 0.16, 0.22, 0.22);
  }
}

export function empBlast(position, radius, seconds, body, damage = 0, sweep = false) {
  const hostile = body.team !== game.player.team;
  wave.position.copy(position);
  wave.radius = radius;
  wave.seconds = seconds;
  wave.damage = damage;
  wave.owner = body.id;
  eachFoe(body.team, body.id, shockFoe);
  openField('emp', position, radius, 0.95, null, hostile);
  flashAt(position, radius * 0.5, ENERGY.emp[hostile ? 'foe' : 'own'], 0.3, 1.4);
  if (sweep && missileHooks.sweep) missileHooks.sweep(position, radius, body.team);
  playEmp(body.kind === 'player' && sweep ? null : position);
}

export function openWell(position, body, spec, velocity = null) {
  const w = take(wells);
  w.active = true;
  w.age = 0;
  w.hold = spec.hold;
  w.radius = spec.radius;
  w.damage = spec.damage;
  w.owner = body.id;
  w.team = body.team;
  w.hostile = body.team !== game.player.team;
  w.seed = Math.random() * 20;
  if (velocity) w.drift.copy(velocity).multiplyScalar(0.55);
  else w.drift.set(0, 0, 0);
  w.position.copy(position);
  if (game.mode !== 'fleet') w.position.y = Math.max(w.position.y, terrainHeight(position.x, position.z) + 25);
  playWell(w.position, spec.hold);
}

const pull = { well: null, dt: 0 };

function pullFoe(target) {
  const w = pull.well;
  rel.subVectors(w.position, target.position);
  const d = rel.length();
  if (d > w.radius * 1.25 || d < 1) return;
  if (target.kind === 'turret') return;
  const near = 1 - d / (w.radius * 1.25);
  const ramp = Math.min(1, w.age * 2.5);
  const weight = target.role === 'heavy' ? 0.2 : target.kind === 'player' ? 0.32 : 1;
  const strength = WELL_PULL * (0.35 + 0.65 * near) * ramp * weight;
  rel.divideScalar(d);
  if (target.kind === 'player') {
    if (d > WELL_CORE) target.push.addScaledVector(rel, strength);
    return;
  }
  target.position.addScaledVector(rel, Math.min(strength * pull.dt, Math.max(0, d - WELL_CORE)));
  if (target.speed) target.speed = Math.max(target.speed * (1 - 1.3 * near * pull.dt), 40);
}

function crushFoe(target) {
  const w = pull.well;
  const d = Math.max(0, target.position.distanceTo(w.position) - reachOf(target) * 0.5);
  if (d > w.radius) return;
  const amount = w.damage * (0.3 + 0.7 * (1 - d / w.radius) ** 1.3);
  damageTarget(target, target.kind === 'player' ? Math.min(0.7, amount * 0.3) : amount * (target.role === 'heavy' ? 1.6 : 1), w.owner, target.position);
  if (w.owner === -1) markPlayerHit(target);
}

function updateWell(w, dt) {
  w.age += dt;
  w.position.addScaledVector(w.drift, dt);
  pull.well = w;
  pull.dt = dt;
  if (w.age < w.hold) {
    eachFoe(w.team, w.owner, pullFoe);
    if (Math.random() < dt * 14) {
      const color = ENERGY.gravity[w.hostile ? 'foe' : 'own'];
      spot.randomDirection().multiplyScalar(w.radius * rand(0.25, 0.5)).add(w.position);
      arcBetween(spot, w.position, color, 0.18, 0.12, 0.3);
    }
    return;
  }
  w.active = false;
  eachFoe(w.team, w.owner, crushFoe);
  const color = ENERGY.gravity[w.hostile ? 'foe' : 'own'];
  flashAt(w.position, w.radius * 0.9, color, 0.5, 2.2);
  openField('burst', w.position, w.radius * 1.2, 0.7, null, w.hostile);
  spawnExplosion(w.position, 2);
  scorchAt(w.position, 30, 1.3);
  crater(w.position, 42, 16);
  playWellBurst(w.position);
}

function spawnGhost(body, yaw, rise, life, bait) {
  const g = take(ghosts);
  g.active = true;
  g.alive = true;
  g.age = 0;
  g.life = life;
  g.bait = bait;
  g.owner = body;
  g.team = body.team;
  g.hostile = body.team !== game.player.team;
  g.classId = body.fit.classId;
  g.turn = yaw * 0.35;
  g.rise = rise;
  g.hitRadius = body.hitRadius || 8;
  g.position.copy(body.position);
  g.velocity.copy(body.velocity);
  g.quaternion.copy(body.quaternion);
  if (bait) {
    g.quaternion.multiply(spin.setFromAxisAngle(UP, yaw));
    g.velocity.set(0, 0, Math.max(110, body.velocity.length() * 1.22)).applyQuaternion(g.quaternion);
    g.position.addScaledVector(g.velocity, 0.06);
  } else g.velocity.multiplyScalar(0.35 + 0.2 * rise);
  g.forward.set(0, 0, 1).applyQuaternion(g.quaternion);
  return g;
}

function misleadPilots(body, chance, reach, decoys) {
  const t = game.time;
  for (const e of game.enemies) {
    if (!e.alive || e.target !== body || e.position.distanceTo(body.position) > reach || Math.random() > chance) continue;
    e.lockTime = 0;
    if (decoys) {
      e.target = decoys[Math.floor(Math.random() * decoys.length)];
      e.targetVisible = true;
      e.nextThink = t + rand(2.4, 4.6);
    } else {
      e.target = null;
      e.targetVisible = false;
      e.blindUntil = t + rand(1.4, 2.6);
      if (e.mode === 'hunt') e.mode = 'wander';
    }
  }
}

const batch = [];

function startHologram(body, spec) {
  batch.length = 0;
  for (let i = 0; i < spec.copies; i++) {
    const turn = i % 2 ? -1 : 1;
    batch.push(spawnGhost(body, turn * rand(0.13, 0.24), rand(-0.15, 0.3), spec.duration * rand(0.9, 1.05), true));
  }
  misleadPilots(body, 0.7, 2200, batch);
  if (missileHooks.lure) missileHooks.lure(body, batch, 0.8);
  if (missileHooks.breakLock) missileHooks.breakLock(body, 0.6);
  openField('jam', body.position, reachOf(body) * 2.4, 0.5, body, body.team !== game.player.team);
  playHologram(body.kind === 'player' ? null : body.position);
}

function startPhase(body, spec) {
  body.phaseUntil = game.time + spec.duration;
  batch.length = 0;
  for (let i = 0; i < spec.copies; i++) batch.push(spawnGhost(body, 0, i, 1.1 + i * 0.25, false));
  misleadPilots(body, 0.95, 4000, batch);
  if (missileHooks.lure) missileHooks.lure(body, batch, 1);
  if (missileHooks.breakLock) missileHooks.breakLock(body, 1);
  openField('phase', body.position, reachOf(body) * 1.5, spec.duration, body, body.team !== game.player.team);
  playPhase(body.kind === 'player' ? null : body.position, spec.duration);
}

function startShield(body, spec) {
  raiseShield(body, spec.strength, spec.duration);
  playShield(body.kind === 'player' ? null : body.position);
}

function startDrones(body, spec) {
  for (const d of drones) if (d.active && d.owner === body) d.active = false;
  for (let i = 0; i < spec.copies; i++) {
    const d = take(drones);
    d.active = true;
    d.owner = body;
    d.slot = i;
    d.count = spec.copies;
    d.age = 0;
    d.life = spec.duration;
    d.damage = spec.damage;
    d.hostile = body.team !== game.player.team;
    d.nextShot = game.time + 0.8 + i * 0.3;
    d.burst = 0;
    d.position.copy(body.position);
    d.velocity.copy(body.velocity);
    d.forward.copy(body.forward);
  }
  playDrones(body.kind === 'player' ? null : body.position);
}

export function startTierAux(body) {
  const spec = body.fit.aux;
  if (spec.id === 'shield') startShield(body, spec);
  else if (spec.id === 'hologram') startHologram(body, spec);
  else if (spec.id === 'drones') startDrones(body, spec);
  else if (spec.id === 'empBurst') empBlast(body.position, spec.radius, spec.emp, body, 0, true);
  else if (spec.id === 'phase') startPhase(body, spec);
  else return false;
  return true;
}

const near = { from: null, count: 0, radius: 0 };

function countFoe(target) {
  if (target.position.distanceTo(near.from) < near.radius && !isDisabled(target)) near.count += 1;
}

export function tierAuxUseful(body) {
  const spec = body.fit.aux;
  const hurt = game.time - (body.lastHit ?? -10) < 1.2;
  const threat = missileHooks.threat ? missileHooks.threat(body) : Infinity;
  if (spec.id === 'shield') return hurt || threat < 420;
  if (spec.id === 'hologram') return threat < 700 || (hurt && Math.random() < 0.5);
  if (spec.id === 'phase') return threat < 180 || (hurt && body.health < 0.45);
  if (spec.id === 'drones') return !!body.target && body.target.alive && body.target.position.distanceTo(body.position) < 900;
  if (spec.id !== 'empBurst') return false;
  near.from = body.position;
  near.radius = spec.radius * 0.7;
  near.count = 0;
  eachFoe(body.team, body.id, countFoe);
  return near.count > 1 || (near.count > 0 && threat < 300);
}

function updateGhost(g, dt) {
  g.age += dt;
  if (g.age >= g.life || !g.alive) {
    g.active = false;
    g.alive = false;
    g.owner = null;
    return;
  }
  if (g.bait) {
    spin.setFromAxisAngle(UP, g.turn * dt);
    g.velocity.applyQuaternion(spin);
    const speed = g.velocity.length();
    g.velocity.y += (g.rise * speed * 0.5 - g.velocity.y) * Math.min(1, dt * 0.8);
    if (game.mode !== 'fleet') {
      const gap = g.position.y - terrainHeight(g.position.x + g.velocity.x, g.position.z + g.velocity.z);
      if (gap < 120) g.velocity.y += (120 - gap) * dt * 2.5;
    }
    g.velocity.setLength(speed);
    dir.copy(g.velocity).normalize();
    matrix.lookAt(dir, rel.set(0, 0, 0), UP);
    g.quaternion.slerp(spin.setFromRotationMatrix(matrix), Math.min(1, dt * 3));
  } else g.velocity.multiplyScalar(Math.exp(-0.5 * dt));
  g.position.addScaledVector(g.velocity, dt);
  g.forward.set(0, 0, 1).applyQuaternion(g.quaternion);
}

const pick = { from: null, facing: null, best: null, distance: 0 };

function droneFoe(target) {
  rel.subVectors(target.position, pick.from);
  const d = rel.length();
  if (d > pick.distance || rel.dot(pick.facing) < 0.15 * d) return;
  pick.distance = d;
  pick.best = target;
}

function updateDrone(d, dt) {
  const owner = d.owner;
  d.age += dt;
  if (d.age >= d.life || !owner.alive || owner.dead) {
    d.active = false;
    flashAt(d.position, 4, ENERGY.pulse[d.hostile ? 'foe' : 'own'], 0.2, 1);
    d.owner = null;
    return;
  }
  const t = game.time;
  const wide = 8 + reachOf(owner) * 0.6;
  const angle = (d.slot / d.count) * Math.PI * 2 + (d.count === 2 ? 0 : Math.PI / 6);
  spot.set(Math.cos(angle) * wide, 2.5 + Math.sin(angle) * wide * 0.45 + Math.sin(t * 1.7 + d.slot * 2) * 0.8, 9 + Math.sin(t * 1.1 + d.slot) * 2).applyQuaternion(owner.quaternion).add(owner.position);
  rel.subVectors(spot, d.position);
  const ease = 1 - Math.exp(-dt * (d.age < 1 ? 2.5 : 6));
  d.velocity.copy(owner.velocity);
  d.position.addScaledVector(owner.velocity, dt).addScaledVector(rel, ease);
  if (t < d.nextShot || isDisabled(owner)) {
    d.forward.lerp(owner.forward, Math.min(1, dt * 2)).normalize();
    return;
  }
  const color = ENERGY.pulse[d.hostile ? 'foe' : 'own'];
  const incoming = missileHooks.threat ? missileHooks.threat(owner, d.position) : Infinity;
  if (incoming < 420 && missileHooks.last) {
    const m = missileHooks.last;
    d.forward.subVectors(m.position, d.position).normalize();
    arcBetween(d.position, m.position, color, 0.14, 0.08, 0.01);
    if (Math.random() < 0.4) missileHooks.sweep(m.position, 6, owner.team);
    d.nextShot = t + 0.35;
    playDroneShot(owner.kind === 'player' ? null : d.position);
    return;
  }
  pick.from = d.position;
  pick.facing = owner.forward;
  pick.best = null;
  pick.distance = DRONE_RANGE;
  eachFoe(owner.team, owner.id, droneFoe);
  if (!pick.best) {
    d.nextShot = t + 0.3;
    return;
  }
  dir.copy(pick.best.position).sub(d.position);
  if (pick.best.velocity) dir.addScaledVector(pick.best.velocity, pick.distance / DRONE_SPEED);
  dir.normalize();
  d.forward.lerp(dir, 0.5).normalize();
  dir.x += rand(-0.006, 0.006);
  dir.y += rand(-0.006, 0.006);
  dir.z += rand(-0.006, 0.006);
  const bolts = game.mode === 'fleet' ? teamPool(owner.team) : owner.kind === 'player' ? playerBolts : enemyBolts;
  fireBolt(bolts, spot.copy(d.position).addScaledVector(d.forward, 2), dir, DRONE_SPEED, 0.7, owner.id, d.damage * (owner.kind === 'player' ? 1 : 0.6), 0.7, owner.team, 'pulse');
  playDroneShot(owner.kind === 'player' ? null : d.position);
  d.burst += 1;
  d.nextShot = t + (d.burst % 5 ? 0.13 : 1.1);
}

function crackle(body, dt) {
  if (!isDisabled(body) || (body.kind === 'player' ? body.dead : !body.alive)) return;
  if (Math.random() < dt * 34) crawl(body, body.kind === 'player' || body.team === game.player.team ? ENERGY.emp.foe : ENERGY.emp.own, 1);
}

function shimmer(body) {
  if (!body.fit || !body.fit.barrier || !(body.barrierAt > (body.barrierSeen ?? -10))) {
    if (body.barrierAt < 0) body.barrierSeen = -10;
    return;
  }
  if (game.time - body.barrierAt > 0.3) return;
  body.barrierSeen = body.barrierAt + 0.12;
  openField('barrier', body.position, reachOf(body) * (body.kind === 'player' ? 1.5 : 1.25), 0.5, body, body.team !== game.player.team);
  playBarrierHit(body.kind === 'player' ? null : body.position);
}

export function updateFields(dt) {
  if (dt <= 0) return;
  const p = game.player;
  if (!p.push) p.push = new THREE.Vector3();
  p.push.set(0, 0, 0);
  for (const f of fields) {
    if (!f.active) continue;
    f.age += dt;
    if (f.age >= f.duration || (f.body && (f.body.dead || !f.body.alive))) {
      f.active = false;
      f.body = null;
    } else if (f.body) f.position.copy(f.body.position);
  }
  for (const w of wells) if (w.active) updateWell(w, dt);
  for (const g of ghosts) if (g.active) updateGhost(g, dt);
  for (const d of drones) if (d.active) updateDrone(d, dt);
  crackle(p, dt);
  shimmer(p);
  for (const e of game.enemies) {
    if (e.empUntil) crackle(e, dt);
    if (e.barrier !== undefined) shimmer(e);
  }
  for (const tu of game.turrets) if (tu.empUntil) crackle(tu, dt);
}

export function clearFields() {
  for (const list of [fields, wells, ghosts, drones]) for (const x of list) x.active = false;
  for (const g of ghosts) {
    g.alive = false;
    g.owner = null;
  }
  for (const d of drones) d.owner = null;
  for (const f of fields) f.body = null;
  if (game.player.push) game.player.push.set(0, 0, 0);
}
