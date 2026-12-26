'use client';

import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { game } from './game.js';
import { getGlowTexture } from './glowTexture.js';
import { energyColor } from './stages.js';

const worldPos = new THREE.Vector3();
const back = new THREE.Vector3();
const toCamera = new THREE.Vector3();

export default function EngineGlow({ color, intensity = 1, size = 7, distanceScale = 0.018, offset = [0, 0.05, -3.4], boost = false, stage = 0, classId = null }) {
  const sprite = useRef(null);
  const base = useMemo(() => {
    if (stage < 2) return new THREE.Color(color);
    if (stage === 2) return new THREE.Color(0.35, 0.75, 1.6);
    const e = energyColor(classId);
    return new THREE.Color(e[0], e[1], e[2]).multiplyScalar(2).addScalar(0.12);
  }, [color, stage, classId]);
  const swell = stage >= 2 ? 1.15 + 0.2 * (stage - 2) : 1;
  const material = useMemo(
    () =>
      new THREE.SpriteMaterial({
        map: getGlowTexture(),
        color: base.clone(),
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        fog: false,
      }),
    [base],
  );

  useFrame(({ camera }) => {
    const s = sprite.current;
    if (!s || !s.parent) return;
    s.getWorldPosition(worldPos);
    back.set(0, 0, -1).transformDirection(s.parent.matrixWorld);
    toCamera.subVectors(camera.position, worldPos);
    const distance = toCamera.length();
    toCamera.divideScalar(Math.max(distance, 0.001));
    const facing = THREE.MathUtils.smoothstep(back.dot(toCamera), -0.15, 0.75);
    s.visible = facing > 0.01;
    const b = boost ? game.player.boost : 1;
    const power = boost ? 0.25 + 1.75 * b : 1;
    const grow = boost ? 0.6 + 0.8 * b : 1;
    s.scale.setScalar(swell * Math.max(size * grow, distance * distanceScale * grow) * (0.6 + 0.4 * facing));
    material.color.copy(base).multiplyScalar(intensity * power * facing);
  });

  return <sprite ref={sprite} material={material} position={offset} />;
}
