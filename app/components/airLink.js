import * as THREE from 'three';
import { resetArsenal } from './arsenal.js';
import { air, homeId, leaveAir, myId, netId, SEATS, tellAir } from './airState.js';
import { ALIVE, packHerd, packSelf, readFrame, ROLLING } from './airWire.js';
import { base, missionNow, openBunker } from './base.js';
import { enemyBolts, fireBolt, playerHit, teamPool } from './bolts.js';
import { countBlast, showBlast } from './bombs.js';
import { fireBomb, hitCapital } from './capitals.js';
import { classFor, SHIP_CLASSES } from './classes.js';
import { arena, shakePursuers, takeCommand } from './enemies.js';
import { deployFlares } from './flares.js';
import { award, damageTarget, destroyEnemy, downTurret, game, setResult } from './game.js';
import { computeFit } from './loadout.js';
import { launchSound, release } from './missiles.js';
import { BOTS } from './modes.js';
import { closeSky, openSky, say, sayRaw } from './netClient.js';
import { useAux as triggerAux } from './ordnance.js';
import { getProfile } from './profile.js';
import { nextTrack, race } from './race.js';
import { playerName, settings } from './settings.js';
import { playLaser } from './sfx.js';
import { setupTactics } from './tactics.js';
import { recordTrack } from './trackLog.js';
import { followWeather, weatherNow } from './weather.js';

const SELF_GAP = 0.05;
const HERD_GAP = 0.1;
const FLUSH_GAP = 0.04;
const STATE_GAP = 0.5;
const PILOT_DELAY = 0.11;
const HERD_DELAY = 0.17;
const REACH = 0.35;
const JUMP = 420;
const TEXT = 9000;
const WAIT = 25;
const READY_WAIT = 15;
const COUNT = 4.2;
const PHASES = ['defenses', 'bomb', 'done'];
const HEX = /^#[0-9a-f]{6}$/i;

const now = () => performance.now() / 1000;
const beat = () => now() % 4096;
const track = () => ({ offset: null, snaps: [], at: 0, last: 0 });
const link = { line: null, seats: Array(SEATS).fill(null), herd: track(), tracks: [], born: 0, setup: null, selfAt: 0, herdAt: 0, flushAt: 0, stateAt: 0, joined: false, watchers: new Set() };

const origin = new THREE.Vector3();
const way = new THREE.Vector3();
const lead = new THREE.Vector3();
const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const round = (x, k = 100) => Math.round(x * k) / k;
const rand = (a, b) => a + Math.random() * (b - a);

function news() {
  link.seats = link.seats.slice();
  for (const fn of link.watchers) fn();
}

export const watchSeats = (fn) => {
  link.watchers.add(fn);
  return () => link.watchers.delete(fn);
};
export const readSeats = () => link.seats;

export function skyWish(mode, classId) {
  const { levels, bought, gun, missile, aux, plating, paint } = getProfile().jets[classId];
  return { mode, name: playerName(), cls: classId, jet: { levels, bought, gun, missile, aux, plating, paint }, side: mode === 'fleet' && settings.team === '2' ? 1 : 0, tag: Math.floor(Math.random() * 1e9) };
}

export function cleanCard(card) {
  const cls = SHIP_CLASSES[card.cls] ? card.cls : 'f35';
  const jet = card.jet && typeof card.jet === 'object' ? card.jet : {};
  const { paint } = jet;
  const fine = paint && HEX.test(paint.primary) && HEX.test(paint.secondary);
  return { ...card, cls, jet: { ...jet, paint: fine ? paint : null } };
}

const age = () => now() - link.born;

function follow(setup, years) {
  link.setup = setup;
  link.born = now() - years;
  if (!setup) return;
  air.track = setup.track || 0;
  air.goPerf = link.born + (setup.go || 0);
}

function share(patch) {
  link.setup = { ...link.setup, ...patch };
  follow(link.setup, age());
  say(['setup', link.setup]);
}

function startNow() {
  if (air.mode !== 'race' || race.phase !== 'grid' || air.goPerf - now() < COUNT + 0.4) return;
  if (air.host) share({ go: age() + COUNT });
  else tellAir('go');
}

export function beginAir(info, onLost) {
  Object.assign(air, { on: true, host: info.host, mode: info.mode, seat: info.seat, side: info.side, first: BOTS[info.mode], applying: false, trust: false, payTo: -1, hitAt: -10, shoot, close: () => say(['over']), go: startNow });
  air.out.length = 0;
  Object.assign(link, { line: openSky(onLost), seats: Array(SEATS).fill(null), herd: track(), tracks: Array.from({ length: SEATS }, track), selfAt: 0, herdAt: 0, flushAt: 0, stateAt: 0, joined: false });
  for (const card of info.seats) link.seats[card.seat] = cleanCard(card);
  news();
  follow(info.setup, info.age);
  if (air.host && !info.setup) share({ track: nextTrack(), go: info.age + WAIT });
  if (!link.line) onLost('The connection to the server was lost.');
}

export function endAir() {
  if (!air.on) return;
  leaveAir();
  link.line = null;
  link.seats = Array(SEATS).fill(null);
  link.joined = false;
  closeSky();
}

export const restAir = () => say(['rest']);

export function wakeAir() {
  for (const t of [link.herd, ...link.tracks]) Object.assign(t, { offset: null, snaps: [] });
  say(['wake']);
}

function bodyOf(id) {
  if (id === null || id === undefined) return null;
  if (id === -1) return game.player;
  if (id >= 0) return game.enemies[id] || null;
  return game.turrets.find((tu) => tu.id === id) || null;
}

function aimed(target, from, speed) {
  const d = target.position.distanceTo(from);
  return lead.copy(target.position).addScaledVector(target.velocity, d / speed).sub(from).normalize();
}

function shoot(from, direction, speed, life, owner, damage, size, forced) {
  const body = bodyOf(owner);
  if (!body) return;
  const { target } = body;
  const human = owner !== -1 && target?.pilot && !forced;
  way.copy(direction).normalize();
  const event = ['shot', netId(owner), ...origin.subVectors(from, body.position).toArray().map((x) => round(x, 10)), ...way.toArray().map((x) => round(x, 1e4)), Math.round(speed), round(life), round(damage, 1e4), round(size), forced || 0];
  if (human) event.push(target.id, ...way.sub(aimed(target, from, speed)).toArray().map((x) => round(x, 1e4)));
  air.out.push(event);
}

function turnTurret(body, direction) {
  body.aim?.copy(direction);
  if (body.yaw === undefined) return;
  body.yaw = Math.atan2(direction.x, direction.z);
  body.pitch = Math.asin(THREE.MathUtils.clamp(direction.y, -1, 1));
  body.recoil = 1;
}

function acting(body, fn) {
  air.applying = true;
  air.body = body;
  try {
    fn(body);
  } finally {
    air.applying = false;
    air.body = null;
  }
}

function stocked(body) {
  if (!body.fit) return false;
  if (!body.ammo) resetArsenal(body);
  Object.assign(body.ammo, { flares: 9, flareReadyAt: 0, aux: 99, auxReadyAt: 0 });
  body.empUntil = 0;
  return true;
}

const HEARD = {
  shot(who, [id, ox, oy, oz, dx, dy, dz, speed, life, damage, size, forced, prey, ex, ey, ez]) {
    const body = bodyOf(homeId(id));
    if (!body || body === game.player) return;
    origin.set(ox, oy, oz).add(body.position);
    way.set(dx, dy, dz);
    if (prey === myId()) {
      aimed(game.player, origin, speed);
      way.set(lead.x + ex, lead.y + ey, lead.z + ez).normalize();
    }
    if (body.kind === 'turret') turnTurret(body, way);
    const pool = air.mode === 'ffa' || air.mode === 'race' ? enemyBolts : teamPool(body.team);
    acting(body, () => fireBolt(pool, origin, way, speed, life, body.id, damage, size, body.team, forced || null));
    playLaser(true, origin, size, body.fit?.gun?.id);
  },
  rocket(who, [id, prey]) {
    const body = bodyOf(homeId(id));
    if (!body?.fit?.missile || body === game.player) return;
    acting(body, () => release(body.id, body, bodyOf(homeId(prey))));
    launchSound(body.position, body.fit.missile.id);
  },
  flare(who, [id]) {
    const body = bodyOf(homeId(id));
    if (body && body !== game.player && stocked(body)) acting(body, deployFlares);
  },
  aux(who, [id]) {
    const body = bodyOf(homeId(id));
    if (body && body !== game.player && stocked(body)) acting(body, triggerAux);
  },
  blast(who, [x, y, z]) {
    origin.set(x, y, z);
    showBlast(origin);
    if (!air.host) return;
    air.payTo = who.id;
    air.hitAt = game.time;
    try {
      countBlast(origin, who.team);
    } finally {
      air.payTo = -1;
    }
  },
  drop(who, [i, x, y, z, vx, vy, vz]) {
    const target = game.capitals[i];
    if (target) acting(null, () => fireBomb(origin.set(x, y, z), way.set(vx, vy, vz), 1 - target.team));
  },
  hit(who, [id, amount]) {
    const at = homeId(id);
    const body = bodyOf(at);
    if (!body || !(amount > 0) || (at !== -1 && (!air.host || body.pilot))) return;
    if (at === -1 ? body.dead : !body.alive) return;
    air.trust = true;
    air.hitAt = game.time;
    try {
      damageTarget(body, amount, who.id, body.position);
    } finally {
      air.trust = false;
    }
  },
  down(who, [id, by]) {
    const at = homeId(id);
    const body = at === -1 ? null : bodyOf(at);
    if (!body) return;
    const killer = by === null ? null : homeId(by);
    if (killer === -1) playerHit.at = playerHit.killAt = game.time;
    if (body.kind === 'turret') {
      if (body.alive) acting(null, () => downTurret(body, killer));
      return;
    }
    const line = body.pilot ? link.tracks[body.seat] : link.herd;
    body.gone = line.last;
    if (body.alive || killer === -1) acting(null, () => destroyEnemy(body, killer));
  },
  pay(who, [id, text, coins]) {
    if (homeId(id) === -1) award(String(text).slice(0, 60), Number(coins) || 0);
  },
  jet(who, [id, jet, cls]) {
    const e = game.enemies[id];
    if (!e || e.pilot || air.host || !jet) return;
    e.jet = jet;
    e.fit = computeFit(cls || e.cls.id, jet);
    e.armor = e.fit.armor;
  },
  shake(who, [chance]) {
    if (air.host) shakePursuers(who, chance);
  },
  end(who, [side]) {
    acting(null, () => setResult(side === air.side ? 'win' : 'lose'));
  },
  lap(who, [gate, s, time, down]) {
    if (who.racer) Object.assign(who.racer, { gate, s, time, down: !!down });
  },
  go() {
    if (air.host) startNow();
  },
  sync() {
    if (!air.host) return;
    game.enemies.forEach((e) => e.jet && !e.pilot && tellAir('jet', e.id, e.jet, e.jetClass || 0));
    link.stateAt = 0;
  },
  state(who, [state]) {
    if (!air.host) followState(state);
  },
};

function stateNow() {
  const state = { w: weatherNow().map((x) => (typeof x === 'number' ? round(x, 1e4) : x)) };
  if (air.mode === 'race') state.r = game.enemies.slice(0, air.first).map(({ racer: r }) => (r ? [r.gate, Math.round(r.s), r.time === null ? null : round(r.time, 1000)] : 0));
  if (air.mode === 'ffa') state.a = arena.ready ? [Math.round(arena.center.x), Math.round(arena.center.z)] : 0;
  if (game.turrets.length) state.tu = game.turrets.map((tu) => (tu.alive ? Math.max(1, Math.round(tu.health * 100)) : 0));
  if (game.capitals.length) state.c = game.capitals.map((c) => c.hits);
  if (air.mode === 'assault' && base.active) state.m = [PHASES.indexOf(missionNow()), base.tickets];
  return state;
}

function followState({ w, r, a, tu, c, m }) {
  if (w) followWeather(w);
  if (a) {
    arena.center.set(a[0], 0, a[1]);
    arena.ready = true;
  }
  r?.forEach((x, i) => {
    const racer = game.enemies[i]?.racer;
    if (racer && x) Object.assign(racer, { gate: x[0], s: x[1], time: x[2], down: !game.enemies[i].alive });
  });
  if (m && base.active) {
    [, base.tickets] = m;
    if (m[0] >= 1 && missionNow() === 'defenses') openBunker();
  }
  tu?.forEach((h, i) => {
    const turret = game.turrets[i];
    if (!turret) return;
    if (h > 0) Object.assign(turret, { alive: true, health: h / 100 }, turret.wasAlive === false ? { wasAlive: true } : null);
    else if (turret.alive) Object.assign(turret, { alive: false, health: 0 });
  });
  c?.forEach((hits, i) => {
    const capital = game.capitals[i];
    if (!capital || capital.hits >= hits) return;
    capital.hits = hits - 1;
    hitCapital(capital);
  });
}

function command(seat) {
  const before = air.host;
  air.host = seat === air.seat;
  Object.assign(link.herd, { offset: null, snaps: [], last: 0 });
  for (const e of game.enemies) if (!e.pilot) e.gone = 0;
  if (!air.host || before || !game.enemies.length) return;
  for (const e of game.enemies) if (!e.pilot) takeCommand(e);
  for (const tu of game.turrets) Object.assign(tu, { target: null, nextThink: 0, nextShot: game.time + rand(1, 3) });
  if (air.mode === 'race') {
    for (const e of game.enemies) if (!e.pilot && e.racer) Object.assign(e.racer, { fresh: true, fit: null });
  } else setupTactics();
}

function pour(t, frame, at) {
  const lag = at - frame.t;
  if (t.offset === null || Math.abs(lag - t.offset) > 4) {
    t.offset = lag;
    t.snaps.length = 0;
  } else t.offset = lag < t.offset ? lag : t.offset + (lag - t.offset) * 0.01;
  t.last = frame.t;
  t.snaps.push(frame);
  if (t.snaps.length > 14) t.snaps.shift();
}

function takeFrame(data, at) {
  const frame = readFrame(data);
  if (!frame) return;
  const when = (at / 1000) % 4096;
  if (frame.herd) {
    if (!air.host) pour(link.herd, frame, when);
    return;
  }
  const t = link.tracks[frame.list[0].id - air.first];
  if (t) pour(t, frame, when);
}

function hear(message) {
  const [what, a, b] = message;
  if (what === 'frame') takeFrame(a, b);
  else if (what === 'seat') {
    link.seats[a.seat] = cleanCard(a);
    Object.assign(link.tracks[a.seat], track());
    news();
    if (link.joined) game.awards.push({ text: `${a.name} joined`, coins: 0, at: game.time });
  } else if (what === 'unseat') {
    const card = link.seats[a];
    link.seats[a] = null;
    news();
    if (card) game.awards.push({ text: `${card.name} left`, coins: 0, at: game.time });
  } else if (what === 'resting') {
    if (link.seats[a]) link.seats[a].resting = b;
  } else if (what === 'host') command(a);
  else if (what === 'setup') follow(a, b);
  else if (what === 'air') {
    const who = game.enemies[air.first + a];
    if (!who || !Array.isArray(b)) return;
    for (const [name, ...rest] of b) if (Object.hasOwn(HEARD, name)) HEARD[name](who, rest);
  }
}

function flush() {
  let part = [];
  let size = 0;
  const send = () => {
    if (part.length) sayRaw(`["air",[${part.join(',')}]]`);
    part = [];
    size = 0;
  };
  for (const event of air.out) {
    const text = JSON.stringify(event);
    if (size + text.length > TEXT) send();
    part.push(text);
    size += text.length;
  }
  send();
  air.out.length = 0;
}

export function stepAir() {
  if (!air.on || !link.line) return;
  const { queue } = link.line;
  while (queue.length) hear(queue.shift());
  const t = now();
  const b = beat();
  if (link.herd.offset !== null) link.herd.at = b - link.herd.offset - HERD_DELAY;
  for (const line of link.tracks) if (line.offset !== null) line.at = b - line.offset - PILOT_DELAY;
  if (game.paused || !game.ready || !game.enemies.length) return;
  if (!link.joined) {
    link.joined = true;
    say(['ready']);
    if (air.host) share({ go: Math.max(link.setup?.go || 0, age() + READY_WAIT) });
    else tellAir('sync');
  }
  if (t - link.selfAt > SELF_GAP) {
    link.selfAt = t;
    sayRaw(packSelf(b, myId(), game.player));
  }
  if (air.host && t - link.herdAt > HERD_GAP) {
    link.herdAt = t;
    sayRaw(packHerd(b, game.enemies, air.first));
  }
  if (t - link.stateAt > STATE_GAP) {
    link.stateAt = t;
    if (air.host) tellAir('state', stateNow());
    if (air.mode === 'race' && race.track) tellAir('lap', race.me.gate, Math.round(race.me.s), race.me.time, race.me.down ? 1 : 0);
  }
  if (t - link.flushAt > FLUSH_GAP) {
    link.flushAt = t;
    flush();
  }
}

function between(e, a, b, u, span) {
  const u2 = u * u;
  const u3 = u2 * u;
  const h0 = 2 * u3 - 3 * u2 + 1;
  const h1 = u3 - 2 * u2 + u;
  const h2 = 3 * u2 - 2 * u3;
  const h3 = u3 - u2;
  const at = (k) => h0 * a.p[k] + h1 * span * a.v[k] + h2 * b.p[k] + h3 * span * b.v[k];
  e.position.set(at(0), at(1), at(2));
  e.velocity.set(a.v[0] + (b.v[0] - a.v[0]) * u, a.v[1] + (b.v[1] - a.v[1]) * u, a.v[2] + (b.v[2] - a.v[2]) * u);
}

export function updatePuppet(e, dt) {
  const line = e.pilot ? link.tracks[e.seat] : link.herd;
  const i = e.pilot ? 0 : e.id;
  const { snaps, at } = line;
  let k = snaps.length - 1;
  while (k > 0 && snaps[k].t > at) k -= 1;
  const from = snaps[k];
  const a = from?.list[i];
  if (!a || (e.pilot && (!e.seated || link.seats[e.seat]?.resting)) || from.t <= (e.gone || 0) || !(a.flags & ALIVE)) {
    e.alive = false;
    recordTrack(e, true);
    if (e.pilot && (!e.seated || link.seats[e.seat]?.resting)) e.counted = true;
    return;
  }
  const next = snaps[k + 1];
  const b = next?.list[i];
  const span = b ? next.t - from.t : 0;
  const near = b && b.flags & ALIVE && span < 1 && Math.abs(b.p[0] - a.p[0]) + Math.abs(b.p[1] - a.p[1]) + Math.abs(b.p[2] - a.p[2]) < JUMP;
  qa.fromArray(a.q).normalize();
  if (near) {
    const u = THREE.MathUtils.clamp((at - from.t) / span, 0, 1);
    between(e, a, b, u, span);
    qb.fromArray(b.q).normalize();
    e.pull = Math.min(1, qa.angleTo(qb) / span / 1.7);
    qa.slerp(qb, u);
  } else {
    const ahead = THREE.MathUtils.clamp(at - from.t, 0, REACH);
    e.position.set(a.p[0] + a.v[0] * ahead, a.p[1] + a.v[1] * ahead, a.p[2] + a.v[2] * ahead);
    e.velocity.fromArray(a.v);
  }
  e.quaternion.copy(qa);
  e.hitQuat.copy(qa);
  e.forward.set(0, 0, 1).applyQuaternion(qa);
  e.speed = e.velocity.length();
  e.boost = a.boost;
  e.health = a.health;
  e.takeoff = !!(a.flags & ROLLING);
  e.maneuver = null;
  e.roll = 0;
  e.alive = true;
  if (dt > 0) recordTrack(e, false);
}

export function dressPilot(e, card, spec) {
  const cls = classFor(card.cls);
  const fit = computeFit(cls.id, card.jet);
  Object.assign(e, { pilot: true, seated: true, seat: card.seat, callsign: card.name, cls, spec, fit, jet: card.jet, armor: fit.armor, pylons: spec.pylons, hit: spec.hit, hitRadius: cls.hitRadius, gone: 0, duty: null });
  if (e.racer) e.racer.name = card.name;
  resetArsenal(e);
}

export function emptySeat(e) {
  Object.assign(e, { pilot: true, seated: false, alive: false, counted: true, seat: e.id - air.first, respawnAt: Infinity });
}
