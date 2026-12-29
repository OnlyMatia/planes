import * as THREE from 'three';
import { netId, puppet, tellAir } from './airState.js';
import { deny, isJamming, isPhased, resetArsenal, takeMissile, updateArsenal } from './arsenal.js';
import { markPlayerHit, playerHit, segmentHitsSphere } from './bolts.js';
import { canSee } from './cloudField.js';
import { spawnExplosion } from './explosions.js';
import { activeSalvo, deployFlares, emitSmoke, flaresReady, nearestFlare } from './flares.js';
import { empBlast, missileHooks, openWell } from './fields.js';
import { damageTarget, game, isDisabled } from './game.js';
import { crater } from './groundHits.js';
import { insideCapital } from './hull.js';
import { useAux as triggerAux } from './ordnance.js';
import { playBeep, playExplosion, playMissile } from './sfx.js';
import { playHyper } from './sfxTiers.js';
import { segmentBlockedByTerrain, terrainHeight, waterAt } from './terrain.js';

export { playerHit };

export const MISSILE_SLOTS = 40;
const DEG = Math.PI / 180;
const TRAIL_LIFE = 2.5;
const ZOOM_LOCK_BONUS = 1.25;
const AI_MISSILE_LIMIT = 12;
const PLAYER_THREAT_LIMIT = 2;
const AI_TURN = 0.85;
const AI_LAG = 1.3;
const PLAYER_DAMAGE = 0.8;
const PLAYER_DAMAGE_CAP = 0.9;
const DECOY_RANGE = 900;
const DECOY_TURN = 4;
const DECOY_TIME = 2.5;
const DECOY_FUSE = 14;
const AI_REACT_RANGE = 650;
const JAM_DRIFT = 16;
const JAM_TRACK = 0.4;
const BURN_THROUGH = 110;
const COAST_DRAG = 0.13;
const TURN_BLEED = 75;
const STALL_SPEED = 170;
const SWARM_SPREAD = 420;
const CLUTTER_LOW = 40;
const CLUTTER_HIGH = 340;
const CLUTTER_SPAN = 130;
const CLUTTER_RANGE = 0.35;
const CLUTTER_CHECK = 0.12;
const HIDDEN_LIMIT = 0.5;
const REACTIVE = new Set(['shield', 'hologram', 'phase']);
const LAUNCH_OFFSET = new THREE.Vector3(1.6, -0.9, 0.6);

export const SEEKERS = {
  heat: { id: 'heat', scale: 0.8, accel: 340, burn: 2.6, ignite: 0.16, turn: 0.18, cone: 46, lag: 0.17, decoy: 0.8, jam: 0.35, fuse: 9, blast: 0.6, heavy: 1.1, turret: 1.1, trail: 0.024 },
  radar: { id: 'radar', scale: 1.15, accel: 300, burn: 4.2, ignite: 0.24, turn: 0.18, cone: 34, lag: 0.12, decoy: 0.32, jam: 0.9, fuse: 10, blast: 0.75, heavy: 1.2, turret: 1.1, trail: 0.022 },
  swarm: { id: 'swarm', scale: 0.5, accel: 420, burn: 2.4, ignite: 0.05, turn: 0.18, cone: 55, lag: 0.2, decoy: 0.55, jam: 0.6, fuse: 8, blast: 0.42, heavy: 1, turret: 1, trail: 0.036 },
  breaker: { id: 'breaker', scale: 1.7, accel: 190, burn: 7, ignite: 0.35, turn: 0.4, cone: 40, lag: 0.3, decoy: 0.3, jam: 0.5, fuse: 12, blast: 1.15, heavy: 3, turret: 1.2, trail: 0.026 },
  hyper: { id: 'hyper', scale: 1.05, accel: 1500, burn: 2.4, ignite: 0.12, turn: 0.8, cone: 44, lag: 0.06, decoy: 0.26, jam: 0.6, fuse: 17, blast: 0.8, heavy: 1.3, turret: 1.4, trail: 0.013 },
  emp: { id: 'emp', scale: 0.95, accel: 330, burn: 4.6, ignite: 0.2, turn: 0.18, cone: 48, lag: 0.14, decoy: 0.36, jam: 0.7, fuse: 34, blast: 0.5, heavy: 1, turret: 1, trail: 0.024 },
  singularity: { id: 'singularity', scale: 1.45, accel: 230, burn: 7, ignite: 0.32, turn: 0.26, cone: 48, lag: 0.18, decoy: 0.3, jam: 0.5, fuse: 40, blast: 1, heavy: 1, turret: 1, trail: 0.026 },
};
const CLUTTER_TASTE = { heat: 0.75, radar: 1, swarm: 0.85, breaker: 0.9, hyper: 0.8, emp: 0.9, singularity: 0.85 };
for (const s of Object.values(SEEKERS)) s.coneCos = Math.cos(s.cone * DEG);

export const lock = { target: null, progress: 0, locked: false, grace: 0, beepAt: 0, time: 0, clutter: 0, flicker: false, flickerUntil: 0, flickerAt: 0, range: 0 };

export const missiles = Array.from({ length: MISSILE_SLOTS }, () => ({
  active: false,
  owner: -1,
  team: 0,
  type: 'heat',
  seeker: SEEKERS.heat,
  damage: 0,
  topSpeed: 430,
  turn: 1,
  weight: 1,
  age: 0,
  life: 0,
  burning: false,
  target: null,
  blind: false,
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
  wander: new THREE.Vector3(),
  trailFrom: new THREE.Vector3(),
  trailTimer: 0,
  shooter: null,
  spec: null,
  clutter: 0,
  clutterAt: 0,
  hidden: 0,
  seed: 0,
}));

const incoming = { distance: 0, count: 0, position: new THREE.Vector3() };

const toTarget = new THREE.Vector3();
const dir = new THREE.Vector3();
const desired = new THREE.Vector3();
const axis = new THREE.Vector3();
const aimPoint = new THREE.Vector3();
const heading = new THREE.Vector3();
const side = new THREE.Vector3();
const top = new THREE.Vector3();
const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

const ZERO = new THREE.Vector3();

export function groundClutter(position) {
  if (game.mode === 'fleet') return 0;
  const ground = terrainHeight(position.x, position.z);
  const gap = position.y - ground;
  if (ground < -1e8 || gap > CLUTTER_HIGH + 260) return 0;
  let relief = 0;
  let walls = 0;
  for (let i = 0; i < 4; i++) {
    const dx = i === 0 ? CLUTTER_SPAN : i === 1 ? -CLUTTER_SPAN : 0;
    const dz = i === 2 ? CLUTTER_SPAN : i === 3 ? -CLUTTER_SPAN : 0;
    const h = terrainHeight(position.x + dx, position.z + dz);
    relief = Math.max(relief, Math.abs(h - ground));
    if (h > position.y - 20) walls += 1;
  }
  const low = 1 - THREE.MathUtils.smoothstep(gap, CLUTTER_LOW, CLUTTER_HIGH);
  const rough = Math.min(1, relief / 90);
  const surface = waterAt(position.x, position.z) ? 0.4 : 0.62 + 0.38 * rough;
  return Math.min(1, low * surface + walls * 0.14);
}

export function clutterOf(body) {
  const t = game.time;
  if (body.clutterAt === undefined || t > body.clutterAt || body.clutterAt - t > 1) {
    body.clutter = groundClutter(body.position);
    body.clutterAt = t + 0.15;
  }
  return body.clutter;
}

function refreshSight() {
  const t = game.time;
  const p = game.player;
  for (const e of game.enemies) {
    if (!e.alive || e.team === p.team) continue;
    const next = e.nextPlayerLos || 0;
    if (t < next && next - t < 1) continue;
    e.playerCanSee = canSee(p.position, e.position);
    e.nextPlayerLos = t + 0.2 + Math.random() * 0.1;
  }
  if (game.mode === 'fleet') return;
  for (const tu of game.turrets) {
    if (!tu.alive || tu.team === p.team) continue;
    const next = tu.nextPlayerLos || 0;
    if (t < next && next - t < 1) continue;
    tu.playerCanSee = canSee(p.position, tu.position);
    tu.nextPlayerLos = t + 0.25 + Math.random() * 0.1;
  }
}

function dropLock() {
  lock.target = null;
  lock.progress = 0;
  lock.locked = false;
  lock.grace = 0;
  lock.clutter = 0;
  lock.flicker = false;
}

function lockDot(target, range) {
  if (!target.alive || target.playerCanSee === false || isJamming(target) || isPhased(target)) return -1;
  const p = game.player;
  toTarget.subVectors(target.position, p.position);
  const d = toTarget.length();
  if (d < 1 || d > range || d > range * (1 - CLUTTER_RANGE * clutterOf(target))) return -1;
  return toTarget.dot(p.aim) / d;
}

function bestCandidate(range, cone) {
  const team = game.player.team;
  let best = null;
  let bestDot = cone;
  for (const e of game.enemies) {
    if (e.team === team) continue;
    const dot = lockDot(e, range);
    if (dot > bestDot) {
      bestDot = dot;
      best = e;
    }
  }
  for (const tu of game.turrets) {
    if (tu.team === team) continue;
    const dot = lockDot(tu, range);
    if (dot > bestDot) {
      bestDot = dot;
      best = tu;
    }
  }
  return best;
}

function updateFlicker(noise, t) {
  if (lock.flickerAt > t + 2) lock.flickerAt = 0;
  if (noise > 0.2 && t >= lock.flickerAt) {
    lock.flickerAt = t + 0.35 + Math.random() * 0.5;
    if (Math.random() < 0.15 + noise * 0.6) lock.flickerUntil = t + 0.12 + 0.3 * noise * Math.random();
  }
  lock.flicker = noise > 0.2 && t < lock.flickerUntil && lock.flickerUntil - t < 1;
}

export function updateLock(dt) {
  const t = game.time;
  const p = game.player;
  if (p.dead || isDisabled(p)) {
    dropLock();
    return;
  }
  refreshSight();
  const spec = p.fit ? p.fit.missile : null;
  if (!spec || !spec.count) {
    dropLock();
    return;
  }
  const cone = Math.cos(spec.cone * DEG);
  const current = lock.target;
  const noise = current && current.alive ? clutterOf(current) : 0;
  lock.clutter += (noise - lock.clutter) * Math.min(1, dt * 5);
  const needed = (spec.lockTime * (1 + 0.95 * noise)) / (p.zoom > 0.5 ? ZOOM_LOCK_BONUS : 1);
  lock.time = needed;
  lock.range = spec.range * (1 - CLUTTER_RANGE * noise);
  updateFlicker(noise, t);
  if (current && lockDot(current, spec.range) > cone) {
    lock.grace = 0;
    lock.progress = lock.flicker ? Math.max(0, lock.progress - (0.08 + 0.12 * noise) * dt) : Math.min(1, lock.progress + dt / needed);
  } else if (current && current.alive && !isJamming(current) && lock.grace < 0.4) {
    lock.grace += dt;
    lock.progress = Math.max(0, lock.progress - dt * 0.5);
  } else {
    lock.target = bestCandidate(spec.range, cone);
    lock.progress = 0;
    lock.grace = 0;
  }

  const wasLocked = lock.locked;
  lock.locked = !!lock.target && lock.progress >= 1;
  if (dt <= 0) return;
  if (lock.locked && !wasLocked) playBeep(1320, 0.3, 0.06);
  if (lock.beepAt > t + 1) lock.beepAt = 0;
  if (lock.target && !lock.locked && t >= lock.beepAt) {
    playBeep(880, 0.05, 0.04);
    lock.beepAt = t + 0.4 - lock.progress * 0.25;
  }
}

export function lockTimeFor(body, target) {
  const spec = body.fit ? body.fit.missile : null;
  if (!spec || !spec.count) return Infinity;
  const stealth = target && target.fit ? target.fit.stealth : 1;
  const noise = target && target.position ? clutterOf(target) : 0;
  return (spec.lockTime * THREE.MathUtils.clamp(1 / stealth, 0.8, 2.2) + 0.5) * (1 + 2 * noise);
}

function freeSlots() {
  let free = 0;
  for (const m of missiles) if (!m.active) free += 1;
  return free;
}

function nextPylon(body) {
  const list = body.pylons;
  if (!list || !list.length) {
    body.pylonSide = body.pylonSide === 1 ? -1 : 1;
    axis.copy(LAUNCH_OFFSET);
    axis.x *= body.pylonSide;
    return axis;
  }
  const last = body.pylonIndex ?? -1;
  const from = last >= 0 && last < list.length ? list[last].x : 0;
  let pick = (last + 1) % list.length;
  for (let i = 0; i < list.length; i++) {
    const k = (last + 1 + i) % list.length;
    if (list[k].x * from < 0) {
      pick = k;
      break;
    }
  }
  body.pylonIndex = pick;
  return axis.copy(list[pick]);
}

function launch(owner, shooter, forward, target, spec) {
  let m = null;
  for (const x of missiles) {
    if (x.active) continue;
    m = x;
    break;
  }
  if (!m) return null;
  const drift = shooter.velocity || ZERO;
  const seeker = SEEKERS[spec.id] || SEEKERS.heat;
  m.active = true;
  m.owner = owner;
  m.team = shooter.team;
  m.type = seeker.id;
  m.seeker = seeker;
  m.damage = spec.damage;
  m.topSpeed = spec.speed + Math.max(0, drift.length() - 130) * 0.5;
  m.turn = spec.turn * seeker.turn * (owner === -1 ? 1 : AI_TURN);
  m.weight = 1 / (spec.salvo || 1);
  m.age = 0;
  m.life = spec.life;
  m.burning = false;
  m.target = target;
  m.blind = false;
  m.decoyed = false;
  m.decoy = null;
  m.rolledSalvo = 0;
  m.shooter = shooter;
  m.spec = spec;
  m.clutter = 0;
  m.clutterAt = 0;
  m.hidden = 0;
  m.seed = Math.random() * 6.28;
  if (shooter.kind === 'turret') m.position.copy(shooter.position).addScaledVector(forward, (shooter.hitRadius || 8) * 0.5 + 3);
  else m.position.copy(nextPylon(shooter)).applyQuaternion(shooter.hitQuat || shooter.quaternion).add(shooter.position);
  m.previous.copy(m.position);
  m.seenVelocity.set(0, 0, 0);
  m.velocity.copy(drift).addScaledVector(forward, shooter.kind === 'turret' ? 95 : 22);
  m.wander.randomDirection();
  if (target) {
    m.seenPosition.copy(target.position);
    m.seenVelocity.copy(target.velocity || ZERO);
  }
  m.trailFrom.copy(m.position);
  m.trailTimer = 0;
  return m;
}

const swarmTargets = [null, null, null, null];

function spreadTargets(shooter, target, range) {
  swarmTargets.fill(null);
  swarmTargets[0] = target;
  let count = 1;
  if (!target) return 0;
  while (count < swarmTargets.length) {
    let best = null;
    let bestD = SWARM_SPREAD * SWARM_SPREAD;
    const consider = (c) => {
      if (!c.alive || c.team === shooter.team || c === shooter || swarmTargets.includes(c)) return;
      if (shooter.kind === 'player' && c.playerCanSee === false) return;
      const d = c.position.distanceToSquared(target.position);
      if (d >= bestD || c.position.distanceTo(shooter.position) > range) return;
      if (toTarget.subVectors(c.position, shooter.position).normalize().dot(heading) < 0.86) return;
      bestD = d;
      best = c;
    };
    for (const e of game.enemies) consider(e);
    for (const tu of game.turrets) consider(tu);
    if (!best) break;
    swarmTargets[count++] = best;
  }
  return count;
}

function launchHeading(shooter, target) {
  if (shooter.forward) heading.copy(shooter.forward);
  else heading.set(0, 1, 0);
  if (target) {
    toTarget.subVectors(target.position, shooter.position).normalize();
    if (heading.dot(toTarget) < 0.5) heading.copy(toTarget);
  }
  heading.y = Math.max(heading.y, 0.12);
  heading.normalize();
}

export function release(owner, shooter, target) {
  const spec = shooter.fit.missile;
  tellAir('rocket', netId(owner), target && target.kind !== 'decoy' ? netId(target.id) : null);
  if (shooter.kind === 'turret') launchHeading(shooter, target);
  else heading.set(0, 0, 1).applyQuaternion(shooter.quaternion);
  const salvo = spec.salvo || 1;
  let first = null;
  if (salvo === 1) {
    first = launch(owner, shooter, heading, target, spec);
  } else {
    const targets = spreadTargets(shooter, target, spec.range * 1.1);
    side.crossVectors(Y_AXIS, heading).normalize();
    if (side.lengthSq() < 0.5) side.copy(X_AXIS);
    top.crossVectors(heading, side).normalize();
    for (let i = 0; i < salvo; i++) {
      const angle = ((i + 0.5) / salvo) * Math.PI * 2;
      const m = launch(owner, shooter, heading, targets ? swarmTargets[i % targets] : null, spec);
      if (!m) break;
      m.velocity.addScaledVector(side, Math.cos(angle) * 17).addScaledVector(top, Math.sin(angle) * 12);
      m.life *= 0.9 + 0.05 * i;
      if (!first) first = m;
    }
    swarmTargets.fill(null);
  }
  return first;
}

export function launchSound(position, id) {
  if (id === 'hyper') playHyper(position);
  else playMissile(position, id);
}

export function fireMissile() {
  const p = game.player;
  if (p.dead || !p.ammo || !p.fit) return false;
  const spec = p.fit.missile;
  if (!spec.count) {
    deny(p, 'missile');
    return false;
  }
  if (freeSlots() < (spec.salvo || 1) || !takeMissile(p)) return false;
  release(-1, p, lock.locked ? lock.target : null);
  if (lock.locked) {
    lock.progress = 0;
    lock.locked = false;
  }
  launchSound(null, spec.id);
  return true;
}

export function fireEnemyMissile(enemy, target) {
  if (!enemy || !enemy.alive || !target || !target.alive || target.dead || target.team === enemy.team || isDisabled(enemy) || isPhased(target)) return false;
  if (enemy.fit && !enemy.ammo) resetArsenal(enemy);
  if (enemy.kind === 'turret' && game.time - (enemy.ammo?.checkedAt ?? game.time) > 0.3) updateArsenal(enemy, Math.min(60, game.time - enemy.ammo.checkedAt));
  const a = enemy.ammo;
  const spec = enemy.fit ? enemy.fit.missile : null;
  if (!a || !spec || !spec.count || a.missiles < 1 || game.time < a.missileReadyAt || isJamming(target)) return false;
  const noise = clutterOf(target);
  if (enemy.position.distanceTo(target.position) > spec.range * (1 - CLUTTER_RANGE * noise)) return false;
  if (Math.random() < noise * 0.5 || segmentBlockedByTerrain(enemy.position, target.position)) return false;
  let live = 0;
  let threats = 0;
  for (const m of missiles) {
    if (!m.active || m.owner === -1) continue;
    live += 1;
    if (m.target && m.target.kind === 'player') threats += m.weight;
  }
  const salvo = spec.salvo || 1;
  if (live + salvo > AI_MISSILE_LIMIT || (target.kind === 'player' && threats > PLAYER_THREAT_LIMIT - 0.99)) return false;
  if (freeSlots() < salvo || !takeMissile(enemy)) return false;
  const m = release(enemy.id, enemy, target);
  if (!m) return false;
  launchSound(m.position, spec.id);
  return true;
}

export function clearMissiles() {
  for (const m of missiles) {
    m.active = false;
    m.target = null;
    m.decoy = null;
  }
  dropLock();
  lock.beepAt = 0;
  game.player.incoming = null;
  playerHit.at = -10;
  playerHit.killAt = -10;
}

function retire(m) {
  m.active = false;
  m.target = null;
  m.decoy = null;
}

function special(m) {
  if (m.type === 'emp') {
    empBlast(m.position, m.spec.radius, m.spec.emp, m.shooter, m.damage);
    return true;
  }
  if (m.type === 'singularity') {
    openWell(m.position, m.shooter, m.spec, m.seenVelocity);
    return true;
  }
  return false;
}

function detonate(m) {
  retire(m);
  if (special(m)) return;
  spawnExplosion(m.position, m.seeker.blast);
  playExplosion(m.position, m.seeker.blast);
}

function turnToward(point, position, rate) {
  desired.subVectors(point, position).normalize();
  const angle = dir.angleTo(desired);
  if (angle < 1e-4) return 0;
  axis.crossVectors(dir, desired);
  if (axis.lengthSq() < 1e-10) return 0;
  const used = Math.min(angle, rate);
  dir.applyAxisAngle(axis.normalize(), used);
  return used;
}

function tryDecoy(m, distance) {
  if (distance > DECOY_RANGE) return;
  const salvo = activeSalvo(m.target);
  if (!salvo || salvo === m.rolledSalvo) return;
  const flare = nearestFlare(salvo, m.position);
  if (!flare) return;
  m.rolledSalvo = salvo;
  const bait = m.target.fit && m.target.fit.flares ? m.target.fit.flares.decoy || 1 : 1;
  if (Math.random() >= Math.min(0.97, m.seeker.decoy * bait * (1 + 0.9 * m.clutter))) return;
  m.decoyed = true;
  m.target = null;
  m.decoy = flare;
  m.decoySerial = flare.serial;
  m.decoyPoint.copy(flare.position);
  m.life = Math.min(m.life, DECOY_TIME);
}

function react(ship, distance) {
  if (distance > AI_REACT_RANGE || !ship.ammo) return;
  const jammer = !!ship.fit && ship.fit.aux.id === 'jammer';
  if (!!ship.fit && REACTIVE.has(ship.fit.aux.id) && Math.random() < 0.02 && triggerAux(ship)) return;
  if (isJamming(ship) || (!jammer && !flaresReady(ship))) return;
  const t = game.time;
  if (!ship.flareReactAt || t - ship.flareReactAt > 1 || ship.flareReactAt - t > 1.2) {
    ship.flareReactAt = t + 0.2 + Math.random() * 0.8;
  } else if (t >= ship.flareReactAt) {
    ship.flareReactAt = 0;
    if (jammer && Math.random() < 0.5 && triggerAux(ship)) return;
    if (flaresReady(ship)) deployFlares(ship);
  }
}

function strikes(m, target) {
  if (target.team === m.team) return m.age > 0.45 && (target.kind !== 'turret' || m.owner === -1) && segmentHitsSphere(m.previous, m.position, target.position, Math.max(4, target.hitRadius));
  return segmentHitsSphere(m.previous, m.position, target.position, Math.max(m.seeker.fuse, target.hitRadius + 3));
}

function strike(m, target) {
  if (special(m)) return;
  const s = m.seeker;
  let amount = m.damage * (target.role === 'heavy' ? s.heavy : target.kind === 'turret' ? s.turret : 1);
  if (target.kind === 'player') amount = Math.min(amount * PLAYER_DAMAGE, PLAYER_DAMAGE_CAP);
  damageTarget(target, amount, m.owner, m.position, true);
  if (m.owner === -1) markPlayerHit(target);
  if (target.kind === 'player' ? !target.dead : target.alive) {
    spawnExplosion(m.position, s.blast);
    playExplosion(m.position, s.blast);
  }
}

function impact(m) {
  const p = game.player;
  if (m.target && m.target.kind === 'decoy' && m.target.alive && strikes(m, m.target)) {
    m.target.alive = false;
    if (!special(m)) {
      spawnExplosion(m.position, m.seeker.blast);
      playExplosion(m.position, m.seeker.blast);
    }
    return true;
  }
  if (!p.dead && m.owner !== p.id && !isPhased(p) && strikes(m, p)) {
    strike(m, p);
    return true;
  }
  for (const e of game.enemies) {
    if (!e.alive || e.id === m.owner || isPhased(e) || !strikes(m, e)) continue;
    strike(m, e);
    return true;
  }
  for (const tu of game.turrets) {
    if (!tu.alive || tu.id === m.owner || !strikes(m, tu)) continue;
    strike(m, tu);
    return true;
  }
  return false;
}

function observe(m, target, distance, dt) {
  const s = m.seeker;
  m.blind = isJamming(target) && distance > BURN_THROUGH;
  if (m.blind && Math.random() < s.jam * dt) {
    m.target = null;
    return;
  }
  const track = (1 - Math.exp(-dt / (s.lag * (1 + 2.4 * m.clutter) * (m.owner === -1 ? 1 : AI_LAG)))) * (m.blind ? JAM_TRACK : 1);
  if (m.blind) m.seenPosition.addScaledVector(m.wander, JAM_DRIFT * dt);
  m.seenVelocity.lerp(target.velocity || ZERO, track);
  m.seenPosition.addScaledVector(m.seenVelocity, dt).lerp(target.position, track);
}

function senseGround(m, target, dt) {
  if (m.age < m.clutterAt) return true;
  m.clutterAt = m.age + CLUTTER_CHECK;
  m.clutter = clutterOf(target) * CLUTTER_TASTE[m.type];
  if (game.mode === 'fleet') return true;
  m.hidden = segmentBlockedByTerrain(m.position, target.position) ? m.hidden + CLUTTER_CHECK : 0;
  if (m.hidden < HIDDEN_LIMIT && Math.random() >= m.clutter * 0.5 * CLUTTER_CHECK) return true;
  m.target = null;
  return false;
}

function guide(m, speed, dt) {
  if (m.decoyed) {
    if (m.decoy && m.decoy.active && m.decoy.serial === m.decoySerial) m.decoyPoint.copy(m.decoy.position);
    else m.decoy = null;
    return turnToward(m.decoyPoint, m.position, DECOY_TURN * dt);
  }
  const target = m.target;
  if (!target || !target.alive) {
    m.target = null;
    return 0;
  }
  const s = m.seeker;
  const d = m.position.distanceTo(target.position);
  if (isPhased(target) || !senseGround(m, target, dt)) {
    m.target = null;
    return 0;
  }
  if (target.kind !== 'turret') {
    if (target.kind === 'ship' && !puppet(target)) react(target, d);
    if (m.age > 0.25) tryDecoy(m, d);
    if (m.decoyed) return 0;
  }
  if (m.age > 0.6 && toTarget.subVectors(target.position, m.position).dot(dir) < d * s.coneCos) {
    m.target = null;
    return 0;
  }
  observe(m, target, d, dt);
  if (!m.target || m.age < s.ignite) return 0;
  if (target.kind === 'ship' && target.role !== 'heavy' && d < 450 && target.evade && target.mode !== 'evade' && Math.random() < dt * 1.5) {
    target.mode = 'evade';
    target.modeUntil = game.time + 1.2;
    target.evade.randomDirection();
  }
  aimPoint.copy(m.seenPosition).addScaledVector(m.seenVelocity, d / Math.max(speed, 120));
  if (m.clutter > 0.05) {
    const ghost = m.clutter * Math.min(1, 0.35 + d / 300);
    aimPoint.y -= ghost * (26 + 30 * Math.sin(m.age * 4.3 + m.seed));
    aimPoint.addScaledVector(m.wander, ghost * 34 * Math.sin(m.age * 2.9 + m.seed * 2));
  }
  return turnToward(aimPoint, m.position, m.turn * Math.min(1, speed / m.topSpeed) * dt);
}

function leaveTrail(m, dt) {
  m.trailTimer += dt;
  if (m.trailTimer < m.seeker.trail) return;
  m.trailTimer %= m.seeker.trail;
  if (m.burning) {
    const space = game.mode === 'fleet';
    const k = Math.sqrt(m.seeker.scale);
    emitSmoke(m.trailFrom, m.position, m.velocity, 0.015, (space ? 0.6 : 1) * TRAIL_LIFE * Math.min(1, 0.5 + 0.5 * k), 0.35 * k, (space ? 2.2 : 4) * k, space ? 0.3 : 0.66, 0.5);
  }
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
  const space = game.mode === 'fleet';
  for (const m of missiles) {
    if (!m.active) continue;
    const s = m.seeker;
    m.age += dt;
    m.burning = m.age > s.ignite && m.age < s.ignite + s.burn;
    let speed = m.velocity.length();
    if (m.burning) speed = Math.min(Math.max(m.topSpeed, speed), speed + s.accel * dt);
    else if (m.age > s.ignite && !space) speed *= Math.exp(-COAST_DRAG * dt);
    dir.copy(m.velocity).normalize();
    speed = Math.max(90, speed - guide(m, speed, dt) * TURN_BLEED);
    m.velocity.copy(dir).multiplyScalar(speed);
    if (m.age < s.ignite && !space) m.velocity.y -= 14 * dt;
    m.previous.copy(m.position);
    m.position.addScaledVector(m.velocity, dt);
    m.life -= dt;
    if (!m.burning && m.age > s.ignite + s.burn && speed < STALL_SPEED) m.life = 0;
    leaveTrail(m, dt);

    if (impact(m)) {
      retire(m);
    } else if (m.life <= 0 || (m.decoyed && segmentHitsSphere(m.previous, m.position, m.decoyPoint, DECOY_FUSE))) {
      detonate(m);
    } else if (game.capitals.length && insideCapital(m.position, 0)) {
      detonate(m);
    } else if (!space && m.position.y < terrainHeight(m.position.x, m.position.z)) {
      if (m.type !== 'emp' && m.type !== 'singularity') crater(m.position, 8 + 4.5 * m.seeker.blast, 2.6 + 1.7 * m.seeker.blast);
      detonate(m);
    }
  }
  trackIncoming();
}

missileHooks.sweep = (position, radius, team) => {
  let count = 0;
  for (const m of missiles) {
    if (!m.active || m.team === team || m.position.distanceTo(position) > radius) continue;
    retire(m);
    spawnExplosion(m.position, 0.42);
    count += 1;
  }
  return count;
};

missileHooks.lure = (body, decoys, chance) => {
  for (const m of missiles) {
    if (!m.active || m.target !== body || Math.random() > chance) continue;
    m.target = decoys[Math.floor(Math.random() * decoys.length)];
    m.seenPosition.copy(m.target.position);
    m.seenVelocity.copy(m.target.velocity);
  }
};

missileHooks.threat = (body, from = body.position) => {
  let nearest = Infinity;
  missileHooks.last = null;
  for (const m of missiles) {
    if (!m.active || m.target !== body) continue;
    const d = m.position.distanceTo(from);
    if (d < nearest) {
      nearest = d;
      missileHooks.last = m;
    }
  }
  return nearest;
};

missileHooks.breakLock = (body, chance) => {
  if (lock.target === body && Math.random() < chance) dropLock();
};

export function missileQuaternion(m, out) {
  return out.setFromUnitVectors(Z_AXIS, desired.copy(m.velocity).normalize());
}
