'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { SHIP_CLASSES } from './classes.js';
import { game } from './game.js';
import { look, watchJet } from './garageLook.js';
import { menuPanel } from './MenuParts.jsx';

const offset = new THREE.Vector3();
const right = new THREE.Vector3();
const target = new THREE.Vector3();
const GARAGE_SPIN = 0.22;
const MENU_SPIN = 0.09;
const START_YAW = 0.75;
const RESUME = 2.2;
const GARAGE_FILL = 1.15;

export function MenuCamera({ active, shipClass, garage = false }) {
  const time = useRef(0);
  const blend = useRef(garage ? 1 : 0);
  const wide = useRef(480);
  const size0 = useRef(0);
  const still = useRef(false);
  const turn = useRef({ yaw: START_YAW, rate: MENU_SPIN, tilt: 0, zoom: 1 });

  useEffect(() => {
    still.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  useEffect(() => {
    if (!active || !garage) return;
    return watchJet();
  }, [active, garage]);

  useFrame(({ camera, size }, delta) => {
    if (!active) return;
    const dt = Math.min(delta, 0.05);
    const s = turn.current;
    look.idle += dt;
    if (!look.held) {
      look.yaw += look.spin * dt;
      look.spin *= Math.exp(-dt * 3.2);
      if (!garage || look.idle > 9) look.tilt = THREE.MathUtils.damp(look.tilt, 0, garage ? 0.8 : 3, dt);
      if (!garage) look.zoom = THREE.MathUtils.damp(look.zoom, 1, 3, dt);
    }
    const cruise = still.current || look.held || (garage && look.idle < RESUME) ? 0 : garage ? GARAGE_SPIN : MENU_SPIN;
    s.rate = look.held ? 0 : THREE.MathUtils.damp(s.rate, cruise, 1.6, dt);
    s.yaw += s.rate * dt;
    s.tilt = THREE.MathUtils.damp(s.tilt, look.tilt, 16, dt);
    s.zoom = THREE.MathUtils.damp(s.zoom, look.zoom, 9, dt);
    if (!still.current) time.current += dt;
    blend.current = still.current ? (garage ? 1 : 0) : THREE.MathUtils.damp(blend.current, garage ? 1 : 0, 3, dt);
    const t = time.current;
    const k = blend.current;
    const p = game.player;
    const cls = SHIP_CLASSES[shipClass];
    const aspect = size.width / size.height;
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const scale = size.width >= 1600 && size.height >= 900 ? 1.25 : 1;
    wide.current = still.current ? menuPanel.width : THREE.MathUtils.damp(wide.current, menuPanel.width, 4, dt);
    const panel = size.width > 640 ? Math.min(Math.max(wide.current, 520 * scale), size.width * 0.66) / size.width : 0;
    const reach = Math.max(cls.hitRadius, (p.hit ? p.hit.radius : 0) * 1.22);
    size0.current = still.current || !size0.current ? reach : THREE.MathUtils.damp(size0.current, reach, 4, dt);
    const side = size.width > 640 ? THREE.MathUtils.clamp((470 * scale) / size.width, 0.42, 0.55) : 0;
    const room = Math.min((1 - panel) * aspect, 0.95);
    const distance = THREE.MathUtils.lerp(17 * cls.cameraScale, ((size0.current * GARAGE_FILL) / (tan * room)) * s.zoom, k);
    const angle = s.yaw + look.yaw;
    const lift = THREE.MathUtils.clamp(THREE.MathUtils.lerp(0.2 + Math.sin(t * 0.09) * 0.06, 0.38 + s.tilt, k), -0.75, 1.35);
    offset.set(Math.sin(angle) * Math.cos(lift), Math.sin(lift), Math.cos(angle) * Math.cos(lift)).multiplyScalar(distance);
    camera.position.copy(p.position).add(offset.applyQuaternion(p.quaternion));
    camera.up.set(0, 1, 0);
    camera.lookAt(p.position);
    const halfWidth = tan * distance * aspect;
    right.set(1, 0, 0).applyQuaternion(camera.quaternion);
    const shift = THREE.MathUtils.lerp(side, panel, k);
    target.copy(p.position).addScaledVector(right, -halfWidth * shift);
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
