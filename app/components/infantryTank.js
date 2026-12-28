import * as THREE from 'three';
import { clamp, field, freeCover, leaveSeat, notice, place, rand, sectorNow } from './infantry.js';
import { carvable, ramCells } from './infantryCarve.js';
import { blast, harm, launchRocket, shoot } from './infantryFight.js';
import { battle } from './infantryMaps.js';
import { castRay, clearLine, findPath, floorAt, groundAt, markHeavy, nav, pushOut, solidsNear } from './infantryNav.js';
import { rutAt } from './infantryDig.js';
import { breakProp, debris, fell, gust, hurtProp, lastingOf, nature, squash, stuffOf } from './infantryNature.js';
import { ask, cm, follows, mm, net, tell } from './netState.js';
import { SEND_GAP } from './netWire.js';
import { playCannon, playClang, playCrack, playPickup, playShot } from './sfxInfantry.js';

export const TANK = { hw: 1.72, hd: 3.32, hull: 1.5, top: 2.42, ring: -0.1, pivot: { y: 1.94, z: 0.86 }, tip: 4.56, hatch: { x: 0.55, z: -0.45 }, hp: 1100, reload: 3.6, reach: 5.2 };
const FAST = 8.8;
const BACK = 4.6;
const SPIN = 0.85;
const RADIUS = Math.hypot(TANK.hw, TANK.hd);
const HURT = { grenade: 40, mine: 170, rocket: 185, shell: 230, bomb: 520 };
const ROWS = [-2.9, -1.45, 0, 1.45, 2.9];
const LIGHT = 1600;
const TAU = Math.PI * 2;
const spot = { u: 0, v: 0 };
const muzzle = { x: 0, y: 0, z: 0 };
const from = new THREE.Vector3();
const line = new THREE.Vector3();
const euler = new THREE.Euler(0, 0, 0, 'YXZ');
const one = new THREE.Vector3(1, 1, 1);
const TRACKS = [[1, 0, -3.2, 1.72, 1.02, 3.2], [-1.72, 0, -3.2, -1, 1.02, 3.2]];

function boxRay(o, d, b, limit) {
  let near = 0;
  let far = limit;
  let axis = -1;
  for (let k = 0; k < 3; k++) {
    const p = o.getComponent(k);
    const q = d.getComponent(k) || 1e-9;
    const a = (b[k] - p) / q;
    const c = (b[k + 3] - p) / q;
    if (Math.min(a, c) > near) {
      near = Math.min(a, c);
      axis = k;
    }
    far = Math.min(far, Math.max(a, c));
  }
  if (near > far) return -1;
  line.set(0, 0, 0).setComponent(Math.max(0, axis), -Math.sign(d.getComponent(Math.max(0, axis))));
  return near;
}

const gap = (a, b) => {
  const d = a - b;
  return d - Math.round(d / TAU) * TAU;
};
const toward = (from, to, step) => from + clamp(gap(to, from), -step, step);

function seat(id, name, x, y, z, inside, stands) {
  return { id, name, x, y, z, inside, stands, who: null };
}

export class Tank {
  constructor({ u, v, yaw }) {
    this.u = u;
    this.v = v;
    this.yaw = yaw;
    this.y = groundAt(u, v);
    this.pitch = 0;
    this.roll = 0;
    this.speed = 0;
    this.spin = 0;
    this.left = 0;
    this.right = 0;
    this.turret = yaw + 0.5;
    this.gun = 0.02;
    this.mgYaw = yaw;
    this.mgPitch = 0;
    this.recoil = 0;
    this.rock = 0;
    this.hp = TANK.hp;
    this.dead = false;
    this.used = false;
    this.readyAt = 0;
    this.mgAt = 0;
    this.heat = 0;
    this.hot = false;
    this.lastHurt = -20;
    this.stuckFor = 0;
    this.pushing = 0;
    this.path = [];
    this.step = 0;
    this.routeAt = 0;
    this.reverse = 0;
    this.musterAt = 0;
    this.rocketAt = 0;
    this.thinkAt = 0;
    this.foe = null;
    this.near = null;
    this.burst = 0;
    this.rut = 0;
    this.wants = -9;
    this.ram = -1;
    this.block = null;
    this.jams = [];
    this.side = 0;
    this.guide = battle.mission.id === 'escort';
    this.moving = false;
    this.arrived = false;
    this.broken = false;
    this.repair = 0;
    this.leg = 1;
    this.skin = null;
    this.pose = new THREE.Matrix4();
    this.back = new THREE.Matrix4();
    this.head = new THREE.Matrix4();
    this.eye = { u, y: this.y + 3, v };
    this.aim = { u: 0, y: 0, v: 0 };
    this.seats = [seat('driver', 'Driver', -0.5, 0.2, 1.4, true, false), seat('gunner', 'Cannon', -0.5, 0.6, -0.2, true, false), seat('mg', 'Machine gun', TANK.hatch.x, TANK.top - 1.02, TANK.hatch.z, false, true), seat('rider', 'Rider', 1.1, TANK.hull, -2.2, false, false), seat('rider', 'Rider', -1.1, TANK.hull, -2.3, false, false)];
    const box = (hw, hd, h, low = 0) => ({ u, v, r: yaw, c: 1, s: 0, hw, hd, h, low, y: this.y, type: 'tank', owner: this });
    this.solids = [box(TANK.hw, TANK.hd, TANK.hull), box(1.18, 1.5, TANK.top, 1.4)];
    this.settle(1);
    this.sync();
    nav.movers = this.solids;
  }

  local(x, z, out = spot) {
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    out.u = this.u + x * c + z * s;
    out.v = this.v - x * s + z * c;
    return out;
  }

  hatch(out = spot) {
    this.local(0, TANK.ring, out);
    const c = Math.cos(this.turret);
    const s = Math.sin(this.turret);
    out.u += TANK.hatch.x * c + TANK.hatch.z * s;
    out.v += -TANK.hatch.x * s + TANK.hatch.z * c;
    return out;
  }

  castSkin(u, y, v, du, dy, dv, limit, out) {
    const mu = this.u - u;
    const my = this.y + 1.2 - y;
    const mv = this.v - v;
    const along = Math.max(0, mu * du + my * dy + mv * dv);
    if (along > limit + 6 || mu * mu + my * my + mv * mv - along * along > 25) return -1;
    let best = -1;
    let reach = limit;
    const way = new THREE.Vector3();
    const take = (t, nx, ny, nz, m) => {
      if (t < 0 || t >= reach) return;
      reach = t;
      best = t;
      way.set(nx, ny, nz).transformDirection(m);
      out.nu = way.x;
      out.ny = way.y;
      out.nv = way.z;
    };
    const cast = (inverse, m, skin, boxes) => {
      from.set(u, y, v).applyMatrix4(inverse);
      const d = new THREE.Vector3(du, dy, dv).transformDirection(inverse);
      const t = skin.cast(from.x, from.y, from.z, d.x, d.y, d.z, reach);
      if (t >= 0) take(t, ...skin.normal, m);
      for (const b of boxes) {
        const k = boxRay(from, d, b, reach);
        if (k >= 0) take(k, line.x, line.y, line.z, m);
      }
    };
    cast(this.back, this.pose, this.skin.hull, TRACKS);
    cast(this.head, this.crown, this.skin.turret, []);
    return best;
  }

  sync() {
    euler.set(-this.pitch, this.yaw, this.roll);
    this.pose.compose(from.set(this.u, this.y - 0.02, this.v), new THREE.Quaternion().setFromEuler(euler), one);
    this.back.copy(this.pose).invert();
    this.crown = this.pose.clone().multiply(new THREE.Matrix4().makeRotationY(this.turret - this.yaw).setPosition(0, TANK.hull, TANK.ring));
    this.head.copy(this.crown).invert();
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    for (const b of this.solids) Object.assign(b, { u: this.u, v: this.v, r: this.yaw, c, s, y: this.y - 0.05 });
  }

  settle(k) {
    const g = [[], []];
    for (let side = 0; side < 2; side++) {
      for (const z of ROWS) {
        this.local(side ? -1.35 : 1.35, z);
        g[side].push(groundAt(spot.u, spot.v));
      }
      const row = g[side];
      for (let i = 1; i < 4; i++) row[i] = Math.max(row[i], (row[i - 1] + row[i + 1]) / 2 - 0.25);
      row[0] = Math.max(row[0], row[1] * 2 - row[2] - 0.7);
      row[4] = Math.max(row[4], row[3] * 2 - row[2] - 0.7);
    }
    const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
    const front = mean([g[0][3], g[0][4], g[1][3], g[1][4]]);
    const rear = mean([g[0][0], g[0][1], g[1][0], g[1][1]]);
    const left = mean(g[0]);
    const right = mean(g[1]);
    const fast = Math.min(1, k * 9);
    this.pitch += (Math.atan((front - rear) / 4.35) - this.pitch) * Math.min(1, k * 6);
    this.roll += (Math.atan((left - right) / 2.7) - this.roll) * Math.min(1, k * 6);
    this.y += ((left + right) / 2 - this.y) * fast;
  }

  drive(dt, gas, turn) {
    const uphill = Math.sin(this.pitch) * Math.sign(gas || 1);
    const goal = gas * (gas > 0 ? FAST : BACK) * clamp(1 - uphill * 1.1, 0.35, 1.15);
    const rate = (Math.abs(goal) > Math.abs(this.speed) && goal * this.speed >= 0 ? 3.6 : 7.5) * dt;
    const before = this.speed;
    this.speed += clamp(goal - this.speed, -rate, rate);
    this.spin += clamp(turn * SPIN - this.spin, -2.4 * dt, 2.4 * dt);
    this.rock += (clamp((before - this.speed) / Math.max(dt, 1e-3) / 60, -0.06, 0.06) - this.rock) * Math.min(1, dt * 6);
    const was = { u: this.u, v: this.v, yaw: this.yaw, y: this.y };
    this.yaw += this.spin * dt;
    this.u += Math.sin(this.yaw) * this.speed * dt;
    this.v += Math.cos(this.yaw) * this.speed * dt;
    this.collide(dt, gas, was, turn);
    this.u = clamp(this.u, -164, 164);
    this.v = clamp(this.v, -324, 324);
    this.left = this.speed - this.spin * 1.5;
    this.right = this.speed + this.spin * 1.5;
    this.settle(dt);
    this.sync();
    this.carry(was);
    this.crush();
    this.trail(Math.abs(this.speed) * dt);
  }

  touches(u, v, hw, hd, r) {
    return this.overlap({ u, v, hw: hw + 0.3, hd: hd + 0.3, c: Math.cos(r), s: Math.sin(r) }) > 0;
  }

  overlap(b) {
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    const du = this.u - b.u;
    const dv = this.v - b.v;
    let least = Infinity;
    for (const [x, z] of [[c, -s], [s, c], [b.c, -b.s], [b.s, b.c]]) {
      const own = TANK.hw * Math.abs(c * x - s * z) + TANK.hd * Math.abs(s * x + c * z);
      const his = b.hw * Math.abs(b.c * x - b.s * z) + b.hd * Math.abs(b.s * x + b.c * z);
      const d = du * x + dv * z;
      const deep = own + his - Math.abs(d);
      if (deep <= 0) return 0;
      if (deep < least) {
        least = deep;
        const k = Math.sign(d) || 1;
        spot.u = x * k;
        spot.v = z * k;
      }
    }
    return least;
  }

  collide(dt, gas, was, turn) {
    const su = Math.sin(this.yaw) * Math.sign(this.speed || gas || 1);
    const sv = Math.cos(this.yaw) * Math.sign(this.speed || gas || 1);
    const hits = [];
    const rammed = new Set();
    solidsNear(this.u, this.v, RADIUS + 1, (b) => {
      if (b.veil || b.exact || b.low > 2.2 || b.y + b.h < this.y + 0.35) return;
      if (this.overlap(b) > 0) hits.push(b);
    });
    let blocked = false;
    for (const b of hits) {
      if (b.gone) continue;
      const deep = this.overlap(b);
      if (deep <= 0) continue;
      const force = Math.abs(this.speed);
      if (b.type === 'tree') {
        const { tree } = b;
        if (b.soft) {
          fell(tree, su, sv);
          continue;
        }
        if (field.time < this.ram || force > 1.4 + tree.trunk * 8 || this.pushing > 0.35 + tree.trunk * 1.6) {
          fell(tree, su, sv);
          debris('wood', tree.u, this.y + 0.9, tree.v, 14, 1.4, su, sv);
          debris('leaf', tree.u, this.y + 4, tree.v, 12, 1);
          playCrack(place(tree.u, this.y + 1, tree.v, muzzle));
          this.speed *= 1 - clamp(tree.trunk * 1.5, 0.05, 0.6);
          this.bump(0.25 + tree.trunk);
          continue;
        }
      } else if (b.extra && !b.bit) {
        if (!b.tree) continue;
        squash(b.tree);
        this.speed *= 0.93;
        continue;
      } else if (b.prop && lastingOf(b.prop)) {
        const p = b.prop;
        const eager = field.time < this.ram;
        const hard = stuffOf(p.type) === 'metal' ? 1.65 : 1;
        if (lastingOf(p) <= LIGHT * hard) {
          if (eager || force > 0.4 || this.pushing > 0.15) {
            breakProp(p, su, sv, 1.3, true);
            playClang(place(b.u, this.y + 0.8, b.v, muzzle), force);
            this.speed *= 0.93;
            this.bump(0.2);
            continue;
          }
        } else if (!rammed.has(p)) {
          rammed.add(p);
          const blow = hard * (force > 1.5 ? force * force * 26 + 200 : (eager ? 3 : Math.abs(gas)) * 1500 * dt);
          if (carvable(p)) {
            if (ramCells(p, this, blow * 0.6, su, sv, this.seats[0].who) && !p.dead) {
              this.speed *= 0.72;
              this.bump(0.35);
              playClang(place(b.u, this.y + 0.8, b.v, muzzle), force);
              if (b.gone) continue;
            }
          } else hurtProp(p, blow, su, sv, this.seats[0].who, 1.7);
          if (p.dead) {
            this.speed *= 0.6;
            this.bump(0.5);
            continue;
          }
        }
      }
      this.overlap(b);
      this.u += spot.u * (deep + 0.01);
      this.v += spot.v * (deep + 0.01);
      if (spot.u * su + spot.v * sv < -0.35) {
        blocked = true;
        this.block = b;
        if (force > 2.4) {
          playClang(place(b.u, this.y + 0.8, b.v, muzzle), force);
          this.bump(Math.min(1, force / 7));
        }
        this.speed *= force > 2.4 ? -0.12 : 0;
      }
    }
    if (blocked && Math.hypot(this.u - was.u, this.v - was.v) < 0.02) this.yaw = was.yaw;
    this.pushing = blocked && Math.abs(gas) > 0.15 ? this.pushing + dt : Math.max(0, this.pushing - dt * 0.35);
    const idle = Math.hypot(this.u - was.u, this.v - was.v) < 0.25 * dt && Math.abs(this.yaw - was.yaw) < 0.06 * dt;
    const wants = Math.abs(gas) > 0.15 || (Math.abs(gas) > 0.05 && Math.abs(turn) > 0.3);
    this.stuckFor = hits.length && wants && (blocked || idle) ? this.stuckFor + dt : Math.max(0, this.stuckFor - dt * (Math.abs(this.speed) > 1 ? 3 : 0.35));
  }

  bump(power) {
    this.rock += power * 0.05;
    if (field.me.seat || Math.hypot(field.me.u - this.u, field.me.v - this.v) < 8) field.shake = Math.max(field.shake || 0, power * 0.4);
  }

  carry(was) {
    const turned = this.yaw - was.yaw;
    const me = field.me;
    if (!me.alive || me.seat || me.y < this.y + TANK.hull - 0.35 || me.y > this.y + TANK.top + 0.5) return;
    const du = me.u - was.u;
    const dv = me.v - was.v;
    const x = du * Math.cos(was.yaw) - dv * Math.sin(was.yaw);
    const z = du * Math.sin(was.yaw) + dv * Math.cos(was.yaw);
    if (Math.abs(x) > TANK.hw + 0.3 || Math.abs(z) > TANK.hd + 0.3) return;
    this.local(x, z);
    me.u = spot.u;
    me.v = spot.v;
    me.y += this.y - was.y;
    me.yaw += turned;
  }

  crush() {
    if (follows()) return;
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    const fast = Math.abs(this.speed) > 1.5;
    for (const o of field.soldiers) {
      if (!o.alive || o.seat || o.team === this.side || !fast) continue;
      const du = o.u - this.u;
      const dv = o.v - this.v;
      if (Math.abs(du * c - dv * s) > TANK.hw + 0.35 || Math.abs(du * s + dv * c) > TANK.hd + 0.45 || o.y > this.y + 1.1 || o.y < this.y - 0.9) continue;
      harm(o, 500, this.seats[0].who);
    }
  }

  held(team) {
    return this.seats.some((q) => q.who && q.who.team !== team);
  }

  crew() {
    return this.seats.some((q) => q.who);
  }

  active() {
    return !this.dead && (this.guide || !!this.seats[0].who || !!this.seats[1].who || !!this.seats[2].who);
  }

  enter(s, place) {
    if (this.dead || !s.alive || (this.guide && (place.id === 'driver' || s.team !== this.side)) || this.held(s.team)) return false;
    if (follows()) {
      ask('seat', this.seats.indexOf(place));
      return false;
    }
    if (!this.guide && !this.crew()) this.side = s.team;
    const guest = place.who;
    leaveSeat(s);
    if (guest && guest !== s) {
      leaveSeat(guest);
      const other = this.seats.find((q) => !q.who && q !== place);
      if (other) this.enter(guest, other);
      else this.exit(guest);
    }
    freeCover(s);
    place.who = s;
    s.seat = place;
    s.inside = place.inside;
    s.board = null;
    s.path.length = 0;
    s.state = 'ride';
    s.reload = 0;
    this.used = true;
    this.rocketAt = Math.max(this.rocketAt, field.time + 11);
    if (s.player) {
      this.musterAt = 0;
      s.duck = false;
      s.yaw = place.id === 'mg' ? this.mgYaw : place.id === 'gunner' ? this.turret : this.yaw;
      s.pitch = place.id === 'mg' ? 0 : -0.08;
      if (s === field.me) playPickup();
    }
    this.hold();
    return true;
  }

  exit(s) {
    leaveSeat(s);
    s.state = 'idle';
    s.until = field.time;
    for (const [x, z] of [[2.5, 0.4], [-2.5, 0.4], [2.5, -2], [-2.5, -2], [0, -4.3], [0, 4.4]]) {
      this.local(x, z);
      const p = { u: spot.u, v: spot.v };
      pushOut(p, 0.36, this.y, 1.7);
      if (Math.hypot(p.u - spot.u, p.v - spot.v) > 0.6) continue;
      s.u = p.u;
      s.v = p.v;
      break;
    }
    s.y = floorAt(s.u, s.v, this.y + 0.6, 0.2);
    s.vu = 0;
    s.vv = 0;
    if (s.player) {
      s.pitch = clamp(s.pitch, -0.5, 0.5);
      s.lives += 1;
      tell('out', s.id, s.lives, cm(s.u), cm(s.v), cm(s.y));
    }
  }

  muster() {
    if (field.time < this.musterAt || !this.active()) return;
    this.musterAt = field.time + 2.5;
    const player = this.seats.some((q) => q.who?.player);
    for (const q of this.seats) {
      if (q.who || (this.guide && q.id === 'driver') || field.soldiers.some((s) => s.board === q && s.alive)) continue;
      if (!player && q.id === 'rider') continue;
      let best = q.id === 'rider' ? 45 : 400;
      let found = null;
      for (const s of field.soldiers) {
        if (!s.alive || s.team !== this.side || s.player || s.seat || s.board || s.carry || s.post || s.rescue) continue;
        const d = Math.hypot(s.u - this.u, s.v - this.v);
        if (d < best) {
          best = d;
          found = s;
        }
      }
      if (!found) continue;
      found.board = q;
      found.routeAt = 0;
      found.boardBy = field.time + (q.id === 'rider' ? 14 : 8);
    }
    for (const s of field.soldiers) if (s.board?.id === 'rider' && field.time > s.boardBy - 0.5) s.board = null;
  }

  hold() {
    for (const q of this.seats) {
      const s = q.who;
      if (!s) continue;
      if (q.id === 'mg') this.hatch();
      else this.local(q.x, q.z);
      s.u = spot.u;
      s.v = spot.v;
      s.y = this.y + q.y + (q.z * Math.sin(this.pitch) + q.x * Math.sin(this.roll)) * 0.9;
      s.vu = Math.sin(this.yaw) * this.speed;
      s.vv = Math.cos(this.yaw) * this.speed;
      if (q.id === 'mg') {
        s.yaw = s.player ? s.yaw : this.mgYaw;
        s.pitch = s.player ? s.pitch : this.mgPitch;
        s.aim = 1;
        s.crouch = 0;
      }
      if (q.inside) s.crouch = 1;
    }
  }

  barrelTip(out) {
    const reach = TANK.pivot.z + Math.cos(this.gun) * (TANK.tip - TANK.pivot.z);
    this.local(0, TANK.ring);
    out.u = spot.u + Math.sin(this.turret) * reach;
    out.v = spot.v + Math.cos(this.turret) * reach;
    out.y = this.y + TANK.pivot.y + Math.sin(this.gun) * (TANK.tip - TANK.pivot.z);
    return out;
  }

  mgTip(out) {
    this.hatch();
    out.u = spot.u + Math.sin(this.mgYaw) * 1.25 * Math.cos(this.mgPitch);
    out.v = spot.v + Math.cos(this.mgYaw) * 1.25 * Math.cos(this.mgPitch);
    out.y = this.y + TANK.top + 0.34 + Math.sin(this.mgPitch) * 1.25;
    return out;
  }

  turn(dt, yaw, pitch) {
    this.turret = toward(this.turret, yaw, 1.15 * dt);
    this.gun += clamp(clamp(pitch, -0.12, 0.35) - this.gun, -0.75 * dt, 0.75 * dt);
  }

  cannon(by) {
    if (field.time < this.readyAt || this.dead || field.over) return false;
    this.readyAt = field.time + (by.player ? TANK.reload : 5.4);
    const tip = this.barrelTip({ u: 0, y: 0, v: 0 });
    const c = Math.cos(this.gun);
    const du = Math.sin(this.turret) * c;
    const dv = Math.cos(this.turret) * c;
    launchRocket(by, tip.u, tip.y, tip.v, du, Math.sin(this.gun) + 0.006, dv, 'shell');
    tell('cannon', by.id, mm(this.turret), mm(this.gun));
    this.boom(by);
    return true;
  }

  boom(by) {
    const tip = this.barrelTip({ u: 0, y: 0, v: 0 });
    const c = Math.cos(this.gun);
    const du = Math.sin(this.turret) * c;
    const dv = Math.cos(this.turret) * c;
    this.recoil = 1;
    place(tip.u, tip.y, tip.v, muzzle);
    field.fx.flashes.push({ x: muzzle.x, y: muzzle.y, z: muzzle.z, own: false, size: 3.4 });
    playCannon(muzzle, by === field.me);
    gust(tip.u, tip.v, 0.8);
    debris('dirt', tip.u, groundAt(tip.u, tip.v) + 0.1, tip.v, 8, 0.8, du, dv);
    const side = Math.cos(gap(this.turret, this.yaw));
    this.rock -= 0.05 * side;
    this.bump(0.7);
    by.loud = field.time;
  }

  rattle(by, damage, error) {
    if (field.time < this.mgAt || this.hot || this.dead || field.over) return false;
    this.mgAt = field.time + 0.082;
    this.heat = Math.min(1, this.heat + (by.player ? 0.019 : 0.012));
    if (this.heat >= 1) this.hot = true;
    const tip = this.mgTip({ u: 0, y: 0, v: 0 });
    const yaw = this.mgYaw + (Math.random() + Math.random() - 1) * error;
    const pitch = this.mgPitch + (Math.random() + Math.random() - 1) * error;
    const c = Math.cos(pitch);
    place(tip.u, tip.y, tip.v, muzzle);
    if (!by.player) field.fx.flashes.push({ x: muzzle.x, y: muzzle.y, z: muzzle.z, own: false, size: 0.8 });
    shoot(by, muzzle, tip.u, tip.y, tip.v, Math.sin(yaw) * c, Math.sin(pitch), Math.cos(yaw) * c, damage, { gun: 'tank', reach: 520, size: 1.4, shown: Math.random() < 0.6 });
    playShot('lmg', muzzle, 99);
    by.recoil = 1;
    by.loud = field.time;
    return true;
  }

  look(reach, clearOfFriends) {
    let best = reach;
    let found = null;
    nav.skip = this;
    for (const s of field.soldiers) {
      if (!s.alive || s.down || s.team === this.side) continue;
      const d = Math.hypot(s.u - this.u, s.v - this.v);
      if (d > best || d < 9) continue;
      if (clearOfFriends && field.soldiers.some((o) => o.alive && o.team === this.side && !o.seat && (o.u - s.u) ** 2 + (o.v - s.v) ** 2 < 70)) continue;
      if (!clearLine(this.u, this.y + TANK.top + 0.2, this.v, s.u, s.y + 1.1, s.v, true)) continue;
      best = d;
      found = s;
    }
    nav.skip = null;
    return found;
  }

  bots(dt) {
    const [driver, gunner, mg] = this.seats;
    const t = field.time;
    if (t > this.thinkAt) {
      this.thinkAt = t + 0.35;
      if (gunner.who && !gunner.who.player) this.foe = this.look(140, true);
      if (mg.who && !mg.who.player) this.near = this.look(100, false);
    }
    if (gunner.who && !gunner.who.player) {
      const o = this.foe?.alive ? this.foe : null;
      if (o) {
        const d = Math.hypot(o.u - this.u, o.v - this.v);
        const lead = d / 170;
        const yaw = Math.atan2(o.u + o.vu * lead - this.u, o.v + o.vv * lead - this.v);
        const pitch = Math.atan2(o.y + 0.5 - (this.y + TANK.pivot.y), d);
        this.turn(dt, yaw, pitch);
        if (Math.abs(gap(yaw, this.turret)) < 0.03 && Math.abs(clamp(pitch, -0.12, 0.35) - this.gun) < 0.03) this.cannon(gunner.who);
      } else this.turn(dt * 0.4, this.yaw + Math.sin(t * 0.3) * 0.4, 0.02);
    }
    if (mg.who && !mg.who.player) {
      const o = this.near?.alive ? this.near : null;
      if (o) {
        const d = Math.hypot(o.u - this.u, o.v - this.v);
        const yaw = Math.atan2(o.u - this.u, o.v - this.v);
        this.mgYaw = toward(this.mgYaw, yaw, 3 * dt);
        this.mgPitch += clamp(Math.atan2(o.y + 1.1 - (this.y + TANK.top + 0.34), d) - this.mgPitch, -2 * dt, 2 * dt);
        if (t > this.burst && Math.abs(gap(yaw, this.mgYaw)) < 0.05 && this.rattle(mg.who, 15, 0.022) && Math.random() < 0.09) this.burst = t + rand(0.7, 1.6);
      } else this.mgYaw = toward(this.mgYaw, this.yaw + Math.sin(t * 0.5) * 0.7, 0.8 * dt);
    }
    if (this.guide) this.guideAlong(dt);
    else if (driver.who && !driver.who.player) this.autopilot(dt);
    else if (!driver.who) this.drive(dt, 0, 0);
    else if (net.role === 'server') this.drive(dt, driver.who.gas || 0, driver.who.steer || 0);
    if (net.role === 'server' && gunner.who?.player) this.turn(dt, gunner.who.aimYaw ?? this.turret, gunner.who.aimPitch ?? this.gun);
    if (net.role === 'server' && mg.who?.player) {
      this.mgYaw = mg.who.aimYaw ?? this.mgYaw;
      this.mgPitch = mg.who.aimPitch ?? this.mgPitch;
    }
  }

  leftToGo() {
    let left = 0;
    let u = this.u;
    let v = this.v;
    for (let i = this.step; i < this.path.length; i += 2) {
      left += Math.hypot(this.path[i] - u, this.path[i + 1] - v);
      u = this.path[i];
      v = this.path[i + 1];
    }
    return left;
  }

  guideAlong(dt) {
    let friends = 0;
    let foes = 0;
    for (const s of field.soldiers) {
      if (!s.alive || s.down || s.post) continue;
      const d = Math.hypot(s.u - this.u, s.v - this.v);
      if (s.team === this.side && (d < 24 || s.seat)) friends += s.player ? 2 : 1;
      if (s.team !== this.side && d < 11) foes += 1;
    }
    if (this.broken) {
      this.moving = false;
      this.repair = clamp(this.repair + (friends > 0 && foes === 0 ? dt * (friends > 1 ? 0.13 : 0.08) : 0), 0, 1);
      this.drive(dt, 0, 0);
      if (this.repair >= 1) {
        this.broken = false;
        this.hp = TANK.hp * 0.75;
        notice('The tank is ready again', 'The enemy tank is ready again');
      }
      return;
    }
    const goal = sectorNow();
    if (this.goal !== goal) {
      this.routeAt = 0;
      findPath(this.u, this.v, goal.u, goal.v, this.path, 0, nav.heavy);
      this.step = 0;
      this.leg = this.leftToGo();
    }
    this.moving = friends > 1 && foes === 0;
    if (Math.hypot(goal.u - this.u, goal.v - this.v) < goal.radius * 0.68 || (this.path.length && this.step >= this.path.length)) {
      if (this.goal === goal) this.arrived = true;
      this.drive(dt, 0, 0);
      this.goal = goal;
      return;
    }
    if (this.moving) this.autopilot(dt, 0.29);
    else this.drive(dt, 0, 0);
    this.goal = goal;
  }

  autopilot(dt, pace = 0.72) {
    const goal = sectorNow();
    const t = field.time;
    const d = Math.hypot(goal.u - this.u, goal.v - this.v);
    if (this.reverse > 0) {
      this.reverse -= dt;
      this.drive(dt, -0.8, this.swerve || 0.6);
      return;
    }
    if (t > this.routeAt || this.goal !== goal) {
      this.routeAt = t + 6;
      this.goal = goal;
      this.step = 0;
      findPath(this.u, this.v, goal.u, goal.v, this.path, 0, nav.heavy);
    }
    if (d < goal.radius * 0.62 || this.step >= this.path.length) {
      this.drive(dt, 0, 0);
      return;
    }
    let wu = this.path[this.step];
    let wv = this.path[this.step + 1];
    if (Math.hypot(wu - this.u, wv - this.v) < 4 && this.step + 2 < this.path.length) {
      this.step += 2;
      wu = this.path[this.step];
      wv = this.path[this.step + 1];
    }
    const err = gap(Math.atan2(wu - this.u, wv - this.v), this.yaw);
    let gas = Math.abs(err) > 0.9 ? 0.12 : pace * Math.cos(err);
    const su = Math.sin(this.yaw);
    const sv = Math.cos(this.yaw);
    let inWay = false;
    for (const o of field.soldiers) {
      if (!o.alive || o.team !== this.side || o.seat) continue;
      const du = o.u - this.u;
      const dv = o.v - this.v;
      const ahead = du * su + dv * sv;
      if (ahead > 0 && ahead < 5.2 && Math.abs(du * sv - dv * su) < 2) inWay = true;
    }
    this.waited = clamp((this.waited || 0) + (inWay ? dt : -dt * 0.5), 0, 4);
    if (inWay) gas = this.waited > 1 ? Math.min(gas, 0.22) : 0;
    this.wants = field.time;
    this.drive(dt, gas, clamp(err * 1.9, -1, 1));
    if (this.stuckFor > 1.7) {
      this.stuckFor = 0;
      this.jams = this.jams.filter((j) => field.time - j.at < 45 && Math.hypot(j.u - this.u, j.v - this.v) < 12);
      this.jams.push({ at: field.time, u: this.u, v: this.v });
      if (this.block) markHeavy(this.block.u, this.block.v, Math.min(5, 2.4 + Math.hypot(this.block.hw, this.block.hd) * 0.6));
      if (this.jams.length > 2) {
        this.ram = field.time + 5;
        this.jams.length = 0;
        return;
      }
      this.reverse = 1.6;
      this.swerve = Math.random() < 0.5 ? -0.7 : 0.7;
      this.routeAt = 0;
    }
  }

  threat() {
    const t = field.time;
    if (!this.active() || t < this.rocketAt || field.over) return;
    this.rocketAt = t + rand(9, 14) - field.stage * 0.9;
    const near = [];
    for (const s of field.soldiers) {
      if (!s.alive || s.team === this.side || s.player || s.throwing > 0 || s.reload > 0) continue;
      const d = Math.hypot(s.u - this.u, s.v - this.v);
      if (d > 16 && d < 95) near.push({ s, d });
    }
    near.sort((a, b) => a.d - b.d);
    for (const { s, d } of near.slice(0, 5)) {
      const ey = s.y + 1.55;
      const ty = this.y + 1.1;
      const l = Math.hypot(d, ty - ey);
      const du = (this.u - s.u) / l;
      const dy = (ty - ey) / l;
      const dv = (this.v - s.v) / l;
      if (castRay(s.u, ey, s.v, du, dy, dv, l) < l - 4.2) continue;
      const miss = 0.045 - field.stage * 0.006;
      s.yaw = Math.atan2(du, dv);
      s.recoil = 1;
      s.loud = t;
      launchRocket(s, s.u + du * 0.9, ey, s.v + dv * 0.9, du + rand(-miss, miss), dy + rand(-miss, miss) * 0.6 + 0.01, dv + rand(-miss, miss));
      playShot('launcher', place(s.u, ey, s.v, muzzle), s.id);
      return;
    }
  }

  hurt(kind, u, y, v, by) {
    if (this.dead || field.over || this.broken) return;
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    const du = u - this.u;
    const dv = v - this.v;
    const off = Math.hypot(Math.max(Math.abs(du * c - dv * s) - TANK.hw, 0), Math.max(Math.abs(du * s + dv * c) - TANK.hd, 0), Math.max(y - this.y - TANK.top, 0));
    const reach = kind === 'bomb' ? 7 : 3.4;
    if (off > reach) return;
    this.hp -= HURT[kind] * (1 - off / reach) ** 0.7;
    this.lastHurt = field.time;
    this.bump(1);
    this.rock += rand(-0.06, 0.06);
    if (this.hp > 0) return;
    if (this.guide) {
      this.hp = 0;
      if (!this.broken) notice('The tank is broken. Stay close to repair it', 'The enemy tank is broken. Keep them away!');
      this.broken = true;
      this.repair = 0;
    } else this.wreck(by);
  }

  wreck() {
    this.hp = 0;
    this.dead = true;
    this.speed = 0;
    this.left = 0;
    this.right = 0;
    const inside = !!field.me.seat;
    for (const q of this.seats) {
      const s = q.who;
      if (!s) continue;
      this.exit(s);
      if (s.player) {
        s.hp = Math.min(s.hp, 45);
        s.shield = field.time + 1.2;
      } else harm(s, 300, null);
    }
    blast('shell', this.u, this.y + 2, this.v, null);
    nature.fires.push({ u: this.u, v: this.v, y: this.y + 1.6, until: field.time + 9999, size: 1.8 });
    if (inside) notice('The tank is burning. You got out in time');
  }

  follow(a, b, k, dt, soldiers) {
    const mix = (x, y) => x + (y - x) * k;
    const bend = (x, y) => x + gap(y, x) * k;
    const own = field.me.seat?.id;
    const before = this.yaw;
    const was = { u: this.u, v: this.v, yaw: this.yaw, y: this.y };
    this.u = mix(a.u, b.u);
    this.v = mix(a.v, b.v);
    this.y = mix(a.y, b.y);
    this.yaw = before + gap(bend(a.yaw, b.yaw), before);
    this.pitch = mix(a.pitch, b.pitch);
    this.roll = mix(a.roll, b.roll);
    this.speed = mix(a.speed, b.speed);
    this.left = mix(a.left, b.left);
    this.right = mix(a.right, b.right);
    if (own !== 'gunner') {
      this.turret = bend(a.turret, b.turret);
      this.gun = mix(a.gun, b.gun);
    }
    if (own !== 'mg') {
      this.mgYaw = bend(a.mgYaw, b.mgYaw);
      this.mgPitch = mix(a.mgPitch, b.mgPitch);
      this.hot = !!(b.flags & 32);
    }
    this.hp = b.hp;
    this.repair = b.repair;
    this.dead = !!(b.flags & 1);
    this.broken = !!(b.flags & 2);
    this.moving = !!(b.flags & 4);
    this.used = !!(b.flags & 8);
    this.side = ((b.flags & 16) >> 4) ^ net.side;
    this.seats.forEach((q, i) => {
      const s = b.seats[i] < soldiers.length ? soldiers[b.seats[i]] : null;
      if (q.who === s) return;
      if (q.who && q.who.seat === q) leaveSeat(q.who);
      q.who = s;
    });
    for (const q of this.seats) {
      const s = q.who;
      if (!s || s.seat === q) continue;
      s.seat = q;
      s.inside = q.inside;
      if (s !== field.me) continue;
      s.yaw = q.id === 'mg' ? this.mgYaw : q.id === 'gunner' ? this.turret : this.yaw;
      s.pitch = q.id === 'mg' ? 0 : -0.08;
      playPickup();
    }
    if (field.me.seat && !this.seats.some((q) => q.who === field.me)) leaveSeat(field.me);
    this.recoil *= Math.exp(-dt * 5.5);
    this.rock *= Math.exp(-dt * 3.2);
    this.heat = Math.max(0, this.heat - dt * (this.hot ? 0.42 : 0.3));
    if (own === 'mg' && this.hot && this.heat < 0.12) this.hot = false;
    this.sync();
    this.carry(was);
    this.hold();
    if (own === 'driver') field.me.yaw += gap(this.yaw, before);
    this.trail(Math.abs(this.speed) * dt);
  }

  trail(moved) {
    this.rut += moved;
    if (this.rut < 0.5) return;
    this.rut = 0;
    for (const x of [-1.35, 1.35]) {
      this.local(x, -2.4 * Math.sign(this.speed || 1));
      rutAt(spot.u, spot.v);
      if (Math.abs(this.speed) > 3) debris('dirt', spot.u, groundAt(spot.u, spot.v) + 0.15, spot.v, 2, 0.6, -Math.sin(this.yaw), -Math.cos(this.yaw));
    }
  }

  update(dt) {
    this.sync();
    this.recoil *= Math.exp(-dt * 5.5);
    this.rock *= Math.exp(-dt * 3.2);
    this.heat = Math.max(0, this.heat - dt * (this.hot ? 0.42 : 0.3));
    if (this.hot && this.heat < 0.12) this.hot = false;
    if (this.dead) return;
    if (field.time - this.lastHurt > 9 && this.hp < TANK.hp * 0.6 && this.used) this.hp += 22 * dt;
    if (this.crew() || this.guide) this.bots(dt);
    else if (Math.abs(this.speed) + Math.abs(this.spin) > 0.01) this.drive(dt, 0, 0);
    this.hold();
    this.muster();
    this.threat();
  }

  view(me, zoom) {
    const c = Math.cos(me.pitch);
    const du = Math.sin(me.yaw) * c;
    const dy = Math.sin(me.pitch);
    const dv = Math.cos(me.yaw) * c;
    const e = this.eye;
    if (me.seat.id === 'mg') {
      this.hatch();
      e.u = spot.u - Math.sin(me.yaw) * 0.12;
      e.v = spot.v - Math.cos(me.yaw) * 0.12;
      e.y = this.y + TANK.top + 0.72;
    } else {
      const reach = 9.6 * (1 - zoom) + 0.4;
      const oy = this.y + 2.9 + (me.seat.id === 'driver' ? 0.5 : 0.35);
      nav.skip = this;
      const d = zoom > 0.92 ? 0 : castRay(this.u, oy, this.v, -du, -dy * 0.8 + 0.12, -dv, reach);
      nav.skip = null;
      const k = zoom > 0.92 ? 0 : Math.max(0.6, d - 0.4);
      e.u = this.u - du * k;
      e.y = Math.max(oy + (-dy * 0.8 + 0.12) * k, groundAt(this.u - du * k, this.v - dv * k) + 0.6);
      e.v = this.v - dv * k;
    }
    nav.skip = this;
    const far = castRay(e.u, e.y, e.v, du, dy, dv, 420);
    nav.skip = null;
    this.aim.u = e.u + du * far;
    this.aim.y = e.y + dy * far;
    this.aim.v = e.v + dv * far;
    return e;
  }
}

export function parkTank() {
  if (battle.map.arena) {
    field.tank = null;
    nav.movers = [];
    return;
  }
  field.tank = new Tank(battle.parking);
}

export function firstSeat(tank) {
  const [driver, gunner] = tank.seats;
  if (tank.guide) return gunner;
  return !driver.who ? driver : !gunner.who ? gunner : driver;
}

export function tankNear(me) {
  const tank = field.tank;
  if (!tank || tank.dead || me.seat || !me.alive) return null;
  if (tank.held(me.team) || (tank.guide && me.team !== tank.side)) return null;
  return Math.hypot(tank.u - me.u, tank.v - me.v) < TANK.reach ? tank : null;
}

const sent = {};

function pulse(what, a, b) {
  const last = sent[what] || (sent[what] = { at: -1, a: 0, b: 0 });
  const now = performance.now() / 1000;
  if (now - last.at < SEND_GAP || (last.a === a && last.b === b && now - last.at < 0.5)) return;
  Object.assign(last, { at: now, a, b });
  ask(what, a, b);
}

export function rideTank(dt, keys, input, press, kit) {
  const me = field.me;
  const tank = field.tank;
  const place = me.seat;
  if (press.use) {
    if (net.role === 'client') ask('out');
    else tank.exit(me);
    kit.readyAt = field.time + 0.5;
    return;
  }
  if (press.slot >= 0 && press.slot < 3 && tank.seats[press.slot] !== place && !(tank.guide && press.slot === 0)) {
    tank.enter(me, tank.seats[press.slot]);
    return;
  }
  kit.speed = 0;
  kit.air = 0;
  kit.sprint = 0;
  kit.fired = false;
  const zoom = input.zoom && place.id !== 'driver';
  kit.aim += ((zoom ? 1 : 0) - kit.aim) * (1 - Math.exp(-dt * 13));
  me.pitch = clamp(me.pitch, -0.6, 0.62);
  if (place.id === 'driver') {
    const gas = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
    const turn = (keys.KeyA ? 1 : 0) - (keys.KeyD ? 1 : 0);
    if (Math.abs(kit.lookX) + Math.abs(kit.lookY) > 0.0005) tank.lookedAt = field.time;
    const before = tank.yaw;
    if (net.role === 'client') pulse('drive', gas, turn * (gas < 0 ? -1 : 1));
    else tank.drive(dt, gas, turn * (gas < 0 ? -1 : 1));
    if (net.role !== 'client') me.yaw += tank.yaw - before;
    if (field.time - (tank.lookedAt || 0) > 2 && Math.abs(tank.speed) > 1) me.yaw += clamp(gap(tank.yaw, me.yaw), -0.8 * dt, 0.8 * dt);
  } else if (place.id === 'gunner') {
    tank.local(0, TANK.ring);
    const du = tank.aim.u - spot.u;
    const dv = tank.aim.v - spot.v;
    const yaw = Math.atan2(du, dv);
    const pitch = Math.atan2(tank.aim.y - (tank.y + TANK.pivot.y), Math.hypot(du, dv));
    tank.turn(dt, yaw, pitch);
    if (net.role === 'client') pulse('aim', mm(yaw), mm(pitch));
    if (press.fire && net.role === 'client' && field.time >= tank.readyAt) {
      tank.readyAt = field.time + TANK.reload;
      ask('cannon');
    } else if (press.fire && net.role !== 'client') tank.cannon(me);
  } else {
    tank.hatch();
    const du = tank.aim.u - spot.u;
    const dv = tank.aim.v - spot.v;
    tank.mgYaw = Math.atan2(du, dv);
    tank.mgPitch = clamp(Math.atan2(tank.aim.y - (tank.y + TANK.top + 0.34), Math.hypot(du, dv)), -0.5, 0.7);
    if (net.role === 'client') pulse('aim', mm(tank.mgYaw), mm(tank.mgPitch));
    if (input.firing && tank.rattle(me, 24, 0.006)) {
      kit.riseP += 0.0022 * rand(0.7, 1.3);
      kit.riseY += 0.0022 * rand(-0.8, 0.8);
      kit.fireAt = field.time + 0.08;
    }
  }
  me.gun = 'lmg';
}

export function tankHint() {
  const tank = field.tank;
  const id = field.me.seat?.id;
  if (!tank || !id) return '';
  if (tank.stuckFor > 0.7) return 'Stuck! Drive back with S';
  if (id === 'driver') return tank.seats[1].who ? '' : 'A gunner is coming';
  if (id === 'gunner') return field.time < tank.readyAt ? 'Loading' : '';
  return tank.hot ? 'Too hot, wait' : '';
}

export function tankPrompt(me) {
  return tankNear(me) ? 'F to get in the tank' : '';
}

