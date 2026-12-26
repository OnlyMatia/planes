'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { BOMB_SLOTS, bombs, clearBombs, updateBombs } from './bombs.js';
import { game } from './game.js';

const FORWARD = new THREE.Vector3(0, 0, 1);
const SIZE = new THREE.Vector3(1, 1, 1);
const PROFILE = [[0, 1.75], [0.2, 1.55], [0.34, 1.1], [0.38, 0.4], [0.36, -0.5], [0.22, -1.2], [0.12, -1.6], [0, -1.62]];
const spot = new THREE.Vector3();
const spin = new THREE.Quaternion();
const matrix = new THREE.Matrix4();

export default function Bombs() {
  const mesh = useMemo(() => {
    const geometry = new THREE.LatheGeometry(PROFILE.map(([a, h]) => new THREE.Vector2(a, h)).reverse(), 20).rotateX(Math.PI / 2);
    const made = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ color: '#3c4138', roughness: 0.6, metalness: 0.3 }), BOMB_SLOTS);
    made.frustumCulled = false;
    made.count = 0;
    made.visible = false;
    return made;
  }, []);

  useEffect(
    () => () => {
      clearBombs();
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose();
    },
    [mesh],
  );

  useFrame((_, delta) => {
    updateBombs(game.paused ? 0 : Math.min(delta, 0.05));
    let n = 0;
    for (const b of bombs) {
      if (!b.active) continue;
      spot.copy(b.velocity).normalize();
      spin.setFromUnitVectors(FORWARD, spot);
      matrix.compose(b.position, spin, SIZE);
      mesh.setMatrixAt(n, matrix);
      n += 1;
    }
    mesh.count = n;
    mesh.visible = n > 0;
    if (n) mesh.instanceMatrix.needsUpdate = true;
  });

  return <primitive object={mesh} />;
}
