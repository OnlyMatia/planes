'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ENERGY } from './energyFx.js';
import { DRONE_SLOTS, drones, FIELD_SLOTS, fields, GHOST_SLOTS, ghosts, WELL_SLOTS, wells } from './fields.js';
import { game } from './game.js';
import { loadedModel, loadModel } from './modelLoader.js';
import { BLAST_SLOTS, blasts, MINE_SLOTS, mines, ROCKET_SLOTS, rockets, updateOrdnance, useAux as triggerAux } from './ordnance.js';
import { particleScene, particleUniforms } from './particles.js';
import { ensureLodShape, lodShape, SHIP_LOD_URLS } from './shipLod.js';

const Z_AXIS = new THREE.Vector3(0, 0, 1);
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);
const quat = new THREE.Quaternion();
const matrix = new THREE.Matrix4();

const blastVertex = `
attribute vec4 aPlace;
attribute vec3 aState;
varying vec2 vCorner;
varying vec3 vState;
varying vec2 vDepth;
void main() {
  vec4 c = viewMatrix * vec4(aPlace.xyz, 1.0);
  c.xy += position.xy * aPlace.w;
  vCorner = position.xy;
  vState = aState;
  vDepth = vec2(-c.z, aPlace.w);
  gl_Position = projectionMatrix * c;
}`;

const blastFragment = `
uniform sampler2D depthTex;
uniform vec2 resolution;
uniform vec2 clipRange;
varying vec2 vCorner;
varying vec3 vState;
varying vec2 vDepth;
void main() {
  float r = length(vCorner);
  if (r >= 1.0) discard;
  float depth = texture2D(depthTex, gl_FragCoord.xy / resolution).r;
  float sceneZ = clipRange.x * clipRange.y / max(clipRange.y - depth * (clipRange.y - clipRange.x), 1e-4);
  float bulge = sqrt(1.0 - r * r) * vDepth.y;
  float soft = clamp((sceneZ - vDepth.x + bulge) / (vDepth.y * 0.25), 0.0, 1.0);
  float x = vState.x;
  float fade = (1.0 - x) * (1.0 - x);
  float rim = smoothstep(mix(0.84, 0.88, vState.y), 0.96, r) * smoothstep(1.0, 0.965, r);
  float angle = atan(vCorner.y, vCorner.x);
  float broken = 0.55 + 0.45 * step(0.35, fract(angle * 1.91 + x * 1.5));
  vec3 fire = vec3(3.4, 2.5, 1.7) * rim * rim * (0.45 + 0.55 * fract(sin(floor(angle * 9.0) * 12.9) * 43.7));
  vec3 wave = vec3(0.5, 2.6, 3.4) * rim * broken * 0.6;
  gl_FragColor = vec4(mix(fire, wave, vState.y) * fade * soft, 0.0);
}`;

function paint(geometry, hex) {
  const color = new THREE.Color(hex);
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  if (flat !== geometry) geometry.dispose();
  flat.deleteAttribute('uv');
  const n = flat.attributes.position.count;
  const data = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) color.toArray(data, i * 3);
  flat.setAttribute('color', new THREE.BufferAttribute(data, 3));
  return flat;
}

function merge(parts) {
  const merged = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  return merged;
}

function rocketGeometry() {
  return merge([
    paint(new THREE.CylinderGeometry(0.11, 0.11, 1.7, 10).rotateX(Math.PI / 2), '#5b6152'),
    paint(new THREE.ConeGeometry(0.11, 0.42, 10).rotateX(Math.PI / 2).translate(0, 0, 1.06), '#a8462a'),
    paint(new THREE.BoxGeometry(0.6, 0.02, 0.26).rotateZ(0.5).translate(0, 0, -0.74), '#2b2f33'),
    paint(new THREE.BoxGeometry(0.02, 0.6, 0.26).rotateZ(0.5).translate(0, 0, -0.74), '#2b2f33'),
  ]);
}

function mineGeometry() {
  const parts = [
    paint(new THREE.SphereGeometry(0.85, 20, 14), '#2d3338'),
    paint(new THREE.CylinderGeometry(0.89, 0.89, 0.24, 24), '#a78a2c'),
    paint(new THREE.CylinderGeometry(0.17, 0.26, 0.34, 12).translate(0, 0.95, 0), '#15181b'),
    paint(new THREE.CylinderGeometry(0.34, 0.2, 0.3, 12).translate(0, -0.92, 0), '#15181b'),
  ];
  const rod = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  for (let ring = -1; ring <= 1; ring += 2) {
    for (let i = 0; i < 5; i++) {
      const a = ((i + (ring > 0 ? 0.5 : 0)) / 5) * Math.PI * 2;
      rod.set(Math.cos(a), ring * 0.55, Math.sin(a)).normalize();
      turn.setFromUnitVectors(Y_AXIS, rod);
      parts.push(paint(new THREE.CylinderGeometry(0.07, 0.1, 0.42, 7).translate(0, 1, 0).applyQuaternion(turn), '#6d747a'));
    }
  }
  return merge(parts);
}

function droneGeometry() {
  const hull = '#3a4048';
  const dark = '#14171b';
  const parts = [
    paint(new THREE.OctahedronGeometry(0.62, 1).scale(0.78, 0.5, 1.9), hull),
    paint(new THREE.SphereGeometry(0.24, 12, 8).scale(1, 0.8, 1.2).translate(0, 0.02, 0.95), dark),
    paint(new THREE.CylinderGeometry(0.24, 0.3, 0.5, 12).rotateX(Math.PI / 2).translate(0, 0, -1.05), dark),
  ];
  for (const f of [1, -1]) {
    const blade = new THREE.Shape([new THREE.Vector2(0, 0.55), new THREE.Vector2(1.7 * f, -0.75), new THREE.Vector2(1.85 * f, -1.25), new THREE.Vector2(0, -0.7)]);
    parts.push(paint(new THREE.ExtrudeGeometry(blade, { depth: 0.06, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1 }).rotateX(Math.PI / 2).rotateZ(-0.16 * f).translate(0.2 * f, 0.05, 0), hull));
    parts.push(paint(new THREE.BoxGeometry(0.05, 0.5, 0.55).rotateX(0.35).translate(1.92 * f, -0.18, -0.95), dark));
  }
  return merge(parts);
}

const fieldVertex = `
attribute vec4 aPlace;
attribute vec4 aColor;
attribute vec4 aState;
varying vec3 vRay;
varying vec3 vCenter;
varying vec4 vColor;
varying vec4 vState;
varying float vRadius;
void main() {
  vec3 c = (viewMatrix * vec4(aPlace.xyz, 1.0)).xyz;
  float R = aPlace.w;
  float d = length(c);
  vCenter = c;
  vColor = aColor;
  vState = aState;
  vRadius = R;
  if (d < R * 1.12 || -c.z < R * 0.35) {
    if (c.z > R * 1.02) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      return;
    }
    gl_Position = vec4(position.xy, 0.0, 1.0);
    vRay = vec3(position.x / projectionMatrix[0][0], position.y / projectionMatrix[1][1], -1.0);
    return;
  }
  float grow = d / sqrt(max(d * d - R * R, 1e-3));
  vec3 p = c + vec3(position.xy * R * min(grow, 3.0) * 1.03, 0.0);
  gl_Position = projectionMatrix * vec4(p, 1.0);
  vRay = vec3(p.xy / -p.z, -1.0);
}`;

const fieldFragment = `
uniform sampler2D depthTex;
uniform sampler2D noiseMap;
uniform vec2 resolution;
uniform vec2 clipRange;
uniform float time;
uniform float power;
varying vec3 vRay;
varying vec3 vCenter;
varying vec4 vColor;
varying vec4 vState;
varying float vRadius;


float bolts(vec3 n, float scale, float speed, float seed) {
  vec3 w = abs(n);
  vec2 uv = w.y > max(w.x, w.z) ? n.xz : w.x > w.z ? n.zy : n.xy;
  uv = uv * scale + seed;
  vec2 warp = texture2D(noiseMap, uv * 0.6 + time * speed * 0.31).rg - 0.5;
  float a = texture2D(noiseMap, uv + warp * 0.22 + vec2(time * speed, -time * speed * 0.7)).r;
  float b = texture2D(noiseMap, uv * 1.9 - warp * 0.3 - vec2(time * speed * 1.4, 0.0)).r;
  return smoothstep(0.88, 0.98, a) + 0.45 * smoothstep(0.9, 0.985, b);
}

float hexes(vec3 n, float scale) {
  vec3 w = abs(n);
  vec2 p = (w.y > max(w.x, w.z) ? n.xz : w.x > w.z ? n.zy : n.xy) * scale;
  const vec2 s = vec2(1.0, 1.7320508);
  vec4 h = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
  vec4 q = vec4(p - h.xy * s, p - (h.zw + 0.5) * s);
  vec2 g = dot(q.xy, q.xy) < dot(q.zw, q.zw) ? q.xy : q.zw;
  g = abs(g);
  return smoothstep(0.4, 0.5, max(dot(g, s * 0.5), g.x));
}

void main() {
  vec3 rd = normalize(vRay);
  float depth = texture2D(depthTex, gl_FragCoord.xy / resolution).r;
  float sceneZ = clipRange.x * clipRange.y / max(clipRange.y - depth * (clipRange.y - clipRange.x), 1e-4);
  float sceneT = sceneZ / max(-rd.z, 1e-4);
  float b = dot(vCenter, rd);
  float c = dot(vCenter, vCenter) - vRadius * vRadius;
  float disc = b * b - c;
  if (disc <= 0.0) discard;
  float root = sqrt(disc);
  float t0 = b - root;
  float t1 = b + root;
  if (t1 <= 0.0) discard;
  float mode = vState.x;
  float x = vState.y;
  float seed = vState.z;

  if (mode > 3.5) {
    vec3 near = rd * b - vCenter;
    float q = length(near) / vRadius;
    if (b > sceneT + vRadius * 0.1 || b < 0.0) discard;
    float open = vState.w;
    vec3 side = normalize(cross(rd, vec3(0.13, 1.0, 0.2)));
    vec3 up = cross(side, rd);
    vec2 e = vec2(dot(near, side), dot(near, up) * 2.4) / vRadius;
    float er = length(e);
    float spin = atan(e.y, e.x) / 6.2831853;
    float streak = texture2D(noiseMap, vec2(spin * 2.0 + time * 0.5 + 0.35 / max(er, 0.05), er * 1.1 + time * 0.8 + seed)).r;
    float hole = smoothstep(0.125, 0.1, q / open);
    float ring = exp(-pow((q / open - 0.14) * 42.0, 2.0)) * 3.2 + exp(-pow((q / open - 0.19) * 24.0, 2.0)) * 0.8;
    float disk = smoothstep(0.95, 0.25, er / open) * smoothstep(0.1, 0.24, er / open) * pow(streak, 2.6) * 2.2;
    float halo = exp(-q / open * 5.5) * 0.9;
    float wisps = pow(texture2D(noiseMap, vec2(atan(near.y, near.x) * 0.955 + log(q + 0.02) * 0.9 + time * 0.35, log(q + 0.02) * 0.5 + time * 0.9)).r, 5.0) * smoothstep(1.0, 0.45, q) * 0.7;
    float top = max(vColor.r, max(vColor.g, vColor.b));
    vec3 glow = vColor.rgb * (disk + halo + wisps) + vec3(top) * (ring + disk * 0.45);
    glow *= (1.0 - hole) * vColor.a;
    float shade = max(hole, exp(-q / open * 3.2) * 0.72) * open;
    gl_FragColor = vec4(glow * power, clamp(shade, 0.0, 1.0));
    return;
  }

  float total = 0.0;
  float white = 0.0;
  for (int i = 0; i < 2; i++) {
    float t = i == 0 ? t0 : t1;
    if (t <= 0.0) continue;
    float seen = smoothstep(-0.02 * vRadius, 0.02 * vRadius, sceneT - t);
    vec3 n = (rd * t - vCenter) / vRadius;
    float rim = 1.0 - abs(dot(n, rd));
    vec3 world = (vec4(n, 0.0) * viewMatrix).xyz;
    float touch = exp(-abs(sceneT - t) / (vRadius * 0.03));
    float v;
    if (mode < 0.5) {
      float lines = bolts(world, 0.42, 0.9, seed);
      v = rim * rim * rim * 0.75 + lines * (0.35 + 0.9 * rim) + touch * 0.8;
      white += lines * seen * (1.0 - x) * 0.4;
    } else if (mode < 1.5) {
      float cell = hexes(world, vState.w);
      float sweep = smoothstep(0.25, 0.0, abs(fract(world.y * 0.5 + 0.5 - time * 0.45) - 0.5));
      v = rim * rim * 0.55 + cell * (0.12 + 0.5 * rim + 0.4 * sweep) + touch * 0.5;
    } else if (mode < 2.5) {
      float band = pow(0.5 + 0.5 * sin(world.y * 34.0 - time * 17.0), 8.0);
      v = rim * rim * rim * 0.9 + band * 0.22 * (0.3 + rim) + bolts(world, 0.7, 0.5, seed) * 0.25;
    } else {
      v = pow(rim, 5.0) * 2.4 + bolts(world, 0.5, 1.2, seed) * 0.5 * rim + touch;
    }
    float facing = i == 0 ? vState.x > 0.5 && vState.x < 2.5 ? mix(0.22, 1.0, smoothstep(vRadius * 1.6, vRadius * 6.0, length(vCenter))) : 1.0 : 0.6;
    total += v * seen * facing;
  }
  vec3 color = vColor.rgb * total + vec3(3.4) * white;
  gl_FragColor = vec4(color * vColor.a * power, 0.0);
}`;

const FIELD_TOTAL = FIELD_SLOTS + WELL_SLOTS + 26;
const MODE = { emp: 0, barrier: 1, shield: 1, jam: 1, phase: 2, burst: 3 };
const clock = { value: 0 };

function createFields() {
  const plane = new THREE.PlaneGeometry(2, 2);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = plane.index;
  geometry.setAttribute('position', plane.attributes.position);
  const attributes = {};
  for (const name of ['aPlace', 'aColor', 'aState']) {
    attributes[name] = new THREE.InstancedBufferAttribute(new Float32Array(FIELD_TOTAL * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, attributes[name]);
  }
  geometry.instanceCount = 0;
  const material = new THREE.ShaderMaterial({
    vertexShader: fieldVertex,
    fragmentShader: fieldFragment,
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
  mesh.renderOrder = 4;
  mesh.visible = false;
  return { mesh, geometry, material, attributes, count: 0 };
}

function putField(set, position, radius, color, alpha, mode, x, seed, extra) {
  if (set.count >= FIELD_TOTAL) return;
  const i = set.count;
  set.attributes.aPlace.setXYZW(i, position.x, position.y, position.z, radius);
  set.attributes.aColor.setXYZW(i, color[0], color[1], color[2], alpha);
  set.attributes.aState.setXYZW(i, mode, x, seed, extra);
  set.count += 1;
}

function putShield(set, body) {
  const a = body.ammo;
  if (!a || !a.shieldUntil || body.dead || !body.alive) return;
  const left = a.shieldUntil - game.time;
  if (left <= 0) return;
  const raise = Math.min(1, (body.fit.aux.duration - left) * 3);
  const blink = left < 1.2 ? 0.55 + 0.45 * Math.sin(game.time * 22) : 1;
  const own = body.team === game.player.team;
  putField(set, body.position, (body.kind === 'player' ? 8 : body.hitRadius || 8) * (1.15 + 0.25 * (1 - raise)), ENERGY.beam[own ? 'own' : 'foe'], (body.kind === 'player' ? 0.06 + 0.07 * body.barrier : 0.22 + 0.24 * body.barrier) * raise * blink, 1, 0, 0, body.kind === 'player' ? 8 : 5.2);
}

function writeFields(set) {
  set.count = 0;
  for (const f of fields) {
    if (!f.active) continue;
    const x = f.age / f.duration;
    const side = f.hostile ? 'foe' : 'own';
    const grow = 1 - (1 - x) ** 3;
    if (f.kind === 'emp') putField(set, f.position, Math.max(2, f.radius * grow), ENERGY.emp[side], (1 - x) ** 1.4 * 0.9, 0, x, f.seed, 0);
    else if (f.kind === 'burst') putField(set, f.position, Math.max(2, f.radius * grow), ENERGY.gravity[side], (1 - x) ** 1.6, 3, x, f.seed, 0);
    else if (f.kind === 'phase') putField(set, f.position, f.radius, ENERGY.gravity[side], (f.body && f.body.kind === 'player' ? 0.26 : 0.5) * Math.min(1, x * 6) * Math.min(1, (1 - x) * 5), 2, x, f.seed, 0);
    else putField(set, f.position, f.radius * (0.96 + 0.06 * x), ENERGY.beam[side], (1 - x) ** 2 * (f.body && f.body.kind === 'player' ? 0.22 : 0.55), MODE[f.kind] ?? 1, x, f.seed, 6);
  }
  putShield(set, game.player);
  for (const e of game.enemies) putShield(set, e);
  for (const w of wells) {
    if (!w.active) continue;
    const open = Math.min(1, w.age * 3) * (w.age > w.hold - 0.16 ? Math.max(0.05, (w.hold - w.age) / 0.16) : 1);
    putField(set, w.position, w.radius * 0.62, ENERGY.gravity[w.hostile ? 'foe' : 'own'], 1, 4, w.age, w.seed, open);
  }
  set.geometry.instanceCount = set.count;
  set.mesh.visible = set.count > 0;
  if (!set.count) return;
  for (const name in set.attributes) set.attributes[name].needsUpdate = true;
}

const ghostVertex = `
varying vec3 vNormal;
varying vec3 vView;
varying vec3 vLocal;
varying float vDepth;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vView = mv.xyz;
  vLocal = position;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const ghostFragment = `
uniform sampler2D depthTex;
uniform vec2 resolution;
uniform vec2 clipRange;
uniform vec3 tint;
uniform float fade;
uniform float time;
varying vec3 vNormal;
varying vec3 vView;
varying vec3 vLocal;
varying float vDepth;
void main() {
  float depth = texture2D(depthTex, gl_FragCoord.xy / resolution).r;
  float sceneZ = clipRange.x * clipRange.y / max(clipRange.y - depth * (clipRange.y - clipRange.x), 1e-4);
  if (sceneZ < vDepth - 0.3) discard;
  float rim = 1.0 - abs(dot(normalize(vNormal), normalize(vView)));
  float scan = 0.55 + 0.45 * sin(vLocal.y * 26.0 + vLocal.z * 5.0 - time * 14.0);
  float glitch = step(0.94, fract(sin(floor(vLocal.z * 2.2) * 43.1 + floor(time * 17.0) * 7.7) * 91.7));
  float v = (0.16 + 0.95 * rim * rim) * scan + glitch * 0.5;
  gl_FragColor = vec4(tint * v * fade, 0.3 * fade * (0.4 + 0.6 * rim));
}`;

function createGhosts() {
  const empty = new THREE.BufferGeometry();
  return Array.from({ length: GHOST_SLOTS }, () => {
    const material = new THREE.ShaderMaterial({
      vertexShader: ghostVertex,
      fragmentShader: ghostFragment,
      uniforms: { depthTex: particleUniforms.depthTex, resolution: particleUniforms.resolution, clipRange: particleUniforms.clipRange, tint: { value: new THREE.Color() }, fade: { value: 1 }, time: clock },
      depthTest: false,
      depthWrite: false,
      transparent: true,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    });
    const mesh = new THREE.Mesh(empty, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    mesh.visible = false;
    return mesh;
  });
}

function ghostShape(classId) {
  const known = lodShape(classId);
  if (known) return known;
  const url = SHIP_LOD_URLS[classId];
  const scene = loadedModel(url);
  if (scene) return ensureLodShape(classId, scene);
  loadModel(url).catch(() => {});
  return null;
}

function writeGhosts(meshes) {
  for (let i = 0; i < GHOST_SLOTS; i++) {
    const g = ghosts[i];
    const mesh = meshes[i];
    const shape = g.active ? ghostShape(g.classId) : null;
    mesh.visible = !!shape;
    if (!shape) continue;
    mesh.geometry = shape;
    mesh.position.copy(g.position);
    mesh.quaternion.copy(g.quaternion);
    const k = g.age / g.life;
    const u = mesh.material.uniforms;
    u.fade.value = Math.min(1, g.age * 5) * Math.min(1, (1 - k) * (g.bait ? 6 : 1.4)) * (g.bait ? 1.15 : 0.9);
    const c = ENERGY[g.bait ? 'pulse' : 'gravity'][g.hostile ? 'foe' : 'own'];
    u.tint.value.setRGB(c[0], c[1], c[2]);
  }
}

const droneColor = new THREE.Color();
const flameScale = new THREE.Vector3();

function writeDrones(body, flame) {
  let n = 0;
  for (const d of drones) {
    if (!d.active) continue;
    quat.setFromUnitVectors(Z_AXIS, d.forward);
    const size = Math.min(1, d.age * 2.5);
    matrix.compose(d.position, quat, flameScale.setScalar(size));
    body.setMatrixAt(n, matrix);
    flameScale.set(size, size, size * (1.4 + 0.3 * Math.sin(game.time * 60 + n)));
    matrix.compose(d.position, quat, flameScale);
    flame.setMatrixAt(n, matrix);
    const c = ENERGY.pulse[d.hostile ? 'foe' : 'own'];
    flame.setColorAt(n, droneColor.setRGB(c[0], c[1], c[2]).multiplyScalar(1.6));
    n += 1;
  }
  body.count = n;
  flame.count = n;
  body.visible = n > 0;
  flame.visible = n > 0;
  if (!n) return;
  body.instanceMatrix.needsUpdate = true;
  flame.instanceMatrix.needsUpdate = true;
  flame.instanceColor.needsUpdate = true;
}

function createBlasts() {
  const plane = new THREE.PlaneGeometry(2, 2);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = plane.index;
  geometry.setAttribute('position', plane.attributes.position);
  const place = new THREE.InstancedBufferAttribute(new Float32Array(BLAST_SLOTS * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const state = new THREE.InstancedBufferAttribute(new Float32Array(BLAST_SLOTS * 3), 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aPlace', place);
  geometry.setAttribute('aState', state);
  geometry.instanceCount = 0;
  const material = new THREE.ShaderMaterial({
    vertexShader: blastVertex,
    fragmentShader: blastFragment,
    uniforms: { ...particleUniforms },
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.visible = false;
  return { mesh, geometry, material, place, state };
}

function writeBlasts(set) {
  let n = 0;
  for (const b of blasts) {
    if (!b.active) continue;
    const x = b.age / b.duration;
    const grow = 1 - (1 - x) ** 3;
    set.place.setXYZW(n, b.position.x, b.position.y, b.position.z, Math.max(1, b.radius * (0.12 + 0.95 * grow)));
    set.state.setXYZ(n, x, b.kind === 'jam' ? 1 : 0, 0);
    n += 1;
  }
  set.geometry.instanceCount = n;
  set.mesh.visible = n > 0;
  if (!n) return;
  set.place.needsUpdate = true;
  set.state.needsUpdate = true;
}

export default function Ordnance() {
  const rocketMesh = useRef(null);
  const mineMesh = useRef(null);
  const droneMesh = useRef(null);
  const flameMesh = useRef(null);
  const assets = useMemo(
    () => ({
      rocket: rocketGeometry(),
      mine: mineGeometry(),
      metal: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.45, roughness: 0.5 }),
      waves: createBlasts(),
      drone: droneGeometry(),
      flame: new THREE.ConeGeometry(0.2, 1.1, 10, 1, true).rotateX(-Math.PI / 2).translate(0, 0, -1.75),
      flameMaterial: new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.DoubleSide }),
      bubbles: createFields(),
      holograms: createGhosts(),
    }),
    [],
  );

  useEffect(() => {
    const { rocket, mine, metal, waves, drone, flame, flameMaterial, bubbles, holograms } = assets;
    particleScene.add(waves.mesh, bubbles.mesh, ...holograms);
    return () => {
      particleScene.remove(waves.mesh, bubbles.mesh, ...holograms);
      drone.dispose();
      flame.dispose();
      flameMaterial.dispose();
      bubbles.geometry.dispose();
      bubbles.material.dispose();
      for (const m of holograms) m.material.dispose();
      waves.geometry.dispose();
      waves.material.dispose();
      rocket.dispose();
      mine.dispose();
      metal.dispose();
    };
  }, [assets]);

  useFrame((_, delta) => {
    const dt = game.paused ? 0 : Math.min(delta, 0.05);
    if (game.input.aux) {
      game.input.aux = false;
      if (!game.paused) triggerAux(game.player);
    }
    updateOrdnance(dt);

    const rm = rocketMesh.current;
    const mm = mineMesh.current;
    if (!rm || !mm) return;
    let n = 0;
    for (const r of rockets) {
      if (!r.active) continue;
      matrix.compose(r.position, quat.setFromUnitVectors(Z_AXIS, r.direction), ONE);
      rm.setMatrixAt(n, matrix);
      n += 1;
    }
    rm.count = n;
    if (n) rm.instanceMatrix.needsUpdate = true;
    n = 0;
    for (const m of mines) {
      if (!m.active) continue;
      matrix.compose(m.position, quat.setFromAxisAngle(Y_AXIS, m.spin), ONE);
      mm.setMatrixAt(n, matrix);
      n += 1;
    }
    mm.count = n;
    if (n) mm.instanceMatrix.needsUpdate = true;
    writeBlasts(assets.waves);
    clock.value = game.time % 1000;
    assets.bubbles.material.uniforms.power.value = game.mode === 'fleet' ? 0.55 : 1;
    writeFields(assets.bubbles);
    writeGhosts(assets.holograms);
    if (droneMesh.current && flameMesh.current) writeDrones(droneMesh.current, flameMesh.current);
  });

  return (
    <>
      <instancedMesh ref={rocketMesh} args={[assets.rocket, assets.metal, ROCKET_SLOTS]} frustumCulled={false} />
      <instancedMesh ref={mineMesh} args={[assets.mine, assets.metal, MINE_SLOTS]} frustumCulled={false} />
      <instancedMesh ref={droneMesh} args={[assets.drone, assets.metal, DRONE_SLOTS]} frustumCulled={false} />
      <instancedMesh ref={flameMesh} args={[assets.flame, assets.flameMaterial, DRONE_SLOTS]} frustumCulled={false} />
    </>
  );
}
