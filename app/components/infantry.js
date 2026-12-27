import { BASE_HEADING, toWorld } from './baseLayout.js';
import { award, game, setResult } from './game.js';
import { CAMP, SECTORS } from './infantryLayout.js';
import { blockedAt, buildNav, findPath, floorAt, groundAt, nav } from './infantryNav.js';

export const ALLIES = 22;
export const FOES = 22;
export const MAX_SOLDIERS = 1 + ALLIES + FOES;
export const STAND = 1.78;
export const DUCK = 0.6;
export const TICKETS = 120;
export const TICKET_BONUS = 18;
export const RESPAWN = 5;

export const field = {
  active: false,
  soldiers: [],
  me: null,
  time: 0,
  sector: 0,
  progress: 0,
  attackers: 0,
  defenders: 0,
  contested: false,
  tickets: TICKETS,
  takenAt: -10,
  over: null,
  approach: [],
  shells: [],
  rockets: [],
  drops: [],
  strike: { readyAt: 0, at: -1, u: 0, v: 0, y: 0, du: 1, dv: 0, dropped: 0 },
  notice: { text: '', at: -10 },
  fx: { tracers: [], puffs: [], flashes: [] },
};

export const rand = (a, b) => a + Math.random() * (b - a);
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function place(u, y, v, out) {
  toWorld(u, v, out);
  out.y = y;
  return out;
}

export function heightOf(s) {
  return STAND - DUCK * s.crouch;
}

export function eyeOf(s) {
  return s.y + heightOf(s) - 0.15;
}

export function worldYaw(yaw) {
  return yaw + BASE_HEADING;
}

function createSoldier(id, team) {
  return {
    id, team, player: false, gun: 'rifle', alive: false, hp: 100, u: 0, v: 0, y: 0, vu: 0, vv: 0, vy: 0, yaw: 0, pitch: 0,
    crouch: 0, duck: false, stride: 0, aim: 0, recoil: 0, reload: 0, reloadAt: 0, throwing: 0, hurt: 0, fall: 1, fallSide: 1, seed: Math.random(),
    respawnAt: 0, diedAt: -100, rounds: 30, fireAt: 0, burst: 0, target: null, seenAt: -9, visible: false, spotted: 0, knownU: 0, knownV: 0,
    thinkAt: 0, path: [], step: 0, cover: null, state: 'idle', until: 0, peek: false, peekAt: 0, side: 0, grenadeAt: 0, lastHit: -10, stuck: 0, sprint: false, chased: 0, lookYaw: 0, hidden: false, shield: 0,
  };
}

export function sectorNow() {
  return SECTORS[Math.min(field.sector, SECTORS.length - 1)];
}

function planApproach() {
  const from = field.sector ? SECTORS[field.sector - 1] : CAMP;
  const to = sectorNow();
  findPath(from.u, from.v, to.u, to.v, field.approach);
  field.approach.unshift(from.u, from.v);
}

function clearSpot(u, v, spread, out) {
  for (let i = 0; i < 24; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * (spread + i * 0.5);
    out.u = u + Math.cos(a) * r;
    out.v = v + Math.sin(a) * r;
    if (blockedAt(out.u, out.v)) continue;
    let crowded = false;
    for (const s of field.soldiers) if (s.alive && (s.u - out.u) ** 2 + (s.v - out.v) ** 2 < 2.2) crowded = true;
    if (!crowded) return out;
  }
  out.u = u;
  out.v = v;
  return out;
}

const spot = { u: 0, v: 0 };

function threatened(u, v, reach) {
  for (const s of field.soldiers) if (s.alive && s.team === 1 && (s.u - u) ** 2 + (s.v - v) ** 2 < reach * reach) return true;
  return false;
}

function allySpawn(out) {
  const goal = sectorNow();
  const path = field.approach;
  const keep = goal.radius + 46;
  let u = path[0];
  let v = path[1];
  for (let i = 2; i < path.length; i += 2) {
    const n = Math.max(1, Math.ceil(Math.hypot(path[i] - path[i - 2], path[i + 1] - path[i - 1]) / 6));
    for (let k = 1; k <= n; k++) {
      const x = path[i - 2] + ((path[i] - path[i - 2]) * k) / n;
      const z = path[i - 1] + ((path[i + 1] - path[i - 1]) * k) / n;
      if (Math.hypot(x - goal.u, z - goal.v) < keep || threatened(x, z, 48)) return clearSpot(u, v, 9, out);
      u = x;
      v = z;
    }
  }
  return clearSpot(u, v, 9, out);
}

export function spawn(s, u, v, yaw) {
  s.alive = true;
  s.hp = 100;
  s.u = u;
  s.v = v;
  s.y = floorAt(u, v, groundAt(u, v) + 0.2);
  s.vu = 0;
  s.vv = 0;
  s.vy = 0;
  s.yaw = yaw;
  s.lookYaw = yaw;
  s.pitch = 0;
  s.crouch = 0;
  s.duck = false;
  s.fall = 0;
  s.hurt = 0;
  s.aim = 0;
  s.reload = 0;
  s.recoil = 0;
  s.throwing = 0;
  s.rounds = 30;
  s.target = null;
  s.visible = false;
  s.path.length = 0;
  s.step = 0;
  s.cover = null;
  s.state = 'idle';
  s.until = 0;
  s.stuck = 0;
  s.lastHit = -10;
  s.fireAt = field.time + rand(0.5, 1.2);
  s.grenadeAt = field.time + rand(9, 30);
  s.shield = field.time + 1.5;
}

export function freeCover(s) {
  if (s.cover && s.cover.taken === s.id) s.cover.taken = -1;
  s.cover = null;
}

function facing(from, to) {
  return Math.atan2(to.u - from.u, to.v - from.v);
}

export function respawn(s) {
  const goal = sectorNow();
  if (s.team === 0) allySpawn(spot);
  else clearSpot(goal.back.u, goal.back.v, 13, spot);
  spawn(s, spot.u, spot.v, facing(spot, goal));
}

export function startField() {
  if (!nav.ready) buildNav();
  for (const c of nav.covers) c.taken = -1;
  field.active = true;
  field.time = 0;
  field.sector = 0;
  field.progress = 0;
  field.attackers = 0;
  field.defenders = 0;
  field.contested = false;
  field.tickets = TICKETS;
  field.takenAt = -10;
  field.over = null;
  field.shells.length = 0;
  field.rockets.length = 0;
  field.drops.length = 0;
  field.strike.readyAt = 20;
  field.strike.at = -1;
  field.notice.text = '';
  field.notice.at = -10;
  for (const list of Object.values(field.fx)) list.length = 0;
  field.soldiers = Array.from({ length: MAX_SOLDIERS }, (_, i) => createSoldier(i, i <= ALLIES ? 0 : 1));
  field.me = field.soldiers[0];
  field.me.player = true;
  planApproach();
  const goal = SECTORS[0];
  field.soldiers.forEach((s, i) => {
    s.gun = i % 5 === 3 ? 'lmg' : 'rifle';
    s.side = rand(-1, 1);
    if (s.player) spawn(s, CAMP.u, CAMP.v - 4, facing(CAMP, goal));
    else if (s.team === 0) {
      clearSpot(CAMP.u, CAMP.v - 12, 17, spot);
      spawn(s, spot.u, spot.v, facing(spot, goal));
    } else {
      clearSpot(goal.u, goal.v, goal.radius * 0.8, spot);
      spawn(s, spot.u, spot.v, facing(spot, CAMP));
    }
    s.shield = 0;
  });
  notice('Attack! Take the main gate');
}

export function stopField() {
  field.active = false;
}

export function notice(text) {
  field.notice.text = text;
  field.notice.at = field.time;
}

function capture() {
  const taken = sectorNow();
  field.sector += 1;
  field.progress = 0;
  field.takenAt = field.time;
  field.tickets = field.tickets + TICKET_BONUS;
  award(`${taken.name} captured`, 4000);
  if (field.sector >= SECTORS.length) {
    field.over = 'win';
    notice('The base is ours!');
    setResult('win');
    return;
  }
  planApproach();
  notice(`${taken.name} captured. Next: ${sectorNow().name.toLowerCase()}`);
  for (const s of field.soldiers) {
    if (s.player || !s.alive) continue;
    freeCover(s);
    s.path.length = 0;
    s.state = 'idle';
    s.until = field.time + (s.team === 1 ? rand(0, 1.6) : rand(1.5, 6));
  }
}

export function updateSector(dt) {
  if (field.over) return;
  const goal = sectorNow();
  let a = 0;
  let d = 0;
  let inside = false;
  for (const s of field.soldiers) {
    if (!s.alive || (s.u - goal.u) ** 2 + (s.v - goal.v) ** 2 > goal.radius * goal.radius) continue;
    if (s.player) inside = true;
    if (s.team === 0) a += s.player ? 2 : 1;
    else d += 1;
  }
  field.attackers = a;
  field.defenders = d;
  field.contested = a > 0 && d > 0;
  const net = a - d;
  if (net > 0) field.progress += (dt * Math.min(net, 6)) / 6 / (inside ? 13 : 20);
  else if (net < 0 || a === 0) field.progress -= dt / 34;
  field.progress = clamp(field.progress, 0, 1);
  if (field.progress >= 1) capture();
  else if (field.tickets <= 0) {
    field.over = 'lose';
    notice('No reinforcements left');
    setResult('lose');
  }
}

export function fallen(s, by, head) {
  s.alive = false;
  s.hp = 0;
  s.fall = 0;
  s.fallSide = Math.random() < 0.5 ? -1 : 1;
  s.diedAt = field.time;
  s.respawnAt = field.time + (s.player ? RESPAWN : s.team === 0 ? rand(4, 8) : rand(6, 10));
  s.target = null;
  s.visible = false;
  s.reload = 0;
  s.throwing = 0;
  freeCover(s);
  if (s.team === 0) field.tickets = Math.max(0, field.tickets - 1);
  else {
    field.drops.push({ u: s.u, v: s.v, y: s.y, until: field.time + 26, spin: Math.random() * 6.28 });
    if (field.drops.length > 24) field.drops.shift();
  }
  if (s.player) game.streak = 0;
  if (!by || !by.player || by === s) return;
  if (s.team === 0) {
    game.streak = 0;
    game.awards.push({ text: 'Friendly fire: that soldier was on your side', coins: 0, at: game.time });
    return;
  }
  game.kills += 1;
  game.streak += 1;
  const bonus = Math.min(2, 1 + Math.max(0, game.streak - 1) * 0.1);
  award(`Enemy down${head ? ' · perfect shot' : ''}${bonus > 1 ? ` · streak ×${bonus.toFixed(1)}` : ''}`, 300 * bonus * (head ? 1.5 : 1), true);
}
