import * as THREE from 'three';
import { turnLimit } from './flight.js';
import { terrainHeight } from './terrain.js';

const GRAVITY = 13.5;
const LIFT_G = 11;
const TURN_DRAG = 0.17;
const ROLL_GAIN = 4.6;
const ROLL_ACCEL = 9;
const PULL_ONSET = 5.5;
const FUEL_REST = 0.38;
const TIMES = [0.35, 0.8, 1.35, 2, 2.8, 3.7, 4.8, 6.2, 8];
const FAN = [0, 0.3, -0.3, 0.65, -0.65, 1.1, -1.1, 1.7, -1.7, 2.6, -2.6];
const BLOCKED = 100;
const MAX_CLIMB = 1.15;

const X_AXIS = new THREE.Vector3(1, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const clamp = THREE.MathUtils.clamp;
const damp = THREE.MathUtils.damp;

const fwd = new THREE.Vector3();
const up = new THREE.Vector3();
const left = new THREE.Vector3();
const perp = new THREE.Vector3();
const lift = new THREE.Vector3();
const level = new THREE.Vector3();
const axis = new THREE.Vector3();
const turn = new THREE.Quaternion();

export function resetFlightState(e, speed) {
  e.pull = 0;
  e.rollRate = 0;
  e.load = 0;
  e.speed = speed;
  e.boost = 0;
  e.fuel = 1;
  e.dry = false;
  e.guide.at = 0;
  e.guide.offset = 0;
  e.guide.floor = -2;
  e.guide.clearance = 1e4;
  e.guide.blocked = false;
}

export function createGuide() {
  return { at: 0, offset: 0, floor: -2, clearance: 1e4, blocked: false, ground: 0, under: 0, radius: 200 };
}

function updateSpeed(e, dt, { boosting, throttle, space, disabled }) {
  const fit = e.fit;
  if (e.fuel <= 0) e.dry = true;
  if (e.dry && e.fuel > 0.3) e.dry = false;
  const burn = boosting && !e.dry && !disabled;
  e.fuel = clamp(e.fuel + (burn ? -dt / (fit.fuel * 1.6) : (dt / (fit.fuel * 1.6)) * FUEL_REST), 0, 1);
  e.boost = damp(e.boost, burn ? 1 : 0, 3, dt);
  const cruise = fit.speed * throttle * e.traits.pace;
  const top = space ? fit.speed * 1.25 : Math.max(fit.speed, fit.boost * e.traits.dash);
  const target = (burn ? top : cruise) * (disabled ? 0.5 : 1);
  const push = burn ? 0.7 : target > e.speed ? 0.5 : 0.36;
  let accel = (target - e.speed) * push - e.speed * TURN_DRAG * e.load * e.load;
  if (!space) accel -= GRAVITY * fwd.y;
  e.speed = clamp(e.speed + accel * dt, fit.speed * 0.3, fit.boost * 1.1);
}

export function flyJet(e, want, dt, order) {
  const { pull = 1, upright = false, space = false, disabled = false, roll = 0, drift = 0 } = order;
  const q = e.quaternion;
  fwd.copy(Z_AXIS).applyQuaternion(q);
  up.copy(UP).applyQuaternion(q);
  left.copy(X_AXIS).applyQuaternion(q);
  const speed = Math.max(e.speed, 25);
  const limit = turnLimit(e.fit, speed, !!e.cls.rotor) * e.traits.grip * (disabled ? 0.35 : 1);
  const cos = clamp(fwd.dot(want), -1, 1);
  const angle = Math.acos(cos);
  perp.copy(want).addScaledVector(fwd, -cos);
  if (perp.lengthSq() < 1e-8) perp.copy(up);
  perp.normalize();
  const rate = Math.min(limit * pull, angle * e.traits.gain);
  lift.copy(perp).multiplyScalar(rate * speed);
  level.copy(UP).addScaledVector(fwd, -fwd.y);
  const steep = level.length();
  if (steep > 0.02) lift.addScaledVector(level, space ? 5 : LIFT_G);
  let along = lift.dot(up);
  if (upright && steep > 0.15) {
    level.divideScalar(steep);
    const vertical = lift.dot(level);
    const floor = LIFT_G * 0.9;
    if (vertical < floor) {
      const side = 1 / (1 + (floor - vertical) / (LIFT_G * 2.2));
      lift.addScaledVector(level, -vertical).multiplyScalar(side).addScaledVector(level, floor);
    }
    along = Math.min(along, lift.dot(up));
  }

  let rollGoal;
  if (roll) rollGoal = roll;
  else {
    const bankError = Math.atan2(-lift.dot(left), lift.dot(up));
    rollGoal = clamp(bankError * ROLL_GAIN, -e.fit.roll, e.fit.roll);
    const calm = lift.length() / LIFT_G;
    if (calm < 0.5) rollGoal *= calm * 2;
  }
  e.rollRate = damp(e.rollRate, disabled ? rollGoal * 0.3 : rollGoal, ROLL_ACCEL, dt);

  const ceiling = limit * Math.min(1, pull + 0.1) + LIFT_G / speed;
  const push = upright ? (3.2 * LIFT_G) / speed : (0.9 * LIFT_G) / speed;
  const pitchGoal = roll ? limit * drift : clamp(along / speed, -push, ceiling);
  e.pull = damp(e.pull, pitchGoal, PULL_ONSET, dt);
  e.load = clamp(e.pull / Math.max(limit, 0.05), -0.4, 1.15);

  if (!space && steep > 0.02) {
    axis.crossVectors(UP, fwd).normalize();
    turn.setFromAxisAngle(axis, ((LIFT_G * Math.min(steep, 1)) / Math.max(speed, 45)) * dt);
    q.premultiply(turn);
  }
  q.multiply(turn.setFromAxisAngle(X_AXIS, -e.pull * dt));
  q.multiply(turn.setFromAxisAngle(Z_AXIS, e.rollRate * dt)).normalize();

  fwd.copy(Z_AXIS).applyQuaternion(q);
  updateSpeed(e, dt, order);
  e.forward.copy(fwd);
  e.velocity.copy(fwd).multiplyScalar(e.speed);
  if (disabled && !space) e.velocity.y -= 14;
  e.position.addScaledVector(e.velocity, dt);
  up.copy(UP).applyQuaternion(q);
  left.copy(X_AXIS).applyQuaternion(q);
  e.roll = Math.atan2(left.y, up.y);
}

export function wideHeight(x, z, nx, nz, reach) {
  const a = terrainHeight(x, z);
  const b = terrainHeight(x + nx * reach, z + nz * reach);
  const c = terrainHeight(x - nx * reach, z - nz * reach);
  return a > b ? (a > c ? a : c) : b > c ? b : c;
}

function wrapAngle(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function pullUp(y, v, climb, rate, t, lag) {
  const coast = Math.min(t, lag);
  const pulling = t - coast;
  const angle = Math.min(climb + rate * pulling, MAX_CLIMB);
  const arc = Math.max(0, angle - climb) / rate;
  const radius = v / rate;
  return y + v * Math.sin(climb) * coast + radius * (Math.cos(climb) - Math.cos(angle)) + v * 0.94 * Math.sin(angle) * Math.max(0, pulling - arc);
}

const probe = { cost: 0, floor: -2, blocked: false, mean: 0, close: 0, near: 0, mid: 0, far: 0 };

function probePath(e, heading, climb, target, rateH, rateV, clear, low) {
  const p = e.position;
  const v = Math.max(e.speed, 50);
  let x = p.x;
  let z = p.z;
  let yaw = heading;
  let prev = 0;
  let floor = -1.4;
  let blocked = 0;
  let sum = 0;
  let weight = 0;
  let ahead = 0;
  let run = 0;
  const lag = 0.32 + Math.abs(e.roll) * 0.16;
  for (let i = 0; i < TIMES.length; i++) {
    const t = TIMES[i];
    const step = t - prev;
    const left0 = wrapAngle(target - yaw);
    const swing = clamp(left0, -rateH * step, rateH * step) * (i === 0 ? 0.25 : i === 1 ? 0.75 : 1);
    const mid = yaw + swing * 0.5;
    const dirX = Math.sin(mid);
    const dirZ = Math.cos(mid);
    const pace = v * step * Math.max(0.35, Math.cos(climb) * 0.35 + 0.65);
    x += dirX * pace;
    z += dirZ * pace;
    run += pace;
    yaw += swing;
    prev = t;
    const h = wideHeight(x, z, dirZ, -dirX, 22 + 9 * t);
    if (i === 0) probe.close = h;
    else if (i === 1) probe.near = h;
    else if (i === 2) probe.close = Math.max(probe.close, h);
    else if (i === 3) probe.mid = h;
    else if (i === 4) probe.far = h;
    const w = 1 / (0.7 + t * 0.6);
    sum += h * w;
    weight += w;
    const need = Math.atan2(h + 26 + (clear - 26) * Math.min(1, t / 3.2) - p.y, run);
    if (!low || t < 2.5) {
      if (need > floor) floor = need;
    } else {
      if (need > floor && (need > 0.55 || h + 45 > pullUp(p.y, v, climb, rateV * 0.9, t, lag + 1.2))) floor = Math.max(need, 0.3);
      if (need > ahead) ahead = need;
    }
    if (!blocked && h + 32 > pullUp(p.y, v, climb, rateV, t, lag)) blocked = BLOCKED - t * 9;
  }
  probe.floor = floor;
  probe.blocked = blocked > 0;
  probe.mean = sum / weight;
  probe.cost = blocked + Math.max(0, floor) * 2.6 + ahead * 0.8 + (probe.mean - p.y) * low;
}

export function guideOverTerrain(e, want, now, { clear = 140, low = 0, swerve = 1, hug = 0 } = {}) {
  const g = e.guide;
  const p = e.position;
  const f = e.forward;
  const flat = Math.hypot(want.x, want.z);
  const heading = Math.atan2(f.x, f.z);
  const goal = flat > 0.2 ? Math.atan2(want.x, want.z) : heading;
  if (now >= g.at || g.at > now + 1) {
    g.at = now + 0.09 + Math.random() * 0.05;
    const climb = Math.asin(clamp(f.y, -1, 1));
    const turnRate = turnLimit(e.fit, e.speed * (climb < -0.2 ? 1.1 : 1), !!e.cls.rotor) * e.traits.grip;
    const rateH = turnRate * 0.78;
    const rateV = turnRate * 0.72;
    let best = Infinity;
    const last = g.offset;
    for (let i = 0; i < FAN.length; i++) {
      const offset = FAN[i];
      probePath(e, heading, climb, goal + offset, rateH, rateV, clear, low);
      const swing = Math.abs(wrapAngle(goal + offset - heading));
      const cost = probe.cost + Math.abs(offset) * swerve + swing * 0.12 - (Math.abs(offset - last) < 0.05 ? 0.2 : 0);
      if (cost < best) {
        best = cost;
        g.offset = offset;
        g.floor = probe.floor;
        g.blocked = probe.blocked;
        g.under = Math.max(probe.close, probe.near);
        g.ground = Math.max(probe.near, probe.mid * 0.75 + probe.near * 0.25, probe.far * 0.45 + probe.mid * 0.55);
      }
      if (i === 0 && !probe.blocked && probe.floor < 0.02 && !low) break;
    }
    let under = Math.max(terrainHeight(p.x, p.z), g.under);
    if (!low) for (let k = 1; k <= 3; k++) under = Math.max(under, wideHeight(p.x + f.x * e.speed * 0.5 * k, p.z + f.z * e.speed * 0.5 * k, f.z, -f.x, 30));
    g.clearance = p.y - under;
    g.radius = e.speed / Math.max(rateV, 0.2);
  }
  let wantClimb = hug ? clamp((g.ground + hug - p.y) / (Math.max(e.speed, 60) * 1.7), -0.75, 0.75) : Math.asin(clamp(want.y, -1, 1));
  const climb = Math.asin(clamp(f.y, -1, 1));
  let floor = g.floor;
  let urgent = false;
  if (climb < 0) {
    const loss = g.radius * (1 - Math.cos(climb)) * 1.15 + e.speed * -f.y * (0.5 + Math.abs(e.roll) * 0.24);
    const short = loss + clear * 0.75 - g.clearance;
    if (short > 0) {
      floor = Math.max(floor, 0.06 + clamp(short / 130, 0, 0.8));
      urgent = short > 30;
    }
  }
  if (g.blocked) floor = Math.max(floor, 0.45);
  if (floor > 0) floor = Math.min(1.35, floor * 1.12 + 0.03);
  const forced = floor > wantClimb;
  wantClimb = Math.max(wantClimb, floor);
  const steer = wrapAngle(goal + g.offset - heading);
  const out = heading + (urgent ? clamp(steer, -0.3, 0.3) : steer);
  const c = Math.cos(wantClimb);
  if (forced || hug || g.offset !== 0) want.set(Math.sin(out) * c, Math.sin(wantClimb), Math.cos(out) * c);
  return forced;
}
