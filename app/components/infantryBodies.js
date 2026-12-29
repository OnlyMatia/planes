import { heroOf } from './heroTones.js';
import { isMain } from './bombRules.js';
import { field, rand } from './infantry.js';
import { duel } from './infantryGuns.js';
import { emptied, newGun } from './infantryLoot.js';
import { nav } from './infantryNav.js';
import { supply } from './infantrySupply.js';
import { cm, mm, tell } from './netState.js';

export const BODIES = 18;
export const BODY_SLOTS = 6;
const LAST = 45;
const SINK = 3;
export const bodies = { list: [], next: 1 };

export function resetBodies() {
  bodies.list.length = 0;
  bodies.next = 1;
}

function belongings(s) {
  if (duel) {
    const id = isMain(s.arm) ? s.arm : isMain(s.main) ? s.main : s.arm === 'magnum' ? 'magnum' : null;
    s.main = '';
    return Array.from({ length: BODY_SLOTS }, (_, i) => (i === 0 && id ? newGun(id) : null));
  }
  const gun = s.arm === 'marks' ? 'marks' : s.gun === 'lmg' ? 'lmg' : s.team !== 0 && Math.random() < 0.16 ? ['smg', 'silent', 'shotgun'][Math.floor(rand(0, 2.999))] : 'rifle';
  const had = newGun(gun);
  had.mag = Math.round(had.mag * rand(0.3, 1));
  had.reserve = Math.round(had.reserve * rand(0.2, 0.5));
  const put = [had];
  for (const [id, chance, n] of [['aid', 0.36, 1], ['grenade', 0.28, 1 + Math.round(Math.random())], ['ammo', 0.22, 1], ['smoke', 0.14, 1], ['flash', 0.12, 1], ['mine', 0.08, 1], ['armor', 0.08, 1], ['rockets', 0.05, 1], ['power', 0.04, 1], ['revive', 0.03, 1]]) if (put.length < BODY_SLOTS && Math.random() < chance) put.push({ id, n });
  return Array.from({ length: BODY_SLOTS }, (_, i) => put[i] || null);
}

export function addBody(id, s, u, v, y, yaw, side, items) {
  if (bodies.list.length >= BODIES) {
    const old = bodies.list.find((b) => !b.opening && b.looted) || bodies.list.find((b) => !b.opening) || bodies.list[0];
    bodies.list.splice(bodies.list.indexOf(old), 1);
  }
  const taken = new Set(bodies.list.map((b) => b.slot));
  let slot = 0;
  while (taken.has(slot)) slot += 1;
  const body = { id, type: 'body', slot, u, v, y, yaw, side, team: s.team, seed: s.seed, hero: s.human || s === field.me ? heroOf(s) : 0, crouch: s.crouch, name: s.human || (s.team === field.me.team ? 'Friendly' : 'Enemy'), items, at: field.time - (s.low ? 1 : 0), until: field.time + LAST, looted: false };
  emptied(body);
  bodies.list.push(body);
  s.laid = true;
  return body;
}

export function layBody(s) {
  const items = belongings(s);
  const id = -bodies.next++;
  addBody(id, s, s.u, s.v, s.y, s.yaw, s.fallSide, items);
  tell('body', id, s.id, cm(s.u), cm(s.v), cm(s.y), mm(s.yaw), s.fallSide, items);
}

export function updateBodies() {
  const t = field.time;
  for (let i = bodies.list.length - 1; i >= 0; i--) {
    const b = bodies.list[i];
    if (b.opening) b.until = Math.max(b.until, t + 6);
    else if (b.looted) b.until = Math.min(b.until, Math.max(b.at + 6, t + 5));
    if (t > b.until) bodies.list.splice(i, 1);
  }
}

export const sunk = (b) => Math.max(0, field.time - (b.until - SINK)) * 0.4;
export const containerOf = (id) => (id < 0 ? bodies.list.find((b) => b.id === id) || supply.list.find((c) => c.id === id) : nav.props[id]) || null;
