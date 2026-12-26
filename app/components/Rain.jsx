'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { CLOUD } from './cloudParams.js';
import { env } from './environment.js';
import { game } from './game.js';
import { particleScene, particleUniforms } from './particles.js';
import { skyGLSL } from './sky.js';

const COUNTS = { low: 2200, medium: 5500, high: 11000 };
const FALL = new THREE.Vector3(7, -34, 3);

const vertexShader = `
attribute vec4 seed;
uniform vec3 camPos;
uniform vec3 offset;
uniform vec3 streak;
uniform float amount;
varying vec2 vQuad;
varying float vFade;
${skyGLSL}

const vec3 BOX = vec3(64.0, 44.0, 64.0);

void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vQuad = position.xy;
  vFade = 0.0;
  if (seed.w > amount) return;
  vec3 local = (fract(seed.xyz + offset / BOX) - 0.5) * BOX;
  vec3 a = local - streak * 0.5;
  vec3 b = local + streak * 0.5;
  vec4 va = viewMatrix * vec4(camPos + a, 1.0);
  vec4 vb = viewMatrix * vec4(camPos + b, 1.0);
  if (va.z > -0.6 || vb.z > -0.6) return;
  vec3 mid = mix(va.xyz, vb.xyz, position.y * 0.5 + 0.5);
  vec2 along = vb.xy / -vb.z - va.xy / -va.z;
  float len = max(length(along), 1e-5);
  vec2 side = vec2(-along.y, along.x) / len;
  float dist = -mid.z;
  float width = 0.004 + dist * 0.0005;
  mid.xy += side * position.x * width;
  gl_Position = projectionMatrix * vec4(mid, 1.0);
  vFade = smoothstep(34.0, 14.0, dist) * smoothstep(2.0, 9.0, dist) * (0.5 + 0.5 * fract(seed.w * 91.7));
}`;

const fragmentShader = `
varying vec2 vQuad;
varying float vFade;
uniform float amount;
uniform sampler2D depthTex;
uniform vec2 resolution;
${skyGLSL}
void main() {
  if (texture2D(depthTex, gl_FragCoord.xy / resolution).r < gl_FragCoord.z) discard;
  float edge = (1.0 - vQuad.x * vQuad.x) * (1.0 - pow(abs(vQuad.y), 3.0));
  float alpha = edge * vFade * 0.2;
  if (alpha < 0.002) discard;
  vec3 color = (ambSky * 1.9 + airAmbient * 1.2 + scatterE * 0.01) + vec3(0.8, 0.86, 1.0) * envFlash * 6.0;
  gl_FragColor = vec4(color * alpha, alpha * 0.7);
}`;

const previous = new THREE.Vector3();
const relative = new THREE.Vector3();

export default function Rain({ quality = 'high' }) {
  const count = COUNTS[quality] || COUNTS.high;
  const state = useRef({ ready: false });

  const { mesh, uniforms } = useMemo(() => {
    const quad = new THREE.PlaneGeometry(2, 2);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = quad.index;
    geometry.setAttribute('position', quad.attributes.position);
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
    geometry.instanceCount = count;
    const own = { offset: { value: new THREE.Vector3() }, streak: { value: new THREE.Vector3(0, 1, 0) }, amount: { value: 0 } };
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
    const m = new THREE.Mesh(geometry, material);
    m.frustumCulled = false;
    m.renderOrder = 50;
    m.visible = false;
    return { mesh: m, uniforms: own };
  }, [count]);

  useEffect(() => {
    particleScene.add(mesh);
    return () => {
      particleScene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    };
  }, [mesh]);

  useFrame(({ camera }, delta) => {
    const s = state.current;
    const p = camera.position;
    const below = 1 - THREE.MathUtils.smoothstep(p.y, CLOUD.bottom + 150, CLOUD.bottom + 900);
    const amount = env.rain * below;
    uniforms.amount.value = amount;
    mesh.visible = amount > 0.01;
    if (!s.ready || previous.distanceToSquared(p) > 40000) previous.copy(p);
    s.ready = true;
    const dt = game.paused ? 0 : Math.min(delta, 0.05);
    const o = uniforms.offset.value;
    o.x = (o.x + FALL.x * dt - (p.x - previous.x)) % 6400;
    o.y = (o.y + FALL.y * dt - (p.y - previous.y)) % 4400;
    o.z = (o.z + FALL.z * dt - (p.z - previous.z)) % 6400;
    if (dt > 0) {
      relative.copy(FALL).multiplyScalar(dt).sub(p).add(previous).multiplyScalar(0.012 / dt);
      const length = relative.length();
      if (length > 1e-4) uniforms.streak.value.copy(relative).multiplyScalar(Math.min(1, 1.9 / length));
    }
    previous.copy(p);
  }, 0.4);

  return null;
}
