import fs from 'node:fs';
import { parentPort, workerData } from 'node:worker_threads';
import zlib from 'node:zlib';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { game, resetGame } from '../app/components/game.js';
import { ALLIES, clamp, clearSpot, field, freeCover, leaveSeat, MAX_SOLDIERS, respawn, startField, updateSector } from '../app/components/infantry.js';
import { updateBots } from '../app/components/infantryAi.js';
import { containerOf, updateBodies } from '../app/components/infantryBodies.js';
import { dropCells } from '../app/components/infantryCarve.js';
import { digStroke } from '../app/components/infantryDig.js';
import { raise, updateDown } from '../app/components/infantryDown.js';
import { checkpoint, RING, settle } from '../app/components/infantryDrop.js';
import { sprayFire, updateFires } from '../app/components/infantryFire.js';
import { harm, launchRocket, throwShell, updateRockets, updateShells, updateStrike } from '../app/components/infantryFight.js';
import { mines, placeMine, popMine, updateGear } from '../app/components/infantryGear.js';
import { GUN_IDS, GUNS, powerAt, STRIKE_COOLDOWN, THROWS } from '../app/components/infantryGuns.js';
import { cleanItem, emptied, keyOf } from '../app/components/infantryLoot.js';
import { battle, FIELD, rollBattle, setBattle } from '../app/components/infantryMaps.js';
import { HEAL_HP } from '../app/components/infantryMeds.js';
import { KEEP, MOST_WALLS, punch, wooden } from '../app/components/infantryHoles.js';
import { buildNav, groundAt, nav } from '../app/components/infantryNav.js';
import { chipProp, hurtProp, updateNature, woundTree } from '../app/components/infantryNature.js';
import { createProps } from '../app/components/infantryProps.js';
import { SITE } from '../app/components/infantrySite.js';
import { leavePost } from '../app/components/infantryPosts.js';
import { updateSupply } from '../app/components/infantrySupply.js';
import { clearTag, setTag, updateTags } from '../app/components/infantryTags.js';
import { parkTank, TANK } from '../app/components/infantryTank.js';
import { cm, mm, net } from '../app/components/netState.js';
import { cleanName, packSnapshot } from '../app/components/netWire.js';
import { decodeCover, decodeHeights, terrainState } from '../app/components/terrain.js';
import { isMain } from '../app/components/bombRules.js';
import { doorNear, doors, updateDoors, toggleDoor } from '../app/components/yardDoors.js';

const ROOT = new URL('../public/', import.meta.url);
const TICK = 25;
const SNAP = 0.05;
const NEXT_AFTER = 5;
const IDLE_AFTER = 90;
const PLAYERS = 24;
const LASTING = new Set(['break', 'burn', 'cells', 'fell', 'squash', 'dig', 'chest', 'fire', 'smoke', 'mine', 'unmine', 'tag', 'untag', 'renew', 'supply', 'door', 'doorgone']);
const TANK_GUN = { gap: 0.082, damage: 24, head: 1.9, near: 80, far: 260, least: 0.6 };

const people = new Map();
let world = null;
let log = [];
let events = [];
let base = null;
let endAt = 0;
let emptyFor = 0;
let snapAt = 0;
let stateAt = 0;
let lastState = '';
let lastCount = 0;

net.role = 'server';
const send = (to, message) => parentPort.postMessage({ to, text: JSON.stringify(message) });
const everyone = (filter = () => true) => [...people.values()].filter(filter).map((p) => p.id);
const active = (p) => p.stage === 'in';

async function loadBase() {
  const unpack = (name) => new Uint8Array(zlib.gunzipSync(fs.readFileSync(new URL(`terrain/${name}`, ROOT))));
  const cover = decodeCover(unpack('cover.bin'));
  Object.assign(terrainState, { heights: decodeHeights(unpack('height.bin')), depth: cover.depth, forest: cover.forest, active: true });
  const file = fs.readFileSync(new URL('models/base.glb', ROOT));
  globalThis.self ??= globalThis;
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const model = await loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '');
  base = model.scene;
}

function info() {
  return { map: battle.map.id, task: battle.mission.id, seed: battle.seed, mirror: battle.mirror, key: battle.id };
}

function lobby() {
  return ['lobby', { ...info(), mapName: battle.map.name, mission: battle.mission.name, players: everyone((p) => p.stage !== 'lobby').length }];
}

function count() {
  const now = everyone((p) => p.stage !== 'lobby').length;
  if (now === lastCount) return;
  lastCount = now;
  parentPort.postMessage({ playing: now });
}

function newBattle() {
  world?.dispose();
  const wanted = (process.env.STORM_BATTLE || '').split(':');
  if (wanted.length > 1) setBattle(wanted[0], wanted[1], { seed: Number(wanted[2]) || undefined });
  else rollBattle(workerData.task);
  resetGame('ground');
  buildNav();
  world = createProps(base, new THREE.Vector3(SITE.x, 0, SITE.z));
  for (const mold of Object.values(world.molds)) mold.get();
  log = [];
  events = [];
  net.out.length = 0;
  startField();
  parkTank();
  const spare = field.soldiers[0];
  spare.alive = false;
  spare.diedAt = -100;
  spare.respawnAt = Infinity;
  net.out.length = 0;
  endAt = 0;
  snapAt = 0;
  stateAt = 0;
  lastState = '';
  for (const p of people.values()) {
    p.stage = 'lobby';
    p.man = null;
  }
  send(everyone(), ['battle', info()]);
  send(everyone(), lobby());
  count();
}

const humans = (team) => everyone((p) => p.stage !== 'lobby' && p.man && p.man.team === team).length;

function weigh() {
  field.fair = humans(0) > 0 && humans(1) > 0;
}

function pickBot(team) {
  const free = field.soldiers.filter((s) => s.id > 0 && !s.benched && s.team === team && !s.human && !s.carry && !s.seat);
  if (field.task?.squads) return free.find((s) => s.alive) || free[0] || null;
  return free.find((s) => !s.alive) || free.sort((a, b) => a.watched - b.watched || a.id - b.id)[0] || null;
}

function takeOver(s) {
  freeCover(s);
  leaveSeat(s);
  leavePost(s);
  s.rescue = null;
  s.path.length = 0;
  s.board = null;
  s.air = 0;
  s.hang = 0;
  s.spare = false;
  s.target = null;
  s.rushing = false;
  s.state = 'idle';
  s.player = true;
  s.gas = 0;
  s.steer = 0;
  s.gun = 'rifle';
  s.strike ??= { readyAt: field.time, at: -1, u: 0, v: 0, y: 0, du: 1, dv: 0, dropped: 0, by: s };
}

function giveBack(s) {
  clearTag(s.id);
  s.spare = false;
  if (s.air || s.drop) {
    s.air = 0;
    s.drop = null;
    s.landed = true;
    const at = checkpoint();
    clearSpot(at.u, at.v, 8, s);
    s.y = groundAt(s.u, s.v);
    s.vu = 0;
    s.vv = 0;
  }
  if (s.down) s.down = field.time;
  s.player = false;
  s.quiet = false;
  s.arm = '';
  s.helping = null;
  s.gas = 0;
  s.steer = 0;
  s.state = 'idle';
  s.until = field.time;
  s.throwing = 0;
  s.reload = 0;
  s.rounds = 30;
  s.grenadeAt = field.time + 10;
  s.gun = s.id % 5 === 3 ? 'lmg' : 'rifle';
  if (field.task?.squads) Object.assign(s, { arm: s.main || 'pistol', cash: s.cash || 800, pocket: s.pocket || {}, grenadeAt: Infinity });
}

function names() {
  return field.soldiers.filter((s) => s.human).map((s) => [s.id, s.human]);
}

function stateNow() {
  return { at: field.at, by: field.attacker, stage: field.stage, p: mm(field.progress), a: field.attackers, d: field.defenders, k: field.tickets, n: field.troops, over: field.over, z: field.takenAt < 0 ? 0 : 1, task: field.task?.pack?.() ?? null };
}

function welcome(p, fresh) {
  const s = p.man;
  send([p.id], ['welcome', { ...info(), id: s.id, t: field.time, fresh, lives: s.lives, u: s.u, v: s.v, yaw: s.yaw, alive: s.alive, drop: s.drop, names: names(), downs: field.soldiers.map((o) => o.downs), outs: field.soldiers.map((o) => o.outs), log: log.slice(p.seen), state: stateNow() }]);
  p.seen = log.length;
}

function join(p, [name, team, key]) {
  if (key !== battle.id || p.stage !== 'lobby') {
    send([p.id], ['battle', info()]);
    return;
  }
  if (humans(0) + humans(1) >= PLAYERS) {
    send([p.id], ['full']);
    return;
  }
  p.name = cleanName(name);
  const wanted = team === '2' ? 1 : 0;
  const s = pickBot(wanted) || pickBot(1 - wanted);
  if (!s) {
    send([p.id], ['full']);
    return;
  }
  takeOver(s);
  s.landed = false;
  s.human = p.name;
  s.downs = 0;
  s.outs = 0;
  s.main = '';
  s.tool = false;
  Object.assign(p, { man: s, seen: 0, stage: 'in', nextShot: 0, nextHole: 0, gaps: {} });
  weigh();
  const squads = field.task?.squads;
  if (squads ? s.alive || field.task.frozen() : s.alive || field.time > 6) respawn(s);
  net.out.push(['name', s.id, s.human]);
  welcome(p, true);
  send(everyone(), lobby());
  count();
}

function leave(p) {
  if (p.man) {
    giveBack(p.man);
    net.out.push(['name', p.man.id, '']);
    p.man.human = '';
    p.man.downs = 0;
    p.man.outs = 0;
    p.man.landed = false;
    p.man = null;
  }
  p.stage = 'lobby';
  weigh();
  send(everyone(), lobby());
  count();
}

const num = (x, lo = -1e4, hi = 1e4) => {
  if (typeof x !== 'number' || !Number.isFinite(x)) throw new TypeError('bad number');
  return clamp(x, lo, hi);
};
const unit = (x) => num(x, -1, 1);
const pick = (list, i) => (Number.isInteger(i) && i >= 0 && i < list.length ? list[i] : null);
const reach = (s, u, v, far) => Math.hypot(s.u - u, s.v - v) <= far;

function shot(p, s, m) {
  const [name, hu, hy, hv, target, head, strong, solid, tree, prop, nu, ny, nv, du, dv, walls = 0, wide = 0.04] = m;
  const mounted = s.seat?.id === 'mg';
  const gun = name === 'tank' ? (mounted ? TANK_GUN : null) : s.seat ? null : GUNS[name];
  if (!gun || gun.melee || gun.rocket) return;
  const t = field.time;
  if ((p.nextShot || 0) > t + 0.25) return;
  p.nextShot = Math.max(p.nextShot || 0, t - 0.1) + (gun.gap * 0.92) / (gun.pellets || 1);
  const at = { u: num(hu), y: num(hy), v: num(hv) };
  const way = [unit(du), unit(dv)];
  const normal = [unit(nu), unit(ny), unit(nv)];
  const d = Math.hypot(at.u - s.u, at.v - s.v);
  if (d > 640) return;
  const damage = gun.damage * powerAt(gun, d) * (strong ? 1.6 : 1) * KEEP ** Math.round(num(walls, 0, MOST_WALLS));
  if (gun.quiet) s.hushed = t;
  else s.loud = t;
  s.recoil = 1;
  const o = pick(field.soldiers, target);
  const wood = pick(nav.trees, tree);
  const thing = pick(nav.props, prop);
  let kind = '';
  if (o && o !== s && o.alive && !o.inside && Math.hypot(o.u - at.u, o.v - at.v) < 4.5) {
    kind = 'cloth';
    harm(o, damage * (head ? gun.head : 1), s, !!head, !!gun.quiet && d > 12);
  } else if (solid) {
    kind = wood ? 'wood' : thing ? 'stone' : 'dirt';
    if (wood && Math.hypot(wood.u - at.u, wood.v - at.v) < 25) woundTree(wood, gun.damage * (gun.chip || 1), at.u, at.y, at.v, way[0], way[1], true, normal[0], normal[2]);
    else if (thing && Math.hypot(thing.u - at.u, thing.v - at.v) < 30) {
      if (wooden(thing)) punch(s, thing, at.u, at.y, at.v, way[0], 0, way[1], 0, num(wide, 0.02, 0.08), false);
      chipProp(thing, damage * (gun.chip || 1), s, way[0], way[1], at);
    }
  }
  net.out.push(['shot', s.id, cm(at.u), cm(at.y), cm(at.v), kind, ...normal.map(mm), wood && solid ? wood.id : -1, 1, name === 'sniper' || name === 'heavy' ? 2 : 1, mounted ? 1 : 0, GUN_IDS.indexOf(mounted ? 'lmg' : name)]);
}

const ACTS = {
  move(p, s, m) {
    if (!s.alive || s.seat || m[0] !== (s.lives & 255)) return;
    const eu = battle.edge ? battle.edge.u : FIELD.u1 - 2;
    const ev = battle.edge ? battle.edge.v : FIELD.v1 - 2;
    s.u = num(m[1], -eu, eu);
    s.v = num(m[2], -ev, ev);
    s.y = num(m[3], -500, 9000);
    s.yaw = num(m[4], -1e5, 1e5);
    s.pitch = num(m[5], -1.5, 1.5);
    s.vu = num(m[6], -12, 12);
    s.vv = num(m[7], -12, 12);
    s.crouch = num(m[8], 0, 1);
    s.aim = num(m[9], 0, 1);
    const flags = num(m[10], 0, 255);
    s.reload = flags & 1 ? 0.5 : 0;
    s.throwing = flags & 2 ? 0.3 : 0;
    s.sprint = !!(flags & 4);
    s.gun = flags & 8 ? 'lmg' : 'rifle';
    const gun = GUNS[pick(GUN_IDS, m[11])];
    s.arm = gun ? gun.id : '';
    if (isMain(s.arm)) s.main = s.arm;
    s.quiet = !!gun?.quiet;
    s.air = s.drop ? (flags >> 4) & 3 || 1 : 0;
    s.spare = !!(flags & 64);
  },
  look(p, s, m) {
    s.yaw = num(m[0], -1e5, 1e5);
    s.pitch = num(m[1], -1.5, 1.5);
  },
  shot,
  pierce(p, s, [id, name, au, ay, av, bu, by, bv, wide, walls]) {
    const prop = pick(nav.props, id);
    const gun = name === 'tank' ? (s.seat?.id === 'mg' ? TANK_GUN : null) : s.seat ? null : GUNS[name];
    if (!prop || !gun || gun.melee || gun.rocket || !wooden(prop)) return;
    const a = { u: num(au), y: num(ay), v: num(av) };
    const b = { u: num(bu), y: num(by), v: num(bv) };
    const thick = Math.hypot(b.u - a.u, b.y - a.y, b.v - a.v);
    if (thick < 0.004 || thick > 0.7 || Math.hypot(prop.u - a.u, prop.v - a.v) > 30) return;
    const t = field.time;
    if ((p.nextHole || 0) > t + 0.3) return;
    p.nextHole = Math.max(p.nextHole || 0, t - 0.1) + (gun.gap * 0.92) / ((gun.pellets || 1) * MOST_WALLS);
    const [du, dy, dv] = [(b.u - a.u) / thick, (b.y - a.y) / thick, (b.v - a.v) / thick];
    punch(s, prop, a.u, a.y, a.v, du, dy, dv, thick, num(wide, 0.02, 0.08), true);
    chipProp(prop, gun.damage * powerAt(gun, Math.hypot(a.u - s.u, a.v - s.v)) * KEEP ** Math.round(num(walls, 0, MOST_WALLS)) * (gun.chip || 1), s, du, dv, a);
  },
  stab(p, s, [id, head]) {
    const o = pick(field.soldiers, id);
    if (o && o !== s && reach(s, o.u, o.v, 4.5) && ready(p, 'stab', 0.5)) harm(o, GUNS.pick.damage * (head ? 1.3 : 1), s, !!head);
  },
  cut(p, s, [id, stab]) {
    const o = pick(field.soldiers, id);
    const gun = GUNS[s.arm];
    if (!gun?.knife || !o || o === s || !reach(s, o.u, o.v, 3.4) || !ready(p, 'stab', stab ? 0.8 : 0.36)) return;
    const behind = Math.cos(o.yaw - s.yaw) > 0.45;
    harm(o, stab ? (behind ? 200 : gun.stab) : behind ? 90 : gun.damage, s, false);
  },
  door(p, s, [id]) {
    const d = pick(doors.list, id);
    if (d && doorNear(s, 4) === d && ready(p, 'door', 0.4)) toggleDoor(d);
  },
  tool(p, s) {
    if (field.task?.squads) s.tool = true;
  },
  chop(p, s, m) {
    const tree = pick(nav.trees, m[0]);
    if (tree && reach(s, tree.u, tree.v, 8) && ready(p, 'stab', 0.5)) woundTree(tree, 190, num(m[1]), num(m[2]), num(m[3]), unit(m[4]), unit(m[5]), true);
  },
  pick(p, s, m) {
    const prop = pick(nav.props, m[0]);
    const at = { u: num(m[1]), y: num(m[2]), v: num(m[3]) };
    if (prop && reach(s, at.u, at.v, 6) && ready(p, 'stab', 0.5)) hurtProp(prop, 185, unit(m[4]), unit(m[5]), s, 1.4, at);
  },
  pane(p, s, m) {
    const prop = pick(nav.props, m[0]);
    const cell = prop?.mold && Number.isInteger(m[1]) ? prop.carving.cells[m[1]] : null;
    if (cell && !cell.at) dropCells(prop, [m[1]], unit(m[2]), unit(m[3]));
  },
  rocket(p, s, m) {
    if (s.seat || !ready(p, 'rocket', 2.2)) return;
    s.loud = field.time;
    launchRocket(s, num(m[0]), num(m[1]), num(m[2]), unit(m[3]), unit(m[4]), unit(m[5]));
  },
  grenade(p, s, m) {
    const kind = pick(THROWS, m[7]) || 'grenade';
    if (s.seat || kind === 'mine' || !ready(p, 'grenade', 1)) return;
    throwShell(s, num(m[0]), num(m[1]), num(m[2]), num(m[3], -40, 40), num(m[4], -40, 40), num(m[5], -40, 40), num(m[6], 0.2, 4), kind);
  },
  mine(p, s, m) {
    const [u, y, v] = [num(m[0]), num(m[1]), num(m[2])];
    if (s.seat || !reach(s, u, v, 3.5) || Math.abs(y - s.y) > 2.5 || !ready(p, 'grenade', 1)) return;
    placeMine(s, u, y, v, num(m[3], -1e5, 1e5));
  },
  popmine(p, s, [id]) {
    const m = mines.list.find((q) => q.id === id);
    if (m && reach(s, m.u, m.v, 400) && ready(p, 'popmine', 0.1)) popMine(id);
  },
  land(p, s, m) {
    if (!s.drop) return;
    s.u = num(m[0], FIELD.u0, FIELD.u1);
    s.v = num(m[1], FIELD.v0, FIELD.v1);
    s.y = num(m[2], -500, 9000);
    settle(s, Math.hypot(s.u - s.drop.tu, s.v - s.drop.tv) <= RING + 0.3);
  },
  tag(p, s, m) {
    const [u, y, v] = [num(m[0], FIELD.u0, FIELD.u1), num(m[1]), num(m[2], FIELD.v0, FIELD.v1)];
    if (reach(s, u, v, 340) && ready(p, 'tag', 0.4)) setTag(s, u, y, v);
  },
  untag(p, s) {
    clearTag(s.id);
  },
  selfup(p, s) {
    if (s.down && s.spare) {
      s.spare = false;
      raise(s, s);
    }
  },
  strike(p, s, m) {
    const k = s.strike;
    if (field.time < k.readyAt - 1 || k.at > 0) return;
    Object.assign(k, { u: num(m[0], FIELD.u0, FIELD.u1), v: num(m[1], FIELD.v0, FIELD.v1), du: unit(m[2]), dv: unit(m[3]), at: field.time + 3.6, dropped: 0, by: s });
    k.y = groundAt(k.u, k.v);
    net.out.push(['strike', s.id, cm(k.u), cm(k.v), k.du, k.dv, cm(k.at)]);
  },
  seat(p, s, [i]) {
    const tank = field.tank;
    const seat = tank && pick(tank.seats, i);
    if (seat && (s.seat || reach(s, tank.u, tank.v, TANK.reach + 2))) tank.enter(s, seat);
  },
  out(p, s) {
    if (s.seat && field.tank) field.tank.exit(s);
  },
  drive(p, s, m) {
    s.gas = unit(m[0]);
    s.steer = unit(m[1]);
  },
  aim(p, s, m) {
    s.aimYaw = num(m[0], -1e5, 1e5);
    s.aimPitch = num(m[1], -1.5, 1.5);
  },
  cannon(p, s) {
    if (s.seat?.id === 'gunner') field.tank.cannon(s);
  },
  trade(p, s, [id, slot, want, give]) {
    const chest = Number.isInteger(id) ? containerOf(id) : null;
    if (!chest?.items || chest.dead || !Number.isInteger(slot) || slot < 0 || slot >= chest.items.length || !reach(s, chest.u, chest.v, 5)) return;
    const fits = keyOf(chest.items[slot]) === want;
    if (fits) {
      chest.items[slot] = cleanItem(give);
      emptied(chest);
    }
    net.out.push(['chest', chest.id, slot, chest.items[slot], fits ? s.id : -1]);
  },
  flame(p, s, m) {
    if (s.seat || !ready(p, 'flame', 0.05)) return;
    s.loud = field.time;
    sprayFire(s, unit(m[0]), unit(m[1]), unit(m[2]));
  },
  help(p, s, [id]) {
    const o = pick(field.soldiers, id);
    if (!o?.down || o === s || o.team !== s.team || !reach(s, o.u, o.v, 3.4)) return;
    s.helping = o;
    s.helpUntil = field.time + 0.5;
  },
  giveup(p, s) {
    if (s.down) s.down = field.time;
  },
  armor(p, s) {
    if (ready(p, 'armor', 8)) s.armor = 100;
  },
  heal(p, s) {
    if (!field.task?.squads && ready(p, 'heal', 1.2)) s.hp = Math.min(100, s.hp + HEAL_HP);
  },
  plant(p, s) {
    const task = field.task;
    if (task?.reach?.(s)) task.plant(s);
  },
  dig(p, s, m) {
    const u = num(m[0]);
    const v = num(m[1]);
    if (reach(s, u, v, 6) && ready(p, 'stab', 0.5) && digStroke(u, v)) net.out.push(['dig', cm(u), cm(v), s.id]);
  },
};

function ready(p, what, gap) {
  p.gaps ??= {};
  if (field.time < (p.gaps[what] || 0)) return false;
  p.gaps[what] = field.time + gap;
  return true;
}

function handle(p, message) {
  const [what, ...rest] = message;
  if (what === 'join') join(p, rest);
  else if (what === 'leave') leave(p);
  else if (what === 'away' && p.stage === 'in') {
    p.stage = 'away';
    giveBack(p.man);
  } else if (what === 'back' && p.stage === 'away') {
    takeOver(p.man);
    p.man.lives += 1;
    p.stage = 'in';
    welcome(p, false);
  } else if (what === 'ping') send([p.id], ['pong', rest[0]]);
  else if (p.stage === 'in' && p.man && Object.hasOwn(ACTS, what) && !field.over) {
    if (!p.man.alive && what !== 'pane') return;
    if (p.man.down && what !== 'move' && what !== 'giveup' && what !== 'selfup' && what !== 'pane') return;
    if (p.man.drop && what !== 'move' && what !== 'land') return;
    ACTS[what](p, p.man, rest);
  }
}

parentPort.on('message', ({ id, kind, text }) => {
  if (kind === 'open') {
    people.set(id, { id, stage: 'lobby', man: null, seen: 0, name: '' });
    if (battle.id && world) {
      send([id], ['battle', info()]);
      send([id], lobby());
    }
    return;
  }
  const p = people.get(id);
  if (!p) return;
  if (kind === 'close') {
    leave(p);
    people.delete(id);
    return;
  }
  try {
    const message = JSON.parse(text);
    if (Array.isArray(message)) handle(p, message);
  } catch (error) {
    if (process.env.STORM_DEBUG) console.error(error);
  }
});

function strikes() {
  const keep = field.strike;
  for (const s of field.soldiers) {
    if (!s.strike || s.strike.at < 0) continue;
    field.strike = s.strike;
    updateStrike(STRIKE_COOLDOWN);
  }
  field.strike = keep;
}

function step(dt) {
  field.time += dt;
  game.time = field.time;
  updateSector(dt);
  field.tank?.update(dt);
  updateBots(dt);
  updateShells(dt);
  updateRockets(dt);
  strikes();
  updateNature();
  updateGear();
  updateDoors(dt);
  updateSupply();
  updateTags();
  updateFires();
  updateDown(dt);
  updateBodies();
  for (const list of Object.values(field.fx)) list.length = 0;
}

function flush() {
  for (const e of net.out) {
    if (LASTING.has(e[0])) log.push([cm(field.time), ...e]);
    events.push(e);
  }
  net.out.length = 0;
  if (field.time < snapAt) return;
  snapAt = field.time + SNAP;
  const to = everyone(active);
  if (events.length) {
    if (to.length) send(to, ['e', cm(field.time), events]);
    for (const id of to) people.get(id).seen = log.length;
    events = [];
  }
  if (to.length) {
    const buffer = packSnapshot(field.time, field.soldiers, field.tank, SITE.y);
    parentPort.postMessage({ to, buffer }, [buffer]);
  }
  if (field.time < stateAt) return;
  stateAt = field.time + 0.2;
  const state = JSON.stringify(stateNow());
  if (state === lastState || !to.length) return;
  lastState = state;
  parentPort.postMessage({ to, text: `["state",${state}]` });
}

let last = performance.now();

function loop() {
  const now = performance.now();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const busy = everyone((p) => p.stage !== 'lobby').length > 0;
  if (!busy && !field.over) {
    emptyFor += dt;
    if (field.time > 1 && emptyFor > IDLE_AFTER) {
      emptyFor = 0;
      newBattle();
    }
    return;
  }
  emptyFor = 0;
  step(dt);
  flush();
  if (field.over && !endAt) endAt = field.time + NEXT_AFTER;
  if (endAt && field.time > endAt) newBattle();
}

battle.id = Math.floor(Math.random() * 1e9);
await loadBase();
newBattle();
parentPort.postMessage({ ready: true, soldiers: MAX_SOLDIERS - 1, side: ALLIES });
setInterval(() => {
  try {
    loop();
  } catch (error) {
    console.error(error);
  }
}, TICK);
