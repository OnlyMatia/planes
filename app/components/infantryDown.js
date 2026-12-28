import { clamp, fallen, field, freeCover } from './infantry.js';
import { game } from './game.js';
import { floorAt, pushOut } from './infantryNav.js';
import { ask, net, tell } from './netState.js';
import { playHeal, playPickup } from './sfxInfantry.js';

export const BLEED = 26;
export const CHANCES = 2;
const CREW = 3;
const BOT_CRAWL = 0.5;
export const LIFT = 3;
export const RAISED = 70;
const HELP = 110;
const BUDDY = 32;
const KNOCK = 0.42;
const BOT_BLEED = 15;
const DOWN_HP = 45;
const MEDICS = 2;
const NEAR = 2.1;
const CRAWL = 0.85;
const QUIT = 1.1;
export const DRAG = 6.4;
export const SELF = 2.6;

export function canFall(s, head = false) {
  if (s.knocks >= CHANCES || field.task?.squads) return false;
  if (s.player && s.spare && !s.seat && !field.over) return true;
  if (s.seat || s.post || field.over || (!s.player && (head || Math.random() > KNOCK))) return false;
  const far = s.player ? HELP : BUDDY;
  return field.soldiers.some((o) => o !== s && o.alive && !o.down && o.team === s.team && !o.inside && Math.hypot(o.u - s.u, o.v - s.v) < far);
}

export function knock(s, by) {
  s.knocks += 1;
  s.down = field.time + (s.player ? BLEED : BOT_BLEED);
  s.hp = DOWN_HP;
  s.shield = field.time + (s.player ? 1 : 0.25);
  s.target = null;
  s.visible = false;
  s.reload = 0;
  s.throwing = 0;
  s.rescue = null;
  s.state = 'idle';
  s.path.length = 0;
  s.armor = 0;
  freeCover(s);
  s.lift = 0;
  s.downBy = by || null;
  s.burnUntil = 0;
  s.fallSide = Math.random() < 0.5 ? -1 : 1;
  tell('knock', s.id, by ? by.id : -1, s.fallSide, s.knocks);
  if (by && by === field.me && s !== by && s.team !== by.team) game.awards.push({ text: 'Enemy knocked down. Finish him or let him go', coins: 0, at: game.time });
}

export function release(s) {
  for (const b of field.soldiers) if (b.rescue === s) b.rescue = null;
  s.medic = null;
  s.down = 0;
  s.lift = 0;
}

export function raise(s, who) {
  release(s);
  s.hp = RAISED;
  s.raisedAt = field.time;
  s.raisedBy = who;
  s.shield = field.time + 2;
  tell('raise', s.id, who ? who.id : -1, RAISED);
}

const helping = (b, s) => b && b.alive && !b.down && !b.player && b.rescue === s && b.team === s.team;

function crawl(s, dt) {
  let gu = 0;
  let gv = 0;
  const to = s.medic;
  if (to && Math.hypot(to.u - s.u, to.v - s.v) > 1.6) {
    gu = to.u - s.u;
    gv = to.v - s.v;
  } else if (!to && s.struckAt > field.time - 20) {
    gu = s.u - s.struckU;
    gv = s.v - s.struckV;
  }
  const l = Math.hypot(gu, gv);
  const pace = l > 0.1 && s.lift <= 0 && s.fall > 0.9 ? BOT_CRAWL : 0;
  const k = 1 - Math.exp(-dt * 4);
  s.vu += ((l > 0.1 ? gu / l : 0) * pace - s.vu) * k;
  s.vv += ((l > 0.1 ? gv / l : 0) * pace - s.vv) * k;
  if (pace) s.yaw += Math.atan2(Math.sin(Math.atan2(gu, gv) - s.yaw), Math.cos(Math.atan2(gu, gv) - s.yaw)) * Math.min(1, dt * 2);
  const run = Math.hypot(s.vu, s.vv) * dt;
  if (run < 1e-5) return;
  s.u += s.vu * dt;
  s.v += s.vv * dt;
  s.stride += run * DRAG;
  pushOut(s, 0.3, s.y);
  s.y += clamp((floorAt(s.u, s.v, s.y, 0.12) - s.y) * (1 - Math.exp(-dt * 12)), -dt * 5, dt * 2);
}

function callCrew(s) {
  const crew = field.soldiers.filter((b) => helping(b, s));
  while (crew.length < CREW) {
    const b = findMedic(s);
    if (!b) break;
    Object.assign(b, { rescue: s, rescueAt: 0, stopped: false });
    crew.push(b);
  }
  let best = null;
  for (const b of crew) if (!best || Math.hypot(b.u - s.u, b.v - s.v) < Math.hypot(best.u - s.u, best.v - s.v)) best = b;
  return best;
}

function findMedic(s) {
  let best = null;
  let least = s.player ? HELP : BUDDY;
  if (!s.player) {
    let busy = 0;
    for (const b of field.soldiers) if (b.team === s.team && b.rescue && !b.rescue.player) busy += 1;
    if (busy >= MEDICS) return null;
  }
  for (const b of field.soldiers) {
    if (b === s || !b.alive || b.down || b.player || b.team !== s.team || b.seat || b.inside || b.post || b.carry || b.board || b.rescue || (!s.player && b.visible)) continue;
    const d = Math.hypot(b.u - s.u, b.v - s.v) + Math.abs(b.y - s.y);
    if (d < least) {
      least = d;
      best = b;
    }
  }
  return best;
}

export const besideDown = (b, s) => Math.hypot(b.u - s.u, b.v - s.v) < (b.stopped ? 9 : NEAR);

export function updateDown(dt) {
  const t = field.time;
  for (const s of field.soldiers) {
    if (!s.down) continue;
    if (!s.alive) {
      release(s);
      continue;
    }
    if (t >= s.down) {
      const by = s.downBy;
      release(s);
      fallen(s, by, false);
      continue;
    }
    if (!helping(s.medic, s) && t > (s.askAt || 0)) {
      if (s.askAt > t + 2) s.askAt = 0;
      s.askAt = t + (s.player ? 0.3 : 1);
      s.medic = s.player ? callCrew(s) : findMedic(s);
      if (s.medic && s.medic.rescue !== s) Object.assign(s.medic, { rescue: s, rescueAt: 0, stopped: false });
    }
    if (!s.player) crawl(s, dt);
    let hands = 0;
    let who = null;
    for (const b of s.player ? field.soldiers : [s.medic]) {
      if (!helping(b, s) || !besideDown(b, s)) continue;
      hands += 1;
      if (!who || b === s.medic) who = b;
    }
    for (const o of field.soldiers) if (o.helping === s && t < o.helpUntil && o.alive && !o.down && Math.hypot(o.u - s.u, o.v - s.v) < 3.4) who = o;
    s.lift = clamp((s.lift || 0) + (who ? (dt / LIFT) * (1 + 0.35 * Math.max(0, hands - 1)) : -dt * 0.5), 0, 1);
    if (who) s.down = Math.max(s.down, t + 1.5);
    if (s.lift >= 1) raise(s, who);
  }
}

export function layLow(me, kit, keys, dt, radius) {
  Object.assign(kit, { reload: 0, throwing: 0, holding: false, healing: 0, mantle: null, search: 0, swing: 0, fired: false, chest: null });
  kit.arc.points.length = 0;
  const ease = Math.exp(-dt * 9);
  kit.aim *= ease;
  kit.sprint *= ease;
  kit.air = 0;
  me.vy = 0;
  me.crouch += (1 - me.crouch) * (1 - ease);
  const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  const s = (keys.KeyA ? 1 : 0) - (keys.KeyD ? 1 : 0);
  const long = Math.hypot(f, s) || 1;
  const su = Math.sin(me.yaw);
  const cv = Math.cos(me.yaw);
  me.vu += (((su * f + cv * s) / long) * CRAWL - me.vu) * (1 - ease);
  me.vv += (((cv * f - su * s) / long) * CRAWL - me.vv) * (1 - ease);
  me.u += me.vu * dt;
  me.v += me.vv * dt;
  pushOut(me, radius, me.y, 0.8, true);
  me.stride += Math.hypot(me.vu, me.vv) * dt * DRAG;
  me.y += (floorAt(me.u, me.v, me.y + 0.2, 0.2, true) - me.y) * (1 - Math.exp(-dt * 12));
  kit.speed = Math.hypot(me.vu, me.vv);
  if (kit.revives > 0) {
    kit.selfUp = keys.KeyH ? (kit.selfUp || 0) + dt / SELF : 0;
    if (kit.selfUp >= 1) {
      kit.selfUp = 0;
      kit.revives = 0;
      me.spare = false;
      if (net.role === 'client') ask('selfup');
      else raise(me, me);
      playHeal();
      return;
    }
  }
  kit.quit = keys.KeyF ? (kit.quit || 0) + dt / QUIT : 0;
  if (kit.quit < 1) return;
  kit.quit = 0;
  if (net.role === 'client') ask('giveup');
  else me.down = field.time;
}

export function helpUp(me, kit, press, dt) {
  let near = null;
  let best = NEAR + 0.2;
  for (const s of field.soldiers) {
    if (!s.down || s === me || s.team !== me.team || Math.abs(s.y - me.y) > 1.6) continue;
    const d = Math.hypot(s.u - me.u, s.v - me.v);
    if (d < best) {
      best = d;
      near = s;
    }
  }
  if (near !== kit.patient) kit.helping = 0;
  kit.patient = near;
  if (!near) return;
  if (press.use && !kit.helping) {
    kit.helping = 0.0001;
    kit.reload = 0;
  }
  press.use = false;
  if (!kit.helping) return;
  kit.helping += dt;
  kit.readyAt = Math.max(kit.readyAt, field.time + 0.25);
  me.helping = near;
  me.helpUntil = field.time + 0.5;
  if (field.time > (kit.helpAt || 0)) {
    kit.helpAt = field.time + 0.15;
    ask('help', near.id);
  }
}

export function raised(s) {
  if (s === field.me) playPickup();
}
