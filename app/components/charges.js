import * as THREE from 'three';
import { damageTarget, game } from './game.js';
import { playShock } from './sfx.js';
import { flashes } from './storm.js';

export const CHARGE_SLOTS = 8;
export const CHARGE_FUSE = 1.3;
export const CHARGE_RADIUS = 150;
export const BLAST_DURATION = 0.9;
export const CHARGE_COOLDOWN = 3.5;
const BLAST_COLOR = new THREE.Color(0.55, 0.75, 1.0);

export const charges = Array.from({ length: CHARGE_SLOTS }, () => ({
  active: false,
  state: 'falling',
  timer: 0,
  age: 0,
  owner: -1,
  team: 0,
  position: new THREE.Vector3(),
  velocity: new THREE.Vector3(),
}));

export function dropCharge(position, velocity, owner, team = owner === -1 ? 0 : 100 + owner) {
  const c = charges.find((x) => !x.active) || charges[0];
  c.active = true;
  c.state = 'falling';
  c.timer = CHARGE_FUSE;
  c.age = 0;
  c.owner = owner;
  c.team = team;
  c.position.copy(position);
  c.velocity.copy(velocity).multiplyScalar(0.25);
  c.velocity.y -= 6;
}

function detonate(c) {
  c.state = 'blast';
  c.age = 0;
  const apply = (target, base, scale) => {
    const d = target.position.distanceTo(c.position);
    if (d < CHARGE_RADIUS) damageTarget(target, base + scale * (1 - d / CHARGE_RADIUS), c.owner, target.position);
  };
  for (const e of game.enemies) if (e.alive && e.team !== c.team && e.id !== c.owner) apply(e, 0.25, 0.85);
  for (const t of game.turrets) if (t.alive && t.team !== c.team) apply(t, 0.3, 0.9);
  const p = game.player;
  if (!p.dead && p.team !== c.team) apply(p, 0.18, 0.6);
  const flash = flashes[2];
  flash.position.copy(c.position);
  flash.color.copy(BLAST_COLOR);
  flash.intensity = 3;
  playShock(c.position);
}

export function updateCharges(dt) {
  if (dt <= 0) return;
  for (const c of charges) {
    if (!c.active) continue;
    if (c.state === 'falling') {
      c.velocity.y -= 4 * dt;
      c.position.addScaledVector(c.velocity, dt);
      c.timer -= dt;
      c.age += dt;
      if (c.timer <= 0) detonate(c);
    } else {
      c.age += dt;
      if (c.age >= BLAST_DURATION) c.active = false;
    }
  }
}
