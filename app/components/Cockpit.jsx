'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { SHIP_CLASSES } from './classes.js';
import { buildCockpit, SCREENS } from './cockpitModel.js';
import { drawScreens, SCREEN_SIZE, screenGlow } from './cockpitScreens.js';
import { game } from './game.js';

const REFRESH = 1 / 12;

function screenGeometry(index) {
  const s = SCREENS[index];
  const g = new THREE.PlaneGeometry(s.w, s.h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, (index + uv.getX(i)) / 3);
  return g.rotateY(Math.PI).rotateX(0.24).rotateY(s.yaw).translate(s.x, s.y, s.z);
}

function build(kind) {
  const parts = buildCockpit(kind);
  const canvas = document.createElement('canvas');
  canvas.width = SCREEN_SIZE * 3;
  canvas.height = SCREEN_SIZE;
  const context = canvas.getContext('2d');
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const shell = new THREE.Mesh(parts.shell, new THREE.MeshStandardMaterial({ color: '#3a4046', roughness: 0.92, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 1 }));
  const metal = new THREE.Mesh(parts.metal, new THREE.MeshStandardMaterial({ color: '#565e66', roughness: 0.5, metalness: 0.45, envMapIntensity: 1 }));
  const glass = new THREE.Mesh(parts.glass, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.9, 0.7), transparent: true, opacity: 0.05, side: THREE.DoubleSide, depthWrite: false }));
  const screenMaterial = new THREE.MeshBasicMaterial({ map: texture });
  const screens = SCREENS.map((_, i) => new THREE.Mesh(screenGeometry(i), screenMaterial));
  const lamps = parts.lamps.map((g) => new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#140a04' })));
  const root = new THREE.Group();
  root.add(shell, metal, ...screens, ...lamps, glass);
  root.traverse((o) => {
    o.frustumCulled = false;
  });
  root.visible = false;
  return { root, context, texture, screenMaterial, lamps, glass };
}

export default function Cockpit({ classId, frame }) {
  const cls = SHIP_CLASSES[classId];
  const kind = cls.rotor ? 'rotor' : cls.group === 'space' ? 'space' : 'jet';
  const cabin = useMemo(() => build(kind), [kind]);
  const drawn = useRef(-1);

  useEffect(
    () => () => {
      cabin.root.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
      cabin.texture.dispose();
    },
    [cabin],
  );

  useFrame(() => {
    const view = frame.current;
    cabin.root.visible = view.inside;
    if (!view.inside) return;
    cabin.root.position.copy(view.position);
    cabin.root.quaternion.copy(view.quaternion);
    const glow = screenGlow();
    cabin.screenMaterial.color.setScalar(glow);
    cabin.glass.material.color.setRGB(0.21 * glow, 0.34 * glow, 0.27 * glow);
    const p = game.player;
    const blink = (game.time * 4) % 1 < 0.55 ? glow * 2.4 : 0.05;
    const threat = p.incoming ? blink : 0.05;
    const hurt = p.shield < 0.35 ? blink : 0.05;
    cabin.lamps[0].material.color.setRGB(threat, threat * 0.16, threat * 0.08);
    cabin.lamps[1].material.color.setRGB(hurt, hurt * 0.55, hurt * 0.08);
    if (game.time < drawn.current || game.time - drawn.current > REFRESH) {
      drawn.current = game.time;
      drawScreens(cabin.context);
      cabin.texture.needsUpdate = true;
    }
  }, 0.2);

  return <primitive object={cabin.root} />;
}
