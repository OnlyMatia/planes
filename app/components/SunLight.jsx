'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { cloudDensity, cloudTransmittance } from './cloudField.js';
import { env } from './environment.js';
import { game } from './game.js';
import { QUALITY } from './settings.js';
import { SPACE_SUN_COLOR, SPACE_SUN_DIR } from './spaceSky.js';
import { atmosphere } from './storm.js';
import { terrainLightAt } from './terrainShadow.js';

const end = new THREE.Vector3();

export default function SunLight({ mode = 'ffa', quality = 'high' }) {
  const shadowSize = QUALITY[quality].shadow;
  const space = mode === 'fleet';
  const dirVec = space ? SPACE_SUN_DIR : env.lightDir;
  const scene = useThree((s) => s.scene);
  const light = useRef(null);
  const hemi = useRef(null);
  const target = useMemo(() => new THREE.Object3D(), []);
  const state = useRef({ next: 0, sun: 1, inside: 0 });

  useEffect(() => {
    scene.add(target);
    if (light.current) light.current.target = target;
    return () => {
      scene.remove(target);
    };
  }, [scene, target, shadowSize]);

  useFrame((_, delta) => {
    const l = light.current;
    const h = hemi.current;
    if (!l || !h) return;
    const p = game.player.position;
    const s = state.current;
    l.position.copy(p).addScaledVector(dirVec, 40);
    target.position.copy(p);
    target.updateMatrixWorld();

    if (game.time >= s.next) {
      s.next = game.time + 0.15;
      end.copy(p).addScaledVector(env.lightDir, 2600);
      s.sun = cloudTransmittance(p, end) * (space ? 1 : terrainLightAt(p));
      s.inside = cloudDensity(p.x, p.y, p.z);
    }
    const dt = Math.min(delta, 0.05);
    const damp = THREE.MathUtils.damp;
    if (space) {
      l.intensity = 3;
      h.intensity = 0.35;
      scene.environmentIntensity = 0.7;
      return;
    }
    const flash = atmosphere.flash;
    l.intensity = damp(l.intensity, env.lightIntensity * (0.05 + 0.95 * s.sun) * (1 - 0.6 * s.inside), 4, dt);
    l.color.copy(env.lightColor);
    h.intensity = flash * 2;
    scene.environmentIntensity = (0.75 + 0.25 * s.sun) * (1 - 0.3 * s.inside) * (1 + 0.5 * env.night) + flash;
  });

  return (
    <>
      <hemisphereLight ref={hemi} args={space ? ['#2a3550', '#020203', 0.35] : ['#b8c8e8', '#5a5a48', 0]} />
      <directionalLight
        ref={light}
        castShadow
        intensity={space ? 3 : 0}
        color={space ? SPACE_SUN_COLOR : '#ffffff'}
        key={shadowSize}
        shadow-mapSize={[shadowSize, shadowSize]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-camera-left={-10}
        shadow-camera-right={10}
        shadow-camera-top={10}
        shadow-camera-bottom={-10}
        shadow-camera-near={1}
        shadow-camera-far={90}
      />
    </>
  );
}
