import * as THREE from 'three';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

export const MANEUVERS = {
  break: { id: 'break', name: 'Break roll', time: 0.8, cost: 20, settle: 0.4 },
  cobra: { id: 'cobra', name: 'Cobra', time: 2.1, cost: 42, settle: 0.9, brake: 2.1, floor: 0.2 },
  hover: { id: 'hover', name: 'Hover stop', time: 2.5, cost: 48, settle: 1, brake: 2.6, floor: 0.06 },
  airbrake: { id: 'airbrake', name: 'Airbrake', time: 1.8, cost: 32, settle: 0.6, brake: 1.1, floor: 0.38 },
  kulbit: { id: 'kulbit', name: 'Kulbit', time: 1.9, cost: 58, settle: 1, brake: 1.5, floor: 0.26 },
  spin: { id: 'spin', name: 'Spin', time: 7, cost: 30, settle: 1.2, brake: 1.4, floor: 0.24 },
};

export const CHAIN_WINDOW = 1.6;
export const CHAIN_COST = 1.45;
export const SPIN_MIN = 1.3;
export const SPIN_RECOVERY = 0.7;
export const BREAK_PUSH = 95;

function ease(k) {
  return k * k * (3 - 2 * k);
}

export function stopMove(cls) {
  for (const id of ['cobra', 'hover', 'airbrake']) if (cls.maneuvers.includes(id)) return id;
  return null;
}

export function chooseManeuver(cls, input) {
  const side = input.roll;
  if (input.brake && side) return cls.maneuvers.includes('spin') ? 'spin' : null;
  if (input.brake) return stopMove(cls);
  if (input.push) return cls.maneuvers.includes('kulbit') ? 'kulbit' : null;
  return cls.maneuvers.includes('break') ? 'break' : null;
}

export function maneuverPose(id, elapsed, side, out) {
  const m = MANEUVERS[id];
  const k = Math.min(Math.max(elapsed / m.time, 0), 1);
  out.pitch = 0;
  out.yaw = 0;
  out.roll = 0;
  if (id === 'break') {
    out.roll = ease(k) * TAU * side;
  } else if (id === 'cobra') {
    const up = k < 0.32 ? ease(k / 0.32) : k < 0.5 ? 1 : 1 - ease((k - 0.5) / 0.5);
    out.pitch = -108 * DEG * up;
  } else if (id === 'hover') {
    const up = k < 0.25 ? ease(k / 0.25) : k < 0.72 ? 1 : 1 - ease((k - 0.72) / 0.28);
    out.pitch = -38 * DEG * up;
    out.roll = Math.sin(elapsed * 3.1) * 0.06 * up;
  } else if (id === 'airbrake') {
    const up = Math.sin(k * Math.PI);
    out.pitch = -20 * DEG * up;
    out.roll = Math.sin(elapsed * 23) * 0.03 * up;
  } else if (id === 'kulbit') {
    out.pitch = -TAU * ease(k);
  }
  return out;
}

export function spinPose(elapsed, side, fade, out) {
  const wind = Math.min(1, elapsed / 0.6) * fade;
  out.yaw = -side * elapsed * 4.4;
  out.pitch = Math.sin(elapsed * 2.3) * 0.25 * wind;
  out.roll = side * (0.55 + 0.25 * Math.sin(elapsed * 3.4)) * wind;
  return out;
}

const back = new THREE.Vector3();

export function isTailing(hunter, body, range = 550) {
  back.subVectors(hunter.position, body.position);
  const d = back.length();
  if (d > range || d < 1) return false;
  return back.divideScalar(d).dot(body.forward) < -0.45;
}
