import * as THREE from 'three';
import { spawnExplosion } from './explosions.js';
import { game } from './game.js';
import { crater } from './groundHits.js';
import { eyeOf, fallen, field, heightOf, place, rand } from './infantry.js';
import { canFall, knock, release } from './infantryDown.js';
import { burst, shakeMines, shootMines } from './infantryGear.js';
import { BLASTS, duel, GUN_IDS, pierceOf, powerAt, THROWS } from './infantryGuns.js';
import { breakPane, paneHit } from './infantryCarve.js';
import { KEEP, MOST_WALLS, passWall, punch, wooden } from './infantryHoles.js';
import { castRay, clearLine, groundAt, nav, ray } from './infantryNav.js';
import { PROPS } from './infantryLayout.js';
import { chipProp, debris, gust, shakeWoods, woundTree } from './infantryNature.js';
import { ask, cm, follows, mm, tell } from './netState.js';
import { blastDoors } from './yardDoors.js';
import { playBlast, playBounce, playHurt, playImpact, playWhiz } from './sfxInfantry.js';

const GRAVITY = 14;
const SURFACE = { tree: 'wood', chest: 'wood', log: 'wood', logpile: 'wood', cabin: 'wood', crates: 'wood', watchtower: 'metal', sandbags: 'dirt', dugout: 'dirt', tent: 'cloth', rock: 'stone', boulder: 'stone', barrier: 'stone' };
const at = new THREE.Vector3();
const from = new THREE.Vector3();
export const hit = { distance: 0, soldier: null, head: false, u: 0, y: 0, v: 0 };

function finish(s, amount, by) {
  if (by && by !== s && by.team === s.team) return false;
  if (follows()) {
    if (by && by === field.me) field.mark = { at: field.time, head: false, down: false, friend: false };
    return true;
  }
  s.hp -= amount;
  s.hurt = 1;
  if (by && by === field.me) field.mark = { at: field.time, head: false, down: s.hp <= 0, friend: false };
  if (s.hp > 0) return true;
  const first = s.downBy;
  release(s);
  fallen(s, by || first, false);
  return true;
}

export function harm(s, amount, by, head = false, quiet = false) {
  if (!s.alive || s.air || field.over || field.time < s.shield) return false;
  if (!follows()) s.how = field.how || (by ? by.arm || by.gun : '');
  if (s.down) return finish(s, amount, by);
  if (follows()) {
    if (by === field.me && by && by !== s) field.mark = { at: field.time, head, down: false, friend: s.team === by.team };
    return true;
  }
  let hurtBy = !duel && s.player && !(by?.player && by !== s) ? amount * 0.46 : amount;
  if (duel && s.armor > 0) {
    const share = field.how ? 0.6 : pierceOf(s.how);
    s.armor = Math.max(0, s.armor - amount * (1 - share) * 0.7);
    hurtBy = amount * share;
  } else if (s.armor > 0) {
    const taken = Math.min(s.armor, hurtBy);
    s.armor -= taken;
    hurtBy -= taken;
  }
  s.hp -= hurtBy;
  if (!quiet) s.lastHit = field.time;
  s.hurt = 1;
  const known = by && by !== s && !quiet;
  if (known) {
    s.knownU = by.u;
    s.knownV = by.v;
    s.struckU = by.u;
    s.struckV = by.v;
    s.struckAt = field.time;
    s.alarm = field.time;
  }
  if (s.player) tell('hurt', s.id, Math.round(amount), cm(known ? by.u : s.u), cm(known ? by.v : s.v));
  if (s === field.me) {
    game.player.lastHit = game.time;
    playHurt(amount);
  }
  if (by && by === field.me && by !== s) field.mark = { at: field.time, head, down: s.hp <= 0, friend: s.team === by.team };
  if (s.hp <= 0) {
    if (canFall(s, head || s.hp < -70)) knock(s, by);
    else fallen(s, by, head);
  }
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
  if (s.down) {
    const low = oy + dy * along - s.y;
    hit.head = false;
    return off < 0.42 && low > -0.15 && low < 0.62 ? along - 0.2 : -1;
  }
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
  nav.skip = shooter?.seat ? field.tank : null;
  let best = castRay(ou, oy, ov, du, dy, dv, reach);
  for (let k = 0; k < 4 && best < reach && (!follows() || shooter === field.me) && ray.solid?.prop?.mold?.panes; k++) {
    const pane = paneHit(ray.solid.prop, ou + du * best, oy + dy * best, ov + dv * best);
    if (pane < 0) break;
    breakPane(ray.solid.prop, pane, du, dv);
    best = castRay(ou, oy, ov, du, dy, dv, reach);
  }
  nav.skip = null;
  let soldier = null;
  let head = false;
  for (const s of field.soldiers) {
    if (!s.alive || s.inside || s === shooter || (s.seat && shooter?.seat) || (s.team === shooter.team && !shooter.player)) continue;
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
    if (!o.alive || o === s || o.inside || (o.seat && s.seat) || o.team !== s.team) continue;
    const d = throughBody(o, s.u, oy, s.v, du, dy, dv, reach);
    if (d > 0) return true;
  }
  return false;
}

export function whiz(shooter, ou, oy, ov, du, dy, dv, reach) {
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

const MOUNTED = { near: 80, far: 260, least: 0.6 };

export function shoot(shooter, muzzle, ou, oy, ov, du, dy, dv, damage, { reach = 420, head = 1.9, range = MOUNTED, size = 1, shown = true, gun = '', quiet = false, chip = 1, mercy = 1 } = {}) {
  trace(shooter, ou, oy, ov, du, dy, dv, reach);
  const wide = (size > 1 ? 0.044 : 0.03) * rand(0.92, 1.1);
  let gone = 0;
  let walls = 0;
  let tries = 0;
  while (!hit.soldier && tries < 6 && gone + hit.distance < reach - 0.01) {
    const wall = passWall(ray.solid, hit.u, hit.y, hit.v, du, dy, dv);
    if (!wall || (!wall.free && walls >= MOST_WALLS)) break;
    tries += 1;
    if (!wall.free) {
      const { prop } = wall;
      field.fx.puffs.push({ kind: 'wood', u: hit.u, y: hit.y, v: hit.v, nu: ray.nu, ny: ray.ny, nv: ray.nv, size });
      if (shooter === field.me) ask('pierce', prop.id, gun, cm(hit.u), cm(hit.y), cm(hit.v), cm(hit.u + du * wall.thick), cm(hit.y + dy * wall.thick), cm(hit.v + dv * wall.thick), cm(wide), walls);
      punch(shooter, prop, hit.u, hit.y, hit.v, du, dy, dv, wall.thick, wide, true);
      debris('wood', hit.u + du * wall.thick, hit.y + dy * wall.thick, hit.v + dv * wall.thick, 1, 0.6, du, dv);
      if (!walls) playImpact('wood', place(hit.u, hit.y, hit.v, at));
      chipProp(prop, damage * KEEP ** walls * chip, shooter, du, dv, hit);
      walls += 1;
    }
    gone += hit.distance + wall.thick + 0.012;
    trace(shooter, ou + du * gone, oy + dy * gone, ov + dv * gone, du, dy, dv, reach - gone);
  }
  const force = damage * KEEP ** walls;
  const d = gone + hit.distance;
  const { solid } = ray;
  const strong = shooter === field.me && field.time < (field.powerUntil || 0) ? 1 : 0;
  const kindOf = SURFACE[solid?.type] || (solid ? PROPS[solid.type]?.stuff || 'metal' : 'dirt');
  if (shooter === field.me) ask('shot', gun, cm(hit.u), cm(hit.y), cm(hit.v), hit.soldier ? hit.soldier.id : -1, hit.soldier && hit.head ? 1 : 0, strong, d < reach - 0.01 && !hit.soldier ? 1 : 0, solid?.type === 'tree' ? solid.tree.id : -1, solid?.prop ? solid.prop.id : -1, mm(ray.nu), mm(ray.ny), mm(ray.nv), mm(du), mm(dv), walls, cm(wide));
  tell('shot', shooter.id, cm(hit.u), cm(hit.y), cm(hit.v), hit.soldier ? 'cloth' : d < reach - 0.01 ? kindOf : '', mm(ray.nu), mm(ray.ny), mm(ray.nv), solid?.type === 'tree' && !hit.soldier ? solid.tree.id : -1, shown ? 1 : 0, size, shooter.seat ? 1 : 0, GUN_IDS.indexOf(gun || shooter.arm || shooter.gun));
  if (shown) field.fx.tracers.push({ x: muzzle.x, y: muzzle.y, z: muzzle.z, to: place(hit.u, hit.y, hit.v, new THREE.Vector3()), team: shooter.team, size });
  if (!quiet) whiz(shooter, ou, oy, ov, du, dy, dv, d);
  if (shooter.player || !follows()) shootMines(ou, oy, ov, du, dy, dv, d);
  if (hit.soldier) {
    const s = hit.soldier;
    const worn = powerAt(range, d);
    field.fx.puffs.push({ kind: 'cloth', u: hit.u, y: hit.y, v: hit.v, nu: -du, ny: 0.2, nv: -dv });
    harm(s, force * worn * (hit.head ? head : 1) * (s.player ? mercy : 1), shooter, hit.head, quiet && d > 12);
    return s;
  }
  if (d >= reach - 0.01) return null;
  const kind = kindOf;
  field.fx.puffs.push({ kind, u: hit.u, y: hit.y, v: hit.v, nu: ray.nu, ny: ray.ny, nv: ray.nv, size });
  if (ray.solid?.type === 'tree') woundTree(ray.solid.tree, force * chip, hit.u, hit.y, hit.v, du, dv, shooter.player, ray.nu, ray.nv);
  else if (kind === 'dirt' && shooter.player) debris('dirt', hit.u, hit.y, hit.v, size > 1 ? 4 : 1, 0.5);
  if (ray.solid?.prop) {
    if (wooden(ray.solid.prop)) punch(shooter, ray.solid.prop, hit.u, hit.y, hit.v, du, dy, dv, 0, wide, false);
    chipProp(ray.solid.prop, force * chip, shooter, du, dv, hit);
  }
  playImpact(kind, place(hit.u, hit.y, hit.v, at));
  return null;
}

export function blast(kind, u, y, v, by, real = true) {
  if (follows() && real) return;
  if (real) tell('blast', kind, cm(u), cm(y), cm(v));
  const { radius, damage, size } = BLASTS[kind];
  place(u, y + 0.3, v, at);
  spawnExplosion(at, size);
  playBlast(kind, at);
  crater(at, kind === 'bomb' ? 5 : kind === 'shell' ? 3 : 2.4, 0.4, { scorch: 0.8, heat: 0.1 });
  shakeWoods(kind, u, y, v, by, real);
  if (real) shakeMines(u, y, v, radius * 0.6);
  if (real) field.tank?.hurt(kind, u, y, v, by);
  if (real) field.task?.hurt?.(kind, u, y, v, by);
  if (real) blastDoors(kind, u, y, v);
  field.how = kind;
  for (const s of real ? field.soldiers : []) {
    if (!s.alive || s.inside) continue;
    const d = Math.hypot(s.u - u, s.v - v, s.y + 0.8 - y);
    if (d > radius) continue;
    if (d > 1.6 && !clearLine(u, y + 0.5, v, s.u, s.y + (s.crouch > 0.6 ? 0.8 : 1.3), s.v)) continue;
    const share = d < 2 ? 1 : 1 - ((d - 2) / (radius - 2)) ** 1.2;
    let amount = damage * share;
    if (by && !by.player && by.team === s.team) amount *= 0.35;
    if (by === s) amount *= 0.8;
    if (amount > 1) harm(s, amount, by);
    if (s === field.me && s.alive) field.shake = Math.max(field.shake || 0, share);
  }
  field.how = '';
  const me = field.me;
  const far = Math.hypot(me.u - u, me.v - v);
  field.shake = Math.max(field.shake || 0, Math.max(0, 1 - far / (radius * 4)) * 0.8);
}

export function throwShell(s, u, y, v, du, dy, dv, fuse, kind = 'grenade') {
  field.shells.push({ u, y, v, du, dy, dv, until: field.time + fuse, by: s, kind, spin: Math.random() * 6, rest: false });
  if (s === field.me) ask('grenade', cm(u), cm(y), cm(v), cm(du), cm(dy), cm(dv), fuse, THROWS.indexOf(kind));
  tell('grenade', s.id, cm(u), cm(y), cm(v), cm(du), cm(dy), cm(dv), mm(fuse), THROWS.indexOf(kind));
}

export function launchRocket(s, u, y, v, du, dy, dv, kind = 'rocket') {
  field.rockets.push({ u, y, v, du, dy, dv, speed: kind === 'shell' ? 170 : 34, age: 0, by: s, kind });
  if (s === field.me && kind === 'rocket') ask('rocket', cm(u), cm(y), cm(v), mm(du), mm(dy), mm(dv));
  tell('rocket', s.id, cm(u), cm(y), cm(v), mm(du), mm(dy), mm(dv), kind);
}

export function rollShell(g, dt, quiet = false) {
  if (g.rest) return false;
  g.dy -= GRAVITY * dt;
  const speed = Math.hypot(g.du, g.dy, g.dv);
  const run = speed * dt;
  if (run < 1e-5) return false;
  let touched = false;
  const d = castRay(g.u, g.y, g.v, g.du / speed, g.dy / speed, g.dv / speed, run + 0.06);
  const pane = d < run + 0.05 && !quiet && ray.solid?.prop?.mold?.panes ? paneHit(ray.solid.prop, g.u + (g.du / speed) * d, g.y + (g.dy / speed) * d, g.v + (g.dv / speed) * d) : -1;
  if (pane >= 0 && (!follows() || g.by === field.me)) breakPane(ray.solid.prop, pane, g.du, g.dv);
  if (d < run + 0.05 && pane < 0) {
    touched = true;
    const k = Math.max(0, d - 0.06) / speed;
    g.u += g.du * k;
    g.y += g.dy * k;
    g.v += g.dv * k;
    const into = g.du * ray.nu + g.dy * ray.ny + g.dv * ray.nv;
    if (into < -2 && !quiet) playBounce(place(g.u, g.y, g.v, at));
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
  return touched;
}

export function updateShells(dt) {
  const list = field.shells;
  for (let i = list.length - 1; i >= 0; i--) {
    const g = list[i];
    if (field.time >= g.until) {
      list.splice(i, 1);
      burst(g);
      continue;
    }
    g.spin += dt * Math.hypot(g.du, g.dv) * 1.6;
    rollShell(g, dt);
  }
}

const ghost = { u: 0, y: 0, v: 0, du: 0, dy: 0, dv: 0, rest: false };
const ARC_STEP = 1 / 40;

export function traceShell(start, fuse, out) {
  Object.assign(ghost, start, { rest: false });
  out.length = 0;
  out.push(ghost.u, ghost.y, ghost.v);
  let first = -1;
  let t = 0;
  while (t < fuse && !ghost.rest) {
    const touched = rollShell(ghost, ARC_STEP, true);
    t += ARC_STEP;
    out.push(ghost.u, ghost.y, ghost.v);
    if (touched && first < 0) first = out.length / 3 - 1;
  }
  return first < 0 ? out.length / 3 - 1 : first;
}

export function updateRockets(dt) {
  const list = field.rockets;
  for (let i = list.length - 1; i >= 0; i--) {
    const r = list[i];
    r.age += dt;
    if (r.kind !== 'shell') r.speed = Math.min(96, r.speed + 170 * dt);
    r.dy -= (r.kind === 'shell' ? 0.03 : 0.012) * dt;
    const run = r.speed * dt;
    trace(r.by, r.u, r.y, r.v, r.du, r.dy, r.dv, run + 0.3);
    const struck = hit.distance < run + 0.29 || r.age > 5;
    const d = struck ? Math.max(0, hit.distance - 0.15) : run;
    place(r.u, r.y, r.v, from);
    r.u += r.du * d;
    r.y += r.dy * d;
    r.v += r.dv * d;
    if (r.kind !== 'shell') field.fx.puffs.push({ kind: 'trail', u: r.u, y: r.y, v: r.v, nu: -r.du, ny: -r.dy, nv: -r.dv, run: d });
    if (!struck) continue;
    list.splice(i, 1);
    blast(r.kind, r.u, r.y, r.v, r.by);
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
  ask('strike', cm(k.u), cm(k.v), mm(k.du), mm(k.dv));
  return true;
}

export const STRIKE_BOMBS = 6;

export function updateStrike(cooldown) {
  const k = field.strike;
  if (k.at < 0) return;
  const late = field.time - k.at + 0.75;
  if (late > -1.1 && late < 1.3 && field.time > (k.blownAt ?? -9) + 0.4) {
    k.blownAt = field.time;
    const u = k.u + k.du * late * 185;
    const v = k.v + k.dv * late * 185;
    gust(u, v, 1.5);
    for (let i = 0; i < 4; i++) debris('leaf', u + rand(-16, 16), groundAt(u, v) + rand(6, 13), v + rand(-16, 16), 6, 1.1, k.du, k.dv);
  }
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
