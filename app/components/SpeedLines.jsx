'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { env } from './environment.js';
import { game } from './game.js';

const COUNT = 220;
const BOX = new THREE.Vector3(90, 60, 170);

const vertexShader = `
attribute vec4 seed;
uniform vec3 box;
uniform vec3 shift;
uniform vec3 heading;
uniform float stretch;
uniform float strength;
uniform float pixel;
varying float vFade;
varying vec2 vCorner;

void main() {
  vec3 p = mod(seed.xyz * box - shift, box) - box * 0.5;
  vec3 center = cameraPosition + p + heading * 26.0;
  vec3 toCam = normalize(cameraPosition - center);
  vec3 side = cross(heading, toCam);
  float across = length(side);
  side /= max(across, 1e-3);
  float d = length(cameraPosition - center);
  float thin = 0.012 + 0.0011 * d;
  float width = max(thin, d * pixel * 2.4);
  vec3 world = center + heading * position.y * stretch * (0.6 + 0.8 * seed.w) + side * position.x * width;
  vCorner = position.xy * 2.0;
  vec3 local = p / (box * 0.5);
  float edge = (1.0 - smoothstep(0.7, 1.0, abs(local.x))) * (1.0 - smoothstep(0.7, 1.0, abs(local.y))) * (1.0 - smoothstep(0.75, 1.0, abs(local.z)));
  vFade = strength * edge * smoothstep(5.0, 13.0, d) * smoothstep(0.08, 0.3, across) * (0.35 + 0.65 * seed.w) * min(1.0, 1.6 * thin / width);
  gl_Position = vFade > 0.002 ? projectionMatrix * viewMatrix * vec4(world, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const fragmentShader = `
uniform vec3 tint;
varying float vFade;
varying vec2 vCorner;

void main() {
  float a = (1.0 - abs(vCorner.x)) * (1.0 - vCorner.y * vCorner.y);
  gl_FragColor = vec4(tint * a * vFade, 1.0);
}`;

export default function SpeedLines() {
  const mesh = useMemo(() => {
    const geometry = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    geometry.setAttribute('position', quad.attributes.position);
    geometry.setIndex(quad.index);
    const seeds = new Float32Array(COUNT * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
    geometry.instanceCount = COUNT;
    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        box: { value: BOX },
        shift: { value: new THREE.Vector3() },
        heading: { value: new THREE.Vector3(0, 0, 1) },
        stretch: { value: 1 },
        strength: { value: 0 },
        pixel: { value: 0.001 },
        tint: { value: new THREE.Color(1, 1, 1) },
      },
    });
    const made = new THREE.Mesh(geometry, material);
    made.frustumCulled = false;
    made.visible = false;
    return made;
  }, []);

  useEffect(
    () => () => {
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
    [mesh],
  );

  useFrame(({ camera, size, viewport }) => {
    const p = game.player;
    const rush = p.dead || game.time === 0 ? 0 : p.rush || 0;
    mesh.visible = rush > 0.12;
    if (!mesh.visible) return;
    const u = mesh.material.uniforms;
    const speed = p.velocity.length();
    u.shift.value.set(camera.position.x % BOX.x, camera.position.y % BOX.y, camera.position.z % BOX.z);
    u.heading.value.copy(p.velocity).divideScalar(Math.max(speed, 1));
    u.stretch.value = 1.5 + speed * 0.045;
    u.pixel.value = 2 / (camera.projectionMatrix.elements[5] * Math.max(size.height * viewport.dpr, 1));
    u.strength.value = rush * rush * 0.55 * (1 - 0.7 * p.zoom);
    const bright = game.mode === 'fleet' ? 0.9 : 0.25 + 3.2 * env.day;
    u.tint.value.setRGB(bright, bright * 1.03, bright * 1.08);
  });

  return <primitive object={mesh} />;
}
