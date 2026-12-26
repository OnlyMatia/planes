import * as THREE from 'three';
import { spawnExplosion } from './explosions.js';
import { playExplosion, playHit } from './sfx.js';

export const PLAYER_BOLT_SPEED = 750;
export const ENEMY_BOLT_SPEED = 520;
export const RESPAWN_DELAY = 15;
export const TURRET_RESPAWN = 20;
export const PLAYER_RESPAWN = 4;
export const MISSILE_DAMAGE = 0.75;

export const game = {
  mode: 'ffa',
  time: 0,
  kills: 0,
  paused: true,
  result: null,
  resultAt: 0,
  onResult: null,
  input: { firing: false, missile: false, flare: false, zoom: false, dodge: false, look: { dx: 0, dy: 0 } },
  flareReadyAt: 0,
  missileReadyAt: 0,
  chargeReadyAt: 0,
  playerClass: 'fighter',
  player: {
    id: -1,
    kind: 'player',
    team: 0,
    alive: true,
    dead: false,
    respawnAt: 0,
    boost: 0,
    throttle: 0.5,
    zoom: 0,
    incoming: null,
    position: new THREE.Vector3(),
    quaternion: new THREE.Quaternion(),
    forward: new THREE.Vector3(0, 0, 1),
    aim: new THREE.Vector3(0, 0, 1),
    velocity: new THREE.Vector3(),
    shield: 1,
    lastHit: -10,
    armor: 1,
    hitRadius: 4.5,
    hit: null,
    hitQuat: new THREE.Quaternion(),
    drop: new THREE.Vector3(0, -1, -1),
  },
  enemies: [],
  turrets: [],
  capitals: [],
  hud: {},
};

export function resetGame(mode) {
  game.mode = mode;
  game.time = 0;
  game.kills = 0;
  game.result = null;
  game.resultAt = 0;
  game.missileReadyAt = 0;
  game.chargeReadyAt = 0;
  game.input.firing = false;
  game.input.missile = false;
  game.input.flare = false;
  game.input.dodge = false;
  game.input.zoom = false;
  game.flareReadyAt = 0;
  const p = game.player;
  p.alive = true;
  p.dead = false;
  p.shield = 1;
  p.lastHit = -10;
  p.boost = 0;
  p.throttle = 0.5;
  p.zoom = 0;
  p.incoming = null;
  p.velocity.set(0, 0, 0);
}

export function killPlayer() {
  const p = game.player;
  if (p.dead) return;
  p.dead = true;
  p.alive = false;
  p.shield = 0;
  p.respawnAt = game.time + PLAYER_RESPAWN;
  game.input.firing = false;
  spawnExplosion(p.position, 1.2);
  playExplosion(p.position, 1.2);
}

export function destroyEnemy(enemy, killer) {
  enemy.alive = false;
  enemy.health = 0;
  enemy.respawnAt = game.time + RESPAWN_DELAY;
  if (killer === -1) game.kills += 1;
  const size = enemy.role === 'heavy' ? 2.2 : 1;
  spawnExplosion(enemy.position, size);
  playExplosion(enemy.position, size);
}

export function damageEnemy(enemy, amount, attacker, point) {
  if (!enemy.alive) return;
  enemy.health -= amount;
  enemy.lastHit = game.time;
  if (enemy.health <= 0) {
    destroyEnemy(enemy, attacker);
    return;
  }
  spawnExplosion(point || enemy.position, amount > 0.3 ? 0.6 : 0.22);
  playHit(point || enemy.position);
}

export function hitPlayer(amount = 0.1) {
  const p = game.player;
  if (p.dead) return;
  p.shield = Math.max(0, p.shield - amount / p.armor);
  p.lastHit = game.time;
  if (p.shield <= 0) killPlayer();
}

export function damageTurret(turret, amount, attacker, point) {
  if (!turret.alive) return;
  turret.health -= amount / turret.armor;
  if (turret.health <= 0) {
    turret.alive = false;
    turret.respawnAt = game.time + TURRET_RESPAWN;
    spawnExplosion(turret.position, 1.6);
    playExplosion(turret.position, 1.4);
    return;
  }
  spawnExplosion(point || turret.position, 0.3);
  playHit(point || turret.position);
}

export function damageTarget(target, amount, attacker, point) {
  if (target.kind === 'player') hitPlayer(amount * 0.85);
  else if (target.kind === 'turret') damageTurret(target, amount, attacker, point);
  else damageEnemy(target, amount / target.armor, attacker, point);
}

export function setResult(result) {
  if (game.result) return;
  game.result = result;
  game.resultAt = game.time + 4;
}
