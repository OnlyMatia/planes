'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { base } from './base.js';
import { game } from './game.js';
import { FLASH, ParticlePool, particleScene, PUFF, SPARK } from './particles.js';

const CAPACITY = 2600;
const FIRES = { hangar: [26, 2.6, 9], fuel: [30, 3.6, 5], radar: [6, 1.2, 4], gun: [4, 0.9, 1], sam: [7, 1.2, 1.5], bunker: [26, 4.4, 2], tower: [9, 1.8, 9], igloo: [12, 2, 3], barracks: [18, 1.5, 4], workshop: [20, 1.8, 5], tanker: [2, 1, 1] };
const BURN_TIME = 150;
const RATE = 2.1;
const WIND_X = 5.2;
const WIND_Z = 2.4;

const particle = { position: new THREE.Vector3(), velocity: new THREE.Vector3(), drag: 0.4, gravity: 1, life: 6, size: 2, grow: 12, kind: PUFF, heat: 0, cool: 1, shade: 0.1, opacity: 0.8, delay: 0, near: 20 };

const rand = (a, b) => a + Math.random() * (b - a);

function emitFire(pool, s, spec, age, far) {
  const [spread, size, height] = spec;
  const strength = Math.max(0.25, 1 - age / BURN_TIME);
  const a = Math.random() * Math.PI * 2;
  const r = Math.sqrt(Math.random()) * spread * 0.5;
  const x = s.x + Math.cos(a) * r;
  const z = s.z + Math.sin(a) * r;
  if (!far) {
    particle.kind = PUFF;
    particle.position.set(x, s.y + rand(0, height * 0.6), z);
    particle.velocity.set(rand(-1, 1) + WIND_X * 0.2, rand(3, 7), rand(-1, 1));
    particle.drag = 1.1;
    particle.gravity = 4;
    particle.life = rand(0.9, 1.7);
    particle.size = size * rand(0.7, 1.2) * strength;
    particle.grow = size * rand(1.4, 2.3) * strength;
    particle.heat = rand(1.2, 1.75);
    particle.cool = rand(0.9, 1.6);
    particle.shade = 0.08;
    particle.opacity = 0.85;
    particle.near = 12;
    pool.emit(particle);
  }
  particle.kind = PUFF;
  particle.position.set(x, s.y + height * 0.5 + rand(1, 4), z);
  particle.velocity.set(WIND_X + rand(-1.5, 1.5), rand(9, 14) * (0.6 + 0.4 * strength), WIND_Z + rand(-1.5, 1.5));
  particle.drag = 0.16;
  particle.gravity = 0.4;
  particle.life = rand(9, 14) * (0.6 + 0.4 * strength);
  particle.size = size * rand(1.4, 2.2);
  particle.grow = size * rand(9, 14) * (0.55 + 0.45 * strength);
  particle.heat = far ? 0.4 : 0.7;
  particle.cool = 2.2;
  particle.shade = rand(0.035, 0.085);
  particle.opacity = rand(0.62, 0.86) * (0.5 + 0.5 * strength);
  particle.near = 30;
  pool.emit(particle);
}

function emitBlast(pool, b) {
  const s = b.size;
  const fire = Math.round(10 + s * 2);
  const smoke = Math.round(9 + s * 2);
  for (let i = 0; i < fire + smoke; i++) {
    const hot = i < fire;
    const a = Math.random() * Math.PI * 2;
    const up = Math.random();
    const flat = Math.sqrt(1 - up * up * 0.8);
    const v = (hot ? rand(5, 17) : rand(6, 13)) * Math.sqrt(s) * 1.5;
    particle.kind = PUFF;
    particle.position.set(b.x + Math.cos(a) * rand(0, 2.4) * s, b.y + rand(-0.4, 1.4) * s, b.z + Math.sin(a) * rand(0, 2.4) * s);
    particle.velocity.set(Math.cos(a) * flat * v + WIND_X * 0.3, up * v * 1.5 + 2, Math.sin(a) * flat * v + WIND_Z * 0.3);
    particle.drag = hot ? 1.5 : 1;
    particle.gravity = hot ? 7 : 3.6;
    particle.life = (hot ? rand(1.5, 2.7) : rand(5, 9)) * (0.75 + 0.08 * s);
    particle.size = rand(1.6, 3) * s;
    particle.grow = (hot ? rand(6, 10) : rand(9, 15)) * s;
    particle.heat = hot ? rand(1.4, 2.1) : 0.9;
    particle.cool = hot ? rand(0.85, 1.4) : 2.4;
    particle.shade = hot ? 0.06 : rand(0.045, 0.13);
    particle.opacity = 0.86;
    particle.delay = hot ? 0 : rand(0, 0.35);
    particle.near = 14;
    pool.emit(particle);
  }
  particle.delay = 0;
}

function finaleBlast(pool, at) {
  particle.position.copy(at);
  particle.velocity.set(0, 0, 0);
  particle.kind = FLASH;
  particle.drag = 0;
  particle.gravity = 0;
  particle.life = 0.9;
  particle.size = 240;
  particle.grow = 520;
  particle.heat = 34;
  particle.cool = 4.5;
  particle.near = 6;
  pool.emit(particle);
  for (let i = 0; i < 150; i++) {
    const a = (i / 150) * Math.PI * 2 + rand(-0.03, 0.03);
    const v = rand(120, 190);
    particle.kind = PUFF;
    particle.position.set(at.x + Math.cos(a) * 22, at.y - 8 + rand(-3, 5), at.z + Math.sin(a) * 22);
    particle.velocity.set(Math.cos(a) * v, rand(2, 16), Math.sin(a) * v);
    particle.drag = 0.72;
    particle.gravity = 0.8;
    particle.life = rand(5, 9);
    particle.size = rand(8, 14);
    particle.grow = rand(34, 58);
    particle.heat = 0.5;
    particle.cool = 5;
    particle.shade = rand(0.12, 0.2);
    particle.opacity = 0.6;
    particle.near = 30;
    pool.emit(particle);
  }
  for (let i = 0; i < 190; i++) {
    const h = i / 190;
    const a = Math.random() * Math.PI * 2;
    const cap = h > 0.55;
    const r = cap ? rand(6, 34) : rand(2, 16);
    particle.position.set(at.x + Math.cos(a) * r, at.y + rand(-4, 10), at.z + Math.sin(a) * r);
    particle.velocity.set(Math.cos(a) * (cap ? rand(14, 34) : rand(2, 8)) + WIND_X, cap ? rand(62, 92) : rand(20, 74), Math.sin(a) * (cap ? rand(14, 34) : rand(2, 8)) + WIND_Z);
    particle.kind = PUFF;
    particle.drag = 0.34;
    particle.gravity = 2.4;
    particle.life = rand(11, 19);
    particle.size = rand(12, 22);
    particle.grow = cap ? rand(58, 92) : rand(34, 58);
    particle.heat = rand(1.3, 2.2);
    particle.cool = rand(0.42, 0.75);
    particle.shade = rand(0.07, 0.2);
    particle.opacity = 0.88;
    particle.delay = cap ? 0 : rand(0, 1.6);
    particle.near = 40;
    pool.emit(particle);
  }
  particle.delay = 0;
  for (let i = 0; i < 130; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = rand(50, 150);
    particle.kind = SPARK;
    particle.position.copy(at);
    particle.velocity.set(Math.cos(a) * v, rand(50, 170), Math.sin(a) * v);
    particle.drag = 0.25;
    particle.gravity = -16;
    particle.life = rand(3, 7);
    particle.size = rand(0.7, 1.7);
    particle.grow = 1;
    particle.heat = rand(1.4, 2.1);
    particle.cool = 0.22;
    particle.opacity = 1;
    pool.emit(particle);
  }
}

export default function BaseFire() {
  const pool = useMemo(() => new ParticlePool(CAPACITY, 0), []);
  const clock = useRef({ next: new Map(), blast: 0, serial: 0 });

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
    if (dt <= 0 || !base.ready) return;
    const c = clock.current;
    if (c.serial !== base.serial) {
      c.serial = base.serial;
      c.blast = 0;
      c.next.clear();
    }
    for (const b of base.blasts) emitBlast(pool, b);
    base.blasts.length = 0;
    const t = game.time;
    if (base.finaleAt && c.blast !== base.finaleAt) {
      c.blast = base.finaleAt;
      finaleBlast(pool, base.bunkerTop);
    }
    let burning = 0;
    for (const s of base.structures) if (s.wreck && FIRES[s.kind || s.type]) burning += 1;
    if (!burning) return;
    const pace = Math.max(1, burning / 11);
    for (const s of base.structures) {
      const spec = FIRES[s.kind || s.type];
      if (!s.wreck || !spec) continue;
      const age = t - s.wreckAt;
      if (age < 0 || t < (c.next.get(s.index) || 0)) continue;
      const d = camera.position.distanceTo(particle.position.set(s.x, s.y, s.z));
      if (d > 14000) continue;
      const far = d > 2600;
      c.next.set(s.index, t + ((far ? 1.5 : 1) * pace * rand(0.8, 1.2)) / (RATE * Math.min(1.6, 0.7 + spec[1] * 0.3)));
      emitFire(pool, s, spec, age, far);
    }
  });

  return null;
}
