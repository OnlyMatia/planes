import { clamp, fallen, field, notice, rand, reward, sectorNow } from './infantry.js';
import { battle } from './infantryMaps.js';
import { blockedAt, floorAt, groundAt, pushOut } from './infantryNav.js';
import { ask, cm, mm, net } from './netState.js';
import { playCanopy, playKit, playStep } from './sfxInfantry.js';

export const FALLING = 1;
export const HANGING = 2;
export const RING = 17;
export const PLANE = { high: 230, speed: 46, lead: 330, late: 70, gone: 900 };
const OPEN_AT = 62;
const LEAST = 28;
const SINK = 6.4;
const HOLD = 80;
const RETRY = 2.6;

export const drop = { stage: '', tu: 0, tv: 0, ty: 0, du: 0, dv: 0, at: 0, y: 0, vy: 0, open: 0, plane: null };

export function jumps(team) {
  const { id } = battle.mission;
  return (id === 'attack' || id === 'defend') && team === field.attacker;
}

export const mustJump = (s) => s.player && !s.landed && jumps(s.team);

function room(u, v) {
  let n = blockedAt(u, v) ? 0 : 3;
  for (const r of [4, 8, 12]) for (let i = 0; i < 8; i++) if (!blockedAt(u + Math.cos((i / 8) * 6.283) * r, v + Math.sin((i / 8) * 6.283) * r)) n += 1;
  return n;
}

export function findLanding(at) {
  let best = -Infinity;
  const out = { u: at.u, v: at.v };
  for (let i = -5; i <= 5; i++) {
    for (let j = -5; j <= 5; j++) {
      const u = at.u + i * 5;
      const v = at.v + j * 5;
      if (Math.abs(u) > 150 || Math.abs(v) > 308) continue;
      const score = room(u, v) - Math.hypot(i, j) * 0.55;
      if (score <= best) continue;
      best = score;
      out.u = u;
      out.v = v;
    }
  }
  return out;
}

export function checkpoint() {
  const { chain } = battle;
  if (field.takenAt < 0 && field.landing) return { ...field.landing, name: 'landing zone' };
  const back = field.attacker === 0 ? -1 : 1;
  return chain[clamp(field.at + back, 0, chain.length - 1)];
}

export function planDrop() {
  Object.assign(drop, { stage: '', plane: null });
  field.landing = null;
  field.waiting = false;
  if (!jumps(0) && !jumps(1)) return;
  const { chain } = battle;
  field.landing = findLanding(chain[clamp(field.at + (field.attacker === 0 ? -1 : 1), 0, chain.length - 1)]);
  field.waiting = true;
}

export function newDrop() {
  const at = field.takenAt < 0 ? field.landing : findLanding(checkpoint());
  const goal = sectorNow();
  let du = goal.u - at.u;
  let dv = goal.v - at.v;
  const l = Math.hypot(du, dv) || 1;
  du /= l;
  dv /= l;
  return { tu: cm(at.u), tv: cm(at.v), du: mm(du), dv: mm(dv), at: field.time };
}

export function planeAt(p, out) {
  const along = -PLANE.lead + (field.time - p.at) * PLANE.speed;
  out.u = p.tu + p.du * along;
  out.v = p.tv + p.dv * along;
  out.y = p.y + (along > PLANE.late ? ((along - PLANE.late) ** 2) * 0.0004 : 0);
  out.along = along;
  return out;
}

const plane = { u: 0, v: 0, y: 0, along: 0 };
const DOOR = { side: 1.62, eye: 0.35 };

export function board(me, data) {
  Object.assign(drop, data, { stage: 'plane', open: 0, vy: 0, ty: groundAt(data.tu, data.tv), told: 0, plane: null });
  drop.y = drop.ty + PLANE.high;
  drop.plane = { tu: drop.tu, tv: drop.tv, du: drop.du, dv: drop.dv, at: drop.at, y: drop.y };
  me.air = FALLING;
  me.yaw = Math.atan2(drop.du, drop.dv) + 0.62;
  me.pitch = -0.42;
  ride(me);
}

function ride(me) {
  planeAt(drop.plane, plane);
  me.u = plane.u + drop.dv * DOOR.side + drop.du * DOOR.eye;
  me.v = plane.v - drop.du * DOOR.side + drop.dv * DOOR.eye;
  me.y = plane.y;
  me.vu = drop.du * PLANE.speed;
  me.vv = drop.dv * PLANE.speed;
  me.vy = 0;
}

export const highOver = (me) => me.y - groundAt(me.u, me.v);

const arrived = () => `Checkpoint! Now take the ${sectorNow().name.toLowerCase()}`;

function land(me) {
  const off = Math.hypot(me.u - drop.tu, me.v - drop.tv);
  drop.stage = '';
  me.vu = 0;
  me.vv = 0;
  me.vy = 0;
  if (net.role === 'client') {
    me.air = off <= RING ? 0 : FALLING;
    drop.stage = off <= RING ? '' : 'missed';
    if (off <= RING) Object.assign(field.notice, { text: arrived(), at: field.time });
    ask('land', cm(me.u), cm(me.v), cm(me.y));
    return;
  }
  settle(me, off <= RING);
}

export function settle(s, good) {
  s.air = 0;
  s.drop = null;
  if (good) {
    s.landed = true;
    s.shield = field.time + 1.5;
    field.waiting = false;
    reward(s.team, 'Safe landing', 1500, s);
    if (net.role !== 'server') notice(arrived());
    return;
  }
  s.missed = field.time;
  fallen(s, null, false);
  s.respawnAt = field.time + RETRY;
}

function chuteOut(me) {
  drop.stage = 'chute';
  drop.open = 0;
  me.air = HANGING;
  playCanopy(null);
}

export function flyDown(me, kit, keys, press, dt) {
  kit.aim = 0;
  kit.sprint = 0;
  kit.speed = 0;
  kit.fired = false;
  kit.air = 1;
  me.crouch = 0;
  me.stride = 0.6;
  if (drop.stage === 'missed') return;
  if (drop.stage === 'plane') {
    ride(me);
    if (!press.jump && plane.along < PLANE.late) return;
    drop.stage = 'fall';
    playKit('pin');
    return;
  }
  const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  const s = (keys.KeyA ? 1 : 0) - (keys.KeyD ? 1 : 0);
  const su = Math.sin(me.yaw);
  const cv = Math.cos(me.yaw);
  const hanging = drop.stage === 'chute';
  const high = highOver(me);
  const ahead = hanging ? (f > 0 ? 11 : f < 0 ? 0 : 5) : f * 20;
  const aside = s * (hanging ? 7 : 16);
  const grip = 1 - Math.exp(-dt * (hanging ? 1.5 : 0.8));
  me.vu += (su * ahead + cv * aside - me.vu) * grip;
  me.vv += (cv * ahead - su * aside - me.vv) * grip;
  if (hanging) {
    drop.open = Math.min(1, drop.open + dt / 0.9);
    const sink = -(f > 0 ? 8.2 : f < 0 ? 4.8 : SINK);
    me.vy += (sink - me.vy) * (1 - Math.exp(-dt * 3.2));
  } else {
    me.vy = Math.max(-52, me.vy - 15 * dt);
    if (high < OPEN_AT || (press.jump && high < PLANE.high - LEAST)) chuteOut(me);
  }
  me.u += me.vu * dt;
  me.v += me.vv * dt;
  pushOut(me, 0.36, me.y, 1.7, true);
  const floor = floorAt(me.u, me.v, me.y, 0.2, true);
  me.y += me.vy * dt;
  if (me.y > floor + 0.02) return;
  me.y = floor;
  kit.air = 0;
  kit.land = 0.9;
  playStep(null, true, 7);
  playKit('swap');
  land(me);
}

export function hangBots() {
  if (!field.waiting) return;
  for (const s of field.soldiers) {
    if (s.player || !s.alive || s.benched || s.team !== field.attacker) continue;
    s.air = HANGING;
    s.hang = rand(70, 215);
    s.floor = s.y;
    s.y += s.hang;
  }
}

export function sinkBot(s, dt) {
  s.hang -= SINK * dt;
  s.y = s.floor + Math.max(0, s.hang);
  s.vu = 0;
  s.vv = 0;
  s.crouch = 0;
  s.stride = 0.6;
  s.pitch = -0.2;
  if (s.hang > 0) return;
  s.air = 0;
  s.shield = field.time + 1;
}

export function updateWaiting() {
  if (field.waiting && (field.time > HOLD || (field.time > 4 && !field.soldiers.some(mustJump)))) field.waiting = false;
}
