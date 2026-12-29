import * as THREE from 'three';
import { air, tellAir } from './airState.js';
import { fireBolt, friendInLine, teamPool } from './bolts.js';
import { spawnExplosion } from './explosions.js';
import { game, setResult } from './game.js';
import { FLEET } from './modes.js';
import { playExplosion, playLaser } from './sfx.js';
import { flashes } from './storm.js';
import { threatLevel } from './threat.js';

const TURRET_RANGE = 3800;
const TURRET_HEAD = 26;
const TURRET_MUZZLE = 54 * FLEET.turretScale;
const TURRET_BOLT_SPEED = 760;
const BOMB_SPEED = 260;
const BOMB_REACH = 48;
const CHIP = 0.34;
const toTarget = new THREE.Vector3();
const aim = new THREE.Vector3();
const muzzle = new THREE.Vector3();
const desired = new THREE.Vector3();
const axis = new THREE.Vector3();
const dir = new THREE.Vector3();

export const bombs = Array.from({ length: 8 }, () => ({
  active: false,
  team: 0,
  target: null,
  position: new THREE.Vector3(),
  velocity: new THREE.Vector3(),
}));

function rand(min, max) {
  return min + Math.random() * (max - min);
}

export function setupCapitals(models) {
  game.capitals = [];
  game.turrets = [];
  const threat = threatLevel();
  FLEET.capitals.forEach((def, ci) => {
    const { info, reactorMaterial, reactorBase } = models[ci];
    const team = air.side ? 1 - def.team : def.team;
    const offset = def.position;
    const capital = {
      team,
      design: def.design,
      position: offset.clone(),
      hits: 0,
      chip: 0,
      destroyed: false,
      destroyedAt: 0,
      nextBlast: 0,
      weakPoint: new THREE.Vector3(...info.weakPoint).add(offset),
      colliders: info.colliders.map((b) => b.clone().translate(offset)),
      spawn: new THREE.Vector3(...info.spawn).add(offset),
      facing: new THREE.Vector3(0, 0, def.team === 0 ? 1 : -1),
      reactorMaterial,
      reactorBase,
    };
    game.capitals.push(capital);
    info.turretMounts.forEach(([pos, normal]) => {
      const n = new THREE.Vector3(...normal);
      game.turrets.push({
        kind: 'turret',
        id: -100 - game.turrets.length,
        team,
        capital,
        mount: new THREE.Vector3(...pos).add(offset),
        normal: n,
        position: new THREE.Vector3(...pos).add(offset).addScaledVector(n, info.turretHeadY || TURRET_HEAD),
        velocity: new THREE.Vector3(),
        aim: n.clone(),
        alive: true,
        health: 1,
        armor: 2.8 + 4 * threat,
        power: 1 + 1.8 * threat,
        hitRadius: 24 * FLEET.turretScale,
        respawnAt: 0,
        nextShot: rand(1, 4),
        burstLeft: 0,
        target: null,
        nextThink: 0,
        playerCanSee: true,
      });
    });
  });
  for (const b of bombs) b.active = false;
}

export function enemyCapital(team) {
  return game.capitals.find((c) => c.team !== team) || null;
}

export function ownCapital(team) {
  return game.capitals.find((c) => c.team === team) || null;
}

export function fireBomb(from, velocity, team) {
  const target = enemyCapital(team);
  if (!target || target.destroyed) return;
  const b = bombs.find((x) => !x.active);
  if (!b) return;
  b.active = true;
  b.team = team;
  b.target = target;
  b.position.copy(from);
  b.velocity.copy(velocity).multiplyScalar(0.5);
  b.velocity.y -= 20;
  tellAir('drop', game.capitals.indexOf(target), ...from.toArray().map(Math.round), ...velocity.toArray().map(Math.round));
}

export function hitCapital(capital) {
  capital.hits += 1;
  spawnExplosion(capital.weakPoint, 7);
  playExplosion(capital.weakPoint, 3);
  const flash = flashes[2];
  flash.position.copy(capital.weakPoint);
  flash.intensity = 4;
  if (capital.hits >= FLEET.bombHitsToWin && !capital.destroyed) {
    capital.destroyed = true;
    capital.destroyedAt = game.time;
    for (const t of game.turrets) if (t.capital === capital) {
      t.alive = false;
      t.respawnAt = Infinity;
    }
    setResult(capital.team === 0 ? 'lose' : 'win');
  }
}

export function strikeCapital(position, team) {
  for (const c of game.capitals) {
    if (c.destroyed || c.team === team || position.distanceTo(c.weakPoint) > BOMB_REACH * 3.4) continue;
    c.chip += CHIP;
    if (c.chip < 1) return Math.ceil((1 - c.chip) / CHIP);
    c.chip = 0;
    hitCapital(c);
    return 0;
  }
  return -1;
}

function turretCandidates(turret, visit) {
  const p = game.player;
  if (!p.dead && p.team !== turret.team) visit(p);
  for (const e of game.enemies) if (e.alive && e.team !== turret.team) visit(e);
}

function updateTurret(turret, dt) {
  const t = game.time;
  if (!turret.alive) {
    if (t >= turret.respawnAt) {
      turret.alive = true;
      turret.health = 1;
      turret.nextShot = t + rand(1, 3);
    }
    return;
  }
  if (t >= turret.nextThink) {
    turret.nextThink = t + rand(0.4, 0.8);
    let best = null;
    let bestScore = Infinity;
    turretCandidates(turret, (c) => {
      toTarget.subVectors(c.position, turret.position);
      const d = toTarget.length();
      if (d > TURRET_RANGE) return;
      if (toTarget.divideScalar(d).dot(turret.normal) < -0.05) return;
      const score = d * (c.role === 'heavy' ? 0.8 : 1) * rand(0.8, 1.2);
      if (score < bestScore) {
        bestScore = score;
        best = c;
      }
    });
    turret.target = best;
  }
  const target = turret.target;
  if (!target || (target.kind === 'player' ? target.dead : !target.alive)) {
    turret.target = null;
    return;
  }
  const d = target.position.distanceTo(turret.position);
  aim.copy(target.position).addScaledVector(target.velocity, d / TURRET_BOLT_SPEED);
  desired.subVectors(aim, turret.position).normalize();
  const angle = turret.aim.angleTo(desired);
  if (angle > 1e-4) {
    axis.crossVectors(turret.aim, desired);
    if (axis.lengthSq() > 1e-10) turret.aim.applyAxisAngle(axis.normalize(), Math.min(angle, 1.6 * dt));
  }
  if (t >= turret.nextShot && turret.aim.dot(desired) > 0.985 && friendInLine(turret.team, turret.id, turret.position, turret.aim, d + 200)) turret.nextShot = t + 0.25;
  if (t >= turret.nextShot && turret.aim.dot(desired) > 0.985) {
    const spread = (8 + d * 0.012) * (target.role === 'heavy' ? 0.3 : 1);
    aim.x += (Math.random() - 0.5) * spread;
    aim.y += (Math.random() - 0.5) * spread;
    aim.z += (Math.random() - 0.5) * spread;
    muzzle.copy(turret.position).addScaledVector(turret.aim, TURRET_MUZZLE);
    dir.subVectors(aim, muzzle).normalize();
    fireBolt(teamPool(turret.team), muzzle, dir, TURRET_BOLT_SPEED, 5.5, turret.id, target.role === 'heavy' ? 0.18 : 0.09 * turret.power, 1.7, turret.team);
    if (Math.random() < 0.5) playLaser(true, muzzle);
    if (turret.burstLeft > 0) {
      turret.burstLeft -= 1;
      turret.nextShot = t + 0.14;
    } else {
      turret.burstLeft = 2;
      turret.nextShot = t + rand(0.7, 1.4);
    }
  }
}

function updateBomb(b, dt) {
  const target = b.target;
  if (!target || target.destroyed) {
    b.active = false;
    return;
  }
  toTarget.subVectors(target.weakPoint, b.position);
  const d = toTarget.length();
  if (d < BOMB_REACH) {
    b.active = false;
    if (!air.on || air.host) hitCapital(target);
    return;
  }
  dir.copy(b.velocity);
  const speed = Math.min(BOMB_SPEED, dir.length() + 160 * dt);
  dir.normalize();
  desired.copy(toTarget).divideScalar(d);
  const angle = dir.angleTo(desired);
  if (angle > 1e-4) {
    axis.crossVectors(dir, desired);
    if (axis.lengthSq() > 1e-10) dir.applyAxisAngle(axis.normalize(), Math.min(angle, 2.5 * dt));
  }
  b.velocity.copy(dir).multiplyScalar(speed);
  b.position.addScaledVector(b.velocity, dt);
}

export function updateCapitals(dt) {
  if (dt <= 0) return;
  const t = game.time;
  if (!air.on || air.host) for (const tu of game.turrets) updateTurret(tu, dt);
  for (const b of bombs) if (b.active) updateBomb(b, dt);
  for (const c of game.capitals) {
    const pulse = c.destroyed ? 0.15 : 0.75 + 0.25 * Math.sin(t * (3 + c.hits * 3)) - c.hits * 0.12;
    c.reactorMaterial.color.copy(c.reactorBase).multiplyScalar(Math.max(0.1, pulse));
    if (c.destroyed && t - c.destroyedAt < 6 && t >= c.nextBlast) {
      c.nextBlast = t + rand(0.08, 0.2);
      const box = c.colliders[Math.floor(Math.random() * c.colliders.length)];
      muzzle.set(rand(box.min.x, box.max.x), rand(box.min.y, box.max.y), rand(box.min.z, box.max.z));
      spawnExplosion(muzzle, rand(2.5, 6));
      if (Math.random() < 0.3) playExplosion(muzzle, 2);
    }
  }
}
