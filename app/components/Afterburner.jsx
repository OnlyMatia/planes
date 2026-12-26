'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { createPlumeGeometry, createPlumeMaterial, engineRadii, flameFor, NOZZLE_OFFSET } from './afterburner.js';

export default function Afterburner({ engines, boost, scale = 1, light = false, color = '#ff7a2e', radii = null, classId = null, stage = 0 }) {
  const meshes = useRef([]);
  const lightRef = useRef(null);
  const state = useRef({ time: 0, jitter: 1, nextJitter: 0 });
  const geometry = useMemo(() => createPlumeGeometry(), []);
  const sizes = useMemo(() => engineRadii(engines, classId, radii, scale, stage), [engines, classId, radii, scale, stage]);
  const look = useMemo(() => flameFor(stage, classId, color), [stage, classId, color]);
  const lightColor = useMemo(() => (stage >= 2 ? look.flame.clone().multiplyScalar(0.45) : new THREE.Color('#ff9446')), [look, stage]);
  const materials = useMemo(() => sizes.map((r, i) => createPlumeMaterial(r, i * 7.31 + 1.7, color, look)), [sizes, color, look]);
  const positions = useMemo(() => engines.map(([x, y, z]) => [x, y, z + NOZZLE_OFFSET * scale]), [engines, scale]);
  const lightPos = useMemo(() => {
    const c = [0, 0, 0];
    positions.forEach((p) => {
      c[0] += p[0];
      c[1] += p[1];
      c[2] += p[2];
    });
    const n = Math.max(positions.length, 1);
    const r = sizes.length ? Math.max(...sizes) : 0.4;
    return [c[0] / n, c[1] / n, c[2] / n - r * 3];
  }, [positions, sizes]);

  useEffect(
    () => () => {
      geometry.dispose();
      materials.forEach((m) => m.dispose());
    },
    [geometry, materials],
  );

  useFrame((_, delta) => {
    const s = state.current;
    const dt = Math.min(delta, 0.05);
    s.time += dt;
    if (s.time >= s.nextJitter) {
      s.nextJitter = s.time + 0.03;
      s.jitter = 0.94 + Math.random() * 0.12;
    }
    const b = THREE.MathUtils.clamp(typeof boost === 'function' ? boost() : boost || 0, 0, 1);
    const hot = Math.max(look.idle * 0.6, b * b * (3 - 2 * b));
    const flicker = 0.9 + Math.random() * 0.1;
    materials.forEach((m, i) => {
      const r = sizes[i];
      const length = r * (2.4 + 8.6 * hot) * s.jitter * look.reach;
      const mesh = meshes.current[i];
      if (mesh) {
        mesh.scale.set(r * 1.65, r * 1.65, length);
      }
      const u = m.uniforms;
      u.dims.value.set(r * 1.65, r * 1.65, length);
      u.time.value = s.time;
      u.core.value = (0.3 + 0.9 * hot) * flicker;
      u.flame.value = (0.08 + 0.75 * hot) * flicker;
      u.diamonds.value = THREE.MathUtils.smoothstep(b, 0.25, 0.85) * flicker;
    });
    const l = lightRef.current;
    if (l) {
      const r = sizes.length ? Math.max(...sizes) : 0.4;
      l.intensity = hot * 55 * (r / 0.4) * (r / 0.4) * flicker * s.jitter;
      l.distance = r * 40;
    }
  });

  return (
    <>
      {positions.map((p, i) => (
        <mesh
          key={i}
          ref={(el) => {
            meshes.current[i] = el;
          }}
          geometry={geometry}
          material={materials[i]}
          position={p}
          renderOrder={5}
        />
      ))}
      {light && <pointLight ref={lightRef} position={lightPos} color={lightColor} intensity={0} distance={16} decay={2} />}
    </>
  );
}
