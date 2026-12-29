import * as THREE from 'three';
import { air } from './airState.js';
import { resetArsenal, updateArsenal } from './arsenal.js';
import { BASE_HEADING, BUNKER, planBase, routePoint, RUNWAYS, toLocal, toWorld } from './baseLayout.js';
import { enemyBolts, fireBolt, friendInLine, playerHit } from './bolts.js';
import { bombHooks, sight } from './bombs.js';
import { canSee } from './cloudField.js';
import { env } from './environment.js';
import { spawnExplosion } from './explosions.js';
import { award, damageTarget, game, isDisabled, killPlayer, setResult } from './game.js';
import { computeFit, PARTS } from './loadout.js';
import { fireEnemyMissile } from './missiles.js';
import { ASSAULT } from './modes.js';
import { playExplosion, playLaser } from './sfx.js';
import { playBigBlast, playDoors, playSamLock, playSiren } from './sfxBase.js';
import { flashes } from './storm.js';
import { BASE_SITE, terrainHeight, terrainState } from './terrain.js';
import { threatLevel } from './threat.js';

export const missionNow = () => mission.phase;
export const BASE_REACH = 6500;
const GUN_RANGE = 2200;
const GUN_SPEED = 720;
const GUN_PIVOT = 2.95;
const SAM_PIVOT = 3.2;
const SAM_RANGE = 4800;
const SAM_LOCK = 3.6;
const HANGARS = 5;
const TOUGH = 1.7;
const TOUGHER = 3.6;
const FIERCE = 2.4;
const BOMB_HURT = 0.34;
const ALLY_WASTE = 0.36;
const PLAYER_BONUS = 0.8;
const BUNKER_WASTE = 0.8;
const FINALE_TIME = 5.6;
const UP = new THREE.Vector3(0, 1, 0);
const DOWN_LIMIT = -0.1;
const clamp = THREE.MathUtils.clamp;

const KINDS = {
  gun: { armor: 1.25, hitRadius: 7.5, lift: 2.4, reward: 1800, appeal: 1, blast: 1.7, fire: 1 },
  sam: { armor: 1.35, hitRadius: 9, lift: 2.8, reward: 2600, appeal: 0.85, blast: 2.2, fire: 1.3 },
  radar: { armor: 1.8, hitRadius: 11, lift: 13, reward: 2400, appeal: 0.9, blast: 2.2, fire: 1.2 },
  hangar: { armor: 4, hitRadius: 27, lift: 9, reward: 4000, appeal: 1.5, blast: 4.4, fire: 2.6 },
  fuel: { armor: 3, hitRadius: 26, lift: 7, reward: 3500, appeal: 1.6, blast: 6, fire: 3.4 },
  bunker: { armor: 16, hitRadius: 30, lift: 8, reward: 12000, appeal: 0.8, blast: 8, fire: 3 },
};
const REQUIRED = { gun: true, sam: true, radar: true, hangar: true, fuel: false, bunker: false };
const BLOCKS = {
  hangar: [66, 52, 18.5],
  fuel: [70, 58, 13],
  radar: [12, 12, 17],
  bunker: [50, 38, 14],
  gun: [6, 6, 3.5],
  sam: [7, 7, 5],
  tower: [16, 16, 34],
  igloo: [26, 30, 7],
  barracks: [48, 13, 9.5],
  workshop: [56, 23, 11],
  watertower: [9, 9, 24],
  antenna: [2.4, 2.4, 47],
  watchtower: [5, 5, 13],
};

export const base = {
  ready: false,
  active: false,
  serial: 0,
  heading: BASE_HEADING,
  approaches: [],
  structures: [],
  targets: [],
  home: new THREE.Vector3(),
  bunkerTop: new THREE.Vector3(),
  doors: 0,
  doorsOpen: false,
  runwayFreeAt: [0, 0],
  tickets: 0,
  hits: 0,
  playerDown: false,
  awayFor: 0,
  finaleAt: 0,
  finaleQueue: [],
  finaleNext: 0,
  samLock: 0,
  blasts: [],
};

const mission = {
  phase: 'defenses',
  title: '',
  text: '',
  warning: null,
  left: 0,
  total: 0,
  tickets: 0,
  ticketsTotal: 0,
  jets: 0,
  bomb: null,
};
const aim = new THREE.Vector3();
const desired = new THREE.Vector3();
const muzzle = new THREE.Vector3();
const probe = new THREE.Vector3();
const step = new THREE.Vector3();
const local = { u: 0, v: 0 };
const eye = new THREE.Matrix4();
const ORIGIN = new THREE.Vector3();

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function samFit(threat) {
  const fit = computeFit('f35');
  const spec = PARTS.missile.radar || Object.values(PARTS.missile).find((m) => m.count);
  return {
    ...fit,
    barrier: 0,
    missile: { ...spec, count: 2, salvo: 1, lockTime: SAM_LOCK, range: SAM_RANGE * 1.1, speed: 590, turn: 2.35, damage: 0.72 * (1 + 1.6 * threat), reload: 26 - 8 * threat, cooldown: 14 - 5 * threat, life: 11 },
    aux: { ...fit.aux, count: 0 },
    flares: { ...fit.flares, count: 0 },
  };
}

function createBody(t, index) {
  const threat = threatLevel();
  const k = KINDS[t.kind];
  const body = {
    id: -100 - index,
    kind: 'turret',
    category: t.kind,
    name: t.name,
    team: 1,
    index: t.index,
    mount: new THREE.Vector3(t.x, t.y, t.z),
    position: new THREE.Vector3(t.x, t.y + k.lift, t.z),
    normal: UP.clone(),
    velocity: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    hitQuat: new THREE.Quaternion(),
    forward: new THREE.Vector3(Math.sin(t.heading), 0.2, Math.cos(t.heading)).normalize(),
    aim: new THREE.Vector3(Math.sin(t.heading), 0.35, Math.cos(t.heading)).normalize(),
    yaw: t.heading,
    pitch: 0.35,
    alive: true,
    wasAlive: true,
    health: 1,
    seenHealth: 1,
    hurtAt: -100,
    armor: k.armor * (TOUGH + TOUGHER * threat),
    power: 1 + FIERCE * threat,
    hitRadius: k.hitRadius,
    reward: k.reward,
    appeal: k.appeal,
    respawnAt: Infinity,
    empUntil: 0,
    target: null,
    nextThink: 0,
    nextShot: rand(1, 3),
    burstLeft: 0,
    side: 1,
    recoil: 0,
    errorX: 0,
    errorY: 0,
    wantX: 0,
    wantY: 0,
    nextError: 0,
    lock: 0,
    playerCanSee: true,
    skill: rand(0.7, 1),
  };
  if (t.kind === 'sam') {
    body.fit = samFit(threat);
    body.pylons = [new THREE.Vector3(-0.9, -0.55, 4.6), new THREE.Vector3(0.9, 1.05, 4.6), new THREE.Vector3(-0.9, 1.05, 4.6), new THREE.Vector3(0.9, -0.55, 4.6)];
    body.position.y = t.y + SAM_PIVOT;
    resetArsenal(body);
  }
  if (t.kind === 'gun') body.position.y = t.y + GUN_PIVOT;
  return body;
}

export function prepareBase() {
  if (!terrainState.active || !terrainState.heights) return false;
  const plan = planBase();
  base.approaches = plan.approaches;
  base.targets = plan.targets;
  base.structures = [...plan.targets, ...plan.scenery];
  base.structures.forEach((s, i) => {
    s.index = i;
    s.wreck = false;
    s.wreckAt = 0;
    s.block = BLOCKS[s.kind || s.type] || null;
  });
  base.home.set(BASE_SITE.x, terrainHeight(BASE_SITE.x, BASE_SITE.z), BASE_SITE.z);
  const bunker = plan.targets.find((t) => t.kind === 'bunker');
  base.bunkerTop.set(bunker.x, bunker.y + BUNKER.height, bunker.z);
  base.doors = 0;
  base.doorsOpen = false;
  base.finaleAt = 0;
  base.finaleQueue = [];
  base.blasts.length = 0;
  chain.length = 0;
  base.active = false;
  base.ready = true;
  base.serial += 1;
  return true;
}

export function clearBase() {
  base.ready = false;
  base.active = false;
  base.structures = [];
  base.bunkerBody = null;
  bombHooks.surface = null;
  bombHooks.marks = null;
  bombHooks.hit = null;
  if (game.mode !== 'fleet') {
    game.turrets = [];
    game.objectives = [];
    game.mission = null;
  }
}

export function startAssault() {
  if (!base.ready && !prepareBase()) return false;
  base.active = true;
  base.tickets = ASSAULT.tickets;
  base.playerDown = false;
  base.awayFor = 0;
  base.runwayFreeAt = RUNWAYS.map((_, i) => 1.5 + i * 2);
  base.samLock = 0;
  base.bunkerBody = null;
  setBombHooks();
  base.sirenAt = 3;
  for (const e of game.enemies) e.counted = e.pilot || !e.alive;
  game.turrets = base.targets.filter((t) => t.kind !== 'bunker').map(createBody);
  game.objectives = base.targets.map((t) => ({
    id: t.id,
    kind: t.kind,
    name: t.name,
    position: t.kind === 'bunker' ? base.bunkerTop.clone() : new THREE.Vector3(t.x, t.y + KINDS[t.kind].lift, t.z),
    alive: true,
    health: 1,
    required: REQUIRED[t.kind],
  }));
  mission.phase = 'defenses';
  mission.warning = null;
  mission.bomb = null;
  game.mission = mission;
  updateMission();
  return true;
}

export function baseHome(out) {
  return out.set(BASE_SITE.x, base.home.y, BASE_SITE.z);
}

function hangarsLeft() {
  let n = 0;
  for (const tu of game.turrets) if (tu.category === 'hangar' && tu.alive) n += 1;
  return n;
}

function kindAlive(kind) {
  for (const tu of game.turrets) if (tu.category === kind && tu.alive) return true;
  return false;
}

function ridgeAhead(x, z, dx, dz, reach) {
  let top = -1e9;
  for (let d = -200; d <= reach; d += 100) {
    for (let s = -1; s <= 1; s++) top = Math.max(top, terrainHeight(x + dx * d - dz * s * 110, z + dz * d + dx * s * 110));
  }
  return top;
}

export function assaultSpawn(attempt, outPosition, outQuaternion) {
  if (!base.ready && !prepareBase()) return false;
  const route = base.approaches[attempt % base.approaches.length];
  placeOnRoute(route, 7000, (air.seat % 2 ? 1 : -1) * Math.ceil(air.seat / 2) * 70, outPosition, desired);
  outPosition.y = ridgeAhead(outPosition.x, outPosition.z, desired.x, desired.z, 1500) + 150 + air.seat * 12;
  eye.lookAt(desired, ORIGIN, UP);
  outQuaternion.setFromRotationMatrix(eye);
  return true;
}

function placeOnRoute(approach, along, side, outPosition, outDirection) {
  const at = routePoint(approach, along);
  const ahead = routePoint(approach, along - 1300);
  outDirection.set(ahead.x - at.x, 0, ahead.z - at.z).normalize();
  outPosition.set(at.x - outDirection.z * side, 0, at.z + outDirection.x * side);
  step.set(BASE_SITE.x - outPosition.x, 0, BASE_SITE.z - outPosition.z).normalize();
  outDirection.addScaledVector(step, 0.5).normalize();
}

export function assaultJetSpawn(enemy, outPosition, outDirection) {
  const t = game.time;
  if (!base.active) {
    enemy.respawnAt = t + 0.2;
    return null;
  }
  if (enemy.team === 0) {
    const first = enemy.sorties === 0;
    const index = first ? 0 : Math.floor(Math.random() * base.approaches.length);
    placeOnRoute(base.approaches[index], first ? 6400 + (enemy.id % 3) * 260 : rand(5800, 7000), (enemy.id % 2 ? 1 : -1) * (190 + 90 * (enemy.id % 3)), outPosition, outDirection);
    outPosition.y = ridgeAhead(outPosition.x, outPosition.z, outDirection.x, outDirection.z, 1200) + rand(160, 320);
    return 'air';
  }
  const order = enemy.id - ASSAULT.allies.length;
  if (enemy.sorties === 0 && order < ASSAULT.airborne) {
    const a = (order / ASSAULT.airborne) * Math.PI * 2 + rand(-0.3, 0.3);
    const r = rand(900, 2400);
    outPosition.set(BASE_SITE.x + Math.cos(a) * r, 0, BASE_SITE.z + Math.sin(a) * r);
    outDirection.set(-Math.sin(a), 0, Math.cos(a));
    outPosition.y = ridgeAhead(outPosition.x, outPosition.z, outDirection.x, outDirection.z, 900) + rand(320, 900);
    return 'air';
  }
  const hangars = hangarsLeft();
  if (!hangars) {
    enemy.respawnAt = t + 5;
    return null;
  }
  const wait = 17 + (HANGARS / hangars - 1) * 14;
  if (wait > 0 && enemy.sorties > 0 && enemy.heldFor !== enemy.sorties) {
    enemy.heldFor = enemy.sorties;
    enemy.respawnAt = t + wait;
    return null;
  }
  const strip = base.runwayFreeAt[0] <= base.runwayFreeAt[1] ? 0 : 1;
  if (t < base.runwayFreeAt[strip]) {
    enemy.respawnAt = base.runwayFreeAt[strip] + rand(0.05, 0.6);
    return null;
  }
  base.runwayFreeAt[strip] = t + 4.2;
  const lane = enemy.id % 2 ? 9 : -9;
  toWorld(-RUNWAYS[strip].length / 2 + 26, RUNWAYS[strip].v + lane, outPosition);
  outPosition.y = terrainHeight(outPosition.x, outPosition.z) + 3.2;
  outDirection.set(Math.cos(BASE_HEADING), 0, -Math.sin(BASE_HEADING));
  return 'runway';
}

function pickTarget(body, range, allowance) {
  let best = null;
  let bestScore = Infinity;
  const p = game.player;
  for (let i = -1; i < game.enemies.length; i++) {
    const c = i < 0 ? p : game.enemies[i];
    if (c.team === body.team || !c.alive || c.dead) continue;
    probe.subVectors(c.position, body.position);
    const d = probe.length();
    const seen = range * (allowance ? 0.55 + 0.45 * Math.min(1.2, c.fit?.stealth ?? 1) : 1);
    if (d > seen || probe.y / d < DOWN_LIMIT) continue;
    const score = d * (i < 0 ? 0.8 : 1) * (c === body.target ? 0.65 : 1) * rand(0.85, 1.15);
    if (score >= bestScore || !canSee(body.position, c.position)) continue;
    bestScore = score;
    best = c;
  }
  return best;
}

function wrapAngle(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function turnHead(body, dt, yawRate, pitchRate) {
  const yaw = Math.atan2(desired.x, desired.z);
  const pitch = Math.asin(clamp(desired.y, -1, 1));
  body.yaw = wrapAngle(body.yaw + clamp(wrapAngle(yaw - body.yaw), -yawRate * dt, yawRate * dt));
  body.pitch = clamp(body.pitch + clamp(pitch - body.pitch, -pitchRate * dt, pitchRate * dt), -0.12, 1.45);
  const c = Math.cos(body.pitch);
  body.aim.set(Math.sin(body.yaw) * c, Math.sin(body.pitch), Math.cos(body.yaw) * c);
}

function idleHead(body, dt) {
  const sweep = body.index * 1.7 + game.time * 0.12;
  desired.set(Math.sin(sweep), 0.3, Math.cos(sweep)).normalize();
  turnHead(body, dt, 0.35, 0.3);
}

function gunError(target, d) {
  const speed = target.velocity.length();
  desired.subVectors(target.position, muzzle).divideScalar(Math.max(d, 1));
  const radial = target.velocity.dot(desired);
  const crossing = Math.sqrt(Math.max(0, speed * speed - radial * radial)) / Math.max(d, 60);
  const turning = clamp(target.kind === 'player' ? (target.gLoad || 1) / 8 : target.load || 0, 0, 1);
  const height = target.position.y - terrainHeight(target.position.x, target.position.z);
  const low = clamp(1 - height / 380, 0, 1);
  const fast = clamp((speed - 110) / 170, 0, 1);
  return 0.009 + 0.034 * clamp(crossing / 0.5, 0, 1) + 0.03 * turning + 0.016 * low * (0.4 + fast) + 0.014 * fast;
}

function updateGun(body, dt) {
  const t = game.time;
  body.recoil = Math.max(0, body.recoil - dt * 9);
  if (t >= body.nextThink) {
    body.nextThink = t + rand(0.35, 0.7);
    body.target = pickTarget(body, GUN_RANGE * clamp(0.35 + 0.65 * (env.visibility ?? 1), 0.4, 1), false);
  }
  const target = body.target;
  if (!target || !target.alive || target.dead) {
    body.target = null;
    idleHead(body, dt);
    return;
  }
  muzzle.copy(body.position);
  const d = target.position.distanceTo(body.position);
  if (t >= body.nextError) {
    body.nextError = t + rand(0.35, 0.75);
    const size = gunError(target, d) / body.skill;
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * size;
    body.wantX = Math.cos(a) * r;
    body.wantY = Math.sin(a) * r;
  }
  const ease = Math.min(1, dt * 5);
  body.errorX += (body.wantX - body.errorX) * ease;
  body.errorY += (body.wantY - body.errorY) * ease;
  aim.copy(target.position).addScaledVector(target.velocity, d / GUN_SPEED);
  const lead = aim.distanceTo(body.position) / GUN_SPEED;
  aim.copy(target.position).addScaledVector(target.velocity, lead).sub(body.position).normalize();
  desired.copy(aim);
  const side = Math.hypot(aim.x, aim.z) || 1;
  desired.x += (aim.z / side) * body.errorX;
  desired.z -= (aim.x / side) * body.errorX;
  desired.y += body.errorY;
  desired.normalize();
  turnHead(body, dt, 1.7, 1.3);
  if (t < body.nextShot || body.aim.dot(desired) < 0.9994) return;
  if (friendInLine(body.team, body.id, body.position, body.aim, GUN_RANGE)) {
    body.nextShot = t + 0.25;
    return;
  }
  body.side = -body.side;
  body.recoil = 1;
  const c = Math.cos(body.yaw) * 0.62 * body.side;
  const s = Math.sin(body.yaw) * 0.62 * body.side;
  muzzle.set(body.position.x + c, body.position.y, body.position.z - s).addScaledVector(body.aim, 7.3);
  step.copy(body.aim);
  step.x += rand(-0.0035, 0.0035);
  step.y += rand(-0.0035, 0.0035);
  step.z += rand(-0.0035, 0.0035);
  fireBolt(enemyBolts, muzzle, step.normalize(), GUN_SPEED, 3.1, body.id, 0.055 * body.power, 1.45, body.team);
  if (body.side > 0) playLaser(true, muzzle, 1.5, 'cannon30');
  if (body.burstLeft > 0) {
    body.burstLeft -= 1;
    body.nextShot = t + 0.085;
  } else {
    body.burstLeft = 9 + Math.floor(Math.random() * 7);
    body.nextShot = t + rand(1.1, 2.1);
  }
}

function updateSam(body, dt) {
  const t = game.time;
  const radar = kindAlive('radar');
  const range = SAM_RANGE * (radar ? 1 : 0.5) * clamp(0.75 + 0.25 * (env.visibility ?? 1), 0.75, 1);
  updateArsenal(body, dt);
  if (t >= body.nextThink) {
    body.nextThink = t + rand(0.3, 0.55);
    const next = body.ammo.missiles >= 1 ? pickTarget(body, range, true) : null;
    if (next !== body.target) body.lock = 0;
    body.target = next;
  }
  const target = body.target;
  if (!target || !target.alive || target.dead) {
    body.target = null;
    body.lock = 0;
    idleHead(body, dt);
    return;
  }
  desired.subVectors(target.position, body.position);
  const d = desired.length();
  desired.addScaledVector(target.velocity, Math.min(d / 700, 4)).normalize();
  desired.y += 0.1 + 0.06 * Math.min(1, d / 3000);
  desired.normalize();
  turnHead(body, dt, 1.1, 0.8);
  eye.lookAt(body.aim, ORIGIN, UP);
  body.quaternion.setFromRotationMatrix(eye);
  body.hitQuat.copy(body.quaternion);
  body.forward.copy(body.aim);
  const jammed = (target.jamUntil || 0) > t;
  const ready = t >= body.ammo.missileReadyAt && d > 450;
  if (jammed || !ready) body.lock = Math.max(0, body.lock - dt * 0.8);
  else body.lock = Math.min(1, body.lock + dt / (SAM_LOCK * (radar ? 1 : 1.9)));
  if (target.kind === 'player' && ready) base.samLock = Math.max(base.samLock, body.lock);
  if (body.lock >= 1 && body.aim.dot(desired) > 0.97) {
    const fired = fireEnemyMissile(body, target);
    body.lock = fired ? 0 : 0.6;
    if (fired) {
      body.recoil = 1;
      spawnExplosion(muzzle.copy(body.position).addScaledVector(body.aim, -4), 0.42);
      body.nextThink = t + rand(1.5, 3);
      body.target = null;
    }
  }
}

function wreck(structure) {
  if (structure.wreck) return;
  structure.wreck = true;
  structure.wreckAt = game.time;
}

function flash(position, intensity) {
  const f = flashes[2];
  f.color.setRGB(1, 0.5, 0.18);
  f.position.copy(position);
  f.intensity = Math.max(f.intensity, intensity);
}

const chain = [];

function blast(position, size) {
  spawnExplosion(position, Math.min(size, 0.7 + size * 0.24));
  if (base.blasts.length < 40) base.blasts.push({ x: position.x, y: position.y, z: position.z, size });
}

function burst(position, size, spreadOut, count, from = 0, over = 1.4) {
  for (let i = 0; i < count; i++) {
    chain.push({ at: game.time + from + rand(0, over), size: size * rand(0.4, 0.9), x: position.x + rand(-spreadOut, spreadOut), y: position.y + rand(0, spreadOut * 0.35), z: position.z + rand(-spreadOut, spreadOut) });
  }
}

function runChain() {
  const t = game.time;
  for (let i = chain.length - 1; i >= 0; i--) {
    const c = chain[i];
    if (t < c.at) continue;
    chain[i] = chain[chain.length - 1];
    chain.pop();
    probe.set(c.x, c.y, c.z);
    blast(probe, c.size);
    playExplosion(probe, Math.min(3, c.size));
  }
}

function onDestroyed(body) {
  const k = KINDS[body.category];
  const structure = base.structures[body.index];
  wreck(structure);
  blast(body.position, k.blast);
  playExplosion(body.position, Math.min(3, k.blast));
  if (body.category === 'hangar') burst(body.position, 3, 24, 5);
  if (body.category === 'fuel') {
    burst(body.position, 5.5, 30, 8, 0.1, 2.2);
    flash(body.position, 9);
    playBigBlast(body.position);
  }
  if (body.category === 'sam') burst(body.position, 1.6, 7, 3);
}

function trackBodies(dt) {
  const t = game.time;
  const guest = air.on && !air.host;
  for (const tu of game.turrets) {
    if (!tu.alive && !tu.wasAlive) continue;
    if (guest && tu.alive) {
      tu.seenHealth = tu.health;
      continue;
    }
    if (tu.alive && tu.health < tu.seenHealth - 1e-6) {
      tu.hurtAt = t;
      const loss = tu.seenHealth - tu.health;
      if (t - Math.max(playerHit.at, air.hitAt) > 0.12) tu.health += loss * (tu.category === 'bunker' ? BUNKER_WASTE : ALLY_WASTE);
      else if (tu.health > loss * PLAYER_BONUS) tu.health -= loss * PLAYER_BONUS;
      else damageTarget(tu, 100, tu.hitBy ?? -1, tu.position);
    }
    if (!tu.alive) {
      tu.wasAlive = false;
      tu.respawnAt = Infinity;
      if (tu.category === 'bunker') startFinale();
      else onDestroyed(tu);
      continue;
    }
    if (tu.category !== 'bunker' && t - tu.hurtAt > 9 && tu.health < 1) tu.health = Math.min(1, tu.health + dt * 0.022);
    tu.seenHealth = tu.health;
  }
  for (let i = 0; i < game.turrets.length; i++) {
    const o = game.objectives[i];
    const tu = game.turrets[i];
    if (!o) continue;
    o.alive = tu.alive;
    o.health = tu.alive ? clamp(tu.health, 0, 1) : 0;
  }
}

function countLosses() {
  let jets = 0;
  for (const e of game.enemies) {
    if (e.alive) {
      e.counted = false;
      if (e.team === 1) jets += 1;
    } else if (!e.counted) {
      e.counted = true;
      if (e.team === 0 && mission.phase !== 'done') base.tickets -= 1;
    }
  }
  mission.jets = jets;
  if (air.on && !air.host) return;
  const dead = game.player.dead;
  if (dead && !base.playerDown && mission.phase !== 'done') base.tickets -= 1;
  base.playerDown = dead;
}

function stayInside(dt) {
  const p = game.player;
  const away = Math.hypot(p.position.x - BASE_SITE.x, p.position.z - BASE_SITE.z);
  if (p.dead || away < ASSAULT.leash || mission.phase === 'done') {
    base.awayFor = 0;
    return;
  }
  base.awayFor += dt;
  if (base.awayFor > ASSAULT.leashTime) {
    base.awayFor = 0;
    killPlayer();
  }
}

const words = { key: -1 };

function updateMission() {
  let left = 0;
  let total = 0;
  for (const o of game.objectives) {
    if (!o.required || o.kind === 'bunker') continue;
    total += 1;
    if (o.alive) left += 1;
  }
  const hull = base.bunkerBody && base.bunkerBody.alive ? Math.max(1, Math.ceil(base.bunkerBody.health * 100)) : 0;
  mission.hull = hull;
  mission.left = mission.phase === 'defenses' ? left : Math.ceil(hull / 10);
  mission.total = mission.phase === 'defenses' ? total : 10;
  mission.tickets = Math.max(0, base.tickets);
  mission.ticketsTotal = ASSAULT.tickets;
  if (base.awayFor > 0) mission.warning = 'Return to the battle area';
  else if (base.samLock > 0.05) mission.warning = 'SAM radar is locking on';
  else mission.warning = null;
  const phase = mission.phase === 'defenses' ? 0 : mission.phase === 'bomb' ? 1 : 2;
  const returnIn = base.awayFor > 0 ? Math.ceil(ASSAULT.leashTime - base.awayFor) : 0;
  const key = ((((phase * 64 + left) * 64 + mission.tickets) * 64 + mission.jets) * 64 + returnIn) * 101 + hull;
  if (key === words.key && mission.text) return;
  words.key = key;
  if (phase === 2) {
    mission.title = 'Base destroyed';
    mission.text = 'The command bunker is gone. Mission complete.';
    return;
  }
  if (phase === 1) {
    mission.title = 'Destroy the command bunker';
    mission.text = `Every weapon works now, bombs (B) hit hardest · Allied reserves ${mission.tickets}`;
  } else {
    mission.title = 'Destroy the base defences';
    mission.text = `${left} of ${total} targets left · Enemy jets ${mission.jets} · Allied reserves ${mission.tickets}`;
  }
  if (returnIn) mission.text = `Return to the battle area: ${returnIn} s`;
}

export function openBunker() {
  mission.phase = 'bomb';
  base.doorsOpen = true;
  const spec = base.targets.find((t) => t.kind === 'bunker');
  const body = createBody(spec, game.turrets.length);
  body.position.copy(base.bunkerTop);
  body.position.y -= 7;
  base.bunkerBody = body;
  game.turrets.push(body);
  mission.bomb = sight;
  const bunker = game.objectives[game.objectives.length - 1];
  bunker.required = true;
  award('Defences destroyed', 6000);
  playDoors(base.bunkerTop);
  playSiren(base.bunkerTop);
}

function overBunker(x, z) {
  return Math.hypot(x - base.bunkerTop.x, z - base.bunkerTop.z);
}

function setBombHooks() {
  bombHooks.surface = (x, z, ground) => (overBunker(x, z) < 26 ? Math.max(ground, base.bunkerTop.y) : ground);
  bombHooks.marks = (consider) => {
    if (mission.phase === 'bomb') consider(base.bunkerTop, 0.6);
  };
  bombHooks.hit = bombHit;
}

function bombHit(position) {
  if (base.blasts.length < 40) base.blasts.push({ x: position.x, y: position.y, z: position.z, size: 4.6 });
  const body = base.bunkerBody;
  if (mission.phase !== 'bomb' || !body || !body.alive) return;
  const miss = overBunker(position.x, position.z);
  if (miss > ASSAULT.bombRadius * 2) return;
  const perfect = miss <= ASSAULT.bombPerfect;
  const direct = miss <= ASSAULT.bombRadius;
  if (direct) {
    award(perfect ? 'Perfect bomb hit' : 'Direct bomb hit', perfect ? 7500 : 5000);
    burst(position, 3, 18, 5, 0.1, 1.2);
  }
  body.health -= direct ? BOMB_HURT : BOMB_HURT * 0.4;
  body.seenHealth = body.health;
  body.hurtAt = game.time;
  if (body.health <= 0) {
    body.alive = false;
    body.health = 0;
  }
}

const FINALE_SIZE = { hangar: 4, fuel: 7, tower: 3.4, igloo: 6, barracks: 2.8, workshop: 3.4, radar: 2.6, gun: 1.8, sam: 2.2, watertower: 2, watchtower: 1.4, truck: 1, tanker: 1.7, helicopter: 1.4, container: 1 };

function startFinale() {
  mission.phase = 'done';
  mission.bomb = null;
  base.finaleAt = game.time;
  const bunker = base.structures.find((s) => s.kind === 'bunker');
  if (base.bunkerBody) base.bunkerBody.wasAlive = false;
  game.objectives[game.objectives.length - 1].alive = false;
  wreck(bunker);
  probe.copy(base.bunkerTop);
  blast(probe, 8);
  burst(base.bunkerTop, 7, 34, 7, 0.15, 1.3);
  flash(base.bunkerTop, 16);
  playBigBlast(base.bunkerTop);
  base.finaleQueue = base.structures
    .filter((s) => !s.wreck && FINALE_SIZE[s.kind || s.type])
    .map((s) => ({ s, at: 0.5 + (Math.hypot(s.x - bunker.x, s.z - bunker.z) / 900) * 3.6 + rand(0, 0.5) }))
    .sort((a, b) => a.at - b.at);
}

function updateFinale() {
  const elapsed = game.time - base.finaleAt;
  while (base.finaleQueue.length && elapsed >= base.finaleQueue[0].at) {
    const { s } = base.finaleQueue.shift();
    const size = FINALE_SIZE[s.kind || s.type];
    wreck(s);
    probe.set(s.x, s.y + Math.min(10, size * 1.6), s.z);
    const minor = size < 1.9;
    if (!minor || Math.random() < 0.5) blast(probe, size);
    if (!minor) playExplosion(probe, Math.min(3, size));
    if (size >= 6) {
      flash(probe, 10);
      playBigBlast(probe);
    }
    for (const tu of game.turrets) if (tu.index === s.index && tu.alive) {
      tu.alive = false;
      tu.wasAlive = false;
      tu.health = 0;
    }
  }
  if (elapsed > FINALE_TIME) setResult('win');
}

export function updateBase(dt) {
  if (dt <= 0 || !base.active) return;
  base.samLock = 0;
  const guest = air.on && !air.host;
  if (mission.phase !== 'done' && !guest) {
    for (const tu of game.turrets) {
      if (!tu.alive || isDisabled(tu)) {
        tu.lock = 0;
        continue;
      }
      if (tu.category === 'gun') updateGun(tu, dt);
      else if (tu.category === 'sam') updateSam(tu, dt);
    }
  }
  trackBodies(dt);
  countLosses();
  stayInside(dt);
  runChain();
  playSamLock(game.player.dead ? 0 : base.samLock);
  if (base.sirenAt && game.time > base.sirenAt) {
    base.sirenAt = 0;
    playSiren(base.bunkerTop);
  }
  if (base.doorsOpen) base.doors = Math.min(1, base.doors + dt / 5);
  updateMission();
  if (mission.phase === 'done') updateFinale();
  else if (!game.result && !guest) {
    if (mission.phase === 'defenses' && mission.left === 0) {
      openBunker();
      updateMission();
    }
    if (base.tickets <= 0) setResult('lose');
  }
}

export function hitsBase(position, margin = 2) {
  if (!base.ready) return false;
  for (const s of base.structures) {
    if (!s.block) continue;
    const dx = position.x - s.x;
    const dz = position.z - s.z;
    const reach = s.block[0] + s.block[1];
    if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
    const top = s.y + s.block[2] * (s.wreck ? 0.35 : 1) + margin;
    if (position.y > top) continue;
    const c = Math.cos(s.heading);
    const n = Math.sin(s.heading);
    if (Math.abs(dx * c - dz * n) < s.block[0] / 2 + margin && Math.abs(dx * n + dz * c) < s.block[1] / 2 + margin) return true;
  }
  return false;
}

export function baseLocal(position) {
  return toLocal(position.x, position.z, local);
}
