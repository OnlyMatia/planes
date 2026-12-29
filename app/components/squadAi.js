import * as THREE from 'three';
import { clamp, eyeOf, field, heightOf, place, rand } from './infantry.js';
import { friendAhead, shoot, throwShell } from './infantryFight.js';
import { veiled } from './infantryGear.js';
import { FUSES, gunOf } from './infantryGuns.js';
import { clearLine, findPath, floorAt, pushOut } from './infantryNav.js';
import { playShot, playStep } from './sfxInfantry.js';
import { strideLength } from './soldierModel.js';
import { doorOnWay, setDoor } from './yardDoors.js';

const RUN = 5.7;
const WALK = 2.9;
const TURN = 8.5;
const VIEW = 1.02;
const LOUD = 24;
const SOFT = 9;
const SHOTS = 62;
const HUSHED = 15;
const REACT = 0.27;
const MERCY = 0.55;
const muzzle = new THREE.Vector3();
const stepAt = new THREE.Vector3();
let paths = 0;

export const turnOf = (a, b) => {
  const d = a - b;
  return d - Math.round(d / (Math.PI * 2)) * Math.PI * 2;
};

function sees(s, o) {
  const y = eyeOf(s);
  const top = heightOf(o);
  if (veiled(s.u, y, s.v, o.u, o.y + top - 0.3, o.v)) return false;
  return clearLine(s.u, y, s.v, o.u, o.y + top - 0.16, o.v, true) || clearLine(s.u, y, s.v, o.u, o.y + top * 0.55, o.v, true);
}

export function noiseOf(o) {
  const t = field.time;
  if (t - (o.loud ?? -9) < 0.4) return SHOTS;
  if (t - (o.hushed ?? -9) < 0.4) return HUSHED;
  if (t - (o.busy || -9) < 0.3) return 13;
  if (o.crouch > 0.5) return 0;
  const pace = Math.hypot(o.vu, o.vv);
  return pace > 4.6 ? LOUD : pace > 3.2 ? SOFT : 0;
}

function perceive(s) {
  const t = field.time;
  if (t < s.blindUntil) {
    s.visible = false;
    return;
  }
  const gun = gunOf(s);
  let found = null;
  let best = Infinity;
  let heard = null;
  let close = Infinity;
  for (const o of field.soldiers) {
    if (!o.alive || o.team === s.team || o.air) continue;
    const du = o.u - s.u;
    const dv = o.v - s.v;
    const d = Math.hypot(du, dv);
    const off = Math.abs(turnOf(Math.atan2(du, dv), s.yaw));
    if (d < gun.reach && (off < VIEW || d < 1.4)) {
      const score = d + off * 14 - (s.target === o ? 12 : 0);
      if (score < best && sees(s, o)) {
        best = score;
        found = o;
      }
    }
    const reach = noiseOf(o);
    if (d < reach && d < close) {
      close = d;
      heard = o;
    }
  }
  if (found) {
    if (!s.visible || s.target !== found) {
      const ready = Math.abs(turnOf(Math.atan2(found.u - s.u, found.v - s.v), s.yaw)) < 0.3;
      const holds = ready && Math.hypot(s.vu, s.vv) < 0.8;
      s.spotted = s.target === found && t - s.seenAt < 1.2 ? t - 0.2 : t - (holds ? 0.24 : ready ? 0.05 : 0);
      s.steady = holds;
      s.headshot = Math.random() < (holds ? 0.42 : 0.2);
    }
    Object.assign(s, { target: found, visible: true, seenAt: t, knownU: found.u, knownV: found.v });
    return;
  }
  s.visible = false;
  if (s.target && (!s.target.alive || t - s.seenAt > 4)) s.target = null;
  if (!heard) return;
  const blur = close * 0.06;
  Object.assign(s, { heardAt: t, heardId: heard.id, heardU: heard.u + rand(-blur, blur), heardV: heard.v + rand(-blur, blur) });
}

function walkTo(s, u, v) {
  const t = field.time;
  const moved = Math.hypot(u - (s.goU ?? 1e6), v - (s.goV ?? 1e6)) > 1.2;
  if (!moved && s.step < s.path.length && t < s.pathAt + 4) return true;
  if (paths <= 0) return s.step < s.path.length;
  paths -= 1;
  s.step = 0;
  if (!findPath(s.u, s.v, u, v, s.path, s.stuck > 0.8 ? 0.8 : 0)) return false;
  Object.assign(s, { goU: u, goV: v, pathAt: t });
  return true;
}

function halt(s) {
  s.path.length = 0;
  s.step = 0;
  s.state = 'hold';
  s.sprint = false;
}

function decide(s) {
  const t = field.time;
  const { task } = field;
  if (task.frozen() || field.over) {
    halt(s);
    s.order = null;
    return;
  }
  const goal = task.goalFor(s);
  s.order = goal;
  const off = Math.hypot(goal.u - s.u, goal.v - s.v);
  const gun = gunOf(s);
  if (s.visible) {
    const d = Math.hypot(s.target.u - s.u, s.target.v - s.v);
    const close = s.arm === 'shotgun' ? 11 : s.arm === 'smg' || s.arm === 'pistol' ? 22 : 60;
    if (d > close && t - s.spotted > 1.2 && (s.arm === 'shotgun' || goal.run) && s.reload === 0) {
      if (walkTo(s, s.target.u, s.target.v)) s.state = 'run';
      s.sprint = false;
      s.duck = false;
      return;
    }
    halt(s);
    if (s.reload > 0 || t < s.blindUntil) {
      s.duck = true;
      return;
    }
    if (t > (s.stanceAt || 0)) {
      s.stanceAt = t + rand(0.9, 1.9);
      s.duck = d > 14 && Math.random() < 0.34;
    }
    return;
  }
  const alert = t - s.seenAt < 1.6 || t - (s.heardAt || -9) < 1.8 || t - (s.struckAt || -9) < 1.4;
  if (off <= goal.radius) {
    halt(s);
    s.duck = goal.plant || goal.stop ? true : !goal.quiet && s.duty % 3 === 1 && !alert;
    return;
  }
  if (alert && !goal.run && !goal.plant) {
    halt(s);
    s.duck = false;
    return;
  }
  if (walkTo(s, goal.u, goal.v)) s.state = 'run';
  s.duck = false;
  s.sprint = goal.run && !goal.quiet && !(alert && t - s.seenAt < 1.6) && s.reload === 0;
  if (gun.reach < 1) s.sprint = false;
}

function move(s, dt) {
  const t = field.time;
  let gu = 0;
  let gv = 0;
  let pace = 0;
  if (s.state === 'run' && s.step < s.path.length) {
    let du = s.path[s.step] - s.u;
    let dv = s.path[s.step + 1] - s.v;
    let d = Math.hypot(du, dv);
    const last = s.step + 2 >= s.path.length;
    if (d < (last ? 0.35 : 0.8)) {
      s.step += 2;
      if (s.step < s.path.length) {
        du = s.path[s.step] - s.u;
        dv = s.path[s.step + 1] - s.v;
        d = Math.hypot(du, dv);
      } else d = 0;
    }
    if (d > 0.01) {
      gu = du / d;
      gv = dv / d;
      pace = (s.sprint ? RUN : WALK) * (s.carry ? 0.96 : 1) * (last && d < 1.2 ? 0.5 + d * 0.4 : 1);
      const door = doorOnWay(s, s.u + gu * 3, s.v + gv * 3);
      if (door) {
        setDoor(door.id, 1);
        pace *= 0.35;
      }
    }
  } else if (s.visible && s.burst <= 0 && t < s.fireAt && !s.duck && t - s.spotted > 0.5) {
    if (t > s.swayAt) {
      s.swayAt = t + rand(0.25, 0.6);
      s.sway = Math.random() < 0.5 ? -1 : 1;
    }
    gu = Math.cos(s.yaw) * s.sway;
    gv = -Math.sin(s.yaw) * s.sway;
    pace = 2.6;
  }
  for (const o of field.soldiers) {
    if (o === s || !o.alive) continue;
    const du = s.u - o.u;
    const dv = s.v - o.v;
    const d2 = du * du + dv * dv;
    if (d2 > 0.9 || d2 < 1e-6) continue;
    const d = Math.sqrt(d2);
    s.vu += (du / d) * (0.95 - d) * dt * 30;
    s.vv += (dv / d) * (0.95 - d) * dt * 30;
  }
  for (const g of field.shells) {
    if (g.kind !== 'grenade') continue;
    const du = s.u - g.u;
    const dv = s.v - g.v;
    const d = Math.hypot(du, dv);
    if (d > 6 || g.until - t > 1.9) continue;
    gu = du / Math.max(d, 0.1);
    gv = dv / Math.max(d, 0.1);
    pace = RUN;
    s.duck = false;
  }
  if (floorAt(s.u, s.v, s.y + 1.2, 0.12) - s.y > 0.3) pace *= 0.42;
  const k = 1 - Math.exp(-dt * 11);
  if (pace > 3) s.ranAt = t;
  if (pace > 1) s.movedAt = t;
  s.vu += (gu * pace - s.vu) * k;
  s.vv += (gv * pace - s.vv) * k;
  const bu = s.u;
  const bv = s.v;
  s.u += s.vu * dt;
  s.v += s.vv * dt;
  pushOut(s, 0.3, s.y);
  const floor = floorAt(s.u, s.v, s.y, 0.12);
  s.y += clamp((floor - s.y) * (1 - Math.exp(-dt * 14)), -dt * 7, dt * 3.4);
  const run = Math.hypot(s.u - bu, s.v - bv);
  const speed = run / dt;
  if (s.state === 'run' && pace > 1) {
    s.stuck = speed < pace * 0.25 ? s.stuck + dt : Math.max(0, s.stuck - dt * 2);
    if (s.stuck > 1) {
      s.pathAt = -9;
      if (s.stuck > 3) s.stuck = 0;
    }
  }
  const before = Math.floor(s.stride / Math.PI);
  s.stride += (run / strideLength(speed)) * Math.PI * 2;
  if (Math.floor(s.stride / Math.PI) !== before && speed > 3) {
    const { me } = field;
    if ((s.u - me.u) ** 2 + (s.v - me.v) ** 2 < 700) playStep(place(s.u, s.y, s.v, stepAt), false, speed);
  }
  s.crouch += ((s.duck ? 1 : 0) - s.crouch) * (1 - Math.exp(-dt * 9));
}

function face(s, dt) {
  const t = field.time;
  let pitch = 0;
  let quick = 1;
  const goal = s.order;
  const atGoal = goal && Math.hypot(goal.u - s.u, goal.v - s.v) < goal.radius + 0.6;
  if (s.toss) {
    s.lookYaw = Math.atan2(s.toss.u - s.u, s.toss.v - s.v);
    pitch = 0.3;
  } else if (s.target && t - s.seenAt < 2.4) {
    const o = s.target;
    const u = s.visible ? o.u + o.vu * 0.06 : s.knownU;
    const v = s.visible ? o.v + o.vv * 0.06 : s.knownV;
    s.lookYaw = Math.atan2(u - s.u, v - s.v);
    if (s.visible) pitch = Math.atan2(o.y + heightOf(o) * 0.72 - eyeOf(s), Math.max(1, Math.hypot(u - s.u, v - s.v)));
    quick = 1.25;
  } else if (t - (s.struckAt || -9) < 1.6 && s.struckU !== undefined) s.lookYaw = Math.atan2(s.struckU - s.u, s.struckV - s.v);
  else if (t - (s.heardAt || -9) < 2.2) s.lookYaw = Math.atan2(s.heardU - s.u, s.heardV - s.v);
  else if (Math.hypot(s.vu, s.vv) > 0.8 && s.state === 'run') {
    const near = goal?.look && Math.hypot(goal.look.u - s.u, goal.look.v - s.v) < 26 && !s.sprint;
    s.lookYaw = near ? Math.atan2(goal.look.u - s.u, goal.look.v - s.v) : Math.atan2(s.vu, s.vv) + Math.sin(t * 1.3 + s.seed * 9) * 0.25;
  } else if (atGoal && goal.look) s.lookYaw = Math.atan2(goal.look.u - s.u, goal.look.v - s.v) + Math.sin(t * 0.8 + s.seed * 9) * 0.2;
  const gap = turnOf(s.lookYaw, s.yaw);
  s.yaw += clamp(gap * (1 - Math.exp(-dt * 13)), -TURN * quick * dt, TURN * quick * dt);
  s.pitch += (clamp(pitch, -0.8, 0.8) - s.pitch) * (1 - Math.exp(-dt * 12));
  const ready = !(s.state === 'run' && s.sprint) && s.reload === 0 && !s.toss;
  s.aim += ((ready ? 1 : 0) - s.aim) * (1 - Math.exp(-dt * 6));
}

function lob(s) {
  const t = field.time;
  const g = s.toss;
  if (!g) return false;
  if (t > g.until || s.visible) {
    s.toss = null;
    s.throwing = 0;
    return false;
  }
  if (s.throwing === 0) {
    if (Math.abs(turnOf(Math.atan2(g.u - s.u, g.v - s.v), s.yaw)) > 0.2) return true;
    s.throwing = 0.001;
  }
  return true;
}

function fight(s, dt) {
  const gun = gunOf(s);
  const t = field.time;
  s.recoil *= Math.exp(-dt * 11);
  if (s.throwing > 0) {
    const was = s.throwing;
    s.throwing += dt / 0.95;
    if (was < 0.57 && s.throwing >= 0.57 && s.toss) {
      const { u, v, kind } = s.toss;
      const d = Math.hypot(u - s.u, v - s.v);
      const time = clamp(d / 15, 0.8, 2);
      s.pocket[kind] = 0;
      s.toss = null;
      throwShell(s, s.u + Math.sin(s.yaw) * 0.4, s.y + 1.75, s.v + Math.cos(s.yaw) * 0.4, (u - s.u) / time, (0.5 * 14 * time * time - 1.6) / time, (v - s.v) / time, Math.max(FUSES[kind], time + 0.3), kind);
    }
    if (s.throwing >= 1) s.throwing = 0;
    return;
  }
  if (lob(s)) return;
  if (s.reload > 0) {
    s.reload += dt / gun.reload;
    if (s.reload >= 1) {
      s.reload = 0;
      s.rounds = gun.mag;
    }
    return;
  }
  if (s.rounds <= 0 || (s.rounds < gun.mag * 0.4 && !s.target && t - (s.heardAt || -9) > 3)) {
    s.reload = 0.001;
    return;
  }
  if (!s.visible || !s.target || t < s.fireAt || t < s.blindUntil || field.over) return;
  if ((s.state === 'run' && s.sprint) || s.aim < 0.6) return;
  const o = s.target;
  const d = Math.hypot(o.u - s.u, o.v - s.v);
  const react = REACT + s.seed * 0.2 + (d > 35 ? 0.08 : 0);
  if (t - s.spotted < react || t - (s.ranAt ?? -9) < 0.28) return;
  const yaw = Math.atan2(o.u - s.u, o.v - s.v);
  if (Math.abs(turnOf(yaw, s.yaw)) > 0.1 + 0.6 / Math.max(4, d)) return;
  const ey = eyeOf(s) - 0.06;
  const ty = o.y + heightOf(o) * (o.crouch > 0.5 ? 0.8 : 0.72) + (s.headshot && d < 38 ? heightOf(o) * 0.2 : 0);
  const calm = 1 + (s.steady ? 0.25 : 1) * Math.exp(-(t - s.spotted - react) * 1.9);
  const mover = Math.hypot(o.vu, o.vv);
  const err = gun.error * calm * (Math.hypot(s.vu, s.vv) > 2 ? 1.9 : t - (s.ranAt ?? -9) < 0.7 ? 1.6 : t - (s.movedAt ?? -9) < 0.8 ? 1.35 : s.steady ? 0.85 : 1) * (mover > 4.6 ? 1.45 : mover > 2.4 ? 1.15 : 1) * (t - s.lastHit < 0.6 ? 1.25 : 1) * (s.crouch > 0.5 ? 0.82 : 1);
  const n1 = (Math.random() + Math.random() + Math.random() - 1.5) * 1.6 * err;
  const n2 = (Math.random() + Math.random() + Math.random() - 1.5) * 1.3 * err;
  const pitch = Math.atan2(ty - ey, d) + n2;
  const cp = Math.cos(pitch);
  const du = Math.sin(yaw + n1) * cp;
  const dy = Math.sin(pitch);
  const dv = Math.cos(yaw + n1) * cp;
  if (s.burst <= 0) {
    if (friendAhead(s, du, dy, dv, d)) {
      s.fireAt = t + rand(0.12, 0.3);
      return;
    }
    s.burst = Math.round(rand(gun.burst[0], gun.burst[1]) * (d < 12 ? 1.6 : 1));
  }
  place(s.u + Math.sin(s.yaw) * 0.75, ey - 0.08, s.v + Math.cos(s.yaw) * 0.75, muzzle);
  s.rounds -= 1;
  s.burst -= 1;
  s.recoil = 1;
  if (gun.quiet) s.hushed = t;
  else s.loud = t;
  s.fireAt = t + (s.burst > 0 ? gun.gap : Math.max(gun.gap, rand(gun.rest[0], gun.rest[1]) * (d > 40 ? 1.35 : d < 10 ? 0.6 : 1)));
  field.fx.flashes.push({ x: muzzle.x, y: muzzle.y, z: muzzle.z, own: false });
  const how = { shown: s.rounds % 2 === 0 || d > 30, range: gun, head: gun.head, gun: s.arm || 'pistol', quiet: gun.quiet, mercy: MERCY };
  for (let i = 0; i < gun.pellets; i++) {
    const a = i ? rand(-0.042, 0.042) : 0;
    const b = i ? rand(-0.036, 0.036) : 0;
    shoot(s, muzzle, s.u, ey, s.v, du + Math.cos(yaw) * a, dy + b, dv - Math.sin(yaw) * a, gun.damage, how);
  }
  playShot(s.arm || 'pistol', muzzle, s.id);
}

export function startSquads() {
  paths = 3;
}

export function driveSquad(s, dt) {
  const t = field.time;
  if (t >= s.thinkAt || s.thinkAt > t + 1) {
    s.thinkAt = t + rand(0.09, 0.16);
    perceive(s);
    decide(s);
  }
  move(s, dt);
  face(s, dt);
  fight(s, dt);
}
