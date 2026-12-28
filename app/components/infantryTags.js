import { game } from './game.js';
import { eyeOf, field, freeCover } from './infantry.js';
import { castRay, floorAt, nav } from './infantryNav.js';
import { ask, cm, net, tell } from './netState.js';
import { playEmpty, playRadio } from './sfxInfantry.js';

export const TAG = { time: 45, men: 4, near: 70, reach: 320, close: 4, radius: 9 };
const GAP = 0.6;

export const tags = { list: [], sentAt: -10 };

export function resetTags() {
  tags.list.length = 0;
  tags.sentAt = -10;
}

const say = (text) => game.awards.push({ text, coins: 0, at: game.time });

export function addTag(who, u, y, v, until, men) {
  dropTag(who);
  const tag = { who, team: field.soldiers[who].team, u, y, v, at: field.time, until, men };
  tags.list.push(tag);
  if (field.soldiers[who] === field.me) {
    say(men.length ? `${men.length} ${men.length === 1 ? 'soldier goes' : 'soldiers go'} to your mark` : 'No free soldiers close to you');
    playRadio();
  }
  return tag;
}

export function dropTag(who) {
  const i = tags.list.findIndex((t) => t.who === who);
  if (i >= 0) tags.list.splice(i, 1);
}

export function clearTag(who) {
  if (!tags.list.some((t) => t.who === who)) return;
  dropTag(who);
  tell('untag', who);
}

const free = (s, team) => s.alive && s.team === team && !s.player && !s.down && !s.air && !s.seat && !s.board && !s.post && !s.carry && !s.rescue;

export function setTag(s, u, y, v) {
  const busy = new Set(tags.list.filter((t) => t.who !== s.id).flatMap((t) => t.men));
  const men = field.soldiers
    .filter((o) => free(o, s.team) && !busy.has(o.id))
    .map((o) => ({ o, d: Math.hypot(o.u - s.u, o.v - s.v), way: Math.hypot(o.u - u, o.v - v) }))
    .filter((x) => x.d < TAG.near || x.way < TAG.near * 0.6)
    .sort((a, b) => a.d + a.way * 0.4 - (b.d + b.way * 0.4))
    .slice(0, TAG.men);
  const until = field.time + TAG.time;
  const l = Math.hypot(u - s.u, v - s.v) || 1;
  const tag = addTag(s.id, u, y, v, until, men.map((x) => x.o.id));
  Object.assign(tag, { fu: (u - s.u) / l, fv: (v - s.v) / l });
  for (const { o } of men) {
    freeCover(o);
    o.path.length = 0;
    o.state = 'idle';
    o.until = field.time;
    o.thinkAt = field.time + Math.random() * 0.25;
  }
  tell('tag', s.id, cm(u), cm(y), cm(v), cm(until), tag.men);
}

export function sendTag(me) {
  if (field.time < tags.sentAt + GAP && field.time >= tags.sentAt) return;
  tags.sentAt = field.time;
  const c = Math.cos(me.pitch);
  const du = Math.sin(me.yaw) * c;
  const dy = Math.sin(me.pitch);
  const dv = Math.cos(me.yaw) * c;
  const y = eyeOf(me);
  nav.skip = me.seat ? field.tank : null;
  const d = castRay(me.u, y, me.v, du, dy, dv, TAG.reach);
  nav.skip = null;
  if (d >= TAG.reach - 0.5) {
    say('Look at the ground to set a mark');
    playEmpty();
    return;
  }
  const back = Math.max(0, d - 0.4);
  const u = me.u + du * back;
  const v = me.v + dv * back;
  const ground = floorAt(u, v, y + dy * back + 0.2, 0.2, true);
  const own = tags.list.find((t) => t.who === me.id);
  const cancel = own && Math.hypot(own.u - u, own.v - v) < TAG.close;
  if (net.role === 'client') {
    if (cancel) ask('untag');
    else ask('tag', cm(u), cm(ground), cm(v));
  } else if (cancel) clearTag(me.id);
  else setTag(me, u, ground, v);
  if (cancel) say('Mark removed');
}

export function tagOf(s) {
  if (s.player) return null;
  for (const t of tags.list) if (t.team === s.team && t.men.includes(s.id)) return t;
  return null;
}

export function orderFor(s, t) {
  const d = Math.hypot(t.u - s.u, t.v - s.v);
  if (d < TAG.radius * 0.7) s.tagged = t.at;
  else if (d > TAG.radius * 1.6) s.tagged = 0;
  return { u: t.u, v: t.v, radius: TAG.radius, push: false, rush: s.tagged !== t.at, fu: t.fu, fv: t.fv };
}

export function updateTags() {
  const t = field.time;
  for (const tag of [...tags.list]) {
    if (t > tag.until || tag.at > t + 2) {
      if (net.role === 'client') dropTag(tag.who);
      else clearTag(tag.who);
      continue;
    }
    if (net.role === 'client') continue;
    const left = tag.men.filter((id) => field.soldiers[id].alive && !field.soldiers[id].player && !field.soldiers[id].carry);
    if (left.length !== tag.men.length) tag.men = left;
  }
}
