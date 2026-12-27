import * as THREE from 'three';
import { clamp, eyeOf, field, freeCover, heightOf, place, rand, respawn, sectorNow } from './infantry.js';
import { friendAhead, shoot, throwShell } from './infantryFight.js';
import { BOT_GUNS, GRENADE_FUSE } from './infantryGuns.js';
import { clearLine, findPath, floorAt, isHard, nav, pushOut } from './infantryNav.js';
import { playShot, playStep } from './sfxInfantry.js';
import { strideLength } from './soldierModel.js';

const SPRINT = 5.9;
const JOG = 3.7;
const TURN = 7.5;
const SKILL = [{ error: 1.06, damage: 0.93 }, { error: 1, damage: 1 }];
const THROW_TIME = 0.95;
const muzzle = new THREE.Vector3();
const stepAt = new THREE.Vector3();
const lane = { u: 0, v: 0 };
const near = [];
let paths = 0;
let shellAt = 0;
let aimedAtMe = 0;

export const muzzleOf = { find: null };

function turnTo(from, to, step) {
  let d = to - from;
  d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
  return from + clamp(d, -step, step);
}

export function angleGap(a, b) {
  const d = a - b;
  return d - Math.round(d / (Math.PI * 2)) * Math.PI * 2;
}

function sees(s, o) {
  const y = eyeOf(s);
  const top = heightOf(o);
  return clearLine(s.u, y, s.v, o.u, o.y + top - 0.16, o.v) || clearLine(s.u, y, s.v, o.u, o.y + top * 0.55, o.v);
}

function look(s) {
  const gun = BOT_GUNS[s.gun];
  near.length = 0;
  for (const o of field.soldiers) {
    if (!o.alive || o.team === s.team) continue;
    const du = o.u - s.u;
    const dv = o.v - s.v;
    const d = Math.hypot(du, dv);
    if (d > gun.reach) continue;
    const ahead = Math.abs(angleGap(Math.atan2(du, dv), s.yaw));
    if (ahead > 1.35 && d > 9 && field.time - s.lastHit > 2.5 && field.time - (o.loud || -9) > 1.4) continue;
    if (o.player && aimedAtMe >= 3 && s.target !== o && d > 22) continue;
    let score = d + ahead * 9 + (o.chased || 0) * 13 - (s.target === o ? 16 : 0);
    if (field.time - s.lastHit < 2 && s.struckU !== undefined && Math.hypot(o.u - s.struckU, o.v - s.struckV) < 4) score -= 25;
    near.push({ o, score });
  }
  near.sort((a, b) => a.score - b.score);
  let found = null;
  for (let i = 0; i < near.length && i < 4; i++) {
    if (sees(s, near[i].o)) {
      found = near[i].o;
      break;
    }
  }
  if (found) {
    if (!s.visible || s.target !== found) s.spotted = s.target === found && field.time - s.seenAt < 2.5 ? field.time - 0.35 : field.time;
    s.target = found;
    s.visible = true;
    s.seenAt = field.time;
    s.knownU = found.u;
    s.knownV = found.v;
    return;
  }
  s.visible = false;
  if (s.target && (!s.target.alive || field.time - s.seenAt > 5)) s.target = null;
}

function guardSide(s, goal) {
  if (s.team === 0) {
    lane.u = goal.back.u - goal.u;
    lane.v = goal.back.v - goal.v;
  } else {
    const path = field.approach;
    const n = path.length;
    let u = path[0];
    let v = path[1];
    for (let i = n - 2; i >= 0; i -= 2) {
      u = path[i];
      v = path[i + 1];
      if (Math.hypot(u - goal.u, v - goal.v) > goal.radius * 1.3) break;
    }
    lane.u = u - goal.u;
    lane.v = v - goal.v;
  }
  const l = Math.hypot(lane.u, lane.v) || 1;
  lane.u /= l;
  lane.v /= l;
}

function pickSpot(s) {
  const goal = sectorNow();
  const dNow = Math.hypot(s.u - goal.u, s.v - goal.v);
  guardSide(s, goal);
  let eu = lane.u;
  let ev = lane.v;
  if (s.team === 0 && dNow > goal.radius * 0.6) {
    eu = (goal.u - s.u) / Math.max(dNow, 1);
    ev = (goal.v - s.v) / Math.max(dNow, 1);
  }
  if (s.target) {
    const l = Math.hypot(s.knownU - s.u, s.knownV - s.v) || 1;
    eu = eu * 0.4 + ((s.knownU - s.u) / l) * 0.6;
    ev = ev * 0.4 + ((s.knownV - s.v) / l) * 0.6;
  }
  const far = dNow > goal.radius * 0.95;
  const homeward = s.team === 1 && dNow > goal.radius * 1.35;
  let best = null;
  let bestScore = -Infinity;
  for (const c of nav.covers) {
    if (c.taken >= 0 && c.taken !== s.id) continue;
    const dc = Math.hypot(c.u - goal.u, c.v - goal.v);
    if (dc > goal.radius * 1.12 && (s.team === 1 || dc > dNow - 5)) continue;
    const run = Math.hypot(c.u - s.u, c.v - s.v);
    if (!homeward && (run > 48 || run < 2.5)) continue;
    const shield = -(c.nu * eu + c.nv * ev);
    if (shield < 0.1) continue;
    let score = shield * 11 + rand(0, 9);
    if (s.team === 0) {
      score += far ? (dNow - dc) * 0.95 - Math.abs(run - 20) * 0.45 : -run * 0.25 - Math.abs(dc - goal.radius * 0.45) * 0.2;
      const side = (c.u - goal.u) * -ev + (c.v - goal.v) * eu;
      if (far) score -= Math.abs(side - s.side * goal.radius * 1.15) * 0.16;
    } else {
      const front = ((c.u - goal.u) * lane.u + (c.v - goal.v) * lane.v) / goal.radius;
      score += front * 8 - run * (homeward ? 0.03 : 0.3) - Math.abs(front - 0.35) * 5;
    }
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

function route(s, u, v) {
  if (paths <= 0) return false;
  paths -= 1;
  s.step = 0;
  return findPath(s.u, s.v, u, v, s.path, s.stuck > 1 ? 1 : 0);
}

function advance(s) {
  const cover = pickSpot(s);
  const goal = sectorNow();
  let u;
  let v;
  if (cover) {
    u = cover.u;
    v = cover.v;
  } else {
    const dNow = Math.hypot(s.u - goal.u, s.v - goal.v);
    const keep = dNow > goal.radius ? Math.max(0, dNow - 26) / dNow : rand(0, 0.5);
    u = goal.u + (s.u - goal.u) * keep + rand(-7, 7);
    v = goal.v + (s.v - goal.v) * keep + rand(-7, 7);
  }
  if (!route(s, u, v)) {
    s.until = field.time + rand(0.1, 0.4);
    return;
  }
  freeCover(s);
  if (cover) {
    cover.taken = s.id;
    s.cover = cover;
  }
  s.state = 'run';
  s.until = field.time + 14;
  s.duck = false;
  s.peek = false;
}

function settle(s) {
  s.state = 'hold';
  s.path.length = 0;
  s.peek = false;
  s.peekAt = field.time + rand(0.15, 0.8);
  const goal = sectorNow();
  const inside = Math.hypot(s.u - goal.u, s.v - goal.v) < goal.radius;
  const calm = !s.target && s.team === 0 && !inside;
  s.until = field.time + (calm ? rand(0.6, 2) : s.team === 0 ? rand(3, 7) : rand(7, 15));
}

function decide(s) {
  const t = field.time;
  if (s.state === 'idle') {
    if (t >= s.until) advance(s);
    return;
  }
  const d = s.target ? Math.hypot(s.target.u - s.u, s.target.v - s.v) : Infinity;
  if (s.state === 'run') {
    if (s.step >= s.path.length || t > s.until) {
      settle(s);
      return;
    }
    let left = 0;
    if (s.path.length) left = Math.hypot(s.path[s.path.length - 2] - s.u, s.path[s.path.length - 1] - s.v);
    s.sprint = !(s.visible && d < 26) && (left > 9 || !s.visible) && t - s.seenAt > 0.4 ? true : !s.visible;
    if (s.visible && d < 62 && left > 7 && s.rounds > 0 && t - s.spotted < 1 && Math.random() < 0.3) {
      s.state = 'stand';
      s.duck = Math.random() < 0.6;
      s.until = t + rand(1.1, 2.4);
    }
    return;
  }
  if (s.state === 'stand') {
    if (t >= s.until || !s.visible) {
      s.state = 'run';
      s.duck = false;
      s.until = t + 12;
    }
    return;
  }
  if (t >= s.until && s.reload === 0) {
    s.state = 'idle';
    s.until = t;
    return;
  }
  if (s.cover && t - (s.struckAt || -9) < 0.6 && s.struckU !== undefined) {
    const l = Math.hypot(s.struckU - s.u, s.struckV - s.v) || 1;
    if (((s.struckU - s.u) * s.cover.nu + (s.struckV - s.v) * s.cover.nv) / l > 0.25) {
      s.state = 'idle';
      s.until = t + 0.15;
      return;
    }
    if (s.peek && Math.random() < 0.5) {
      s.peek = false;
      s.peekAt = t + rand(1, 2.2);
    }
  }
  if (t >= s.peekAt) {
    s.peek = !s.peek && s.reload === 0;
    s.peekAt = t + (s.peek ? rand(1.8, 3.8) : rand(0.8, 2));
  }
  s.duck = s.cover ? !s.cover.tall && !s.peek : true;
}

function move(s, dt) {
  let gu = 0;
  let gv = 0;
  let pace = 0;
  if (s.state === 'run' && s.step < s.path.length) {
    let du = s.path[s.step] - s.u;
    let dv = s.path[s.step + 1] - s.v;
    let d = Math.hypot(du, dv);
    const last = s.step + 2 >= s.path.length;
    if (d < (last ? 0.3 : 0.9)) {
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
      pace = (s.sprint ? SPRINT : JOG) * (s.hurt > 0.5 ? 0.75 : 1) * (last && d < 1.5 ? 0.45 + d * 0.36 : 1);
    }
  } else if (s.state === 'hold' && s.cover) {
    const c = s.cover;
    const out = c.tall && s.peek ? c.lean * 0.78 : 0;
    const du = c.u + -c.nv * -out - s.u;
    const dv = c.v + c.nu * -out - s.v;
    const d = Math.hypot(du, dv);
    if (d > 0.08 && d < 4) {
      gu = du / d;
      gv = dv / d;
      pace = Math.min(2.6, d * 5);
    }
  }
  for (const o of field.soldiers) {
    if (o === s || !o.alive) continue;
    const du = s.u - o.u;
    const dv = s.v - o.v;
    const d2 = du * du + dv * dv;
    if (d2 > 0.95 || d2 < 1e-6) continue;
    const d = Math.sqrt(d2);
    const push = (0.98 - d) * 3.2;
    s.vu += (du / d) * push * dt * 9;
    s.vv += (dv / d) * push * dt * 9;
  }
  for (const g of field.shells) {
    const du = s.u - g.u;
    const dv = s.v - g.v;
    const d = Math.hypot(du, dv);
    if (d < 6 && g.until - field.time < 1.9) {
      gu = du / Math.max(d, 0.1);
      gv = dv / Math.max(d, 0.1);
      pace = SPRINT;
      s.duck = false;
    }
  }
  const k = 1 - Math.exp(-dt * 9);
  s.vu += (gu * pace - s.vu) * k;
  s.vv += (gv * pace - s.vv) * k;
  const bu = s.u;
  const bv = s.v;
  s.u += s.vu * dt;
  s.v += s.vv * dt;
  pushOut(s, 0.3, s.y);
  const floor = floorAt(s.u, s.v, s.y, 0.12);
  s.y += (floor - s.y) * (1 - Math.exp(-dt * 14));
  const run = Math.hypot(s.u - bu, s.v - bv);
  const speed = run / dt;
  if (s.state === 'run' && pace > 1) {
    s.stuck = speed < pace * 0.25 ? s.stuck + dt : Math.max(0, s.stuck - dt * 2);
    if (s.stuck > 1.3) {
      s.state = 'idle';
      s.until = field.time;
      freeCover(s);
      if (s.stuck > 4) s.stuck = 0;
    }
  }
  const before = Math.floor(s.stride / Math.PI);
  s.stride += (run / strideLength(speed)) * Math.PI * 2;
  if (Math.floor(s.stride / Math.PI) !== before && speed > 1.2) {
    const me = field.me;
    if ((s.u - me.u) ** 2 + (s.v - me.v) ** 2 < 900) playStep(place(s.u, s.y, s.v, stepAt), isHard(s.u, s.v), speed);
  }
  s.crouch += ((s.duck ? 1 : 0) - s.crouch) * (1 - Math.exp(-dt * 8));
}

function face(s, dt) {
  const t = field.time;
  let pitch = 0;
  if (s.target && t - s.seenAt < 4 && !(s.state === 'run' && s.sprint)) {
    const o = s.target;
    const u = s.visible ? o.u + o.vu * 0.05 : s.knownU;
    const v = s.visible ? o.v + o.vv * 0.05 : s.knownV;
    s.lookYaw = Math.atan2(u - s.u, v - s.v);
    pitch = Math.atan2(o.y + heightOf(o) * 0.68 - eyeOf(s), Math.max(1, Math.hypot(u - s.u, v - s.v)));
  } else if (Math.hypot(s.vu, s.vv) > 0.8 && s.state !== 'hold') s.lookYaw = Math.atan2(s.vu, s.vv);
  else if (t - (s.struckAt || -9) < 2.5) s.lookYaw = Math.atan2(s.struckU - s.u, s.struckV - s.v);
  else if (s.cover && s.state === 'hold') s.lookYaw = Math.atan2(-s.cover.nu, -s.cover.nv) + Math.sin(t * 0.7 + s.seed * 9) * 0.35;
  s.yaw = turnTo(s.yaw, s.lookYaw, TURN * dt);
  s.pitch += (clamp(pitch, -0.8, 0.8) - s.pitch) * (1 - Math.exp(-dt * 10));
  const ready = s.target && t - s.seenAt < 3 && !(s.state === 'run' && s.sprint) && !(s.duck && s.state === 'hold');
  s.aim += ((ready ? 1 : 0) - s.aim) * (1 - Math.exp(-dt * 9));
}

function tossAt(s) {
  const u = s.knownU + rand(-1.6, 1.6);
  const v = s.knownV + rand(-1.6, 1.6);
  const d = Math.hypot(u - s.u, v - s.v);
  const time = clamp(d / 15, 0.9, 1.75);
  throwShell(s, s.u + Math.sin(s.yaw) * 0.4, s.y + 1.75, s.v + Math.cos(s.yaw) * 0.4, (u - s.u) / time, (0.5 * 14 * time * time - 1.6) / time, (v - s.v) / time, Math.max(GRENADE_FUSE, time + 0.7));
}

function fight(s, dt) {
  const gun = BOT_GUNS[s.gun];
  const t = field.time;
  s.recoil *= Math.exp(-dt * 11);
  if (s.throwing > 0) {
    const was = s.throwing;
    s.throwing += dt / THROW_TIME;
    if (was < 0.57 && s.throwing >= 0.57) tossAt(s);
    if (s.throwing >= 1) s.throwing = 0;
    return;
  }
  if (s.reload > 0) {
    s.reload += dt / gun.reload;
    if (s.reload >= 1) {
      s.reload = 0;
      s.rounds = gun.mag;
    }
    return;
  }
  if (s.rounds <= 0 || (s.rounds < gun.mag * 0.35 && !s.target)) {
    s.reload = 0.001;
    if (s.state === 'hold') {
      s.peek = false;
      s.peekAt = t + gun.reload;
    }
    return;
  }
  if (!s.target || t < s.fireAt || field.over) return;
  const o = s.target;
  const d = Math.hypot(o.u - s.u, o.v - s.v);
  if (t >= s.grenadeAt && t > shellAt && t - s.seenAt < 4 && s.state === 'hold' && d > 13 && d < 34 && !(o.player && t - (field.meShellAt || -9) < 9)) {
    s.grenadeAt = t + rand(22, 48);
    shellAt = t + 5;
    if (o.player) field.meShellAt = t;
    s.throwing = 0.001;
    return;
  }
  if ((s.state === 'run' && s.sprint) || s.aim < 0.72 || (s.state === 'hold' && s.duck && s.crouch > 0.5)) return;
  if (!s.visible || t - s.spotted < 0.42 + s.seed * 0.35) return;
  const yaw = Math.atan2(o.u - s.u, o.v - s.v);
  if (Math.abs(angleGap(yaw, s.yaw)) > 0.14) return;
  const ey = eyeOf(s) - 0.06;
  const ty = o.y + heightOf(o) * (o.crouch > 0.5 ? 0.82 : 0.7);
  const settle = 1 + 1.5 * Math.exp(-(t - s.spotted - 0.4) * 1.3);
  const mover = Math.hypot(o.vu, o.vv);
  const err = gun.error * SKILL[s.team].error * settle * (Math.hypot(s.vu, s.vv) > 1.5 ? 1.7 : 1) * (mover > 4.5 ? 1.55 : mover > 2 ? 1.2 : 1) * (t - s.lastHit < 1 ? 1.4 : 1) * (o.player ? 1.3 : 1) * (s.crouch > 0.5 ? 0.85 : 1);
  const n1 = (Math.random() + Math.random() + Math.random() - 1.5) * 1.6 * err;
  const n2 = (Math.random() + Math.random() + Math.random() - 1.5) * 1.3 * err;
  const pitch = Math.atan2(ty - ey, d) + n2;
  const cp = Math.cos(pitch);
  const du = Math.sin(yaw + n1) * cp;
  const dy = Math.sin(pitch);
  const dv = Math.cos(yaw + n1) * cp;
  if (s.burst <= 0) {
    if (friendAhead(s, du, dy, dv, d)) {
      s.fireAt = t + rand(0.2, 0.5);
      return;
    }
    s.burst = Math.round(rand(gun.burst[0], gun.burst[1]));
  }
  if (muzzleOf.find) muzzleOf.find(s, muzzle);
  else place(s.u + Math.sin(s.yaw) * 0.75, ey - 0.08, s.v + Math.cos(s.yaw) * 0.75, muzzle);
  s.rounds -= 1;
  s.burst -= 1;
  s.recoil = 1;
  s.loud = t;
  s.fireAt = t + (s.burst > 0 ? gun.gap : rand(gun.rest[0], gun.rest[1]) * (d > 60 ? 1.4 : 1));
  field.fx.flashes.push({ x: muzzle.x, y: muzzle.y, z: muzzle.z, own: false });
  shoot(s, muzzle, s.u, ey, s.v, du, dy, dv, gun.damage * SKILL[s.team].damage, { shown: s.rounds % 2 === 0 || d > 30 });
  playShot(s.gun, muzzle, s.id);
}

export function updateBots(dt) {
  paths = 2;
  const t = field.time;
  aimedAtMe = 0;
  for (const s of field.soldiers) s.chased = 0;
  for (const s of field.soldiers) {
    if (!s.alive || !s.target) continue;
    s.target.chased += 1;
    if (s.target.player && s.visible) aimedAtMe += 1;
  }
  for (const s of field.soldiers) {
    s.hurt = Math.max(0, s.hurt - dt * 4);
    if (!s.alive) {
      s.fall = Math.min(1, s.fall + dt / 0.8);
      if (s.player && !field.auto) continue;
      if (t >= s.respawnAt && !field.over && (s.team === 1 || field.tickets > 0)) respawn(s);
      continue;
    }
    if (s.player && !field.auto) continue;
    if (t >= s.thinkAt) {
      s.thinkAt = t + rand(0.17, 0.3);
      look(s);
      decide(s);
    }
    move(s, dt);
    face(s, dt);
    fight(s, dt);
  }
}
