import * as THREE from 'three';
import { BREAK_PUSH, CHAIN_COST, CHAIN_WINDOW, chooseManeuver, maneuverPose, MANEUVERS, SPIN_MIN, SPIN_RECOVERY, spinPose } from './maneuvers.js';

export const THROTTLE_RATE = 0.6;
export const LEVEL_DELAY = 1.5;
export const LEVEL_RATE = 1.8;
export const LEVEL_MAX_RATE = 1.1;
export const INVERTED_HOLD = THREE.MathUtils.degToRad(120);
export const STALL_SPEED = 0.36;
export const STALL_DELAY = 0.9;
const ROLL_ACCEL = 6;
const ROLL_DECEL = 10;
const GRAVITY = 13.5;
const TURN_DRAG = 0.17;
const ENERGY_REGEN = 0.085;
const FUEL_REST = 1.2;
const FUEL_REGEN = 0.42;
const FUEL_RESTART = 0.18;
const FALL_SPEED = 62;

const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const damp = THREE.MathUtils.damp;
const clamp = THREE.MathUtils.clamp;

const fwd = new THREE.Vector3();
const aimFwd = new THREE.Vector3();
const up = new THREE.Vector3();
const right = new THREE.Vector3();
const proj = new THREE.Vector3();
const cross = new THREE.Vector3();
const dive = new THREE.Vector3();
const qYaw = new THREE.Quaternion();
const qPitch = new THREE.Quaternion();
const qRoll = new THREE.Quaternion();
const qLevel = new THREE.Quaternion();
const qDive = new THREE.Quaternion();
const pose = { pitch: 0, yaw: 0, roll: 0 };

export function throttleSpeed(fit, throttle) {
  return fit.speed * (0.5 + throttle);
}

export function turnLimit(fit, speed) {
  const v = Math.max(speed, 1);
  return Math.min(fit.turn, v / fit.minRadius, fit.gLimit / v);
}

export function createFlight(start) {
  return {
    aimTarget: start.clone(),
    aim: start.clone(),
    quat: start.clone(),
    camQuat: start.clone(),
    visual: new THREE.Quaternion(),
    velocity: new THREE.Vector3(),
    turnSpeed: 0,
    pitchRate: 0,
    roll: 0,
    rollRate: 0,
    lastRollInput: -10,
    lastPitchInput: -10,
    speed: 100,
    fall: 0,
    slowFor: 0,
    restUntil: 0,
    fuelDry: false,
    lastBoost: -10,
    move: null,
    moveEnd: -10,
    recover: 0,
  };
}

export function resetFlight(f, quat, speed) {
  f.aimTarget.copy(quat);
  f.aim.copy(quat);
  f.quat.copy(quat);
  f.camQuat.copy(quat);
  f.visual.identity();
  f.turnSpeed = 0;
  f.pitchRate = 0;
  f.roll = 0;
  f.rollRate = 0;
  f.lastRollInput = -10;
  f.lastPitchInput = -10;
  f.speed = speed;
  f.fall = 0;
  f.slowFor = 0;
  f.restUntil = 0;
  f.fuelDry = false;
  f.lastBoost = -10;
  f.move = null;
  f.moveEnd = -10;
  f.recover = 0;
}

export function levelAngle(quat) {
  fwd.copy(Z_AXIS).applyQuaternion(quat);
  up.copy(Y_AXIS).applyQuaternion(quat);
  proj.copy(Y_AXIS).addScaledVector(fwd, -fwd.y);
  if (proj.lengthSq() < 1e-6) return 0;
  proj.normalize();
  cross.crossVectors(up, proj);
  return Math.atan2(cross.dot(fwd), up.dot(proj));
}

export function applyLook(quat, yaw, pitch) {
  qYaw.setFromAxisAngle(Y_AXIS, yaw);
  qPitch.setFromAxisAngle(X_AXIS, pitch);
  quat.multiply(qYaw).multiply(qPitch);
}

function updateRoll(f, input, rate, dt) {
  const target = input * rate;
  const braking = Math.abs(target) < Math.abs(f.rollRate) || target * f.rollRate < 0;
  f.rollRate = damp(f.rollRate, target, braking ? ROLL_DECEL : ROLL_ACCEL, dt);
  if (input === 0 && Math.abs(f.rollRate) < 1e-3) f.rollRate = 0;
  if (f.rollRate === 0) return;
  qRoll.setFromAxisAngle(Z_AXIS, f.rollRate * dt);
  f.aimTarget.multiply(qRoll);
  f.aim.multiply(qRoll);
  f.quat.multiply(qRoll);
}

function autoLevel(quat, dt) {
  fwd.copy(Z_AXIS).applyQuaternion(quat);
  if (Math.abs(fwd.y) > 0.9) return;
  const angle = levelAngle(quat);
  if (Math.abs(angle) > INVERTED_HOLD) return;
  const step = Math.sign(angle) * Math.min(Math.abs(angle) * Math.min(1, LEVEL_RATE * dt), LEVEL_MAX_RATE * dt);
  if (step === 0) return;
  qLevel.setFromAxisAngle(fwd, step);
  quat.premultiply(qLevel);
}

function startMove(f, body, id, side, t) {
  f.move = { id, at: t, side: side || (f.roll >= 0 ? 1 : -1), fading: 0 };
  f.recover = 0;
  body.maneuver = id;
}

function endMove(f, body, t) {
  const settle = MANEUVERS[f.move.id].settle;
  f.move = null;
  f.moveEnd = t;
  f.restUntil = t + settle;
  f.slowFor = -2.5;
  body.maneuver = null;
}

function requestMove(f, body, cls, fit, input, t) {
  if (f.move) return null;
  const id = chooseManeuver(cls, input);
  if (!id) return null;
  const chain = t - f.moveEnd < CHAIN_WINDOW ? CHAIN_COST : 1;
  const cost = (MANEUVERS[id].cost * chain) / fit.energy;
  const tired = t < f.restUntil && id !== 'break';
  if (body.energy < cost || (tired && chain > 1 && body.energy < cost * 1.4)) {
    body.energy = Math.max(0, body.energy - cost * 0.5);
    startMove(f, body, 'spin', input.roll, t);
    f.move.forced = true;
    return 'spin';
  }
  body.energy -= cost;
  startMove(f, body, id, input.roll, t);
  return id;
}

function updateFuel(f, body, fit, wants, dt, t) {
  if (body.fuel <= 0) f.fuelDry = true;
  if (f.fuelDry && (body.fuel > FUEL_RESTART || !wants)) f.fuelDry = body.fuel <= FUEL_RESTART && wants;
  const burning = wants && !f.fuelDry && body.fuel > 0;
  if (burning) {
    body.fuel = Math.max(0, body.fuel - dt / fit.fuel);
    f.lastBoost = t;
  } else if (t - f.lastBoost > FUEL_REST) {
    body.fuel = Math.min(1, body.fuel + (dt / fit.fuel) * FUEL_REGEN);
  }
  body.boost = damp(body.boost, burning ? 1 : 0, 3, dt);
  return burning;
}

export function stepFlight(f, body, cls, fit, input, dt, t, { gravity = true } = {}) {
  let started = null;
  if (input.maneuver) started = requestMove(f, body, cls, fit, input, t);
  const move = f.move;
  const spinning = !!move && move.id === 'spin';

  if (Math.abs(input.pitch) > 1e-4) f.lastPitchInput = t;
  if (input.roll !== 0) f.lastRollInput = t;
  const grip = spinning ? 0.12 : move && move.id !== 'break' ? 0.55 : 1;
  applyLook(f.aimTarget, input.yaw * grip, input.pitch * grip);
  if (!move) updateRoll(f, input.roll, fit.roll * (1 - 0.6 * (input.zoom || 0)), dt);
  else f.rollRate = damp(f.rollRate, 0, 8, dt);
  if (!move && t - f.lastPitchInput > 0.4 && t - f.lastRollInput > LEVEL_DELAY) autoLevel(f.aimTarget, dt);
  f.aimTarget.normalize();
  f.aim.slerp(f.aimTarget, 1 - Math.exp(-dt * (input.zoom > 0.5 ? 13 : 20)));

  body.throttle = clamp(body.throttle + ((input.push ? 1 : 0) - (input.brake ? 1 : 0)) * THROTTLE_RATE * dt, 0, 1);
  const burning = updateFuel(f, body, fit, input.boost && !move, dt, t);
  if (!move || move.id === 'break') body.energy = Math.min(1, body.energy + ENERGY_REGEN * dt * (0.6 + 0.4 * Math.min(1, f.speed / fit.speed)));

  const limit = turnLimit(fit, f.speed) * (body.stalled ? 0.35 : 1) * (move && move.id !== 'break' ? 0.4 : 1);
  if (spinning) {
    f.turnSpeed = damp(f.turnSpeed, 0, 6, dt);
    fwd.copy(Z_AXIS).applyQuaternion(f.quat);
    dive.set(fwd.x, 0, fwd.z);
    if (dive.lengthSq() < 1e-4) dive.set(0, 0, 1);
    dive.normalize().multiplyScalar(0.75);
    dive.y = gravity ? -0.66 : fwd.y;
    qDive.setFromUnitVectors(fwd, dive.normalize());
    qLevel.identity().rotateTowards(qDive, 0.55 * dt);
    f.quat.premultiply(qLevel).normalize();
    f.aimTarget.slerp(f.quat, Math.min(1, dt * 1.4));
    f.aim.slerp(f.quat, Math.min(1, dt * 1.4));
  } else {
    const angle = f.quat.angleTo(f.aim);
    f.turnSpeed = damp(f.turnSpeed, Math.min(limit, angle * 3.4), 6, dt);
    f.quat.rotateTowards(f.aim, f.turnSpeed * dt).normalize();
  }

  fwd.copy(Z_AXIS).applyQuaternion(f.quat);
  aimFwd.copy(Z_AXIS).applyQuaternion(f.aim);
  right.set(-1, 0, 0).applyQuaternion(f.quat);
  up.copy(Y_AXIS).applyQuaternion(f.quat);
  const calm = 1 - 0.65 * (input.zoom || 0);
  f.roll = damp(f.roll, clamp(aimFwd.dot(right) * 3.4, -1.2, 1.2) * calm, 3.6, dt);
  f.pitchRate = damp(f.pitchRate, clamp(aimFwd.dot(up) * 4, -1, 1), 5, dt);

  const target = burning ? fit.boost : throttleSpeed(fit, body.throttle);
  const pull = burning ? 0.85 : target > f.speed ? 0.6 : 0.42;
  const load = Math.min(1, f.turnSpeed / Math.max(turnLimit(fit, f.speed), 0.01));
  let accel = (target - f.speed) * pull - f.speed * TURN_DRAG * load * load;
  if (gravity) accel -= GRAVITY * fwd.y;
  if (move) {
    const m = MANEUVERS[move.id];
    if (m.brake) accel = (fit.speed * m.floor - f.speed) * m.brake;
  }
  f.speed = clamp(f.speed + accel * dt, 2, fit.boost * 1.12);

  const slow = gravity && !move && f.speed < fit.speed * STALL_SPEED;
  f.slowFor = slow ? f.slowFor + dt : Math.max(Math.min(f.slowFor, 0) + dt * (f.slowFor < 0 ? 1 : 0), Math.min(f.slowFor, 0));
  body.stalled = f.slowFor > STALL_DELAY || (body.stalled && gravity && !move && f.speed < fit.speed * 0.5);
  if (body.stalled) {
    dive.set(fwd.x * 0.5, -0.85, fwd.z * 0.5).normalize();
    qDive.setFromUnitVectors(fwd, dive);
    qLevel.identity().rotateTowards(qDive, 0.5 * dt);
    f.quat.premultiply(qLevel).normalize();
    f.aimTarget.slerp(f.quat, Math.min(1, dt * 0.9));
    if (f.slowFor > 3.4) startMove(f, body, 'spin', 0, t);
  }

  pose.pitch = 0;
  pose.yaw = 0;
  pose.roll = 0;
  let push = 0;
  if (f.move) {
    const active = f.move;
    const elapsed = t - active.at;
    if (active.id === 'spin') {
      const centred = Math.abs(input.yaw) + Math.abs(input.pitch) < 0.004;
      f.recover = elapsed > SPIN_MIN && input.push && centred ? f.recover + dt : Math.max(0, f.recover - dt * 0.6);
      spinPose(elapsed, active.side, 1 - Math.min(1, f.recover / SPIN_RECOVERY), pose);
      if (f.recover >= SPIN_RECOVERY || elapsed > MANEUVERS.spin.time) {
        f.yawLeft = Math.atan2(Math.sin(pose.yaw), Math.cos(pose.yaw));
        body.throttle = Math.max(body.throttle, 0.7);
        endMove(f, body, t);
      }
    } else {
      maneuverPose(active.id, elapsed, active.side, pose);
      if (active.id === 'break') push = Math.sin(Math.min(1, elapsed / MANEUVERS.break.time) * Math.PI) * BREAK_PUSH * active.side;
      if (elapsed >= MANEUVERS[active.id].time) endMove(f, body, t);
    }
  }
  f.yawLeft = f.move ? 0 : damp(f.yawLeft || 0, 0, 3.5, dt);
  f.fall = damp(f.fall, gravity && (spinning || body.stalled) ? FALL_SPEED * (spinning ? 1 : 0.4) : 0, spinning ? 1.1 : 1.8, dt);

  f.velocity.copy(fwd).multiplyScalar(f.speed).addScaledVector(right, push);
  f.velocity.y -= f.fall;
  qYaw.setFromAxisAngle(Y_AXIS, pose.yaw + f.yawLeft);
  qPitch.setFromAxisAngle(X_AXIS, pose.pitch - f.pitchRate * 0.14);
  qRoll.setFromAxisAngle(Z_AXIS, pose.roll + f.roll);
  f.visual.copy(f.quat).multiply(qYaw).multiply(qPitch).multiply(qRoll);
  return started;
}
