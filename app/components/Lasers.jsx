'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { BEAM_SLOTS, beams, enemyBolts, LANCE_FADE, playerBolts, SLUG_SIZE, STREAK_LIFE, STREAK_SLOTS, streaks, updateBolts } from './bolts.js';
import { ARC_POINTS, ARC_SLOTS, arcs, ENERGY, FLASH_SLOTS, glows, SCORCH_LIFE, SCORCH_SLOTS, scorches, updateEnergyFx } from './energyFx.js';
import { wells } from './fields.js';
import { game } from './game.js';
import { particleScene, particleUniforms } from './particles.js';
import { skyGLSL } from './sky.js';

const STRIDE = 16;
const EXPOSURE = 0.017;

const vertexShader = `
attribute vec4 aHead;
attribute vec4 aDir;
attribute vec4 aLook;
attribute vec4 aTint;
uniform vec3 camPos;
uniform vec2 resolution;
uniform sampler2D cloudColorTex;
uniform sampler2D cloudInfoTex;
uniform float hasClouds;
varying vec2 vPlace;
varying vec4 vLook;
varying float vDepth;
varying float vCap;
varying vec4 vHaze;
varying vec4 vTint;
varying float vRun;

${skyGLSL}

void main() {
  vec3 head = (viewMatrix * vec4(aHead.xyz, 1.0)).xyz;
  vec3 tail = (viewMatrix * vec4(aHead.xyz - aDir.xyz * aHead.w, 1.0)).xyz;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  float near = -1.2;
  if (head.z > near && tail.z > near) return;
  if (head.z > near) head = mix(tail, head, (near - tail.z) / (head.z - tail.z));
  if (tail.z > near) tail = mix(head, tail, (near - head.z) / (tail.z - head.z));

  float along = position.x * 0.5 + 0.5;
  vec3 spine = mix(tail, head, along);
  float depth = max(-spine.z, 0.1);
  float pixel = depth / (projectionMatrix[1][1] * resolution.y * 0.5);
  float width = max(aDir.w, pixel * 2.3);
  float thin = clamp(aDir.w / width, 0.45, 1.0);
  vec2 run = head.xy / -head.z - tail.xy / -tail.z;
  float reach = length(run) * depth;
  vec2 ax = reach > 1e-4 ? normalize(run) : vec2(1.0, 0.0);
  vec2 across = vec2(-ax.y, ax.x);
  spine.xy += across * position.y * width + ax * position.x * width;
  gl_Position = projectionMatrix * vec4(spine, 1.0);

  vPlace = position.xy;
  vTint = aTint;
  vRun = along * length(head - tail);
  vCap = clamp(width / (reach * 0.5 + width), 0.0, 1.0);
  if (aTint.a > 0.75) vCap = clamp(aDir.w * 2.0 / max(aHead.w, 1.0), 0.0005, 1.0);
  vDepth = depth;
  vLook = vec4(aLook.x * thin, aLook.yzw);
  vHaze = vec4(0.0, 0.0, 0.0, 1.0);
  if (hasClouds > 0.5) {
    vec3 airT;
    vec3 world = aHead.xyz - aDir.xyz * aHead.w * (1.0 - along);
    vHaze.rgb = aerialPerspective(camPos, world, airT);
    vHaze.a = dot(airT, vec3(0.3333));
    vec4 clip = projectionMatrix * vec4(mix(tail, head, along), 1.0);
    vec2 uv = clamp(clip.xy / max(clip.w, 1e-3) * 0.5 + 0.5, vec2(0.0), vec2(1.0));
    float cloudDist = textureLod(cloudInfoTex, uv, 0.0).r;
    float veil = smoothstep(cloudDist * 0.85, cloudDist * 1.15, length(spine));
    vLook.x *= mix(1.0, textureLod(cloudColorTex, uv, 0.0).a, veil);
  }
}`;

const fragmentShader = `
uniform sampler2D depthTex;
uniform vec2 resolution;
uniform vec2 clipRange;
uniform vec3 core;
uniform vec3 edge;
uniform float power;
uniform float time;
varying vec2 vPlace;
varying vec4 vLook;
varying float vDepth;
varying float vCap;
varying vec4 vHaze;
varying vec4 vTint;
varying float vRun;

void main() {
  float depth = texture2D(depthTex, gl_FragCoord.xy / resolution).r;
  float sceneZ = clipRange.x * clipRange.y / max(clipRange.y - depth * (clipRange.y - clipRange.x), 1e-4);
  if (sceneZ < vDepth) discard;
  float over = max(abs(vPlace.x) - (1.0 - vCap), 0.0) / max(vCap, 1e-3);
  float bend = 0.0;
  if (vTint.a > 1.5) bend = 0.22 * sin(vRun * 0.09 - time * 24.0) * sin(vRun * 0.023 + time * 9.0);
  float r = length(vec2(over, vPlace.y + bend));
  if (r >= 1.0) discard;
  float along = vPlace.x * 0.5 + 0.5;
  float taper = mix(1.0, smoothstep(0.0, 1.0, along), vLook.z);
  float hot = smoothstep(0.52, 0.12, r);
  float glow = (1.0 - r) * (1.0 - r);
  float alpha = clamp(hot + glow * 0.55, 0.0, 1.0) * taper * vLook.x;
  if (alpha < 0.004) discard;
  vec3 warm = mix(edge, core, hot * (0.35 + 0.65 * taper));
  vec3 cold = mix(vec3(1.1, 2.6, 6.5), vec3(9.0, 10.5, 12.0), hot);
  vec3 color = mix(warm, cold, vLook.y);
  if (vTint.a > 0.0) {
    float flow = vTint.a > 0.75 ? 0.82 + 0.18 * sin(vRun * 0.31 - time * 74.0) * sin(vRun * 0.117 - time * 41.0 + 1.3) : 1.0;
    float top = max(vTint.r, max(vTint.g, vTint.b));
    color = mix(vTint.rgb * 1.9, vTint.rgb * 0.7 + vec3(top * 1.7), hot * (0.45 + 0.55 * taper)) * flow;
  }
  color *= power;
  gl_FragColor = vec4((color * vHaze.a + vHaze.rgb) * alpha, alpha);
}`;

const clock = { value: 0 };

function createTracers(capacity, core, edge) {
  const plane = new THREE.PlaneGeometry(2, 2);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = plane.index;
  geometry.setAttribute('position', plane.attributes.position);
  const data = new Float32Array(capacity * STRIDE);
  const buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE, 1).setUsage(THREE.DynamicDrawUsage);
  ['aHead', 'aDir', 'aLook', 'aTint'].forEach((name, i) => geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4)));
  geometry.instanceCount = 0;
  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: { ...particleUniforms, core: { value: core }, edge: { value: edge }, power: { value: 1 }, time: clock },
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  mesh.visible = false;
  return { mesh, geometry, material, buffer, data, count: 0 };
}

function put(set, position, direction, length, width, alpha, cold, taper, tint = null, flow = 0.5) {
  const k = set.count * STRIDE;
  const d = set.data;
  d[k] = position.x;
  d[k + 1] = position.y;
  d[k + 2] = position.z;
  d[k + 3] = length;
  d[k + 4] = direction.x;
  d[k + 5] = direction.y;
  d[k + 6] = direction.z;
  d[k + 7] = width;
  d[k + 8] = alpha;
  d[k + 9] = cold;
  d[k + 10] = taper;
  d[k + 12] = tint ? tint[0] : 0;
  d[k + 13] = tint ? tint[1] : 0;
  d[k + 14] = tint ? tint[2] : 0;
  d[k + 15] = tint ? flow : 0;
  set.count += 1;
}

const point = new THREE.Vector3();

function writeEnergyBolt(set, b, tint) {
  const fade = Math.min(1, b.life * 6);
  if (b.kind === 'plasma') {
    put(set, b.position, b.direction, Math.min(26, b.travel + 1), 1.05, fade * 0.7, 0, 1, tint);
    return;
  }
  const length = Math.min(46 * b.size, b.travel + 1);
  put(set, b.position, b.direction, length, (0.6 + b.travel * 0.0032) * b.size, fade * 0.55, 0, 0.9, tint);
  put(set, b.position, b.direction, length * 0.85, (0.22 + b.travel * 0.0009) * b.size, fade, 0, 0.6, tint);
}

function writeBolts(set, pool, side) {
  for (const b of pool) {
    if (!b.active) continue;
    const tint = ENERGY[b.kind] ? ENERGY[b.kind][side] : null;
    if (tint) writeEnergyBolt(set, b, tint);
    else {
      const slug = b.size >= SLUG_SIZE;
      const heavy = b.size > 1.5;
      const length = Math.min(b.speed * EXPOSURE * (0.75 + 0.25 * b.size), b.travel + 1);
      const width = (heavy ? 0.22 : 0.16) * b.size;
      put(set, b.position, b.direction, slug ? Math.min(46, b.travel + 1) : length, width, Math.min(1, b.life * 5), slug ? 0.75 : 0, 1);
    }
    if (!b.fresh) continue;
    b.fresh = false;
    point.copy(b.position).addScaledVector(b.direction, 1.4 * b.size - b.travel);
    put(set, point, b.direction, 1.3 * b.size, (tint ? 0.34 : 0.26) * b.size, 0.8, b.size >= SLUG_SIZE ? 0.7 : 0, 0.8, tint);
  }
}

function writeBeams(own, foe) {
  const t = clock.value;
  for (const b of beams) {
    if (!b.active) continue;
    const set = b.hostile ? foe : own;
    const side = b.hostile ? 'foe' : 'own';
    if (!b.lance) {
      const length = b.from.distanceTo(b.to);
      const jitter = 0.9 + 0.1 * Math.sin(t * 91 + b.owner);
      put(set, b.to, b.direction, length, b.width * 2.9 * jitter, 0.4, 0, 0, ENERGY.beam[side], 1);
      put(set, b.to, b.direction, length, b.width * jitter, 1, 0, 0, ENERGY.beam[side], 1);
      put(set, point.copy(b.from).addScaledVector(b.direction, 1.6), b.direction, 1.2, 0.42, 0.7, 0, 0.5, ENERGY.beam[side]);
      continue;
    }
    if (b.phase === 'charge') {
      const k = Math.min(1, b.age / Math.max(0.05, b.charge));
      put(set, point.copy(b.from).addScaledVector(b.direction, 420 * k), b.direction, 420 * k, 0.09, 0.45 * k, 0, 0, ENERGY.lance[side], 1);
      put(set, point.copy(b.from).addScaledVector(b.direction, 1), b.direction, 1.2, 0.4 + 1.2 * k, 0.9, 0, 0.2, ENERGY.lance[side]);
      continue;
    }
    const k = 1 - b.age / LANCE_FADE;
    const length = b.from.distanceTo(b.to);
    put(set, b.to, b.direction, length, 1.2 + 2.6 * (1 - k), 0.55 * k * k, 0, 0, ENERGY.lance[side], 2);
    put(set, b.to, b.direction, length, 0.9 * k + 0.1, k, 0, 0, ENERGY.lance[side], 1);
  }
}

const TINT = [0, 0, 0];

function writeArcs(set) {
  for (const arc of arcs) {
    if (!arc.active) continue;
    const alpha = 1 - (arc.age / arc.life) * 0.6;
    arc.color.toArray(TINT);
    for (let i = 1; i < ARC_POINTS; i++) {
      point.subVectors(arc.points[i], arc.points[i - 1]);
      const length = point.length();
      if (length < 0.02) continue;
      put(set, arc.points[i], point.divideScalar(length), length, arc.width, alpha, 0, 0, TINT);
    }
  }
}

function writeStreaks(set, hostile) {
  for (const s of streaks) {
    if (!s.active || s.hostile !== hostile) continue;
    const k = 1 - s.age / STREAK_LIFE;
    put(set, s.to, s.direction, s.from.distanceTo(s.to), 0.2 + 0.3 * (1 - k), k * k, 0.85, 0.7);
  }
}

function commit(set) {
  set.geometry.instanceCount = set.count;
  set.mesh.visible = set.count > 0;
  if (!set.count) return;
  set.buffer.clearUpdateRanges();
  set.buffer.addUpdateRange(0, set.count * STRIDE);
  set.buffer.needsUpdate = true;
}

const glowVertex = `
attribute vec4 aPlace;
attribute vec4 aColor;
attribute vec3 aState;
varying vec2 vCorner;
varying vec4 vColor;
varying vec3 vState;
varying vec2 vDepth;
void main() {
  vec4 c = viewMatrix * vec4(aPlace.xyz, 1.0);
  c.xy += position.xy * aPlace.w;
  vCorner = position.xy;
  vColor = aColor;
  vState = aState;
  vDepth = vec2(-c.z, aPlace.w);
  gl_Position = projectionMatrix * c;
}`;

const glowFragment = `
uniform sampler2D depthTex;
uniform sampler2D noiseMap;
uniform vec2 resolution;
uniform vec2 clipRange;
uniform float time;
uniform float power;
varying vec2 vCorner;
varying vec4 vColor;
varying vec3 vState;
varying vec2 vDepth;
void main() {
  float r = length(vCorner);
  if (r >= 1.0) discard;
  float depth = texture2D(depthTex, gl_FragCoord.xy / resolution).r;
  float sceneZ = clipRange.x * clipRange.y / max(clipRange.y - depth * (clipRange.y - clipRange.x), 1e-4);
  float soft = clamp((sceneZ - vDepth.x) / vDepth.y + 0.75, 0.0, 1.0);
  float f = 1.0 - r;
  if (vState.x < 0.5) {
    float fade = (1.0 - vState.y) * (1.0 - vState.y);
    float ring = smoothstep(0.12, 0.0, abs(r - 0.25 - 0.65 * vState.y)) * 0.35;
    float ray = pow(max(0.0, 1.0 - abs(vCorner.y) * 16.0), 2.0) * f * 0.5;
    float body = f * f * f * 1.5 + ring * f + ray;
    float hot = smoothstep(0.72, 1.0, f) * fade;
    gl_FragColor = vec4((vColor.rgb + vec3(hot * 5.0)) * body * vColor.a * fade * soft * power, 0.0);
    return;
  }
  vec2 q = vCorner * 2.6;
  float rr = length(q);
  vec2 swirl = vec2(atan(q.y, q.x) * 0.32, rr * 0.22);
  float n = texture2D(noiseMap, swirl + vec2(time * 0.11 + vState.z, -time * 0.62)).r;
  float m = texture2D(noiseMap, q * 0.2 + vec2(vState.z, time * 0.45)).r;
  float ball = smoothstep(1.0, 0.72, rr);
  float veins = smoothstep(0.42, 0.95, n * 0.6 + m * 0.6);
  float corona = exp(-max(0.0, rr - 0.9) * 2.6) * (0.35 + 0.9 * n) * f;
  float top = max(vColor.r, max(vColor.g, vColor.b));
  vec3 inside = mix(vColor.rgb * 0.8, vec3(top * 1.5) + vColor.rgb, veins + smoothstep(0.55, 0.0, rr));
  vec3 color = inside * ball + vColor.rgb * corona * 1.6;
  float alpha = clamp(ball + corona * 0.3, 0.0, 1.0) * vColor.a * soft;
  gl_FragColor = vec4(color * vColor.a * soft * power, alpha);
}`;

const scorchVertex = `
attribute vec4 aPlace;
attribute vec3 aState;
varying vec3 vRay;
varying vec4 vPlace;
varying vec3 vState;
varying float vFar;
void main() {
  vec3 eye = (inverse(viewMatrix) * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  vec4 c = viewMatrix * vec4(aPlace.xyz, 1.0);
  float d = max(-c.z, 0.1);
  c.xy += position.xy * aPlace.w * 1.35;
  c.z = min(c.z + aPlace.w * 1.35, -1.05);
  vec3 world = (inverse(viewMatrix) * c).xyz;
  vRay = (world - eye) / -c.z;
  vPlace = aPlace;
  vState = aState;
  vFar = smoothstep(2600.0, 1500.0, d);
  gl_Position = projectionMatrix * c;
  if (vFar <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

const scorchFragment = `
uniform sampler2D depthTex;
uniform sampler2D noiseMap;
uniform vec2 resolution;
uniform vec2 clipRange;
uniform vec3 camPos;
varying vec3 vRay;
varying vec4 vPlace;
varying vec3 vState;
varying float vFar;
void main() {
  float depth = texture2D(depthTex, gl_FragCoord.xy / resolution).r;
  float sceneZ = clipRange.x * clipRange.y / max(clipRange.y - depth * (clipRange.y - clipRange.x), 1e-4);
  vec3 p = camPos + vRay * sceneZ - vPlace.xyz;
  float r = length(p) / vPlace.w;
  if (r >= 1.0) discard;
  vec2 q = p.xz / vPlace.w;
  float n = texture2D(noiseMap, q * 0.32 + vState.z).r;
  float edge = smoothstep(1.0, 0.25, r + (n - 0.5) * 0.55);
  float fade = 1.0 - smoothstep(0.55, 1.0, vState.x);
  float ember = exp(-vState.x * 11.0) * vState.y * smoothstep(0.62, 0.0, r + (0.6 - n) * 0.6);
  vec3 color = vec3(0.012, 0.011, 0.01) + vec3(6.5, 1.5, 0.22) * ember;
  float alpha = edge * 0.82 * fade * vFar;
  if (alpha < 0.004) discard;
  gl_FragColor = vec4(color * alpha + vec3(5.0, 1.0, 0.12) * ember * 0.4 * vFar, alpha);
}`;

function createSprites(capacity, vertex, fragment, sizes, order) {
  const plane = new THREE.PlaneGeometry(2, 2);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = plane.index;
  geometry.setAttribute('position', plane.attributes.position);
  const attributes = {};
  for (const [name, size] of Object.entries(sizes)) {
    attributes[name] = new THREE.InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, attributes[name]);
  }
  geometry.instanceCount = 0;
  const material = new THREE.ShaderMaterial({
    vertexShader: vertex,
    fragmentShader: fragment,
    uniforms: { ...particleUniforms, time: clock, power: { value: 1 } },
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  mesh.visible = false;
  return { mesh, geometry, material, attributes, capacity };
}

function finish(set, count) {
  set.geometry.instanceCount = count;
  set.mesh.visible = count > 0;
  if (count) for (const name in set.attributes) set.attributes[name].needsUpdate = true;
}

function writeGlows(set) {
  const { aPlace, aColor, aState } = set.attributes;
  let n = 0;
  for (const g of glows) {
    if (!g.active) continue;
    const k = g.age / g.life;
    aPlace.setXYZW(n, g.position.x, g.position.y, g.position.z, g.radius * (0.55 + 0.45 * Math.sqrt(k)));
    aColor.setXYZW(n, g.color.r, g.color.g, g.color.b, g.power);
    aState.setXYZ(n, 0, k, 0);
    n += 1;
  }
  for (const pool of [playerBolts, enemyBolts]) {
    const tint = ENERGY.plasma[pool === playerBolts ? 'own' : 'foe'];
    for (const b of pool) {
      if (!b.active || b.kind !== 'plasma' || n >= set.capacity) continue;
      const grow = Math.min(1, b.travel / 30);
      aPlace.setXYZW(n, b.position.x, b.position.y, b.position.z, (1.5 + 3.4 * grow) * (b.size / 2));
      aColor.setXYZW(n, tint[0], tint[1], tint[2], Math.min(1, b.life * 6));
      aState.setXYZ(n, 1, 0, (b.serial % 37) * 0.137);
      n += 1;
    }
  }
  finish(set, n);
}

function writeScorches(set) {
  const { aPlace, aState } = set.attributes;
  let n = 0;
  for (const s of scorches) {
    if (!s.active) continue;
    aPlace.setXYZW(n, s.position.x, s.position.y, s.position.z, s.radius);
    aState.setXYZ(n, s.age / SCORCH_LIFE, s.heat, s.seed);
    n += 1;
  }
  finish(set, n);
}

function placeLight(light, camera) {
  let best = 0;
  const consider = (position, color, strength) => {
    const score = strength / (40 + camera.position.distanceTo(position));
    if (score <= best) return;
    best = score;
    light.position.copy(position);
    light.color.setRGB(color[0] / 5, color[1] / 5, color[2] / 5);
    light.intensity = strength;
  };
  for (const b of playerBolts) if (b.active && b.kind === 'plasma') consider(b.position, ENERGY.plasma.own, 700);
  for (const w of wells) if (w.active) consider(w.position, ENERGY.gravity[w.hostile ? 'foe' : 'own'], 3500);
  for (const g of glows) {
    if (!g.active || g.radius < 8) continue;
    g.color.toArray(TINT);
    consider(g.position, TINT, g.radius * 90 * (1 - g.age / g.life));
  }
  if (!best) light.intensity = 0;
}

export default function Lasers() {
  const light = useRef(null);
  const sets = useMemo(
    () => [
      createTracers(playerBolts.length * 2 + STREAK_SLOTS + BEAM_SLOTS * 3 + ARC_SLOTS * ARC_POINTS, new THREE.Color(11, 8.6, 4.4), new THREE.Color(7, 3.3, 0.7)),
      createTracers(enemyBolts.length * 2 + STREAK_SLOTS + BEAM_SLOTS * 3, new THREE.Color(11, 5, 1.7), new THREE.Color(8, 1.3, 0.16)),
      createSprites(FLASH_SLOTS + 48, glowVertex, glowFragment, { aPlace: 4, aColor: 4, aState: 3 }, 3),
      createSprites(SCORCH_SLOTS, scorchVertex, scorchFragment, { aPlace: 4, aState: 3 }, -1),
    ],
    [],
  );

  useEffect(() => {
    for (const s of sets) particleScene.add(s.mesh);
    return () => {
      for (const s of sets) {
        particleScene.remove(s.mesh);
        s.geometry.dispose();
        s.material.dispose();
      }
    };
  }, [sets]);

  useFrame(({ camera }, delta) => {
    const dt = game.paused ? 0 : Math.min(delta, 0.05);
    updateBolts(dt);
    updateEnergyFx(dt);
    clock.value = game.time % 1000;
    const [own, foe, glow, burn] = sets;
    own.count = 0;
    foe.count = 0;
    writeBolts(own, playerBolts, 'own');
    writeBolts(foe, enemyBolts, 'foe');
    writeBeams(own, foe);
    writeArcs(own);
    writeStreaks(own, false);
    writeStreaks(foe, true);
    const power = game.mode === 'fleet' ? 0.55 : 1;
    own.material.uniforms.power.value = power;
    foe.material.uniforms.power.value = power;
    glow.material.uniforms.power.value = power;
    commit(own);
    commit(foe);
    writeGlows(glow);
    writeScorches(burn);
    if (light.current) placeLight(light.current, camera);
  });

  return <pointLight ref={light} intensity={0} distance={420} decay={1.7} />;
}
