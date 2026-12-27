import { game } from './game.js';
import { clamp, eyeOf, field, place, rand, respawn } from './infantry.js';
import { callStrike, launchRocket, shoot, throwShell } from './infantryFight.js';
import { GRENADE_FUSE, GRENADE_GAP, GRENADES, GUN_ORDER, GUNS } from './infantryGuns.js';
import { castRay, floorAt, isHard, pushOut } from './infantryNav.js';
import { settings } from './settings.js';
import { strideLength } from './soldierModel.js';
import { playEmpty, playKit, playPickup, playRadio, playShot, playStep, playThrow } from './sfxInfantry.js';

const LOOK = 0.0021;
const WALK = 4.2;
const SPRINT = 6.7;
const CROUCH = 2.1;
const AIMED = 2.5;
const GRAVITY = 14;
const JUMP = 4.7;
const RADIUS = 0.36;
const HEAL_AFTER = 5;
const HEAL = 20;
const dir = { u: 0, y: 0, v: 0 };
const stepSpot = { x: 0, y: 0, z: 0 };

export const kit = {
  gun: 'rifle', last: 'rifle', next: null, stock: {}, grenades: GRENADES, fireAt: 0, held: false, switchAt: -10, readyAt: 0, bloom: 0,
  aim: 0, sprint: 0, air: 0, land: 0, bob: 0, reload: 0, cycle: 0, recoil: 0, fired: false, throwing: 0, tossed: false, throwAt: 0,
  lookX: 0, lookY: 0, riseP: 0, riseY: 0, climb: 0, speed: 0, lift: 0, deadFor: 0, picked: -10, dry: -10,
};

export const press = { fire: false, reload: false, grenade: false, strike: false, jump: false, crouch: false, slot: -1, wheel: 0, rocket: false };

export function refill() {
  for (const id of GUN_ORDER) kit.stock[id] = { mag: GUNS[id].mag, reserve: GUNS[id].reserve };
  kit.grenades = GRENADES;
}

export function resetKit() {
  refill();
  Object.assign(kit, { gun: 'rifle', last: 'lmg', next: null, fireAt: 0, held: false, readyAt: 0, bloom: 0, aim: 0, sprint: 0, air: 0, land: 0, reload: 0, cycle: 0, recoil: 0, fired: false, throwing: 0, throwAt: 0, riseP: 0, riseY: 0, climb: 0, speed: 0, lift: 0, picked: -10, dry: -10 });
  clearPress();
}

export function clearPress() {
  Object.assign(press, { fire: false, reload: false, grenade: false, strike: false, jump: false, crouch: false, slot: -1, wheel: 0, rocket: false });
}

export function aimDirection(yaw, pitch, out = dir) {
  const c = Math.cos(pitch);
  out.u = Math.sin(yaw) * c;
  out.y = Math.sin(pitch);
  out.v = Math.cos(yaw) * c;
  return out;
}

function swap(id) {
  if (!GUNS[id] || id === kit.gun) return;
  kit.last = kit.gun;
  kit.gun = id;
  kit.reload = 0;
  kit.cycle = 0;
  kit.bloom = 0;
  kit.readyAt = field.time + GUNS[id].raise + 0.38;
  playKit('swap');
}

function startReload() {
  const gun = GUNS[kit.gun];
  const stock = kit.stock[kit.gun];
  if (kit.reload > 0 || kit.throwing > 0 || stock.mag >= gun.mag || stock.reserve <= 0) return;
  kit.reload = 0.0001;
  playKit(kit.gun === 'launcher' ? 'rocket' : 'reload', gun.reload);
}

function choose(me) {
  if (press.slot >= 0 && press.slot < GUN_ORDER.length) swap(GUN_ORDER[press.slot]);
  if (press.wheel) {
    const at = GUN_ORDER.indexOf(kit.gun);
    swap(GUN_ORDER[(at + press.wheel + GUN_ORDER.length) % GUN_ORDER.length]);
  }
  if (press.rocket) swap(kit.gun === 'launcher' ? kit.last : 'launcher');
  if (press.reload) startReload();
  if (press.grenade && kit.grenades > 0 && kit.throwing === 0 && field.time > kit.throwAt) {
    kit.throwing = 0.0001;
    kit.tossed = false;
    kit.reload = 0;
    kit.throwAt = field.time + GRENADE_GAP;
    playKit('pin');
  }
  if (press.strike) {
    aimDirection(me.yaw, me.pitch);
    if (callStrike(me, dir.u, dir.y, dir.v)) playRadio();
    else playEmpty();
  }
}

function toss(me) {
  aimDirection(me.yaw, clamp(me.pitch + 0.16, -1.2, 1.3));
  const side = 0.24;
  throwShell(me, me.u + dir.u * 0.5 + Math.cos(me.yaw) * side, eyeOf(me) - 0.05, me.v + dir.v * 0.5 - Math.sin(me.yaw) * side, dir.u * 18 + me.vu * 0.6, dir.y * 18 + 1.2, dir.v * 18 + me.vv * 0.6, GRENADE_FUSE);
  playThrow();
}

function fire(me, muzzle) {
  const gun = GUNS[kit.gun];
  const stock = kit.stock[kit.gun];
  const loose = (gun.hip + (gun.aimed - gun.hip) * kit.aim) * (1 + Math.min(1, kit.speed / 5) * 0.7 * (1 - kit.aim * 0.6) + kit.air * 1.1) * (1 - me.crouch * 0.25) + kit.bloom * (1 - kit.aim * 0.45);
  const a = Math.random() * Math.PI * 2;
  const r = Math.sqrt(Math.random()) * loose;
  aimDirection(me.yaw + (Math.cos(a) * r) / Math.max(0.3, Math.cos(me.pitch)), me.pitch + Math.sin(a) * r);
  stock.mag -= 1;
  kit.fired = true;
  kit.recoil = 1;
  kit.fireAt = field.time + gun.gap;
  kit.bloom = Math.min(0.03, kit.bloom + gun.bloom);
  if (!gun.auto) kit.cycle = 0.0001;
  const kick = gun.kick * (1 - kit.aim * 0.32) * (1 - me.crouch * 0.2);
  kit.riseP += kick * rand(0.85, 1.15);
  kit.riseY += kick * rand(-0.42, 0.42);
  me.loud = field.time;
  const ey = eyeOf(me);
  if (gun.rocket) launchRocket(me, me.u + dir.u * 0.9, ey + dir.y * 0.9, me.v + dir.v * 0.9, dir.u, dir.y, dir.v);
  else shoot(me, muzzle, me.u, ey, me.v, dir.u, dir.y, dir.v, gun.damage, { head: gun.head, fall: gun.fall, size: kit.gun === 'sniper' ? 2 : 1, reach: 620, shown: kit.gun !== 'rifle' || stock.mag % 2 === 0 });
  field.fx.flashes.push({ x: muzzle.x, y: muzzle.y, z: muzzle.z, own: true, size: gun.rocket ? 1.8 : kit.gun === 'sniper' ? 1.5 : 1 });
  playShot(kit.gun, null);
}

function arms(me, dt, firing, muzzleAt) {
  const gun = GUNS[kit.gun];
  const stock = kit.stock[kit.gun];
  const t = field.time;
  kit.fired = false;
  kit.recoil *= Math.exp(-dt * 13);
  kit.bloom = Math.max(0, kit.bloom - dt * 0.055);
  if (kit.throwing > 0) {
    kit.throwing += dt / 0.75;
    if (!kit.tossed && kit.throwing > 0.57) {
      kit.tossed = true;
      kit.grenades -= 1;
      toss(me);
    }
    if (kit.throwing >= 1) kit.throwing = 0;
  }
  if (kit.cycle > 0) {
    kit.cycle += dt / gun.gap;
    if (kit.cycle >= 1) kit.cycle = 0;
  }
  if (kit.reload > 0) {
    kit.reload += dt / gun.reload;
    if (kit.reload >= 1) {
      const need = Math.min(gun.mag - stock.mag, stock.reserve);
      stock.mag += need;
      stock.reserve -= need;
      kit.reload = 0;
    }
  }
  const wants = gun.auto ? firing : press.fire;
  if (wants && kit.reload > 0 && stock.mag > 0 && press.fire) kit.reload = 0;
  if (wants && t >= kit.fireAt && t >= kit.readyAt && kit.reload === 0 && kit.throwing === 0 && kit.sprint < 0.45) {
    if (stock.mag > 0) fire(me, muzzleAt());
    else if (press.fire) {
      playEmpty();
      kit.dry = t;
      startReload();
    }
  }
  if (stock.mag === 0 && stock.reserve > 0 && kit.reload === 0 && t > kit.fireAt + 0.12 && kit.throwing === 0) startReload();
}

function pickUp(me) {
  for (let i = field.drops.length - 1; i >= 0; i--) {
    const d = field.drops[i];
    if (field.time > d.until) {
      field.drops.splice(i, 1);
      continue;
    }
    if ((d.u - me.u) ** 2 + (d.v - me.v) ** 2 > 2.2) continue;
    field.drops.splice(i, 1);
    kit.stock.rifle.reserve = Math.min(240, kit.stock.rifle.reserve + 45);
    kit.stock.lmg.reserve = Math.min(300, kit.stock.lmg.reserve + 50);
    kit.stock.sniper.reserve = Math.min(40, kit.stock.sniper.reserve + 5);
    if (Math.random() < 0.4) kit.stock.launcher.reserve = Math.min(6, kit.stock.launcher.reserve + 1);
    if (Math.random() < 0.5) kit.grenades = Math.min(GRENADES, kit.grenades + 1);
    kit.picked = field.time;
    playPickup();
  }
}

export function stepPlayer(dt, keys, input, muzzleAt) {
  const me = field.me;
  const t = field.time;
  if (!me.alive) {
    kit.deadFor += dt;
    kit.aim = 0;
    kit.sprint = 0;
    kit.speed = 0;
    kit.lookX = 0;
    kit.lookY = 0;
    kit.fired = false;
    input.look.dx = 0;
    input.look.dy = 0;
    clearPress();
    if (t >= me.respawnAt && !field.over && field.tickets > 0) {
      respawn(me);
      refill();
      kit.reload = 0;
      kit.throwing = 0;
      kit.deadFor = 0;
      kit.riseP = 0;
      kit.riseY = 0;
      kit.readyAt = t + 0.5;
    }
    return;
  }
  const gun = GUNS[kit.gun];
  const busy = kit.reload > 0 || kit.throwing > 0;
  const wantAim = input.zoom && kit.throwing === 0 && t >= kit.readyAt - 0.2;
  const slow = 1 - (1 - (gun.scope ? 0.2 : 0.62)) * kit.aim;
  const sense = LOOK * settings.sensitivity * slow;
  kit.lookX = -input.look.dx * sense;
  kit.lookY = -input.look.dy * sense * (settings.invertY ? -1 : 1);
  input.look.dx = 0;
  input.look.dy = 0;
  const turn = 2.2 * dt * slow;
  if (keys.ArrowLeft) kit.lookX += turn;
  if (keys.ArrowRight) kit.lookX -= turn;
  if (keys.ArrowUp) kit.lookY += turn * 0.7;
  if (keys.ArrowDown) kit.lookY -= turn * 0.7;
  const rise = 1 - Math.exp(-dt * 24);
  const upP = kit.riseP * rise;
  const upY = kit.riseY * rise;
  kit.riseP -= upP;
  kit.riseY -= upY;
  kit.climb = Math.max(0, kit.climb + upP - Math.max(0, -kit.lookY));
  const settle = t > kit.fireAt + 0.06 ? kit.climb * 0.8 * (1 - Math.exp(-dt * 9)) : 0;
  kit.climb -= settle * 1.25;
  me.yaw += kit.lookX + upY;
  me.pitch = clamp(me.pitch + kit.lookY + upP - settle, -1.45, 1.45);

  if (press.crouch) me.duck = !me.duck;
  const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  const s = (keys.KeyA ? 1 : 0) - (keys.KeyD ? 1 : 0);
  const long = Math.hypot(f, s) || 1;
  const running = (keys.ShiftLeft || keys.ShiftRight) && f > 0 && !input.zoom && !input.firing && kit.throwing === 0;
  if (running) me.duck = false;
  if (press.jump && kit.air === 0) {
    if (me.duck) me.duck = false;
    else {
      me.vy = JUMP;
      kit.air = 1;
    }
  }
  me.crouch += ((me.duck ? 1 : 0) - me.crouch) * (1 - Math.exp(-dt * 11));
  kit.aim += ((wantAim && kit.reload === 0 ? 1 : 0) - kit.aim) * (1 - Math.exp(-dt * (gun.id === 'rifle' ? 15 : 11)));
  kit.sprint += ((running && kit.air === 0 && !busy ? 1 : 0) - kit.sprint) * (1 - Math.exp(-dt * 12));
  const pace = (running ? SPRINT : me.duck ? CROUCH : WALK + (AIMED - WALK) * kit.aim) * gun.pace * (f < 0 ? 0.8 : 1);
  const su = Math.sin(me.yaw);
  const cv = Math.cos(me.yaw);
  const gu = ((su * f + cv * s) / long) * pace * (f || s ? 1 : 0);
  const gv = ((cv * f - su * s) / long) * pace * (f || s ? 1 : 0);
  const grip = 1 - Math.exp(-dt * (kit.air ? 2.2 : 12));
  me.vu += (gu - me.vu) * grip;
  me.vv += (gv - me.vv) * grip;
  const bu = me.u;
  const bv = me.v;
  me.u += me.vu * dt;
  me.v += me.vv * dt;
  for (const o of field.soldiers) {
    if (o === me || !o.alive) continue;
    const du = me.u - o.u;
    const dv = me.v - o.v;
    const d = Math.hypot(du, dv);
    if (d > 0.62 || d < 1e-4) continue;
    const push = (0.62 - d) * 0.6;
    me.u += (du / d) * push;
    me.v += (dv / d) * push;
    o.u -= (du / d) * push * 0.7;
    o.v -= (dv / d) * push * 0.7;
  }
  pushOut(me, RADIUS, me.y, 1.1);
  const floor = floorAt(me.u, me.v, me.y + (kit.air ? 0.1 : 0), 0.2);
  if (kit.air) {
    me.vy -= GRAVITY * dt;
    me.y += me.vy * dt;
    if (me.y <= floor && me.vy <= 0) {
      me.y = floor;
      kit.land = Math.min(1, -me.vy / 7);
      kit.air = 0;
      me.vy = 0;
      playStep(null, isHard(me.u, me.v), 7);
    }
  } else if (me.y - floor > 0.55) {
    kit.air = 1;
    me.vy = 0;
  } else me.y += (floor - me.y) * (1 - Math.exp(-dt * 16));
  kit.land *= Math.exp(-dt * 7);
  const run = Math.hypot(me.u - bu, me.v - bv);
  kit.speed += (Math.min(9, run / dt) - kit.speed) * (1 - Math.exp(-dt * 12));
  if (!kit.air) {
    const before = Math.floor(me.stride / Math.PI);
    me.stride += (run / strideLength(kit.speed)) * Math.PI * 2;
    if (Math.floor(me.stride / Math.PI) !== before && kit.speed > 0.8) playStep(null, isHard(me.u, me.v), kit.speed);
  }
  if (t - me.lastHit > HEAL_AFTER) me.hp = Math.min(100, me.hp + HEAL * dt);
  choose(me);
  arms(me, dt, input.firing, muzzleAt);
  pickUp(me);
  clearPress();
  me.gun = kit.gun === 'lmg' ? 'lmg' : 'rifle';
  me.aim = kit.aim;
}

export function onFriend(me) {
  aimDirection(me.yaw, me.pitch);
  const ey = eyeOf(me);
  let best = 0;
  let found = null;
  for (const s of field.soldiers) {
    if (s === me || !s.alive) continue;
    const du = s.u - me.u;
    const dv = s.v - me.v;
    const dy = s.y + 1.1 - ey;
    const d = Math.hypot(du, dy, dv);
    if (d > 160 || d < 0.5) continue;
    const dot = (du * dir.u + dy * dir.y + dv * dir.v) / d;
    if (Math.acos(Math.min(1, dot)) > 0.55 / d + 0.004) continue;
    if (dot > best) {
      best = dot;
      found = { s, d };
    }
  }
  if (!found) return null;
  return castRay(me.u, ey, me.v, dir.u, dir.y, dir.v, found.d, false) >= found.d - 0.6 ? found.s : null;
}

export function deathView(me, out) {
  const back = aimDirection(me.yaw, 0);
  const reach = 4.6;
  const oy = me.y + 1;
  const len = Math.hypot(reach, 2.2);
  const d = castRay(me.u, oy, me.v, (-back.u * reach) / len, 2.2 / len, (-back.v * reach) / len, len);
  const k = Math.max(0.4, d - 0.35) / len;
  place(me.u - back.u * reach * k, oy + 2.2 * k, me.v - back.v * reach * k, out);
  place(me.u, me.y + 0.4, me.v, stepSpot);
  return stepSpot;
}

export function shareWithGame() {
  const p = game.player;
  const me = field.me;
  p.shield = Math.max(0, me.hp / 100);
  p.dead = !me.alive;
  p.alive = me.alive;
  p.zoom = kit.aim;
  p.boost = 0;
  p.rush = 0;
}
