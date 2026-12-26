'use client';

import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { spaceGLSL, spaceUniforms } from './spaceSky.js';

const vertexShader = `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const fragmentShader = `
${spaceGLSL}
varying vec3 vDir;
void main() {
  gl_FragColor = vec4(spaceColor(normalize(vDir)), 1.0);
}`;

export default function SpaceSky() {
  const mesh = useRef(null);
  const material = useMemo(
    () => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: spaceUniforms(), side: THREE.BackSide, depthWrite: false, depthTest: false }),
    [],
  );
  useFrame(({ camera }) => {
    mesh.current?.position.copy(camera.position);
  });
  return (
    <mesh ref={mesh} material={material} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[40000, 64, 32]} />
    </mesh>
  );
}
