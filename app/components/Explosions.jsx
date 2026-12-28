'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { explosions, SPARK_LIMIT } from './explosions.js';
import { game } from './game.js';
import { FLASH, motionGLSL, ParticlePool, particleScene, particleTravel, particleUniforms, PUFF, SPARK } from './particles.js';
import { flashes } from './storm.js';

const PARTICLES = 2600;
const DEBRIS = 160;
const DEBRIS_STRIDE = 16;
const TRAIL_PUFFS = 9;

const debrisVertex = `
attribute vec4 iA;
attribute vec4 iB;
attribute vec4 iC;
attribute vec4 iD;
uniform float time;
varying vec3 vNormalW;
varying float vHeat;
varying float vShade;

${motionGLSL}

mat3 axisRotation(vec3 a, float t) {
  float c = cos(t);
  float s = sin(t);
  vec3 k = a * (1.0 - c);
  return mat3(
    a.x * k.x + c, a.y * k.x + a.z * s, a.z * k.x - a.y * s,
    a.x * k.y - a.z * s, a.y * k.y + c, a.z * k.y + a.x * s,
    a.x * k.z + a.y * s, a.y * k.z - a.x * s, a.z * k.z + c
  );
}

void main() {
  float age = time - iA.w;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (age < 0.0 || age >= iC.x || iC.x <= 0.0) return;
  mat3 spin = axisRotation(normalize(iD.xyz), iC.w + age * iD.w);
  vec3 stretch = vec3(1.0, 0.28 + 0.4 * fract(iC.w * 3.7), 0.5 + 0.9 * fract(iC.w * 1.9));
  float shrink = 1.0 - smoothstep(0.75, 1.0, age / iC.x);
  vec3 world = iA.xyz + particleTravel(iB.xyz, iB.w, iC.z, age) + spin * (position * stretch) * iC.y * shrink;
  vNormalW = spin * normalize(normal / stretch);
  vHeat = exp(-age * 1.7);
  vShade = 0.05 + 0.16 * fract(iC.w * 5.3);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const debrisFragment = `
uniform vec3 lightDir;
uniform vec3 lightColor;
uniform vec3 ambientUp;
uniform vec3 ambientDown;
varying vec3 vNormalW;
varying float vHeat;
varying float vShade;

void main() {
  vec3 n = normalize(vNormalW);
  vec3 light = lightColor * max(dot(n, lightDir), 0.0) * 0.318 + mix(ambientDown, ambientUp, n.y * 0.5 + 0.5);
  vec3 glow = vec3(3.6, 0.75, 0.08) * vHeat * vHeat;
  gl_FragColor = vec4(vShade * light + glow, 1.0);
}`;

class DebrisPool {
  constructor(time) {
    this.cursor = 0;
    this.time = time;
    const base = new THREE.IcosahedronGeometry(1, 0);
    this.geometry = new THREE.InstancedBufferGeometry();
    this.geometry.setAttribute('position', base.attributes.position);
    this.geometry.setAttribute('normal', base.attributes.normal);
    this.geometry.instanceCount = DEBRIS;
    this.data = new Float32Array(DEBRIS * DEBRIS_STRIDE);
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, DEBRIS_STRIDE, 1);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    ['iA', 'iB', 'iC', 'iD'].forEach((name, i) => this.geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    this.material = new THREE.ShaderMaterial({
      vertexShader: debrisVertex,
      fragmentShader: debrisFragment,
      uniforms: {
        time,
        lightDir: particleUniforms.lightDir,
        lightColor: particleUniforms.lightColor,
        ambientUp: particleUniforms.ambientUp,
        ambientDown: particleUniforms.ambientDown,
      },
    });
  }

  emit(position, velocity, drag, gravity, life, size) {
    const k = this.cursor * DEBRIS_STRIDE;
    this.cursor = (this.cursor + 1) % DEBRIS;
    const d = this.data;
    position.toArray(d, k);
    d[k + 3] = this.time.value;
    velocity.toArray(d, k + 4);
    d[k + 7] = drag;
    d[k + 8] = life;
    d[k + 9] = size;
    d[k + 10] = gravity;
    d[k + 11] = Math.random() * 6.28;
    d[k + 12] = Math.random() - 0.5;
    d[k + 13] = Math.random() - 0.5;
    d[k + 14] = Math.random() - 0.5;
    d[k + 15] = 4 + Math.random() * 14;
    this.buffer.addUpdateRange(k, DEBRIS_STRIDE);
    this.buffer.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}

const drift = new THREE.Vector3();
const dir = new THREE.Vector3();
const point = new THREE.Vector3();
const chunk = new THREE.Vector3();
const particle = {
  position: new THREE.Vector3(),
  velocity: new THREE.Vector3(),
  drag: 0,
  gravity: 0,
  life: 1,
  size: 1,
  grow: 1,
  kind: PUFF,
  heat: 0,
  cool: 1,
  shade: 0.3,
  opacity: 1,
  delay: 0,
};

const rand = (a, b) => a + Math.random() * (b - a);

function put(pool, patch) {
  particle.delay = 0;
  particle.gravity = 0;
  particle.shade = 0.3;
  particle.opacity = 1;
  Object.assign(particle, patch);
  pool.emit(particle);
}

function findDrift(position) {
  drift.set(0, 0, 0);
  for (const e of game.enemies) {
    if (e.position.distanceToSquared(position) > 4) continue;
    drift.copy(e.velocity).multiplyScalar(0.45);
    return;
  }
  if (game.player.position.distanceToSquared(position) < 4) drift.copy(game.player.velocity).multiplyScalar(0.45);
}

function emitSparks(pool, origin, count, speed, size, life, weight) {
  for (let i = 0; i < count; i++) {
    dir.randomDirection();
    particle.position.copy(origin);
    particle.velocity.copy(dir).multiplyScalar(speed * rand(0.35, 1)).add(drift);
    put(pool, { kind: SPARK, drag: 1.6, gravity: weight, life: life * rand(0.5, 1), size: size * rand(0.6, 1.2), grow: size, heat: rand(1.1, 1.6), cool: 1.5 / life });
  }
}

function emitHit(pool, ex) {
  drift.set(0, 0, 0);
  const s = ex.size / 0.25;
  emitSparks(pool, ex.position, 9, 60 * s, 0.09 * s, 0.45, -12);
  particle.position.copy(ex.position);
  particle.velocity.set(0, 0, 0);
  put(pool, { kind: FLASH, drag: 0, life: 0.12, size: 2.2 * s, grow: 2.6 * s, heat: 7, cool: 10 });
}

function emitExplosion(pool, debris, ex, space) {
  const s = ex.size;
  const origin = ex.position;
  const amount = THREE.MathUtils.clamp(0.45 + s * 0.55, 0.6, 1.5);
  const gravity = space ? 0 : -14;
  findDrift(origin);

  const foot = game.mode === 'ground';
  const small = foot ? 0.3 : 1;
  particle.position.copy(origin);
  particle.velocity.copy(drift);
  if (foot) put(pool, { kind: FLASH, drag: 1, life: 0.11, size: 5 * s, grow: 9 * s, heat: 6, cool: 14 });
  else put(pool, { kind: FLASH, drag: 1, life: 0.32, size: 26 * s, grow: 44 * s, heat: 26, cool: 9 });

  const smoke = Math.round((foot ? 15 : 22) * amount);
  for (let i = 0; i < smoke; i++) {
    dir.randomDirection();
    particle.position.copy(origin).addScaledVector(dir, rand(1, 4) * s);
    particle.velocity.copy(dir).multiplyScalar(rand(7, 24) * s).add(drift);
    put(pool, {
      kind: PUFF,
      drag: 1.9,
      gravity: space ? 0 : rand(1, 3.5),
      life: rand(3.6, 5.4) * (foot ? 0.5 : 1),
      size: rand(2.5, 4) * s,
      grow: rand(11, 18) * s * (foot ? 0.62 : 1),
      heat: foot ? 0.2 : 0.75,
      cool: foot ? 6 : 2.4,
      shade: rand(0.2, 0.42),
      opacity: foot ? 0.62 : 0.92,
      delay: rand(0, 0.12),
    });
  }

  const fire = Math.round((foot ? 17 : 26) * amount);
  for (let i = 0; i < fire; i++) {
    dir.randomDirection();
    const speed = rand(0.15, 1);
    particle.position.copy(origin).addScaledVector(dir, rand(0, 2) * s);
    particle.velocity.copy(dir).multiplyScalar(speed * 38 * s).add(drift);
    put(pool, {
      kind: PUFF,
      drag: 3.4,
      gravity: space ? 0 : rand(3, 8),
      life: rand(0.9, 1.9) * (foot ? 0.55 : 1),
      size: rand(1.6, 3) * s,
      grow: rand(7, 12) * s * (foot ? 0.6 : 1),
      heat: rand(1.5, 2.1) * (foot ? 0.8 : 1),
      cool: rand(1.7, 2.6) * (foot ? 2.6 : 1),
      shade: 0.12,
      opacity: 0.9,
    });
  }

  emitSparks(pool, origin, Math.round(34 * amount), 105 * Math.sqrt(s), 0.16 * Math.sqrt(s) * small, 1.5, gravity);

  const pieces = Math.round(9 * amount);
  for (let i = 0; i < pieces; i++) {
    dir.randomDirection();
    chunk.copy(dir).multiplyScalar(rand(22, 62) * Math.sqrt(s)).add(drift);
    const life = rand(2.4, 4);
    debris.emit(origin, chunk, 0.35, gravity, life, rand(0.3, 0.95) * Math.sqrt(s) * small);
    if (i % 3 === 2) continue;
    for (let j = 0; j < TRAIL_PUFFS; j++) {
      const at = 0.05 + (j / TRAIL_PUFFS) * 1.1;
      particleTravel(chunk, 0.35, gravity, at, point);
      particle.position.copy(origin).add(point);
      particle.velocity.copy(chunk).multiplyScalar(0.06);
      put(pool, {
        kind: PUFF,
        drag: 2,
        gravity: space ? 0 : 1,
        life: rand(1.1, 1.9),
        size: 0.5 * Math.sqrt(s),
        grow: rand(1.7, 2.8) * Math.sqrt(s),
        heat: 1.25 * (1 - j / TRAIL_PUFFS),
        cool: 4,
        shade: 0.18,
        opacity: 0.55 * (1 - (0.6 * j) / TRAIL_PUFFS),
        delay: at,
      });
    }
  }
}

export default function Explosions() {
  const light = useRef(null);
  const pool = useMemo(() => new ParticlePool(PARTICLES, 1), []);
  const debris = useMemo(() => new DebrisPool(pool.time0), [pool]);

  useEffect(() => {
    particleScene.add(pool.mesh);
    return () => {
      particleScene.remove(pool.mesh);
      pool.dispose();
      debris.dispose();
    };
  }, [pool, debris]);

  useFrame((_, delta) => {
    const dt = game.paused ? 0 : Math.min(delta, 0.05);
    pool.update(dt);
    for (const ex of explosions) {
      if (!ex.active) {
        ex.fresh = false;
        continue;
      }
      if (ex.fresh) {
        ex.fresh = false;
        if (ex.size < SPARK_LIMIT) emitHit(pool, ex);
        else emitExplosion(pool, debris, ex, game.mode === 'fleet');
        pool.mesh.visible = true;
      }
      ex.age += dt;
      if (ex.age >= ex.duration) ex.active = false;
    }
    const flash = flashes[2];
    flash.intensity *= Math.exp(-dt * (game.mode === 'ground' ? 11 : 4));
    if (light.current) {
      light.current.position.copy(flash.position);
      light.current.intensity = flash.intensity * (game.mode === 'ground' ? 0.35 : 6);
    }
  });

  return (
    <>
      <mesh geometry={debris.geometry} material={debris.material} frustumCulled={false} />
      <pointLight ref={light} color="#ff8a3a" intensity={0} distance={500} decay={0} />
    </>
  );
}
