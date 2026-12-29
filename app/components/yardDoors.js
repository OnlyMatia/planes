import { field, place } from './infantry.js';
import { battle } from './infantryMaps.js';
import { addExtra, groundAt, nav } from './infantryNav.js';
import { ask, follows, tell } from './netState.js';
import { playGate } from './sfxInfantry.js';
import { YARD } from './yardPlan.js';

const SPAN = 1.05;
const REST = 1.3;
const TOUGH = 260;
const HIGH = 3.33;
export const doors = { list: [] };
const local = { x: 0, z: 0 };

function inside(d, u, v) {
  const c = Math.cos(d.turn);
  const s = Math.sin(d.turn);
  const du = u - d.u;
  const dv = v - d.v;
  local.x = du * c - dv * s;
  local.z = du * s + dv * c;
  return local;
}

export function resetDoors() {
  doors.list.length = 0;
  if (!battle.map.yard) return;
  for (const d of YARD.doors) {
    const y = groundAt(d.u, d.v);
    const solid = { u: d.u, v: d.v, r: d.turn, c: Math.cos(d.turn), s: Math.sin(d.turn), hw: d.wide / 2, hd: 0.1, h: HIGH, type: 'door', extra: true };
    const door = { ...d, y, open: d.start, want: d.start, at: -9, hp: TOUGH, broken: false, solid };
    solid.door = door;
    addExtra(solid);
    solid.gone = d.start === 1;
    doors.list.push(door);
  }
}

function crowded(d) {
  for (const s of field.soldiers) {
    if (!s.alive) continue;
    const q = inside(d, s.u, s.v);
    if (Math.abs(q.x) < d.wide / 2 + 0.3 && Math.abs(q.z) < 0.55) return true;
  }
  return false;
}

export function setDoor(id, want) {
  const d = doors.list[id];
  if (!d || d.broken || d.want === want) return;
  d.want = want;
  d.at = field.time;
  playGate({ u: d.u, y: d.y + 1.6, v: d.v }, want === 1);
  tell('door', id, want);
}

export function breakDoor(id) {
  const d = doors.list[id];
  if (!d || d.broken) return;
  d.broken = true;
  d.solid.gone = true;
  nav.changes += 1;
  field.fx.debris.push({ kind: 'sheet', u: d.u, y: d.y + 1.4, v: d.v, count: 14, power: 1.6, nu: 0, nv: 0 });
  tell('doorgone', id);
}

export function toggleDoor(d) {
  if (d.broken || field.time - d.at < REST) return false;
  if (follows()) {
    if (field.time - (d.asked || -9) < 0.6) return false;
    d.asked = field.time;
    ask('door', d.id);
    return true;
  }
  setDoor(d.id, d.want ? 0 : 1);
  return true;
}

export function doorNear(s, far = 2.5) {
  for (const d of doors.list) {
    if (d.broken) continue;
    const q = inside(d, s.u, s.v);
    if (Math.abs(q.x) < d.wide / 2 + 0.7 && Math.abs(q.z) < far) return d;
  }
  return null;
}

export function doorOnWay(s, u, v) {
  for (const d of doors.list) {
    if (d.broken || d.want === 1) continue;
    const a = { ...inside(d, s.u, s.v) };
    if (Math.abs(a.z) > 3 || Math.abs(a.x) > d.wide / 2 + 1.2) continue;
    const b = inside(d, u, v);
    if (a.z * b.z <= 0 || Math.abs(b.z) < 0.7) return d;
  }
  return null;
}

export function blastDoors(kind, u, y, v) {
  if (follows()) return;
  for (const d of doors.list) {
    if (d.broken || d.open > 0.6) continue;
    const q = inside(d, u, v);
    const gap = Math.hypot(Math.max(0, Math.abs(q.x) - d.wide / 2), q.z);
    if (gap > 4.2) continue;
    d.hp -= kind === 'grenade' ? 150 * (1 - gap / 6) + 40 : 400;
    if (d.hp <= 0) breakDoor(d.id);
  }
}

export function updateDoors(dt) {
  for (const d of doors.list) {
    if (d.broken || d.open === d.want) continue;
    if (d.want === 0 && !follows() && d.open > 0.25 && crowded(d)) {
      setDoor(d.id, 1);
      continue;
    }
    const step = dt / SPAN;
    d.open = d.want > d.open ? Math.min(1, d.open + step) : Math.max(0, d.open - step);
    const gone = d.open > 0.6;
    if (gone !== d.solid.gone) {
      d.solid.gone = gone;
      nav.changes += 1;
    }
  }
}

export const doorPlace = (d, out) => place(d.u, d.y - 0.02 + d.open * (HIGH - 0.35), d.v, out);
