'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { env } from './environment.js';
import { game } from './game.js';
import { SHIP_LAYOUT } from './modelLayout.js';
import { MAX_AI } from './modes.js';
import { particleScene, particleUniforms } from './particles.js';
import { skyGLSL } from './sky.js';

const SLOTS = (MAX_AI + 1) * 3;
const HEAVY_SCALE = 3;

const vertexShader = `
attribute vec4 place;
attribute vec4 tint;
uniform vec3 camPos;
uniform sampler2D cloudColorTex;
uniform sampler2D cloudInfoTex;
uniform float hasClouds;
uniform vec2 resolution;
uniform float power;
varying vec2 vQuad;
varying vec3 vColor;
${skyGLSL}
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vQuad = position.xy;
  vColor = vec3(0.0);
  if (place.w <= 0.0) return;
  vec4 v = viewMatrix * vec4(place.xyz, 1.0);
  float dist = length(v.xyz);
  if (v.z > -1.0 || dist > 5200.0) return;
  vec4 c = projectionMatrix * v;
  vec2 uv = c.xy / c.w * 0.5 + 0.5;
  float cover = 1.0;
  if (hasClouds > 0.5) {
    vec4 cl = texture2D(cloudColorTex, uv);
    float cd = texture2D(cloudInfoTex, uv).r;
    if (cd > 0.0 && cd < dist) cover = cl.a;
  }
  vec3 airT;
  aerialPerspective(camPos, place.xyz, airT);
  float size = max(place.w, dist * 0.0052);
  v.xy += position.xy * size;
  v.z += 0.6;
  gl_Position = projectionMatrix * v;
  vColor = tint.rgb * tint.a * power * cover * airT * smoothstep(5200.0, 2600.0, dist);
}`;

const fragmentShader = `
uniform sampler2D depthTex;
uniform vec2 resolution;
varying vec2 vQuad;
varying vec3 vColor;
void main() {
  if (texture2D(depthTex, gl_FragCoord.xy / resolution).r < gl_FragCoord.z) discard;
  float r = dot(vQuad, vQuad);
  if (r > 1.0) discard;
  float glow = exp(-r * 9.0) * 0.2 + exp(-r * 90.0) * 2.4;
  gl_FragColor = vec4(vColor * glow * (1.0 - r), 0.0);
}`;

const point = new THREE.Vector3();
const COLORS = [
  [0.12, 1, 0.34],
  [1, 0.08, 0.06],
  [1, 1, 1],
];

export default function NavLights() {
  const { mesh, place, tint, power } = useMemo(() => {
    const quad = new THREE.PlaneGeometry(2, 2);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute('position', quad.attributes.position);
    const a = new THREE.InstancedBufferAttribute(new Float32Array(SLOTS * 4), 4).setUsage(THREE.DynamicDrawUsage);
    const b = new THREE.InstancedBufferAttribute(new Float32Array(SLOTS * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('place', a);
    geometry.setAttribute('tint', b);
    geometry.instanceCount = SLOTS;
    const strength = { value: 0 };
    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { ...particleUniforms, power: strength },
      depthTest: false,
      depthWrite: false,
      transparent: true,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    });
    const m = new THREE.Mesh(geometry, material);
    m.frustumCulled = false;
    m.renderOrder = 40;
    return { mesh: m, place: a, tint: b, power: strength };
  }, []);

  useEffect(() => {
    particleScene.add(mesh);
    return () => {
      particleScene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    };
  }, [mesh]);

  useFrame(() => {
    const amount = Math.min(1, env.night + env.dusk * 0.55 + env.rain * 0.45);
    power.value = 0.5 + 4.2 * amount;
    mesh.visible = amount > 0.04;
    if (!mesh.visible) return;
    const p = place.array;
    const c = tint.array;
    let k = 0;
    const put = (body, id, scale, seed) => {
      const layout = SHIP_LAYOUT[id];
      const tips = layout?.wingtips;
      if (!tips || tips.length < 2) return;
      const beat = (game.time + seed * 0.37) % 1.3;
      const strobe = beat < 0.06 || (beat > 0.16 && beat < 0.22) ? 5 : 0;
      for (let i = 0; i < 3; i++) {
        if (i < 2) point.set(...tips[tips[0][0] < 0 ? i : 1 - i]);
        else {
          point.set(...tips[0]);
          point.x = 0;
          point.y += 1.1;
          point.z -= 1.4;
        }
        point.multiplyScalar(scale).applyQuaternion(body.hitQuat).add(body.position);
        const o = k * 4;
        p[o] = point.x;
        p[o + 1] = point.y;
        p[o + 2] = point.z;
        p[o + 3] = i === 2 && !strobe ? 0 : 0.38 * scale;
        c[o] = COLORS[i][0];
        c[o + 1] = COLORS[i][1];
        c[o + 2] = COLORS[i][2];
        c[o + 3] = i === 2 ? strobe : 1;
        k++;
      }
    };
    const player = game.player;
    if (!player.dead) put(player, player.fit?.classId, 1, 0);
    for (let i = 0; i < game.enemies.length && k < SLOTS - 2; i++) {
      const e = game.enemies[i];
      if (e.alive) put(e, e.cls.id, e.role === 'heavy' ? HEAVY_SCALE : 1, i + 1);
    }
    for (let i = k; i < SLOTS; i++) p[i * 4 + 3] = 0;
    place.needsUpdate = true;
    tint.needsUpdate = true;
  }, 0.45);

  return null;
}
