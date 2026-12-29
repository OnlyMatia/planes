import * as THREE from 'three';
import { tellAir } from './airState.js';
import { flyJet, guideOverTerrain, resetFlightState } from './aiFlight.js';
import { enemyBolts, fireBolt } from './bolts.js';
import { turnLimit } from './flight.js';
import { destroyEnemy, game, isDisabled } from './game.js';
import { crashCrater } from './groundHits.js';
import { getProfile } from './profile.js';
import { gridPose, passGate, placeAtGate, race, rollingSpeed } from './race.js';
import { slideAlong, trackDirection, trackPoint, trackValue } from './raceTrack.js';
import { playFlyby, playLaser } from './sfx.js';
import { obstacleTopAt, terrainHeight } from './terrain.js';

const RESPAWN = 2.4;
const BAND = 0.07;
const BAND_TIME = 6;
const START_FUEL = 0.62;
const LANE = 24;
const WIDTH = 19;
const TIGHT = 420;
const ASSIST = 0.075;
const PREDICT = 0.3;
const RETURN = 0.9;
const LAG = 0.18;
const GUN_REACH = 760;
const GUN_CONE = 0.985;
const GUN_SCALE = 0.72;
const GUN_DAMAGE = 0.15;
const SKILLS = [0.55, 0.7, 0.85, 0.3, 1, 0.15, 0.62, 0.42, 0];
const clamp = THREE.MathUtils.clamp;

const ahead = new THREE.Vector3();
const aim = new THREE.Vector3();
const flat = new THREE.Vector3();
const off = new THREE.Vector3();
const point = new THREE.Vector3();
const muzzle = new THREE.Vector3();
const shot = new THREE.Vector3();
const order = { pull: 1, upright: false, disabled: false, roll: 0, drift: 0, boosting: false, throttle: 1 };
const climbOut = { clear: 220, low: 0, swerve: 0.6, hug: 0 };
const pace = { track: null, fit: null, speeds: null };

function holds(fit, v, bend) {
  return turnLimit(fit, v) * (0.8 - 0.28 * clamp((v - 300) / 300, 0, 1)) >= v * bend;
}

function cornerSpeed(fit, bend) {
  let low = fit.speed * 0.4;
  let high = fit.boost * 1.2;
  if (holds(fit, high, bend)) return high;
  for (let k = 0; k < 18; k++) {
    const mid = (low + high) / 2;
    if (holds(fit, mid, bend)) low = mid;
    else high = mid;
  }
  return low;
}

export function planSpeeds(track, fit) {
  if (pace.track === track && pace.fit === fit) return pace.speeds;
  if (!pace.speeds || pace.speeds.length !== track.count) pace.speeds = new Float32Array(track.count);
  pace.track = track;
  pace.fit = fit;
  const speeds = pace.speeds;
  const last = track.count - 1;
  for (let i = 0; i <= last; i++) {
    const bend = Math.max(track.bend[i], track.bend[Math.max(0, i - 1)], track.bend[Math.min(last, i + 1)]);
    let v = Math.max(fit.speed, Math.min(cornerSpeed(fit, bend), track.swing[i]));
    if (track.narrow && Math.abs(i * track.step - track.narrow) < 300) v = Math.min(v, Math.max(fit.speed * 1.3, 260));
    speeds[i] = v;
  }
  const brake = fit.speed * 0.3;
  for (let i = last - 1; i >= 0; i--) speeds[i] = Math.min(speeds[i], Math.sqrt(speeds[i + 1] ** 2 + 2 * brake * track.step));
  return speeds;
}

function equip(e) {
  const r = e.racer;
  const skill = clamp(SKILLS[(e.id + race.index * 4) % SKILLS.length] + (Math.random() - 0.5) * 0.12, 0, 1);
  e.fit = game.player.fit;
  e.armor = e.fit.armor;
  e.jetClass = e.fit.classId;
  e.jet = getProfile().jets[e.jetClass];
  tellAir('jet', e.id, e.jet, e.jetClass);
  r.nextShot = game.time + 6 + Math.random() * 5;
  r.burst = 0;
  r.gun = 0;
  r.fit = e.fit;
  r.skill = skill;
  r.pace = 0.9 + 0.112 * skill;
  r.dash = 0.84 + 0.165 * skill;
  r.nerve = 0.88 + 0.16 * skill;
  r.home = (Math.random() * 2 - 1) * 15;
  r.rise = 1 + Math.random() * 9;
  r.lane = r.home;
  r.phase = Math.random() * 20;
  r.burning = false;
  r.flybyAt = -10;
  r.lateral = 0;
  e.traits.gain = 2.35 + 0.25 * skill;
  e.traits.grip = 0.94 + 0.06 * skill;
}

function pickPrey(e) {
  let best = null;
  let near = GUN_REACH;
  for (const o of race.racers) {
    if (o.body === e || o.down || o.time !== null || (o.player ? game.player.dead : !o.body.alive)) continue;
    shot.subVectors(o.body.position, e.position);
    const d = shot.length();
    if (d < 60 || d > near || shot.dot(e.forward) < d * GUN_CONE) continue;
    near = d;
    best = o.body;
  }
  return best;
}

function shoot(e) {
  const r = e.racer;
  const t = game.time;
  if (race.phase !== 'run' || t < r.nextShot || isDisabled(e)) return;
  const prey = pickPrey(e);
  if (!prey) {
    r.burst = 0;
    r.nextShot = t + 0.35;
    return;
  }
  const gun = e.fit.gun;
  const speed = gun.speed * GUN_SCALE;
  const list = e.spec?.muzzles;
  if (list?.length) {
    r.gun = (r.gun + 1) % list.length;
    muzzle.copy(list[r.gun]).applyQuaternion(e.hitQuat).add(e.position);
  } else muzzle.copy(e.position);
  const wide = 15 - 8 * r.skill;
  shot.copy(prey.position).addScaledVector(prey.velocity, prey.position.distanceTo(e.position) / speed);
  shot.x += (Math.random() - 0.5) * wide;
  shot.y += (Math.random() - 0.5) * wide;
  shot.z += (Math.random() - 0.5) * wide;
  fireBolt(enemyBolts, muzzle, shot.sub(muzzle).normalize(), speed, 2, e.id, gun.damage * GUN_DAMAGE, gun.size, e.team);
  playLaser(true, muzzle, gun.size, gun.id);
  if (r.burst <= 0) r.burst = 4 + Math.floor(Math.random() * 5);
  r.burst -= 1;
  r.nextShot = t + (r.burst > 0 ? Math.max(0.09, gun.interval) : 3.4 + Math.random() * 4);
}

function show(e) {
  e.hitQuat.copy(e.quaternion);
  e.pose.pitch = 0;
  e.pose.yaw = 0;
  e.pose.roll = 0;
  e.maneuver = null;
}

function launch(e, speed, fuel) {
  resetFlightState(e, speed);
  e.fuel = fuel;
  e.alive = true;
  e.health = 1;
  e.forward.set(0, 0, 1).applyQuaternion(e.quaternion);
  e.velocity.copy(e.forward).multiplyScalar(speed);
  show(e);
}

function onGrid(e) {
  const r = e.racer;
  r.s = gridPose(r.slot, e.position, e.quaternion);
  launch(e, rollingSpeed(), START_FUEL);
  r.prev.copy(e.position);
  r.fresh = false;
}

function revive(e) {
  const r = e.racer;
  placeAtGate(r, e.position, e.quaternion);
  r.lane = 0;
  r.lateral = 0;
  launch(e, Math.min(e.fit.speed * 1.2, trackValue(race.track, pace.speeds, r.s)), Math.max(0.15, e.fuel));
}

function crash(e) {
  crashCrater(e.position, e.velocity, e.cls.hitRadius / 7);
  destroyEnemy(e, null);
  e.respawnAt = game.time + RESPAWN;
  e.racer.crashes += 1;
  e.racer.down = true;
}

function sideOf(o) {
  trackPoint(race.track, o.s, point);
  trackDirection(race.track, o.s, flat);
  return (o.body.position.x - point.x) * -flat.z + (o.body.position.z - point.z) * flat.x;
}

const isTight = (s) => race.track.narrow > 0 && Math.abs(race.track.narrow - s) < TIGHT;

function pickLane(r, dt) {
  let want = r.home * 0.7 + Math.sin(game.time * 0.23 + r.phase) * 7;
  for (const o of race.racers) {
    if (o === r || o.down || o.time !== null) continue;
    const gap = o.s - r.s;
    if (gap < -45 || gap > 170) continue;
    const apart = r.lateral - (o.player || o.body.pilot ? sideOf(o) : o.lateral);
    if (Math.abs(apart) > WIDTH) continue;
    const near = gap < 0 ? 0.6 : 1.25 - gap / 170;
    want += (apart >= 0 ? 1 : -1) * (WIDTH - Math.abs(apart) * 0.5) * near;
  }
  const reach = isTight(r.s) ? 6 : LANE;
  r.lane = THREE.MathUtils.damp(r.lane, clamp(want, -reach, reach), 1.6, dt);
}

function band(r) {
  if (race.phase !== 'run' || race.me.down) return 1;
  const lead = (r.s - race.me.s) / (rollingSpeed() * 1.5);
  return 1 - clamp(lead / BAND_TIME, -1, 1) * BAND;
}

function driveSpeed(e) {
  const r = e.racer;
  const fit = e.fit;
  const push = band(r) * (1 + 0.012 * Math.sin(game.time * 0.31 + r.phase * 2));
  e.traits.pace = r.pace * push;
  e.traits.dash = r.dash * push;
  const now = trackValue(race.track, pace.speeds, r.s + e.speed * 0.35) * r.nerve;
  const soon = trackValue(race.track, pace.speeds, r.s + e.speed * 1.5) * r.nerve;
  const dry = fit.speed * 1.5 * e.traits.pace;
  const useful = Math.min(now, soon);
  if (r.burning) r.burning = !e.dry && useful > dry * 1.01;
  else r.burning = !e.dry && e.fuel > 0.3 && useful > dry * 1.06;
  order.boosting = r.burning && e.speed < now;
  const wanted = Math.min(now, dry) - Math.max(0, e.speed - now) * 1.4;
  order.throttle = clamp(wanted / (fit.speed * e.traits.pace), 0.3, 1.5);
}

function steer(e) {
  const r = e.racer;
  const track = race.track;
  const tight = isTight(r.s);
  const soon = r.s + e.speed * PREDICT;
  trackPoint(track, soon, ahead);
  trackDirection(track, soon, flat);
  ahead.x -= flat.z * r.lane;
  ahead.z += flat.x * r.lane;
  ahead.y += tight ? 1 : r.rise;
  ahead.addScaledVector(e.velocity, -PREDICT).sub(e.position);
  ahead.addScaledVector(flat, -ahead.dot(flat)).multiplyScalar(RETURN / e.speed).clampLength(0, 0.45);
  trackDirection(track, r.s + e.speed * (LAG + 1 / e.traits.gain), aim);
  aim.add(ahead).normalize();
  let low = 0;
  for (let k = 1; k <= 3; k++) {
    const t = k * 0.4;
    const x = e.position.x + e.velocity.x * t;
    const z = e.position.z + e.velocity.z * t;
    low = Math.max(low, terrainHeight(x, z) + (tight ? 12 : 20) - (e.position.y + e.velocity.y * t));
  }
  if (low > 0) aim.y += Math.min(0.5, low / (e.speed * 0.8));
  aim.normalize();
  order.upright = aim.y - e.forward.y > -0.04;
}

function trim(e, dt) {
  const r = e.racer;
  trackPoint(race.track, r.s, off);
  trackDirection(race.track, r.s, flat);
  off.x -= flat.z * r.lane;
  off.z += flat.x * r.lane;
  off.y += isTight(r.s) ? 1 : r.rise;
  off.sub(e.position);
  off.addScaledVector(flat, -off.dot(flat));
  const gap = off.length();
  if (gap < 1) return;
  const help = ASSIST + clamp((gap - 40) / 400, 0, 0.12);
  e.position.addScaledVector(off, (Math.min(gap * 0.9, e.speed * help) * dt) / gap);
}

function leaveTrack(e) {
  trackDirection(race.track, race.track.length, aim);
  aim.y = 0.35;
  aim.normalize();
  guideOverTerrain(e, aim, game.time, climbOut);
  aim.normalize();
}

function greetPlayer(e, r) {
  const p = game.player;
  if (p.dead || game.time - r.flybyAt < 3.5 || e.position.distanceToSquared(p.position) > 3600) return;
  const speed = off.subVectors(e.velocity, p.velocity).length();
  if (speed < 45) return;
  r.flybyAt = game.time;
  playFlyby(e.position, Math.min(0.8, speed / 220));
}

export function updateRacer(e, dt) {
  const r = e.racer;
  const track = race.track;
  if (!r || !track || !game.player.fit) return;
  if (race.phase === 'grid') {
    if (r.fit !== game.player.fit) equip(e);
    planSpeeds(track, game.player.fit);
    onGrid(e);
    return;
  }
  if (dt <= 0) return;
  if (!r.fit) equip(e);
  planSpeeds(track, game.player.fit);
  if (!e.alive) {
    if (!r.down) {
      r.down = true;
      r.crashes += 1;
      e.respawnAt = game.time + RESPAWN;
    }
    if (game.time >= e.respawnAt) revive(e);
    return;
  }
  if (game.time - e.lastHit > 5) e.health = Math.min(1, e.health + dt * 0.05);
  r.s = slideAlong(track, e.position, r.s, 80);
  r.lateral = sideOf(r);
  pickLane(r, dt);
  driveSpeed(e);
  order.upright = false;
  const over = r.s > track.length - 260;
  if (over) leaveTrack(e);
  else steer(e);
  flyJet(e, aim, dt, order);
  if (!over) trim(e, dt);
  show(e);
  if (!over) shoot(e);
  passGate(r, game.time, dt);
  r.prev.copy(e.position);
  const ground = terrainHeight(e.position.x, e.position.z);
  const solid = obstacleTopAt(e.position.x, e.position.z);
  if (e.position.y < ground + Math.max(1.5, solid)) crash(e);
  else greetPlayer(e, r);
}
