import * as THREE from 'three';
import { spawnExplosion } from './explosions.js';
import { game } from './game.js';
import { crater } from './groundHits.js';
import { eyeOf, fallen, field, heightOf, place, rand } from './infantry.js';
import { BLASTS } from './infantryGuns.js';
import { castRay, clearLine, groundAt, isHard, ray } from './infantryNav.js';
import { playBlast, playBounce, playHurt, playImpact, playWhiz } from './sfxInfantry.js';

const GRAVITY = 14;
const at = new THREE.Vector3();
const from = new THREE.Vector3();
export const hit = { distance: 0, soldier: null, head: false, u: 0, y: 0, v: 0 };

export function harm(s, amount, by, head = false) {
  if (!s.alive || field.over || field.time < s.shield) return false;
  s.hp -= s.player ? amount * 0.46 : amount;
  s.lastHit = field.time;
  s.hurt = 1;
  if (by && by !== s) {
    s.knownU = by.u;
    s.knownV = by.v;
    s.struckU = by.u;
    s.struckV = by.v;
    s.struckAt = field.time;
    s.alarm = field.time;
  }
  if (s.player) {
    game.player.lastHit = game.time;
    playHurt(amount);
  }
  if (by && by.player && by !== s) field.mark = { at: field.time, head, down: s.hp <= 0, friend: s.team === by.team };
  if (s.hp <= 0) fallen(s, by, head);
  return true;
}

function throughBody(s, ou, oy, ov, du, dy, dv, limit) {
  const ru = s.u - ou;
  const rv = s.v - ov;
  const flat = du * du + dv * dv;
  if (flat < 1e-6) return -1;
  const along = (ru * du + rv * dv) / flat;
  if (along < 0 || along > limit + 1) return -1;
  const mu = ou + du * along - s.u;
  const mv = ov + dv * along - s.v;
  const off = mu * mu + mv * mv;
  if (off > 0.12) return -1;
  const y = oy + dy * along - s.y;
  const top = heightOf(s);
  hit.head = false;
  const hy = y - (top - 0.14);
  if (off + hy * hy < 0.028) {
    hit.head = true;
    return along - 0.1;
  }
  if (off < 0.082 && y > 0.02 && y < top - 0.2) return along - Math.sqrt((0.082 - off) / flat);
  return -1;
}

export function trace(shooter, ou, oy, ov, du, dy, dv, reach) {
  let best = castRay(ou, oy, ov, du, dy, dv, reach);
  let soldier = null;
  let head = false;
  for (const s of field.soldiers) {
    if (!s.alive || s === shooter || (s.team === shooter.team && !shooter.player)) continue;
    const d = throughBody(s, ou, oy, ov, du, dy, dv, best);
    if (d > 0 && d < best) {
      best = d;
      soldier = s;
      head = hit.head;
    }
  }
  hit.distance = best;
  hit.soldier = soldier;
  hit.head = head;
  hit.u = ou + du * best;
  hit.y = oy + dy * best;
  hit.v = ov + dv * best;
  return best;
}

export function friendAhead(s, du, dy, dv, reach) {
  const oy = eyeOf(s) - 0.12;
  for (const o of field.soldiers) {
    if (!o.alive || o === s || o.team !== s.team) continue;
    const d = throughBody(o, s.u, oy, s.v, du, dy, dv, reach);
    if (d > 0) return true;
  }
  return false;
}

function whiz(shooter, ou, oy, ov, du, dy, dv, reach) {
  const me = field.me;
  if (shooter === me || !me.alive) return;
  const ey = eyeOf(me);
  const t = (me.u - ou) * du + (ey - oy) * dy + (me.v - ov) * dv;
  if (t < 4 || t > reach) return;
  const u = ou + du * t;
  const y = oy + dy * t;
  const v = ov + dv * t;
  const d = (u - me.u) ** 2 + (y - ey) ** 2 + (v - me.v) ** 2;
  if (d < 9 && d > 0.09) playWhiz(place(u, y, v, at));
}

export function shoot(shooter, muzzle, ou, oy, ov, du, dy, dv, damage, { reach = 420, head = 1.9, fall = 70, size = 1, shown = true } = {}) {
  trace(shooter, ou, oy, ov, du, dy, dv, reach);
  const d = hit.distance;
  if (shown) field.fx.tracers.push({ x: muzzle.x, y: muzzle.y, z: muzzle.z, to: place(hit.u, hit.y, hit.v, new THREE.Vector3()), team: shooter.team, size });
  whiz(shooter, ou, oy, ov, du, dy, dv, d);
  if (hit.soldier) {
    const s = hit.soldier;
    const worn = d < fall ? 1 : Math.max(0.6, 1 - (d - fall) / 320);
    field.fx.puffs.push({ kind: 'cloth', u: hit.u, y: hit.y, v: hit.v, nu: -du, ny: 0.2, nv: -dv });
    harm(s, damage * worn * (hit.head ? head : 1), shooter, hit.head);
    return s;
  }
  if (d >= reach - 0.01) return null;
  const metal = ray.solid && !['sandbags', 'barrier', 'tallwall', 'wall', 'barracks', 'tower', 'bunker', 'gatehouse', 'igloo', 'fuel'].includes(ray.solid.type);
  const kind = ray.solid ? (metal ? 'metal' : ray.solid.type === 'sandbags' ? 'dirt' : 'stone') : isHard(hit.u, hit.v) ? 'stone' : 'dirt';
  field.fx.puffs.push({ kind, u: hit.u, y: hit.y, v: hit.v, nu: ray.nu, ny: ray.ny, nv: ray.nv, size });
  playImpact(kind, place(hit.u, hit.y, hit.v, at));
  return null;
}

export function blast(kind, u, y, v, by) {
  const { radius, damage, size } = BLASTS[kind];
  place(u, y + 0.3, v, at);
  spawnExplosion(at, size);
  playBlast(kind, at);
  crater(at, kind === 'bomb' ? 5 : 2.4, 0.4, { scorch: 0.8, heat: 0.5 });
  for (const s of field.soldiers) {
    if (!s.alive) continue;
    const d = Math.hypot(s.u - u, s.v - v, s.y + 0.8 - y);
    if (d > radius) continue;
    if (d > 1.6 && !clearLine(u, y + 0.5, v, s.u, s.y + (s.crouch > 0.6 ? 0.8 : 1.3), s.v)) continue;
    const share = d < 2 ? 1 : 1 - ((d - 2) / (radius - 2)) ** 1.2;
    let amount = damage * share;
    if (by && !by.player && by.team === s.team) amount *= 0.35;
    if (by === s) amount *= 0.8;
    if (amount > 1) harm(s, amount, by);
    if (s.player && s.alive) field.shake = Math.max(field.shake || 0, share);
  }
  const me = field.me;
  const far = Math.hypot(me.u - u, me.v - v);
  field.shake = Math.max(field.shake || 0, Math.max(0, 1 - far / (radius * 4)) * 0.8);
}

export function throwShell(s, u, y, v, du, dy, dv, fuse) {
  field.shells.push({ u, y, v, du, dy, dv, until: field.time + fuse, by: s, spin: Math.random() * 6, rest: false });
}

export function launchRocket(s, u, y, v, du, dy, dv) {
  field.rockets.push({ u, y, v, du, dy, dv, speed: 34, age: 0, by: s });
}

export function updateShells(dt) {
  const list = field.shells;
  for (let i = list.length - 1; i >= 0; i--) {
    const g = list[i];
    if (field.time >= g.until) {
      list.splice(i, 1);
      blast('grenade', g.u, g.y, g.v, g.by);
      continue;
    }
    if (g.rest) continue;
    g.dy -= GRAVITY * dt;
    g.spin += dt * Math.hypot(g.du, g.dv) * 1.6;
    const speed = Math.hypot(g.du, g.dy, g.dv);
    const run = speed * dt;
    if (run < 1e-5) continue;
    const d = castRay(g.u, g.y, g.v, g.du / speed, g.dy / speed, g.dv / speed, run + 0.06);
    if (d < run + 0.05) {
      const k = Math.max(0, d - 0.06) / speed;
      g.u += g.du * k;
      g.y += g.dy * k;
      g.v += g.dv * k;
      const into = g.du * ray.nu + g.dy * ray.ny + g.dv * ray.nv;
      if (into < -2) playBounce(place(g.u, g.y, g.v, at));
      g.du = (g.du - 1.34 * into * ray.nu) * 0.62;
      g.dy = (g.dy - 1.34 * into * ray.ny) * 0.62;
      g.dv = (g.dv - 1.34 * into * ray.nv) * 0.62;
      if (Math.hypot(g.du, g.dy, g.dv) < 0.9) g.rest = true;
    } else {
      g.u += g.du * dt;
      g.y += g.dy * dt;
      g.v += g.dv * dt;
    }
    const floor = groundAt(g.u, g.v) + 0.05;
    if (g.y < floor) g.y = floor;
  }
}

export function updateRockets(dt) {
  const list = field.rockets;
  for (let i = list.length - 1; i >= 0; i--) {
    const r = list[i];
    r.age += dt;
    r.speed = Math.min(96, r.speed + 170 * dt);
    r.dy -= 0.012 * dt;
    const run = r.speed * dt;
    trace(r.by, r.u, r.y, r.v, r.du, r.dy, r.dv, run + 0.3);
    const struck = hit.distance < run + 0.29 || r.age > 5;
    const d = struck ? Math.max(0, hit.distance - 0.15) : run;
    place(r.u, r.y, r.v, from);
    r.u += r.du * d;
    r.y += r.dy * d;
    r.v += r.dv * d;
    field.fx.puffs.push({ kind: 'trail', u: r.u, y: r.y, v: r.v, nu: -r.du, ny: -r.dy, nv: -r.dv, run: d });
    if (!struck) continue;
    list.splice(i, 1);
    blast('rocket', r.u, r.y, r.v, r.by);
  }
}

export function callStrike(s, du, dy, dv) {
  const k = field.strike;
  if (field.time < k.readyAt || k.at > 0) return false;
  const d = castRay(s.u, eyeOf(s), s.v, du, dy, dv, 260);
  k.u = s.u + du * d;
  k.v = s.v + dv * d;
  k.y = groundAt(k.u, k.v);
  const flat = Math.hypot(du, dv) || 1;
  const side = Math.random() < 0.5 ? 1 : -1;
  k.du = (dv / flat) * side;
  k.dv = (-du / flat) * side;
  k.at = field.time + 3.6;
  k.dropped = 0;
  k.by = s;
  return true;
}

export const STRIKE_BOMBS = 6;

export function updateStrike(cooldown) {
  const k = field.strike;
  if (k.at < 0) return;
  while (k.dropped < STRIKE_BOMBS && field.time >= k.at + k.dropped * 0.11) {
    const along = (k.dropped - (STRIKE_BOMBS - 1) / 2) * 9;
    const u = k.u + k.du * along + rand(-1.5, 1.5);
    const v = k.v + k.dv * along + rand(-1.5, 1.5);
    k.dropped += 1;
    blast('bomb', u, groundAt(u, v) + 0.2, v, k.by);
  }
  if (field.time > k.at + 5) {
    k.at = -1;
    k.readyAt = field.time + cooldown;
  }
}
