'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { SHIP_CLASSES } from './classes.js';
import { game } from './game.js';

const offset = new THREE.Vector3();
const right = new THREE.Vector3();
const target = new THREE.Vector3();

export function MenuCamera({ active, shipClass }) {
  const time = useRef(0);
  const still = useRef(false);

  useEffect(() => {
    still.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  useFrame(({ camera, size }, delta) => {
    if (!active) return;
    if (!still.current) time.current += Math.min(delta, 0.05);
    const p = game.player;
    const distance = 17 * SHIP_CLASSES[shipClass].cameraScale;
    const angle = 0.75 + Math.sin(time.current * 0.12) * 0.35;
    offset.set(Math.sin(angle) * distance, distance * (0.2 + Math.sin(time.current * 0.09) * 0.06), Math.cos(angle) * distance);
    camera.position.copy(p.position).add(offset.applyQuaternion(p.quaternion));
    camera.up.set(0, 1, 0);
    camera.lookAt(p.position);
    const halfWidth = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * distance * (size.width / size.height);
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    target.copy(p.position).addScaledVector(right, size.width > 800 ? -halfWidth * 0.42 : 0);
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }, 0.5);

  return null;
}

export function FrozenRefresh({ frozen, quality }) {
  const advance = useThree((s) => s.advance);
  const clock = useThree((s) => s.clock);
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const last = useRef(null);

  useEffect(() => {
    const key = `${size.width}x${size.height}@${dpr}:${quality}`;
    const changed = last.current !== null && last.current !== key;
    last.current = key;
    if (!frozen || !changed) return;
    let id = requestAnimationFrame(() => {
      id = requestAnimationFrame(() => advance(clock.elapsedTime + 0.001));
    });
    return () => cancelAnimationFrame(id);
  }, [advance, clock, size, dpr, quality, frozen]);

  return null;
}
