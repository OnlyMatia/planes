import { bag, closeBag, openBag } from './footBag.js';
import { game } from './game.js';
import { canReturn, clamp, eyeOf, field, heightOf, place, rand, respawn } from './infantry.js';
import { digStroke, paintAt } from './infantryDig.js';
import { bodies } from './infantryBodies.js';
import { helpUp, layLow } from './infantryDown.js';
import { drop, flyDown } from './infantryDrop.js';
import { callStrike, harm, hit, launchRocket, shoot, throwShell, trace, traceShell } from './infantryFight.js';
import { sprayFire } from './infantryFire.js';
import { mineSpot, placeMine, veiled } from './infantryGear.js';
import { duel, FUSES, GRENADE_GAP, GUNS, MOST, START_SLOTS, START_THROWS, THROWS } from './infantryGuns.js';
import { BAG_SLOTS, isGun, newGun } from './infantryLoot.js';
import { castRay, castSight, clearLine, floorAt, holdBank, nav, pushOut, ray } from './infantryNav.js';
import { debris, hurtProp, stuffOf, woundTree } from './infantryNature.js';
import { collectMeds, HEALS, START_HEALS, healSelf } from './infantryMeds.js';
import { emptyWallet, newRound, payAct, wallet } from './roundShop.js';
import { ready } from './infantrySupply.js';
import { sendTag } from './infantryTags.js';
import { firstSeat, rideTank, tankNear } from './infantryTank.js';
import { ask, cm, mm, net } from './netState.js';
import { grabGun } from './gunSwap.js';
import { settings } from './settings.js';
import { strideLength } from './soldierModel.js';
import { playDig, playEmpty, playFlame, playKit, playPickup, playRadio, playShot, playSlash, playSpin, playStep, playThrow } from './sfxInfantry.js';
import { doorNear, toggleDoor } from './yardDoors.js';

const LOOK = 0.0021;
const WALK = 4.2;
const SPRINT = 6.7;
const CROUCH = 2.1;
const AIMED = 2.5;
const GRAVITY = 14;
const JUMP = 4.7;
const RADIUS = 0.36;
const dir = { u: 0, y: 0, v: 0 };
const last = { u: 0, y: 0, v: 0 };
const stepSpot = { x: 0, y: 0, z: 0 };
const DOUBLE = 0.4;
const CLIMB = 3.2;
const PLANT = 2.6;
const STILL = { firing: false, zoom: false };
export const IDLE = 0.355;
const RAISED = 0.44;

export const kit = {
  gun: 'rifle', at: 0, last: 1, slots: [], bag: [], throws: { ...START_THROWS }, pick: 'grenade', toss: 'grenade', lob: false, ready: 0, radios: 0, revives: 0, selfUp: 0, spot: null, fireAt: 0, held: false, switchAt: -10, readyAt: 0, bloom: 0,
  aim: 0, sprint: 0, air: 0, land: 0, bob: 0, reload: 0, cycle: 0, recoil: 0, fired: false, throwing: 0, tossed: false, throwAt: 0,
  lookX: 0, lookY: 0, riseP: 0, riseY: 0, climb: 0, speed: 0, lift: 0, deadFor: 0, picked: -10, dry: -10, jumpAt: -10, mantle: null, chest: null, search: 0, powerUntil: -1, supplied: -1, holding: false, swing: 0, stab: false, struck: false, look: 0, drawnAt: -10, door: null, watch: -1, heals: START_HEALS, healing: 0, healed: -10, arc: { points: [], first: 0 },
};

export const press = { fire: false, reload: false, grenade: false, strike: false, jump: false, slot: -1, wheel: 0, rocket: false, use: false, heal: false, tag: false, look: false };

export const held = () => kit.slots[kit.at];

export function refill() {
  for (const item of [...kit.slots, ...kit.bag]) {
    if (!isGun(item)) continue;
    item.mag = GUNS[item.id].mag;
    item.reserve = Math.max(item.reserve, GUNS[item.id].reserve);
  }
  if (!duel) kit.throws.grenade = MOST;
}

export function fixHands() {
  if (!kit.slots[kit.at]) {
    const at = kit.slots.findIndex(Boolean);
    if (at < 0) {
      const spare = kit.bag.findIndex(Boolean);
      kit.slots[0] = kit.bag[spare];
      kit.bag[spare] = null;
    }
    kit.at = Math.max(0, at);
  }
  const { id } = held();
  if (id === kit.gun) return;
  kit.gun = id;
  kit.reload = 0;
  kit.cycle = 0;
  kit.bloom = 0;
  kit.swing = 0;
  kit.look = 0;
  kit.drawnAt = field.time;
  kit.readyAt = field.time + GUNS[id].raise + 0.38;
}

export function resetKit() {
  emptyWallet();
  kit.slots = START_SLOTS.map((id) => (id ? newGun(id) : null));
  kit.bag = Array(BAG_SLOTS).fill(null);
  kit.throws = { ...START_THROWS };
  refill();
  Object.assign(kit, { pick: 'grenade', toss: 'grenade', lob: false, ready: 0, radios: 0, revives: 0, selfUp: 0, spot: null, gun: 'rifle', at: 0, last: 1, fireAt: 0, held: false, readyAt: 0, bloom: 0, aim: 0, sprint: 0, air: 0, land: 0, reload: 0, cycle: 0, recoil: 0, fired: false, throwing: 0, throwAt: 0, riseP: 0, riseY: 0, climb: 0, speed: 0, lift: 0, picked: -10, dry: -10, jumpAt: -10, mantle: null, chest: null, search: 0, powerUntil: -1, supplied: -1, holding: false, swing: 0, struck: false, heals: START_HEALS, healing: 0, healed: -10 });
  kit.arc.points.length = 0;
  clearPress();
}

export function clearPress() {
  Object.assign(press, { fire: false, reload: false, grenade: false, strike: false, jump: false, slot: -1, wheel: 0, rocket: false, use: false, heal: false, tag: false, look: false });
}

export function putAway() {
  kit.lob = false;
  kit.throwing = 0;
  kit.holding = false;
  kit.spot = null;
  kit.arc.points.length = 0;
}

export function aimDirection(yaw, pitch, out = dir) {
  const c = Math.cos(pitch);
  out.u = Math.sin(yaw) * c;
  out.y = Math.sin(pitch);
  out.v = Math.cos(yaw) * c;
  return out;
}

function swap(at) {
  const item = kit.slots[at];
  if (!item || at === kit.at || kit.holding) return;
  const { id } = item;
  kit.swing = 0;
  kit.look = 0;
  kit.drawnAt = field.time;
  kit.last = kit.at;
  kit.at = at;
  kit.gun = id;
  kit.reload = 0;
  kit.cycle = 0;
  kit.bloom = 0;
  kit.readyAt = field.time + GUNS[id].raise + 0.38;
  if (GUNS[id].knife) playSpin(id, 0.12);
  else playKit('swap');
}

function startReload() {
  const gun = GUNS[kit.gun];
  const stock = held();
  if (gun.melee || kit.reload > 0 || kit.throwing > 0 || stock.mag >= gun.mag || stock.reserve <= 0) return;
  kit.reload = 0.0001;
  playKit(kit.gun === 'launcher' ? 'rocket' : 'reload', gun.reload);
}

function backToGun() {
  putAway();
  kit.readyAt = Math.max(kit.readyAt, field.time + 0.3);
}

export function nextThrow(step = 1) {
  const n = THROWS.length;
  let i = THROWS.indexOf(kit.pick);
  for (let k = 0; k < n; k++) {
    i = (i + step + n) % n;
    if (kit.throws[THROWS[i]] > 0) break;
  }
  kit.pick = THROWS[i];
}

function choose(me) {
  const n = kit.slots.length;
  if (press.slot >= 0 && press.slot < n && kit.slots[press.slot]) {
    if (kit.lob) backToGun();
    swap(press.slot);
  }
  if (press.wheel && kit.lob) {
    const before = kit.pick;
    if (kit.throwing === 0) nextThrow(press.wheel);
    if (kit.pick !== before) {
      kit.ready = 0;
      playKit('pin');
    }
  } else if (press.wheel) {
    let at = kit.at;
    do at = (at + press.wheel + n) % n;
    while (!kit.slots[at]);
    swap(at);
  }
  if (press.rocket && kit.lob) backToGun();
  if (press.rocket) swap(kit.gun === 'launcher' ? kit.last : kit.slots.findIndex((x) => x?.id === 'launcher'));
  if (press.reload && !kit.lob) startReload();
  if (press.grenade) {
    if (kit.lob) {
      backToGun();
      playKit('swap');
    } else {
      if (kit.throws[kit.pick] <= 0) nextThrow();
      if (kit.throws[kit.pick] > 0) {
        kit.lob = true;
        kit.ready = 0;
        kit.reload = 0;
        kit.swing = 0;
        playKit('swap');
      } else playEmpty();
    }
  }
  if (press.strike) {
    aimDirection(me.yaw, me.pitch);
    if (kit.radios > 0 && callStrike(me, dir.u, dir.y, dir.v)) {
      kit.radios -= 1;
      playRadio();
    } else playEmpty();
  }
}

const launch = { u: 0, y: 0, v: 0, du: 0, dy: 0, dv: 0 };

function lobFrom(me) {
  aimDirection(me.yaw, clamp(me.pitch + 0.16, -1.2, 1.3));
  const side = 0.24;
  launch.u = me.u + dir.u * 0.5 + Math.cos(me.yaw) * side;
  launch.y = eyeOf(me) - 0.05;
  launch.v = me.v + dir.v * 0.5 - Math.sin(me.yaw) * side;
  launch.du = dir.u * 18 + me.vu * 0.6;
  launch.dy = dir.y * 18 + 1.2;
  launch.dv = dir.v * 18 + me.vv * 0.6;
  return launch;
}

function toss(me) {
  if (kit.toss === 'mine') {
    const at = mineSpot(me);
    if (!at.ok) return false;
    placeMine(me, at.u, at.y, at.v, at.yaw);
    playKit('swap');
    return true;
  }
  const l = lobFrom(me);
  throwShell(me, l.u, l.y, l.v, l.du, l.dy, l.dv, FUSES[kit.toss], kit.toss);
  playThrow();
  return true;
}

function strikeWith(me) {
  aimDirection(me.yaw, me.pitch);
  const ey = eyeOf(me);
  const reach = 3.7;
  trace(me, me.u, ey, me.v, dir.u, dir.y, dir.v, reach);
  const solid = hit.distance < 2.8 ? ray.solid : null;
  if (hit.soldier && hit.distance < 2.8) {
    ask('stab', hit.soldier.id, hit.head ? 1 : 0);
    harm(hit.soldier, GUNS.pick.damage * (hit.head ? 1.3 : 1), me, hit.head);
    playDig('cloth');
    return;
  }
  const u = hit.u;
  const y = hit.y;
  const v = hit.v;
  if (hit.distance >= reach - 0.01 || hit.soldier || (ray.solid && !solid)) {
    playThrow();
    return;
  }
  if (solid?.type === 'tree') {
    woundTree(solid.tree, 190, u, y, v, dir.u, dir.v, true);
    ask('chop', solid.tree.id, cm(u), cm(y), cm(v), mm(dir.u), mm(dir.v));
    debris('wood', u, y, v, 8, 1, -dir.u, -dir.v);
    playDig('wood');
    return;
  }
  if (solid) {
    const stuff = stuffOf(solid.type);
    debris(stuff, u, y, v, 6, 0.8, -dir.u, -dir.v);
    playDig(stuff);
    if (solid.prop) ask('pick', solid.prop.id, cm(u), cm(y), cm(v), mm(dir.u), mm(dir.v));
    if (solid.prop) hurtProp(solid.prop, stuff === 'stone' || stuff === 'metal' ? 170 : 210, dir.u, dir.v, me, 1.4, { u, y, v });
    return;
  }
  const flat = Math.hypot(dir.u, dir.v) || 1;
  const ahead = hit.distance < 1.9 && dir.y < -0.8 ? 0.35 : 0.1;
  const du = u + (dir.u / flat) * ahead;
  const dv = v + (dir.v / flat) * ahead;
  if (paintAt(du, dv) < -0.35) {
    debris('stone', u, y, v, 6, 0.8);
    playDig('stone');
    return;
  }
  digStroke(du, dv);
  ask('dig', cm(du), cm(dv));
  debris('dirt', u, y, v, 16, 1.1, -dir.u, -dir.v);
  playDig('dirt');
}

function cutWith(me, stab) {
  const gun = GUNS[kit.gun];
  aimDirection(me.yaw, me.pitch);
  const reach = stab ? 2.05 : 2.35;
  trace(me, me.u, eyeOf(me), me.v, dir.u, dir.y, dir.v, reach);
  const o = hit.distance < reach - 0.01 ? hit.soldier : null;
  if (o) {
    const behind = Math.cos(o.yaw - me.yaw) > 0.45;
    const damage = stab ? (behind ? 200 : gun.stab) : behind ? 90 : gun.damage;
    ask('cut', o.id, stab ? 1 : 0);
    harm(o, damage, me, false);
    playSlash(true);
    return;
  }
  if (hit.distance < reach - 0.01) {
    const stuff = ray.solid ? stuffOf(ray.solid.type) : 'dirt';
    debris(stuff, hit.u, hit.y, hit.v, 2, 0.5, -dir.u, -dir.v);
    playDig(stuff);
    if (ray.solid?.prop && stuff === 'wood') {
      ask('pick', ray.solid.prop.id, cm(hit.u), cm(hit.y), cm(hit.v), mm(dir.u), mm(dir.v));
      hurtProp(ray.solid.prop, 90, dir.u, dir.v, me, 1, { u: hit.u, y: hit.y, v: hit.v });
    }
    return;
  }
  playSlash(false);
}

function swingKnife(me, dt, light, heavy) {
  if (kit.swing > 0) {
    kit.swing += dt / (kit.stab ? 0.95 : GUNS[kit.gun].gap);
    if (!kit.struck && kit.swing > (kit.stab ? 0.3 : 0.28)) {
      kit.struck = true;
      cutWith(me, kit.stab);
    }
    if (kit.swing >= 1) kit.swing = 0;
    return;
  }
  if ((!light && !heavy) || field.time < kit.readyAt - 0.1 || kit.throwing > 0) return;
  kit.stab = !light;
  kit.swing = 0.0001;
  kit.side = -(kit.side || 1);
  kit.struck = false;
  kit.look = 0;
}

const LOOK_TIME = { karambit: 3.4, flip: 3.2, bayonet: 3, butterfly: 3.6 };

function lookOver(dt, busy) {
  const gun = GUNS[kit.gun];
  if (busy) {
    kit.look = 0;
    return;
  }
  if (press.look && kit.look === 0) {
    kit.look = 0.0001;
    if (gun.knife) playSpin(kit.gun, 0.25);
    else playKit('swap');
  }
  if (kit.look === 0) return;
  const was = kit.look;
  kit.look += dt / (LOOK_TIME[kit.gun] || 2.8);
  if (gun.knife && was < 0.5 && kit.look >= 0.5) playSpin(kit.gun, 0);
  if (kit.look >= 1) kit.look = 0;
}

function swingPick(me, dt, wants) {
  if (kit.swing > 0) {
    kit.swing += dt / GUNS.pick.gap;
    if (!kit.struck && kit.swing > 0.52) {
      kit.struck = true;
      strikeWith(me);
      kit.riseP -= 0.012;
    }
    if (kit.swing >= 1) kit.swing = 0;
    return;
  }
  if (!wants || field.time < kit.readyAt || kit.throwing > 0) return;
  kit.swing = 0.0001;
  kit.struck = false;
}

function fire(me, muzzle) {
  const gun = GUNS[kit.gun];
  const stock = held();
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
  if (gun.quiet) me.hushed = field.time;
  else me.loud = field.time;
  const ey = eyeOf(me);
  if (gun.flame) {
    sprayFire(me, dir.u, dir.y, dir.v);
    ask('flame', mm(dir.u), mm(dir.y), mm(dir.v));
    playFlame(null);
    return;
  }
  if (gun.rocket) launchRocket(me, me.u + dir.u * 0.9, ey + dir.y * 0.9, me.v + dir.v * 0.9, dir.u, dir.y, dir.v);
  else {
    const power = gun.damage * (field.time < kit.powerUntil ? 1.6 : 1);
    const how = { gun: gun.id, head: gun.head, range: gun, quiet: !!gun.quiet, chip: gun.chip || 1, size: gun.scope && !gun.quiet && gun.gap > 0.7 ? 2 : 1, reach: 620, shown: !gun.quiet && (kit.gun !== 'rifle' || stock.mag % 2 === 0) };
    for (let i = 0; i < (gun.pellets || 1); i++) {
      if (i > 0) {
        const b = Math.random() * Math.PI * 2;
        const q = Math.sqrt(Math.random()) * loose;
        aimDirection(me.yaw + (Math.cos(b) * q) / Math.max(0.3, Math.cos(me.pitch)), me.pitch + Math.sin(b) * q);
        how.shown = i < 4;
      }
      shoot(me, muzzle, me.u, ey, me.v, dir.u, dir.y, dir.v, power, how);
    }
  }
  field.fx.flashes.push({ x: muzzle.x, y: muzzle.y, z: muzzle.z, own: true, quiet: !!gun.quiet, size: gun.quiet ? 0.13 : gun.rocket ? 1.8 : gun.id === 'heavy' ? 1.9 : (gun.scope && !gun.auto) || gun.pellets ? 1.5 : 1 });
  playShot(kit.gun, null);
}

function arms(me, dt, input, muzzleAt) {
  const { firing } = input;
  const gun = GUNS[kit.gun];
  const stock = held();
  const t = field.time;
  kit.fired = false;
  kit.recoil *= Math.exp(-dt * 13);
  kit.bloom = Math.max(0, kit.bloom - dt * 0.055);
  if (kit.lob) {
    kit.ready = Math.min(1, kit.ready + dt / 0.3);
    if (kit.throws[kit.pick] <= 0 && kit.throwing === 0) backToGun();
    else if ((firing || press.fire) && kit.throwing === 0 && kit.ready >= 1 && kit.healing === 0 && t > kit.throwAt) {
      kit.toss = kit.pick;
      kit.throwing = IDLE;
      kit.holding = true;
      kit.tossed = false;
      kit.throwAt = t + GRENADE_GAP;
      playKit('pin');
    }
  }
  if (kit.throwing > 0) {
    if (kit.holding && !firing) kit.holding = false;
    kit.throwing = kit.holding ? Math.min(RAISED, kit.throwing + dt / 0.75) : kit.throwing + dt / 0.75;
    const mine = kit.toss === 'mine';
    kit.spot = mine && !kit.tossed ? mineSpot(me) : null;
    if (kit.holding && !mine) kit.arc.first = traceShell(lobFrom(me), FUSES[kit.toss], kit.arc.points);
    else kit.arc.points.length = 0;
    if (!kit.tossed && kit.throwing > 0.57) {
      kit.tossed = true;
      if (toss(me)) kit.throws[kit.toss] -= 1;
      else playEmpty();
      if (kit.throws[kit.pick] <= 0) nextThrow();
    }
    if (kit.throwing >= 1) {
      putAway();
      kit.readyAt = Math.max(kit.readyAt, t + 0.12);
    }
  }
  if (kit.lob) {
    kit.cycle = 0;
    return;
  }
  if (gun.knife) {
    swingKnife(me, dt, firing || press.fire, input.zoom);
    lookOver(dt, kit.swing > 0 || kit.throwing > 0 || kit.search > 0);
    return;
  }
  if (gun.melee) {
    swingPick(me, dt, firing || press.fire);
    return;
  }
  lookOver(dt, firing || kit.reload > 0 || kit.throwing > 0 || kit.aim > 0.3 || kit.search > 0);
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
  if (wants && t >= kit.fireAt && t >= kit.readyAt && kit.reload === 0 && kit.throwing === 0 && kit.healing === 0 && kit.sprint < 0.45) {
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
    if (d.med && kit.heals >= HEALS) continue;
    field.drops.splice(i, 1);
    if (d.med) {
      kit.heals += 1;
      kit.healed = field.time;
      playPickup();
      continue;
    }
    for (const item of [...kit.slots, ...kit.bag]) {
      if (!isGun(item) || (item.id === 'launcher' && Math.random() < 0.6)) continue;
      const gun = GUNS[item.id];
      item.reserve = Math.max(item.reserve, Math.min(Math.round(gun.reserve * 1.6), item.reserve + gun.pack));
    }
    if (Math.random() < 0.5) kit.throws.grenade = Math.min(MOST, kit.throws.grenade + 1);
    kit.picked = field.time;
    playPickup();
  }
}

const trial = { u: 0, v: 0 };

function fitsAt(u, v, y, tall) {
  trial.u = u;
  trial.v = v;
  pushOut(trial, 0.27, y, tall, true);
  return Math.hypot(trial.u - u, trial.v - v) < 0.12;
}

function wayOver(me, m) {
  const tall = m.tight ? 1.05 : 1.6;
  const top = Math.max(m.peak, m.ty);
  if (!clearLine(me.u, me.y + 1, me.v, me.u, top + tall, me.v)) return false;
  for (const h of m.tight ? [0.4, 0.95] : [0.4, 1, 1.55]) if (!clearLine(me.u, top + h, me.v, m.tu, top + h, m.tv)) return false;
  return fitsAt(m.tu, m.tv, m.ty, m.tight ? 1.05 : 1.65);
}

function crosses(b, me) {
  const du = me.u - b.u;
  const dy = me.y - b.y;
  const dv = me.v - b.v;
  const l = Math.hypot(du, dy, dv);
  if (l < 0.004) return false;
  for (const h of me.crouch > 0.5 ? [0.7, 1] : [0.7, 1.15, 1.58]) if (castRay(b.u, b.y + h, b.v, du / l, dy / l, dv / l, l + 0.02, false) < l) return true;
  return false;
}

function ledgeUnder(me, from, reach) {
  const su = Math.sin(me.yaw);
  const cv = Math.cos(me.yaw);
  const top = (d) => floorAt(me.u + su * d, me.v + cv * d, from + reach - 0.5, 0.05, true);
  for (let d = 0.35; d < 2.1; d += 0.15) {
    const here = top(d);
    if (here < from + 0.5) continue;
    if (top(d + 0.3) > here + 0.12) continue;
    let deep = d + 0.45;
    let height = top(deep);
    const over = (k, y) => clearLine(me.u, y, me.v, me.u + su * k, y, me.v + cv * k);
    if (!over(d + 0.3, here + 0.45)) continue;
    const tight = !clearLine(me.u + su * (d + 0.15), here + 0.1, me.v + cv * (d + 0.15), me.u + su * (d + 0.15), here + 1.75, me.v + cv * (d + 0.15));
    if (tight) {
      if (!over(d + 1.15, here + 0.6)) continue;
      deep = d + 1.1;
      height = floorAt(me.u + su * deep, me.v + cv * deep, here, 0.05, true);
    } else if (height < here - 0.35) {
      deep = d + 0.18;
      height = here;
    }
    const found = { u: me.u, v: me.v, y: me.y, tu: me.u + su * deep, tv: me.v + cv * deep, ty: tight ? height : Math.max(here, height), peak: here + 0.02, tight, t: 0, span: 0.34 + 0.2 * Math.max(0, here - me.y) + (tight ? 0.25 : 0) };
    if (wayOver(me, found)) return found;
  }
  return null;
}

function ledgeAhead(me) {
  const from = kit.air ? Math.min(me.y, floorAt(me.u, me.v, me.y, 0.2, true)) : me.y;
  return ledgeUnder(me, from, 1.45) || ledgeUnder(me, from, 2.2) || ledgeUnder(me, me.y, CLIMB);
}

function climbOn(me, dt) {
  const m = kit.mantle;
  m.t += dt / m.span;
  const up = Math.min(1, m.t / 0.66);
  const over = clamp((m.t - 0.42) / 0.58, 0, 1);
  me.y = m.y + (Math.max(m.peak, m.ty) - m.y) * (1 - (1 - up) ** 2);
  if (m.ty < m.peak && m.t > 0.75) me.y += (m.ty - m.peak) * Math.min(1, (m.t - 0.75) / 0.25);
  if (m.tight) me.crouch += (1 - me.crouch) * (1 - Math.exp(-dt * 14));
  me.u = m.u + (m.tu - m.u) * over * over * (3 - 2 * over);
  me.v = m.v + (m.tv - m.v) * over * over * (3 - 2 * over);
  me.vu = 0;
  me.vv = 0;
  me.vy = 0;
  kit.air = 0;
  kit.speed = 2;
  kit.sprint += (1 - kit.sprint) * (1 - Math.exp(-dt * 16));
  kit.aim *= Math.exp(-dt * 14);
  kit.fired = false;
  if (m.t < 1) return;
  kit.mantle = null;
  kit.land = 0.35;
  playStep(null, true, 6);
}

function useChest(me, dt) {
  let near = null;
  let best = 2.3;
  for (const c of nav.chests.concat(bodies.list, ready())) {
    if (c.dead || (c.type === 'body' && c.looted) || Math.abs((c.solids?.[0]?.y ?? c.y) - me.y) > 1.8) continue;
    const du = c.u - me.u;
    const dv = c.v - me.v;
    const d = Math.hypot(du, dv);
    if (d < (c.type === 'body' ? Math.min(best, 2.1) : best) && (d < 1.2 || (du * Math.sin(me.yaw) + dv * Math.cos(me.yaw)) / d > 0.35)) {
      best = d;
      near = c;
    }
  }
  const task = field.task?.reach ? field.task.reach(me) : null;
  const plant = task && (!near || task.first) ? task : null;
  if (plant) near = plant;
  if (kit.search > 0 && near !== kit.chest) kit.search = 0;
  kit.chest = near;
  if (!near) return;
  if (press.use && kit.search === 0) {
    if (!plant && duel) {
      grabGun(near);
      return;
    }
    if (!plant) {
      openBag(near);
      return;
    }
    kit.search = 0.0001;
    playKit('pin');
    kit.reload = 0;
  }
  if (kit.search === 0) return;
  kit.search += dt / (near.span || PLANT);
  kit.readyAt = Math.max(kit.readyAt, field.time + 0.15);
  if (kit.search < 1) return;
  kit.search = 0;
  kit.chest = null;
  if (duel) payAct();
  if (net.role === 'client') ask('plant');
  else field.task.plant(me);
}

export function takeSlot(at) {
  if (kit.slots[at]) swap(at);
  fixHands();
}

export function backInAction() {
  refill();
  kit.reload = 0;
  putAway();
  kit.air = 0;
  kit.selfUp = 0;
  kit.deadFor = 0;
  kit.mantle = null;
  kit.search = 0;
  kit.healing = 0;
  kit.heals = Math.max(kit.heals, START_HEALS);
  kit.riseP = 0;
  kit.riseY = 0;
  kit.readyAt = field.time + 0.5;
}

export function stepPlayer(dt, keys, input, muzzleAt) {
  const me = field.me;
  const t = field.time;
  const rounds = !!field.task?.squads && field.task.round > 0;
  if (rounds) {
    if (!me.alive) wallet.fell = true;
    if (me.alive && wallet.round !== field.task.round) {
      newRound(kit);
      fixHands();
      backInAction();
    }
  }
  if (field.supplyAt > kit.supplied) {
    kit.supplied = field.supplyAt;
    refill();
    me.armor = Math.max(me.armor, 50);
  }
  if (bag.open && (!me.alive || me.down || me.seat || (bag.chest && (bag.chest.dead || Math.hypot(bag.chest.u - me.u, bag.chest.v - me.v) > 3.4)))) closeBag();
  if (!me.alive) {
    kit.deadFor += dt;
    kit.aim = 0;
    kit.sprint = 0;
    kit.speed = 0;
    kit.lookX = 0;
    kit.lookY = 0;
    kit.fired = false;
    if (rounds) watchMate(me);
    input.look.dx = 0;
    input.look.dy = 0;
    clearPress();
    kit.holding = false;
    kit.arc.points.length = 0;
    kit.swing = 0;
    if (net.role === 'client') return;
    if (t >= me.respawnAt && canReturn(me)) {
      respawn(me);
      backInAction();
    }
    return;
  }
  const gun = GUNS[kit.gun];
  const busy = kit.reload > 0 || kit.throwing > 0;
  const wantAim = input.zoom && !gun.knife && !kit.lob && kit.throwing === 0 && t >= kit.readyAt - 0.2;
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

  const still = rounds && field.task.frozen();
  if (still) {
    const { slot, look } = press;
    clearPress();
    if (slot >= 0) press.slot = slot;
    press.look = look;
    keys = STILL;
    input = STILL;
  }
  if (drop.stage) {
    putAway();
    if (bag.open) closeBag();
    flyDown(me, kit, keys, press, dt);
    clearPress();
    return;
  }
  if (press.tag) sendTag(me);
  if (me.down) {
    putAway();
    layLow(me, kit, keys, dt, RADIUS);
    clearPress();
    return;
  }
  healSelf(me, kit, press, dt);
  if (me.seat) {
    kit.arc.points.length = 0;
    rideTank(dt, keys, input, press, kit);
    clearPress();
    return;
  }
  if (kit.mantle) {
    climbOn(me, dt);
    clearPress();
    return;
  }
  kit.door = duel ? doorNear(me) : null;
  if (press.use && kit.door && !kit.chest) {
    if (toggleDoor(kit.door)) playKit('pin');
    else playEmpty();
    clearPress();
    return;
  }
  const tank = press.use && !kit.chest && !kit.patient ? tankNear(me) : null;
  if (tank) {
    putAway();
    kit.reload = 0;
    kit.swing = 0;
    tank.enter(me, firstSeat(tank));
    clearPress();
    return;
  }
  me.duck = !!keys.ControlLeft || (me.crouch > 0.5 && castRay(me.u, me.y + 0.9, me.v, 0, 1, 0, 0.9, false) < 0.88);
  const f = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  const s = (keys.KeyA ? 1 : 0) - (keys.KeyD ? 1 : 0);
  const long = Math.hypot(f, s) || 1;
  const running = (keys.ShiftLeft || keys.ShiftRight) && !me.duck && f > 0 && !input.zoom && !input.firing && kit.throwing === 0;
  if (press.jump) {
    const ledge = t - kit.jumpAt < DOUBLE ? ledgeAhead(me) : null;
    kit.jumpAt = t;
    if (ledge) {
      kit.mantle = ledge;
      kit.jumpAt = -10;
      kit.reload = 0;
      playStep(null, true, 5);
      clearPress();
      return;
    }
  }
  if (press.jump && kit.air === 0) {
    me.vy = JUMP;
    kit.air = 1;
  }
  me.crouch += ((me.duck ? 1 : 0) - me.crouch) * (1 - Math.exp(-dt * 11));
  kit.aim += ((wantAim && kit.reload === 0 ? 1 : 0) - kit.aim) * (1 - Math.exp(-dt * (gun.id === 'rifle' ? 15 : 11)));
  kit.sprint += ((running && kit.air === 0 && !busy ? 1 : 0) - kit.sprint) * (1 - Math.exp(-dt * 12));
  const pace = (kit.healing > 0 ? 0.55 : 1) * (me.carry ? 0.92 : 1) * (running ? SPRINT : me.duck ? CROUCH : WALK + (AIMED - WALK) * kit.aim) * gun.pace * (f < 0 ? 0.8 : 1);
  const su = Math.sin(me.yaw);
  const cv = Math.cos(me.yaw);
  const gu = ((su * f + cv * s) / long) * pace * (f || s ? 1 : 0);
  const gv = ((cv * f - su * s) / long) * pace * (f || s ? 1 : 0);
  const grip = 1 - Math.exp(-dt * (kit.air ? 2.2 : 12));
  me.vu += (gu - me.vu) * grip;
  me.vv += (gv - me.vv) * grip;
  const bu = me.u;
  const bv = me.v;
  last.y = me.y;
  const parts = Math.max(1, Math.ceil((Math.hypot(me.vu, me.vv) * dt) / 0.12));
  for (let i = 1; i < parts; i++) {
    me.u += (me.vu * dt) / parts;
    me.v += (me.vv * dt) / parts;
    pushOut(me, RADIUS, me.y, 1.7 - me.crouch * 0.6, true);
  }
  me.u += (me.vu * dt) / parts;
  me.v += (me.vv * dt) / parts;
  for (const o of field.soldiers) {
    if (o === me || !o.alive || o.down || o.seat) continue;
    const du = me.u - o.u;
    const dv = me.v - o.v;
    const d = Math.hypot(du, dv);
    if (d > 0.62 || d < 1e-4) continue;
    const push = (0.62 - d) * 0.6;
    me.u += (du / d) * push;
    me.v += (dv / d) * push;
    if (net.role === 'client') continue;
    o.u -= (du / d) * push * 0.7;
    o.v -= (dv / d) * push * 0.7;
  }
  if (!kit.air) holdBank(me, bu, bv);
  pushOut(me, RADIUS, me.y, 1.7 - me.crouch * 0.6, true);
  const floor = floorAt(me.u, me.v, me.y + (kit.air ? 0.1 : 0), 0.2, true);
  if (kit.air) {
    me.vy -= GRAVITY * dt;
    me.y += me.vy * dt;
    if (me.y <= floor && me.vy <= 0) {
      me.y = floor;
      kit.land = Math.min(1, -me.vy / 7);
      kit.air = 0;
      me.vy = 0;
      playStep(null, false, 7);
    }
  } else if (me.y - floor > 0.55) {
    kit.air = 1;
    me.vy = 0;
  } else me.y += (floor - me.y) * (1 - Math.exp(-dt * 16));
  last.u = bu;
  last.v = bv;
  if (crosses(last, me)) {
    me.u = bu;
    me.v = bv;
    me.vu *= 0.3;
    me.vv *= 0.3;
    if (crosses(last, me)) {
      me.y = last.y;
      me.vy = Math.min(0, me.vy);
    }
  }
  kit.land *= Math.exp(-dt * 7);
  const run = Math.hypot(me.u - bu, me.v - bv);
  kit.speed += (Math.min(9, run / dt) - kit.speed) * (1 - Math.exp(-dt * 12));
  if (!kit.air) {
    const before = Math.floor(me.stride / Math.PI);
    me.stride += (run / strideLength(kit.speed)) * Math.PI * 2;
    if (Math.floor(me.stride / Math.PI) !== before && kit.speed > 0.8) playStep(null, false, kit.speed);
  }
  collectMeds(me, kit);
  helpUp(me, kit, press, dt);
  useChest(me, dt);
  choose(me);
  arms(me, dt, input, muzzleAt);
  pickUp(me);
  clearPress();
  me.gun = kit.gun === 'lmg' ? 'lmg' : 'rifle';
  me.arm = kit.gun;
  me.quiet = !!GUNS[kit.gun].quiet;
  me.spare = kit.revives > 0;
  me.aim = kit.aim;
}

export function onFriend(me) {
  aimDirection(me.yaw, me.pitch);
  const ey = eyeOf(me);
  let best = 0;
  let found = null;
  for (const s of field.soldiers) {
    if (s === me || !s.alive || s.inside || s.down || s.air) continue;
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
  if (!found || veiled(me.u, ey, me.v, found.s.u, found.s.y + 1.1, found.s.v)) return null;
  return castSight(me.u, ey, me.v, dir.u, dir.y, dir.v, found.d) >= found.d - 0.6 ? found.s : null;
}

const mates = (me) => field.soldiers.filter((s) => s !== me && s.alive && s.team === me.team && !s.inside);

function watchMate(me) {
  const list = mates(me);
  const at = list.findIndex((s) => s.id === kit.watch);
  if (kit.deadFor < 2.4) kit.watch = -1;
  else if (at < 0) kit.watch = (list.find((s) => s.human) || list[0])?.id ?? -1;
  else if (press.fire) kit.watch = list[(at + 1) % list.length].id;
}

export const watched = () => (!field.me.alive && kit.watch >= 0 && field.soldiers[kit.watch]?.alive ? field.soldiers[kit.watch] : null);

export function mateView(s, out) {
  const back = aimDirection(s.yaw, clamp(s.pitch, -0.5, 0.4));
  const oy = s.y + heightOf(s) + 0.12;
  const side = 0.42;
  const u = s.u + Math.cos(s.yaw) * -side;
  const v = s.v + Math.sin(s.yaw) * side;
  const d = castRay(u, oy, v, -back.u, -back.y + 0.08, -back.v, 2.7);
  const k = Math.max(0.3, d - 0.3);
  place(u - back.u * k, oy + (0.08 - back.y) * k, v - back.v * k, out);
  place(u + back.u * 12, oy + back.y * 12, v + back.v * 12, stepSpot);
  return stepSpot;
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
