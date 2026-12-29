import * as THREE from 'three';
import { air, tellAir } from './airState.js';
import { createGuide, flyJet, guideOverTerrain, resetFlightState } from './aiFlight.js';
import { consumeGun, resetArsenal, updateArsenal } from './arsenal.js';
import { assaultJetSpawn, baseHome, BASE_REACH } from './base.js';
import { enemyBolts, fireBolt, friendInLine, teamPool } from './bolts.js';
import { enemyCapital, fireBomb, ownCapital } from './capitals.js';
import { classFor, HEAVY_CLASS } from './classes.js';
import { canSee } from './cloudField.js';
import { env } from './environment.js';
import { turnLimit } from './flight.js';
import { destroyEnemy, ENEMY_BOLT_SPEED, game, isDisabled } from './game.js';
import { crashCrater } from './groundHits.js';
import { capitalAvoidance } from './hull.js';
import { computeFit, rivalJet } from './loadout.js';
import { isTailing, maneuverPose, MANEUVERS, movesFor } from './maneuvers.js';
import { fireEnemyMissile, lockTimeFor, missiles } from './missiles.js';
import { ARENA, FLEET } from './modes.js';
import { auxUseful, useAux as triggerAux } from './ordnance.js';
import { playLaser } from './sfx.js';
import { terrainHeight } from './terrain.js';
import { threatLevel } from './threat.js';
import { followTrack, recordTrack } from './trackLog.js';

const DEFAULT_AI = { evade: 1, weave: 1, breakRange: 1, range: 1 };
const AI_BOLT_SCALE = 0.72;
const ALT_MAX = 5600;
const LOW_LINE = 420;
const MEMORY = 14;
const CHASE_REACH = 1900;
const TRACK_MISS = 260;
const ALLY_ARMOR = 3.9;
const TAKEOFF_ACCEL = 16;
const TAKEOFF_SPEED = 86;
export const arena = { center: new THREE.Vector3(), ready: false };

const UP = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const toTarget = new THREE.Vector3();
const desired = new THREE.Vector3();
const forward = new THREE.Vector3();
const right = new THREE.Vector3();
const up = new THREE.Vector3();
const away = new THREE.Vector3();
const aim = new THREE.Vector3();
const origin = new THREE.Vector3();
const shot = new THREE.Vector3();
const eye = new THREE.Vector3();
const goal = new THREE.Vector3();
const relative = new THREE.Vector3();
const matrix = new THREE.Matrix4();
const targetQuat = new THREE.Quaternion();
const poseQuat = new THREE.Quaternion();
const order = { pull: 1, upright: false, space: false, disabled: false, roll: 0, drift: 0, boosting: false, throttle: 1 };
const terrainOptions = { clear: 140, low: 0, swerve: 1, hug: 0 };
const clamp = THREE.MathUtils.clamp;

function rand(min, max) {
  return min + Math.random() * (max - min);
}

const crowd = { x: 0, z: 0, n: 0 };

function crowdCentre() {
  crowd.x = 0;
  crowd.z = 0;
  crowd.n = 0;
  const add = (q) => {
    crowd.x += q.position.x;
    crowd.z += q.position.z;
    crowd.n += 1;
  };
  if (!game.player.dead) add(game.player);
  for (const e of game.enemies) if (e.pilot && e.alive) add(e);
  if (crowd.n) {
    crowd.x /= crowd.n;
    crowd.z /= crowd.n;
  }
  return crowd;
}

export function updateArena(dt) {
  const p = game.player;
  recordTrack(p, p.dead);
  if (air.on && !air.host) return;
  if (game.mode !== 'fleet') balanceLayers();
  if (game.mode === 'fleet') return;
  if (game.mode === 'assault') {
    baseHome(arena.center);
    arena.center.y = 0;
    arena.ready = true;
    return;
  }
  if (!arena.ready) {
    if (!game.ready) return;
    arena.center.set(p.position.x, 0, p.position.z);
    arena.ready = true;
    return;
  }
  const middle = crowdCentre();
  if (!middle.n) return;
  const dx = middle.x - arena.center.x;
  const dz = middle.z - arena.center.z;
  const d = Math.hypot(dx, dz);
  if (d > ARENA.playerReach) {
    const k = ((d - ARENA.playerReach) / d) * Math.min(1, dt * 0.5);
    arena.center.x += dx * k;
    arena.center.z += dz * k;
  }
}


const layers = { nextAt: 0, mixAt: 0 };
const pool = [];

function heightOver(c) {
  return c.position.y - terrainHeight(c.position.x, c.position.z);
}

function layerCount(enemy, low) {
  let n = 0;
  for (const e of game.enemies) if (e !== enemy && e.alive && !e.pilot && e.role !== 'heavy' && e.low === low && (game.mode === 'ffa' || e.team === enemy.team)) n += 1;
  return n;
}

function setLayer(enemy, low) {
  if (enemy.low === low) return;
  enemy.low = low;
  enemy.layerAt = game.time;
  if (enemy.mode === 'wander') pickWaypoint(enemy);
}

function pickLayer(enemy) {
  if (game.mode === 'fleet') {
    enemy.low = false;
    return;
  }
  const low = layerCount(enemy, true);
  const high = layerCount(enemy, false);
  enemy.low = low === high ? Math.random() < 0.5 : low < high;
  enemy.layerAt = game.time;
}

function pickMover(low, team, idle) {
  pool.length = 0;
  for (const e of game.enemies) {
    if (!e.alive || e.pilot || e.takeoff || e.role === 'heavy' || e.low !== low || (team >= 0 && e.team !== team)) continue;
    if (idle ? e.chasing || e.mode === 'evade' : game.time - e.layerAt < 18) continue;
    pool.push(e);
  }
  return pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
}

function changeLayer(enemy, low) {
  setLayer(enemy, low);
  if (enemy.mode !== 'evade' && !pursuerOf(enemy)) return;
  setTactic(enemy, low ? 'lowrun' : 'climb', low ? rand(9, 16) : rand(4, 6));
  enemy.foe = pursuerOf(enemy) || enemy.foe;
  enemy.mode = 'evade';
  enemy.modeUntil = enemy.tacticUntil;
}

function balanceTeam(team) {
  let low = 0;
  let high = 0;
  for (const e of game.enemies) {
    if (!e.alive || e.pilot || e.role === 'heavy' || (team >= 0 && e.team !== team)) continue;
    if (e.low) low += 1;
    else high += 1;
  }
  if (Math.abs(low - high) > 1) {
    const from = low > high;
    const mover = pickMover(from, team, true) || pickMover(from, team, false);
    if (mover) changeLayer(mover, !from);
  } else if (game.time > layers.mixAt) {
    const down = pickMover(false, team, false);
    const rise = pickMover(true, team, false);
    if (down && rise) {
      changeLayer(down, true);
      changeLayer(rise, false);
    }
  }
}

function balanceLayers() {
  const t = game.time;
  if (t < layers.nextAt && layers.nextAt < t + 3) return;
  layers.nextAt = t + 1.2;
  for (const e of game.enemies) {
    if (!e.alive || e.pilot || !e.chasing || !e.target || e.target.kind === 'turret' || e.target.role === 'heavy' || t - e.layerAt < 4) continue;
    const h = heightOver(e.target);
    if (e.low ? h > 850 : h < 260) setLayer(e, !e.low);
  }
  if (game.mode === 'ffa') balanceTeam(-1);
  else for (let k = 0; k < 2; k++) balanceTeam(k);
  if (t > layers.mixAt || layers.mixAt > t + 20) layers.mixAt = t + rand(7, 14);
}

function randomJet(classId) {
  return rivalJet(classId, threatLevel());
}

function randomTraits(cls, fit, heavy, team = -1) {
  if (heavy) {
    return { speed: rand(190, 210), turn: 0.75, accuracy: 0, burst: 0, cooldown: 99, weave: 0.1, weaveFreq: 0.4, breakRange: 0, sight: 0, skill: 1, gap: 1, pace: 1, dash: 1, grip: 1, gain: 1 };
  }
  const ai = cls.ai || DEFAULT_AI;
  const gap = Math.max(0.09, fit.gun.interval);
  const ace = Math.random() < 0.12 + 0.12 * threatLevel();
  let skill = clamp(ace ? rand(0.88, 1) : rand(0.12, 0.8) + 0.18 * threatLevel(), 0, 1);
  if (game.mode === 'assault') skill = team === 0 ? 0.6 + 0.38 * skill : skill * 0.62;
  return {
    skill,
    ace,
    speed: fit.speed,
    turn: fit.turn,
    grip: 0.74 + 0.26 * skill,
    gain: 1.9 + 1.3 * skill,
    pace: rand(0.92, 1.12),
    dash: 0.74 + 0.2 * skill,
    grit: clamp(rand(0.45, 0.85) + 0.25 * skill, 0, 1),
    jink: rand(0.55, 1) * (0.55 + 0.5 * skill),
    accuracy: THREE.MathUtils.lerp(14, 3.6, skill),
    gap,
    burst: Math.max(1, Math.round(rand(0.25, 0.85) / gap)),
    cooldown: rand(0.75, 1.6) * (1.5 - 0.7 * skill),
    weave: rand(0.05, 0.16) * ai.weave,
    weaveFreq: rand(0.3, 1.1),
    breakRange: rand(110, 210) * ai.breakRange,
    range: ai.range * (fit.gun.speed > 1500 ? 1.4 : 1),
    evade: ai.evade,
    sight: game.mode === 'fleet' ? rand(3400, 5000) : rand(2700, 4300),
    height: rand(65, 210),
  };
}

export function createEnemy(id, classId = 'f35', spec = null, { team = 100 + id, role = 'fighter' } = {}) {
  const heavy = role === 'heavy';
  const cls = heavy ? HEAVY_CLASS : classFor(classId);
  const fit = computeFit(cls.id, heavy ? undefined : randomJet(cls.id));
  const pace = game.mode === 'fleet' ? 0.25 : game.mode === 'assault' ? 0 : 0.7;
  return {
    id,
    kind: 'ship',
    role,
    team,
    cls,
    spec,
    fit,
    ammo: null,
    pylons: spec ? spec.pylons : null,
    armor: fit.armor,
    hitRadius: heavy ? 26 : cls.hitRadius,
    hit: spec ? spec.hit : null,
    hitQuat: new THREE.Quaternion(),
    alive: false,
    health: 1,
    lastHit: -10,
    respawnAt: heavy ? 20 + Math.random() * 10 : (game.mode === 'ffa' ? 1.5 : 0.5) + id * pace,
    sorties: 0,
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    forward: new THREE.Vector3(0, 0, 1),
    quaternion: new THREE.Quaternion(),
    roll: 0,
    pull: 0,
    rollRate: 0,
    load: 0,
    fuel: 1,
    dry: false,
    guide: createGuide(),
    pose: { pitch: 0, yaw: 0, roll: 0 },
    maneuver: null,
    moveAt: 0,
    moveSide: 1,
    nextMove: 0,
    blindUntil: 0,
    empUntil: 0,
    barrier: 0,
    barrierAt: -10,
    traits: randomTraits(cls, fit, heavy, team),
    target: null,
    targetVisible: false,
    seenAt: -100,
    seenPosition: new THREE.Vector3(),
    nextThink: 0,
    mode: 'wander',
    modeUntil: 0,
    tactic: 'pursue',
    tacticAt: 0,
    tacticUntil: 0,
    tacticSide: 1,
    tacticHeading: new THREE.Vector3(0, 0, 1),
    nextPlan: 0,
    nextSense: 0,
    cruiseUntil: 0,
    hungryUntil: 0,
    jinkAt: 0,
    jinkSide: 1,
    jinkLift: 0,
    chasing: false,
    low: id % 2 === 0,
    layerAt: 0,
    foe: null,
    takeoff: false,
    airborneAt: 0,
    bombState: 'approach',
    bombAt: 0,
    duty: null,
    dutyChanged: false,
    escortee: null,
    escortOffset: new THREE.Vector3(),
    evade: new THREE.Vector3(),
    waypoint: new THREE.Vector3(),
    nextShot: 0,
    nextAux: 0,
    nextMissile: 10 + Math.random() * 20,
    lockTime: 0,
    speed: 0,
    boost: 0,
    flareReadyAt: 0,
    burstLeft: 0,
    gun: 0,
    seed: Math.random() * 100,
  };
}

function faceDirection(q, position, direction) {
  eye.copy(position).add(direction);
  matrix.lookAt(eye, position, UP);
  q.setFromRotationMatrix(matrix);
}

export function takeCommand(enemy) {
  const t = game.time;
  enemy.maneuver = null;
  enemy.target = null;
  enemy.targetVisible = false;
  enemy.foe = null;
  enemy.mode = 'wander';
  enemy.tactic = 'pursue';
  enemy.tacticUntil = 0;
  enemy.lastHit = -10;
  enemy.blindUntil = 0;
  enemy.chasing = false;
  enemy.roll = 0;
  enemy.bombState = 'approach';
  enemy.sorties = Math.max(1, enemy.sorties);
  enemy.counted = !enemy.alive;
  if (!enemy.alive) {
    enemy.respawnAt = t + rand(2, 9);
    return;
  }
  resetArsenal(enemy);
  resetFlightState(enemy, Math.max(60, enemy.velocity.length()));
  enemy.takeoff = false;
  enemy.airborneAt = t - 20;
  enemy.nextThink = t + rand(0.1, 0.8);
  enemy.nextPlan = t + rand(0.3, 1);
  enemy.nextSense = t + rand(0.3, 1);
  enemy.nextShot = t + rand(0.5, 2);
  enemy.nextAux = t + rand(5, 10);
  enemy.nextMove = t + rand(4, 12);
  enemy.nextMissile = t + rand(6, 16);
  enemy.modeUntil = 0;
  enemy.cruiseUntil = 0;
  enemy.hungryUntil = t + rand(14, 30);
  pickWaypoint(enemy);
}

function randomTurret(team) {
  let pick = null;
  let count = 0;
  for (const t of game.turrets) {
    if (!t.alive || t.team === team) continue;
    count += 1;
    if (Math.random() * count < 1) pick = t;
  }
  return pick;
}

function pickWaypoint(enemy) {
  if (game.mode === 'fleet') {
    const home = ownCapital(enemy.team);
    const foe = enemyCapital(enemy.team);
    if (enemy.duty === 'attack' && foe && !foe.destroyed) {
      const turret = randomTurret(enemy.team);
      enemy.waypoint.copy(turret ? turret.position : foe.position);
      enemy.waypoint.add(away.randomDirection().multiplyScalar(rand(600, 1300)));
      enemy.waypoint.addScaledVector(foe.facing, rand(400, 1100));
      return;
    }
    if (enemy.duty === 'defend' && home) {
      enemy.waypoint.copy(home.position);
      enemy.waypoint.x += rand(-5200, 5200);
      enemy.waypoint.y += rand(-1500, 2300);
      enemy.waypoint.addScaledVector(home.facing, rand(2400, 5200));
      return;
    }
    if (enemy.duty === 'escort' && home && foe) {
      enemy.waypoint.lerpVectors(home.position, foe.position, rand(0.25, 0.5));
      enemy.waypoint.x += rand(-4200, 4200);
      enemy.waypoint.y += rand(-1500, 2000);
      return;
    }
    const bias = foe ? foe.position.z * rand(0.1, 0.7) : 0;
    enemy.waypoint.set(rand(-7500, 7500), rand(-2300, 2600), bias + rand(-3400, 3400));
    return;
  }
  const assault = game.mode === 'assault';
  let cx = arena.center.x;
  let cz = arena.center.z;
  let reach = assault ? (enemy.team === 1 ? 3400 : 5200) : ARENA.radius;
  if (Math.random() < 0.55) {
    const other = game.enemies[Math.floor(Math.random() * game.enemies.length)];
    if (other && other !== enemy && other.alive && other.team !== enemy.team) {
      cx = other.position.x;
      cz = other.position.z;
      reach = 900;
    }
  }
  const tries = enemy.low ? 6 : 2;
  let best = Infinity;
  for (let i = 0; i < tries; i++) {
    const angle = Math.random() * Math.PI * 2;
    const distance = Math.sqrt(rand(0.04, 1)) * reach;
    const wx = cx + Math.cos(angle) * distance;
    const wz = cz + Math.sin(angle) * distance;
    const h = terrainHeight(wx, wz);
    if (h >= best) continue;
    best = h;
    enemy.waypoint.set(wx, h, wz);
  }
  const lift = enemy.low ? enemy.traits.height : rand(750, 1700);
  enemy.waypoint.y = Math.min(best + lift, ALT_MAX);
}

function placeFfa(enemy) {
  const p = game.player.position;
  let sx = 0;
  let sz = 0;
  for (let i = 0; i < 8; i++) {
    const angle = Math.random() * Math.PI * 2;
    const distance = ARENA.radius * Math.sqrt(rand(0.08, 1));
    sx = arena.center.x + Math.cos(angle) * distance;
    sz = arena.center.z + Math.sin(angle) * distance;
    if (Math.hypot(sx - p.x, sz - p.z) > 900) break;
  }
  let ground = terrainHeight(sx, sz);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ground = Math.max(ground, terrainHeight(sx + Math.cos(a) * 260, sz + Math.sin(a) * 260));
  }
  const lift = enemy.low ? rand(200, 360) : rand(800, 1500);
  enemy.position.set(sx, Math.min(ground + lift, ALT_MAX), sz);
  desired.set(arena.center.x - sx, 0, arena.center.z - sz).normalize();
  desired.x += rand(-0.6, 0.6);
  desired.z += rand(-0.6, 0.6);
}

export function spawnEnemy(enemy) {
  const heavy = enemy.role === 'heavy';
  let rolling = false;
  if (!heavy) {
    enemy.jet = randomJet(enemy.cls.id);
    enemy.fit = computeFit(enemy.cls.id, enemy.jet);
    tellAir('jet', enemy.id, enemy.jet);
    enemy.armor = enemy.fit.armor * (game.mode === 'assault' && enemy.team === 0 ? ALLY_ARMOR : 1);
  }
  enemy.traits = randomTraits(enemy.cls, enemy.fit, heavy, enemy.team);
  if (!heavy) pickLayer(enemy);
  if (game.mode === 'fleet') {
    const home = ownCapital(enemy.team);
    if (!home || home.destroyed) {
      enemy.respawnAt = game.time + 5;
      return;
    }
    enemy.position.copy(home.spawn);
    enemy.position.x += rand(-2600, 2600);
    enemy.position.y += rand(-100, 450);
    enemy.position.z += home.facing.z * rand(0, 300);
    desired.copy(home.facing);
    desired.x += rand(-0.3, 0.3);
  } else if (game.mode === 'assault') {
    const placed = assaultJetSpawn(enemy, enemy.position, desired);
    if (!placed) return;
    rolling = placed === 'runway';
  } else {
    if (!arena.ready) return;
    placeFfa(enemy);
  }
  faceDirection(enemy.quaternion, enemy.position, desired.normalize());
  resetArsenal(enemy);
  resetFlightState(enemy, rolling ? 12 : enemy.traits.speed);
  enemy.sorties += 1;
  enemy.takeoff = rolling;
  enemy.airborneAt = rolling ? Infinity : game.time - 20;
  enemy.nextAux = game.time + rand(5, 10);
  enemy.nextMove = game.time + rand(4, 12);
  enemy.maneuver = null;
  enemy.blindUntil = 0;
  enemy.empUntil = 0;
  enemy.barrier = enemy.fit.barrier ? 1 : 0;
  enemy.barrierAt = -10;
  enemy.pose.pitch = 0;
  enemy.pose.yaw = 0;
  enemy.pose.roll = 0;
  enemy.alive = true;
  enemy.health = 1;
  enemy.lastHit = -10;
  enemy.mode = 'wander';
  enemy.tactic = 'pursue';
  enemy.tacticUntil = 0;
  enemy.nextPlan = 0;
  enemy.nextSense = game.time + rand(0.5, 1);
  enemy.foe = null;
  enemy.chasing = false;
  enemy.jinkAt = 0;
  enemy.cruiseUntil = enemy.low && game.mode === 'ffa' ? game.time + rand(3, 10) : 0;
  enemy.hungryUntil = enemy.cruiseUntil + rand(14, 30);
  enemy.bombState = 'approach';
  enemy.target = null;
  enemy.targetVisible = false;
  enemy.seenAt = -100;
  enemy.roll = 0;
  enemy.nextThink = game.time + rand(0.2, 1);
  enemy.nextShot = game.time + rand(1, 2.5);
  enemy.lockTime = 0;
  enemy.nextMissile = game.time + rand(8, 20);
  enemy.forward.copy(desired);
  enemy.velocity.copy(desired).multiplyScalar(enemy.speed);
  enemy.escortee = null;
  enemy.escortOffset.randomDirection().multiplyScalar(rand(140, 280));
  visualFrame(enemy, enemy.hitQuat);
  pickWaypoint(enemy);
}

function pickEscortee(enemy) {
  let best = null;
  let bestD = Infinity;
  for (const e of game.enemies) {
    if (e.role !== 'heavy' || !e.alive || e.team !== enemy.team || e.bombState !== 'approach') continue;
    const d = e.position.distanceTo(enemy.position);
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  enemy.escortee = best;
}

function assaultWeight(enemy, c, d) {
  const turret = c.kind === 'turret';
  const engaged = c.target === enemy || (d < 800 && c.kind !== 'turret' && isTailing(c, enemy, 800));
  if (enemy.team === 1) {
    const home = Math.hypot(c.position.x - arena.center.x, c.position.z - arena.center.z);
    if (home > BASE_REACH && !engaged) return -1;
    return home < 3000 ? 0.7 : 1.1;
  }
  if (enemy.duty === 'strike') {
    if (turret) return (c === enemy.target ? 0.16 : 0.3) * c.appeal;
    return engaged ? 0.7 : 2.4;
  }
  if (turret) return d < 1800 ? 1.9 * c.appeal : -1;
  return engaged ? 0.6 : 1;
}

function dutyWeight(enemy, c, d, home) {
  if (game.mode === 'assault') return assaultWeight(enemy, c, d);
  const heavy = c.role === 'heavy';
  const turret = c.kind === 'turret';
  if (!enemy.duty) {
    const threat = heavy && home && c.position.distanceTo(home.position) < 7600;
    return heavy ? (threat ? 0.3 : 0.6) : turret ? 1.3 : 1;
  }
  const close = d < 700 && (c.kind === 'player' || c.target === enemy);
  if (enemy.duty === 'attack') {
    if (turret) return (c === enemy.target ? 0.2 : 0.35) * (0.4 + 0.6 * c.health);
    if (heavy) return 0.9;
    return close ? 0.9 : 1.8;
  }
  if (enemy.duty === 'escort') {
    const ward = enemy.escortee;
    if (turret) return ward && c.position.distanceTo(ward.position) < 2300 ? 0.8 : -1;
    if (heavy) return 1.1;
    if (ward) return c.position.distanceTo(ward.position) < 2600 ? 0.35 : close ? 1 : 2.2;
    return 1;
  }
  if (turret) return -1;
  const homeDist = home ? c.position.distanceTo(home.position) : 0;
  if (heavy) return homeDist < 9200 ? 0.2 : 0.7;
  if (homeDist > 10800 && !close) return -1;
  return homeDist < 6800 ? 0.6 : 1.4;
}

function hunters(c, self) {
  let n = 0;
  for (const e of game.enemies) if (e !== self && e.alive && e.target === c) n += 1;
  return n;
}

function sightOf(enemy, c) {
  const dim = game.mode === 'fleet' ? 1 : clamp(env.visibility ?? 1, 0.25, 1);
  let sight = enemy.traits.sight * dim;
  if (c.kind === 'player') sight *= 0.85 + 0.45 * game.player.boost;
  if (c.fit) sight *= c.fit.stealth ?? 1;
  if (c.role === 'heavy') sight *= 1.6;
  if (c.kind === 'turret') {
    if (enemy.duty === 'attack') return 11000;
    if (enemy.duty === 'strike') return 12000;
  }
  if (enemy.duty === 'defend' && c.role === 'heavy') return 7000;
  if (game.mode === 'assault' && enemy.team === 1) sight *= 1.35;
  return sight;
}

const choice = { best: null, score: Infinity };

function weigh(enemy, c, home) {
  const d = enemy.position.distanceTo(c.position);
  if (d > sightOf(enemy, c)) return;
  if (d > 750 && game.time < enemy.cruiseUntil) return;
  const weight = dutyWeight(enemy, c, d, home);
  if (weight < 0) return;
  const crowd = hunters(c, enemy);
  const busy = enemy.duty === 'attack' || enemy.duty === 'strike';
  const hooked = game.mode !== 'fleet' && !busy && c === enemy.target && d < CHASE_REACH && enemy.forward.dot(relative.subVectors(c.position, enemy.position).divideScalar(Math.max(d, 1))) > 0.1;
  const loyal = c === enemy.target ? (hooked ? 0.34 - 0.18 * enemy.traits.grit : 0.6) : 1;
  const rival = (c.kind === 'player' || c.pilot) && game.mode === 'ffa' ? (crowd === 0 ? 0.4 : crowd === 1 ? 0.65 : 1.5) : 1;
  const valley = game.mode === 'fleet' || c.kind === 'turret' || c === enemy.target ? 1 : heightOver(c) < LOW_LINE === enemy.low ? 0.5 : 2.6;
  const score = d * weight * rand(0.6, 1.4) * loyal * rival * valley * (1 + (game.mode === 'assault' ? 1.1 : 0.45) * crowd);
  if (score >= choice.score) return;
  const far = c.kind === 'turret' && d > 2500;
  if (!far && !(c === enemy.target && enemy.chasing) && !canSee(enemy.position, c.position)) return;
  choice.score = score;
  choice.best = c;
}

function think(enemy) {
  const t = game.time;
  enemy.nextThink = t + rand(0.35, 0.8);
  if (enemy.duty === 'escort') pickEscortee(enemy);
  if (enemy.chasing || enemy.mode === 'evade') enemy.hungryUntil = Math.max(enemy.hungryUntil, t + 6);
  if (enemy.low && game.mode === 'ffa' && t > enemy.hungryUntil) {
    enemy.cruiseUntil = t + rand(5, 12);
    enemy.hungryUntil = enemy.cruiseUntil + rand(25, 50);
    enemy.target = null;
    pickWaypoint(enemy);
  }
  const home = game.mode === 'fleet' ? ownCapital(enemy.team) : null;
  choice.best = null;
  choice.score = Infinity;
  const p = game.player;
  if (!p.dead && p.team !== enemy.team) weigh(enemy, p, home);
  for (const e of game.enemies) if (e !== enemy && e.alive && !e.takeoff && e.team !== enemy.team) weigh(enemy, e, home);
  for (const tu of game.turrets) if (tu.alive && tu.team !== enemy.team && !tu.sealed) weigh(enemy, tu, home);
  const best = choice.best;
  if (best) {
    if (best !== enemy.target) {
      enemy.tactic = 'pursue';
      enemy.nextPlan = t + rand(0.3, 1);
    }
    enemy.target = best;
    enemy.targetVisible = best.kind === 'turret' ? enemy.position.distanceTo(best.position) < 2500 || canSee(enemy.position, best.position) : canSee(enemy.position, best.position);
    enemy.seenAt = t;
    enemy.seenPosition.copy(best.position);
  } else {
    enemy.targetVisible = false;
    if (enemy.target && t - enemy.seenAt > (game.mode === 'fleet' ? 6 : MEMORY)) enemy.target = null;
  }
  if (enemy.mode !== 'evade') enemy.mode = enemy.target ? 'hunt' : 'wander';
}

function targetAlive(c) {
  return c.kind === 'player' ? !c.dead : c.alive && !c.sealed;
}

export function visualFrame(enemy, out) {
  const pose = enemy.pose;
  out.copy(enemy.quaternion);
  const heavy = enemy.role === 'heavy';
  if (!heavy && !enemy.maneuver) return out;
  if (pose.yaw) out.multiply(poseQuat.setFromAxisAngle(UP, pose.yaw));
  if (pose.pitch) out.multiply(poseQuat.setFromAxisAngle(X_AXIS, pose.pitch));
  return out.multiply(poseQuat.setFromAxisAngle(Z_AXIS, (heavy ? enemy.roll : 0) + pose.roll));
}

function steerHeavy(enemy, dt, turnRate) {
  desired.normalize();
  faceDirection(targetQuat, enemy.position, desired);
  enemy.quaternion.rotateTowards(targetQuat, turnRate * dt);
  forward.set(0, 0, 1).applyQuaternion(enemy.quaternion);
  enemy.forward.copy(forward);
  right.set(-1, 0, 0).applyQuaternion(enemy.quaternion);
  enemy.roll = THREE.MathUtils.damp(enemy.roll, clamp(desired.dot(right) * 1.6, -0.6, 0.6), 1.2, dt);
  enemy.velocity.copy(forward).multiplyScalar(enemy.traits.speed);
  enemy.position.addScaledVector(enemy.velocity, dt);
  visualFrame(enemy, enemy.hitQuat);
}

export function shakePursuers(body, chance) {
  if (air.on && !air.host) {
    tellAir('shake', chance);
    return;
  }
  for (const e of game.enemies) {
    if (!e.alive || e.target !== body || e.role === 'heavy' || !isTailing(e, body)) continue;
    if (Math.random() > chance * (1.1 - 0.35 * e.traits.skill)) continue;
    const grit = e.traits.grit;
    e.blindUntil = game.time + rand(0.7, 1.5) * (1.5 - 0.6 * grit);
    e.targetVisible = false;
    e.lockTime = 0;
    e.nextShot = Math.max(e.nextShot, e.blindUntil + rand(0.2, 0.6));
    if (Math.random() < grit) continue;
    e.target = null;
    e.mode = 'wander';
    pickWaypoint(e);
  }
}

function pursuerOf(enemy) {
  const p = game.player;
  if (!p.dead && p.team !== enemy.team && isTailing(p, enemy, 700)) {
    toTarget.subVectors(enemy.position, p.position).normalize();
    if (toTarget.dot(p.forward) > 0.88) return p;
  }
  for (const e of game.enemies) if (e.alive && (e.target === enemy || (e.pilot && e.team !== enemy.team)) && isTailing(e, enemy, 620) && e.forward.dot(enemy.forward) > 0.2) return e;
  return null;
}

function missileAt(enemy) {
  for (const m of missiles) if (m.active && m.target === enemy && m.position.distanceToSquared(enemy.position) < 900 * 900) return m;
  return null;
}

function setTactic(enemy, id, duration, side = 0) {
  enemy.tactic = id;
  enemy.tacticAt = game.time;
  enemy.tacticUntil = game.time + duration;
  enemy.tacticSide = side || (Math.random() < 0.5 ? -1 : 1);
  enemy.tacticHeading.copy(enemy.forward).setY(0);
  if (enemy.tacticHeading.lengthSq() < 0.01) enemy.tacticHeading.set(0, 0, 1);
  enemy.tacticHeading.normalize();
}

function sideOf(enemy, point) {
  relative.subVectors(point, enemy.position);
  return relative.x * enemy.forward.z - relative.z * enemy.forward.x > 0 ? 1 : -1;
}

function startEnemyMove(enemy, id) {
  enemy.maneuver = id;
  enemy.moveAt = game.time;
  enemy.moveSide = Math.random() < 0.5 ? -1 : 1;
  enemy.nextMove = game.time + rand(22, 45);
  shakePursuers(enemy, 0.7);
}

function endEnemyMove(enemy) {
  enemy.maneuver = null;
  enemy.pose.pitch = 0;
  enemy.pose.yaw = 0;
  enemy.pose.roll = 0;
}

function runMove(enemy, dt) {
  const m = MANEUVERS[enemy.maneuver];
  const elapsed = game.time - enemy.moveAt;
  if (!m || elapsed >= m.time) {
    endEnemyMove(enemy);
    return;
  }
  maneuverPose(m.id, elapsed, enemy.moveSide, enemy.pose);
  if (m.brake) enemy.speed += (enemy.fit.speed * m.floor - enemy.speed) * Math.min(1, Math.min(m.brake, 3) * dt);
}

function poseOnly(id) {
  const m = id ? MANEUVERS[id] : null;
  return !!m && !m.reverse && !m.jump && !m.thrust && id !== 'spin';
}

function tryStop(enemy) {
  const moves = movesFor(enemy.cls);
  const flashy = poseOnly(moves.attack) && Math.random() < 0.25;
  const id = flashy ? moves.attack : moves.stop;
  if (!poseOnly(id)) return false;
  startEnemyMove(enemy, id);
  return true;
}

function flick(enemy) {
  const id = movesFor(enemy.cls).evade;
  if (!poseOnly(id)) return;
  startEnemyMove(enemy, id);
  enemy.nextMove = game.time + rand(9, 18);
}

function defend(enemy, foe, distance, space) {
  const t = game.time;
  const tr = enemy.traits;
  const clearance = space ? 1e4 : enemy.guide.clearance;
  const side = sideOf(enemy, foe.position);
  const radius = enemy.speed / Math.max(turnLimit(enemy.fit, enemy.speed, !!enemy.cls.rotor) * tr.grip, 0.1);
  const roll = Math.random();
  enemy.mode = 'evade';
  enemy.foe = foe;
  if (tr.skill > 0.55 && distance < 420 && clearance > 700 && t > enemy.nextMove && !enemy.maneuver && roll < 0.2 && tryStop(enemy)) {
    setTactic(enemy, 'extend', 3);
    enemy.modeUntil = enemy.tacticUntil;
    return;
  }
  if (!space && enemy.low && clearance > radius * 2.5 + 260 && enemy.forward.y > -0.35 && roll < 0.5) setTactic(enemy, 'splitS', 7, side);
  else if (!space && enemy.low && roll < 0.9) setTactic(enemy, 'lowrun', rand(9, 18), side);
  else if (!space && !enemy.low && (clearance < 520 ? roll < 0.6 : roll < 0.26)) setTactic(enemy, 'climb', rand(2.5, 4.5), side);
  else if (distance < 380 && clearance > 260 && roll < 0.82) setTactic(enemy, 'scissors', rand(3.5, 5.5), side);
  else if (distance < 520 && clearance > 380 && roll < 0.92) setTactic(enemy, 'barrel', rand(1.8, 2.7), side);
  else setTactic(enemy, 'break', rand(1.7, 3) * tr.evade, side);
  if (enemy.tactic === 'break' && distance < 480 && clearance > 200 && t > enemy.nextMove && !enemy.maneuver && Math.random() < 0.3 + 0.4 * tr.skill) flick(enemy);
  enemy.modeUntil = enemy.tacticUntil;
  if (Math.random() < 0.25 + 0.4 * tr.skill) {
    for (const e of game.enemies) if (e.target === enemy && e.alive && isTailing(e, enemy) && Math.random() < 0.22) e.blindUntil = t + rand(0.6, 1.4);
  }
}

const DEFENSIVE = { climb: true, break: true, barrel: true, scissors: true, splitS: true, lowrun: true, extend: true };

function sense(enemy, space) {
  const t = game.time;
  enemy.nextSense = t + rand(0.25, 0.5) * (1.9 - enemy.traits.skill);
  if (enemy.maneuver) return;
  const m = missileAt(enemy);
  if (m && enemy.tactic !== 'break' && enemy.tactic !== 'splitS') {
    enemy.foe = m;
    enemy.mode = 'evade';
    setTactic(enemy, enemy.low && !space && Math.random() < 0.65 ? 'lowrun' : 'break', rand(1.6, 2.6), sideOf(enemy, m.position));
    enemy.modeUntil = enemy.tacticUntil;
    return;
  }
  if (enemy.mode === 'evade' && DEFENSIVE[enemy.tactic] && t < enemy.tacticUntil) return;
  const foe = pursuerOf(enemy);
  if (!foe) return;
  const d = foe.position.distanceTo(enemy.position);
  const hurt = t - enemy.lastHit < 1.5;
  const strike = enemy.mode === 'hunt' && enemy.target && enemy.target.kind === 'turret';
  const closeKill = enemy.mode === 'hunt' && enemy.target && enemy.target.kind !== 'turret' && enemy.target !== foe && enemy.targetVisible && enemy.position.distanceTo(enemy.target.position) < 700;
  if (closeKill && !hurt && Math.random() < 0.6 * enemy.traits.grit) return;
  if (hurt || Math.random() < (strike ? 0.2 : 0.55) + 0.4 * enemy.traits.skill) defend(enemy, foe, d, space);
}

function flyWander(enemy, space) {
  const ward = enemy.duty === 'escort' && enemy.escortee && enemy.escortee.alive ? enemy.escortee : null;
  if (ward) enemy.waypoint.copy(ward.position).addScaledVector(ward.velocity, 1.5).add(enemy.escortOffset);
  else {
    const dx = enemy.waypoint.x - enemy.position.x;
    const dz = enemy.waypoint.z - enemy.position.z;
    if (Math.hypot(dx, dz) < (space ? 200 : 420)) pickWaypoint(enemy);
  }
  desired.subVectors(enemy.waypoint, enemy.position).normalize();
  order.pull = 0.55;
  if (!space && enemy.low) {
    desired.y = 0;
    terrainOptions.hug = enemy.traits.height;
    order.pull = 0.85;
    terrainOptions.low = 0.0032;
    terrainOptions.clear = enemy.traits.height * 0.6;
    terrainOptions.swerve = 0.35;
  }
  if (ward && enemy.position.distanceTo(enemy.waypoint) > 900) order.boosting = true;
}

function flyStrike(enemy, distance, space) {
  const target = enemy.target;
  const t = game.time;
  if (space) {
    desired.copy(toTarget);
    order.boosting = distance > 3000;
    order.throttle = distance < 1600 ? 0.9 : 1;
    return;
  }
  const level = Math.hypot(target.position.x - enemy.position.x, target.position.z - enemy.position.z);
  if (level > 2300) {
    desired.set(target.position.x - enemy.position.x, 0, target.position.z - enemy.position.z).normalize();
    const height = enemy.low ? enemy.traits.height : 420;
    terrainOptions.hug = height;
    order.boosting = level > 4200;
    terrainOptions.low = enemy.low ? 0.0014 : 0;
    terrainOptions.clear = Math.min(height * 0.6, 160);
    terrainOptions.swerve = 0.5;
    return;
  }
  const height = enemy.position.y - target.position.y;
  if (level > 1500 && height < 330) {
    desired.copy(toTarget).setY(0).normalize();
    desired.y = 0.34;
  } else {
    aim.copy(target.position).sub(enemy.position).normalize();
    desired.copy(aim);
    terrainOptions.clear = 34;
  }
  order.throttle = 0.9;
  if (enemy.lastHit > t - 1) desired.addScaledVector(right, Math.sin(t * 3 + enemy.seed) * 0.12);
}

function flyPursuit(enemy, distance, space) {
  const target = enemy.target;
  const t = game.time;
  const tr = enemy.traits;
  const tv = target.velocity;
  const ts = tv.length();
  const heavyTarget = target.role === 'heavy';
  const closing = relative.subVectors(enemy.velocity, tv).dot(toTarget);
  const nose = clamp(forward.dot(toTarget), -1, 1);
  const aspect = target.forward ? target.forward.dot(toTarget) : 1;
  const gunSpeed = enemy.fit.gun.speed * AI_BOLT_SCALE;

  if (enemy.tactic === 'highYoyo' || enemy.tactic === 'lowYoyo') {
    if (t > enemy.tacticUntil || distance > 1700) enemy.tactic = 'pursue';
    else if (enemy.tactic === 'highYoyo') {
      desired.copy(toTarget).addScaledVector(tv, -0.0018);
      desired.y += 0.75 * (1 - (t - enemy.tacticAt) / (enemy.tacticUntil - enemy.tacticAt)) - 0.1;
      order.throttle = 0.8;
      return;
    } else {
      desired.copy(target.position).addScaledVector(tv, 1.1).sub(enemy.position).normalize();
      desired.y -= 0.42;
      order.boosting = true;
      return;
    }
  }

  if (!space && !heavyTarget && chaseLow(enemy, distance)) {
    enemy.chasing = true;
    return;
  }
  enemy.chasing = distance < CHASE_REACH && aspect > 0 && nose > 0.3;
  const near = (heavyTarget ? tr.breakRange + 80 : tr.breakRange) * (aspect > 0.5 && !heavyTarget ? 0.5 : 1);
  if (distance < near && (closing > 55 || aspect < 0) && nose > 0) {
    setTactic(enemy, 'extend', rand(1.4, 2.6), -sideOf(enemy, target.position));
    enemy.mode = 'evade';
    enemy.modeUntil = enemy.tacticUntil;
    return;
  }
  if (t > enemy.nextPlan) {
    enemy.nextPlan = t + rand(0.7, 1.5);
    const wise = Math.random() < 0.25 + 0.65 * tr.skill;
    const room = space ? 1e4 : enemy.guide.clearance;
    if (distance < 750 && nose < -0.25) {
      const roll = Math.random();
      if (roll < 0.5 - 0.38 * tr.grit) {
        setTactic(enemy, 'extend', rand(2, 3.6), -sideOf(enemy, target.position));
        enemy.mode = 'evade';
        enemy.modeUntil = enemy.tacticUntil;
        return;
      }
      if (roll < 0.62 && distance < 330 && !heavyTarget) {
        setTactic(enemy, 'scissors', rand(2.5, 4.5), sideOf(enemy, target.position));
        enemy.mode = 'evade';
        enemy.modeUntil = enemy.tacticUntil;
        return;
      }
    } else if (wise && !heavyTarget && distance < 1100 && aspect > 0 && nose < 0.88 && closing > 12) {
      setTactic(enemy, 'highYoyo', rand(1.6, 2.6));
    } else if (wise && !heavyTarget && distance > 450 && distance < 1500 && aspect > 0.2 && nose < 0.9 && enemy.speed < ts + 8 && room > 650) {
      setTactic(enemy, 'lowYoyo', rand(1.8, 2.8));
    }
  }

  const time = distance < 1500 * tr.range ? distance / gunSpeed : Math.min((distance / Math.max(enemy.speed, 60)) * 0.5, 4);
  desired.copy(target.position).addScaledVector(tv, time);
  if (!enemy.targetVisible) desired.copy(enemy.seenPosition).addScaledVector(tv, 0.8);
  desired.sub(enemy.position).normalize();
  if (aspect < -0.6 && distance < 900 && closing > 140) {
    right.set(-1, 0, 0).applyQuaternion(enemy.quaternion);
    desired.addScaledVector(right, (enemy.id % 2 ? 1 : -1) * clamp(60 / distance, 0, 0.35) * (distance < 480 ? 1 : 0));
  }
  if (!space && !heavyTarget && enemy.low && distance > (heightOver(target) < LOW_LINE ? 560 : 1100)) {
    terrainOptions.hug = 140;
    terrainOptions.low = 0.003;
    terrainOptions.clear = 60;
    terrainOptions.swerve = 0.35;
  }
  if (distance > (heavyTarget ? 2400 : 620) || (enemy.speed < ts - 5 && distance > 220)) order.boosting = nose > 0.2 || distance > 1200;
  else if (distance < 420 && aspect > 0.4 && closing > 14) order.throttle = clamp(0.55 + distance / 1400, 0.55, 0.85);
}

function jink(enemy, space) {
  const t = game.time;
  const foe = enemy.foe && enemy.foe.position ? enemy.foe : null;
  if (!foe) return;
  const d = foe.position.distanceTo(enemy.position);
  if (d > 900) return;
  if (t > enemy.jinkAt) {
    enemy.jinkAt = t + rand(0.45, 1.15);
    enemy.jinkSide = Math.random() < 0.74 ? -enemy.jinkSide : enemy.jinkSide;
    enemy.jinkLift = rand(-0.5, 1);
  }
  const room = space ? 1 : clamp((enemy.guide.clearance - 45) / 140, 0.25, 1);
  const force = enemy.traits.jink * (1.15 - 0.5 * clamp(d / 900, 0, 1));
  desired.addScaledVector(right, enemy.jinkSide * 0.62 * force);
  desired.y += enemy.jinkLift * 0.3 * force * room;
}

function chaseLow(enemy, distance) {
  const target = enemy.target;
  const floor = terrainHeight(target.position.x, target.position.z);
  if (floor < -1e8 || target.position.y - floor > 620 || distance > CHASE_REACH + 700 || distance < 120) return false;
  if (enemy.targetVisible && distance < 520 && enemy.guide.clearance > 60 && !enemy.guide.blocked) return false;
  const miss = followTrack(target, enemy.position, Math.max(enemy.speed, 90) * 1.25, goal);
  if (miss > TRACK_MISS) return false;
  desired.subVectors(goal, enemy.position);
  if (desired.lengthSq() < 100) return false;
  desired.normalize();
  terrainOptions.clear = 36;
  terrainOptions.low = 0;
  terrainOptions.swerve = 1.5;
  order.boosting = distance > 420 || enemy.speed < target.velocity.length() - 6;
  if (distance < 260) order.throttle = 0.7;
  return true;
}

function flyTactic(enemy, space, dt) {
  const t = game.time;
  const elapsed = t - enemy.tacticAt;
  const side = enemy.tacticSide;
  const foe = enemy.foe;
  order.boosting = true;
  if (enemy.tactic === 'break') {
    if (foe && foe.position) desired.subVectors(foe.position, enemy.position).normalize();
    else desired.copy(enemy.evade);
    const ahead = desired.dot(forward);
    if (ahead < -0.6) desired.addScaledVector(right, -side * 0.9);
    desired.y = clamp(desired.y * 0.4, -0.25, 0.25) - (space ? 0 : enemy.low ? clamp((enemy.guide.clearance - 160) / 900, 0.02, 0.5) : enemy.guide.clearance < 650 ? -0.2 : 0.02);
    order.boosting = elapsed > 0.8;
    return;
  }
  if (enemy.tactic === 'scissors') {
    const phase = Math.floor(elapsed / (1.25 + 0.35 * Math.sin(enemy.seed))) % 2 === 0 ? 1 : -1;
    desired.copy(forward).setY(0).normalize();
    goal.set(-desired.z, 0, desired.x).multiplyScalar(-side * phase * 1.5);
    desired.addScaledVector(goal, 1);
    desired.y = space ? forward.y * 0.5 : 0.05;
    order.boosting = false;
    order.throttle = 0.6;
    return;
  }
  if (enemy.tactic === 'barrel') {
    desired.copy(forward);
    if (elapsed < (Math.PI * 2) / (enemy.fit.roll * 0.62) + 0.3) {
      order.roll = side * enemy.fit.roll * 0.62;
      order.drift = 0.42;
    } else {
      enemy.tacticUntil = t;
    }
    order.boosting = false;
    return;
  }
  if (enemy.tactic === 'splitS') {
    if (up.y > -0.8 && forward.y > -0.45 && elapsed < 1.6) {
      desired.copy(forward);
      order.roll = side * enemy.fit.roll;
      order.drift = 0;
      order.boosting = false;
      return;
    }
    desired.copy(enemy.tacticHeading).negate();
    if (forward.dot(desired) < 0.1) desired.multiplyScalar(0.4).y = -1;
    else if (forward.dot(desired) > 0.93) enemy.tacticUntil = t;
    order.boosting = forward.y > -0.3;
    return;
  }
  if (enemy.tactic === 'climb') {
    desired.copy(enemy.tacticHeading);
    if (foe && foe.position) {
      away.subVectors(enemy.position, foe.position).setY(0);
      if (away.lengthSq() > 1) desired.addScaledVector(away.normalize(), 0.4);
    }
    goal.set(-desired.z, 0, desired.x);
    desired.addScaledVector(goal, Math.sin(elapsed * 1.7 + enemy.seed) * 0.5).normalize();
    desired.y = enemy.speed > enemy.fit.speed * 0.72 ? 0.55 : 0.15;
    jink(enemy, space);
    return;
  }
  if (enemy.tactic === 'lowrun') {
    desired.copy(enemy.tacticHeading);
    if (foe && foe.position) {
      away.subVectors(enemy.position, foe.position).setY(0);
      if (away.lengthSq() > 1) desired.addScaledVector(away.normalize(), 0.5);
      if (elapsed > 1) enemy.tacticHeading.lerp(goal.copy(forward).setY(0).normalize(), Math.min(1, dt * 0.7)).normalize();
    }
    desired.normalize();
    jink(enemy, space);
    desired.normalize();
    terrainOptions.hug = Math.min(enemy.traits.height, 120);
    terrainOptions.low = 0.0075;
    terrainOptions.clear = 50;
    terrainOptions.swerve = 0.12;
    return;
  }
  desired.copy(enemy.tacticHeading);
  if (foe && foe.position) {
    away.subVectors(enemy.position, foe.position).setY(0);
    if (away.lengthSq() > 1) desired.addScaledVector(away.normalize(), 0.35);
  } else if (enemy.target) {
    desired.addScaledVector(goal.set(-desired.z, 0, desired.x), enemy.tacticSide * 0.4);
    if (space && enemy.target.kind === 'turret') desired.addScaledVector(enemy.target.normal, 0.8);
    if (!space && enemy.target.kind === 'turret') terrainOptions.hug = 120;
  }
  if (space) desired.y += enemy.evade.y * 0.4;
  else if (enemy.low && enemy.guide.clearance > 500) desired.y -= 0.2;
  else if (!enemy.low && enemy.guide.clearance < 600) desired.y += 0.25;
  desired.addScaledVector(right, Math.sin(t * 1.6 + enemy.seed) * 0.22);
  jink(enemy, space);
}

function separate(enemy) {
  const list = game.enemies;
  for (let i = -1; i < list.length; i++) {
    const o = i < 0 ? game.player : list[i];
    if (o === enemy || !o.alive || o.dead) continue;
    relative.subVectors(o.position, enemy.position);
    const d2 = relative.lengthSq();
    const reach = 420 + o.hitRadius * 2;
    if (d2 > reach * reach) continue;
    away.subVectors(o.velocity, enemy.velocity);
    const vv = away.lengthSq();
    const time = vv > 1 ? clamp(-relative.dot(away) / vv, 0, 1.6) : 0;
    relative.addScaledVector(away, time);
    const miss = relative.length();
    const safe = 24 + o.hitRadius + enemy.hitRadius;
    if (miss >= safe) continue;
    if (miss < 1) relative.copy(right);
    else relative.divideScalar(miss);
    desired.addScaledVector(relative, -((safe - miss) / safe) * (1.5 - time * 0.6));
  }
}

function updateHeavy(enemy, dt) {
  const t = game.time;
  const target = enemyCapital(enemy.team);
  if (!target || target.destroyed) {
    desired.copy(enemy.velocity);
    steerHeavy(enemy, dt, enemy.traits.turn);
    return;
  }
  forward.set(0, 0, 1).applyQuaternion(enemy.quaternion);
  if (enemy.bombState === 'approach') {
    goal.copy(target.weakPoint);
    goal.y += 420 * FLEET.scale;
    goal.z -= target.facing.z * 250 * FLEET.scale;
    desired.subVectors(goal, enemy.position);
    if (enemy.position.distanceTo(target.weakPoint) < 1250) {
      fireBomb(origin.copy(enemy.position).addScaledVector(UP, -12), enemy.velocity, enemy.team);
      enemy.bombState = 'egress';
      enemy.bombAt = t;
    }
  } else {
    desired.copy(forward);
    desired.y += 0.6;
    if (t - enemy.bombAt > 9) {
      enemy.alive = false;
      enemy.respawnAt = t + FLEET.bomberRearm;
      return;
    }
  }
  desired.normalize();
  right.set(-1, 0, 0).applyQuaternion(enemy.quaternion);
  desired.addScaledVector(right, Math.sin(t * enemy.traits.weaveFreq + enemy.seed) * enemy.traits.weave);
  capitalAvoidance(enemy.position, enemy.velocity, desired, 3, 220);
  const slow = isDisabled(enemy) ? 0.3 : 1;
  steerHeavy(enemy, dt, enemy.traits.turn * slow);
}

function rollOut(enemy, dt) {
  enemy.speed += TAKEOFF_ACCEL * dt;
  enemy.boost = 1;
  enemy.velocity.copy(enemy.forward).setY(0).normalize().multiplyScalar(enemy.speed);
  enemy.position.addScaledVector(enemy.velocity, dt);
  const lift = Math.max(0, enemy.speed - TAKEOFF_SPEED * 0.85);
  enemy.position.y = terrainHeight(enemy.position.x, enemy.position.z) + 3.2 + lift * 0.12;
  visualFrame(enemy, enemy.hitQuat);
  if (enemy.speed >= TAKEOFF_SPEED) {
    enemy.takeoff = false;
    enemy.airborneAt = game.time;
    enemy.nextThink = game.time + 2.5;
    enemy.waypoint.copy(enemy.position).addScaledVector(enemy.forward, 2200);
    enemy.waypoint.y += 500;
  }
}

function fireGuns(enemy, distance, big, gunSpeed, loose = 1) {
  const t = game.time;
  const tr = enemy.traits;
  const muzzles = enemy.spec ? enemy.spec.muzzles : null;
  if (muzzles && muzzles.length) {
    enemy.gun = (enemy.gun + 1) % muzzles.length;
    origin.copy(muzzles[enemy.gun]).applyQuaternion(enemy.hitQuat).add(enemy.position);
  } else {
    origin.copy(enemy.position);
  }
  const pulling = enemy.target.kind === 'player' ? clamp(((enemy.target.gLoad || 1) - 1) / 8, 0, 1) : clamp((enemy.target.load || 0) + 0.2, 0, 1);
  const wide = loose * tr.accuracy * (big ? (game.mode === 'assault' ? 4.2 : 1) : 0.8 + 1.7 * pulling);
  aim.copy(enemy.target.position).addScaledVector(enemy.target.velocity, distance / gunSpeed);
  aim.x += (Math.random() - 0.5) * wide;
  aim.y += (Math.random() - 0.5) * wide;
  aim.z += (Math.random() - 0.5) * wide;
  shot.subVectors(aim, origin).normalize();
  const pool = game.mode === 'ffa' ? enemyBolts : teamPool(enemy.team);
  fireBolt(pool, origin, shot, gunSpeed, 3, enemy.id, enemy.fit.gun.damage, enemy.fit.gun.size, enemy.team);
  playLaser(true, origin, enemy.fit.gun.size, enemy.fit.gun.id);
  if (enemy.burstLeft > 0) {
    enemy.burstLeft -= 1;
    enemy.nextShot = t + tr.gap;
  } else {
    enemy.burstLeft = tr.burst - 1 + (big ? 2 : 0);
    enemy.nextShot = t + tr.cooldown * rand(0.7, 1.3) * (big ? 0.55 : enemy.chasing ? 0.62 : 1);
  }
}

function useWeapons(enemy, dt, distance, big) {
  const t = game.time;
  const target = enemy.target;
  const ready = target && enemy.targetVisible && (!enemy.maneuver || MANEUVERS[enemy.maneuver].shoot) && !order.roll;
  const nose = ready ? enemy.forward.dot(toTarget) : -1;
  const hunting = enemy.mode === 'hunt';
  const tracking = ready && hunting && enemy.ammo && enemy.ammo.missiles > 0 && distance > 350 && distance < Math.min(big ? 1900 : 2100, enemy.fit.missile.range) && nose > 0.95;
  enemy.lockTime = tracking ? enemy.lockTime + dt : 0;
  if (enemy.lockTime > lockTimeFor(enemy, target) * (1.35 - 0.4 * enemy.traits.skill) && t > enemy.nextMissile) {
    const fired = fireEnemyMissile(enemy, target);
    enemy.nextMissile = t + (fired ? rand(16, 32) : rand(2, 4));
    enemy.lockTime = 0;
  }
  if (ready && hunting && t > enemy.nextShot && distance < (big ? 1450 : 1000) * enemy.traits.range) {
    const gunSpeed = enemy.fit.gun.speed * AI_BOLT_SCALE;
    aim.copy(target.position).addScaledVector(target.velocity, distance / gunSpeed).sub(enemy.position).normalize();
    const onLead = enemy.forward.dot(aim);
    const press = !big && enemy.chasing && distance < 900 && onLead > 0.955;
    if (onLead > (big ? 0.988 : 0.982) || press) {
      if (friendInLine(enemy.team, enemy.id, enemy.position, aim, distance + 160)) enemy.nextShot = t + 0.2;
      else if (consumeGun(enemy)) fireGuns(enemy, distance, big, gunSpeed, press && onLead < 0.982 ? 1.7 : 1);
    }
  }
  if (t > enemy.nextAux) {
    enemy.nextAux = t + 1;
    const aux = enemy.fit.aux.id;
    if (auxUseful(enemy) && triggerAux(enemy)) enemy.nextAux = t + (aux === 'rockets' ? rand(3, 7) : rand(8, 15));
    else if (aux === 'jammer' && enemy.mode === 'evade' && Math.random() < 0.3 && triggerAux(enemy)) enemy.nextAux = t + rand(16, 28);
  }
}

function leash(enemy, space, dt) {
  if (space) {
    if (FLEET.bounds.containsPoint(enemy.position)) return false;
    desired.copy(enemy.position).multiplyScalar(-1).normalize();
    order.boosting = false;
    flyJet(enemy, desired, dt, order);
    visualFrame(enemy, enemy.hitQuat);
    return true;
  }
  const far = Math.hypot(enemy.position.x - arena.center.x, enemy.position.z - arena.center.z);
  if (game.mode === 'ffa') {
    if (far <= ARENA.limit) return false;
    spawnEnemy(enemy);
    return true;
  }
  if (far > BASE_REACH + 2600 && enemy.mode !== 'evade') {
    enemy.target = null;
    enemy.mode = 'wander';
    if (Math.hypot(enemy.waypoint.x - arena.center.x, enemy.waypoint.z - arena.center.z) > BASE_REACH) pickWaypoint(enemy);
  }
  return false;
}

export function updateEnemy(enemy, dt) {
  const t = game.time;
  if (!enemy.alive) {
    recordTrack(enemy, true);
    if (t >= enemy.respawnAt) spawnEnemy(enemy);
    return;
  }
  if (dt <= 0) return;
  if (t - enemy.lastHit > 5) enemy.health = Math.min(1, enemy.health + dt * (enemy.role === 'heavy' ? 0.005 : 0.01));
  if (enemy.fit.barrier && t - enemy.barrierAt > 6) enemy.barrier = Math.min(1, enemy.barrier + dt * 0.08);
  if (enemy.role === 'heavy') {
    updateHeavy(enemy, dt);
    return;
  }
  if (enemy.takeoff) {
    rollOut(enemy, dt);
    return;
  }
  recordTrack(enemy, false);

  const space = game.mode === 'fleet';
  const tr = enemy.traits;
  order.pull = 1;
  order.upright = false;
  order.space = space;
  order.disabled = isDisabled(enemy);
  order.roll = 0;
  order.drift = 0;
  order.boosting = false;
  order.throttle = 1;
  const settled = clamp((t - enemy.airborneAt) / 9, 0.12, 1);
  terrainOptions.clear = (150 - 40 * tr.skill) * settled;
  terrainOptions.low = 0;
  terrainOptions.swerve = 0.8;
  terrainOptions.hug = 0;
  if (leash(enemy, space, dt)) return;

  if (enemy.dutyChanged) {
    enemy.dutyChanged = false;
    enemy.target = null;
    enemy.targetVisible = false;
    if (enemy.mode === 'hunt') enemy.mode = 'wander';
    enemy.nextThink = t;
    pickWaypoint(enemy);
  }
  if (enemy.target && !targetAlive(enemy.target)) {
    enemy.target = null;
    enemy.targetVisible = false;
    if (enemy.mode === 'hunt') enemy.mode = 'wander';
  }
  if (!order.disabled) updateArsenal(enemy, dt);
  if (t >= enemy.nextThink && t >= enemy.blindUntil) think(enemy);

  forward.set(0, 0, 1).applyQuaternion(enemy.quaternion);
  right.set(-1, 0, 0).applyQuaternion(enemy.quaternion);
  up.set(0, 1, 0).applyQuaternion(enemy.quaternion);

  let distance = Infinity;
  if (enemy.target) {
    toTarget.subVectors(enemy.target.position, enemy.position);
    distance = toTarget.length();
    toTarget.divideScalar(Math.max(distance, 0.001));
  }
  const big = !!enemy.target && (enemy.target.kind === 'turret' || enemy.target.role === 'heavy');

  if (t >= enemy.nextSense && !order.disabled) sense(enemy, space);
  if (enemy.mode === 'evade') {
    const over = t > enemy.modeUntil || (enemy.tactic !== 'pursue' && t > enemy.tacticUntil);
    const tail = over && !space && enemy.low && enemy.tactic !== 'extend' && Math.random() < 0.8 ? pursuerOf(enemy) : null;
    if (tail) {
      setTactic(enemy, 'lowrun', rand(6, 12), sideOf(enemy, tail.position));
      enemy.foe = tail;
      enemy.modeUntil = enemy.tacticUntil;
    } else if (over) {
      enemy.mode = enemy.target ? 'hunt' : 'wander';
      enemy.tactic = 'pursue';
      enemy.foe = null;
      enemy.nextPlan = t + rand(0.3, 0.9);
    } else if (!DEFENSIVE[enemy.tactic]) {
      setTactic(enemy, 'break', Math.max(0.6, enemy.modeUntil - t));
      enemy.foe = missileAt(enemy);
    }
  }

  if (enemy.mode === 'hunt' && enemy.target) {
    if (enemy.target.kind === 'turret') {
      const reach = 300 + enemy.speed * 0.9;
      const level = Math.hypot(enemy.target.position.x - enemy.position.x, enemy.target.position.z - enemy.position.z);
      if (distance < reach || (level < 420 && enemy.position.y - enemy.target.position.y > 260)) {
        enemy.mode = 'evade';
        enemy.foe = null;
        enemy.evade.randomDirection();
        setTactic(enemy, 'extend', space ? rand(3.5, 6) : rand(11, 19));
        enemy.modeUntil = enemy.tacticUntil;
        flyTactic(enemy, space, dt);
      } else flyStrike(enemy, distance, space);
    } else flyPursuit(enemy, distance, space);
  }
  if (enemy.mode === 'evade') flyTactic(enemy, space, dt);
  else if (enemy.mode === 'wander') {
    enemy.chasing = false;
    flyWander(enemy, space);
  }

  if (enemy.maneuver) {
    if (MANEUVERS[enemy.maneuver].brake) {
      order.boosting = false;
      order.pull = 0.3;
    }
    runMove(enemy, dt);
  }
  if (order.disabled) {
    desired.copy(forward);
    desired.y -= 0.12;
    order.roll = 0;
    order.boosting = false;
  } else if (!order.roll && enemy.mode !== 'hunt') {
    desired.addScaledVector(right, Math.sin(t * tr.weaveFreq + enemy.seed) * tr.weave * 0.5);
  }
  separate(enemy);
  desired.normalize();

  if (space) {
    capitalAvoidance(enemy.position, enemy.velocity, desired, 2.5, 160);
    desired.normalize();
  } else {
    const p = enemy.position;
    if (p.y - terrainHeight(p.x, p.z) < 2) {
      crashCrater(p, enemy.velocity, enemy.cls.hitRadius / 7);
      destroyEnemy(enemy, null);
      return;
    }
    if (p.y > ALT_MAX) desired.y -= 0.6;
    if (guideOverTerrain(enemy, desired, t, terrainOptions)) {
      order.upright = true;
      order.pull = 1;
      if (enemy.guide.floor > 0.1 || enemy.guide.clearance < 260) order.roll = 0;
    }
    if (enemy.guide.clearance < 330 && enemy.tactic !== 'splitS') order.upright = true;
    if (enemy.guide.clearance < 220) order.roll = 0;
    desired.normalize();
  }
  flyJet(enemy, desired, dt, order);
  visualFrame(enemy, enemy.hitQuat);
  if (order.disabled) {
    enemy.lockTime = 0;
    return;
  }
  if (enemy.target) {
    toTarget.subVectors(enemy.target.position, enemy.position);
    distance = toTarget.length();
    toTarget.divideScalar(Math.max(distance, 0.001));
  }
  useWeapons(enemy, dt, distance, big);
}
