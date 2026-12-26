'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CHARGE_COOLDOWN, dropCharge } from './charges.js';
import { SHIP_CLASSES } from './classes.js';
import { game } from './game.js';
import { fireMissile, lock, MISSILE_SLOTS, missiles, updateLock, updateMissiles } from './missiles.js';

const Z = new THREE.Vector3(0, 0, 1);
const dir = new THREE.Vector3();
const drop = new THREE.Vector3();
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

function bodyGeometry() {
  const parts = [
    new THREE.CylinderGeometry(0.15, 0.15, 2.1, 12).rotateX(Math.PI / 2),
    new THREE.ConeGeometry(0.15, 0.55, 12).rotateX(Math.PI / 2).translate(0, 0, 1.32),
    new THREE.CylinderGeometry(0.1, 0.13, 0.16, 12).rotateX(-Math.PI / 2).translate(0, 0, -1.12),
    new THREE.BoxGeometry(0.95, 0.025, 0.4).translate(0, 0, -0.82),
    new THREE.BoxGeometry(0.025, 0.95, 0.4).translate(0, 0, -0.82),
    new THREE.BoxGeometry(0.6, 0.02, 0.22).translate(0, 0, 0.55),
    new THREE.BoxGeometry(0.02, 0.6, 0.22).translate(0, 0, 0.55),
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
  const bodyMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: '#b9bcc0', metalness: 0.35, roughness: 0.45 }), []);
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
    const special = (SHIP_CLASSES[game.playerClass] || SHIP_CLASSES.fighter).special;
    if (special === 'missile') {
      updateLock(dt);
    } else {
      lock.target = null;
      lock.progress = 0;
      lock.locked = false;
    }
    if (game.input.missile) {
      game.input.missile = false;
      if (!game.paused && special === 'missile') fireMissile();
      if (!game.paused && special === 'charge' && game.time >= game.chargeReadyAt) {
        game.chargeReadyAt = game.time + CHARGE_COOLDOWN;
        const p = game.player;
        drop.copy(p.drop).applyQuaternion(p.quaternion).add(p.position);
        dropCharge(drop, p.velocity, -1);
      }
    }
    updateMissiles(dt);

    if (!bodies.current || !flames.current) return;
    let count = 0;
    for (const m of missiles) {
      if (!m.active) continue;
      quat.setFromUnitVectors(Z, dir.copy(m.velocity).normalize());
      matrix.compose(m.position, quat, scale.set(1, 1, 1));
      bodies.current.setMatrixAt(count, matrix);
      const length = 1.9 + 0.35 * Math.sin(game.time * 71 + count * 2.1);
      matrix.compose(drop.copy(m.position).addScaledVector(dir, -1.18), quat, scale.set(1, 1, length));
      flames.current.setMatrixAt(count, matrix);
      count += 1;
    }
    bodies.current.count = count;
    flames.current.count = count;
    if (count) {
      bodies.current.instanceMatrix.needsUpdate = true;
      flames.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <>
      <instancedMesh ref={bodies} args={[body, bodyMaterial, MISSILE_SLOTS]} frustumCulled={false} />
      <instancedMesh ref={flames} args={[flame, flameMaterial, MISSILE_SLOTS]} frustumCulled={false} />
    </>
  );
}
