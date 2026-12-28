'use client';

import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import * as THREE from 'three';
import { classFor } from './classes.js';
import { field, place } from './infantry.js';
import { STRIKE_BOMBS } from './infantryFight.js';
import { playJetPass } from './sfxInfantry.js';
import { setEngineIntensity } from './shipModel.js';
import { useProfile } from './useProfile.js';
import { usePlayerShip, useShipScene } from './useShip.js';

const SPEED = 185;
const HEIGHT = 105;
const LEAD = 9;
const FALL = 1.35;
const from = new THREE.Vector3();
const to = new THREE.Vector3();
const way = new THREE.Vector3();
const turn = new THREE.Matrix4();
const ORIGIN = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export default function StrikeJet({ classId }) {
  const model = useShipScene(classId);
  const cls = classFor(model.id);
  const paint = useRef(null);
  paint.current = useProfile().jets[cls.id].paint;
  const ship = usePlayerShip(cls.id, model.scene, paint);
  const group = useRef(null);
  const bombs = useRef(null);
  const heard = useRef(-1);

  useFrame(() => {
    const g = group.current;
    const b = bombs.current;
    if (!g || !b) return;
    const k = field.flyby || field.strike;
    const late = k.at > 0 ? field.time - k.at : -99;
    g.visible = late > -LEAD && late < LEAD;
    b.visible = g.visible;
    if (!g.visible) {
      heard.current = -1;
      return;
    }
    const along = (late + 0.75) * SPEED;
    const climb = Math.max(0, late - 1) ** 2 * 5;
    place(k.u + k.du * along, k.y + HEIGHT + climb, k.v + k.dv * along, from);
    place(k.u + k.du * (along + 10), k.y + HEIGHT + climb + Math.max(0, late - 1) * 0.55, k.v + k.dv * (along + 10), to);
    way.subVectors(to, from).normalize();
    turn.lookAt(way, ORIGIN, UP);
    g.position.copy(from);
    g.quaternion.setFromRotationMatrix(turn);
    setEngineIntensity('player', 1.4);
    if (heard.current < 0 && late > -2.2) {
      heard.current = 1;
      playJetPass(place(k.u, k.y + HEIGHT, k.v, to));
    }
    b.children.forEach((mesh, i) => {
      const left = (i * 0.11 - late) / FALL;
      mesh.visible = left > 0 && left < 1;
      if (!mesh.visible) return;
      const at = (i - (STRIKE_BOMBS - 1) / 2) * 9 - left * 46;
      place(k.u + k.du * at, k.y + (1 - (1 - left) ** 2) * (HEIGHT - 4), k.v + k.dv * at, mesh.position);
      place(k.u + k.du * (at + 1), k.y + (1 - (1 - left) ** 2) * (HEIGHT - 4) - (1 - left) * 2.4, k.v + k.dv * (at + 1), to);
      mesh.lookAt(to);
    });
  });

  return (
    <>
      <group ref={group} visible={false}>
        <primitive object={ship.root} />
      </group>
      <group ref={bombs} visible={false}>
        {Array.from({ length: STRIKE_BOMBS }, (_, i) => (
          <mesh key={i}>
            <coneGeometry args={[0.28, 1.9, 10]} onUpdate={(g) => g.rotateX(Math.PI / 2)} />
            <meshStandardMaterial color="#3c4238" roughness={0.6} metalness={0.3} />
          </mesh>
        ))}
      </group>
    </>
  );
}
