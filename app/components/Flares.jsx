'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { env } from './environment.js';
import { deployFlares, FLARE_SLOTS, flares, smoke, SMOKE_SLOTS, updateFlares } from './flares.js';
import { game } from './game.js';
import { MISSILE_SLOTS, missiles } from './missiles.js';
import { MINE_SLOTS, mines, ROCKET_SLOTS, rockets } from './ordnance.js';
import { particleScene, particleUniforms } from './particles.js';
import { skyGLSL } from './sky.js';

const GLOW_SLOTS = FLARE_SLOTS + MISSILE_SLOTS + ROCKET_SLOTS + MINE_SLOTS;

const smokeVertex = `
attribute vec4 aOrigin;
attribute vec4 aSpan;
attribute vec4 aDrift;
attribute vec4 aShape;
uniform float time;
uniform float rise;
uniform vec3 camPos;
uniform sampler2D cloudColorTex;
uniform sampler2D cloudInfoTex;
uniform float hasClouds;
varying vec4 vHaze;
varying vec2 vDepth;
varying vec2 vCorner;
varying vec2 vMetric;
varying vec3 vSide;
varying vec3 vUpward;
varying float vAge;
varying float vAlpha;
varying float vHeat;
varying float vSeed;

${skyGLSL}

void main() {
  float age = time - aOrigin.w;
  float k = age / aSpan.w;
  if (k < 0.0 || k >= 1.0) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  float radius = mix(aShape.x, aShape.y, 1.0 - pow(1.0 - k, 2.2));
  vec3 world = aOrigin.xyz + aDrift.xyz * (1.0 - exp(-1.6 * age)) / 1.6;
  world.y += rise * age;
  vec3 c = (viewMatrix * vec4(world, 1.0)).xyz;
  vec3 h = (viewMatrix * vec4(aSpan.xyz, 0.0)).xyz;
  float depth = max(-c.z, 0.1);
  vec2 along = h.xy + c.xy * (h.z / depth);
  float reach = length(along);
  float half3 = max(length(aSpan.xyz), 0.001);
  vec2 ax = reach > 0.0001 ? along / reach : vec2(1.0, 0.0);
  reach = min(reach, half3);
  vec2 perp = vec2(-ax.y, ax.x);
  float extent = 2.0 * reach + radius;
  vec3 p = c;
  p.xy += ax * position.x * 2.0 * extent + perp * position.y * 2.0 * radius;
  gl_Position = projectionMatrix * vec4(p, 1.0);

  vCorner = position.xy * 2.0;
  vMetric = vec2(vCorner.x * extent / radius, vCorner.y);
  vSide = (vec4(ax, 0.0, 0.0) * viewMatrix).xyz;
  vUpward = (vec4(perp, 0.0, 0.0) * viewMatrix).xyz;
  vAge = age;
  vSeed = aDrift.w;
  vHeat = aShape.w;
  float overlap = 1.0 + radius / half3;
  float fade = smoothstep(0.0, 0.03, k) * pow(1.0 - k, 1.4);
  float facing = mix(0.3, 1.0, clamp(reach / half3, 0.0, 1.0));
  float whole = clamp(aShape.z * fade, 0.0, 0.96);
  vAlpha = (1.0 - pow(1.0 - whole, 1.0 / overlap)) * facing * smoothstep(2.0, 16.0, depth);
  vDepth = vec2(depth, radius);
  vHaze = vec4(0.0, 0.0, 0.0, 1.0);
  if (hasClouds > 0.5) {
    vec3 airT;
    vHaze.rgb = aerialPerspective(camPos, world, airT);
    vHaze.a = dot(airT, vec3(0.3333));
    vec4 clip = projectionMatrix * vec4(c, 1.0);
    vec2 uv = clamp(clip.xy / max(clip.w, 1e-3) * 0.5 + 0.5, vec2(0.0), vec2(1.0));
    float cloudDist = textureLod(cloudInfoTex, uv, 0.0).r;
    vAlpha *= mix(1.0, textureLod(cloudColorTex, uv, 0.0).a, smoothstep(cloudDist * 0.85, cloudDist * 1.15, length(c)));
  }
}`;

const smokeFragment = `
uniform vec3 lit;
uniform vec3 shade;
uniform vec3 lightDir;
uniform sampler2D depthTex;
uniform vec2 resolution;
uniform vec2 clipRange;
varying vec4 vHaze;
varying vec2 vDepth;
varying vec2 vCorner;
varying vec2 vMetric;
varying vec3 vSide;
varying vec3 vUpward;
varying float vAge;
varying float vAlpha;
varying float vHeat;
varying float vSeed;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}

void main() {
  float r2 = dot(vCorner, vCorner);
  if (r2 >= 1.0) discard;
  float depth = texture2D(depthTex, gl_FragCoord.xy / resolution).r;
  float sceneZ = clipRange.x * clipRange.y / max(clipRange.y - depth * (clipRange.y - clipRange.x), 1e-4);
  float soft = clamp((sceneZ - vDepth.x) / vDepth.y + 0.4, 0.0, 1.0);
  if (soft <= 0.0) discard;
  vec2 q = vMetric * 1.7 + vSeed * 91.0;
  float n = noise(q) * 0.65 + noise(q * 2.3 + 7.1) * 0.35;
  float body = (1.0 - r2) * (1.0 - r2);
  float alpha = min(vAlpha * body * mix(0.55, 1.5, n) * soft, 1.0);
  if (alpha < 0.003) discard;
  float light = dot(vSide * vCorner.x + vUpward * vCorner.y, lightDir) * 0.5 + 0.5;
  vec3 color = mix(shade, lit, clamp(light * 0.75 + n * 0.35, 0.0, 1.0));
  color += vec3(5.0, 1.9, 0.5) * vHeat * exp(-vAge * 16.0);
  gl_FragColor = vec4((color * vHaze.a + vHaze.rgb) * alpha, alpha);
}`;

const glowVertex = `
attribute vec4 aPlace;
attribute vec4 aHeat;
uniform float spread;
uniform float pixel;
uniform float cap;
varying vec2 vCorner;
varying vec4 vHeat;
varying vec2 vDepth;
void main() {
  vec4 c = viewMatrix * vec4(aPlace.xyz, 1.0);
  float size = clamp(aPlace.w, -c.z * pixel, max(-c.z, 0.1) * cap) * spread;
  c.xy += position.xy * 2.0 * size;
  vCorner = position.xy * 2.0;
  vHeat = aHeat;
  vDepth = vec2(-c.z, size);
  gl_Position = projectionMatrix * c;
}`;

const coreFragment = `
varying vec2 vCorner;
varying vec4 vHeat;
void main() {
  float r2 = dot(vCorner, vCorner);
  if (r2 > 1.0) discard;
  vec3 color = mix(vec3(17.0, 13.5, 8.5), vec3(12.0, 5.0, 1.3), smoothstep(0.1, 1.0, r2));
  color = mix(color, mix(vec3(15.0, 3.4, 2.0), vec3(10.0, 0.5, 0.2), smoothstep(0.1, 1.0, r2)), vHeat.z);
  color = mix(color, mix(vec3(15.0, 16.0, 18.0), vec3(2.2, 5.5, 14.0), smoothstep(0.15, 1.0, r2)), min(vHeat.w, 1.0));
  color = mix(color, mix(vec3(17.0, 15.0, 18.0), vec3(8.0, 2.2, 13.0), smoothstep(0.15, 1.0, r2)), max(vHeat.w - 1.0, 0.0));
  gl_FragColor = vec4(color * vHeat.x, 1.0);
}`;

const haloFragment = `
uniform sampler2D depthTex;
uniform vec2 resolution;
uniform vec2 clipRange;
varying vec2 vCorner;
varying vec4 vHeat;
varying vec2 vDepth;
void main() {
  float r = length(vCorner);
  if (r >= 1.0) discard;
  float depth = texture2D(depthTex, gl_FragCoord.xy / resolution).r;
  float sceneZ = clipRange.x * clipRange.y / max(clipRange.y - depth * (clipRange.y - clipRange.x), 1e-4);
  float soft = clamp((sceneZ - vDepth.x) / vDepth.y + 1.0, 0.0, 1.0);
  float f = 1.0 - r;
  float ray = pow(max(0.0, 1.0 - abs(vCorner.y) * 14.0), 2.0) * f * 0.5;
  vec3 tone = mix(vec3(1.9, 0.95, 0.36), vec3(2.6, 0.16, 0.08), vHeat.z);
  tone = mix(tone, vec3(0.5, 1.1, 2.7), min(vHeat.w, 1.0));
  tone = mix(tone, vec3(1.6, 0.5, 2.6), max(vHeat.w - 1.0, 0.0));
  vec3 color = tone * (f * f * f * 1.6 + ray * (1.0 - vHeat.z));
  gl_FragColor = vec4(color * vHeat.x * vHeat.y * soft, 0.0);
}`;

const OVERLAY = {
  depthTest: false,
  depthWrite: false,
  transparent: true,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
};

function overlay(geometry, material, order) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = order;
  mesh.visible = false;
  return mesh;
}

function quad(capacity) {
  const plane = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = plane.index;
  g.setAttribute('position', plane.attributes.position);
  g.instanceCount = capacity;
  return g;
}

function dynamic(array, size) {
  return new THREE.InstancedBufferAttribute(array, size).setUsage(THREE.DynamicDrawUsage);
}

function createResources() {
  const smokeGeometry = quad(SMOKE_SLOTS);
  const smokeAttributes = [dynamic(smoke.origin, 4), dynamic(smoke.span, 4), dynamic(smoke.drift, 4), dynamic(smoke.shape, 4)];
  ['aOrigin', 'aSpan', 'aDrift', 'aShape'].forEach((name, i) => smokeGeometry.setAttribute(name, smokeAttributes[i]));
  const smokeMaterial = new THREE.ShaderMaterial({
    vertexShader: smokeVertex,
    fragmentShader: smokeFragment,
    uniforms: {
      ...particleUniforms,
      time: { value: 0 },
      rise: { value: 0.5 },
      lit: { value: new THREE.Color(1.15, 1.13, 1.1) },
      shade: { value: new THREE.Color(0.42, 0.45, 0.5) },
    },
    ...OVERLAY,
  });
  const place = dynamic(new Float32Array(GLOW_SLOTS * 4), 4);
  const heat = dynamic(new Float32Array(GLOW_SLOTS * 4), 4);
  const glowGeometry = quad(0);
  glowGeometry.setAttribute('aPlace', place);
  glowGeometry.setAttribute('aHeat', heat);
  const coreMaterial = new THREE.ShaderMaterial({
    vertexShader: glowVertex,
    fragmentShader: coreFragment,
    uniforms: { spread: { value: 1 }, pixel: { value: 0.0016 }, cap: { value: 0.01 } },
  });
  const haloMaterial = new THREE.ShaderMaterial({
    vertexShader: glowVertex,
    fragmentShader: haloFragment,
    uniforms: { ...particleUniforms, spread: { value: 7 }, pixel: { value: 0.0016 }, cap: { value: 0.035 } },
    ...OVERLAY,
  });
  const smokeMesh = overlay(smokeGeometry, smokeMaterial, 0);
  const haloMesh = overlay(glowGeometry, haloMaterial, 3);
  return { smokeGeometry, smokeAttributes, smokeMaterial, smokeMesh, warm: 3, place, heat, glowGeometry, coreMaterial, haloMaterial, haloMesh };
}

function uploadSmoke(attributes) {
  const count = smoke.pending;
  if (!count) return;
  smoke.pending = 0;
  const start = (smoke.head - count + SMOKE_SLOTS) % SMOKE_SLOTS;
  const first = Math.min(count, SMOKE_SLOTS - start);
  for (const attribute of attributes) {
    attribute.addUpdateRange(start * 4, first * 4);
    if (first < count) attribute.addUpdateRange(0, (count - first) * 4);
    attribute.needsUpdate = true;
  }
}

function writeGlow(place, heat, i, position, size, intensity, halo, red = 0, tier = 0) {
  place[i * 4] = position.x;
  place[i * 4 + 1] = position.y;
  place[i * 4 + 2] = position.z;
  place[i * 4 + 3] = size;
  heat[i * 4] = intensity;
  heat[i * 4 + 1] = halo;
  heat[i * 4 + 2] = red;
  heat[i * 4 + 3] = tier;
}

const tail = new THREE.Vector3();

export default function Flares() {
  const r = useMemo(createResources, []);

  useEffect(() => {
    smoke.pending = SMOKE_SLOTS;
    particleScene.add(r.smokeMesh, r.haloMesh);
    return () => {
      particleScene.remove(r.smokeMesh, r.haloMesh);
      r.smokeGeometry.dispose();
      r.smokeMaterial.dispose();
      r.glowGeometry.dispose();
      r.coreMaterial.dispose();
      r.haloMaterial.dispose();
    };
  }, [r]);

  useFrame((_, delta) => {
    const dt = game.paused ? 0 : Math.min(delta, 0.05);
    if (game.input.flare) {
      game.input.flare = false;
      if (!game.paused) deployFlares(game.player);
    }
    updateFlares(dt);
    uploadSmoke(r.smokeAttributes);

    const t = game.time;
    r.warm = Math.max(0, r.warm - 1);
    r.smokeMesh.visible = r.warm > 0 || t < smoke.until;
    const space = game.mode === 'fleet';
    const u = r.smokeMaterial.uniforms;
    u.time.value = t;
    u.rise.value = space ? 0 : 0.5;
    const bright = space ? 1 : (0.05 + 0.95 * env.day) * (1 - 0.45 * env.cloudy);
    u.lit.value.setRGB(1.15, 1.13, 1.1).multiplyScalar(space ? 0.55 : bright);
    u.shade.value.setRGB(0.42, 0.45, 0.5).multiplyScalar(space ? 0.35 : 0.03 + 0.97 * bright);

    const glow = space ? 0.6 : 1;
    const place = r.place.array;
    const heat = r.heat.array;
    let count = 0;
    for (const f of flares) {
      if (!f.active) continue;
      const k = f.age / f.life;
      const flicker = 0.85 + 0.15 * Math.sin(t * 47 + f.seed) * Math.sin(t * 31 + f.seed * 2);
      const burn = Math.min(1, f.age * 14) * Math.min(1, (1 - k) * 4);
      writeGlow(place, heat, count, f.position, (0.32 + 0.22 * Math.exp(-f.age * 6)) * (0.35 + 0.65 * burn), flicker * (0.3 + 0.7 * burn), burn * glow * (1 + 0.25 * f.tier), 0, Math.max(0, f.tier - 1));
      count += 1;
    }
    for (const m of missiles) {
      if (!m.active || !m.burning) continue;
      const scale = m.seeker.scale;
      tail.copy(m.position).addScaledVector(m.velocity, (-1.5 * scale) / Math.max(m.velocity.length(), 1));
      writeGlow(place, heat, count, tail, 0.22 * scale, 0.75 + 0.1 * Math.sin(t * 60 + m.trailTimer), 0.7 * glow);
      count += 1;
    }
    for (const q of rockets) {
      if (!q.active) continue;
      tail.copy(q.position).addScaledVector(q.direction, -1);
      writeGlow(place, heat, count, tail, 0.17, 0.85, 0.75 * glow);
      count += 1;
    }
    for (const q of mines) {
      if (!q.active || !q.lit) continue;
      tail.copy(q.position);
      tail.y += 1.12;
      writeGlow(place, heat, count, tail, q.alert ? 0.42 : 0.3, 1, glow, 1);
      count += 1;
    }
    r.glowGeometry.instanceCount = count;
    r.haloMesh.visible = count > 0;
    if (count) {
      r.place.needsUpdate = true;
      r.heat.needsUpdate = true;
    }
  });

  return <mesh geometry={r.glowGeometry} material={r.coreMaterial} frustumCulled={false} />;
}
