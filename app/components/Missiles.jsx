'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { game } from './game.js';
import { fireMissile, MISSILE_SLOTS, missileQuaternion, missiles, updateLock, updateMissiles } from './missiles.js';

const nozzle = new THREE.Vector3();
const scale = new THREE.Vector3();
const quat = new THREE.Quaternion();
const matrix = new THREE.Matrix4();

const flameVertex = `
varying float vAlong;
void main() {
  vAlong = uv.y;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;

const flameFragment = `
varying float vAlong;
void main() {
  vec3 color = mix(vec3(17.0, 13.0, 8.0), vec3(9.0, 2.8, 0.5), smoothstep(0.0, 0.75, vAlong));
  gl_FragColor = vec4(color * (1.0 - 0.6 * vAlong), 1.0);
}`;

const SKIN = new THREE.Color('#c9ccd0');
const SEEKER = new THREE.Color('#22262c');
const BAND = new THREE.Color('#b9952f');
const FIN = new THREE.Color('#8f949b');

function paint(geometry, color) {
  const n = geometry.attributes.position.count;
  const data = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) color.toArray(data, i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(data, 3));
  return geometry;
}

function bodyGeometry() {
  const parts = [
    paint(new THREE.CylinderGeometry(0.15, 0.15, 2.1, 12).rotateX(Math.PI / 2), SKIN),
    paint(new THREE.CylinderGeometry(0.154, 0.154, 0.1, 12).rotateX(Math.PI / 2).translate(0, 0, 0.62), BAND),
    paint(new THREE.ConeGeometry(0.15, 0.55, 12).rotateX(Math.PI / 2).translate(0, 0, 1.32), SEEKER),
    paint(new THREE.CylinderGeometry(0.1, 0.13, 0.16, 12).rotateX(-Math.PI / 2).translate(0, 0, -1.12), SEEKER),
    paint(new THREE.BoxGeometry(0.95, 0.025, 0.4).translate(0, 0, -0.82), FIN),
    paint(new THREE.BoxGeometry(0.025, 0.95, 0.4).translate(0, 0, -0.82), FIN),
    paint(new THREE.BoxGeometry(0.6, 0.02, 0.22).translate(0, 0, 0.4), FIN),
    paint(new THREE.BoxGeometry(0.02, 0.6, 0.22).translate(0, 0, 0.4), FIN),
  ];
  const merged = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  return merged;
}

export default function Missiles() {
  const bodies = useRef(null);
  const flames = useRef(null);
  const body = useMemo(bodyGeometry, []);
  const flame = useMemo(() => new THREE.ConeGeometry(0.12, 1, 10, 4, true).rotateX(-Math.PI / 2).translate(0, 0, -0.5), []);
  const bodyMaterial = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.45 }), []);
  const flameMaterial = useMemo(() => new THREE.ShaderMaterial({ vertexShader: flameVertex, fragmentShader: flameFragment, side: THREE.DoubleSide }), []);

  useEffect(
    () => () => {
      body.dispose();
      flame.dispose();
      bodyMaterial.dispose();
      flameMaterial.dispose();
    },
    [body, flame, bodyMaterial, flameMaterial],
  );

  useFrame((_, delta) => {
    const dt = game.paused ? 0 : Math.min(delta, 0.05);
    updateLock(dt);
    if (game.input.missile) {
      game.input.missile = false;
      if (!game.paused) fireMissile();
    }
    updateMissiles(dt);

    if (!bodies.current || !flames.current) return;
    let count = 0;
    let burning = 0;
    for (const m of missiles) {
      if (!m.active) continue;
      const k = m.seeker.scale;
      missileQuaternion(m, quat);
      matrix.compose(m.position, quat, scale.setScalar(k));
      bodies.current.setMatrixAt(count, matrix);
      count += 1;
      if (!m.burning) continue;
      const length = (1.9 + 0.35 * Math.sin(game.time * 71 + count * 2.1)) * k;
      nozzle.set(0, 0, -1.18 * k).applyQuaternion(quat).add(m.position);
      matrix.compose(nozzle, quat, scale.set(k, k, length));
      flames.current.setMatrixAt(burning, matrix);
      burning += 1;
    }
    bodies.current.count = count;
    flames.current.count = burning;
    if (count) bodies.current.instanceMatrix.needsUpdate = true;
    if (burning) flames.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      <instancedMesh ref={bodies} args={[body, bodyMaterial, MISSILE_SLOTS]} frustumCulled={false} />
      <instancedMesh ref={flames} args={[flame, flameMaterial, MISSILE_SLOTS]} frustumCulled={false} />
    </>
  );
}
