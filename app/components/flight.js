import * as THREE from 'three';

export const ROLL_RATES = { interceptor: 5.0, fighter: 4.3, bomber: 3.2, gunship: 2.6, raza: 3.8, konjic: 5.6, narval: 2.4, jez: 3.0 };
export const ROLL_ACCEL = 7;
export const ROLL_DECEL = 12;
export const LEVEL_DELAY = 1.5;
export const LEVEL_RATE = 1.8;
export const LEVEL_MAX_RATE = 1.1;
export const INVERTED_HOLD = THREE.MathUtils.degToRad(120);

const X_AXIS = new THREE.Vector3(1, 0, 0);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);
const WORLD_UP = new THREE.Vector3(0, 1, 0);

const fwd = new THREE.Vector3();
const up = new THREE.Vector3();
const proj = new THREE.Vector3();
const cross = new THREE.Vector3();
const qYaw = new THREE.Quaternion();
const qPitch = new THREE.Quaternion();
const qRoll = new THREE.Quaternion();
const qLevel = new THREE.Quaternion();

export const THROTTLE_RATE = 0.7;
export const DODGE_TIME = 0.75;
export const DODGE_COOLDOWN = 3.5;
export const DODGE_SPEED = 110;

export function throttleSpeed(cls, throttle) {
  return cls.speed * (0.5 + throttle);
}

export function turnFactor(throttle, boost) {
  const off = Math.abs(throttle - 0.5) * 2;
  return (1.2 - 0.35 * off * off) * (1 - 0.45 * boost);
}

export function dodgePhase(elapsed) {
  const k = Math.min(Math.max(elapsed / DODGE_TIME, 0), 1);
  return { angle: k * k * (3 - 2 * k) * Math.PI * 2, push: Math.sin(k * Math.PI) };
}

export function levelAngle(quat) {
  fwd.copy(Z_AXIS).applyQuaternion(quat);
  up.copy(Y_AXIS).applyQuaternion(quat);
  proj.copy(WORLD_UP).addScaledVector(fwd, -fwd.dot(WORLD_UP));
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

export function updateRoll(f, input, classId, dt) {
  const max = ROLL_RATES[classId] ?? ROLL_RATES.fighter;
  const target = input * max;
  const braking = Math.abs(target) < Math.abs(f.rollRate) || target * f.rollRate < 0;
  f.rollRate = THREE.MathUtils.damp(f.rollRate, target, braking ? ROLL_DECEL : ROLL_ACCEL, dt);
  if (input === 0 && Math.abs(f.rollRate) < 1e-3) f.rollRate = 0;
  const a = f.rollRate * dt;
  if (a === 0) return 0;
  qRoll.setFromAxisAngle(Z_AXIS, a);
  f.aimTarget.multiply(qRoll);
  f.aim.multiply(qRoll);
  f.quat.multiply(qRoll);
  return a;
}

export function canLevel(f, t) {
  return t - f.lastPitchInput > 0.4 && t - f.lastRollInput > LEVEL_DELAY;
}

export function autoLevel(quat, dt) {
  fwd.copy(Z_AXIS).applyQuaternion(quat);
  if (Math.abs(fwd.y) > 0.9) return 0;
  const angle = levelAngle(quat);
  if (Math.abs(angle) > INVERTED_HOLD) return 0;
  const step = Math.sign(angle) * Math.min(Math.abs(angle) * Math.min(1, LEVEL_RATE * dt), LEVEL_MAX_RATE * dt);
  if (step === 0) return 0;
  fwd.copy(Z_AXIS).applyQuaternion(quat);
  qLevel.setFromAxisAngle(fwd, step);
  quat.premultiply(qLevel);
  return step;
}
