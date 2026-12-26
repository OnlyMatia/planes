import * as THREE from 'three';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

export const MANEUVERS = {
  break: { id: 'break', name: 'Break roll', time: 0.8, cost: 20, settle: 0.4, free: true, shoot: true, push: 95 },
  barrel: { id: 'barrel', name: 'Barrel roll', time: 1.35, cost: 26, settle: 0.5, free: true, shoot: true, circle: 105 },
  skid: { id: 'skid', name: 'Flat skid', time: 0.95, cost: 24, settle: 0.4, free: true, shoot: true, push: 130 },
  dart: { id: 'dart', name: 'Double dart', time: 1.05, cost: 28, settle: 0.4, free: true, shoot: true, weave: 165 },
  strafe: { id: 'strafe', name: 'Side dash', time: 0.9, cost: 18, settle: 0.3, free: true, shoot: true, push: 85 },
  phase: { id: 'phase', name: 'Phase roll', time: 0.6, cost: 42, settle: 0.6, free: true, push: 120, ghost: 0.55 },
  cobra: { id: 'cobra', name: 'Cobra', time: 2.1, cost: 42, settle: 0.9, brake: 2.1, floor: 0.2 },
  hover: { id: 'hover', name: 'Hover stop', time: 2.5, cost: 48, settle: 1, brake: 2.6, floor: 0.06 },
  airbrake: { id: 'airbrake', name: 'Airbrake', time: 1.8, cost: 32, settle: 0.6, brake: 1.1, floor: 0.38, shoot: true },
  quickstop: { id: 'quickstop', name: 'Quick stop', time: 1.5, cost: 24, settle: 0.4, brake: 2.6, floor: 0 },
  anchor: { id: 'anchor', name: 'Anchor stop', time: 1.7, cost: 40, settle: 0.6, brake: 9, floor: 0, shoot: true },
  kulbit: { id: 'kulbit', name: 'Kulbit', time: 1.9, cost: 58, settle: 1, brake: 1.5, floor: 0.26 },
  herbst: { id: 'herbst', name: 'Herbst turn', time: 2.3, cost: 62, settle: 1.1, brake: 1.7, floor: 0.24, reverse: true },
  splitS: { id: 'splitS', name: 'Split S', time: 3, cost: 44, settle: 0.7, reverse: true },
  pedal: { id: 'pedal', name: 'Pedal turn', time: 1.8, cost: 48, settle: 0.8, brake: 2.8, floor: 0.05, reverse: true },
  dash: { id: 'dash', name: 'Ram dash', time: 1.8, cost: 55, settle: 1.2, free: true, shoot: true, thrust: 1.32 },
  flip: { id: 'flip', name: 'Reverse flip', time: 1.9, cost: 50, settle: 0.8, reverse: true, drift: 1.45, shoot: true },
  blink: { id: 'blink', name: 'Blink', time: 0.32, cost: 60, settle: 1.4, free: true, jump: 190, ghost: 0.4 },
  spin: { id: 'spin', name: 'Spin', time: 7, cost: 30, settle: 1.2, brake: 1.4, floor: 0.24 },
  pirouette: { id: 'pirouette', name: 'Pirouette', time: 1.7, cost: 34, settle: 0.5, brake: 1.2, floor: 0.25, shoot: true },
};

export const CHAIN_WINDOW = 1.6;
export const CHAIN_COST = 1.45;
export const SPIN_MIN = 1.3;
export const SPIN_RECOVERY = 0.7;
export const BREAK_PUSH = MANEUVERS.break.push;

const STOPS = ['cobra', 'hover', 'airbrake', 'quickstop', 'anchor'];
const EVADES = ['break', 'barrel', 'skid', 'dart', 'strafe', 'phase'];
const ATTACKS = ['kulbit', 'herbst', 'splitS', 'pedal', 'dash', 'flip', 'blink'];
const NONE = [];

export function movesFor(cls) {
  if (cls.moves) return cls.moves;
  const list = cls.maneuvers || NONE;
  const find = (ids) => ids.find((id) => list.includes(id)) || null;
  return { evade: find(EVADES), stop: find(STOPS), attack: find(ATTACKS), special: list.includes('spin') ? 'spin' : list.includes('pirouette') ? 'pirouette' : null };
}

function ease(k) {
  return k * k * (3 - 2 * k);
}

function clamp01(k) {
  return Math.min(Math.max(k, 0), 1);
}

export function stopMove(cls) {
  return movesFor(cls).stop;
}

export function chooseManeuver(cls, input) {
  const moves = movesFor(cls);
  if (input.brake && input.roll) return moves.special;
  if (input.brake) return moves.stop;
  if (input.push) return moves.attack;
  return moves.evade;
}

export function maneuverPose(id, elapsed, side, out) {
  const m = MANEUVERS[id];
  const k = clamp01(elapsed / m.time);
  const swell = Math.sin(k * Math.PI);
  out.pitch = 0;
  out.yaw = 0;
  out.roll = 0;
  if (id === 'break' || id === 'phase') {
    out.roll = ease(k) * TAU * side;
  } else if (id === 'barrel') {
    out.roll = k * TAU * side;
    out.pitch = -0.16 * swell;
  } else if (id === 'skid') {
    out.yaw = -side * 0.34 * swell;
    out.roll = -side * 0.08 * swell;
  } else if (id === 'dart') {
    out.roll = side * Math.sin(k * TAU) * 0.95;
  } else if (id === 'strafe') {
    out.roll = side * 0.72 * swell;
  } else if (id === 'cobra') {
    const up = k < 0.32 ? ease(k / 0.32) : k < 0.5 ? 1 : 1 - ease((k - 0.5) / 0.5);
    out.pitch = -108 * DEG * up;
  } else if (id === 'hover') {
    const up = k < 0.25 ? ease(k / 0.25) : k < 0.72 ? 1 : 1 - ease((k - 0.72) / 0.28);
    out.pitch = -38 * DEG * up;
    out.roll = Math.sin(elapsed * 3.1) * 0.06 * up;
  } else if (id === 'airbrake') {
    out.pitch = -20 * DEG * swell;
    out.roll = Math.sin(elapsed * 23) * 0.03 * swell;
  } else if (id === 'quickstop') {
    out.pitch = -44 * DEG * Math.sin(Math.sqrt(k) * Math.PI);
  } else if (id === 'anchor') {
    out.pitch = 9 * DEG * Math.exp(-elapsed * 5) * Math.sin(elapsed * 22);
  } else if (id === 'kulbit') {
    out.pitch = -TAU * ease(k);
  } else if (id === 'herbst') {
    out.pitch = -66 * DEG * Math.pow(swell, 0.7);
  } else if (id === 'pedal') {
    out.pitch = -16 * DEG * swell;
    out.roll = side * 0.16 * swell;
  } else if (id === 'dash' || id === 'blink') {
    out.roll = Math.sin(elapsed * 31) * 0.02;
  } else if (id === 'pirouette') {
    out.roll = side * 0.14 * swell;
  }
  return out;
}

const qa = new THREE.Quaternion();
const qb = new THREE.Quaternion();
const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const AXIS_Z = new THREE.Vector3(0, 0, 1);

export function maneuverPath(id, elapsed, side, from, out) {
  const k = clamp01(elapsed / MANEUVERS[id].time);
  if (id === 'herbst') {
    return out.copy(from).multiply(qa.setFromAxisAngle(AXIS_Y, -side * Math.PI * ease(clamp01((k - 0.12) / 0.72))));
  }
  if (id === 'pedal') {
    return out.copy(from).multiply(qa.setFromAxisAngle(AXIS_Y, -side * Math.PI * ease(clamp01((k - 0.14) / 0.72))));
  }
  if (id === 'splitS') {
    const roll = ease(clamp01(k / 0.2)) * Math.PI * side;
    const pull = clamp01((k - 0.14) / 0.86) * Math.PI;
    return out.copy(from).multiply(qa.setFromAxisAngle(AXIS_Z, roll)).multiply(qb.setFromAxisAngle(AXIS_X, -pull));
  }
  if (id === 'flip') {
    const turn = ease(clamp01(elapsed / 0.5)) * Math.PI;
    return out.copy(from).multiply(qa.setFromAxisAngle(AXIS_X, -turn)).multiply(qb.setFromAxisAngle(AXIS_Z, ease(clamp01((elapsed - 0.3) / 0.45)) * Math.PI * side));
  }
  if (id === 'pirouette') {
    return out.copy(from).multiply(qa.setFromAxisAngle(AXIS_Y, -side * TAU * ease(k)));
  }
  return null;
}

export function maneuverPush(id, elapsed, side, out) {
  const m = MANEUVERS[id];
  const k = clamp01(elapsed / m.time);
  out.x = 0;
  out.y = 0;
  if (m.push) out.x = Math.sin(k * Math.PI) * m.push * side;
  else if (m.weave) out.x = Math.sin(k * TAU) * m.weave * side;
  else if (m.circle) {
    out.x = Math.sin(k * TAU) * m.circle * side;
    out.y = Math.cos(k * TAU) * m.circle;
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
