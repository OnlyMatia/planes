'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { cloudDensity, cloudTransmittance } from './cloudField.js';
import { env } from './environment.js';
import { dropFieldShadow, shareFieldShadow } from './fieldShadow.js';
import { game } from './game.js';
import { QUALITY } from './settings.js';
import { SPACE_SUN_COLOR, SPACE_SUN_DIR } from './spaceSky.js';
import { atmosphere } from './storm.js';
import { terrainLightAt } from './terrainShadow.js';

const end = new THREE.Vector3();
const heart = new THREE.Vector3();
const across = new THREE.Vector3();
const along = new THREE.Vector3();
const FIELD_HALF = 38;
const FIELD_REACH = 150;

function steady(p, dir, texel) {
  across.set(dir.z, 0, -dir.x).normalize();
  along.crossVectors(dir, across);
  const a = p.dot(across);
  const b = p.dot(along);
  heart.copy(p).addScaledVector(across, Math.round(a / texel) * texel - a).addScaledVector(along, Math.round(b / texel) * texel - b);
  return heart;
}

export default function SunLight({ mode = 'ffa', quality = 'high', onFoot = false }) {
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

  useEffect(() => dropFieldShadow, [onFoot]);

  useFrame((_, delta) => {
    const l = light.current;
    const h = hemi.current;
    if (!l || !h) return;
    const p = game.player.position;
    const s = state.current;
    const half = onFoot ? FIELD_HALF : Math.max(10, Math.ceil((game.player.hit?.radius || 9) * 1.12));
    const reach = onFoot ? FIELD_REACH : 40;
    const middle = onFoot ? steady(p, dirVec, (half * 2) / shadowSize) : p;
    l.position.copy(middle).addScaledVector(dirVec, reach);
    target.position.copy(middle);
    target.updateMatrixWorld();
    if (onFoot) {
      shareFieldShadow(l);
      s.turn = !s.turn;
      l.shadow.autoUpdate = false;
      l.shadow.needsUpdate = s.turn;
    } else l.shadow.autoUpdate = true;
    const box = l.shadow.camera;
    if (box.right !== half) {
      box.far = onFoot ? FIELD_REACH * 2 : 90;
      l.shadow.normalBias = onFoot ? 0.05 : 0.03;
      box.left = -half;
      box.right = half;
      box.top = half;
      box.bottom = -half;
      box.updateProjectionMatrix();
    }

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
    l.intensity = damp(l.intensity, env.lightIntensity * (onFoot ? 1 + 1.7 * env.night : 1) * (0.05 + 0.95 * s.sun) * (1 - 0.6 * s.inside), 4, dt);
    l.color.copy(env.lightColor);
    h.intensity = flash * 2;
    scene.environmentIntensity = (0.75 + 0.25 * s.sun) * (1 - 0.3 * s.inside) * (1 + (onFoot ? 2 : 0.5) * env.night) + flash;
  }, 0.3);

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
