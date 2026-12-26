'use client';

import { createPortal, useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { game } from './game.js';
import { createTrail, stepTrail, VORTEX_POINTS, writeRibbon } from './vortices.js';

const vertexShader = `
attribute vec2 aUv;
attribute float aAlpha;
varying vec2 vUv;
varying float vAlpha;
void main() {
  vUv = aUv;
  vAlpha = aAlpha;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const fragmentShader = `
uniform vec3 color;
varying vec2 vUv;
varying float vAlpha;
void main() {
  float across = clamp(1.0 - vUv.y * vUv.y, 0.0, 1.0);
  float soft = across * across * (0.55 + 0.45 * across);
  float streak = 0.82 + 0.18 * sin(vUv.x * 95.0 + vUv.y * 2.5);
  float a = vAlpha * soft * streak;
  if (a < 0.002) discard;
  gl_FragColor = vec4(color * mix(1.0, 0.82, vUv.x), a);
}`;

let sharedMaterial = null;

function vortexMaterial() {
  if (sharedMaterial) return sharedMaterial;
  sharedMaterial = new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: { color: { value: new THREE.Color(1.25, 1.3, 1.42) } },
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
  });
  return sharedMaterial;
}

const tip = new THREE.Vector3();
const scaleVec = new THREE.Vector3();

export default function WingVortices({ object, wingtips, strength, width = 0.35, life = 1.6, opacity = 0.6 }) {
  const scene = useThree((s) => s.scene);
  const count = wingtips ? wingtips.length : 0;

  const state = useMemo(() => {
    const perRibbon = VORTEX_POINTS + 1;
    const vertices = count * perRibbon * 2;
    const position = new Float32Array(vertices * 3);
    const uv = new Float32Array(vertices * 2);
    const alpha = new Float32Array(vertices);
    const index = [];
    for (let r = 0; r < count; r++) {
      const base = r * perRibbon * 2;
      for (let j = 0; j < perRibbon - 1; j++) {
        const a = base + j * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geometry = new THREE.BufferGeometry();
    const positionAttr = new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage);
    const uvAttr = new THREE.BufferAttribute(uv, 2).setUsage(THREE.DynamicDrawUsage);
    const alphaAttr = new THREE.BufferAttribute(alpha, 1).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('position', positionAttr);
    geometry.setAttribute('aUv', uvAttr);
    geometry.setAttribute('aAlpha', alphaAttr);
    geometry.setIndex(index);
    return {
      geometry,
      arrays: { position, uv, alpha },
      attrs: [positionAttr, uvAttr, alphaAttr],
      trails: Array.from({ length: count }, () => createTrail(VORTEX_POINTS)),
      perRibbon,
      smooth: 0,
      mesh: null,
    };
  }, [count]);

  useEffect(() => () => state.geometry.dispose(), [state]);

  useFrame(({ camera }, delta) => {
    const mesh = state.mesh;
    if (!mesh) return;
    if (!object || !count) {
      mesh.visible = false;
      return;
    }
    const dt = game.paused ? 0 : Math.min(delta, 0.1);
    object.updateWorldMatrix(true, false);
    let alive = true;
    for (let o = object; o; o = o.parent) {
      if (!o.visible) {
        alive = false;
        break;
      }
    }
    const target = alive && strength ? Math.min(Math.max(strength() || 0, 0), 1) : 0;
    state.smooth += (target - state.smooth) * (1 - Math.exp(-dt * 6));
    const scale = scaleVec.setFromMatrixScale(object.matrixWorld).x;
    const { position, uv, alpha } = state.arrays;
    let any = false;
    for (let r = 0; r < count; r++) {
      const trail = state.trails[r];
      tip.copy(wingtips[r]).applyMatrix4(object.matrixWorld);
      stepTrail(trail, tip, dt, state.smooth, life, alive);
      const offset = r * state.perRibbon * 2;
      const used = writeRibbon(trail, tip, alive, state.smooth, camera, width * scale, life, opacity, state.arrays, offset);
      if (used > 0) any = true;
      const fill = Math.max(used, 0);
      let lx = tip.x;
      let ly = tip.y;
      let lz = tip.z;
      if (fill > 0) {
        const v = (offset + (fill - 1) * 2) * 3;
        lx = position[v];
        ly = position[v + 1];
        lz = position[v + 2];
      }
      for (let j = fill; j < state.perRibbon; j++) {
        const v = offset + j * 2;
        position[v * 3] = lx;
        position[v * 3 + 1] = ly;
        position[v * 3 + 2] = lz;
        position[v * 3 + 3] = lx;
        position[v * 3 + 4] = ly;
        position[v * 3 + 5] = lz;
        uv[v * 2] = 1;
        uv[v * 2 + 1] = 0;
        uv[v * 2 + 2] = 1;
        uv[v * 2 + 3] = 0;
        alpha[v] = 0;
        alpha[v + 1] = 0;
      }
    }
    mesh.visible = any;
    if (any) for (const attr of state.attrs) attr.needsUpdate = true;
  }, 0.9);

  return createPortal(
    <mesh
      ref={(el) => {
        state.mesh = el;
      }}
      geometry={state.geometry}
      material={vortexMaterial()}
      frustumCulled={false}
      renderOrder={4}
      visible={false}
    />,
    scene,
  );
}
