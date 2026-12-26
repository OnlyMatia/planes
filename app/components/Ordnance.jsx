'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { game } from './game.js';
import { BLAST_SLOTS, blasts, MINE_SLOTS, mines, ROCKET_SLOTS, rockets, updateOrdnance, useAux as triggerAux } from './ordnance.js';
import { particleScene, particleUniforms } from './particles.js';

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
  const assets = useMemo(
    () => ({
      rocket: rocketGeometry(),
      mine: mineGeometry(),
      metal: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.45, roughness: 0.5 }),
      waves: createBlasts(),
    }),
    [],
  );

  useEffect(() => {
    const { rocket, mine, metal, waves } = assets;
    particleScene.add(waves.mesh);
    return () => {
      particleScene.remove(waves.mesh);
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
  });

  return (
    <>
      <instancedMesh ref={rocketMesh} args={[assets.rocket, assets.metal, ROCKET_SLOTS]} frustumCulled={false} />
      <instancedMesh ref={mineMesh} args={[assets.mine, assets.metal, MINE_SLOTS]} frustumCulled={false} />
    </>
  );
}
