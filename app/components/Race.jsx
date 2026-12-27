'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { game } from './game.js';
import { particleScene, particleUniforms } from './particles.js';
import { race } from './race.js';
import { syncRaceHud } from './RaceHud.jsx';
import { trackPoint } from './raceTrack.js';
import { skyGLSL } from './sky.js';

const RING_SLOTS = 3;
const DOT_SLOTS = 26;
const DOT_GAP = 42;
const FLASH_TIME = 0.55;
const ARCS = 96;

const blend = {
  depthTest: false,
  depthWrite: false,
  transparent: true,
  side: THREE.DoubleSide,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.ZeroFactor,
  blendDstAlpha: THREE.OneFactor,
};

const depthGLSL = `
uniform sampler2D depthTex;
uniform vec2 resolution;
bool hidden() {
  return texture2D(depthTex, gl_FragCoord.xy / resolution).r < gl_FragCoord.z;
}`;

const ringVertex = `
attribute vec4 shape;
attribute vec3 band;
attribute vec4 centre;
attribute vec4 right;
attribute vec4 top;
uniform vec3 camPos;
varying vec3 vBand;
varying vec4 vLook;
varying float vAir;
varying float vNight;
${skyGLSL}
void main() {
  vBand = band;
  vLook = vec4(right.w, top.w, 0.0, 0.0);
  float dist = distance(camPos, centre.xyz);
  float finish = step(1.5, right.w);
  float pass = top.w;
  float thick = max(2.5, dist * 0.0052) * mix(1.0, 3.6, finish);
  float size = centre.w * (1.0 + pass * 0.3);
  vec2 out2 = length(shape.xy) > 0.0 ? normalize(shape.xy) : vec2(0.0);
  vec2 flat2 = shape.xy * size + out2 * shape.z * thick;
  vec3 ahead = cross(top.xyz, right.xyz);
  vec3 p = centre.xyz + right.xyz * flat2.x + top.xyz * flat2.y + ahead * shape.w * mix(4.0, 9.0, finish);
  vec3 airT;
  aerialPerspective(camPos, p, airT);
  vAir = mix(1.0, dot(airT, vec3(0.333)), 0.45);
  vNight = nightAmount;
  vLook.z = smoothstep(0.0, 0.12, 1.0 - pass);
  vLook.w = dist;
  gl_Position = centre.w > 0.0 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const ringFragment = `
uniform float now;
varying vec3 vBand;
varying vec4 vLook;
varying float vAir;
varying float vNight;
${depthGLSL}
void main() {
  if (hidden()) discard;
  float state = vLook.x;
  float pass = vLook.y;
  float finish = step(1.5, state);
  float next = finish > 0.5 ? step(2.5, state) : step(0.5, state);
  float power = mix(2.7, 1.3, vNight) * mix(0.45, 1.0, next);
  vec3 amber = vec3(1.0, 0.4, 0.045);
  vec3 glow;
  float cover;
  if (finish > 0.5) {
    vec2 cell = vec2(floor(vBand.x * 48.0), floor(vBand.y * 2.0));
    float lit = mod(cell.x + cell.y, 2.0);
    float chevron = step(1.5, vBand.z);
    glow = mix(vec3(0.012), vec3(1.0, 0.97, 0.9) * power * 0.62, max(lit, chevron));
    cover = 0.96;
  } else {
    float side = abs(vBand.y * 2.0 - 1.0);
    float px = max(fwidth(vBand.y) * 2.0, 1e-4);
    float core = 1.0 - smoothstep(0.62 - px, 0.62 + px, side);
    float along = vBand.x * 24.0;
    float gap = max(0.06, fwidth(along));
    float bar = smoothstep(0.0, gap, fract(along)) * smoothstep(0.0, gap, 1.0 - fract(along));
    float run = pow(1.0 - fract(vBand.x * 3.0 - now * 0.9), 5.0);
    float chevron = step(1.5, vBand.z);
    float inner = step(0.5, vBand.z) * (1.0 - chevron);
    float beat = 0.55 + 0.45 * sin(now * 7.0);
    float light = mix(mix(core * bar * (0.8 + 1.5 * run * next), 0.32 * bar, inner), 0.75 + 0.75 * beat * next, chevron);
    glow = amber * light * power + vec3(1.0, 0.8, 0.5) * core * run * next * (1.0 - inner) * (1.0 - chevron) * power * 0.35;
    glow += vec3(0.01, 0.009, 0.008);
    cover = mix(mix(0.88, 0.6, inner), 0.92, chevron) * mix(0.75, 1.0, next);
  }
  float burst = pass > 0.0 ? 1.0 + 2.5 * (1.0 - pass) : 1.0;
  float fade = vLook.z * (pass > 0.0 ? (1.0 - pass) * (1.0 - pass) : 1.0) * smoothstep(3.0, 26.0, vLook.w);
  gl_FragColor = vec4(glow * burst * vAir * fade, cover * fade);
}`;

const beamVertex = `
attribute vec4 centre;
attribute vec2 look;
uniform vec3 camPos;
varying vec2 vQuad;
varying vec2 vLook;
varying float vNight;
${skyGLSL}
void main() {
  vQuad = position.xy;
  vLook = look;
  vNight = nightAmount;
  vec3 to = centre.xyz - camPos;
  float dist = length(to.xz);
  vec3 across = normalize(vec3(-to.z, 0.0, to.x));
  vec3 p = centre.xyz + across * position.x * max(7.0, dist * 0.0075);
  p.y += (position.y * 0.5 + 0.5) * centre.w;
  gl_Position = look.x > 0.0 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const beamFragment = `
uniform float now;
varying vec2 vQuad;
varying vec2 vLook;
varying float vNight;
${depthGLSL}
void main() {
  if (hidden()) discard;
  float x = abs(vQuad.x);
  float h = vQuad.y * 0.5 + 0.5;
  float line = exp(-x * x * 90.0);
  float halo = exp(-x * x * 7.0) * (1.0 - x);
  float rise = 0.75 + 0.25 * sin(h * 46.0 - now * 5.0);
  float fall = pow(1.0 - h, 1.6) * smoothstep(0.0, 0.02, h);
  float amount = (line * 0.85 + halo * 0.3) * fall * rise * vLook.x;
  vec3 tint = mix(vec3(1.0, 0.5, 0.1), vec3(1.0, 0.95, 0.88), vLook.y);
  gl_FragColor = vec4(tint * amount * mix(2.6, 0.9, vNight), amount * 0.55);
}`;

const dotVertex = `
attribute vec4 centre;
varying vec2 vQuad;
varying float vLight;
varying float vNight;
${skyGLSL}
void main() {
  vQuad = position.xy;
  vLight = centre.w;
  vNight = nightAmount;
  vec4 v = viewMatrix * vec4(centre.xyz, 1.0);
  float size = max(1.1, -v.z * 0.0042);
  v.xy += position.xy * size * vec2(1.7, 0.8);
  gl_Position = centre.w > 0.0 ? projectionMatrix * v : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const dotFragment = `
varying vec2 vQuad;
varying float vLight;
varying float vNight;
${depthGLSL}
void main() {
  if (hidden()) discard;
  float r = dot(vQuad, vQuad);
  if (r > 1.0) discard;
  float glow = exp(-r * 14.0) + exp(-r * 3.0) * 0.18 * (1.0 - r);
  float amount = glow * vLight;
  gl_FragColor = vec4(vec3(1.0, 0.55, 0.14) * amount * mix(3.0, 1.0, vNight), amount * 0.6);
}`;

function ringGeometry() {
  const shape = [];
  const band = [];
  const index = [];
  const strip = (kind, corners) => {
    const from = shape.length / 4;
    for (let i = 0; i <= ARCS; i++) {
      const a = (i / ARCS) * Math.PI * 2;
      for (let k = 0; k < 2; k++) {
        shape.push(Math.cos(a), Math.sin(a), corners[k][0], corners[k][1]);
        band.push(i / ARCS, k, kind);
      }
    }
    for (let i = 0; i < ARCS; i++) {
      const o = from + i * 2;
      index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
    }
  };
  strip(1, [[0, 0], [0, 1]]);
  strip(0, [[0, 0], [1, 0]]);
  const tip = 1.13;
  const wing = 0.115;
  const slim = 0.05;
  for (let q = 0; q < 4; q++) {
    const a = (q / 4) * Math.PI * 2 + Math.PI / 4;
    const c = Math.cos(a);
    const s = Math.sin(a);
    for (let row = 0; row < 2; row++) {
      const r = tip + row * 0.115;
      for (const side of [-1, 1]) {
        const from = shape.length / 4;
        for (const [along, across] of [[r, 0], [r + slim, 0], [r + wing + slim, side * wing], [r + wing, side * wing]]) {
          shape.push(c * along - s * across, s * along + c * across, 0, 0);
          band.push(0, 0.5, 2);
        }
        index.push(from, from + 1, from + 2, from, from + 2, from + 3);
      }
    }
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array((shape.length / 4) * 3), 3));
  g.setAttribute('shape', new THREE.Float32BufferAttribute(shape, 4));
  g.setAttribute('band', new THREE.Float32BufferAttribute(band, 3));
  g.setIndex(index);
  return g;
}

function instanced(geometry, name, count, size) {
  const a = new THREE.InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute(name, a);
  geometry.instanceCount = count;
  return a;
}

function quads() {
  const quad = new THREE.PlaneGeometry(2, 2);
  const g = new THREE.InstancedBufferGeometry();
  g.index = quad.index;
  g.setAttribute('position', quad.attributes.position);
  return g;
}

function build() {
  const now = { value: 0 };
  const make = (geometry, vertexShader, fragmentShader, order) => {
    const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ ...blend, vertexShader, fragmentShader, uniforms: { ...particleUniforms, now } }));
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    return mesh;
  };
  const ringShape = ringGeometry();
  const beamShape = quads();
  const dotShape = quads();
  const kit = {
    now,
    ringCentre: instanced(ringShape, 'centre', RING_SLOTS, 4),
    ringRight: instanced(ringShape, 'right', RING_SLOTS, 4),
    ringTop: instanced(ringShape, 'top', RING_SLOTS, 4),
    beamCentre: instanced(beamShape, 'centre', 1, 4),
    beamLook: instanced(beamShape, 'look', 1, 2),
    dotCentre: instanced(dotShape, 'centre', DOT_SLOTS, 4),
  };
  kit.meshes = [make(beamShape, beamVertex, beamFragment, 24), make(dotShape, dotVertex, dotFragment, 25), make(ringShape, ringVertex, ringFragment, 26)];
  return kit;
}

const spot = new THREE.Vector3();

function putRing(kit, slot, gate, state, pass) {
  const o = slot * 4;
  const c = kit.ringCentre.array;
  c[o + 3] = gate ? gate.radius : 0;
  if (!gate) return;
  gate.position.toArray(c, o);
  gate.right.toArray(kit.ringRight.array, o);
  gate.up.toArray(kit.ringTop.array, o);
  kit.ringRight.array[o + 3] = state;
  kit.ringTop.array[o + 3] = pass;
}

function putRings(kit) {
  const { gates } = race.track;
  const i = race.me.gate;
  const next = gates[i];
  const after = gates[i + 1];
  putRing(kit, 0, after, after?.last ? 2 : 0, 0);
  putRing(kit, 1, next, next?.last ? 3 : 1, 0);
  const pass = (game.time - race.passed.at) / FLASH_TIME;
  const old = pass > 0 && pass < 1 ? gates[race.passed.gate] : null;
  putRing(kit, 2, old, old?.last ? 3 : 1, Math.max(0.001, pass));
  for (const a of [kit.ringCentre, kit.ringRight, kit.ringTop]) a.needsUpdate = true;
}

function putBeam(kit, camera) {
  const gate = race.track.gates[race.me.gate];
  const look = kit.beamLook.array;
  look[0] = 0;
  if (gate) {
    const d = gate.position.distanceTo(camera.position);
    look[0] = Math.max(race.missed ? 0.7 : 0, THREE.MathUtils.smoothstep(d, 260, 620));
    look[1] = gate.last ? 1 : 0;
    spot.copy(gate.position).addScaledVector(gate.up, gate.radius + 3).toArray(kit.beamCentre.array, 0);
    kit.beamCentre.array[3] = 760;
  }
  kit.beamCentre.needsUpdate = true;
  kit.beamLook.needsUpdate = true;
}

function putDots(kit) {
  const c = kit.dotCentre.array;
  const gate = race.track.gates[race.me.gate];
  const s = race.me.s;
  const first = Math.ceil((s + 50) / DOT_GAP) * DOT_GAP;
  for (let i = 0; i < DOT_SLOTS; i++) {
    const o = i * 4;
    const at = first + i * DOT_GAP;
    c[o + 3] = 0;
    if (!gate || race.missed || at > gate.s - 25) continue;
    trackPoint(race.track, at, spot);
    const near = Math.min(1, (at - s - 40) / 90);
    const far = 1 - i / (DOT_SLOTS - 1);
    c[o] = spot.x;
    c[o + 1] = spot.y - 9;
    c[o + 2] = spot.z;
    c[o + 3] = near * (0.25 + 0.6 * far);
  }
  kit.dotCentre.needsUpdate = true;
}

export default function Race() {
  const kit = useMemo(build, []);

  useEffect(() => {
    for (const m of kit.meshes) particleScene.add(m);
    return () => {
      for (const m of kit.meshes) {
        particleScene.remove(m);
        m.geometry.dispose();
        m.material.dispose();
      }
    };
  }, [kit]);

  useFrame(({ camera, size }) => {
    const on = !!race.track && game.mode === 'race';
    for (const m of kit.meshes) m.visible = on;
    if (!on) return;
    kit.now.value = game.time;
    putRings(kit);
    putBeam(kit, camera);
    putDots(kit);
    if (!game.mapOpen) syncRaceHud(camera, size);
  }, 0.4);

  return null;
}
