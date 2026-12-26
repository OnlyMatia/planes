'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { game } from './game.js';
import { particleScene, particleUniforms } from './particles.js';
import { skyGLSL } from './sky.js';

const SAMPLES = 150;
const SPACING = 0.032;
const LIFE = SAMPLES * SPACING;
export const TRAIL_COLORS = { orange: '#ff6a00', blue: '#18a4ff' };

const vertexShader = `
attribute vec4 place;
attribute vec2 uvw;
uniform float now;
uniform vec3 camPos;
uniform sampler2D cloudColorTex;
uniform sampler2D cloudInfoTex;
uniform float hasClouds;
varying vec2 vBand;
varying float vAge;
varying float vVeil;
varying float vNear;
${skyGLSL}
void main() {
  vBand = uvw;
  vAge = (now - place.w) / ${LIFE.toFixed(3)};
  vVeil = 1.0;
  vec4 v = viewMatrix * vec4(place.xyz, 1.0);
  vNear = -v.z;
  gl_Position = projectionMatrix * v;
  if (hasClouds > 0.5) {
    vec2 uv = clamp(gl_Position.xy / max(gl_Position.w, 1e-3) * 0.5 + 0.5, vec2(0.0), vec2(1.0));
    float cloudDist = textureLod(cloudInfoTex, uv, 0.0).r;
    float dist = length(v.xyz);
    float hide = smoothstep(cloudDist * 0.85, cloudDist * 1.15, dist);
    vVeil = mix(1.0, textureLod(cloudColorTex, uv, 0.0).a, hide);
  }
}`;

const fragmentShader = `
uniform sampler2D depthTex;
uniform vec2 resolution;
uniform vec3 color;
uniform float power;
uniform float now;
varying vec2 vBand;
varying float vAge;
varying float vVeil;
varying float vNear;
void main() {
  if (vAge >= 1.0 || vAge < -0.05) discard;
  if (texture2D(depthTex, gl_FragCoord.xy / resolution).r < gl_FragCoord.z) discard;
  float edge = abs(vBand.x * 2.0 - 1.0);
  float px = max(fwidth(edge), 1e-4);
  float rim = smoothstep(1.0 - max(0.045, px * 1.6), 1.0 - px * 0.3, edge);
  float halo = pow(edge, 7.0) * 0.4;
  float fade = pow(1.0 - clamp(vAge, 0.0, 1.0), 1.35);
  float flow = 0.72 + 0.28 * sin(vBand.y * 34.0 - now * 9.0);
  float away = smoothstep(14.0, 60.0, vNear);
  float sheet = 0.11 * flow * (0.4 + 0.6 * (1.0 - edge)) * away;
  float born = smoothstep(0.0, 0.03, vAge);
  float amount = fade * vVeil * (0.3 + 0.7 * born);
  float cover = clamp(rim * 0.92 + halo * 0.55 * (0.3 + 0.7 * away) + sheet * 1.5, 0.0, 0.95) * amount;
  vec3 glow = color * (sheet * 2.2 + halo * 1.7 * (0.3 + 0.7 * away)) + mix(color, vec3(1.0), 0.03) * rim * 3.4;
  gl_FragColor = vec4(glow * amount * power, cover);
}`;

const left = new THREE.Vector3();
const right = new THREE.Vector3();
const last = new THREE.Vector3();
const ahead = new THREE.Vector3();

export default function LightTrail({ wingtips, trail }) {
  const on = !!trail && trail.id !== 'off';
  const color = on ? TRAIL_COLORS[trail.id] || trail.color : null;

  const kit = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    const place = new THREE.BufferAttribute(new Float32Array(SAMPLES * 2 * 4), 4).setUsage(THREE.DynamicDrawUsage);
    const uvw = new THREE.BufferAttribute(new Float32Array(SAMPLES * 2 * 2), 2).setUsage(THREE.DynamicDrawUsage);
    const index = [];
    for (let i = 0; i < SAMPLES - 1; i++) {
      const a = i * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SAMPLES * 2 * 3), 3));
    geometry.setAttribute('place', place);
    geometry.setAttribute('uvw', uvw);
    geometry.setIndex(index);
    geometry.setDrawRange(0, 0);
    const own = { now: { value: 0 }, color: { value: new THREE.Color() }, power: { value: 1 } };
    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { ...particleUniforms, ...own },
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
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 30;
    mesh.visible = false;
    return { mesh, place, uvw, own, count: 0, at: -10, travel: 0 };
  }, []);

  useEffect(() => {
    if (color) kit.own.color.value.set(color);
  }, [kit, color]);

  useEffect(() => {
    particleScene.add(kit.mesh);
    return () => {
      particleScene.remove(kit.mesh);
      kit.mesh.geometry.dispose();
      kit.mesh.material.dispose();
    };
  }, [kit]);

  useFrame(() => {
    const p = game.player;
    const k = kit;
    if (!on || !p.fit || !wingtips?.length) {
      k.count = 0;
      k.mesh.visible = false;
      return;
    }
    const t = game.time;
    if (t < k.at) k.count = 0;
    if (t === 0) {
      ahead.set(0, 0, 1).applyQuaternion(p.hitQuat);
      left.copy(wingtips[0]).applyQuaternion(p.hitQuat).add(p.position);
      right.copy(wingtips[1] || wingtips[0]).applyQuaternion(p.hitQuat).add(p.position);
      for (let i = 0; i < SAMPLES; i++) {
        const o = i * 8;
        const back = i * 1.1;
        k.place.array.set([left.x - ahead.x * back, left.y - ahead.y * back, left.z - ahead.z * back, -i * SPACING * 1.1, right.x - ahead.x * back, right.y - ahead.y * back, right.z - ahead.z * back, -i * SPACING * 1.1], o);
        k.uvw.array.set([0, -back * 0.004, 1, -back * 0.004], i * 4);
      }
      k.place.needsUpdate = true;
      k.uvw.needsUpdate = true;
      k.own.now.value = 0;
      k.own.power.value = 1;
      k.count = 0;
      k.at = 0;
      last.copy(p.position);
      k.mesh.geometry.setDrawRange(0, (SAMPLES - 1) * 6);
      k.mesh.visible = !p.dead;
      return;
    }
    left.copy(wingtips[0]).applyQuaternion(p.hitQuat).add(p.position);
    right.copy(wingtips[1] || wingtips[0]).applyQuaternion(p.hitQuat).add(p.position);
    if (k.count && (last.distanceToSquared(p.position) > 14400 || p.dead)) k.count = 0;
    if (p.dead) {
      k.mesh.visible = false;
      return;
    }
    const a = k.place.array;
    const b = k.uvw.array;
    if (!k.count || t - k.at >= SPACING) {
      const n = Math.min(k.count, SAMPLES - 1);
      a.copyWithin(8, 0, n * 8);
      b.copyWithin(4, 0, n * 4);
      k.count = n + 1;
      k.at = t;
    }
    k.travel += last.distanceTo(p.position) * 0.004;
    last.copy(p.position);
    a[0] = left.x;
    a[1] = left.y;
    a[2] = left.z;
    a[3] = t;
    a[4] = right.x;
    a[5] = right.y;
    a[6] = right.z;
    a[7] = t;
    b[0] = 0;
    b[1] = k.travel;
    b[2] = 1;
    b[3] = k.travel;
    k.place.needsUpdate = true;
    k.uvw.needsUpdate = true;
    k.own.now.value = t;
    k.own.power.value = 0.8 + 0.5 * Math.min(1, p.boost || 0);
    k.mesh.geometry.setDrawRange(0, Math.max(0, k.count - 1) * 6);
    k.mesh.visible = k.count > 1;
  }, 0.42);

  return null;
}
