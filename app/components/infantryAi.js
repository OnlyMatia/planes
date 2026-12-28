import * as THREE from 'three';
import { canReturn, clamp, eyeOf, field, freeCover, heightOf, levelOf, place, rand, respawn, sectorNow } from './infantry.js';
import { friendAhead, shoot, throwShell } from './infantryFight.js';
import { besideDown } from './infantryDown.js';
import { sinkBot } from './infantryDrop.js';
import { blaze, heatAt } from './infantryFire.js';
import { veiled } from './infantryGear.js';
import { glares, gunOf, GRENADE_FUSE } from './infantryGuns.js';
import { orderFor, tagOf } from './infantryTags.js';
import { leavePost, sound, updatePosts } from './infantryPosts.js';
import { clearLine, findPath, floorAt, nav, pushOut } from './infantryNav.js';
import { playShot, playStep } from './sfxInfantry.js';
import { battle } from './infantryMaps.js';
import { net } from './netState.js';
import { strideLength } from './soldierModel.js';

const SPRINT = 5.9;
const JOG = 3.7;
const TURN = 7.5;
const ALLY = { error: 1.22, damage: 1, react: 0.42, rest: 1 };
const THROW_TIME = 0.95;
const muzzle = new THREE.Vector3();
const stepAt = new THREE.Vector3();
const lane = { u: 0, v: 0 };
const near = [];
let paths = 0;
const shellAt = [0, 0];

export const muzzleOf = { find: null };

const pushing = (s) => (s.order ? s.order.push : s.team === field.attacker);

function skillOf(s) {
  return levelOf(s.team) || ALLY;
}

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
  if (veiled(s.u, y, s.v, o.u, o.y + top - 0.3, o.v)) return false;
  return clearLine(s.u, y, s.v, o.u, o.y + top - 0.16, o.v, true) || clearLine(s.u, y, s.v, o.u, o.y + top * 0.55, o.v, true) || clearLine(s.u, y, s.v, o.u, o.y + 0.32, o.v, true);
}

function look(s) {
  const gun = gunOf(s);
  near.length = 0;
  if (field.time < s.blindUntil) {
    s.visible = false;
    s.target = null;
    return;
  }
  for (const o of field.soldiers) {
    if (!o.alive || o.down || o.air || o.team === s.team || o.inside) continue;
    const du = o.u - s.u;
    const dv = o.v - s.v;
    const d = Math.hypot(du, dv);
    const shiny = glares(o) && Math.abs(angleGap(Math.atan2(-du, -dv), o.yaw)) < 0.35;
    if (d > gun.reach || (!shiny && o.player && o.crouch > 0.5 && d > 60 && field.time - (o.loud || -9) > 2)) continue;
    if (o.quiet && !shiny && s.target !== o && field.time - (o.loud || -9) > 4 && d > (o.crouch > 0.5 ? 20 : o.sprint ? 48 : 36)) continue;
    const ahead = Math.abs(angleGap(Math.atan2(du, dv), s.yaw));
    if (ahead > 1.35 && d > 9 && field.time - s.lastHit > 2.5 && field.time - (o.loud || -9) > 1.4) continue;
    if (o.player && o.watched >= 3 && s.target !== o && d > 22) continue;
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
  if (s.target && (!s.target.alive || s.target.down || field.time - s.seenAt > 5)) s.target = null;
}

function guardSide(s, goal) {
  if (goal.fv) {
    lane.u = goal.fu;
    lane.v = goal.fv;
    return;
  }
  if (pushing(s)) {
    lane.u = field.back.u - goal.u;
    lane.v = field.back.v - goal.v;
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

function aimOf(s) {
  if (s.order?.tag) return s.order;
  if (field.task?.goalFor) {
    if (!s.order) s.order = field.task.goalFor(s);
    return s.order;
  }
  return sectorNow();
}

function pickSpot(s) {
  const goal = aimOf(s);
  const dNow = Math.hypot(s.u - goal.u, s.v - goal.v);
  guardSide(s, goal);
  let eu = lane.u;
  let ev = lane.v;
  if (pushing(s) && dNow > goal.radius * 0.6) {
    eu = (goal.u - s.u) / Math.max(dNow, 1);
    ev = (goal.v - s.v) / Math.max(dNow, 1);
  }
  if (s.target) {
    const l = Math.hypot(s.knownU - s.u, s.knownV - s.v) || 1;
    eu = eu * 0.4 + ((s.knownU - s.u) / l) * 0.6;
    ev = ev * 0.4 + ((s.knownV - s.v) / l) * 0.6;
  }
  const far = dNow > goal.radius * 0.95;
  const homeward = !pushing(s) && dNow > goal.radius * 1.35;
  let best = null;
  let bestScore = -Infinity;
  for (const c of nav.covers) {
    if ((c.taken >= 0 && c.taken !== s.id) || c.tree?.solid.gone || c.prop?.dead) continue;
    const dc = Math.hypot(c.u - goal.u, c.v - goal.v);
    if (dc > goal.radius * 1.12 && (!pushing(s) || dc > dNow - 5)) continue;
    const run = Math.hypot(c.u - s.u, c.v - s.v);
    if (!homeward && (run > 48 || run < 2.5)) continue;
    const shield = -(c.nu * eu + c.nv * ev);
    if (shield < 0.1) continue;
    let score = shield * 11 + rand(0, 9);
    if (c.pit) score += 5;
    if (pushing(s)) {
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
  return findPath(s.u, s.v, u, v, s.path, s.stuck > 1 ? 1 : battle.map.arena ? 0.4 + (s.id % 11) * 0.06 : 0);
}

function advance(s) {
  const cover = pickSpot(s);
  const goal = aimOf(s);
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
  const goal = aimOf(s);
  const inside = Math.hypot(s.u - goal.u, s.v - goal.v) < goal.radius;
  const calm = !s.target && pushing(s) && !inside;
  s.until = field.time + (calm ? rand(0.6, 2) : pushing(s) ? rand(3, 7) : rand(7, 15));
}

function rush(s) {
  const t = field.time;
  const { order } = s;
  const moved = Math.hypot(order.u - s.rushU, order.v - s.rushV) > 3;
  if (s.state !== 'run' || !s.rushing || moved || s.step >= s.path.length || t > s.rushAt) {
    freeCover(s);
    if (!route(s, order.u, order.v)) return;
    s.rushU = order.u;
    s.rushV = order.v;
    s.rushAt = t + 5;
    s.state = 'run';
  }
  s.rushing = true;
  s.until = t + 20;
  s.duck = false;
  s.peek = false;
  const d = s.target ? Math.hypot(s.target.u - s.u, s.target.v - s.v) : Infinity;
  s.sprint = !(s.visible && d < (order.carry ? 10 : 24));
}

function decide(s) {
  const t = field.time;
  if (field.task?.frozen?.()) {
    s.state = 'hold';
    s.until = t + rand(0.1, 0.9);
    s.path.length = 0;
    s.duck = false;
    s.sprint = false;
    return;
  }
  if (field.waiting && s.team === field.attacker) {
    s.state = 'hold';
    s.until = t + 0.3;
    s.duck = s.id % 3 !== 0;
    return;
  }
  const tag = tagOf(s);
  if (tag || field.task?.goalFor) {
    s.order = tag ? { ...orderFor(s, tag), tag: true } : field.task.goalFor(s);
    if (s.order.rush) {
      rush(s);
      return;
    }
    if (s.rushing) {
      s.rushing = false;
      s.state = 'idle';
      s.until = t;
    }
  } else if (s.order) {
    s.order = null;
    s.rushing = false;
    s.state = 'idle';
    s.until = t;
  }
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
  if ((t >= s.until && s.reload === 0) || s.cover?.prop?.dead) {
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
      pace = (s.sprint ? SPRINT : JOG) * (s.hurt > 0.5 ? 0.75 : 1) * (s.carry ? 0.92 : 1) * (last && d < 1.5 ? 0.45 + d * 0.36 : 1);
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
    if (o === s || !o.alive || o.seat) continue;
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
  if (blaze.list.length) {
    for (const f of blaze.list) {
      const du = s.u - f.u;
      const dv = s.v - f.v;
      const d = Math.hypot(du, dv);
      if (d > 3) continue;
      const k = (3 - d) * 1.1;
      gu += (du / Math.max(d, 0.1)) * k;
      gv += (dv / Math.max(d, 0.1)) * k;
      pace = Math.max(pace, heatAt(s) > 0 ? SPRINT : 2.4);
    }
    const l = Math.hypot(gu, gv);
    if (l > 1) {
      gu /= l;
      gv /= l;
    }
  }
  const tank = field.tank;
  if (tank && (Math.abs(tank.speed) > 0.6 || field.time - tank.wants < 0.3)) {
    const su = Math.sin(tank.yaw);
    const cv = Math.cos(tank.yaw);
    const du = s.u - tank.u;
    const dv = s.v - tank.v;
    const ahead = (du * su + dv * cv) * (tank.speed < -0.5 ? -1 : 1);
    const aside = du * cv - dv * su;
    if (ahead > -3.4 && ahead < 11 && Math.abs(aside) < 3.1) {
      const k = aside < 0 ? -1 : 1;
      gu = cv * k;
      gv = -su * k;
      pace = SPRINT * 0.85;
      s.duck = false;
    }
  }
  const here = floorAt(s.u, s.v, s.y + 1.2, 0.12);
  if (here - s.y > 0.3) pace *= 0.42;
  const k = 1 - Math.exp(-dt * 9);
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
    if ((s.u - me.u) ** 2 + (s.v - me.v) ** 2 < 900) playStep(place(s.u, s.y, s.v, stepAt), false, speed);
  }
  s.crouch += ((s.duck ? 1 : 0) - s.crouch) * (1 - Math.exp(-dt * 8));
}

function face(s, dt) {
  const t = field.time;
  let pitch = 0;
  if (s.rescue && s.state === 'hold' && !s.guards) s.lookYaw = Math.atan2(s.rescue.u - s.u, s.rescue.v - s.v);
  else if (s.target && t - s.seenAt < 4 && !(s.state === 'run' && s.sprint)) {
    const o = s.target;
    const u = s.visible ? o.u + o.vu * 0.05 : s.knownU;
    const v = s.visible ? o.v + o.vv * 0.05 : s.knownV;
    s.lookYaw = Math.atan2(u - s.u, v - s.v);
    pitch = Math.atan2(o.y + heightOf(o) * 0.68 - eyeOf(s), Math.max(1, Math.hypot(u - s.u, v - s.v)));
  } else if (Math.hypot(s.vu, s.vv) > 0.8 && s.state !== 'hold') s.lookYaw = Math.atan2(s.vu, s.vv);
  else if (t - (s.struckAt || -9) < 2.5) s.lookYaw = Math.atan2(s.struckU - s.u, s.struckV - s.v);
  else if (s.post) s.lookYaw = s.post.yaw + Math.sin(t * 0.55 + s.seed * 9) * 0.5;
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
  const gun = gunOf(s);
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
  if (!s.target || t < s.fireAt || t < s.blindUntil || field.over || s.seat?.id === 'mg') return;
  const o = s.target;
  const d = Math.hypot(o.u - s.u, o.v - s.v);
  if (t >= s.grenadeAt && t > shellAt[s.team] && t - s.seenAt < 4 && s.state === 'hold' && !s.seat && d > 13 && d < 34 && !(o.player && t - o.shellAt < 9)) {
    s.grenadeAt = t + rand(22, 48);
    shellAt[s.team] = t + 5;
    o.shellAt = t;
    s.throwing = 0.001;
    return;
  }
  if ((s.state === 'run' && s.sprint) || s.aim < 0.72 || (s.state === 'hold' && s.duck && s.crouch > 0.5)) return;
  const skill = skillOf(s);
  if (!s.visible || t - s.spotted < (skill.react + s.seed * 0.35) * (field.task?.settled?.(s) ? 0.6 : 1)) return;
  const yaw = Math.atan2(o.u - s.u, o.v - s.v);
  if (Math.abs(angleGap(yaw, s.yaw)) > 0.14) return;
  const ey = eyeOf(s) - 0.06;
  const ty = o.y + heightOf(o) * (o.crouch > 0.5 ? 0.82 : 0.7);
  const settle = 1 + 1.5 * Math.exp(-(t - s.spotted - 0.4) * 1.3);
  const mover = Math.hypot(o.vu, o.vv);
  const err = gun.error * skill.error * settle * (Math.hypot(s.vu, s.vv) > 1.5 ? 1.7 : 1) * (mover > 4.5 ? 1.55 : mover > 2 ? 1.2 : 1) * (t - s.lastHit < 1 ? 1.4 : 1) * (o.player ? 1.3 : 1) * (s.crouch > 0.5 ? 0.85 : 1);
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
  s.fireAt = t + (s.burst > 0 ? gun.gap : rand(gun.rest[0], gun.rest[1]) * skill.rest * (d > 60 ? 1.4 : 1));
  field.fx.flashes.push({ x: muzzle.x, y: muzzle.y, z: muzzle.z, own: false });
  shoot(s, muzzle, s.u, ey, s.v, du, dy, dv, gun.damage * skill.damage, { shown: s.rounds % 2 === 0 || d > 30, range: gun });
  playShot(s.arm || s.gun, muzzle, s.id);
}

function guard(s, dt) {
  const t = field.time;
  const q = s.post;
  if (t > (s.soundAt || 0) || s.soundAt > t + 2) {
    s.soundAt = t + 0.4;
    if (!sound(q) || heatAt(s) > 0) {
      leavePost(s);
      return;
    }
  }
  Object.assign(s, { u: q.u, v: q.v, y: q.y, vu: 0, vv: 0, sprint: false, state: 'hold', cover: null });
  if (s.reload > 0) {
    s.peek = false;
    s.peekAt = t + 0.1;
  } else if (s.peek && t - s.struckAt < 0.4 && t > (s.hidAt || 0)) {
    s.peek = false;
    s.hidAt = t + 5;
    s.peekAt = t + rand(0.9, 2.1);
  } else if (t >= s.peekAt) {
    s.peek = !s.peek;
    s.peekAt = t + (s.peek ? rand(2.6, 5.5) : rand(0.7, 1.7));
  }
  s.duck = !s.peek;
  s.crouch += ((s.duck ? 1 : 0) - s.crouch) * (1 - Math.exp(-dt * 8));
}

function rescue(s) {
  const o = s.rescue;
  const t = field.time;
  if (!o.down || !o.alive || (!o.player && o.medic !== s)) {
    s.rescue = null;
    s.state = 'idle';
    s.until = t;
    return;
  }
  const d = Math.hypot(o.u - s.u, o.v - s.v);
  s.until = t + 5;
  s.peek = false;
  s.guards = false;
  if (besideDown(s, o) && (d < 2.1 || s.stopped)) {
    s.state = 'hold';
    s.cover = null;
    s.path.length = 0;
    s.sprint = false;
    const lead = o.medic === s || !o.player;
    s.duck = lead ? d < 3 : s.id % 2 === 0;
    s.guards = !lead;
    s.lookYaw = lead ? Math.atan2(o.u - s.u, o.v - s.v) : Math.atan2(s.u - o.u, s.v - o.v);
    return;
  }
  if (t < s.rescueAt && s.step < s.path.length) {
    s.sprint = true;
    s.duck = false;
    return;
  }
  if (s.rescueAt > 0 && s.step >= s.path.length && d < 9) {
    s.stopped = true;
    return;
  }
  freeCover(s);
  if (!route(s, o.u, o.v)) return;
  s.stopped = false;
  s.rescueAt = t + 2.5;
  s.state = 'run';
  s.sprint = true;
  s.duck = false;
}

function boarding(s) {
  const tank = field.tank;
  if (!s.board || !tank || tank.dead || s.board.who) {
    s.board = null;
    return false;
  }
  const d = Math.hypot(tank.u - s.u, tank.v - s.v);
  if (d < 5.2 || field.time > s.boardBy) {
    tank.enter(s, s.board);
    return true;
  }
  if (field.time > (s.routeAt || 0) || s.step >= s.path.length) {
    s.routeAt = field.time + 1.6;
    freeCover(s);
    if (route(s, tank.u, tank.v)) s.state = 'run';
  }
  s.sprint = true;
  s.duck = false;
  s.until = field.time + 5;
  return true;
}

export function updateBots(dt) {
  paths = 2;
  const t = field.time;
  updatePosts();
  if (t < 1) shellAt.fill(0);
  for (const s of field.soldiers) {
    s.chased = 0;
    s.watched = 0;
  }
  for (const s of field.soldiers) {
    if (!s.alive || !s.target) continue;
    s.target.chased += 1;
    if (s.visible) s.target.watched += 1;
  }
  for (const s of field.soldiers) {
    s.hurt = Math.max(0, s.hurt - dt * 4);
    if (!s.alive) {
      s.fall = Math.min(1, s.fall + dt / 0.8);
      if (s.player && !field.auto && net.role !== 'server') continue;
      if (t >= s.respawnAt && !field.over && canReturn(s)) respawn(s);
      continue;
    }
    if (s.down) {
      s.fall = Math.min(1, s.fall + dt / 0.7);
      continue;
    }
    s.fall = Math.max(0, s.fall - dt / 0.6);
    if (s.hang > 0) {
      sinkBot(s, dt);
      continue;
    }
    if (s.player && !field.auto) continue;
    if (t >= s.thinkAt) {
      s.thinkAt = t + rand(0.17, 0.3);
      look(s);
      if (s.rescue) rescue(s);
      else if (!s.seat && !s.post && !boarding(s)) decide(s);
    }
    if (s.seat) {
      if (s.inside) continue;
      s.duck = !s.seat.stands;
      s.crouch += ((s.duck ? 1 : 0) - s.crouch) * (1 - Math.exp(-dt * 8));
      s.state = 'ride';
    } else if (s.post) guard(s, dt);
    else move(s, dt);
    face(s, dt);
    if (!(s.rescue && s.state === 'hold' && !s.guards)) fight(s, dt);
  }
}
