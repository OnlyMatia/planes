'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { CLOUD } from './cloudParams.js';
import { cloudDensity } from './cloudField.js';
import { env } from './environment.js';
import { game } from './game.js';
import { createBoltGeometry } from './lightningBolt.js';
import { playThunder } from './sfx.js';
import { atmosphere, flashes, LIGHTNING_SLOTS } from './storm.js';
import { terrainHeight } from './terrain.js';

const PATTERN = [1, 0.25, 0.9, 0.12, 0.7, 0.05, 0.45, 0.02, 0.2, 0];
const STEP = 0.055;
const top = new THREE.Vector3();
const bottom = new THREE.Vector3();

export default function Lightning() {
  const light = useRef(null);
  const meshes = useRef([]);
  const materials = useMemo(
    () => Array.from({ length: LIGHTNING_SLOTS }, () => new THREE.MeshBasicMaterial({ color: new THREE.Color(0, 0, 0), side: THREE.DoubleSide })),
    [],
  );
  const strikes = useRef(
    Array.from({ length: LIGHTNING_SLOTS }, () => ({ active: false, start: 0, strength: 1, distance: 0, bolt: false, center: new THREE.Vector3() })),
  );
  const schedule = useRef({ time: 0, next: 2.5, slot: 0 });

  useEffect(
    () => () => {
      meshes.current.forEach((m) => m && m.geometry && m.geometry.dispose());
    },
    [],
  );

  useFrame(({ camera }, delta) => {
    if (game.paused) return;
    const s = schedule.current;
    s.time += Math.min(delta, 0.05);
    const t = s.time;

    let cell = false;
    if (env.storm < 0.25) s.next = Math.max(s.next, t + 1 + Math.random() * 2);
    if (t > s.next) {
      s.next = t + (2.2 + Math.random() * 6.5) / (0.4 + 0.6 * env.storm);
      for (let i = 0; i < 10 && !cell; i++) {
        const angle = Math.random() * Math.PI * 2;
        const distance = 1200 + Math.random() * 6500;
        const x = camera.position.x + Math.cos(angle) * distance;
        const z = camera.position.z + Math.sin(angle) * distance;
        if (cloudDensity(x, CLOUD.bottom + 500, z) > 0.35) {
          top.set(x, CLOUD.bottom + 200 + Math.random() * 300, z);
          cell = true;
        }
      }
    }
    if (cell) {
      s.slot = (s.slot + 1) % LIGHTNING_SLOTS;
      const st = strikes.current[s.slot];
      const bx = top.x + (Math.random() - 0.5) * 700;
      const bz = top.z + (Math.random() - 0.5) * 700;
      const ground = terrainHeight(bx, bz);
      bottom.set(bx, ground > -1e8 ? ground : CLOUD.bottom - 2200, bz);
      st.active = true;
      st.start = t;
      st.strength = 1 + Math.random() * 1.2;
      st.bolt = Math.random() < 0.7;
      st.center.copy(top).lerp(bottom, 0.4);
      st.distance = st.center.distanceTo(camera.position);
      const mesh = meshes.current[s.slot];
      if (mesh && st.bolt) {
        mesh.geometry.dispose();
        mesh.geometry = createBoltGeometry(top, bottom, THREE.MathUtils.clamp(st.distance * 0.003, 1.5, 14));
      }
      playThunder(st.center, st.distance);
    }

    let flash = 0;
    let strongest = -1;
    let strongestValue = 0;
    strikes.current.forEach((st, i) => {
      const mesh = meshes.current[i];
      const f = flashes[i];
      if (!st.active) {
        if (mesh) mesh.visible = false;
        f.intensity *= 0.8;
        return;
      }
      const k = Math.floor((t - st.start) / STEP);
      if (k >= PATTERN.length) {
        st.active = false;
        if (mesh) mesh.visible = false;
        f.intensity = 0;
        return;
      }
      const v = PATTERN[k] * (0.8 + Math.random() * 0.2);
      const proximity = THREE.MathUtils.clamp(1.5 - st.distance / 3500, 0.25, 1.2);
      f.position.copy(st.center);
      f.intensity = v * st.strength;
      if (mesh) {
        mesh.visible = st.bolt && v > 0.15;
        materials[i].color.setRGB(14 * v, 15 * v, 20 * v);
      }
      const value = v * st.strength * proximity * 0.25;
      if (value > flash) {
        flash = value;
        strongest = i;
        strongestValue = v * st.strength * proximity;
      }
    });
    atmosphere.flash = Math.min(flash * 0.35, 0.15) * (1 + 0.4 * env.night);

    if (light.current) {
      if (strongest >= 0) light.current.position.copy(strikes.current[strongest].center);
      light.current.intensity = strongestValue * 2.6;
    }
  });

  return (
    <>
      {materials.map((material, i) => (
        <mesh
          key={i}
          material={material}
          visible={false}
          frustumCulled={false}
          ref={(el) => {
            meshes.current[i] = el;
          }}
        >
          <bufferGeometry />
        </mesh>
      ))}
      <pointLight ref={light} color="#cfd8ff" intensity={0} distance={9000} decay={0} />
    </>
  );
}
