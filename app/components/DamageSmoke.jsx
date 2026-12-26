'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { game } from './game.js';
import { ParticlePool, particleScene, PUFF } from './particles.js';

const CAPACITY = 1600;
const ENEMY_LIMIT = 0.45;
const PLAYER_LIMIT = 0.35;
const MAX_STEPS = 6;

const source = new THREE.Vector3();
const particle = {
  position: new THREE.Vector3(),
  velocity: new THREE.Vector3(),
  drag: 1.4,
  gravity: 0,
  life: 2,
  size: 0.6,
  grow: 4,
  kind: PUFF,
  heat: 0,
  cool: 5,
  shade: 0.06,
  opacity: 0.6,
  delay: 0,
  near: 6,
};

function jitter(v, amount) {
  v.x += (Math.random() - 0.5) * amount;
  v.y += (Math.random() - 0.5) * amount;
  v.z += (Math.random() - 0.5) * amount;
}

function emitTrail(pool, trail, ship, quaternion, severity, side, scale, opacity, camera) {
  const own = ship.kind === 'player';
  source.set(side * 0.7 * scale, (own ? 0.95 : 0.35) * scale, -2.6 * scale).applyQuaternion(quaternion).add(ship.position);
  if (!trail.on || trail.last.distanceTo(source) > 120) {
    trail.on = true;
    trail.last.copy(source);
    trail.carry = 0;
    return;
  }
  const range = source.distanceTo(camera.position);
  const spacing = (own ? 1.5 : range > 1400 ? 9 : range > 600 ? 5 : 2.6) * Math.sqrt(scale);
  const moved = trail.last.distanceTo(source);
  const total = trail.carry + moved;
  const count = Math.min(MAX_STEPS, Math.floor(total / spacing));
  for (let i = 1; i <= count; i++) {
    const f = moved > 0 ? THREE.MathUtils.clamp((i * spacing - trail.carry) / moved, 0, 1) : 1;
    particle.position.lerpVectors(trail.last, source, f);
    jitter(particle.position, 0.5 * scale);
    particle.velocity.copy(ship.velocity).multiplyScalar(0.12);
    jitter(particle.velocity, 4 * scale);
    const burning = !own && severity > 0.5 && Math.random() < severity * 0.55;
    particle.gravity = game.mode === 'fleet' ? 0 : 1.6;
    particle.life = (1.5 + Math.random() * 1.3) * (0.7 + 0.5 * severity);
    particle.size = ((own ? 0.7 : 0.45) + Math.random() * 0.35) * scale;
    particle.grow = (2.4 + Math.random() * 2.2) * (0.7 + 0.6 * severity) * scale;
    particle.heat = burning ? 1.1 + Math.random() * 0.4 : 0;
    particle.shade = 0.045 + Math.random() * 0.05;
    particle.opacity = opacity * (0.45 + 0.55 * severity);
    particle.near = own ? 2.5 : 6;
    pool.emit(particle);
  }
  trail.carry = count === MAX_STEPS ? 0 : total - count * spacing;
  trail.last.copy(source);
}

export default function DamageSmoke() {
  const pool = useMemo(() => new ParticlePool(CAPACITY, 0), []);
  const trails = useRef(new Map());

  useEffect(() => {
    particleScene.add(pool.mesh);
    return () => {
      particleScene.remove(pool.mesh);
      pool.dispose();
    };
  }, [pool]);

  useFrame(({ camera }, delta) => {
    const dt = game.paused ? 0 : Math.min(delta, 0.05);
    pool.update(dt);
    if (dt <= 0) return;
    const track = (id) => {
      let t = trails.current.get(id);
      if (!t) {
        t = { on: false, last: new THREE.Vector3(), carry: 0 };
        trails.current.set(id, t);
      }
      return t;
    };
    const p = game.player;
    const own = track(-1);
    if (!p.dead && p.shield < PLAYER_LIMIT) {
      emitTrail(pool, own, p, p.hitQuat, 1 - p.shield / PLAYER_LIMIT, 1, 1, 0.62, camera);
    } else {
      own.on = false;
    }
    for (const e of game.enemies) {
      const t = track(e.id);
      if (e.alive && e.health < ENEMY_LIMIT) {
        emitTrail(pool, t, e, e.hitQuat, 1 - Math.max(e.health, 0) / ENEMY_LIMIT, e.id % 2 ? 1 : -1, e.role === 'heavy' ? 3 : 1, 0.72, camera);
      } else {
        t.on = false;
      }
    }
  });

  return null;
}
