'use client';

import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { HORIZON_COLOR, NADIR_COLOR, SUN_COLOR, SUN_DIR, ZENITH_COLOR } from './sky';

const vertexShader = `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const fragmentShader = `
uniform vec3 sunDir;
uniform vec3 sunColor;
uniform vec3 zenith;
uniform vec3 horizon;
uniform vec3 nadir;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  vec3 col = mix(horizon, zenith, smoothstep(0.0, 0.7, d.y));
  col = mix(nadir, col, smoothstep(-0.35, 0.02, d.y));
  float s = max(dot(d, sunDir), 0.0);
  col += sunColor * (pow(s, 6.0) * 0.18 + pow(s, 32.0) * 0.9 + pow(s, 220.0) * 5.0 + pow(s, 2500.0) * 60.0);
  gl_FragColor = vec4(col, 1.0);
}`;

export default function SkyDome() {
  const mesh = useRef(null);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
        uniforms: {
          sunDir: { value: SUN_DIR },
          sunColor: { value: new THREE.Color(SUN_COLOR) },
          zenith: { value: new THREE.Color(ZENITH_COLOR) },
          horizon: { value: new THREE.Color(HORIZON_COLOR) },
          nadir: { value: new THREE.Color(NADIR_COLOR) },
        },
      }),
    [],
  );

  useFrame(({ camera }) => {
    mesh.current?.position.copy(camera.position);
  });

  return (
    <mesh ref={mesh} material={material} renderOrder={-1} frustumCulled={false}>
      <sphereGeometry args={[2500, 48, 24]} />
    </mesh>
  );
}
