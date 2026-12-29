import { award, game, setResult } from './game.js';
import { ALLIES, credit, field, place, RESPAWN, spawn } from './infantry.js';
import { chestChanged } from './footBag.js';
import { muzzleOf } from './infantryAi.js';
import { addBody } from './infantryBodies.js';
import { removeCells } from './infantryCarve.js';
import { digStroke } from './infantryDig.js';
import { BLEED, DRAG, release } from './infantryDown.js';
import { board, drop } from './infantryDrop.js';
import { addFire, updateFires } from './infantryFire.js';
import { addMine, addSmoke, dropMine, flashBang, updateGear } from './infantryGear.js';
import { GUN_IDS, GUNS, STRIKE_COOLDOWN, THROWS } from './infantryGuns.js';
import { blast, whiz } from './infantryFight.js';
import { addHole } from './infantryHoles.js';
import { addTag, dropTag } from './infantryTags.js';
import { battle, otherSide } from './infantryMaps.js';
import { nav } from './infantryNav.js';
import { breakProp, burnProp, debris, fell, markTree, squash, updateNature, wear } from './infantryNature.js';
import { backInAction, kit } from './infantryPlayer.js';
import { renewField } from './infantryRenew.js';
import { SITE } from './infantrySite.js';
import { addSupply } from './infantrySupply.js';
import { createTask } from './infantryTasks.js';
import { battleKey, closeBattle, openBattle, say } from './netClient.js';
import { cm, mm, net } from './netState.js';
import { ALIVE, DOWN, HOT, INSIDE, LMG, readSnapshot, RELOAD, SEND_GAP, SPRINT, THROW } from './netWire.js';
import { playerName, settings } from './settings.js';
import { playFlame, playHeal, playHurt, playImpact, playShot, playStep } from './sfxInfantry.js';
import { strideLength } from './soldierModel.js';
import * as THREE from 'three';
import { breakDoor, setDoor } from './yardDoors.js';

const DELAY = 0.12;
const TAU = Math.PI * 2;
const muzzle = new THREE.Vector3();
const spot = new THREE.Vector3();
const tip = { u: 0, y: 0, v: 0 };
const mix = (a, b, k) => a + (b - a) * k;
const bend = (a, b, k) => {
  const d = b - a;
  return a + (d - Math.round(d / TAU) * TAU) * k;
};

export const remote = { on: false, joined: false, id: -1, key: -1, line: null, snaps: [], offset: null, sentAt: 0, onLost: null, onStale: null };

export function beginRemote({ onLost, onStale }) {
  for (const s of field.soldiers) {
    s.alive = false;
    s.diedAt = -100;
    s.fall = 1;
    s.human = '';
  }
  field.time = 0;
  field.landing = null;
  field.waiting = false;
  drop.stage = '';
  drop.plane = null;
  field.notice.text = 'Joining the battle';
  field.notice.at = 0;
  Object.assign(remote, { on: true, joined: false, id: -1, line: openBattle(onLost), snaps: [], offset: null, sentAt: 0, onLost, onStale });
  net.send = say;
  if (battleKey() < 0) {
    onLost('The connection to the server was lost.');
    return;
  }
  say(['join', playerName(), settings.team, remote.key]);
}

export function endRemote() {
  if (!remote.on) return;
  remote.on = false;
  remote.joined = false;
  remote.line = null;
  remote.onStale = null;
  net.send = null;
  closeBattle();
}

export function pauseRemote() {
  if (remote.joined) say(['away']);
}

export function resumeRemote() {
  if (!remote.joined) return;
  remote.line.queue.length = 0;
  remote.snaps.length = 0;
  remote.offset = null;
  say(['back']);
}

export const staleRemote = () => remote.on && battleKey() !== remote.key;

function appear(lives, u, v, yaw, data) {
  const { me } = field;
  const armor = me.armor || 0;
  spawn(me, u, v, yaw);
  me.armor = armor;
  me.lives = lives;
  backInAction();
  if (data) board(me, data);
}

const HISTORY = {
  break: ([i, du, dv, power, crushed]) => breakProp(nav.props[i], du, dv, power, !!crushed),
  burn: ([i]) => burnProp(nav.props[i]),
  cells: ([i, ids, du, dv]) => removeCells(nav.props[i], ids, du, dv),
  fell: ([i, yaw, wait]) => fell(nav.trees[i], Math.sin(yaw), Math.cos(yaw), wait),
  squash: ([i]) => squash(nav.trees[i]),
  chest([i, slot, item, by]) {
    chestChanged(i, slot, item, by);
  },
  fire([id, kind, ref, u, y, v, life, size]) {
    addFire(id, kind, ref, u, y, v, life, size);
  },
  mine([id, who, u, y, v, yaw, at, until]) {
    addMine(id, who, field.soldiers[who].team, u, y, v, yaw, at, until);
  },
  unmine: ([id]) => dropMine(id),
  tag([who, u, y, v, until, men]) {
    if (until > field.time) addTag(who, u, y, v, until, men);
  },
  untag: ([who]) => dropTag(who),
  renew: () => renewField(),
  door: ([id, want]) => setDoor(id, want),
  doorgone: ([id]) => breakDoor(id),
  supply([id, u, v, y, at, items]) {
    addSupply(id, u, v, y, at, items);
  },
  smoke([id, u, y, v, at, until]) {
    addSmoke(id, u, y, v, at, until);
  },
  dig([u, v, by]) {
    if (by !== remote.id || !remote.joined) digStroke(u, v);
  },
};

function shotBy([id, u, y, v, kind, nu, ny, nv, tree, shown, size, mounted, arm]) {
  const s = field.soldiers[id];
  if (s === field.me || !s.alive) return;
  const gun = mounted ? 'lmg' : GUN_IDS[arm] || s.gun;
  const { quiet } = GUNS[gun];
  s.recoil = 1;
  if (!quiet) s.loud = field.time;
  else s.hushed = field.time;
  if (mounted && field.tank) {
    field.tank.mgTip(tip);
    place(tip.u, tip.y, tip.v, muzzle);
  } else if (!muzzleOf.find || muzzleOf.find(s, muzzle) === false) place(s.u + Math.sin(s.yaw) * 0.75, s.y + 1.4, s.v + Math.cos(s.yaw) * 0.75, muzzle);
  place(u, y, v, spot);
  if (shown && !quiet) field.fx.tracers.push({ x: muzzle.x, y: muzzle.y, z: muzzle.z, to: spot.clone(), team: s.team, size });
  if (!quiet || Math.hypot(s.u - field.me.u, s.v - field.me.v) < 22) field.fx.flashes.push({ x: muzzle.x, y: muzzle.y, z: muzzle.z, own: false, quiet, size: quiet ? 0.13 : mounted ? 0.8 : 1 });
  playShot(gun, muzzle, id);
  const l = Math.hypot(u - s.u, y - s.y - 1.4, v - s.v) || 1;
  if (!quiet) whiz(s, s.u, s.y + 1.4, s.v, (u - s.u) / l, (y - s.y - 1.4) / l, (v - s.v) / l, l);
  if (!kind) return;
  field.fx.puffs.push({ kind, u, y, v, nu, ny, nv, size });
  playImpact(kind, spot);
  if (tree < 0) return;
  markTree(nav.trees[tree], u, y, v, nu, nv, false);
  debris('wood', u, y, v, 2, 0.7, nu, nv);
}

const EVENTS = {
  shot: shotBy,
  hole([id, prop, au, ay, av, bu, by, bv, size, through]) {
    if (id !== remote.id) addHole(nav.props[prop], { u: au, y: ay, v: av }, { u: bu, y: by, v: bv }, size, !!through);
  },
  body([id, who, u, v, y, yaw, side, items]) {
    addBody(id, field.soldiers[who], u, v, y, yaw, side, items);
  },
  knock([id, by, side, knocks]) {
    const s = field.soldiers[id];
    Object.assign(s, { down: field.time + BLEED, lift: 0, fallSide: side, carry: null, knocks });
    const killer = by >= 0 ? field.soldiers[by] : null;
    if (killer === field.me && s !== killer) field.mark = { at: field.time, head: false, down: true, friend: s.team === killer.team };
    if (s.human && killer && s !== killer && (s === field.me || killer === field.me)) game.awards.push({ text: `${killer.human || 'A soldier'} knocked ${s === field.me ? 'you' : s.human} down`, coins: 0, at: game.time });
  },
  raise([id, who, hp]) {
    const s = field.soldiers[id];
    release(s);
    Object.assign(s, { hp, raisedAt: field.time, raisedBy: who >= 0 ? field.soldiers[who] : null });
    if (s === field.me) playHeal();
  },
  spray([id, du, dy, dv, d]) {
    const s = field.soldiers[id];
    if (s === field.me || !s.alive) return;
    s.loud = field.time;
    s.recoil = 0.6;
    field.fx.streams.push({ s, du, dy, dv, d });
    playFlame(place(s.u, s.y + 1.4, s.v, spot));
  },
  spawn([id, lives, u, v, yaw, data]) {
    if (id === remote.id) appear(lives, u, v, yaw, data);
  },
  flash: ([u, y, v]) => flashBang(u, y, v, null),
  out([id, lives, u, v, y]) {
    const s = field.soldiers[id];
    if (s.seat?.who === s) s.seat.who = null;
    s.seat = null;
    s.inside = false;
    Object.assign(s, { u, v, y, vu: 0, vv: 0 });
    if (id === remote.id) s.lives = lives;
  },
  down([id, by, head, side, how]) {
    const s = field.soldiers[id];
    release(s);
    s.low = s.fall > 0.7;
    s.alive = false;
    s.gone = s.lives;
    s.hp = 0;
    s.fall = 0;
    s.fallSide = side;
    s.diedAt = field.time;
    s.respawnAt = field.time + RESPAWN;
    s.carry = null;
    s.reload = 0;
    s.throwing = 0;
    if (s === field.me) {
      if (drop.stage === 'missed') s.missed = field.time;
      drop.stage = '';
    }
    s.air = 0;
    credit(s, by >= 0 ? field.soldiers[by] : null, !!head, how);
  },
  hurt([id, amount, u, v]) {
    if (id !== remote.id) return;
    Object.assign(field.me, { hurt: 1, lastHit: field.time });
    if (Math.hypot(u - field.me.u, v - field.me.v) > 0.6) Object.assign(field.me, { struckAt: field.time, struckU: u, struckV: v });
    game.player.lastHit = game.time;
    playHurt(amount);
  },
  notice([own, other]) {
    field.notice.text = net.side ? other : own;
    field.notice.at = field.time;
  },
  reward([team, text, coins, only]) {
    if (team === net.side && (only < 0 || only === remote.id)) award(text, coins);
  },
  over([result]) {
    field.over = (result === 'win') === (net.side === 0) ? 'win' : 'lose';
    setResult(field.over);
  },
  blast: ([kind, u, y, v]) => blast(kind, u, y, v, null, false),
  grenade([id, u, y, v, du, dy, dv, fuse, kind]) {
    if (id !== remote.id) field.shells.push({ u, y, v, du, dy, dv, until: field.time + fuse, by: field.soldiers[id], kind: THROWS[kind] || 'grenade', spin: Math.random() * 6, rest: false });
  },
  rocket([id, u, y, v, du, dy, dv, kind]) {
    if (id === remote.id && kind === 'rocket') return;
    field.rockets.push({ u, y, v, du, dy, dv, speed: kind === 'shell' ? 170 : 34, age: 0, by: field.soldiers[id], kind });
    if (kind !== 'rocket') return;
    place(u, y, v, spot);
    playShot('launcher', spot, id);
  },
  strike([id, u, v, du, dv, at]) {
    field.flyby = { u, v, du, dv, at, y: place(u, 0, v, spot) && SITE.y };
  },
  cannon([id, turret, gun]) {
    const { tank } = field;
    if (!tank) return;
    if (id !== remote.id) Object.assign(tank, { turret, gun });
    tank.boom(field.soldiers[id]);
  },
  name([id, name]) {
    field.soldiers[id].human = name;
    field.soldiers[id].downs = 0;
    field.soldiers[id].outs = 0;
  },
  worn: ([i, left]) => wear(nav.props[i], left),
  ...HISTORY,
};

function setState(state) {
  const { side } = net;
  const last = battle.chain.length - 1;
  field.at = side ? last - state.at : state.at;
  field.attacker = state.by ^ side;
  field.stage = state.stage;
  field.progress = state.p;
  field.attackers = state.a;
  field.defenders = state.d;
  field.contested = state.a > 0 && state.d > 0;
  field.tickets = state.k;
  field.troops = state.n;
  field.takenAt = state.z ? Math.max(0, field.takenAt) : -10;
  if (state.task) field.task?.unpack?.(state.task, side);
}

function enter(w) {
  if (w.fresh) {
    remote.id = w.id;
    net.side = w.id <= ALLIES ? 0 : 1;
    for (const s of field.soldiers) {
      s.team = (s.id <= ALLIES ? 0 : 1) ^ net.side;
      s.player = false;
    }
    field.me = field.soldiers[w.id];
    field.me.player = true;
    if (net.side) otherSide();
    field.task = createTask();
  }
  remote.snaps.length = 0;
  remote.offset = null;
  for (const e of w.log) {
    [field.time] = e;
    HISTORY[e[1]](e.slice(2));
  }
  field.time = w.t;
  net.applying = false;
  updateNature();
  updateFires();
  net.applying = true;
  for (const name of ['debris', 'puffs', 'cracks', 'thuds', 'fell', 'shatter']) field.fx[name].length = 0;
  for (const s of field.soldiers) s.human = '';
  for (const [id, name] of w.names) field.soldiers[id].human = name;
  for (const s of field.soldiers) {
    s.downs = w.downs[s.id] || 0;
    s.outs = w.outs[s.id] || 0;
  }
  setState(w.state);
  field.notice.text = battle.mission.order;
  field.notice.at = field.time;
  updateGear();
  if (w.alive) appear(w.lives, w.u, w.v, w.yaw, w.drop);
  else Object.assign(field.me, { alive: false, respawnAt: field.time + RESPAWN, diedAt: -100 });
  remote.joined = true;
}

function handle(message) {
  const [what, data, at] = message;
  if (what === 'welcome') enter(data);
  else if (what === 'full') remote.onLost?.('The battle is full. Try again in a moment.');
  else if (!remote.joined) return;
  else if (what === 'snap') {
    const snap = readSnapshot(data, SITE.y);
    const offset = snap.t - at / 1000;
    remote.offset = remote.offset === null ? offset : Math.max(offset, remote.offset - 0.0006);
    if (!remote.snaps.length || snap.t > remote.snaps[remote.snaps.length - 1].t) remote.snaps.push(snap);
    if (remote.snaps.length > 24) remote.snaps.shift();
  } else if (what === 'e') for (const [kind, ...rest] of at) EVENTS[kind]?.(rest);
  else if (what === 'state') setState(data);
}

function follow(dt) {
  const { snaps } = remote;
  if (!snaps.length) return;
  const t = field.time - DELAY;
  let i = snaps.length - 1;
  while (i > 0 && snaps[i].t > t) i -= 1;
  const a = snaps[i];
  const b = snaps[Math.min(snaps.length - 1, i + 1)];
  const k = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 1;
  const newest = snaps[snaps.length - 1];
  for (const s of field.soldiers) {
    const p = a.men[s.id];
    const q = b.men[s.id];
    if (!q) continue;
    s.hurt = Math.max(0, s.hurt - dt * 4);
    s.recoil *= Math.exp(-dt * 11);
    if (!s.alive) s.fall = Math.min(1, s.fall + dt / 0.8);
    if (s !== field.me && s.alive) s.fall = s.down ? Math.min(1, s.fall + dt / 0.7) : Math.max(0, s.fall - dt / 0.6);
    if (s === field.me) {
      const own = newest.men[s.id];
      if (s.alive && own.lives === (s.lives & 255) && own.flags & ALIVE) {
        s.hp = own.hp;
        s.armor = own.armor;
        s.lift = own.lift;
        if (own.flags & DOWN) s.down = field.time + own.back;
        else if (s.down && newest.t > s.down - BLEED + 0.4) release(s);
        if (own.flags & HOT) s.burnUntil = field.time + 0.3;
      } else if (!s.alive) s.respawnAt = field.time + own.back;
      continue;
    }
    if (!(q.flags & ALIVE)) {
      if (s.alive) Object.assign(s, { alive: false, fall: 1, diedAt: -100 });
      s.lives = q.lives;
      continue;
    }
    if (!s.alive) {
      if (q.lives === s.gone) continue;
      Object.assign(s, { alive: true, fall: 0, hurt: 0, recoil: 0, u: q.u, v: q.v, y: q.y, gone: -1 });
    }
    s.air = q.air;
    s.lives = q.lives;
    if (q.hp < s.hp) s.hurt = 1;
    s.hp = q.hp;
    const far = p.lives !== q.lives || Math.hypot(q.u - p.u, q.v - p.v) > 5;
    const g = far ? 1 : k;
    const bu = s.u;
    const bv = s.v;
    s.u = mix(p.u, q.u, g);
    s.v = mix(p.v, q.v, g);
    s.y = mix(p.y, q.y, g);
    s.yaw = bend(p.yaw, q.yaw, g);
    s.pitch = mix(p.pitch, q.pitch, g);
    s.vu = q.vu;
    s.vv = q.vv;
    s.crouch = mix(p.crouch, q.crouch, g);
    s.aim = mix(p.aim, q.aim, g);
    s.gun = q.flags & LMG ? 'lmg' : 'rifle';
    s.arm = q.arm;
    s.lift = q.lift;
    s.down = q.flags & DOWN ? field.time + q.back : 0;
    if (q.flags & HOT) s.burnUntil = field.time + 0.3;
    s.sprint = !!(q.flags & SPRINT);
    s.inside = !!(q.flags & INSIDE);
    s.reload = q.flags & RELOAD ? Math.min(0.98, s.reload + dt / 2.3) : 0;
    s.throwing = q.flags & THROW ? Math.min(0.98, s.throwing + dt / 0.95) : 0;
    const run = Math.hypot(s.u - bu, s.v - bv);
    if (far || run > 2 || dt <= 0) continue;
    const speed = Math.hypot(s.vu, s.vv);
    if (s.down) {
      s.stride += run * DRAG;
      continue;
    }
    const before = Math.floor(s.stride / Math.PI);
    s.stride += (run / strideLength(speed)) * TAU;
    const { me } = field;
    if (Math.floor(s.stride / Math.PI) !== before && speed > 1.2 && (s.u - me.u) ** 2 + (s.v - me.v) ** 2 < 900) playStep(place(s.u, s.y, s.v, spot), false, speed);
  }
  if (field.tank && a.tank && b.tank) field.tank.follow(a.tank, b.tank, k, dt, field.soldiers);
  field.task?.follow?.();
}

export function stepRemote(dt) {
  const { queue } = remote.line || { queue: [] };
  net.applying = true;
  try {
    for (const message of queue.splice(0)) handle(message);
  } finally {
    net.applying = false;
  }
  if (staleRemote() && !field.over) {
    const { onStale } = remote;
    remote.onStale = null;
    onStale?.();
    return false;
  }
  if (!remote.joined) {
    field.time += dt;
    return false;
  }
  field.time += dt;
  if (remote.offset !== null) {
    const goal = performance.now() / 1000 + remote.offset;
    const d = goal - field.time;
    field.time = Math.abs(d) > 0.4 ? goal : field.time + d * Math.min(1, dt * 4);
  }
  follow(dt);
  if (field.strike.at > 0 && field.time > field.strike.at + 5) {
    field.strike.at = -1;
    field.strike.readyAt = field.time + STRIKE_COOLDOWN;
  }
  if (field.flyby && field.time > field.flyby.at + 10) field.flyby = null;
  return true;
}

export function reportRemote() {
  const { me } = field;
  const now = performance.now() / 1000;
  if (!remote.joined || !me.alive || field.over || now - remote.sentAt < SEND_GAP) return;
  remote.sentAt = now;
  if (me.seat) {
    say(['look', mm(me.yaw), mm(me.pitch)]);
    return;
  }
  const flags = (kit.reload > 0 || kit.healing > 0 || kit.helping > 0 ? 1 : 0) | (kit.throwing > 0 ? 2 : 0) | (kit.sprint > 0.5 ? 4 : 0) | (kit.gun === 'lmg' ? 8 : 0) | (me.air << 4) | (kit.revives > 0 ? 64 : 0);
  say(['move', me.lives & 255, cm(me.u), cm(me.v), cm(me.y), mm(me.yaw), mm(me.pitch), cm(me.vu), cm(me.vv), cm(me.crouch), cm(kit.aim), flags, GUN_IDS.indexOf(kit.gun)]);
}
