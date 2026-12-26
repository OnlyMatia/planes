'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { enemyBolts, playerBolts, SLUG_SIZE, STREAK_LIFE, STREAK_SLOTS, streaks, updateBolts } from './bolts.js';
import { game } from './game.js';
import { particleScene, particleUniforms } from './particles.js';
import { skyGLSL } from './sky.js';

const STRIDE = 12;
const EXPOSURE = 0.017;

const vertexShader = `
attribute vec4 aHead;
attribute vec4 aDir;
attribute vec4 aLook;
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
  vCap = clamp(width / (reach * 0.5 + width), 0.0, 1.0);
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
varying vec2 vPlace;
varying vec4 vLook;
varying float vDepth;
varying float vCap;
varying vec4 vHaze;

void main() {
  float depth = texture2D(depthTex, gl_FragCoord.xy / resolution).r;
  float sceneZ = clipRange.x * clipRange.y / max(clipRange.y - depth * (clipRange.y - clipRange.x), 1e-4);
  if (sceneZ < vDepth) discard;
  float over = max(abs(vPlace.x) - (1.0 - vCap), 0.0) / max(vCap, 1e-3);
  float r = length(vec2(over, vPlace.y));
  if (r >= 1.0) discard;
  float along = vPlace.x * 0.5 + 0.5;
  float taper = mix(1.0, smoothstep(0.0, 1.0, along), vLook.z);
  float hot = smoothstep(0.52, 0.12, r);
  float glow = (1.0 - r) * (1.0 - r);
  float alpha = clamp(hot + glow * 0.55, 0.0, 1.0) * taper * vLook.x;
  if (alpha < 0.004) discard;
  vec3 warm = mix(edge, core, hot * (0.35 + 0.65 * taper));
  vec3 cold = mix(vec3(1.1, 2.6, 6.5), vec3(9.0, 10.5, 12.0), hot);
  vec3 color = mix(warm, cold, vLook.y) * power;
  gl_FragColor = vec4((color * vHaze.a + vHaze.rgb) * alpha, alpha);
}`;

function createTracers(capacity, core, edge) {
  const plane = new THREE.PlaneGeometry(2, 2);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = plane.index;
  geometry.setAttribute('position', plane.attributes.position);
  const data = new Float32Array(capacity * STRIDE);
  const buffer = new THREE.InstancedInterleavedBuffer(data, STRIDE, 1).setUsage(THREE.DynamicDrawUsage);
  ['aHead', 'aDir', 'aLook'].forEach((name, i) => geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(buffer, 4, i * 4)));
  geometry.instanceCount = 0;
  const material = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: { ...particleUniforms, core: { value: core }, edge: { value: edge }, power: { value: 1 } },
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

function put(set, position, direction, length, width, alpha, cold, taper) {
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
  set.count += 1;
}

const point = new THREE.Vector3();

function writeBolts(set, pool) {
  for (const b of pool) {
    if (!b.active) continue;
    const slug = b.size >= SLUG_SIZE;
    const heavy = b.size > 1.5;
    const length = Math.min(b.speed * EXPOSURE * (0.75 + 0.25 * b.size), b.travel + 1);
    const width = (heavy ? 0.22 : 0.16) * b.size;
    put(set, b.position, b.direction, slug ? Math.min(46, b.travel + 1) : length, width, Math.min(1, b.life * 5), slug ? 0.75 : 0, 1);
    if (!b.fresh) continue;
    b.fresh = false;
    point.copy(b.position).addScaledVector(b.direction, 1.4 * b.size - b.travel);
    put(set, point, b.direction, 1.3 * b.size, 0.26 * b.size, 0.8, slug ? 0.7 : 0, 0.8);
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

export default function Lasers() {
  const sets = useMemo(
    () => [
      createTracers(playerBolts.length * 2 + STREAK_SLOTS, new THREE.Color(11, 8.6, 4.4), new THREE.Color(7, 3.3, 0.7)),
      createTracers(enemyBolts.length * 2 + STREAK_SLOTS, new THREE.Color(11, 5, 1.7), new THREE.Color(8, 1.3, 0.16)),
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

  useFrame((_, delta) => {
    updateBolts(game.paused ? 0 : Math.min(delta, 0.05));
    const [own, foe] = sets;
    own.count = 0;
    foe.count = 0;
    writeBolts(own, playerBolts);
    writeBolts(foe, enemyBolts);
    writeStreaks(own, false);
    writeStreaks(foe, true);
    const power = game.mode === 'fleet' ? 0.55 : 1;
    own.material.uniforms.power.value = power;
    foe.material.uniforms.power.value = power;
    commit(own);
    commit(foe);
  });

  return null;
}
