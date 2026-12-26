'use client';

import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { CAPITAL_MODEL_URLS, createCapitalModel, createTurretModel, TURRET_MODEL_URLS } from './capitalModel.js';
import { bombs, setupCapitals, updateCapitals } from './capitals.js';
import { game } from './game.js';
import { FLEET } from './modes.js';

const look = new THREE.Vector3();
const URLS = [...FLEET.capitals.map((def) => CAPITAL_MODEL_URLS[def.design]), ...FLEET.capitals.map((def) => TURRET_MODEL_URLS[def.design])];

export default function Capitals() {
  const gltfs = useGLTF(URLS, false, true);
  const [hullA, hullB, turretA, turretB] = gltfs.map((g) => g.scene);
  const models = useMemo(() => [hullA, hullB].map((scene, i) => createCapitalModel(FLEET.capitals[i].design, scene)), [hullA, hullB]);
  const turretModels = useMemo(
    () =>
      FLEET.capitals.flatMap((def, ci) =>
        models[ci].info.turretMounts.map(() => createTurretModel(def.design, ci === 0 ? turretA : turretB, models[ci].materials)),
      ),
    [models, turretA, turretB],
  );
  const bombMeshes = useRef([]);
  const bombBody = useMemo(() => new THREE.MeshStandardMaterial({ color: '#30343b', metalness: 0.8, roughness: 0.35 }), []);
  const bombGlow = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 3, 1) }), []);

  useEffect(() => {
    setupCapitals(models);
    game.turrets.forEach((t, i) => {
      const m = turretModels[i];
      m.group.position.copy(t.mount);
      m.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), t.normal);
    });
    return () => {
      game.capitals = [];
      game.turrets = [];
    };
  }, [models, turretModels]);

  useFrame((_, delta) => {
    updateCapitals(game.paused ? 0 : Math.min(delta, 0.05));
    game.turrets.forEach((t, i) => {
      const m = turretModels[i];
      if (!m) return;
      m.group.visible = t.alive;
      if (t.alive) {
        look.copy(t.position).addScaledVector(t.aim, 100);
        m.head.up.copy(t.normal);
        m.head.lookAt(look);
      }
    });
    bombs.forEach((b, i) => {
      const mesh = bombMeshes.current[i];
      if (!mesh) return;
      mesh.visible = b.active;
      if (b.active) {
        mesh.position.copy(b.position);
        look.copy(b.position).add(b.velocity);
        mesh.lookAt(look);
      }
    });
  });

  return (
    <>
      {FLEET.capitals.map((def, i) => (
        <primitive key={def.team} object={models[i].root} position={def.position.toArray()} />
      ))}
      {turretModels.map((m, i) => (
        <primitive key={`t${i}`} object={m.group} />
      ))}
      {bombs.map((_, i) => (
        <group
          key={`b${i}`}
          visible={false}
          ref={(el) => {
            bombMeshes.current[i] = el;
          }}
        >
          <mesh material={bombBody} rotation={[Math.PI / 2, 0, 0]}>
            <capsuleGeometry args={[2.2, 7, 6, 14]} />
          </mesh>
          <mesh material={bombGlow} position={[0, 0, -6]}>
            <sphereGeometry args={[1.6, 10, 8]} />
          </mesh>
        </group>
      ))}
    </>
  );
}
