'use client';

import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { BLAST_DURATION, CHARGE_RADIUS, charges, updateCharges } from './charges.js';
import { game } from './game.js';

const shellVertex = `
varying vec3 vNormal;
varying vec3 vView;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vView = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

const shellFragment = `
uniform vec3 color;
uniform float fade;
varying vec3 vNormal;
varying vec3 vView;
void main() {
  float rim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 2.2);
  gl_FragColor = vec4(color * (rim * 1.6 + 0.04) * fade, 1.0);
}`;

function Charge({ data }) {
  const bomb = useRef(null);
  const light = useRef(null);
  const shell = useRef(null);
  const ring = useRef(null);
  const shellMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: shellVertex,
        fragmentShader: shellFragment,
        uniforms: { color: { value: new THREE.Color(2.2, 3.2, 6) }, fade: { value: 1 } },
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    [],
  );
  const ringMaterial = useMemo(
    () => new THREE.MeshBasicMaterial({ color: new THREE.Color(2, 3, 6), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide }),
    [],
  );
  const bodyMaterial = useMemo(() => new THREE.MeshStandardMaterial({ color: '#2a2d33', metalness: 0.8, roughness: 0.35 }), []);
  const lightMaterial = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 0.4, 0.2) }), []);

  useFrame(() => {
    const falling = data.active && data.state === 'falling';
    const blasting = data.active && data.state === 'blast';
    bomb.current.visible = falling;
    shell.current.visible = blasting;
    ring.current.visible = blasting;
    if (falling) {
      bomb.current.position.copy(data.position);
      bomb.current.rotation.x += 0.05;
      light.current.visible = Math.floor(data.age * 8) % 2 === 0;
    }
    if (blasting) {
      const k = data.age / BLAST_DURATION;
      const grow = 1 - Math.pow(1 - k, 3);
      shell.current.position.copy(data.position);
      shell.current.scale.setScalar(Math.max(0.01, CHARGE_RADIUS * grow));
      shellMaterial.uniforms.fade.value = Math.pow(1 - k, 1.5);
      ring.current.position.copy(data.position);
      ring.current.scale.setScalar(Math.max(0.01, CHARGE_RADIUS * 1.25 * Math.min(1, k * 1.6)));
      ringMaterial.color.setRGB(2 * (1 - k), 3 * (1 - k), 6 * (1 - k));
    }
  });

  return (
    <>
      <group ref={bomb} visible={false}>
        <mesh material={bodyMaterial}>
          <capsuleGeometry args={[0.35, 0.7, 4, 12]} />
        </mesh>
        <mesh ref={light} material={lightMaterial} position={[0, 0.62, 0]}>
          <sphereGeometry args={[0.1, 8, 6]} />
        </mesh>
      </group>
      <mesh ref={shell} material={shellMaterial} visible={false} frustumCulled={false}>
        <icosahedronGeometry args={[1, 4]} />
      </mesh>
      <mesh ref={ring} material={ringMaterial} visible={false} rotation={[Math.PI / 2, 0, 0]} frustumCulled={false}>
        <ringGeometry args={[0.92, 1, 64]} />
      </mesh>
    </>
  );
}

export default function Charges() {
  useFrame((_, delta) => {
    updateCharges(game.paused ? 0 : Math.min(delta, 0.05));
  });
  return charges.map((data, i) => <Charge key={i} data={data} />);
}
