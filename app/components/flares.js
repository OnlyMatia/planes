import * as THREE from 'three';
import { air, netId, puppet, tellAir } from './airState.js';
import { hasFlares, takeFlares } from './arsenal.js';
import { game } from './game.js';
import { playFlare } from './sfx.js';

export const FLARE_SLOTS = 200;
export const FLARE_LIFE = 3.5;
export const FLARES_PER_SALVO = 8;
export const SMOKE_SLOTS = 6144;
const SALVO_SLOTS = 28;
const SALVO_TIME = 0.6;
const FLARE_DRAG = 0.28;
const FLARE_GRAVITY = 9.8;
const FLARE_SMOKE_INTERVAL = 0.05;

export const flares = Array.from({ length: FLARE_SLOTS }, () => ({
  active: false,
  age: 0,
  life: FLARE_LIFE,
  salvo: 0,
  serial: 0,
  seed: 0,
  tier: 0,
  smokeTimer: 0,
  position: new THREE.Vector3(),
  velocity: new THREE.Vector3(),
  smokeFrom: new THREE.Vector3(),
}));

const salvos = Array.from({ length: SALVO_SLOTS }, () => ({ id: 0, owner: null, startedAt: -100, remaining: 0, total: FLARES_PER_SALVO, tier: 0, life: 1, nextAt: 0 }));

export const smoke = {
  head: 0,
  pending: 0,
  until: -1000,
  origin: new Float32Array(SMOKE_SLOTS * 4),
  span: new Float32Array(SMOKE_SLOTS * 4),
  drift: new Float32Array(SMOKE_SLOTS * 4),
  shape: new Float32Array(SMOKE_SLOTS * 4),
};
for (let i = 0; i < SMOKE_SLOTS; i++) smoke.origin[i * 4 + 3] = -1000;

let salvoCounter = 0;
let flareCursor = 0;
let serialCounter = 0;

const right = new THREE.Vector3();
const up = new THREE.Vector3();
const back = new THREE.Vector3();

function rand(min, max) {
  return min + Math.random() * (max - min);
}

export function emitSmoke(from, to, velocity, inherit, life, startRadius, endRadius, opacity, heat) {
  const i = smoke.head * 4;
  const { origin, span, drift, shape } = smoke;
  origin[i] = (from.x + to.x) * 0.5;
  origin[i + 1] = (from.y + to.y) * 0.5;
  origin[i + 2] = (from.z + to.z) * 0.5;
  origin[i + 3] = game.time;
  span[i] = (to.x - from.x) * 0.5;
  span[i + 1] = (to.y - from.y) * 0.5;
  span[i + 2] = (to.z - from.z) * 0.5;
  span[i + 3] = life;
  drift[i] = velocity.x * inherit + rand(-1.2, 1.2);
  drift[i + 1] = velocity.y * inherit + rand(-1.2, 1.2);
  drift[i + 2] = velocity.z * inherit + rand(-1.2, 1.2);
  drift[i + 3] = Math.random();
  shape[i] = startRadius;
  shape[i + 1] = endRadius * rand(0.8, 1.2);
  shape[i + 2] = opacity;
  shape[i + 3] = heat;
  smoke.until = Math.max(smoke.until, game.time + life);
  smoke.head = (smoke.head + 1) % SMOKE_SLOTS;
  smoke.pending = Math.min(SMOKE_SLOTS, smoke.pending + 1);
}

function launch(salvo) {
  const owner = salvo.owner;
  const index = salvo.total - salvo.remaining;
  const side = index % 2 === 0 ? 1 : -1;
  const f = flares[flareCursor];
  flareCursor = (flareCursor + 1) % FLARE_SLOTS;
  const frame = owner.hitQuat || owner.quaternion;
  right.set(-1, 0, 0).applyQuaternion(frame);
  up.set(0, 1, 0).applyQuaternion(frame);
  back.set(0, 0, -1).applyQuaternion(frame);
  serialCounter += 1;
  f.active = true;
  f.age = 0;
  f.life = FLARE_LIFE * rand(0.88, 1.08) * salvo.life;
  f.tier = salvo.tier;
  f.salvo = salvo.id;
  f.serial = serialCounter;
  f.seed = Math.random() * 100;
  f.smokeTimer = 0;
  const reach = Math.min(owner.hitRadius, 14);
  f.position
    .copy(owner.position)
    .addScaledVector(up, -0.25 * reach)
    .addScaledVector(back, 0.5 * reach)
    .addScaledVector(right, side * 0.25 * reach);
  f.velocity
    .copy(owner.velocity)
    .addScaledVector(right, side * rand(14, 30))
    .addScaledVector(up, -rand(5, 15))
    .addScaledVector(back, rand(2, 8));
  f.smokeFrom.copy(f.position);
  salvo.remaining -= 1;
  salvo.nextAt += SALVO_TIME / Math.max(1, salvo.total - 1);
}

export function flaresReady(owner) {
  return hasFlares(owner);
}

export function deployFlares(owner) {
  if (!owner || !owner.alive || owner.dead || !owner.ammo || (puppet(owner) && !air.applying) || !takeFlares(owner)) return false;
  tellAir('flare', netId(owner.id));
  const t = game.time;
  let salvo = salvos[0];
  for (const s of salvos) if (s.startedAt < salvo.startedAt) salvo = s;
  salvoCounter += 1;
  salvo.id = salvoCounter;
  salvo.owner = owner;
  salvo.startedAt = t;
  const kit = owner.fit ? owner.fit.flares : null;
  salvo.total = (kit && kit.perSalvo) || FLARES_PER_SALVO;
  salvo.tier = (kit && kit.tier) || 0;
  salvo.life = (kit && kit.life) || 1;
  salvo.remaining = salvo.total;
  salvo.nextAt = t;
  launch(salvo);
  playFlare(owner.kind === 'player' ? null : owner.position);
  return true;
}

export function activeSalvo(owner) {
  let id = 0;
  for (const s of salvos) if (s.owner === owner && s.id > id && game.time - s.startedAt < FLARE_LIFE) id = s.id;
  return id;
}

export function nearestFlare(salvoId, position) {
  let best = null;
  let bestD = Infinity;
  for (const f of flares) {
    if (!f.active || f.salvo !== salvoId || f.age > f.life * 0.85) continue;
    const d = f.position.distanceToSquared(position);
    if (d < bestD) {
      bestD = d;
      best = f;
    }
  }
  return best;
}

export function updateFlares(dt) {
  if (dt <= 0) return;
  const t = game.time;
  const space = game.mode === 'fleet';
  for (const s of salvos) {
    if (!s.remaining) continue;
    if (!s.owner.alive) {
      s.remaining = 0;
      continue;
    }
    while (s.remaining > 0 && t >= s.nextAt) launch(s);
  }
  const drag = Math.exp(-FLARE_DRAG * dt);
  for (const f of flares) {
    if (!f.active) continue;
    f.age += dt;
    if (f.age >= f.life) {
      f.active = false;
      continue;
    }
    f.velocity.multiplyScalar(drag);
    if (!space) f.velocity.y -= FLARE_GRAVITY * dt;
    f.position.addScaledVector(f.velocity, dt);
    f.smokeTimer += dt;
    if (f.smokeTimer >= FLARE_SMOKE_INTERVAL) {
      f.smokeTimer %= FLARE_SMOKE_INTERVAL;
      const burn = 1 - (f.age / f.life) * 0.5;
      emitSmoke(f.smokeFrom, f.position, f.velocity, 0.12, space ? 1.3 : 2.3, 0.3, space ? 1.8 : 2.8, (space ? 0.2 : 0.5) * burn, 0.7);
      f.smokeFrom.copy(f.position);
    }
  }
}

export function clearFlares() {
  for (const f of flares) f.active = false;
  for (const s of salvos) {
    s.owner = null;
    s.remaining = 0;
    s.startedAt = -100;
  }
  for (let i = 0; i < SMOKE_SLOTS; i++) smoke.origin[i * 4 + 3] = -1000;
  smoke.pending = SMOKE_SLOTS;
  smoke.until = -1000;
}
