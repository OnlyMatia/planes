import * as THREE from 'three';
import { game } from './game.js';
import { callOf, eyeOf, field, heightOf, place, SCAN, sectorNow, zoneCount } from './infantry.js';
import { heightNow, supply } from './infantrySupply.js';
import { angleGap } from './infantryAi.js';
import { bag } from './footBag.js';
import { bodies } from './infantryBodies.js';
import { CHANCES } from './infantryDown.js';
import { heroTone } from './heroTones.js';
import { checkpoint, drop, highOver, jumps, planeAt, RING } from './infantryDrop.js';
import { mines, sizeOf, smokes, veiled } from './infantryGear.js';
import { GUNS, THROW_NAMES, THROWS, TIERS } from './infantryGuns.js';
import { tags } from './infantryTags.js';
import { battle } from './infantryMaps.js';
import { road } from './infantryRoad.js';
import { leftOf, nameOf } from './infantryNature.js';
import { meds } from './infantryMeds.js';
import { clearLine, nav } from './infantryNav.js';
import { held, kit, onFriend, watched } from './infantryPlayer.js';
import { canShop, costOf, knifeNow, reasonNot, SHOP, wallet } from './roundShop.js';
import { doors } from './yardDoors.js';
import { TANK, tankHint, tankPrompt } from './infantryTank.js';
import { createProjection, fade, fill, move, number, paint, present, project, show, text } from './mapHud.js';
import { playMark, playRinging, playSector } from './sfxInfantry.js';

export const nodes = { hud: null };
export const FEED_TIME = 7;
export const feed = { list: [], watchers: new Set() };

export function watchFeed(fn) {
  feed.watchers.add(fn);
  return () => feed.watchers.delete(fn);
}

export const readFeed = () => feed.list;

function syncFeed() {
  const t = field.time;
  const list = field.feed;
  while (list.length && (t - list[0].at > FEED_TIME || list[0].at > t + 2)) list.shift();
  if (list.length === feed.list.length && list.every((x, i) => x === feed.list[i])) return;
  feed.list = [...list];
  for (const fn of feed.watchers) fn();
}

const CLOSED = { open: false, cash: 0, why: [] };
export const shop = { now: CLOSED, watchers: new Set() };

export function watchShop(fn) {
  shop.watchers.add(fn);
  return () => shop.watchers.delete(fn);
}

export const readShop = () => shop.now;

function syncShop() {
  const { task } = field;
  if (task?.squads && task.phase === 'live' && wallet.live !== task.round) {
    wallet.live = task.round;
    wallet.closed = true;
  }
  const open = !wallet.closed && wallet.round === task?.round && canShop();
  const before = shop.now;
  if (!open) {
    if (!before.open) return;
    shop.now = CLOSED;
  } else {
    const why = SHOP.map((x) => reasonNot(kit, x));
    const knife = knifeNow();
    if (before.open && before.cash === wallet.cash && before.knife === knife && why.every((x, i) => x === before.why[i])) return;
    shop.now = { open, cash: wallet.cash, why, knife, cost: SHOP.map(costOf) };
  }
  for (const fn of shop.watchers) fn();
}

const NO_TABLE = { open: false, teams: [] };
export const table = { now: NO_TABLE, watchers: new Set(), held: false, at: -9 };

export function watchTable(fn) {
  table.watchers.add(fn);
  return () => table.watchers.delete(fn);
}

export const readTable = () => table.now;

function syncTable() {
  const { task, me } = field;
  const open = table.held && !!task?.squads && !field.over;
  if (!open && !table.now.open) return;
  if (open && table.now.open && Math.abs(field.time - table.at) < 0.4) return;
  table.at = field.time;
  const side = (team) => field.soldiers.filter((s) => s.team === team && (s.alive || s.outs || s.downs || s.human)).sort((a, b) => b.downs - a.downs || a.outs - b.outs).slice(0, 8).map((s) => ({ id: s.id, name: callOf(s), alive: s.alive, mine: s === me, downs: s.downs, outs: s.outs }));
  table.now = open ? { open, teams: [{ name: 'Your team', tone: FRIEND, score: task.score[0], men: side(0) }, { name: 'Enemy team', tone: FOE, score: task.score[1], men: side(1) }] } : NO_TABLE;
  for (const fn of table.watchers) fn();
}

export const MATES = 14;
export const HURTS = 4;
export const LINES = 4;
export const STEPS = 8;

const AWARD_TIME = 3;
const MAP_REACH = 85;
const SPOT_REACH = 120;
const TAU = Math.PI * 2;
const FRIEND = 'rgb(110,200,255)';
const FOE = 'rgb(255,92,74)';
const WHITE = 'rgb(255,255,255)';
const AMBER = 'rgb(255,211,107)';
const view = createProjection();
const point = new THREE.Vector3();
const near = [];
const hurts = Array.from({ length: HURTS }, () => ({ at: -10, u: 0, v: 0 }));
const seen = { award: -10, mark: -10, struck: -10, sector: 0, friend: null, friendAt: 0, mapAt: -10, spotAt: -10, turn: 0 };

export function resetInfantryHud() {
  Object.assign(seen, { award: -10, mark: -10, struck: -10, sector: 0, friend: null, friendAt: 0, mapAt: -10, spotAt: -10 });
  for (const h of hurts) h.at = -10;
  field.mark = null;
  field.struck = null;
}

function syncSector(hud) {
  const goal = sectorNow();
  const { mission, map } = battle;
  const { task } = field;
  const ours = field.attacker === 0;
  text(hud.mission, `${mission.name} · ${map.name}`);
  text(hud.sector, field.over ? (field.over === 'win' ? 'Victory' : 'Defeat') : task?.title ? task.title() : goal.name);
  fill(hud.progress, field.over === 'win' ? 1 : field.progress);
  paint(hud.progress, 'background', ours || task?.versus ? FRIEND : FOE);
  const me = field.me;
  const inside = me.alive && Math.hypot(me.u - goal.u, me.v - goal.v) < goal.radius;
  let state = ours ? 'Attack' : 'Defend';
  let tone = WHITE;
  if (field.contested) {
    state = 'Contested';
    tone = AMBER;
  } else if (field.attackers > 0 && field.progress > 0) {
    state = ours ? 'Capturing' : 'The enemy is capturing!';
    tone = ours ? FRIEND : FOE;
  }
  state += inside ? ' · you are in the zone' : '';
  if (task) {
    state = task.state();
    tone = WHITE;
  }
  text(hud.state, field.over ? '' : state);
  paint(hud.state, 'color', tone);
  const score = task?.versus?.();
  const own = mission.id === 'survive' || (ours && !score);
  text(hud.countLabel, score ? (task.flags ? 'Blue : Red' : 'You : Enemy') : mission.id === 'survive' ? 'Lives' : own ? 'Troops left' : 'Enemies left');
  if (score) text(hud.tickets, `${score[0]} : ${score[1]}`);
  else text(hud.tickets, String(field.tickets));
  paint(hud.tickets, 'color', own && field.tickets < 20 ? FOE : WHITE);
  const [total, done] = task?.steps ? task.steps() : [score ? 0 : zoneCount(), field.at - 1];
  hud.steps.forEach((el, i) => {
    present(el, i < total);
    if (i >= total) return;
    const held = task?.steps ? i < done : ours ? i < done : i < field.at;
    const now = task?.steps ? i === done : i === field.at - 1;
    paint(el, 'background', now ? WHITE : held ? FRIEND : 'rgba(255,255,255,0.22)');
  });
  const squads = task?.squads?.();
  present(hud.squads, !!squads);
  if (squads) {
    [...hud.squads.children].forEach((row, team) => {
      [...row.children].forEach((el, i) => paint(el, 'background', i < squads[team] ? (team ? FOE : FRIEND) : 'rgba(255,255,255,0.16)'));
    });
  }
  paint(hud.sector, 'color', task?.urgent?.() && !field.over ? FOE : WHITE);
  const mark = field.at * 10 + field.attacker;
  if (mark !== seen.sector) {
    if (seen.sector) playSector();
    seen.sector = mark;
  }
  const age = field.time - field.notice.at;
  const on = field.notice.text && age < 4.5;
  if (on) text(hud.notice, field.notice.text);
  fade(hud.notice, on ? Math.min(1, age * 5, (4.5 - age) * 1.6) : 0);
  const first = field.time < 8 && !field.over;
  if (first) text(hud.order, task?.squads ? '' : mission.order);
  fade(hud.order, first ? Math.min(1, field.time * 2, (8 - field.time) * 1.2) : 0);
}

const MARKS = [{ u: 0, y: 0, v: 0 }, { u: 0, y: 0, v: 0 }, { u: 0, y: 0, v: 0 }];

function syncFlags(hud, camera, size) {
  const flags = field.task?.flags;
  const me = field.me;
  for (let i = 0; i < 3; i++) {
    const el = hud.flags[i];
    if (!flags || !me.alive || field.over) {
      show(el, false);
      continue;
    }
    const mark = MARKS[i];
    const f = flags[i === 1 ? 1 : 0];
    const spot = i === 2 ? f.home : f;
    mark.u = spot.u;
    mark.v = spot.v;
    mark.y = i === 2 ? me.y : f.y;
    const d = Math.hypot(mark.u - me.u, mark.v - me.v);
    const off = (i < 2 && f.by === me) || (i === 2 && !me.carry) || (i === 0 && me.carry && f.state === 'home') || d < 3;
    if (off) {
      show(el, false);
      continue;
    }
    place(mark.u, mark.y + 4.1 + d * 0.03, mark.v, point);
    const at = project(point, camera, size, view);
    move(el, at.sx, at.sy);
    fade(el, 0.95 - 0.5 * kit.aim);
    const state = i === 2 ? 'Bring it here' : f.state === 'carried' ? (f.by.team === f.team ? 'On its way back' : i === 0 ? 'Taken' : 'Ours') : f.state === 'dropped' ? 'On the ground' : '';
    text(el.children[1], `${state}${state ? ' · ' : ''}${Math.round(d / 5) * 5} m`);
  }
}

function syncSites(hud, camera, size) {
  const { task, me } = field;
  const sites = task?.sites;
  const eye = me.alive ? me : watched();
  for (let i = 0; i < 3; i++) {
    const el = hud.sites[i];
    const bomb = task?.bomb;
    const spot = i < 2 ? sites?.[i] : bomb;
    const knows = i < 2 || (bomb && (bomb.state === 'planted' || (field.attacker === 0 && (bomb.state === 'dropped' || (bomb.state === 'carried' && bomb.by !== me)))));
    const off = !sites || !eye || field.over || !knows || (i < 2 && bomb.state === 'planted' && bomb.site === i);
    if (off) {
      show(el, false);
      continue;
    }
    const d = Math.hypot(spot.u - eye.u, spot.v - eye.v);
    if (i < 2 && d < 5) {
      show(el, false);
      continue;
    }
    const y = i < 2 ? eye.y + 2.6 : (bomb.by ? bomb.by.y + 2.3 : bomb.y + 0.9);
    place(spot.u, y + d * 0.03, spot.v, point);
    const at = project(point, camera, size, view);
    move(el, at.sx, at.sy);
    fade(el, (i < 2 ? 0.85 : 1) - 0.5 * kit.aim);
    text(el.children[1], `${Math.round(d)} m`);
    if (i === 2) paint(el, 'color', bomb.state === 'planted' ? FOE : AMBER);
  }
}

function syncScan(hud, camera, size) {
  const { me } = field;
  const on = me.alive && !field.over && field.time < field.scanUntil && field.time > field.scanUntil - SCAN.time - 1;
  let n = 0;
  if (on) {
    for (const s of field.soldiers) {
      if (!s.alive || s.team === me.team || s.air || s.inside || n >= hud.scans.length) continue;
      place(s.u, eyeOf(s) + 0.45, s.v, point);
      const at = project(point, camera, size, view);
      if (!at.onScreen) continue;
      const el = hud.scans[n];
      n += 1;
      move(el, at.sx, at.sy);
      fade(el, Math.min(0.9, field.scanUntil - field.time) * (1 - 0.6 * kit.aim));
    }
  }
  for (; n < hud.scans.length; n++) show(hud.scans[n], false);
}

function syncSupply(hud, camera, size) {
  const { me } = field;
  hud.supplies.forEach((el, i) => {
    const c = supply.list[i];
    if (!c || c.looted || !me.alive || me.air || field.over) {
      show(el, false);
      return;
    }
    const d = Math.hypot(c.u - me.u, c.v - me.v);
    place(c.u, c.y + heightNow(c) + 2 + d * 0.03, c.v, point);
    const at = project(point, camera, size, view);
    move(el, at.sx, at.sy);
    fade(el, d < 3 ? 0 : 0.95 - 0.5 * kit.aim);
    text(el.children[1], c.landed ? `${Math.round(d / 5) * 5} m` : `Lands in ${Math.max(1, Math.ceil(c.land - field.time))}`);
  });
}

const MARK_TONE = 'rgb(96,216,255)';

function syncTags(hud, camera, size) {
  const me = field.me;
  const list = tags.list;
  let n = 0;
  if (me.alive && !field.over) {
    for (const tag of list) {
      if (tag.team !== me.team || n >= hud.tags.length) continue;
      const el = hud.tags[n];
      const d = Math.hypot(tag.u - me.u, tag.v - me.v);
      n += 1;
      place(tag.u, tag.y + 1.3 + d * 0.02, tag.v, point);
      const at = project(point, camera, size, view);
      move(el, at.sx, at.sy);
      fade(el, 0.95 - 0.5 * kit.aim);
      const who = tag.who === me.id ? '' : `${field.soldiers[tag.who].human || 'Friend'} · `;
      text(el.children[1], `${who}${Math.round(d / 5) * 5} m`);
    }
  }
  for (; n < hud.tags.length; n++) show(hud.tags[n], false);
}

function syncGoal(hud, camera, size) {
  const me = field.me;
  const target = field.task?.target?.();
  const flying = me.alive && me.air && drop.stage;
  const goal = flying ? { u: drop.tu, v: drop.tv, radius: 0 } : target ? { u: target.u, v: target.v, radius: 2 } : sectorNow();
  if (field.over || !me.alive || field.task?.flags || field.task?.sites) {
    show(hud.goal, false);
    return;
  }
  const d = Math.hypot(goal.u - me.u, goal.v - me.v);
  place(goal.u, flying ? drop.ty + 2 : me.y + 5 + d * 0.03, goal.v, point);
  const at = project(point, camera, size, view);
  const lift = size.height / 2 - 130;
  if (!flying && Math.abs(at.sx - size.width / 2) < 150 && at.sy > lift && at.sy < size.height / 2 + 110) at.sy = lift;
  fade(hud.goal, d < goal.radius * 0.7 ? 0 : 0.95 - 0.5 * kit.aim);
  move(hud.goal, at.sx, at.sy);
  const m = Math.round(Math.max(0, d - goal.radius) / 5) * 5;
  text(hud.goalText, flying ? `Land here ${Math.round(d)} m` : target ? (m > 0 ? `Fuel ${m} m` : 'Fuel') : m > 0 ? `${m} m` : 'Zone');
}

function syncMates(hud, camera, size) {
  const me = field.me;
  near.length = 0;
  if (me.alive) {
    for (const s of field.soldiers) {
      if (s === me || !s.alive || s.team !== me.team || s.inside) continue;
      const d = (s.u - me.u) ** 2 + (s.v - me.v) ** 2;
      if (d < 8100 || (s.down && d < 22000)) near.push({ s, d: s.down ? d * 0.1 : d });
    }
    near.sort((a, b) => a.d - b.d);
  }
  for (let i = 0; i < MATES; i++) {
    const el = hud.mates[i];
    const mate = near[i];
    if (!mate) {
      show(el, false);
      continue;
    }
    const { s } = mate;
    place(s.u, eyeOf(s) + 0.52, s.v, point);
    const at = project(point, camera, size, view);
    if (!at.onScreen) {
      show(el, false);
      continue;
    }
    move(el, at.sx, at.sy);
    const edge = Math.hypot(at.x, at.y) < 0.07 ? 0.3 : 0.85;
    fade(el, edge * (1 - 0.6 * kit.aim));
    const lost = !!s.down;
    const sent = tags.list.some((q) => q.team === s.team && q.men.includes(s.id));
    const look = lost ? 'rgb(255,211,107)' : sent ? 'rgb(140,255,170)' : '';
    if (el.look !== look) {
      el.look = look;
      el.children[0].style.borderTopColor = look;
    }
    const own = s.human ? heroTone(s) : '';
    if (el.own !== own) {
      el.own = own;
      el.children[1].style.color = own;
    }
    text(el.children[1], lost ? `${s.human || 'Friend'} needs help · ${Math.round(Math.hypot(s.u - me.u, s.v - me.v))} m` : s.human || '');
  }
}

function spotFoes() {
  const me = field.me;
  const t = field.time;
  if (t < field.scanUntil && t > field.scanUntil - SCAN.time - 1) for (const s of field.soldiers) if (s.alive && s.team !== me.team && !s.air) s.spottedAt = t;
  if (t - seen.spotAt < 0.25 && seen.spotAt <= t) return;
  seen.spotAt = t;
  if (!me.alive) return;
  const y = eyeOf(me);
  const su = Math.sin(me.yaw);
  const cv = Math.cos(me.yaw);
  nav.skip = me.seat ? field.tank : null;
  for (const s of field.soldiers) {
    if (!s.alive || s.team === me.team) continue;
    const du = s.u - me.u;
    const dv = s.v - me.v;
    const d = Math.hypot(du, dv);
    if (s.air || veiled(me.u, y, me.v, s.u, s.y + 1.2, s.v)) continue;
    if (d > SPOT_REACH || (du * su + dv * cv) / Math.max(d, 0.1) < 0.4) continue;
    if (clearLine(me.u, y + (me.seat ? 1.4 : 0), me.v, s.u, s.y + heightOf(s) - 0.12, s.v, true)) s.spottedAt = t;
  }
  nav.skip = null;
}

function syncAim(hud, size, dt) {
  const me = field.me;
  const gun = GUNS[kit.gun];
  const { seat } = me;
  const scoped = me.alive && gun.scope && kit.aim > 0.85 && !seat;
  const gunner = seat?.id === 'gunner';
  show(hud.scope, scoped);
  const on = me.alive && !me.down && !me.air && !field.over && !scoped && (!seat || seat.id === 'mg');
  const calm = (kit.reload > 0 ? 0.5 : 1) * (1 - 0.5 * kit.sprint);
  const melee = gun.melee && !seat;
  fade(hud.arms0, on && !melee ? Math.max(0, seat ? 1 : 1 - kit.aim * 1.7) * calm : 0);
  fade(hud.dot, on ? (kit.aim > 0.6 && !seat && !melee ? 0 : calm) : 0);
  fade(hud.redDot, me.alive && !me.down && !me.air && !field.over && !seat && !scoped && !melee ? Math.max(0, kit.aim * 2.4 - 1.4) : 0);
  const dial = me.alive && gunner && !field.over;
  show(hud.tankSight, dial);
  if (dial) syncGunner(hud, size);
  seen.friendAt -= dt;
  if (seen.friendAt <= 0) {
    seen.friendAt = 0.08;
    const s = me.alive ? onFriend(me) : null;
    seen.friend = s && s.team === me.team ? s : null;
    seen.foe = s && s.team !== me.team ? s : null;
  }
  paint(hud.cross, 'color', seen.friend ? FRIEND : seen.foe ? FOE : WHITE);
  show(hud.friend, (!!seen.friend || !!seen.foe?.human) && !field.over);
  text(hud.friend, seen.friend ? seen.friend.human || 'Friend' : seen.foe?.human || 'Friend');
  const loose = seat ? 0.008 : (gun.hip + (gun.aimed - gun.hip) * kit.aim) * (1 + Math.min(1, kit.speed / 5) * 0.7 + kit.air * 1.1) * (1 - me.crouch * 0.25) + kit.bloom;
  const gap = Math.round(Math.min(70, 7 + (loose / 1.257) * size.height * 1.05));
  if (hud.cross.gap !== gap) {
    hud.cross.gap = gap;
    hud.arms.forEach((el, i) => {
      el.style.transform = `rotate(${i * 90}deg) translate(${gap}px, 0)`;
    });
  }
  const mark = field.mark;
  const age = mark ? field.time - mark.at : 9;
  const span = mark?.down ? 0.42 : 0.2;
  if (mark && mark.at !== seen.mark) {
    seen.mark = mark.at;
    if (!mark.friend) playMark(mark.down, mark.head);
  }
  fade(hud.mark, mark && age < span ? 1 - (age / span) ** 2 : 0);
  if (mark && age < span) {
    paint(hud.mark, 'color', mark.friend ? FRIEND : mark.down ? FOE : mark.head ? AMBER : WHITE);
    hud.mark.style.transform = `scale(${(mark.down ? 1.25 : 0.85).toFixed(2)})`;
  }
}

const tip = { u: 0, y: 0, v: 0 };

function syncGunner(hud, size) {
  const tank = field.tank;
  tank.barrelTip(tip);
  const c = Math.cos(tank.gun);
  const d = Math.max(20, Math.hypot(tank.aim.u - tip.u, tank.aim.v - tip.v));
  place(tip.u + Math.sin(tank.turret) * c * d, tip.y + (Math.sin(tank.gun) + 0.006) * d, tip.v + Math.cos(tank.turret) * c * d, point);
  const at = project(point, seen.camera, size, view);
  fade(hud.barrel, at.onScreen ? 0.95 : 0);
  if (at.onScreen) hud.barrel.style.transform = `translate(${(at.sx - size.width / 2).toFixed(1)}px, ${(at.sy - size.height / 2).toFixed(1)}px)`;
  fill(hud.shell, 1 - Math.max(0, tank.readyAt - field.time) / TANK.reload);
}

function syncTank(hud) {
  const me = field.me;
  const tank = field.tank;
  const { seat } = me;
  show(hud.tank, !!seat);
  show(hud.kit, !seat && !bag.open && !me.air && !shop.now.open);
  if (!seat || !tank) return;
  fill(hud.tankBar, tank.hp / TANK.hp);
  paint(hud.tankBar, 'background', tank.hp > TANK.hp * 0.4 ? 'rgb(143,211,166)' : FOE);
  number(hud.tankHp, Math.max(0, Math.round((tank.hp / TANK.hp) * 100)));
  hud.seats.forEach((el, i) => {
    const own = tank.seats[i];
    const mine = own === seat;
    const who = mine ? 'You' : own.who ? 'Squad' : 'Empty';
    text(el.children[1], who);
    paint(el, 'background', mine ? 'rgba(255,255,255,0.9)' : 'rgba(9,13,18,0.6)');
    paint(el, 'color', mine ? '#0b131a' : '#ffffff');
    if (el.mine !== mine) {
      el.mine = mine;
      el.style.textShadow = mine ? 'none' : '';
    }
  });
}

function syncHurt(hud) {
  const me = field.me;
  if (me.struckAt !== undefined && me.struckAt !== seen.struck && me.struckAt <= field.time) {
    seen.struck = me.struckAt;
    let slot = hurts[0];
    for (const h of hurts) if (h.at < slot.at) slot = h;
    for (const h of hurts) if (field.time - h.at < 1.6 && Math.hypot(h.u - me.struckU, h.v - me.struckV) < 6) slot = h;
    slot.at = field.time;
    slot.u = me.struckU;
    slot.v = me.struckV;
  }
  hurts.forEach((h, i) => {
    const age = field.time - h.at;
    const on = me.alive && age >= 0 && age < 1.8;
    fade(hud.hurts[i], on ? Math.min(1, (1.8 - age) * 1.4) : 0);
    if (!on) return;
    const a = -angleGap(Math.atan2(h.u - me.u, h.v - me.v), me.yaw);
    hud.hurts[i].style.transform = `rotate(${a.toFixed(2)}rad)`;
  });
  const low = me.down ? 0.75 : me.alive ? Math.max(0, 1 - me.hp / 55) : 0.4;
  const hot = me.alive && field.time < me.burnUntil;
  fade(hud.fire, hot ? 0.75 + 0.25 * Math.sin(field.time * 23) : 0);
  const since = field.time - Math.max(kit.glowAt ?? -10, me.raisedAt ?? -10);
  const glow = me.alive && since >= 0 && since < 1.7;
  fade(hud.glow, glow ? Math.min(1, since * 7, (1.7 - since) * 1.5) : 0);
  if (glow) {
    hud.pluses.forEach((el, i) => {
      const k = Math.max(0, since - (i % 5) * 0.13) / 1.2;
      el.style.transform = `translateY(${(-k * 46).toFixed(1)}vh)`;
      fade(el, k <= 0 ? 0 : Math.max(0, Math.min(1, k * 8) * (1 - k)));
    });
  }
  fade(hud.red, Math.min(0.85, low * 0.75 + me.hurt * 0.16));
  const left = me.alive ? me.blindUntil - field.time : 0;
  if (left > 0 && left < 9 && me.blindUntil !== seen.blind) {
    if (left > (seen.blindLeft || 0) + 0.3) playRinging(Math.min(1, left / 3.6));
    seen.blind = me.blindUntil;
  }
  seen.blindLeft = left;
  fade(hud.flash, left > 0 && left < 9 ? Math.min(0.97, (left / 1.9) ** 1.4) : 0);
  let haze = 0;
  if (me.alive) for (const c of smokes.list) haze = Math.max(haze, Math.min(1, (sizeOf(c) - Math.hypot(c.u - me.u, c.v - me.v, c.y - me.y)) / 2.2));
  fade(hud.haze, haze * 0.72);
}

const flight = { u: 0, v: 0, y: 0, along: 0 };

function flyHint(me) {
  const { stage } = drop;
  if (stage === 'plane') return planeAt(drop.plane, flight).along > -170 ? 'Space to jump!' : 'Get ready to jump';
  if (stage === 'fall') return highOver(me) > 130 ? 'Steer with W A S D to the ring' : 'Space to open the parachute';
  if (stage !== 'chute') return '';
  const off = Math.hypot(me.u - drop.tu, me.v - drop.tv);
  if (off < RING - 2) return 'Good! Hold S to stay over the ring';
  return highOver(me) < 40 ? 'Get to the ring!' : 'W to go faster, S to slow down';
}

function syncKit(hud) {
  const me = field.me;
  const gun = GUNS[kit.gun];
  const stock = held();
  if (!stock) return;
  text(hud.gun, kit.lob ? THROW_NAMES[kit.pick] : gun.name);
  paint(hud.gun, 'color', kit.lob ? WHITE : TIERS[gun.tier].tone);
  text(hud.mag, kit.lob ? String(kit.throws[kit.pick]) : gun.melee ? '' : String(stock.mag));
  text(hud.reserve, kit.lob ? '' : gun.knife ? 'Right click stabs' : gun.melee ? 'Left click to dig' : `/ ${stock.reserve}`);
  paint(hud.mag, 'color', !kit.lob && stock.mag <= gun.mag * 0.25 ? FOE : WHITE);
  fill(hud.load, kit.lob || gun.melee ? 1 : kit.reload > 0 ? kit.reload : stock.mag / gun.mag);
  const squads = !!field.task?.squads;
  present(hud.duelRows, squads);
  present(hud.plainRows, !squads);
  if (squads) {
    text(hud.money, `$${wallet.cash.toLocaleString('en-US')}`);
    present(hud.toolRow, wallet.tool);
  }
  hud.slots.forEach((el, i) => present(el, i < kit.slots.length));
  hud.bombs.forEach((el, i) => present(el, !squads || THROWS[i] !== 'mine'));
  kit.slots.forEach((item, i) => {
    const el = hud.slots[i];
    const active = i === kit.at && !kit.lob;
    const dry = !item || item.mag + item.reserve === 0;
    text(el, `${i + 1} ${item ? GUNS[item.id].short : ''}`);
    paint(el, 'borderColor', item ? TIERS[GUNS[item.id].tier].tone : 'rgba(255,255,255,0.12)');
    if (el.active === active && el.dry === dry) return;
    el.active = active;
    el.dry = dry;
    el.style.background = active ? 'rgba(255,255,255,0.9)' : 'rgba(9,13,18,0.6)';
    el.style.color = active ? '#0b131a' : dry ? 'rgba(255,255,255,0.35)' : '#ffffff';
    el.style.textShadow = active ? 'none' : '';
  });
  THROWS.forEach((id, i) => {
    const el = hud.bombs[i];
    const n = kit.throws[id];
    text(el.children[1], String(n));
    paint(el, 'background', kit.pick !== id ? 'transparent' : kit.lob ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.14)');
    fade(el, n ? 1 : 0.35);
  });
  present(hud.revive, kit.revives > 0);
  hud.heals.forEach((el, i) => paint(el, 'color', i < kit.heals ? 'rgb(143,232,166)' : 'rgba(255,255,255,0.2)'));
  const spare = kit.bag.reduce((n, x) => n + (x ? 1 : 0), 0);
  text(hud.stash, spare ? `${spare} more` : '');
  const k = field.strike;
  const coming = k.at > 0;
  text(hud.strike, coming ? (field.time < k.at ? 'Jet on its way' : 'Bombs away') : kit.radios > 1 ? `Ready ×${kit.radios}` : kit.radios ? 'Ready' : 'Find a radio');
  paint(hud.strike, 'color', coming ? AMBER : kit.radios ? TIERS.gold.tone : 'rgba(255,255,255,0.5)');
  number(hud.health, Math.max(0, Math.ceil(me.alive ? me.hp : 0)));
  fill(hud.healthBar, me.alive ? me.hp / 100 : 0);
  paint(hud.healthBar, 'background', me.hp > 45 ? 'rgb(143,211,166)' : me.hp > 22 ? AMBER : FOE);
  fill(hud.armorBar, me.alive ? me.armor / 100 : 0);
  fade(hud.armorRow, me.alive && me.armor > 1 ? 1 : 0);
  number(hud.kills, game.kills);
  number(hud.coins, game.earned);
  let hint = '';
  if (me.alive && !me.down && !field.over) {
    const prompt = tankPrompt(me);
    const struck = field.struck && field.time - field.struck.at < 1.6 && field.struck.at <= field.time ? field.struck.prop : null;
    if (me.air) hint = flyHint(me);
    else if (me.seat) hint = tankHint();
    else if (kit.healing > 0) hint = 'Healing';
    else if (field.time < me.burnUntil) hint = 'You are on fire! Get away from the flames';
    else if (kit.patient) hint = kit.helping > 0 ? `Helping ${kit.patient.human || 'your friend'} up` : `F to help ${kit.patient.human || 'your friend'} up`;
    else if (kit.search > 0) hint = kit.chest?.type === 'set' ? 'Setting the bomb. Stand still' : kit.chest?.type === 'stop' ? 'Stopping the bomb. Stand still' : 'Setting the charge';
    else if (kit.chest) hint = kit.chest.type === 'set' ? 'F to set the bomb' : kit.chest.type === 'stop' ? 'F to stop the bomb' : kit.chest.type === 'fuel' ? 'F to set a charge' : kit.chest.type === 'supply' ? 'F to open the supply crate' : kit.chest.type === 'body' ? (squads ? `F to take the ${GUNS[kit.chest.items[0]?.id]?.name.toLowerCase()}` : 'F to search the soldier') : kit.chest.looted ? 'F to open the empty chest' : 'F to open the chest';
    else if (kit.door) hint = kit.door.want ? 'F to close the door' : 'F to open the door';
    else if (prompt) hint = prompt;
    else if (kit.holding) hint = kit.toss !== 'mine' ? 'Let go to throw' : kit.spot?.ok ? 'Let go to place the mine' : 'The mine does not fit here';
    else if (kit.lob && kit.throwing === 0) hint = 'Hold left click to aim · Scroll to change';
    else if (gun.melee) hint = struck ? `${nameOf(struck)}${struck.dead ? ' destroyed' : ` ${Math.ceil(leftOf(struck) * 100)}%`}` : '';
    else if (field.time < kit.powerUntil && field.time > kit.powerUntil - 5) hint = 'Strong bullets run out soon';
    else if (kit.reload > 0) hint = 'Reloading';
    else if (struck) hint = struck.dead ? `${nameOf(struck)} destroyed` : `${nameOf(struck)} ${Math.ceil(leftOf(struck) * 100)}%`;
    else if (squads && field.task.phase === 'live' && wallet.closed && canShop()) hint = 'B to buy';
    else if (me.hp < 45 && kit.heals > 0) hint = 'H to heal';
    else if (field.time - kit.healed < 1.6) hint = 'First aid kit picked up';
    else if (me.hp < 30 && !gun.melee && !squads) hint = 'Find a white first aid kit';
    else if (stock.mag === 0 && stock.reserve === 0) hint = squads ? 'No ammo. Take another gun' : 'No ammo. Switch guns or search fallen soldiers';
    else if (field.time - kit.picked < 1.6) hint = 'Ammo picked up';
    else if (stock.mag <= gun.mag * 0.25 && gun.mag > 5) hint = 'R to reload';
  }
  if (bag.open) hint = '';
  if (hint) text(hud.hint, hint);
  const low = !!me.air;
  if (hud.hint.low !== low) {
    hud.hint.low = low;
    hud.hint.style.marginTop = low ? '16vh' : '';
  }
  show(hud.hint, !!hint);
  const hit = field.struck && field.time - field.struck.at < 1.6 && field.struck.at <= field.time && !me.seat ? field.struck.prop : null;
  const mending = kit.helping > 0 && kit.patient;
  show(hud.searchRow, kit.search > 0 || kit.healing > 0 || !!mending || !!hit);
  if (kit.healing > 0) fill(hud.search, kit.healing);
  else if (mending) fill(hud.search, kit.patient.lift || 0);
  else if (kit.search > 0) fill(hud.search, kit.search);
  else if (hit) fill(hud.search, leftOf(hit));
  const hurt = me.alive && !!me.down && !field.over;
  const down = !me.alive && !field.over;
  const missed = me.missed > field.time - 6 && Math.abs(me.missed - me.diedAt) < 0.5;
  show(hud.down, down || hurt);
  show(hud.liftRow, hurt && me.lift > 0);
  show(hud.downHelp, hurt);
  if (hurt) {
    text(hud.downTitle, me.knocks >= CHANCES ? 'Knocked down. Next time you are out' : 'You are knocked down');
    const helper = field.soldiers.reduce((best, s) => (s.alive && !s.down && s !== me && s.team === me.team && Math.hypot(s.u - me.u, s.v - me.v) < best ? Math.hypot(s.u - me.u, s.v - me.v) : best), 999);
    text(hud.downText, me.lift > 0 ? 'A teammate is helping you up' : helper < 110 ? `Help is ${Math.round(helper)} m away · ${Math.max(0, Math.ceil(me.down - field.time))}` : `Nobody is near · ${Math.max(0, Math.ceil(me.down - field.time))}`);
    fill(hud.liftBar, me.lift || 0);
    text(hud.downHelp, kit.revives ? 'Hold H to get up by yourself · Hold F to give up' : 'Hold F to give up');
    if (kit.selfUp > 0) {
      show(hud.liftRow, true);
      fill(hud.liftBar, kit.selfUp);
    }
  } else if (down) text(hud.downTitle, missed ? 'You missed the landing zone' : 'You are out');
  if (down && field.task?.squads) {
    const mate = watched();
    text(hud.downText, mate ? `Watching ${mate.human || 'a friend'} · Click for the next one` : 'You play again in the next round');
  } else if (down) text(hud.downText, (field.task?.canReturn ? battle.mission.id !== 'survive' || field.tickets > 0 : field.attacker === 1 || field.tickets > 0) ? `${missed ? 'Jump again' : jumps(me.team) ? `Back at the ${checkpoint().name.toLowerCase()}` : 'Back'} in ${Math.max(1, Math.ceil(me.respawnAt - field.time))}` : 'No reinforcements left');
}

function syncLines(hud) {
  const list = game.awards;
  const t = game.time;
  while (list.length && t - list[0].at > AWARD_TIME) list.shift();
  const from = Math.max(0, list.length - LINES);
  for (let i = 0; i < LINES; i++) {
    const el = hud.lines[i];
    const award = list[from + i];
    if (!award) {
      show(el, false);
      continue;
    }
    if (el.hudAward !== award) {
      el.hudAward = award;
      el.children[0].textContent = award.coins ? `+${award.coins.toLocaleString('en-US')}` : '';
      el.children[1].textContent = award.text;
    }
    fade(el, Math.min(1, (AWARD_TIME - (t - award.at)) * 2));
  }
}

const PLATE_REACH = MAP_REACH * 1.05 + 26;
const plateNow = { canvas: null, u: 0, v: 0, scale: 0, id: -1, changes: -1, at: -10 };

function mapPlate(scale) {
  const p = plateNow;
  const me = field.me;
  const t = field.time;
  const stale = p.changes !== nav.changes && (t - p.at > 0.8 || t < p.at);
  if (p.canvas && p.id === battle.id && p.scale === scale && !stale && Math.abs(me.u - p.u) < 24 && Math.abs(me.v - p.v) < 24) return p;
  p.canvas ??= document.createElement('canvas');
  const wide = Math.ceil(PLATE_REACH * 2 * scale);
  p.canvas.width = wide;
  p.canvas.height = wide;
  Object.assign(p, { u: me.u, v: me.v, scale, id: battle.id, changes: nav.changes, at: t });
  const ctx = p.canvas.getContext('2d');
  const X = (u) => (u - p.u + PLATE_REACH) * scale;
  const Y = (v) => (v - p.v + PLATE_REACH) * scale;
  if (road.points.length) {
    ctx.beginPath();
    road.points.forEach((q, i) => (i ? ctx.lineTo(X(q.u), Y(q.v)) : ctx.moveTo(X(q.u), Y(q.v))));
    ctx.lineWidth = Math.max(2.4, 4.6 * scale);
    ctx.strokeStyle = 'rgba(178,146,104,0.5)';
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(196,206,204,0.62)';
  ctx.beginPath();
  for (const b of nav.solids) {
    if (b.h < 0.6 || b.gone || b.exact || b.veil || b.bush || b.low > 1.7 || Math.abs(b.u - p.u) - b.hw - b.hd > PLATE_REACH || Math.abs(b.v - p.v) - b.hw - b.hd > PLATE_REACH) continue;
    for (let i = 0; i < 4; i++) {
      const x = i === 0 || i === 3 ? -b.hw : b.hw;
      const z = i < 2 ? -b.hd : b.hd;
      const u = b.u + x * b.c + z * b.s;
      const v = b.v - x * b.s + z * b.c;
      if (i) ctx.lineTo(X(u), Y(v));
      else ctx.moveTo(X(u), Y(v));
    }
    ctx.closePath();
  }
  ctx.fill();
  return p;
}

function drawMap(canvas) {
  const size = canvas.mapSize;
  if (!size) return;
  const ctx = canvas.getContext('2d');
  const me = field.me;
  const dpr = canvas.width / size;
  const half = size / 2;
  const k = half / MAP_REACH;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.beginPath();
  ctx.arc(half, half, half - 2, 0, TAU);
  ctx.clip();
  ctx.fillStyle = 'rgba(24,38,40,0.82)';
  ctx.fillRect(0, 0, size, size);
  const sin = Math.sin(me.yaw);
  const cos = Math.cos(me.yaw);
  const X = (u, v) => half - ((u - me.u) * cos - (v - me.v) * sin) * k;
  const Y = (u, v) => half - ((u - me.u) * sin + (v - me.v) * cos) * k;
  const goal = me.air && drop.stage ? { u: drop.tu, v: drop.tv, radius: RING } : sectorNow();
  if (!field.over && !field.task?.flags && !field.task?.sites) {
    ctx.beginPath();
    ctx.arc(X(goal.u, goal.v), Y(goal.u, goal.v), goal.radius * k, 0, TAU);
    ctx.fillStyle = 'rgba(255,205,96,0.16)';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(255,211,107,0.85)';
    ctx.stroke();
  }
  const plate = mapPlate(k * dpr);
  const du = plate.u - PLATE_REACH - me.u;
  const dv = plate.v - PLATE_REACH - me.v;
  ctx.save();
  ctx.transform((-cos * k) / plate.scale, (-sin * k) / plate.scale, (sin * k) / plate.scale, (-cos * k) / plate.scale, half + k * (sin * dv - cos * du), half - k * (sin * du + cos * dv));
  ctx.drawImage(plate.canvas, 0, 0);
  ctx.restore();
  for (const d of doors.list) {
    if (d.broken) continue;
    const hu = (Math.cos(d.turn) * d.wide) / 2;
    const hv = (-Math.sin(d.turn) * d.wide) / 2;
    ctx.beginPath();
    ctx.moveTo(X(d.u - hu, d.v - hv), Y(d.u - hu, d.v - hv));
    ctx.lineTo(X(d.u + hu, d.v + hv), Y(d.u + hu, d.v + hv));
    ctx.lineWidth = d.open > 0.5 ? 1.2 : 3;
    ctx.setLineDash(d.open > 0.5 ? [2.5, 3] : []);
    ctx.strokeStyle = AMBER;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const tank = field.tank;
  if (tank && !tank.dead) {
    const x = X(tank.u, tank.v);
    const y = Y(tank.u, tank.v);
    const off = Math.hypot(x - half, y - half);
    const pull = off > half - 9 ? (half - 9) / off : 1;
    ctx.save();
    ctx.translate(half + (x - half) * pull, half + (y - half) * pull);
    ctx.rotate(me.yaw - tank.yaw);
    ctx.fillStyle = tank.used ? FRIEND : '#8ce8a6';
    ctx.fillRect(-3.4, -5.6, 6.8, 11.2);
    ctx.fillRect(-0.9, -9.5, 1.8, 6);
    ctx.restore();
  }
  for (const c of nav.chests) {
    if (c.looted || c.dead || (c.u - me.u) ** 2 + (c.v - me.v) ** 2 > 900) continue;
    ctx.fillStyle = c.seen ? 'rgba(255,255,255,0.5)' : AMBER;
    ctx.fillRect(X(c.u, c.v) - 2.4, Y(c.u, c.v) - 2.4, 4.8, 4.8);
  }
  ctx.fillStyle = 'rgba(255,211,107,0.75)';
  for (const b of bodies.list) {
    if (b.looted || (b.u - me.u) ** 2 + (b.v - me.v) ** 2 > 3600) continue;
    ctx.beginPath();
    ctx.arc(X(b.u, b.v), Y(b.u, b.v), 1.8, 0, TAU);
    ctx.fill();
  }
  ctx.fillStyle = 'rgb(143,232,166)';
  for (const m of meds) {
    if (field.time < m.at || (m.u - me.u) ** 2 + (m.v - me.v) ** 2 > 3600) continue;
    const x = X(m.u, m.v);
    const y = Y(m.u, m.v);
    ctx.fillRect(x - 3.5, y - 1.2, 7, 2.4);
    ctx.fillRect(x - 1.2, y - 3.5, 2.4, 7);
  }
  for (const q of tags.list) {
    if (q.team !== me.team) continue;
    let x = X(q.u, q.v) - half;
    let y = Y(q.u, q.v) - half;
    const off = Math.hypot(x, y);
    const pull = off > half - 9 ? (half - 9) / off : 1;
    x = half + x * pull;
    y = half + y * pull;
    ctx.beginPath();
    ctx.arc(x, y, 4.6, 0, TAU);
    ctx.lineWidth = 2;
    ctx.strokeStyle = MARK_TONE;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 1.6, 0, TAU);
    ctx.fillStyle = MARK_TONE;
    ctx.fill();
  }
  for (const m of mines.list) {
    if (m.team !== me.team) continue;
    const x = X(m.u, m.v);
    const y = Y(m.u, m.v);
    ctx.beginPath();
    ctx.moveTo(x, y - 4);
    ctx.lineTo(x + 3.6, y + 2.6);
    ctx.lineTo(x - 3.6, y + 2.6);
    ctx.fillStyle = '#8fd0ff';
    ctx.fill();
  }
  for (const c of supply.list) {
    if (c.looted) continue;
    let x = X(c.u, c.v) - half;
    let y = Y(c.u, c.v) - half;
    const off = Math.hypot(x, y);
    const pull = off > half - 8 ? (half - 8) / off : 1;
    x = half + x * pull;
    y = half + y * pull;
    ctx.fillStyle = TIERS.gold.tone;
    ctx.fillRect(x - 4, y - 4, 8, 8);
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = '#1a1406';
    ctx.strokeRect(x - 4, y - 4, 8, 8);
  }
  for (const s of field.soldiers) {
    if (!s.alive || s === me || s.inside) continue;
    const foe = s.team !== me.team;
    if (foe && field.time - (s.spottedAt ?? -9) > 1.5) continue;
    const x = X(s.u, s.v);
    const y = Y(s.u, s.v);
    if ((x - half) ** 2 + (y - half) ** 2 > (half - 4) ** 2) continue;
    ctx.beginPath();
    ctx.arc(x, y, foe ? 3.4 : 2.8, 0, TAU);
    ctx.fillStyle = foe ? FOE : FRIEND;
    ctx.fill();
  }
  field.task?.sites?.forEach((q) => {
    let x = X(q.u, q.v) - half;
    let y = Y(q.u, q.v) - half;
    const off = Math.hypot(x, y);
    const pull = off > half - 12 ? (half - 12) / off : 1;
    x = half + x * pull;
    y = half + y * pull;
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, TAU);
    ctx.fillStyle = 'rgba(9,13,18,0.75)';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = AMBER;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(q.letter, x, y + 0.5);
  });
  const bomb = field.task?.bomb;
  if (bomb && bomb.by !== me && (bomb.state === 'planted' || (field.attacker === 0 && bomb.state !== 'gone'))) {
    let x = X(bomb.u, bomb.v) - half;
    let y = Y(bomb.u, bomb.v) - half;
    const off = Math.hypot(x, y);
    const pull = off > half - 8 ? (half - 8) / off : 1;
    x = half + x * pull;
    y = half + y * pull;
    ctx.fillStyle = bomb.state === 'planted' ? FOE : AMBER;
    ctx.fillRect(x - 3.5, y - 3.5, 7, 7);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = '#ffffff';
    ctx.strokeRect(x - 3.5, y - 3.5, 7, 7);
  }
  field.task?.flags?.forEach((f, i) => {
    let x = X(f.u, f.v) - half;
    let y = Y(f.u, f.v) - half;
    const off = Math.hypot(x, y);
    const pull = off > half - 10 ? (half - 10) / off : 1;
    x = half + x * pull;
    y = half + y * pull;
    ctx.fillStyle = i === 0 ? FRIEND : FOE;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x - 3, y + 7);
    ctx.lineTo(x - 3, y - 7);
    ctx.lineTo(x + 7, y - 3.4);
    ctx.lineTo(x - 3, y);
    ctx.stroke();
    ctx.fill();
  });
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(half, half - 7);
  ctx.lineTo(half + 5, half + 6);
  ctx.lineTo(half, half + 3);
  ctx.lineTo(half - 5, half + 6);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(half, half, half - 1.5, 0, TAU);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.stroke();
  if (!field.over && !field.task?.flags && !field.task?.sites) {
    const du = X(goal.u, goal.v) - half;
    const dv = Y(goal.u, goal.v) - half;
    const d = Math.hypot(du, dv);
    if (d > half - 8) {
      const a = Math.atan2(dv, du);
      ctx.beginPath();
      ctx.arc(half + Math.cos(a) * (half - 7), half + Math.sin(a) * (half - 7), 4.5, 0, TAU);
      ctx.fillStyle = AMBER;
      ctx.fill();
    }
  }
}

export function syncInfantryHud(camera, size, dt) {
  const hud = nodes.hud;
  if (!hud || !field.me) return;
  present(hud.root, true);
  seen.camera = camera;
  syncSector(hud);
  syncGoal(hud, camera, size);
  syncFlags(hud, camera, size);
  syncSites(hud, camera, size);
  syncShop();
  syncTable();
  syncScan(hud, camera, size);
  syncSupply(hud, camera, size);
  syncTags(hud, camera, size);
  syncMates(hud, camera, size);
  spotFoes();
  syncTank(hud);
  syncAim(hud, size, dt);
  syncHurt(hud);
  syncKit(hud);
  syncLines(hud);
  syncFeed();
  if (field.time - seen.mapAt > 0.033 || seen.mapAt > field.time) {
    seen.mapAt = field.time;
    drawMap(hud.map);
  }
}

