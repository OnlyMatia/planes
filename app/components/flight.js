import * as THREE from 'three';
import { CHAIN_COST, CHAIN_WINDOW, chooseManeuver, maneuverPath, maneuverPose, maneuverPush, MANEUVERS, movesFor, SPIN_MIN, SPIN_RECOVERY, spinPose } from './maneuvers.js';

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
const LEVEL_LIFT = 21;
const BANK_RATE = 0.95;
const PULL_RESPONSE = 5.5;
const ROTOR_CLIMB = 42;
const ROTOR_SLIDE = 38;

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
const lift = new THREE.Vector3();
const level = new THREE.Vector3();
const local = new THREE.Vector3();
const flow = new THREE.Vector3();
const inverse = new THREE.Quaternion();
const scripted = new THREE.Quaternion();
const qYaw = new THREE.Quaternion();
const qPitch = new THREE.Quaternion();
const qRoll = new THREE.Quaternion();
const qLevel = new THREE.Quaternion();
const qDive = new THREE.Quaternion();
const pose = { pitch: 0, yaw: 0, roll: 0 };
const shove = { x: 0, y: 0 };

export function throttleSpeed(fit, throttle, rotor = false) {
  return rotor ? fit.speed * throttle * 1.5 : fit.speed * (0.5 + throttle);
}

export function turnLimit(fit, speed, rotor = false) {
  const v = Math.max(speed, 1);
  if (rotor) return Math.min(fit.turn, fit.gLimit / v);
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
    flow: new THREE.Vector3(),
    turnSpeed: 0,
    pull: 0,
    slip: 0,
    bankRate: 0,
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
  f.visual.copy(quat);
  f.flow.copy(Z_AXIS).applyQuaternion(quat);
  f.pull = 0;
  f.slip = 0;
  f.bankRate = 0;
  f.turnSpeed = 0;
  f.pitchRate = 0;
  f.roll = 0;
  f.rollRate = 0;
  f.lastRollInput = -10;
  f.lastPitchInput = -10;
  f.speed = speed;
  f.slide = 0;
  f.nose = 0;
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

function flyToAim(f, fit, limit, grip, zoom, dt) {
  fwd.copy(Z_AXIS).applyQuaternion(f.quat);
  aimFwd.copy(Z_AXIS).applyQuaternion(f.aim);
  up.copy(Y_AXIS).applyQuaternion(f.quat);
  local.copy(aimFwd).applyQuaternion(inverse.copy(f.quat).invert());
  const off = Math.acos(clamp(local.z, -1, 1));
  const want = Math.min(limit, off * 3.1);

  lift.copy(aimFwd).addScaledVector(fwd, -aimFwd.dot(fwd));
  if (lift.lengthSq() < 1e-5) lift.copy(up).multiplyScalar(off > 1.5 ? 1 : 0);
  else lift.normalize();
  const fine = 1 - THREE.MathUtils.smoothstep(off, 0.03, 0.16);
  level.copy(Y_AXIS).applyQuaternion(f.aim);
  level.addScaledVector(fwd, -level.dot(fwd));
  const upright = level.lengthSq() > 1e-5;
  if (upright) {
    level.normalize();
    const below = Math.min(0, lift.dot(level));
    lift.addScaledVector(level, -below * (1 - THREE.MathUtils.smoothstep(off, 0.4, 0.8)));
  }
  lift.multiplyScalar(want * f.speed * (1 - 0.72 * fine));
  if (upright) lift.addScaledVector(level, LEVEL_LIFT);
  lift.normalize();
  cross.crossVectors(up, lift);
  let rollError = Math.atan2(cross.dot(fwd), up.dot(lift));
  if (Math.abs(rollError) > 2.9) rollError = Math.abs(rollError) * (f.bankRate < 0 ? -1 : 1);

  const authority = clamp(f.speed / (fit.speed * 0.62), 0.3, 1) * grip;
  const top = fit.roll * BANK_RATE * authority;
  f.bankRate = damp(f.bankRate, clamp(rollError * 5.2, -top, top), 9, dt);
  const pitchAngle = Math.atan2(local.y, Math.max(local.z, 0.05));
  const sideAngle = Math.atan2(local.x, Math.max(local.z, 0.05));
  const lined = Math.max(0, Math.cos(clamp(rollError, -1.5, 1.5)));
  const pull = local.z < 0 ? limit * lined : clamp(pitchAngle * 3.6, -limit * 0.5, limit * (0.25 + 0.75 * lined));
  f.pull = damp(f.pull, pull, PULL_RESPONSE, dt);
  const rudder = limit * (0.2 + 0.45 * fine);
  f.slip = damp(f.slip, clamp(sideAngle * 3, -rudder, rudder), 7, dt);

  qPitch.setFromAxisAngle(X_AXIS, -f.pull * dt);
  qYaw.setFromAxisAngle(Y_AXIS, f.slip * dt);
  qRoll.setFromAxisAngle(Z_AXIS, f.bankRate * dt);
  f.quat.multiply(qPitch).multiply(qYaw).multiply(qRoll).normalize();
  f.turnSpeed = Math.hypot(f.pull, f.slip);
  up.copy(Y_AXIS).applyQuaternion(f.quat);
  cross.crossVectors(level, up);
  f.roll = upright ? Math.atan2(cross.dot(fwd), level.dot(up)) : 0;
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
  f.move = { id, at: t, side: side || (f.roll >= 0 ? 1 : -1), fading: 0, from: null };
  const m = MANEUVERS[id];
  if (m.reverse || id === 'pirouette') f.move.from = f.quat.clone();
  if (m.reverse) {
    f.aimTarget.premultiply(qYaw.setFromAxisAngle(Y_AXIS, Math.PI));
    autoLevel(f.aimTarget, 10);
  }
  if (m.ghost) body.phaseUntil = t + m.ghost;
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
  if (!id || (id === 'splitS' && input.clearance < 340)) return null;
  const chain = t - f.moveEnd < CHAIN_WINDOW ? CHAIN_COST : 1;
  const cost = (MANEUVERS[id].cost * chain) / fit.energy;
  const tired = t < f.restUntil && !MANEUVERS[id].free;
  if (body.energy < cost || (tired && chain > 1 && body.energy < cost * 1.4)) {
    body.energy = Math.max(0, body.energy - cost * 0.5);
    if (movesFor(cls).special !== 'spin') return null;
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
  const dead = (body.empUntil || 0) > t;
  if (input.maneuver) started = requestMove(f, body, cls, fit, input, t);
  const move = f.move;
  const spinning = !!move && move.id === 'spin';
  const kind = move ? MANEUVERS[move.id] : null;
  const loose = !move || kind.free;
  const rotor = !!cls.rotor;

  if (Math.abs(input.pitch) > 1e-4) f.lastPitchInput = t;
  if (input.roll !== 0) f.lastRollInput = t;
  const grip = spinning ? 0.12 : loose ? 1 : 0.55;
  applyLook(f.aimTarget, input.yaw * grip, input.pitch * grip);
  if (rotor) f.slide = damp(f.slide || 0, move ? 0 : input.roll * ROTOR_SLIDE, 2.6, dt);
  if (!move && !rotor) updateRoll(f, input.roll, fit.roll * (1 - 0.6 * (input.zoom || 0)), dt);
  else f.rollRate = damp(f.rollRate, 0, 8, dt);
  if (rotor || (!move && t - f.lastPitchInput > 0.4 && t - f.lastRollInput > LEVEL_DELAY)) autoLevel(f.aimTarget, rotor ? dt * 4 : dt);
  f.aimTarget.normalize();
  f.aim.slerp(f.aimTarget, 1 - Math.exp(-dt * (move && kind.reverse ? 3.2 : input.zoom > 0.5 ? 13 : 20)));

  body.throttle = clamp(body.throttle + ((input.push ? 1 : 0) - (input.brake ? 1 : 0)) * THROTTLE_RATE * dt, 0, 1);
  const burning = updateFuel(f, body, fit, input.boost && !move && !dead, dt, t);
  if (loose) body.energy = Math.min(1, body.energy + ENERGY_REGEN * dt * (0.6 + 0.4 * Math.min(1, f.speed / fit.speed)));

  const limit = turnLimit(fit, f.speed, rotor) * (body.stalled ? 0.35 : 1) * (loose ? 1 : 0.4) * (dead ? 0.55 : 1);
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
  } else if (move && move.from && maneuverPath(move.id, t - move.at, move.side, move.from, scripted)) {
    f.quat.copy(scripted).normalize();
    f.pull = damp(f.pull, 0, 4, dt);
    f.slip = 0;
    f.bankRate = 0;
    f.turnSpeed = 0.9;
  } else if (rotor) {
    const off = f.quat.angleTo(f.aim);
    f.turnSpeed = damp(f.turnSpeed, Math.min(limit, off * 3.6), 7, dt);
    fwd.copy(Z_AXIS).applyQuaternion(f.quat);
    aimFwd.copy(Z_AXIS).applyQuaternion(f.aim);
    right.set(-1, 0, 0).applyQuaternion(f.quat);
    f.quat.rotateTowards(f.aim, f.turnSpeed * dt).normalize();
    f.pull = 0;
    f.roll = damp(f.roll, clamp(aimFwd.dot(right) * 2.2 * Math.min(1, f.speed / fit.speed) + ((f.slide || 0) / ROTOR_SLIDE) * 0.42, -0.95, 0.95), 4, dt);
  } else {
    flyToAim(f, fit, limit, (body.stalled ? 0.4 : 1) * (dead ? 0.6 : 1), input.zoom || 0, dt);
  }

  fwd.copy(Z_AXIS).applyQuaternion(f.quat);
  aimFwd.copy(Z_AXIS).applyQuaternion(f.aim);
  right.set(-1, 0, 0).applyQuaternion(f.quat);
  up.copy(Y_AXIS).applyQuaternion(f.quat);
  f.pitchRate = damp(f.pitchRate, clamp(aimFwd.dot(up) * 4, -1, 1), 5, dt);

  const target = burning ? fit.boost : throttleSpeed(fit, body.throttle, rotor) * (dead ? 0.6 : 1);
  const pull = burning ? 0.85 : target > f.speed ? 0.6 : 0.42;
  const load = Math.min(1, f.turnSpeed / Math.max(turnLimit(fit, f.speed, rotor), 0.01));
  let accel = (target - f.speed) * pull - f.speed * TURN_DRAG * load * load;
  if (gravity && !rotor) accel -= GRAVITY * fwd.y;
  if (move) {
    const m = MANEUVERS[move.id];
    if (m.brake) accel = (fit.speed * m.floor - f.speed) * m.brake;
    if (m.thrust) {
      accel = (fit.boost * m.thrust - f.speed) * 2.4;
      body.boost = damp(body.boost, 1.25, 8, dt);
    }
  }
  f.speed = clamp(f.speed + accel * dt, rotor ? 0 : 2, fit.boost * (move && kind.thrust ? 1.4 : 1.15));

  const slow = gravity && !rotor && !move && f.speed < fit.speed * STALL_SPEED;
  f.slowFor = slow ? f.slowFor + dt : Math.max(Math.min(f.slowFor, 0) + dt * (f.slowFor < 0 ? 1 : 0), Math.min(f.slowFor, 0));
  body.stalled = f.slowFor > STALL_DELAY || (body.stalled && gravity && !rotor && !move && f.speed < fit.speed * 0.5);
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
  let lift0 = 0;
  let jump = 0;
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
      maneuverPush(active.id, elapsed, active.side, shove);
      push = shove.x;
      lift0 = shove.y;
      if (MANEUVERS[active.id].jump) jump = MANEUVERS[active.id].jump / MANEUVERS[active.id].time;
      if (elapsed >= MANEUVERS[active.id].time) endMove(f, body, t);
    }
  }
  f.yawLeft = f.move ? 0 : damp(f.yawLeft || 0, 0, 3.5, dt);
  f.fall = damp(f.fall, gravity && (spinning || body.stalled) ? FALL_SPEED * (spinning ? 1 : 0.4) : 0, spinning ? 1.1 : 1.8, dt);

  const drifting = move && kind.drift && t - move.at < kind.drift;
  const follow = drifting ? 0 : move && kind.reverse ? 4.5 : move || spinning ? 2.2 : 3.4 + 1.6 * clamp(f.speed / fit.speed - 0.6, 0, 1);
  flow.copy(f.flow);
  if (!drifting && !rotor && f.flow.dot(fwd) < -0.25) {
    f.speed = Math.max(2, f.speed - fit.boost * 2.4 * dt);
    if (f.speed < 14) f.flow.copy(fwd);
  } else f.flow.lerp(fwd, 1 - Math.exp(-follow * dt)).normalize();
  const bend = dt > 0 && f.speed > 15 ? (flow.angleTo(f.flow) / dt) * f.speed : 0;
  const g = bend / 9.81 + (gravity ? Math.max(0, up.y) : 0);
  body.gLoad = damp(body.gLoad ?? 1, f.pull < 0 ? 1 - bend / 9.81 : g, 9, dt);
  f.velocity.copy(f.flow).multiplyScalar(f.speed).addScaledVector(right, push + (rotor ? f.slide || 0 : 0)).addScaledVector(up, lift0).addScaledVector(fwd, jump);
  if (rotor) f.velocity.y += clamp(aimFwd.y * 1.6, -1, 1) * ROTOR_CLIMB * (1 - 0.75 * clamp(f.speed / fit.speed, 0, 1));
  f.velocity.y -= f.fall;
  qYaw.setFromAxisAngle(Y_AXIS, pose.yaw + f.yawLeft);
  if (rotor) f.nose = damp(f.nose || 0, clamp((accel / Math.max(fit.speed, 1)) * 0.5 + (f.speed / fit.boost) * 0.3, -0.35, 0.42), 3, dt);
  qPitch.setFromAxisAngle(X_AXIS, pose.pitch + (rotor ? f.nose : -clamp(f.pull * 0.09, -0.04, 0.12)));
  qRoll.setFromAxisAngle(Z_AXIS, pose.roll + (rotor ? f.roll : 0));
  f.visual.copy(f.quat).multiply(qYaw).multiply(qPitch).multiply(qRoll);
  return started;
}
