import * as THREE from 'three';
import { enemyBolts, fireBolt, teamPool } from './bolts.js';
import { enemyCapital, fireBomb, ownCapital } from './capitals.js';
import { dropCharge } from './charges.js';
import { SHIP_CLASSES } from './classes.js';
import { canSee } from './cloudField.js';
import { destroyEnemy, ENEMY_BOLT_SPEED, game } from './game.js';
import { capitalAvoidance } from './hull.js';
import { fireEnemyMissile } from './missiles.js';
import { ARENA, FLEET } from './modes.js';
import { playLaser } from './sfx.js';
import { terrainHeight } from './terrain.js';

const DEFAULT_AI = { evade: 1, weave: 1, breakRange: 1, range: 1 };
const ALT_MAX = 5600;
export const arena = { center: new THREE.Vector3(), ready: false };

const UP = new THREE.Vector3(0, 1, 0);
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
const matrix = new THREE.Matrix4();
const targetQuat = new THREE.Quaternion();

export function updateArena(dt) {
  const p = game.player;
  if (game.mode === 'fleet') return;
  if (!arena.ready) {
    arena.center.set(p.position.x, 0, p.position.z);
    arena.ready = true;
    return;
  }
  if (p.dead) return;
  const dx = p.position.x - arena.center.x;
  const dz = p.position.z - arena.center.z;
  const d = Math.hypot(dx, dz);
  if (d > ARENA.playerReach) {
    const k = ((d - ARENA.playerReach) / d) * Math.min(1, dt * 0.5);
    arena.center.x += dx * k;
    arena.center.z += dz * k;
  }
}

function rand(min, max) {
  return min + Math.random() * (max - min);
}

function randomTraits(cls, heavy) {
  if (heavy) {
    return { speed: rand(100, 115), turn: 0.75, accuracy: 0, burst: 0, cooldown: 99, weave: 0.1, weaveFreq: 0.4, breakRange: 0, sight: 0, jinkEvery: 99 };
  }
  const ai = cls.ai || DEFAULT_AI;
  const fast = cls.speed / 70;
  const rate = cls.fireInterval / 0.11;
  return {
    speed: rand(0.85, 1.25) * cls.speed * 1.25,
    turn: rand(0.75, 1.15) * cls.turn * 0.6,
    accuracy: rand(2.5, 8),
    burst: 1 + Math.floor(Math.random() * (rate < 0.8 ? 6 : 4)),
    cooldown: (rand(0.6, 2) * Math.min(1.4, rate)) / Math.max(0.8, fast * 0.9),
    weave: rand(0.08, 0.35) * ai.weave,
    weaveFreq: rand(0.3, 1.4),
    breakRange: rand(60, 180) * ai.breakRange,
    range: ai.range,
    evade: ai.evade,
    sight: game.mode === 'fleet' ? rand(2200, 3200) : rand(2400, 3800),
    jinkEvery: rand(1.5, 5),
  };
}

export function createEnemy(id, classId = 'fighter', spec = null, { team = 100 + id, role = 'fighter' } = {}) {
  const cls = SHIP_CLASSES[classId] || SHIP_CLASSES.fighter;
  const heavy = role === 'heavy';
  return {
    id,
    kind: 'ship',
    role,
    team,
    cls,
    spec,
    armor: heavy ? SHIP_CLASSES.gunship.armor * 10 : cls.armor,
    hitRadius: heavy ? 26 : cls.hitRadius,
    hit: spec ? spec.hit : null,
    hitQuat: new THREE.Quaternion(),
    alive: false,
    health: 1,
    lastHit: -10,
    respawnAt: heavy ? 20 + Math.random() * 10 : (game.mode === 'fleet' ? 0.5 : 1.5) + id * (game.mode === 'fleet' ? 0.25 : 0.7),
    position: new THREE.Vector3(),
    velocity: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    roll: 0,
    traits: randomTraits(cls, heavy),
    target: null,
    targetVisible: false,
    nextThink: 0,
    mode: 'wander',
    modeUntil: 0,
    bombState: 'approach',
    bombAt: 0,
    duty: null,
    dutyChanged: false,
    escortee: null,
    escortOffset: new THREE.Vector3(),
    evade: new THREE.Vector3(),
    waypoint: new THREE.Vector3(),
    jink: new THREE.Vector3(),
    jinkUntil: 0,
    nextJink: 0,
    nextShot: 0,
    nextCharge: 0,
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
      enemy.waypoint.add(away.randomDirection().multiplyScalar(rand(400, 800)));
      enemy.waypoint.addScaledVector(foe.facing, rand(200, 600));
      return;
    }
    if (enemy.duty === 'defend' && home) {
      enemy.waypoint.copy(home.position);
      enemy.waypoint.x += rand(-3200, 3200);
      enemy.waypoint.y += rand(-900, 1400);
      enemy.waypoint.addScaledVector(home.facing, rand(1300, 3000));
      return;
    }
    if (enemy.duty === 'escort' && home && foe) {
      enemy.waypoint.lerpVectors(home.position, foe.position, rand(0.25, 0.5));
      enemy.waypoint.x += rand(-2500, 2500);
      enemy.waypoint.y += rand(-900, 1200);
      return;
    }
    const enemyCap = foe;
    const bias = enemyCap ? enemyCap.position.z * rand(0.1, 0.7) : 0;
    enemy.waypoint.set(rand(-4500, 4500), rand(-1400, 1600), bias + rand(-2000, 2000));
    return;
  }
  let base = arena.center;
  let baseY = rand(1500, 3000);
  let reach = ARENA.radius;
  if (Math.random() < 0.65) {
    const other = game.enemies[Math.floor(Math.random() * game.enemies.length)];
    if (other && other !== enemy && other.alive) {
      base = other.position;
      baseY = other.position.y;
      reach = 700;
    }
  }
  const angle = Math.random() * Math.PI * 2;
  const distance = Math.sqrt(Math.random()) * reach;
  const wx = base.x + Math.cos(angle) * distance;
  const wz = base.z + Math.sin(angle) * distance;
  enemy.waypoint.set(wx, THREE.MathUtils.clamp(baseY + rand(-350, 350), terrainHeight(wx, wz) + 500, ALT_MAX), wz);
}

export function spawnEnemy(enemy) {
  if (game.mode === 'fleet') {
    const home = ownCapital(enemy.team);
    if (!home || home.destroyed) {
      enemy.respawnAt = game.time + 5;
      return;
    }
    enemy.position.copy(home.spawn);
    enemy.position.x += rand(-1200, 1200);
    enemy.position.y += rand(-100, 250);
    enemy.position.z += home.facing.z * rand(0, 300);
    desired.copy(home.facing);
    desired.x += rand(-0.3, 0.3);
  } else {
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
    enemy.position.set(sx, Math.min(Math.max(terrainHeight(sx, sz) + rand(500, 900), rand(1500, 2900)), ALT_MAX), sz);
    desired.set(arena.center.x - sx, 0, arena.center.z - sz).normalize();
    desired.x += rand(-0.6, 0.6);
    desired.z += rand(-0.6, 0.6);
  }
  faceDirection(enemy.quaternion, enemy.position, desired.normalize());
  enemy.traits = randomTraits(enemy.cls, enemy.role === 'heavy');
  enemy.nextCharge = game.time + rand(4, 8);
  enemy.alive = true;
  enemy.health = 1;
  enemy.lastHit = -10;
  enemy.mode = 'wander';
  enemy.bombState = 'approach';
  enemy.target = null;
  enemy.targetVisible = false;
  enemy.roll = 0;
  enemy.nextThink = game.time + rand(0.2, 1);
  enemy.nextShot = game.time + rand(1.5, 3.5);
  enemy.nextJink = game.time + rand(1, 3);
  enemy.speed = enemy.traits.speed;
  enemy.boost = 0;
  enemy.lockTime = 0;
  enemy.nextMissile = game.time + rand(8, 20);
  enemy.velocity.copy(desired).multiplyScalar(enemy.traits.speed);
  enemy.escortee = null;
  enemy.escortOffset.randomDirection().multiplyScalar(rand(140, 280));
  pickWaypoint(enemy);
}

function visitCandidates(self, visit) {
  const p = game.player;
  if (!p.dead && p.team !== self.team) visit(p);
  for (const e of game.enemies) if (e !== self && e.alive && e.team !== self.team) visit(e);
  for (const t of game.turrets) if (t.alive && t.team !== self.team) visit(t);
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

function dutyWeight(enemy, c, d, home) {
  const heavy = c.role === 'heavy';
  const turret = c.kind === 'turret';
  if (!enemy.duty) {
    const threat = heavy && home && c.position.distanceTo(home.position) < 4500;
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
    if (turret) return ward && c.position.distanceTo(ward.position) < 1500 ? 0.8 : -1;
    if (heavy) return 1.1;
    if (ward) return c.position.distanceTo(ward.position) < 1800 ? 0.35 : close ? 1 : 2.2;
    return 1;
  }
  if (turret) return -1;
  const homeDist = home ? c.position.distanceTo(home.position) : 0;
  if (heavy) return homeDist < 5500 ? 0.2 : 0.7;
  if (homeDist > 6500 && !close) return -1;
  return homeDist < 4000 ? 0.6 : 1.4;
}

function think(enemy) {
  const t = game.time;
  enemy.nextThink = t + rand(0.35, 0.9);
  if (enemy.duty === 'escort') pickEscortee(enemy);
  const home = game.mode === 'fleet' ? ownCapital(enemy.team) : null;
  const crowd = new Map();
  for (const e of game.enemies) if (e !== enemy && e.alive && e.target) crowd.set(e.target, (crowd.get(e.target) || 0) + 1);
  let best = null;
  let bestScore = Infinity;
  visitCandidates(enemy, (c) => {
    const d = enemy.position.distanceTo(c.position);
    let sight = c.kind === 'player' ? enemy.traits.sight * (0.55 + 0.75 * game.player.boost) : enemy.traits.sight;
    if (c.role === 'heavy') sight *= 1.6;
    if (enemy.duty === 'attack' && c.kind === 'turret') sight = 11000;
    if (enemy.duty === 'defend' && c.role === 'heavy') sight = 7000;
    if (d > sight) return;
    const weight = dutyWeight(enemy, c, d, home);
    if (weight < 0) return;
    const score = d * weight * rand(0.6, 1.4) * (c === enemy.target ? 0.6 : 1) * (1 + 0.45 * (crowd.get(c) || 0));
    if (score < bestScore && canSee(enemy.position, c.position)) {
      bestScore = score;
      best = c;
    }
  });
  enemy.target = best;
  enemy.targetVisible = !!best;
  if (enemy.mode !== 'evade') enemy.mode = best ? 'hunt' : 'wander';
}

function targetAlive(c) {
  return c.kind === 'player' ? !c.dead : c.alive;
}

const Z_AXIS = new THREE.Vector3(0, 0, 1);
const rollQuat = new THREE.Quaternion();

function syncHitFrame(enemy) {
  rollQuat.setFromAxisAngle(Z_AXIS, enemy.roll);
  enemy.hitQuat.copy(enemy.quaternion).multiply(rollQuat);
}

function steer(enemy, dt, turnRate) {
  desired.normalize();
  faceDirection(targetQuat, enemy.position, desired);
  enemy.quaternion.rotateTowards(targetQuat, turnRate * dt);
  forward.set(0, 0, 1).applyQuaternion(enemy.quaternion);
  right.set(-1, 0, 0).applyQuaternion(enemy.quaternion);
  enemy.roll = THREE.MathUtils.damp(enemy.roll, THREE.MathUtils.clamp(desired.dot(right) * 2.4, -1.2, 1.2), 3, dt);
  enemy.velocity.copy(forward).multiplyScalar(enemy.role === 'heavy' ? enemy.traits.speed : enemy.speed);
  enemy.position.addScaledVector(enemy.velocity, dt);
  syncHitFrame(enemy);
}

function updateHeavy(enemy, dt) {
  const t = game.time;
  const target = enemyCapital(enemy.team);
  if (!target || target.destroyed) {
    desired.copy(enemy.velocity);
    steer(enemy, dt, enemy.traits.turn);
    return;
  }
  forward.set(0, 0, 1).applyQuaternion(enemy.quaternion);
  if (enemy.bombState === 'approach') {
    goal.copy(target.weakPoint);
    goal.y += 420;
    goal.z -= target.facing.z * 250;
    desired.subVectors(goal, enemy.position);
    const toWeak = enemy.position.distanceTo(target.weakPoint);
    if (toWeak < 700) {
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
  steer(enemy, dt, enemy.traits.turn);
}

export function updateEnemy(enemy, dt) {
  const t = game.time;
  if (!enemy.alive) {
    if (t >= enemy.respawnAt) spawnEnemy(enemy);
    return;
  }
  if (dt <= 0) return;
  if (t - enemy.lastHit > 5) enemy.health = Math.min(1, enemy.health + dt * (enemy.role === 'heavy' ? 0.005 : 0.01));
  if (enemy.role === 'heavy') {
    updateHeavy(enemy, dt);
    return;
  }
  const tr = enemy.traits;

  if (game.mode === 'fleet') {
    if (!FLEET.bounds.containsPoint(enemy.position)) {
      desired.copy(enemy.position).multiplyScalar(-1).normalize();
      steer(enemy, dt, tr.turn);
      return;
    }
  } else if (Math.hypot(enemy.position.x - arena.center.x, enemy.position.z - arena.center.z) > ARENA.limit) {
    spawnEnemy(enemy);
    return;
  }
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
  if (t >= enemy.nextThink) think(enemy);

  forward.set(0, 0, 1).applyQuaternion(enemy.quaternion);
  right.set(-1, 0, 0).applyQuaternion(enemy.quaternion);
  up.set(0, 1, 0).applyQuaternion(enemy.quaternion);

  let distance = Infinity;
  if (enemy.target) {
    toTarget.subVectors(enemy.target.position, enemy.position);
    distance = toTarget.length();
    toTarget.divideScalar(Math.max(distance, 0.001));
    const breakRange = enemy.target.kind === 'turret' ? 330 : enemy.target.role === 'heavy' ? tr.breakRange + 80 : tr.breakRange;
    if (enemy.mode === 'hunt' && distance < breakRange) {
      enemy.mode = 'evade';
      enemy.evade.randomDirection();
      if (enemy.target.kind === 'turret') {
        enemy.modeUntil = t + rand(3.5, 6);
        enemy.evade.multiplyScalar(0.5).add(enemy.target.normal).addScaledVector(forward, 0.6).normalize();
      } else {
        enemy.modeUntil = t + rand(1.2, 3) * tr.evade;
        enemy.evade.y = Math.abs(enemy.evade.y) * 0.4;
        enemy.evade.addScaledVector(forward, 0.8).normalize();
      }
    }
  }
  if (enemy.mode === 'evade' && t > enemy.modeUntil) enemy.mode = enemy.target ? 'hunt' : 'wander';

  if (enemy.mode === 'hunt' && enemy.target) {
    desired.copy(enemy.target.position).addScaledVector(enemy.target.velocity, (distance / ENEMY_BOLT_SPEED) * 0.7).sub(enemy.position).normalize();
  } else if (enemy.mode === 'evade') {
    desired.copy(enemy.evade);
  } else {
    const ward = enemy.duty === 'escort' && enemy.escortee && enemy.escortee.alive ? enemy.escortee : null;
    if (ward) enemy.waypoint.copy(ward.position).addScaledVector(ward.velocity, 1.5).add(enemy.escortOffset);
    else if (enemy.position.distanceTo(enemy.waypoint) < 150) pickWaypoint(enemy);
    desired.subVectors(enemy.waypoint, enemy.position).normalize();
  }

  const wantBoost = enemy.mode === 'evade' ? 1 : enemy.mode === 'hunt' && distance > (enemy.target && (enemy.target.role === 'heavy' || enemy.target.kind === 'turret') ? 2400 : 1100) ? 0.7 : 0;
  enemy.boost = THREE.MathUtils.damp(enemy.boost, wantBoost, 2, dt);
  enemy.speed = THREE.MathUtils.damp(enemy.speed, THREE.MathUtils.lerp(tr.speed, game.mode === 'fleet' ? tr.speed : Math.max(tr.speed, enemy.cls.boost * 0.82), enemy.boost), 1.5, dt);

  const bigTarget = enemy.mode === 'hunt' && enemy.target && (enemy.target.kind === 'turret' || enemy.target.role === 'heavy');
  const steady = bigTarget && distance < 1600;
  const wobble = steady ? 0.15 : 1;
  desired.addScaledVector(right, Math.sin(t * tr.weaveFreq + enemy.seed) * tr.weave * wobble);
  desired.addScaledVector(up, Math.cos(t * tr.weaveFreq * 0.8 + enemy.seed * 1.7) * tr.weave * 0.6 * wobble);

  if (steady) {
    enemy.jinkUntil = 0;
  } else if (t >= enemy.nextJink) {
    enemy.nextJink = t + tr.jinkEvery * rand(0.6, 1.4);
    enemy.jinkUntil = t + rand(0.4, 1.1);
    enemy.jink.randomDirection().multiplyScalar(rand(0.4, 0.9));
  }
  if (t < enemy.jinkUntil) desired.add(enemy.jink);

  const p = game.player;
  if (!p.dead) {
    const d = enemy.position.distanceTo(p.position);
    if (d < 45) desired.add(away.subVectors(enemy.position, p.position).normalize().multiplyScalar((45 - d) / 15));
  }
  for (const other of game.enemies) {
    if (other === enemy || !other.alive) continue;
    const d = enemy.position.distanceTo(other.position);
    const min = 45 + other.hitRadius;
    if (d < min) desired.add(away.subVectors(enemy.position, other.position).normalize().multiplyScalar((min - d) / 15));
  }

  if (game.mode === 'fleet') {
    capitalAvoidance(enemy.position, enemy.velocity, desired, 2.5, 160);
  } else {
    const ep = enemy.position;
    const ground = Math.max(terrainHeight(ep.x, ep.z), terrainHeight(ep.x + enemy.velocity.x * 2.5, ep.z + enemy.velocity.z * 2.5));
    const clearance = ep.y - ground;
    if (clearance < 2) {
      destroyEnemy(enemy, null);
      return;
    }
    if (clearance < 450) desired.y += Math.min((450 - clearance) / 140, 3);
    if (ep.y > ALT_MAX) desired.y -= 0.6;
  }
  steer(enemy, dt, tr.turn);

  const tracking = enemy.mode === 'hunt' && enemy.targetVisible && enemy.cls.special === 'missile' && distance > 350 && distance < 1500 && forward.dot(toTarget) > 0.95;
  enemy.lockTime = tracking ? enemy.lockTime + dt : 0;
  if (enemy.lockTime > 2 && t > enemy.nextMissile) {
    const fired = fireEnemyMissile(enemy, enemy.target);
    enemy.nextMissile = t + (fired ? rand(16, 32) : rand(2, 4));
    enemy.lockTime = 0;
  }

  if (
    enemy.mode === 'hunt' &&
    enemy.target &&
    enemy.targetVisible &&
    distance < (bigTarget ? 1500 : 1000) * tr.range &&
    forward.dot(toTarget) > (bigTarget ? 0.94 : 0.965) &&
    t > enemy.nextShot
  ) {
    const muzzles = enemy.spec ? enemy.spec.muzzles : null;
    if (muzzles && muzzles.length) {
      enemy.gun = (enemy.gun + 1) % muzzles.length;
      origin.copy(muzzles[enemy.gun]).applyQuaternion(enemy.quaternion).add(enemy.position);
    } else {
      origin.copy(enemy.position);
    }
    aim.copy(enemy.target.position).addScaledVector(enemy.target.velocity, distance / ENEMY_BOLT_SPEED);
    aim.x += (Math.random() - 0.5) * tr.accuracy;
    aim.y += (Math.random() - 0.5) * tr.accuracy;
    aim.z += (Math.random() - 0.5) * tr.accuracy;
    shot.subVectors(aim, origin).normalize();
    const pool = game.mode === 'fleet' ? teamPool(enemy.team) : enemyBolts;
    fireBolt(pool, origin, shot, ENEMY_BOLT_SPEED, 4, enemy.id, enemy.cls.laserDamage, enemy.cls.boltSize, enemy.team);
    playLaser(true, origin, enemy.cls.boltSize);
    if (enemy.burstLeft > 0) {
      enemy.burstLeft -= 1;
      enemy.nextShot = t + 0.16;
    } else {
      enemy.burstLeft = tr.burst - 1 + (bigTarget ? 2 : 0);
      enemy.nextShot = t + tr.cooldown * rand(0.7, 1.3) * (bigTarget ? 0.5 : 1);
    }
  }

  if (enemy.cls.special === 'charge' && enemy.target && distance < 320 && forward.dot(toTarget) < -0.2 && t > enemy.nextCharge) {
    enemy.nextCharge = t + rand(6, 10);
    const drop = enemy.spec ? enemy.spec.drop : null;
    origin.copy(drop || desired.set(0, -1, -1)).applyQuaternion(enemy.quaternion).add(enemy.position);
    dropCharge(origin, enemy.velocity, enemy.id, enemy.team);
  }
}
