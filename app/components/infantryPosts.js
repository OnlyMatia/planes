import { clearSpot, eyeOf, field, freeCover, rand, sectorNow, spawn } from './infantry.js';
import { PROPS } from './infantryLayout.js';
import { battle } from './infantryMaps.js';
import { castRay, castSight, clearLine, floorAt, groundAt, nav, outsideOf, pushOut } from './infantryNav.js';
import { net } from './netState.js';

const DECKS = new Set(['watchtower', 'tower']);
const REFILL = 22;
const OPEN = 14;
const PER_HOUSE = 2;
export const duty = { id: -1, all: [], sides: [[], []], lookAt: 0, openUntil: 0 };
const at = { u: 0, y: 0, v: 0 };
const test = { u: 0, v: 0 };

const turn = (a, b) => {
  const d = a - b;
  return Math.abs(d - Math.round(d / (Math.PI * 2)) * Math.PI * 2);
};

function standsAt(p, u, v, y) {
  const floor = floorAt(u, v, y + 0.3, 0.15, true);
  if (Math.abs(floor - y) > 0.4) return NaN;
  test.u = u;
  test.v = v;
  pushOut(test, 0.27, floor, 1.7, true);
  return Math.hypot(test.u - u, test.v - v) > 0.13 ? NaN : floor;
}

function windowPosts(p) {
  const { panes, storeys } = PROPS[p.type];
  const box = p.shape.box;
  const [mx, mz] = [(box[0] + box[3]) / 2, (box[2] + box[5]) / 2];
  const out = [];
  for (const b of panes) {
    const flat = b[5] - b[2] < b[3] - b[0];
    const [cx, cz] = [(b[0] + b[3]) / 2, (b[2] + b[5]) / 2];
    const nx = flat ? 0 : Math.sign(cx - mx);
    const nz = flat ? Math.sign(cz - mz) : 0;
    const level = storeys.findLastIndex((f) => f <= b[1] + 0.2);
    const floor = storeys[Math.max(0, level)];
    if (b[1] - floor > 1.3 || b[4] - floor < 1.72 || (flat ? b[3] - b[0] : b[5] - b[2]) < 0.5) continue;
    for (const back of [0.8, 1.1, 0.6]) {
      outsideOf(p, cx - nx * back, floor, cz - nz * back, at);
      const { u, v } = at;
      const y = standsAt(p, u, v, at.y);
      if (Number.isNaN(y)) continue;
      const du = nx * Math.cos(p.r) + nz * Math.sin(p.r);
      const dv = -nx * Math.sin(p.r) + nz * Math.cos(p.r);
      if (castSight(u, y + 1.6, v, du, -0.04, dv, 13) < 10) continue;
      out.push({ prop: p, u, v, y, yaws: [Math.atan2(du, dv)], yaw: 0, high: y - groundAt(p.u, p.v), taken: -1, freeAt: 0 });
      break;
    }
  }
  return out;
}

function deckPosts(p) {
  const tall = p.type === 'watchtower';
  const { h } = PROPS[p.type];
  const [w, d] = tall ? [5, 5] : [PROPS[p.type].w, PROPS[p.type].d];
  const ground = groundAt(p.u, p.v);
  const out = [];
  for (const [kx, kz] of tall ? [[0, 0.29], [0, -0.29], [0.29, 0], [-0.29, 0]] : [[0, 0], [0.22, 0.22], [-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22]]) {
    const c = Math.cos(p.r);
    const s = Math.sin(p.r);
    const u = p.u + kx * w * c + kz * d * s;
    const v = p.v - kx * w * s + kz * d * c;
    let y = ground + h + 2;
    for (let k = 0; k < 9; k++) {
      const t = castRay(u, y, v, 0, -1, 0, 60, false);
      if (t >= 59 || y - t < ground + 2.2) break;
      const deck = y - t;
      y = deck - 0.12;
      if (castRay(u, deck + 0.08, v, 0, 1, 0, 2.1, false) < 1.85 || Number.isNaN(standsAt(p, u, v, deck))) continue;
      const yaws = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        if (tall && turn(a, Math.atan2(u - p.u, v - p.v)) > 0.95) continue;
        if (castRay(u, deck + 1.6, v, Math.sin(a), -0.05, Math.cos(a), 14) > 11) yaws.push(a);
      }
      if (yaws.length && out.every((q) => Math.hypot(q.u - u, q.v - v, q.y - deck) > 1.2)) out.push({ prop: p, u, v, y: deck, yaws, yaw: 0, high: deck - ground, taken: -1, freeAt: 0 });
    }
  }
  return out;
}

function survey() {
  duty.id = nav.id;
  duty.all = [];
  duty.sides = [[], []];
  for (const p of nav.props) {
    if (!p.shape || p.dead) continue;
    if (PROPS[p.type].panes?.length) duty.all.push(...windowPosts(p));
    else if (DECKS.has(p.type)) duty.all.push(...deckPosts(p));
  }
}

function choose(u, v, reach, want, count) {
  const list = [];
  for (const q of duty.all) {
    if (q.prop.dead) continue;
    const d = Math.hypot(q.u - u, q.v - v);
    if (d > reach) continue;
    let off = Infinity;
    for (const a of q.yaws) {
      if (turn(a, want) >= off) continue;
      off = turn(a, want);
      q.yaw = a;
    }
    if (off > 1.75) continue;
    list.push({ q, score: Math.cos(off) * 6 + (q.high > 2 ? 3.5 : 0) + (DECKS.has(q.prop.type) ? 4 : 0) - (d / reach) * 3 + rand(0, 2.5) });
  }
  list.sort((a, b) => b.score - a.score);
  const out = [];
  for (const { q } of list) {
    if (out.length >= count) break;
    if (out.filter((o) => o.prop === q.prop).length < PER_HOUSE && out.every((o) => Math.hypot(o.u - q.u, o.v - q.v, o.y - q.y) > 1)) out.push(q);
  }
  return out;
}

function plan() {
  const { id } = battle.mission;
  duty.sides = [[], []];
  if (id === 'bomb') return;
  if (id === 'ctf') {
    [battle.home, battle.far].forEach((home, team) => {
      duty.sides[team] = choose(home.u, home.v, 52, team === 0 ? Math.PI : 0, 2);
    });
    return;
  }
  const goal = sectorNow();
  const path = field.approach;
  let u = path[0];
  let v = path[1];
  for (let i = path.length - 2; i >= 0; i -= 2) {
    u = path[i];
    v = path[i + 1];
    if (Math.hypot(u - goal.u, v - goal.v) > goal.radius * 1.3) break;
  }
  duty.sides[1 - field.attacker] = choose(goal.u, goal.v, goal.radius * 1.6 + 14, Math.atan2(u - goal.u, v - goal.v), id === 'survive' ? 3 : 6);
}

function man(s, q) {
  freeCover(s);
  spawn(s, q.u, q.v, q.yaw);
  s.y = q.y;
  s.post = q;
  s.arm = s.gun === 'lmg' ? '' : 'marks';
  s.grenadeAt = Infinity;
  s.state = 'hold';
  s.peek = true;
  s.peekAt = field.time + rand(1, 4);
  q.taken = s.id;
}

export function leavePost(s) {
  if (!s.post) return;
  s.post.taken = -1;
  s.post.freeAt = field.time + REFILL;
  s.post = null;
  s.arm = '';
  s.state = 'idle';
  s.until = field.time;
  s.grenadeAt = field.time + rand(9, 30);
}

function busy(q) {
  if (q.taken < 0) return field.time < q.freeAt;
  if (field.soldiers[q.taken]?.post === q) return true;
  q.taken = -1;
  q.freeAt = field.time + REFILL;
  return true;
}

function watched(u, y, v, team = -1) {
  return field.soldiers.some((h) => h.alive && h.player && h.team !== team && (Math.hypot(h.u - u, h.v - v) < 14 || (Math.hypot(h.u - u, h.v - v) < 110 && clearLine(h.u, eyeOf(h), h.v, u, y + 1.4, v, true))));
}

export function postFor(s) {
  if (net.role === 'client' || duty.id !== nav.id) return false;
  for (const q of duty.sides[s.team]) {
    if (busy(q) || q.prop.dead || !sound(q) || watched(q.u, q.y, q.v, s.team)) continue;
    if (field.soldiers.some((o) => o.alive && o.team !== s.team && Math.hypot(o.u - q.u, o.v - q.v) < 13)) continue;
    man(s, q);
    return true;
  }
  return false;
}

export const sound = (q) => !q.prop.dead && floorAt(q.u, q.v, q.y + 0.3, 0.1, true) > q.y - 0.5;

export function garrison(first) {
  if (net.role === 'client') return;
  if (first || duty.id !== nav.id) survey();
  plan();
  duty.openUntil = first ? 0 : field.time + OPEN;
  if (!first) return;
  for (const team of [0, 1]) {
    const free = field.soldiers.filter((s) => s.team === team && s.alive && !s.player && !s.seat && s.id > 0);
    duty.sides[team].forEach((q, i) => {
      const s = free[free.length - 1 - i * 2];
      if (!s) return;
      man(s, q);
      s.shield = 0;
    });
  }
}

const spot = { u: 0, v: 0 };

export function updatePosts() {
  if (field.time < duty.lookAt && duty.lookAt < field.time + 5) return;
  duty.lookAt = field.time + 3;
  for (const s of field.soldiers) {
    if (!s.post || !s.alive || duty.sides[s.team].includes(s.post)) continue;
    if (field.time - s.seenAt < 4 || watched(s.u, s.y, s.v)) continue;
    const { hp } = s;
    leavePost(s);
    if (!postFor(s)) {
      if (battle.mission.id === 'ctf') continue;
      const far = s.team !== field.attacker;
      clearSpot(far ? field.back.u : s.u, far ? field.back.v : s.v, 13, spot);
      spawn(s, spot.u, spot.v, s.yaw);
    }
    s.hp = Math.min(s.hp, hp);
  }
}
