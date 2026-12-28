import { award, game, setResult } from './game.js';
import { battle } from './infantryMaps.js';
import { blockedAt, buildNav, findPath, floorAt, groundAt, resetNav } from './infantryNav.js';
import { board, checkpoint, drop, FALLING, hangBots, jumps, mustJump, newDrop, planDrop, planeAt, PLANE, updateWaiting } from './infantryDrop.js';
import { resetFire } from './infantryFire.js';
import { resetGear } from './infantryGear.js';
import { stockChests } from './infantryLoot.js';
import { resetNature } from './infantryNature.js';
import { layBody, resetBodies } from './infantryBodies.js';
import { duty, garrison, postFor } from './infantryPosts.js';
import { SITE, toWorld } from './infantrySite.js';
import { resetTags } from './infantryTags.js';
import { createTask } from './infantryTasks.js';
import { net, tell } from './netState.js';

export const ALLIES = 12;
export const FOES = 22;
export const MAX_SOLDIERS = 1 + ALLIES + FOES;
export const STAND = 1.78;
export const DUCK = 0.6;
export const TICKETS = { attack: 165, defend: 168, front: 56, escort: 110, raid: 140 };
const FOE_PUSH = 38;
const CTF_LEVEL = 1;
const BEHIND = new Set(['defend', 'survive']);
export const TICKET_BONUS = 22;
export const RESPAWN = 5;
export const FOES_IN = { attack: 16, defend: 14, survive: 15, front: 15, escort: 20, raid: 18, hunt: 14, ctf: 13 };

export const LEVELS = [
  { error: 2, damage: 0.8, react: 0.65, rest: 1.28 },
  { error: 1.78, damage: 0.85, react: 0.55, rest: 1.16 },
  { error: 1.6, damage: 0.9, react: 0.46, rest: 1.06 },
  { error: 1.44, damage: 0.95, react: 0.38, rest: 0.98 },
  { error: 1.28, damage: 1, react: 0.3, rest: 0.9 },
];

const FAIR = { error: 1.22, damage: 1, react: 0.42, rest: 1 };
export const NOBODY = { id: -1, team: 0, player: false, alive: false, seat: null, inside: false, hp: 0, crouch: 0, u: 1e6, v: 1e6, y: 0, yaw: 0, pitch: 0, vu: 0, vv: 0, lastHit: -10, order: null, carry: null };

export const field = {
  active: false,
  fair: false,
  soldiers: [],
  me: null,
  time: 0,
  attacker: 0,
  at: 1,
  stage: 0,
  back: { u: 0, v: 0 },
  tank: null,
  task: null,
  supplyAt: -1,
  progress: 0,
  attackers: 0,
  defenders: 0,
  contested: false,
  tickets: 0,
  takenAt: -10,
  landing: null,
  waiting: false,
  how: '',
  feed: [],
  over: null,
  approach: [],
  shells: [],
  rockets: [],
  drops: [],
  flyby: null,
  strike: { readyAt: 0, at: -1, u: 0, v: 0, y: 0, du: 1, dv: 0, dropped: 0 },
  notice: { text: '', at: -10 },
  fx: { arc: [], tracers: [], puffs: [], flashes: [], debris: [], fell: [], wrecks: [], thuds: [], cracks: [], cuts: [], shatter: [], streams: [], bangs: [] },
};

export const rand = (a, b) => a + Math.random() * (b - a);
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export function place(u, y, v, out) {
  toWorld(u, v, out);
  out.y = y;
  return out;
}

export function heightOf(s) {
  return s.down ? 0.62 : STAND - DUCK * s.crouch;
}

export function eyeOf(s) {
  return s.y + heightOf(s) - 0.15;
}

export function worldYaw(yaw) {
  return yaw + SITE.heading;
}

export function createSoldier(id, team) {
  return {
    id, team, player: false, gun: 'rifle', alive: false, hp: 100, u: 0, v: 0, y: 0, vu: 0, vv: 0, vy: 0, yaw: 0, pitch: 0,
    crouch: 0, duck: false, stride: 0, aim: 0, recoil: 0, reload: 0, reloadAt: 0, throwing: 0, hurt: 0, fall: 1, fallSide: 1, seed: Math.random(),
    respawnAt: 0, diedAt: -100, rounds: 30, fireAt: 0, burst: 0, target: null, seenAt: -9, visible: false, spotted: 0, knownU: 0, knownV: 0,
    thinkAt: 0, path: [], step: 0, cover: null, state: 'idle', until: 0, peek: false, peekAt: 0, side: 0, grenadeAt: 0, lastHit: -10, stuck: 0, sprint: false, chased: 0, lookYaw: 0, hidden: false, shield: 0, watched: 0, shellAt: -9, order: null, lane: null, leg: 0, carry: null, human: '', lives: 0, strike: null, armor: 0, seat: null, inside: false, board: null, struckAt: -10, struckU: 0, struckV: 0,
    arm: '', quiet: false, down: 0, lift: 0, medic: null, rescue: null, helping: null, helpUntil: 0, post: null, burnUntil: 0, burnBy: null, raisedAt: -10, air: 0, hang: 0, floor: 0, landed: false, drop: null, missed: -10, blindUntil: 0, how: '', spare: false, knocks: 0, low: false, guards: false,
  };
}

export function sectorNow() {
  const { chain } = battle;
  return chain[clamp(field.at, 1, chain.length - 2)];
}

export function zoneCount() {
  return battle.chain.length - 2;
}

export function levelOf(team) {
  if (team === 0) return null;
  if (field.fair) return FAIR;
  const stage = battle.mission.id === 'ctf' ? CTF_LEVEL + field.task.score[0] : field.stage;
  return LEVELS[clamp(stage, 0, LEVELS.length - 1)];
}

function planApproach() {
  const { chain } = battle;
  const step = field.attacker === 0 ? 1 : -1;
  const from = chain[clamp(field.at - step, 0, chain.length - 1)];
  const to = sectorNow();
  findPath(from.u, from.v, to.u, to.v, field.approach);
  field.approach.unshift(from.u, from.v);
  const home = chain[clamp(field.at + step, 0, chain.length - 1)];
  const way = [];
  findPath(to.u, to.v, home.u, home.v, way);
  field.back.u = home.u;
  field.back.v = home.v;
  let gone = 0;
  let u = to.u;
  let v = to.v;
  for (let i = 0; i < way.length; i += 2) {
    const l = Math.hypot(way[i] - u, way[i + 1] - v);
    if (gone + l >= 62) {
      const t = (62 - gone) / l;
      field.back.u = u + (way[i] - u) * t;
      field.back.v = v + (way[i + 1] - v) * t;
      break;
    }
    gone += l;
    u = way[i];
    v = way[i + 1];
  }
}

export function clearSpot(u, v, spread, out) {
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

function threatened(team, u, v, reach) {
  for (const s of field.soldiers) if (s.alive && s.team !== team && (s.u - u) ** 2 + (s.v - v) ** 2 < reach * reach) return true;
  return false;
}

function pushSpawn(team, out) {
  const lead = team === 0 ? field.task?.focus?.() : null;
  const goal = lead || sectorNow();
  const path = field.approach;
  const keep = lead ? 30 : goal.radius + 46;
  let u = path[0];
  let v = path[1];
  for (let i = 2; i < path.length; i += 2) {
    const n = Math.max(1, Math.ceil(Math.hypot(path[i] - path[i - 2], path[i + 1] - path[i - 1]) / 6));
    for (let k = 1; k <= n; k++) {
      const x = path[i - 2] + ((path[i] - path[i - 2]) * k) / n;
      const z = path[i - 1] + ((path[i + 1] - path[i - 1]) * k) / n;
      if (Math.hypot(x - goal.u, z - goal.v) < keep || threatened(team, x, z, lead ? 34 : 48)) return clearSpot(u, v, 9, out);
      u = x;
      v = z;
    }
  }
  return clearSpot(u, v, 9, out);
}

export function spawn(s, u, v, yaw, data = null) {
  s.alive = true;
  s.air = 0;
  s.hang = 0;
  s.drop = data;
  s.blindUntil = 0;
  if (s === field.me) drop.stage = '';
  s.laid = false;
  s.hp = 100;
  s.armor = 0;
  s.seat = null;
  s.inside = false;
  s.board = null;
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
  s.order = null;
  s.carry = null;
  s.down = 0;
  s.lift = 0;
  s.knocks = 0;
  s.medic = null;
  s.rescue = null;
  s.helping = null;
  s.burnUntil = 0;
  s.lives += 1;
  if (data) {
    s.air = FALLING;
    s.y = groundAt(data.tu, data.tv) + PLANE.high;
    if (s === field.me) board(s, data);
  }
  if (s.player) tell('spawn', s.id, s.lives, u, v, yaw, data);
}

export function freeCover(s) {
  if (s.cover && s.cover.taken === s.id) s.cover.taken = -1;
  s.cover = null;
}

export function leaveSeat(s) {
  if (s.seat && s.seat.who === s) s.seat.who = null;
  s.seat = null;
  s.inside = false;
}

export function canReturn(s) {
  if (field.over || s.benched) return false;
  if (field.task?.canReturn) return field.task.canReturn(s);
  return !field.over && (s.team !== field.attacker || field.tickets > 0);
}

function facing(from, to) {
  return Math.atan2(to.u - from.u, to.v - from.v);
}

const start = { u: 0, v: 0, y: 0, along: 0 };

function takeOff(s) {
  const data = newDrop();
  planeAt({ ...data, y: 0 }, start);
  spawn(s, start.u, start.v, Math.atan2(data.du, data.dv), data);
}

export function respawn(s) {
  s.post = null;
  s.arm = '';
  if (mustJump(s)) {
    takeOff(s);
    return;
  }
  if (field.task?.spawnAt) {
    field.task.spawnAt(s, spot);
    spawn(s, spot.u, spot.v, field.task.faceFor(s));
    return;
  }
  const goal = sectorNow();
  if (!s.player && field.time < duty.openUntil && postFor(s)) return;
  if (s.player && jumps(s.team)) {
    const at = checkpoint();
    clearSpot(at.u, at.v, 7, spot);
  } else if (s.team === field.attacker) pushSpawn(s.team, spot);
  else clearSpot(field.back.u, field.back.v, 13, spot);
  spawn(s, spot.u, spot.v, facing(spot, goal));
}

export function startField() {
  buildNav();
  resetNav();
  resetNature();
  resetFire();
  resetBodies();
  resetGear();
  resetTags();
  stockChests();
  field.how = '';
  field.feed.length = 0;
  field.active = true;
  field.time = 0;
  field.progress = 0;
  field.attackers = 0;
  field.defenders = 0;
  field.contested = false;
  const task = battle.mission.id;
  field.attacker = BEHIND.has(task) ? 1 : 0;
  field.at = BEHIND.has(task) ? zoneCount() : task === 'front' || task === 'hunt' ? 2 : 1;
  field.stage = task === 'defend' ? 1 : 0;
  field.supplyAt = -1;
  field.task = createTask();
  field.pushes = 0;
  field.tickets = (TICKETS[task] || TICKETS.attack) + (task === 'attack' ? Math.max(0, zoneCount() - 3) * 14 : 0);
  field.troops = field.tickets;
  field.takenAt = -10;
  field.over = null;
  field.shells.length = 0;
  field.rockets.length = 0;
  field.drops.length = 0;
  field.flyby = null;
  field.strike.readyAt = 20;
  field.strike.at = -1;
  field.notice.text = '';
  field.notice.at = -10;
  for (const list of Object.values(field.fx)) list.length = 0;
  field.soldiers = Array.from({ length: MAX_SOLDIERS }, (_, i) => createSoldier(i, i <= ALLIES ? 0 : 1));
  field.struck = null;
  field.powerUntil = 0;
  field.mark = null;
  field.me = net.role === 'server' ? NOBODY : field.soldiers[0];
  field.me.player = net.role !== 'server';
  planApproach();
  planDrop();
  const goal = sectorNow();
  const from = field.landing || { u: field.approach[0], v: field.approach[1] };
  const foes = FOES_IN[task] || FOES;
  field.soldiers.forEach((s, i) => {
    s.benched = i > ALLIES + foes;
    if (s.benched) {
      s.respawnAt = Infinity;
      return;
    }
    s.gun = i % 5 === 3 ? 'lmg' : 'rifle';
    s.side = rand(-1, 1);
    if (field.task?.spawnAt) {
      field.task.spawnAt(s, spot);
      spawn(s, spot.u, spot.v, field.task.faceFor(s));
      s.shield = 0;
      return;
    }
    const pushing = s.team === field.attacker;
    if (net.role !== 'client' && mustJump(s)) {
      takeOff(s);
      return;
    }
    if (pushing) clearSpot(from.u, from.v, s.player ? 5 : 17, spot);
    else clearSpot(goal.u, goal.v, goal.radius * (s.player ? 0.4 : 0.8), spot);
    spawn(s, spot.u, spot.v, pushing ? facing(spot, goal) : facing(spot, from));
    s.shield = 0;
  });
  field.task?.start?.();
  garrison(true);
  hangBots();
  if (mustJump(field.me)) notice('Jump and land inside the ring');
  else notice(orderText(), otherOrder());
}

function otherOrder() {
  const name = sectorNow().name.toLowerCase();
  const { id } = battle.mission;
  if (id === 'ctf') return battle.mission.order;
  if (BEHIND.has(id)) return `Attack! Take the ${name}`;
  if (id === 'escort') return 'Stop the enemy tank';
  if (id === 'raid') return `Guard the fuel at the ${name}`;
  if (id === 'hunt') return `Fight at the ${name}!`;
  return field.attacker === 1 ? `Attack! Take the ${name}` : `Defend the ${name}!`;
}

function orderText() {
  const name = sectorNow().name.toLowerCase();
  const { id } = battle.mission;
  if (id === 'ctf') return 'Take the red flag!';
  if (BEHIND.has(id)) return `Hold the ${name}!`;
  if (id === 'escort') return `Bring the tank to the ${name}`;
  if (id === 'raid') return `Blow up the fuel at the ${name}`;
  if (id === 'hunt') return `Fight at the ${name}!`;
  return field.attacker === 0 ? `Attack! Take the ${name}` : `Defend the ${name}!`;
}

export function stopField() {
  field.active = false;
}

export function notice(text, other = text) {
  field.notice.text = text;
  field.notice.at = field.time;
  tell('notice', text, other);
}

export function reward(team, text, coins, only = null) {
  if (net.role === 'server') {
    if (!only || only.player) tell('reward', team, text, Math.round(coins), only ? only.id : -1);
    return;
  }
  if (field.me.team === team && (!only || only === field.me)) award(text, coins);
}

export function shuffle(pushing) {
  planApproach();
  garrison(false);
  for (const s of field.soldiers) {
    if (s.player || !s.alive || s.seat || s.post) continue;
    freeCover(s);
    s.path.length = 0;
    s.state = 'idle';
    s.until = field.time + (s.team === pushing ? rand(1.5, 6) : rand(0, 1.6));
  }
}

export function finish(result, text, other = text) {
  if (field.over) return;
  field.over = result;
  notice(text, other);
  tell('over', result);
  if (net.role !== 'server') setResult(result);
}

export function startPush() {
  capture();
}

function capture() {
  const taken = sectorNow();
  const ours = field.attacker === 0;
  field.at += ours ? 1 : -1;
  field.progress = 0;
  field.takenAt = field.time;
  field.stage += 1;
  const { id } = battle.mission;
  const place = taken.name.toLowerCase();
  reward(field.attacker, id === 'raid' ? `Fuel at the ${place} is gone` : `${taken.name} captured`, 4000);
  const front = id === 'front';
  if (field.at > zoneCount()) {
    finish('win', front ? 'We broke through!' : id === 'escort' ? 'The tank made it!' : id === 'raid' ? 'All the fuel is gone!' : 'Every zone is ours!', front ? 'They pushed us back' : id === 'escort' ? 'The enemy tank got through' : id === 'raid' ? 'All the fuel is gone' : 'They took every zone');
    return;
  }
  if (field.at < 1) {
    finish('lose', 'They broke through', 'We broke through!');
    return;
  }
  if (front) {
    field.tickets = ours ? TICKETS.front : FOE_PUSH;
    field.troops = field.tickets;
  } else if (ours) {
    field.tickets += TICKET_BONUS;
    field.troops = Math.max(field.troops, field.tickets);
  }
  shuffle(field.attacker);
  const next = sectorNow().name.toLowerCase();
  const good = `${id === 'raid' ? 'Boom!' : `${taken.name} captured.`} Next: ${next}`;
  const bad = id === 'raid' ? `The fuel is gone. Guard the ${next}` : `${taken.name} is lost. Fall back to the ${next}`;
  notice(ours ? good : bad, ours ? bad : good);
}

function turnTables() {
  const held = sectorNow();
  const ours = field.attacker === 1;
  field.pushes += 1;
  field.stage += 1;
  field.attacker = 1 - field.attacker;
  field.at += field.attacker === 0 ? 1 : -1;
  field.progress = 0;
  field.takenAt = field.time;
  reward(field.attacker, `${held.name} held`, 5000);
  if (field.at > zoneCount()) {
    finish('win', 'We broke through!', 'They pushed us back');
    return;
  }
  if (field.at < 1) {
    finish('lose', 'They pushed us back', 'We broke through!');
    return;
  }
  field.tickets = field.attacker === 0 ? TICKETS.front : field.fair ? TICKETS.front : Math.max(20, FOE_PUSH - field.pushes * 3);
  field.troops = field.tickets;
  shuffle(field.attacker);
  const next = sectorNow().name.toLowerCase();
  const good = `${held.name} held! Now attack the ${next}`;
  const bad = `Counterattack! Defend the ${next}`;
  notice(ours ? good : bad, ours ? bad : good);
}

export function updateSector(dt) {
  if (field.over) return;
  updateWaiting();
  if (field.task?.step(dt)) {
    if (field.tickets <= 0 && !field.task.versus && !field.over) finish('lose', 'No reinforcements left', 'The enemy ran out of soldiers!');
    return;
  }
  if (battle.mission.id === 'defend') field.stage = Math.max(field.stage, Math.min(4, 1 + Math.floor((1 - field.tickets / field.troops) * 4)));
  const goal = sectorNow();
  let a = 0;
  let d = 0;
  let inside = false;
  for (const s of field.soldiers) {
    if (!s.alive || s.down || s.air || (s.u - goal.u) ** 2 + (s.v - goal.v) ** 2 > goal.radius * goal.radius) continue;
    if (s.player && s.team === field.attacker) inside = true;
    if (s.team === field.attacker) a += s.player ? 2 : 1;
    else d += s.player ? 2 : 1;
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
    if (battle.mission.id !== 'defend' && battle.mission.id !== 'front') finish('lose', 'No reinforcements left', 'The enemy ran out of soldiers!');
    else if (battle.mission.id === 'defend') {
      reward(0, 'The attack is over', 8000);
      finish('win', 'We held the line!', 'No reinforcements left');
    } else turnTables();
  }
}

export function fallen(s, by, head) {
  s.low = s.fall > 0.7;
  s.alive = false;
  s.hp = 0;
  s.down = 0;
  s.post = null;
  s.rescue = null;
  s.fall = 0;
  s.fallSide = Math.random() < 0.5 ? -1 : 1;
  s.diedAt = field.time;
  s.respawnAt = field.time + (s.player ? RESPAWN : field.task?.respawnIn ? field.task.respawnIn(s) : s.team !== field.attacker ? (s.team === 1 ? rand(9, 14) : rand(7, 11)) : battle.mission.id === 'defend' ? rand(2.5, 5) : rand(4, 8));
  s.target = null;
  s.visible = false;
  s.reload = 0;
  s.throwing = 0;
  freeCover(s);
  const slip = s.missed === field.time;
  if (!slip && (field.task?.counts ? field.task.counts(s) : s.team === field.attacker)) field.tickets = Math.max(0, field.tickets - 1);
  field.task?.fallen?.(s);
  if (s.seat) leaveSeat(s);
  if (s.carry) field.task.step(0);
  s.board = null;
  tell('down', s.id, by ? by.id : -1, head ? 1 : 0, s.fallSide, s.how || '');
  if (!slip) layBody(s);
  if (net.role !== 'server') credit(s, by, head);
}

export function credit(s, by, head, how = s.how) {
  const { me } = field;
  if (by && by !== s && by.human && s.human) {
    field.feed.push({ at: field.time, by: by.human, who: s.human, byTeam: by.team, team: s.team, how, head });
    if (field.feed.length > 5) field.feed.shift();
  }
  if (s.team !== me.team) {
    field.drops.push({ u: s.u, v: s.v, y: s.y, until: field.time + 26, spin: Math.random() * 6.28, med: false });
    if (field.drops.length > 24) field.drops.shift();
  }
  if (s === me) game.streak = 0;
  if (by !== me || by === s) return;
  if (s.team === me.team) {
    game.streak = 0;
    game.awards.push({ text: 'Friendly fire: that soldier was on your side', coins: 0, at: game.time });
    return;
  }
  game.kills += 1;
  game.streak += 1;
  const bonus = Math.min(2, 1 + Math.max(0, game.streak - 1) * 0.1);
  award(`${s.human || 'Enemy'} down${head ? ' · perfect shot' : ''}${bonus > 1 ? ` · streak ×${bonus.toFixed(1)}` : ''}`, 300 * bonus * (head ? 1.5 : 1), true);
}
