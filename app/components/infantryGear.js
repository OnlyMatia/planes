import { clamp, eyeOf, field } from './infantry.js';
import { blast } from './infantryFight.js';
import { clearLine, floorAt } from './infantryNav.js';
import { ask, cm, follows, mm, net, tell } from './netState.js';
import { playFlash, playPop } from './sfxInfantry.js';

export const CLOUD = { time: 16, radius: 5.4, grow: 1.5, fade: 3 };
export const BANG = { radius: 19, time: 4.2 };
export const MINE = { time: 60, arm: 1.2, reach: 3, close: 1.1, most: 3 };
const LATE = 3;

export const smokes = { list: [], next: 1 };
export const mines = { list: [], next: 1 };

export function resetGear() {
  smokes.list.length = 0;
  smokes.next = 1;
  mines.list.length = 0;
  mines.next = 1;
}

export function sizeOf(c) {
  const t = field.time;
  return CLOUD.radius * clamp((t - c.at) / CLOUD.grow, 0.12, 1) * clamp((c.until - t) / CLOUD.fade, 0, 1);
}

export function veiled(au, ay, av, bu, by, bv) {
  if (!smokes.list.length) return false;
  const du = bu - au;
  const dy = by - ay;
  const dv = bv - av;
  const d = Math.hypot(du, dy, dv);
  if (d < 2.6) return false;
  for (const c of smokes.list) {
    const r = sizeOf(c) * 0.86;
    if (r < 1) continue;
    const ru = c.u - au;
    const ry = c.y + 1.5 - ay;
    const rv = c.v - av;
    const along = (ru * du + ry * dy + rv * dv) / d;
    const off = ru * ru + ry * ry + rv * rv - along * along;
    if (off >= r * r) continue;
    const half = Math.sqrt(r * r - off);
    if (Math.min(d, along + half) - Math.max(0, along - half) > 1.5) return true;
  }
  return false;
}

export function addSmoke(id, u, y, v, at, until) {
  if (until <= field.time || smokes.list.some((c) => c.id === id)) return;
  smokes.list.push({ id, u, y, v, at, until, puffAt: 0 });
  playPop({ u, y, v });
}

function startSmoke(g) {
  if (follows()) return;
  const id = smokes.next++;
  addSmoke(id, g.u, g.y, g.v, field.time, field.time + CLOUD.time);
  tell('smoke', id, cm(g.u), cm(g.y), cm(g.v), cm(field.time), cm(field.time + CLOUD.time));
}

export function dazzle(s, u, y, v) {
  if (!s.alive || s.inside || s.air) return 0;
  const ey = eyeOf(s);
  const du = u - s.u;
  const dy = y + 0.4 - ey;
  const dv = v - s.v;
  const d = Math.hypot(du, dy, dv);
  if (d > BANG.radius || veiled(s.u, ey, s.v, u, y + 0.4, v) || !clearLine(u, y + 0.4, v, s.u, ey, s.v, true)) return 0;
  const c = Math.cos(s.pitch);
  const facing = d < 1.5 ? 1 : (du * Math.sin(s.yaw) * c + dy * Math.sin(s.pitch) + dv * Math.cos(s.yaw) * c) / d;
  const share = clamp(1.25 - d / BANG.radius, 0, 1) * (facing > 0.35 ? 1 : facing > -0.2 ? 0.6 : 0.28);
  const time = BANG.time * share;
  if (time < 0.4) return 0;
  s.blindUntil = Math.max(s.blindUntil || 0, field.time + time);
  return time;
}

export function flashBang(u, y, v, by) {
  field.fx.bangs.push({ u, y, v });
  playFlash({ u, y, v });
  if (net.role === 'client') {
    dazzle(field.me, u, y, v);
    return;
  }
  tell('flash', cm(u), cm(y), cm(v));
  for (const s of field.soldiers) {
    if (by && s !== by && s.team === by.team && !s.player) continue;
    if (dazzle(s, u, y, v) > 0 && !s.player) {
      s.visible = false;
      s.target = null;
    }
  }
}

export function burst(g) {
  if (g.kind === 'smoke') startSmoke(g);
  else if (g.kind === 'flash') {
    if (!follows()) flashBang(g.u, g.y, g.v, g.by);
  } else blast('grenade', g.u, g.y, g.v, g.by);
}

const spot = { u: 0, y: 0, v: 0, yaw: 0, ok: false };

export function mineSpot(me) {
  const reach = 0.9 + 1.1 * clamp(1 + me.pitch, 0.1, 1);
  spot.u = me.u + Math.sin(me.yaw) * reach;
  spot.v = me.v + Math.cos(me.yaw) * reach;
  spot.y = floorAt(spot.u, spot.v, me.y + 0.7, 0.12, true);
  spot.yaw = me.yaw;
  spot.ok = Math.abs(spot.y - me.y) < 1.2 && clearLine(me.u, me.y + 0.9, me.v, spot.u, spot.y + 0.3, spot.v);
  return spot;
}

export function addMine(id, who, team, u, y, v, yaw, at, until) {
  if (until <= field.time) return null;
  const mine = { id, who, team, u, y, v, yaw, at, until };
  mines.list.push(mine);
  return mine;
}

export function dropMine(id) {
  const i = mines.list.findIndex((m) => m.id === id);
  if (i >= 0) mines.list.splice(i, 1);
}

function clearMine(m) {
  dropMine(m.id);
  tell('unmine', m.id);
}

export function placeMine(s, u, y, v, yaw) {
  if (follows()) {
    ask('mine', cm(u), cm(y), cm(v), mm(yaw));
    return;
  }
  const own = mines.list.filter((m) => m.who === s.id);
  if (own.length >= MINE.most) clearMine(own[0]);
  const id = mines.next++;
  addMine(id, s.id, s.team, u, y, v, yaw, field.time, field.time + MINE.time);
  tell('mine', id, s.id, cm(u), cm(y), cm(v), mm(yaw), cm(field.time), cm(field.time + MINE.time));
}

function goOff(m) {
  if (!mines.list.includes(m)) return;
  clearMine(m);
  blast('mine', m.u, m.y + 0.15, m.v, field.soldiers[m.who] || null);
}

export function popMine(id) {
  const m = mines.list.find((q) => q.id === id);
  if (m) goOff(m);
}

export function shootMines(ou, oy, ov, du, dy, dv, reach) {
  for (const m of mines.list) {
    const ru = m.u - ou;
    const ry = m.y + 0.16 - oy;
    const rv = m.v - ov;
    const along = ru * du + ry * dy + rv * dv;
    if (along < 0.4 || along > reach + 0.35 || ru * ru + ry * ry + rv * rv - along * along > 0.034) continue;
    if (follows()) ask('popmine', m.id);
    else goOff(m);
    return;
  }
}

export function shakeMines(u, y, v, reach) {
  for (const m of [...mines.list]) if (Math.hypot(m.u - u, m.y - y, m.v - v) < reach) m.fuse = Math.min(m.fuse ?? Infinity, field.time + 0.12);
}

function steppedOn(m) {
  const su = Math.sin(m.yaw);
  const cv = Math.cos(m.yaw);
  for (const s of field.soldiers) {
    if (!s.alive || s.down || s.air || s.inside || s.team === m.team || Math.abs(s.y - m.y) > 1.7) continue;
    const du = s.u - m.u;
    const dv = s.v - m.v;
    const d = Math.hypot(du, dv);
    if (d > MINE.reach || (d > MINE.close && (du * su + dv * cv) / d < 0.2)) continue;
    if (clearLine(m.u, m.y + 0.35, m.v, s.u, s.y + 0.7, s.v)) return true;
  }
  const { tank } = field;
  return !!tank && !tank.dead && Math.abs(tank.speed) > 0.8 && Math.hypot(tank.u - m.u, tank.v - m.v) < 2.7;
}

export function updateGear() {
  const t = field.time;
  for (let i = smokes.list.length - 1; i >= 0; i--) if (t > smokes.list[i].until || smokes.list[i].at > t + LATE) smokes.list.splice(i, 1);
  if (!mines.list.length) return;
  if (follows()) {
    for (let i = mines.list.length - 1; i >= 0; i--) if (t > mines.list[i].until + 1) mines.list.splice(i, 1);
    return;
  }
  for (const m of [...mines.list]) {
    if (m.fuse && t > m.fuse) goOff(m);
    else if (t > m.until) clearMine(m);
    else if (t > m.at + MINE.arm && steppedOn(m)) goOff(m);
  }
}
