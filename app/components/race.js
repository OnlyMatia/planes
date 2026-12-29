import * as THREE from 'three';
import { air } from './airState.js';
import { award, game, setResult } from './game.js';
import { nearestAlong, TRACKS, trackDirection, trackPoint, trackValue } from './raceTrack.js';
import { playCountdown, playFinish, playGate, playGateMissed } from './sfxRace.js';

const KEY = 'storm-wings-race-1';
const COUNTDOWN = 4.2;
const RESPAWN = 1.6;
const OUTRO = 2.5;
const LENIENT = 1.25;
const MISSED = 350;
const PATIENCE = 3;
const PRIZES = [50000, 30000, 20000, 14000, 10000, 8000, 6000, 5000, 4000, 3000];
const RECORD_PRIZE = 10000;
const NAMES = ['Brakko', 'Tirvel', 'Skarn', 'Ondrik', 'Pelkin', 'Zuvra', 'Halvex', 'Dasko', 'Quillon', 'Ferrin', 'Luntar', 'Vargo', 'Miskel'];
const SLOTS = [
  [0, 48, 0],
  [-20, 0, 3],
  [20, 0, 3],
  [-40, 48, 2],
  [40, 48, 2],
  [-20, 96, 7],
  [20, 96, 7],
  [-40, 144, 9],
  [0, 144, 12],
  [40, 144, 9],
  [-20, 48, 17],
  [20, 48, 17],
  [0, 0, 17],
  [-40, 96, 21],
  [40, 96, 21],
  [0, 96, 23],
  [0, 192, 17],
];
const RIVALS = 9;

const Y_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const ORIGIN = new THREE.Vector3();
const dir = new THREE.Vector3();
const spot = new THREE.Vector3();
const side = new THREE.Vector3();
const matrix = new THREE.Matrix4();
const bank = new THREE.Quaternion();
const heading = new THREE.Quaternion();
const clamp = THREE.MathUtils.clamp;

function racer(body, player, name, slot) {
  return { body, player, name, slot, gate: 0, s: 0, time: null, down: false, crashes: 0, prev: new THREE.Vector3(), fresh: true, place: 0, missed: false, fuel: -1 };
}

const me = racer(game.player, true, 'You', 0);

export const race = {
  track: null,
  index: 0,
  phase: 'off',
  goAt: COUNTDOWN,
  clock: 0,
  count: 4,
  me,
  racers: [me],
  order: [me],
  list: null,
  place: 1,
  total: 1,
  gate: 0,
  time: null,
  best: null,
  splits: new Float32Array(20),
  bestSplits: null,
  split: { at: -10, value: 0, gate: 0 },
  passed: { at: -10, gate: -1 },
  missed: false,
  record: false,
  standings: [],
  finishAt: 0,
  waypoint: new THREE.Vector3(),
  started: false,
};

let book = { next: 0, tries: 0, best: {} };

function load() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) || '{}');
    return { next: Number.isInteger(saved.next) ? saved.next : 0, tries: saved.tries || 0, best: saved.best && typeof saved.best === 'object' ? saved.best : {} };
  } catch {
    return { next: 0, tries: 0, best: {} };
  }
}

function save() {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(book));
  } catch {}
}

export function raceLocked() {
  return game.mode === 'race' && (race.track === null || race.phase === 'grid');
}

const syncClockTime = () => {
  if (air.on) race.goAt = game.time - (performance.now() / 1000 - air.goPerf);
};

export function nextTrack() {
  const { next } = load();
  return ((next % TRACKS.length) + TRACKS.length) % TRACKS.length;
}

export function rollingSpeed() {
  return game.player.fit ? game.player.fit.speed : 120;
}

function readBest() {
  const jet = game.player.fit ? game.player.fit.classId : game.playerClass;
  const entry = book.best[race.track.id]?.[jet];
  const valid = entry && Number.isFinite(entry.time) && Array.isArray(entry.splits) && entry.splits.length === race.track.gates.length;
  race.best = valid ? entry.time : null;
  race.bestSplits = valid ? entry.splits : null;
}

function resetRacer(r) {
  r.gate = 0;
  r.s = race.track.start;
  r.time = null;
  r.down = false;
  r.crashes = 0;
  r.fuel = -1;
  r.fresh = true;
  r.missed = false;
}

function begin() {
  book = load();
  race.index = air.on ? air.track % TRACKS.length : nextTrack();
  race.track = TRACKS[race.index];
  race.phase = 'grid';
  race.goAt = game.time + COUNTDOWN;
  syncClockTime();
  me.slot = air.on && air.seat ? RIVALS + air.seat : 0;
  race.clock = 0;
  race.count = 4;
  race.time = null;
  race.place = 1;
  race.gate = 0;
  race.missed = false;
  race.record = false;
  race.standings = [];
  race.started = false;
  race.split.at = -10;
  race.passed.at = -10;
  race.passed.gate = -1;
  race.racers = [me];
  race.order = [me];
  race.list = null;
  race.total = 1;
  resetRacer(me);
  readBest();
}

function enrol() {
  race.list = game.enemies;
  race.racers = [me];
  const first = Math.floor(Math.random() * NAMES.length);
  game.enemies.forEach((e, i) => {
    const r = racer(e, false, e.pilot ? e.callsign : NAMES[(first + i * 5) % NAMES.length], (i % RIVALS) + 1);
    resetRacer(r);
    e.racer = r;
    if (e.pilot) return;
    e.callsign = r.name;
    race.racers.push(r);
  });
  race.order = race.racers.slice();
  race.total = race.racers.length;
}

function welcomePilots() {
  for (const e of game.enemies) {
    if (!e.pilot) continue;
    const r = e.racer;
    const at = race.racers.indexOf(r);
    const on = e.seated || r.time !== null;
    if (on === at >= 0) continue;
    if (on) {
      resetRacer(r);
      r.name = e.callsign;
      race.racers.push(r);
      race.order.push(r);
    } else {
      race.racers.splice(at, 1);
      race.order.splice(race.order.indexOf(r), 1);
    }
    race.total = race.racers.length;
  }
}

export function faceAlong(direction, roll, out) {
  matrix.lookAt(direction, ORIGIN, Y_AXIS);
  out.setFromRotationMatrix(matrix);
  if (roll) out.multiply(bank.setFromAxisAngle(Z_AXIS, roll));
  return out;
}

export function gridPose(slot, outPosition, outQuaternion) {
  const track = race.track;
  const [lateral, back, lift] = SLOTS[slot];
  const v = rollingSpeed();
  const left = Math.max(0, race.goAt - game.time);
  const line = track.start - v * Math.min(left, COUNTDOWN) - back;
  const s = Math.max(20, line - Math.max(0, left - COUNTDOWN) * Math.max(0, Math.min(45, (line - 200) / 30)));
  trackPoint(track, s, outPosition);
  trackDirection(track, s, dir);
  side.set(-dir.z, 0, dir.x).normalize();
  const sway = game.time + slot * 1.7;
  outPosition.addScaledVector(side, lateral + Math.sin(sway * 0.8) * 0.7);
  outPosition.y += lift + Math.sin(sway * 1.3) * 0.5;
  const turn = trackValue(track, track.side, s) * v * v;
  faceAlong(dir, clamp(-turn / 22, -0.6, 0.6), outQuaternion);
  return s;
}

export function raceSpawn(position, quaternion) {
  begin();
  gridPose(me.slot, position, quaternion);
  me.prev.copy(position);
  return true;
}

export function lastGate(r) {
  return r.gate > 0 ? race.track.gates[r.gate - 1].s : race.track.start;
}

export function placeAtGate(r, outPosition, outQuaternion) {
  const s = lastGate(r);
  trackPoint(race.track, s, outPosition);
  trackDirection(race.track, s, dir);
  faceAlong(dir, 0, outQuaternion);
  r.s = s;
  r.down = false;
  r.fresh = true;
  r.missed = false;
}

export function raceRespawn(position, quaternion) {
  placeAtGate(me, position, quaternion);
  return true;
}

export function raceRail(flight, position, dt) {
  me.s = gridPose(me.slot, spot, heading);
  const v = rollingSpeed();
  flight.quat.copy(heading);
  flight.aimTarget.copy(faceAlong(dir, 0, heading));
  flight.aim.copy(flight.aimTarget);
  flight.visual.copy(flight.quat);
  flight.flow.copy(dir);
  flight.speed = v;
  if (dt > 0 && spot.distanceToSquared(position) < 3600) flight.velocity.subVectors(spot, position).divideScalar(dt);
  else {
    position.copy(spot);
    flight.velocity.copy(dir).multiplyScalar(v);
  }
}

export function passGate(r, now, dt) {
  const gate = race.track.gates[r.gate];
  if (!gate || r.time !== null) return false;
  const p = r.body.position;
  if (r.fresh) {
    r.fresh = false;
    return false;
  }
  const before = spot.subVectors(r.prev, gate.position).dot(gate.direction);
  const after = spot.subVectors(p, gate.position).dot(gate.direction);
  if (before >= 0 || after < 0) return false;
  const u = before / (before - after);
  spot.lerpVectors(r.prev, p, u);
  const reach = gate.radius * LENIENT;
  if (r.player && spot.distanceToSquared(gate.position) > reach * reach) return false;
  const at = Math.max(0, now - dt * (1 - u) - race.goAt);
  r.gate += 1;
  r.missed = false;
  if (gate.last) r.time = at;
  if (r.player) playerPassed(gate, at);
  return true;
}

function playerPassed(gate, at) {
  race.splits[gate.order] = at;
  race.gate = me.gate;
  race.missed = false;
  race.passed.at = game.time;
  race.passed.gate = gate.order;
  if (race.bestSplits) {
    race.split.at = game.time;
    race.split.gate = gate.order;
    race.split.value = at - race.bestSplits[gate.order];
  }
  if (gate.last) finish(at);
  else playGate();
}

function finish(at) {
  race.time = at;
  race.clock = at;
  race.phase = 'done';
  race.finishAt = game.time;
  game.waypoint = null;
  rank();
  race.place = me.place;
  playFinish(me.place === 1);
  air.close?.();
  award(`${ordinal(me.place)} place`, PRIZES[me.place - 1] || 2000);
  if (race.best === null || at < race.best) {
    const jet = game.player.fit.classId;
    if (race.best !== null) award('New best time', RECORD_PRIZE);
    book.best[race.track.id] = { ...book.best[race.track.id], [jet]: { time: Math.round(at * 1000) / 1000, splits: Array.from(race.splits, (v) => Math.round(v * 1000) / 1000) } };
    race.record = true;
    race.best = at;
  }
  book.next = (race.index + 1) % TRACKS.length;
  book.tries = 0;
  save();
}

export function ordinal(n) {
  return `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
}

export function raceClock(seconds, digits = 1) {
  const unit = 10 ** digits;
  const total = Math.floor(seconds * unit + 1e-6);
  const minutes = Math.floor(total / (60 * unit));
  const rest = total - minutes * 60 * unit;
  return `${minutes}:${(rest / unit).toFixed(digits).padStart(3 + digits, '0')}`;
}

function leads(x, y) {
  if (x.time !== null || y.time !== null) {
    if (x.time === null) return false;
    return y.time === null || x.time < y.time;
  }
  if (x.gate !== y.gate) return x.gate > y.gate;
  return x.s > y.s;
}

function rank() {
  const list = race.order;
  for (let i = 1; i < list.length; i++) {
    const r = list[i];
    let j = i - 1;
    while (j >= 0 && leads(r, list[j])) {
      list[j + 1] = list[j];
      j -= 1;
    }
    list[j + 1] = r;
  }
  for (let i = 0; i < list.length; i++) list[i].place = i + 1;
}

function follow() {
  const track = race.track;
  const p = game.player;
  if (p.dead) {
    if (!me.down) {
      me.down = true;
      me.crashes += 1;
      me.fuel = p.fuel;
      p.respawnAt = game.time + RESPAWN;
    }
    return;
  }
  if (me.fuel >= 0) {
    p.fuel = Math.min(p.fuel, Math.max(0.15, me.fuel));
    me.fuel = -1;
  }
  if (me.time !== null) {
    me.s = nearestAlong(track, p.position, track.finish - 100, track.length);
    return;
  }
  const gate = track.gates[me.gate];
  const s = nearestAlong(track, p.position, lastGate(me) - 240, gate.s + 640);
  const beyond = spot.subVectors(p.position, gate.position).dot(gate.direction);
  if (!me.missed && s > gate.s + MISSED * 0.8 && beyond > MISSED) {
    me.missed = true;
    playGateMissed();
  } else if (me.missed && s < gate.s - 60) me.missed = false;
  race.missed = me.missed;
  me.s = Math.min(s, gate.s - 1);
}

function countdown() {
  if (!race.started) {
    race.started = true;
    book.tries += 1;
    if (book.tries >= PATIENCE) {
      book.tries = 0;
      book.next = (race.index + 1) % TRACKS.length;
    }
    save();
  }
  const left = race.goAt - game.time;
  const count = left > 0 ? Math.min(4, Math.ceil(left)) : 0;
  if (count !== race.count) playCountdown(count === 0);
  race.count = count;
  if (left <= 0) race.phase = 'run';
}

function complete() {
  rank();
  race.standings = race.order.map((r) => ({ place: r.place, name: r.name, time: r.time, player: r.player }));
  setResult(race.place === 1 ? 'win' : 'lose');
  game.resultAt = game.time;
}

export function updateRace(dt) {
  if (!race.track || game.mode !== 'race') return;
  if (race.list !== game.enemies) enrol();
  if (air.on) {
    syncClockTime();
    welcomePilots();
  }
  const p = game.player;
  if (race.phase === 'grid') {
    me.prev.copy(p.position);
    me.fresh = false;
    if (dt <= 0) {
      if (!race.started) readBest();
      return;
    }
    countdown();
    game.waypoint = race.waypoint.copy(race.track.gates[0].position);
    rank();
    race.place = me.place;
    return;
  }
  if (dt <= 0) return;
  if (race.phase === 'run') {
    race.clock = game.time - race.goAt;
    if (!p.dead) {
      passGate(me, game.time, dt);
      me.prev.copy(p.position);
    }
  }
  follow();
  if (race.phase === 'run') {
    rank();
    race.place = me.place;
    game.waypoint = race.waypoint.copy(race.track.gates[me.gate].position);
  } else if (!game.result && game.time > race.finishAt + OUTRO) complete();
}
