import * as THREE from 'three';
import { air, mine, myId, netId, tellAir } from './airState.js';
import { spawnExplosion } from './explosions.js';
import { REWARDS } from './loadout.js';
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
  onAward: null,
  onReady: null,
  onMap: null,
  ready: false,
  input: { firing: false, missile: false, flare: false, aux: false, zoom: false, maneuver: false, bomb: false, map: false, look: { dx: 0, dy: 0 } },
  flareReadyAt: 0,
  missileReadyAt: 0,
  playerClass: 'f35',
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
    fit: null,
    ammo: null,
    fuel: 1,
    energy: 1,
    maneuver: null,
    stalled: false,
    jamUntil: 0,
    empUntil: 0,
    barrier: 0,
    barrierAt: -10,
    gLoad: 1,
    rush: 0,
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
  awards: [],
  earned: 0,
  streak: 0,
  enemies: [],
  turrets: [],
  capitals: [],
  objectives: [],
  mission: null,
  waypoint: null,
  tracked: null,
  mapOpen: false,
  hud: {},
};

export function resetGame(mode) {
  game.mode = mode;
  game.time = 0;
  game.kills = 0;
  game.result = null;
  game.resultAt = 0;
  game.missileReadyAt = 0;
  game.input.firing = false;
  game.input.missile = false;
  game.input.flare = false;
  game.input.aux = false;
  game.awards.length = 0;
  game.earned = 0;
  game.streak = 0;
  game.input.maneuver = false;
  game.input.zoom = false;
  game.input.bomb = false;
  game.input.map = false;
  game.flareReadyAt = 0;
  game.objectives = [];
  game.mission = null;
  game.waypoint = null;
  game.tracked = null;
  game.mapOpen = false;
  const p = game.player;
  p.alive = true;
  p.dead = false;
  p.shield = 1;
  p.lastHit = -10;
  p.boost = 0;
  p.throttle = 0.5;
  p.zoom = 0;
  p.incoming = null;
  p.empUntil = 0;
  p.barrier = 0;
  p.barrierAt = -10;
  p.gLoad = 1;
  p.velocity.set(0, 0, 0);
}

export function award(text, coins, kill = false) {
  if (coins <= 0) return;
  if (air.payTo >= 0) {
    air.out.push(['pay', air.payTo, text, Math.round(coins)]);
    return;
  }
  const value = Math.round(coins);
  game.earned += value;
  game.awards.push({ text, coins: value, at: game.time });
  if (game.awards.length > 12) game.awards.shift();
  if (game.onAward) game.onAward(value, kill ? 1 : 0);
}

function streakBonus() {
  return Math.min(REWARDS.streakMax, 1 + Math.max(0, game.streak - 1) * REWARDS.streak);
}

export function killPlayer() {
  const p = game.player;
  if (p.dead) return;
  p.dead = true;
  p.alive = false;
  p.shield = 0;
  p.respawnAt = game.time + PLAYER_RESPAWN;
  game.streak = 0;
  if (air.on) {
    const by = game.time - (p.hurtAt ?? -10) < 6 && p.hurtBy >= 0 ? p.hurtBy : null;
    air.out.push(['down', myId(), by]);
    const pilot = by === null ? null : game.enemies[by];
    if (pilot?.pilot) game.awards.push({ text: `${pilot.callsign} shot you down`, coins: 0, at: game.time });
    p.hurtBy = null;
  }
  game.input.firing = false;
  spawnExplosion(p.position, 1.2);
  playExplosion(p.position, 1.2);
}

export function destroyEnemy(enemy, killer) {
  if (air.on && !air.applying) {
    if (enemy.pilot || !air.host) return;
    air.out.push(['down', enemy.id, netId(killer)]);
  }
  enemy.alive = false;
  enemy.health = 0;
  enemy.respawnAt = game.time + RESPAWN_DELAY;
  const friend = enemy.team === game.player.team;
  if (killer === -1 && friend) {
    game.streak = 0;
    game.awards.push({ text: `Friendly fire: that ${enemy.cls.name} was on your side`, coins: 0, at: game.time });
  } else if (killer === -1) {
    game.kills += 1;
    game.streak += 1;
    const heavy = enemy.role === 'heavy';
    const bonus = streakBonus();
    award(`${heavy ? 'Bomber' : enemy.pilot ? enemy.callsign : enemy.cls.name} destroyed${bonus > 1 ? ` · streak ×${bonus.toFixed(2)}` : ''}`, (heavy ? REWARDS.heavy : REWARDS.fighter) * bonus, true);
  }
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

export function downTurret(turret, attacker) {
  turret.alive = false;
  turret.health = 0;
  turret.respawnAt = game.time + TURRET_RESPAWN;
  tellAir('down', turret.id, netId(attacker));
  if (attacker === -1) award(turret.name ? `${turret.name} destroyed` : 'Turret destroyed', turret.reward || REWARDS.turret);
  spawnExplosion(turret.position, 1.6);
  playExplosion(turret.position, 1.4);
}

export function damageTurret(turret, amount, attacker, point) {
  if (!turret.alive) return;
  turret.health -= amount / turret.armor;
  turret.hitBy = attacker;
  if (turret.health <= 0) {
    downTurret(turret, attacker);
    return;
  }
  spawnExplosion(point || turret.position, 0.3);
  playHit(point || turret.position);
}

export function isDisabled(body) {
  return (body.empUntil || 0) > game.time;
}

function absorb(target, amount) {
  if (!(target.barrier > 0) || !target.fit?.barrier) return amount;
  const pool = target.barrier * target.fit.barrier;
  const taken = Math.min(pool, amount);
  target.barrier = (pool - taken) / target.fit.barrier;
  target.barrierAt = game.time;
  return amount - taken;
}

function decides(target, amount, attacker, point, homing) {
  const other = attacker !== null && attacker >= air.first;
  if (target.kind === 'player') return !other || homing;
  if (attacker === -1 && (target.pilot ? !homing : !air.host)) {
    air.out.push(['hit', target.id, Math.round(amount * 1e4) / 1e4]);
    spawnExplosion(point || target.position, amount > 0.3 ? 0.6 : 0.22);
    playHit(point || target.position);
    return false;
  }
  return !target.pilot && !other && mine(target.id);
}

export function damageTarget(target, amount, attacker, point, homing = false) {
  if ((target.phaseUntil || 0) > game.time) return;
  if (air.on && !air.trust && !decides(target, amount, attacker, point, homing)) return;
  if (air.on && target.kind === 'player') {
    target.hurtBy = attacker;
    target.hurtAt = game.time;
  }
  amount = absorb(target, amount);
  if (amount <= 0) return;
  if (target.kind === 'player') hitPlayer(amount * 0.85);
  else if (target.kind === 'turret') damageTurret(target, amount, attacker, point);
  else damageEnemy(target, amount / target.armor, attacker, point);
}

export function setResult(result) {
  if (game.result) return;
  if (air.on && !air.applying && air.mode !== 'race') {
    if (!air.host) return;
    air.out.push(['end', result === 'win' ? air.side : 1 - air.side]);
  }
  game.result = result;
  game.resultAt = game.time + 4;
  air.payTo = -1;
  award(result === 'win' ? 'Victory' : 'Battle finished', result === 'win' ? REWARDS.win : REWARDS.loss);
}
