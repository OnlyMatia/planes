import * as THREE from 'three';
import { game } from './game.js';
import { eyeOf, field, heightOf, place, sectorNow } from './infantry.js';
import { angleGap } from './infantryAi.js';
import { GUN_ORDER, GUNS, STRIKE_COOLDOWN } from './infantryGuns.js';
import { SECTORS } from './infantryLayout.js';
import { clearLine, nav } from './infantryNav.js';
import { kit, onFriend } from './infantryPlayer.js';
import { createProjection, fade, fill, move, number, paint, present, project, show, text } from './mapHud.js';
import { playMark, playSector } from './sfxInfantry.js';

export const nodes = { hud: null };
export const MATES = 14;
export const FOE_MARKS = 12;
export const HURTS = 4;
export const LINES = 4;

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
}

function syncSector(hud) {
  const goal = sectorNow();
  const done = field.sector >= SECTORS.length;
  text(hud.sector, done ? 'Base captured' : goal.name);
  fill(hud.progress, done ? 1 : field.progress);
  const me = field.me;
  const inside = !done && me.alive && Math.hypot(me.u - goal.u, me.v - goal.v) < goal.radius;
  let state = 'Attack';
  if (done) state = 'Victory';
  else if (field.contested) state = 'Contested';
  else if (field.attackers > 0) state = 'Capturing';
  text(hud.state, `${state}${inside ? ' · you are in the zone' : ''}`);
  paint(hud.state, 'color', field.contested ? AMBER : field.attackers > 0 ? FRIEND : WHITE);
  hud.steps.forEach((el, i) => paint(el, 'background', i < field.sector ? FRIEND : i === field.sector ? WHITE : 'rgba(255,255,255,0.22)'));
  number(hud.tickets, field.tickets);
  paint(hud.tickets, 'color', field.tickets < 25 ? FOE : WHITE);
  if (field.sector !== seen.sector) {
    seen.sector = field.sector;
    playSector();
  }
  const age = field.time - field.notice.at;
  const on = field.notice.text && age < 4.5;
  if (on) text(hud.notice, field.notice.text);
  fade(hud.notice, on ? Math.min(1, age * 5, (4.5 - age) * 1.6) : 0);
}

function syncGoal(hud, camera, size) {
  const me = field.me;
  const goal = sectorNow();
  if (field.sector >= SECTORS.length || !me.alive) {
    show(hud.goal, false);
    return;
  }
  const d = Math.hypot(goal.u - me.u, goal.v - me.v);
  place(goal.u, me.y + 5 + d * 0.03, goal.v, point);
  const at = project(point, camera, size, view);
  fade(hud.goal, d < goal.radius * 0.7 ? 0 : 0.95 - 0.5 * kit.aim);
  move(hud.goal, at.sx, at.sy);
  const m = Math.round(Math.max(0, d - goal.radius) / 5) * 5;
  text(hud.goalText, m > 0 ? `${m} m` : 'Zone');
}

function syncMates(hud, camera, size) {
  const me = field.me;
  near.length = 0;
  if (me.alive) {
    for (const s of field.soldiers) {
      if (s === me || !s.alive || s.team !== me.team) continue;
      const d = (s.u - me.u) ** 2 + (s.v - me.v) ** 2;
      if (d < 8100) near.push({ s, d });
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
  }
}

function syncFoes(hud, camera, size) {
  const me = field.me;
  const t = field.time;
  if (t - seen.spotAt > 0.2 || seen.spotAt > t) {
    seen.spotAt = t;
    if (me.alive) {
      const y = eyeOf(me);
      for (const s of field.soldiers) {
        if (!s.alive || s.team === me.team) continue;
        const d = Math.hypot(s.u - me.u, s.v - me.v);
        if (d < SPOT_REACH && clearLine(me.u, y, me.v, s.u, s.y + heightOf(s) - 0.12, s.v)) s.spottedAt = t;
      }
    }
  }
  let n = 0;
  if (me.alive) {
    for (const s of field.soldiers) {
      if (n >= FOE_MARKS) break;
      if (!s.alive || s.team === me.team || t - (s.spottedAt ?? -9) > 0.7) continue;
      place(s.u, eyeOf(s) + 0.52, s.v, point);
      const at = project(point, camera, size, view);
      if (!at.onScreen) continue;
      move(hud.foes[n], at.sx, at.sy);
      fade(hud.foes[n], 0.9 - 0.45 * kit.aim);
      n += 1;
    }
  }
  for (let i = n; i < FOE_MARKS; i++) show(hud.foes[i], false);
}

function syncAim(hud, size, dt) {
  const me = field.me;
  const gun = GUNS[kit.gun];
  const scoped = me.alive && gun.scope && kit.aim > 0.85;
  show(hud.scope, scoped);
  const on = me.alive && !field.over && kit.sprint < 0.5;
  fade(hud.cross, on ? Math.max(0, 1 - kit.aim * 1.7) * (kit.reload > 0 ? 0.35 : 1) : 0);
  seen.friendAt -= dt;
  if (seen.friendAt <= 0) {
    seen.friendAt = 0.08;
    const s = me.alive ? onFriend(me) : null;
    seen.friend = s && s.team === me.team ? s : null;
  }
  paint(hud.cross, 'color', seen.friend ? FRIEND : WHITE);
  show(hud.friend, !!seen.friend && !field.over);
  const loose = (gun.hip + (gun.aimed - gun.hip) * kit.aim) * (1 + Math.min(1, kit.speed / 5) * 0.7 + kit.air * 1.1) * (1 - me.crouch * 0.25) + kit.bloom;
  const gap = Math.round(Math.min(70, 4 + (loose / 1.257) * size.height * 1.05));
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
  const low = me.alive ? Math.max(0, 1 - me.hp / 55) : 0.4;
  fade(hud.red, Math.min(0.85, low * 0.75 + me.hurt * 0.16));
}

function syncKit(hud) {
  const me = field.me;
  const gun = GUNS[kit.gun];
  const stock = kit.stock[kit.gun];
  if (!stock) return;
  text(hud.gun, gun.name);
  number(hud.mag, stock.mag);
  number(hud.reserve, stock.reserve);
  paint(hud.mag, 'color', stock.mag <= gun.mag * 0.25 ? FOE : WHITE);
  fill(hud.load, kit.reload > 0 ? kit.reload : stock.mag / gun.mag);
  GUN_ORDER.forEach((id, i) => {
    const el = hud.slots[i];
    const active = id === kit.gun;
    const dry = kit.stock[id].mag + kit.stock[id].reserve === 0;
    if (el.active === active && el.dry === dry) return;
    el.active = active;
    el.dry = dry;
    el.style.background = active ? 'rgba(255,255,255,0.9)' : 'rgba(9,13,18,0.6)';
    el.style.color = active ? '#0b131a' : dry ? 'rgba(255,255,255,0.35)' : '#ffffff';
    el.style.textShadow = active ? 'none' : '';
  });
  hud.bombs.forEach((el, i) => paint(el, 'background', i < kit.grenades ? WHITE : 'rgba(255,255,255,0.2)'));
  const k = field.strike;
  const coming = k.at > 0;
  const left = Math.max(0, k.readyAt - field.time);
  text(hud.strike, coming ? (field.time < k.at ? 'Jet on its way' : 'Bombs away') : left > 0 ? `${Math.ceil(left)} s` : 'Ready');
  paint(hud.strike, 'color', coming ? AMBER : left > 0 ? 'rgba(255,255,255,0.65)' : 'rgb(140,232,166)');
  fill(hud.strikeBar, coming ? 1 : 1 - left / STRIKE_COOLDOWN);
  number(hud.health, Math.max(0, Math.ceil(me.alive ? me.hp : 0)));
  fill(hud.healthBar, me.alive ? me.hp / 100 : 0);
  paint(hud.healthBar, 'background', me.hp > 45 ? 'rgb(143,211,166)' : me.hp > 22 ? AMBER : FOE);
  number(hud.kills, game.kills);
  number(hud.coins, game.earned);
  let hint = '';
  if (me.alive && !field.over) {
    if (kit.reload > 0) hint = 'Reloading';
    else if (stock.mag === 0 && stock.reserve === 0) hint = 'No ammo. Switch guns or pick up green packs';
    else if (field.time - kit.picked < 1.6) hint = 'Ammo picked up';
    else if (stock.mag <= gun.mag * 0.25 && gun.mag > 5) hint = 'R to reload';
  }
  if (hint) text(hud.hint, hint);
  show(hud.hint, !!hint);
  const down = !me.alive && !field.over;
  show(hud.down, down);
  if (down) text(hud.downText, field.tickets > 0 ? `Back in ${Math.max(1, Math.ceil(me.respawnAt - field.time))}` : 'No reinforcements left');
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
  const goal = sectorNow();
  if (field.sector < SECTORS.length) {
    ctx.beginPath();
    ctx.arc(X(goal.u, goal.v), Y(goal.u, goal.v), goal.radius * k, 0, TAU);
    ctx.fillStyle = 'rgba(255,205,96,0.16)';
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(255,211,107,0.85)';
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(196,206,204,0.62)';
  const reach = MAP_REACH * 1.05;
  ctx.beginPath();
  for (const b of nav.solids) {
    if (b.h < 0.6 || Math.abs(b.u - me.u) - b.hw - b.hd > reach || Math.abs(b.v - me.v) - b.hw - b.hd > reach) continue;
    for (let i = 0; i < 4; i++) {
      const x = i === 0 || i === 3 ? -b.hw : b.hw;
      const z = i < 2 ? -b.hd : b.hd;
      const u = b.u + x * b.c + z * b.s;
      const v = b.v - x * b.s + z * b.c;
      if (i) ctx.lineTo(X(u, v), Y(u, v));
      else ctx.moveTo(X(u, v), Y(u, v));
    }
    ctx.closePath();
  }
  ctx.fill();
  for (const s of field.soldiers) {
    if (!s.alive || s === me) continue;
    const foe = s.team !== me.team;
    if (foe && field.time - (s.loud || -9) > 2.2 && !(s.chased > 0) && field.time - (s.spottedAt ?? -9) > 1.5) continue;
    const x = X(s.u, s.v);
    const y = Y(s.u, s.v);
    if ((x - half) ** 2 + (y - half) ** 2 > (half - 4) ** 2) continue;
    ctx.beginPath();
    ctx.arc(x, y, foe ? 3.4 : 2.8, 0, TAU);
    ctx.fillStyle = foe ? FOE : FRIEND;
    ctx.fill();
  }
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
  if (field.sector < SECTORS.length) {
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
  syncSector(hud);
  syncGoal(hud, camera, size);
  syncMates(hud, camera, size);
  syncFoes(hud, camera, size);
  syncAim(hud, size, dt);
  syncHurt(hud);
  syncKit(hud);
  syncLines(hud);
  if (field.time - seen.mapAt > 0.033 || seen.mapAt > field.time) {
    seen.mapAt = field.time;
    drawMap(hud.map);
  }
}

