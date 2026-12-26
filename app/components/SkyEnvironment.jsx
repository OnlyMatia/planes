'use client';

import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import * as THREE from 'three';
import { skyGLSL, skyUniforms } from './sky.js';
import { spaceGLSL, spaceUniforms } from './spaceSky.js';

const vertexShader = `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const fragmentShader = `
${skyGLSL}
varying vec3 vDir;
void main() {
  gl_FragColor = vec4(min(skyColor(normalize(vDir)), vec3(16.0)), 1.0);
}`;

const spaceFragment = `
${spaceGLSL}
varying vec3 vDir;
void main() {
  gl_FragColor = vec4(min(spaceColor(normalize(vDir)) * 1.5, vec3(16.0)), 1.0);
}`;

export default function SkyEnvironment({ mode = 'ffa' }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);

  useEffect(() => {
    const space = mode === 'fleet';
    const uniforms = space ? spaceUniforms() : skyUniforms();
    if (!space) uniforms.sunDisk.value = 0;
    const material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader: space ? spaceFragment : fragmentShader,
      uniforms,
      side: THREE.BackSide,
    });
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(100, 48, 24), material);
    const envScene = new THREE.Scene();
    envScene.add(sphere);
    const pmrem = new THREE.PMREMGenerator(gl);
    const target = pmrem.fromScene(envScene, 0, 0.1, 1000);
    scene.environment = target.texture;
    scene.environmentIntensity = space ? 0.8 : 1;

    return () => {
      scene.environment = null;
      target.dispose();
      pmrem.dispose();
      sphere.geometry.dispose();
      material.dispose();
    };
  }, [gl, scene, mode]);

  return null;
}
