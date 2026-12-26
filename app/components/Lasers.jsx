'use client';

import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { enemyBolts, playerBolts, updateBolts } from './bolts.js';
import { game } from './game.js';

const Z = new THREE.Vector3(0, 0, 1);
const matrix = new THREE.Matrix4();
const quat = new THREE.Quaternion();
const center = new THREE.Vector3();
const scale = new THREE.Vector3();

function writeInstances(mesh, pool, baseLength, camera) {
  if (!mesh) return;
  let count = 0;
  for (const bolt of pool) {
    if (!bolt.active) continue;
    const length = baseLength * bolt.size;
    center.copy(bolt.position).addScaledVector(bolt.direction, -length * 0.5);
    const thickness = Math.max(0.22 * bolt.size, center.distanceTo(camera.position) * 0.0028 * Math.sqrt(bolt.size));
    quat.setFromUnitVectors(Z, bolt.direction);
    scale.set(thickness, thickness, length);
    matrix.compose(center, quat, scale);
    mesh.setMatrixAt(count, matrix);
    count++;
  }
  mesh.count = count;
  mesh.instanceMatrix.needsUpdate = true;
}

export default function Lasers() {
  const playerMesh = useRef(null);
  const enemyMesh = useRef(null);
  const geometry = useMemo(() => new THREE.BoxGeometry(1, 1, 1), []);
  const playerMaterial = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(4.5, 0.1, 0.06) }), []);
  const enemyMaterial = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 3.2, 0.25) }), []);

  useFrame(({ camera }, delta) => {
    updateBolts(game.paused ? 0 : Math.min(delta, 0.05));
    writeInstances(playerMesh.current, playerBolts, 9, camera);
    writeInstances(enemyMesh.current, enemyBolts, 6, camera);
  });

  return (
    <>
      <instancedMesh ref={playerMesh} args={[geometry, playerMaterial, playerBolts.length]} frustumCulled={false} />
      <instancedMesh ref={enemyMesh} args={[geometry, enemyMaterial, enemyBolts.length]} frustumCulled={false} />
    </>
  );
}
