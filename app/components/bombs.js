import * as THREE from 'three';
import { air, tellAir } from './airState.js';
import { deny } from './arsenal.js';
import { enemyCapital, strikeCapital } from './capitals.js';
import { spawnExplosion } from './explosions.js';
import { award, damageTarget, game } from './game.js';
import { crater } from './groundHits.js';
import { insideCapital } from './hull.js';
import { playExplosion } from './sfx.js';
import { playBombRelease } from './sfxBase.js';
import { flashes } from './storm.js';
import { terrainHeight } from './terrain.js';

export const BOMB_SLOTS = 4;
export const BOMB_RELOAD = 6;
const GRAVITY = 13.5;
const STEP = 0.12;
const GLIDE = 34;
const SEEK = 260;
const RADIUS = 78;
const SPACE_REACH = 3400;
const SPACE_CONE = 0.94;
const SPACE_PUSH = 160;
const SPACE_TURN = 2.4;
const SPACE_LIFE = 14;
const clamp = THREE.MathUtils.clamp;

export const bombs = Array.from({ length: BOMB_SLOTS }, () => ({ active: false, age: 0, mark: null, position: new THREE.Vector3(), previous: new THREE.Vector3(), velocity: new THREE.Vector3() }));
export const sight = { active: false, ready: false, reload: 1, impact: null, onTarget: false, mark: null, show: false };
export const bombHooks = { surface: null, marks: null, hit: null };

const impactPoint = new THREE.Vector3();
const eye = new THREE.Vector3();
const heading = new THREE.Vector3();
const wish = new THREE.Vector3();
const axis = new THREE.Vector3();
let readyAt = 0;

export function clearBombs() {
  for (const b of bombs) b.active = false;
  readyAt = 0;
  sight.active = false;
  sight.impact = null;
  sight.onTarget = false;
  sight.mark = null;
  sight.show = false;
}

function surfaceAt(x, z) {
  const ground = terrainHeight(x, z);
  return bombHooks.surface ? bombHooks.surface(x, z, ground) : ground;
}

function fallTime(y, vy, ground) {
  const h = Math.max(0, y - ground);
  return (vy + Math.sqrt(vy * vy + 2 * GRAVITY * h)) / GRAVITY;
}

function nearestMark(x, z, reach) {
  let best = null;
  let bestD = reach;
  const consider = (position, bias = 1) => {
    const d = Math.hypot(position.x - x, position.z - z) * bias;
    if (d < bestD) {
      bestD = d;
      best = position;
    }
  };
  for (const tu of game.turrets) if (tu.alive && tu.team !== game.player.team) consider(tu.position);
  if (bombHooks.marks) bombHooks.marks(consider);
  return best;
}

function predict() {
  const p = game.player;
  let x = p.position.x;
  let y = p.position.y - 2;
  let z = p.position.z;
  const vx = p.velocity.x;
  let vy = p.velocity.y;
  const vz = p.velocity.z;
  for (let i = 0; i < 260; i++) {
    const nx = x + vx * STEP;
    const ny = y + vy * STEP - 0.5 * GRAVITY * STEP * STEP;
    const nz = z + vz * STEP;
    vy -= GRAVITY * STEP;
    const ground = surfaceAt(nx, nz);
    if (ny <= ground) {
      const before = y - surfaceAt(x, z);
      const k = clamp(before / Math.max(before + ground - ny, 1e-3), 0, 1);
      sight.time = i * STEP;
      return impactPoint.set(x + (nx - x) * k, surfaceAt(x + (nx - x) * k, z + (nz - z) * k), z + (nz - z) * k);
    }
    x = nx;
    y = ny;
    z = nz;
  }
  return null;
}

function reachOf(time) {
  return Math.min(SEEK, 30 + GLIDE * 0.32 * time * time);
}

function pickSpaceMark() {
  const p = game.player;
  let best = null;
  let bestScore = Infinity;
  const consider = (position, bias) => {
    eye.subVectors(position, p.position);
    const d = eye.length();
    const nose = eye.divideScalar(Math.max(d, 1)).dot(p.aim);
    if (d > SPACE_REACH || nose < SPACE_CONE) return;
    const score = (1 - nose) * 26 * bias + d / SPACE_REACH;
    if (score >= bestScore) return;
    bestScore = score;
    best = position;
  };
  const foe = enemyCapital(p.team);
  if (foe && !foe.destroyed) consider(foe.weakPoint, 0.8);
  for (const tu of game.turrets) if (tu.alive && tu.team !== p.team) consider(tu.position, 1);
  return best;
}

function flyBomb(b, dt) {
  const speed = b.velocity.length();
  heading.copy(b.velocity).divideScalar(Math.max(speed, 1));
  if (b.mark) {
    wish.subVectors(b.mark, b.position);
    const d = wish.length();
    if (d < Math.max(34, speed * dt * 1.2)) {
      b.position.copy(b.mark);
      explode(b);
      return;
    }
    wish.divideScalar(d);
    const angle = heading.angleTo(wish);
    if (angle > 1e-4) {
      axis.crossVectors(heading, wish);
      if (axis.lengthSq() > 1e-10) heading.applyAxisAngle(axis.normalize(), Math.min(angle, SPACE_TURN * dt));
    }
    b.velocity.copy(heading).multiplyScalar(speed);
  }
  b.position.addScaledVector(b.velocity, dt);
  if (insideCapital(b.position, 0)) explode(b);
  else if (b.age > SPACE_LIFE) b.active = false;
}

function release() {
  const b = bombs.find((x) => !x.active);
  if (!b) return false;
  const p = game.player;
  b.active = true;
  b.age = 0;
  b.mark = sight.mark;
  b.position.copy(p.position);
  b.position.y -= 2;
  b.previous.copy(b.position);
  b.velocity.copy(p.velocity);
  if (game.mode === 'fleet') b.velocity.addScaledVector(p.forward, SPACE_PUSH);
  readyAt = game.time + BOMB_RELOAD;
  playBombRelease();
  return true;
}

function hurtAround(position) {
  const p = game.player;
  const each = (target, own) => {
    const d = Math.max(0, target.position.distanceTo(position) - (target.hitRadius || 6) * 0.6);
    if (d > RADIUS) return;
    const near = 1 - d / RADIUS;
    damageTarget(target, own ? Math.min(0.5, near) : target.kind === 'turret' ? 3.2 * Math.max(1, target.armor * 0.32) * Math.sqrt(near) : 2.4 * near, -1, target.position);
  };
  if (!p.dead) each(p, true);
  for (const e of game.enemies) if (e.alive) each(e, false);
  for (const tu of game.turrets) if (tu.alive && tu.category !== 'bunker') each(tu, false);
}

function flash(position, power) {
  const f = flashes[2];
  f.color.setRGB(1, 0.5, 0.18);
  f.position.copy(position);
  f.intensity = Math.max(f.intensity, power);
}

export function showBlast(position) {
  spawnExplosion(position, 1.9);
  playExplosion(position, 3);
  flash(position, 7);
  crater(position, 27, 10);
}

export function countBlast(position, team = game.player.team) {
  if (game.mode === 'fleet') {
    const left = strikeCapital(position, team);
    if (left >= 0) award(left ? `Reactor hit: ${left} more to breach it` : 'Reactor breached', 2500);
  }
  if (bombHooks.hit) bombHooks.hit(position);
}

function explode(b) {
  b.active = false;
  showBlast(b.position);
  hurtAround(b.position);
  tellAir('blast', ...b.position.toArray().map(Math.round));
  if (!air.on || air.host) countBlast(b.position);
}

function steer(b, dt) {
  if (!b.mark) return;
  const time = Math.max(0.25, fallTime(b.position.y, b.velocity.y, b.mark.y));
  const ex = b.mark.x - (b.position.x + b.velocity.x * time);
  const ez = b.mark.z - (b.position.z + b.velocity.z * time);
  const miss = Math.hypot(ex, ez);
  if (miss < 0.5) return;
  const pull = Math.min(GLIDE, (2 * miss) / (time * time)) * dt;
  b.velocity.x += (ex / miss) * pull;
  b.velocity.z += (ez / miss) * pull;
}

function fall(dt) {
  for (const b of bombs) {
    if (!b.active) continue;
    b.age += dt;
    b.previous.copy(b.position);
    if (game.mode === 'fleet') {
      flyBomb(b, dt);
      continue;
    }
    steer(b, dt);
    b.position.addScaledVector(b.velocity, dt);
    b.position.y -= 0.5 * GRAVITY * dt * dt;
    b.velocity.y -= GRAVITY * dt;
    const ground = surfaceAt(b.position.x, b.position.z);
    if (b.position.y <= ground) {
      const before = b.previous.y - surfaceAt(b.previous.x, b.previous.z);
      const k = clamp(before / Math.max(before + ground - b.position.y, 1e-3), 0, 1);
      b.position.lerpVectors(b.previous, b.position, k);
      b.position.y = surfaceAt(b.position.x, b.position.z);
      explode(b);
    } else if (b.age > 40) b.active = false;
  }
}

export function updateBombs(dt) {
  const p = game.player;
  const input = game.input;
  sight.active = game.ready;
  if (!sight.active) {
    if (input.bomb) deny(p, 'aux');
    input.bomb = false;
    return;
  }
  if (dt <= 0) return;
  if (readyAt > game.time + BOMB_RELOAD + 1) readyAt = 0;
  const wait = readyAt - game.time;
  sight.ready = wait <= 0 && !p.dead;
  sight.reload = clamp(1 - wait / BOMB_RELOAD, 0, 1);
  if (game.mode === 'fleet') {
    sight.mark = p.dead ? null : pickSpaceMark();
    sight.impact = sight.mark;
  } else {
    sight.impact = p.dead ? null : predict();
    sight.mark = sight.impact ? nearestMark(sight.impact.x, sight.impact.z, reachOf(sight.time)) : null;
  }
  sight.onTarget = !!sight.mark;
  sight.show = !!sight.impact && (sight.onTarget || game.mission?.phase === 'bomb' || (p.forward.y < -0.1 && eye.copy(p.position).distanceTo(sight.impact) < 1500));
  if (input.bomb && !p.dead) {
    if (sight.ready) release();
    else deny(p, 'aux');
  }
  input.bomb = false;
  fall(dt);
}
