'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { env } from './environment.js';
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
uniform float overcast;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  vec3 col = skyColor(d);
  float cover = clamp(overcast, 0.0, 1.0) * smoothstep(-0.05, 0.12, d.y);
  col = mix(col, ambSky * 2.1 + scatterE * 0.012, cover);
  gl_FragColor = vec4(min(col, vec3(16.0)), 1.0);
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
  const kit = useRef(null);

  useEffect(() => {
    const space = mode === 'fleet';
    const uniforms = space ? spaceUniforms() : { ...skyUniforms(), overcast: { value: 0 } };
    if (!space) uniforms.sunDisk = { value: 0 };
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
    const k = { space, uniforms, envScene, pmrem, target: null, at: -10, sun: -100, cover: -1 };
    kit.current = k;
    if (space) {
      k.target = pmrem.fromScene(envScene, 0, 0.1, 1000);
      scene.environment = k.target.texture;
      scene.environmentIntensity = 0.8;
    }

    return () => {
      kit.current = null;
      scene.environment = null;
      k.target?.dispose();
      pmrem.dispose();
      sphere.geometry.dispose();
      material.dispose();
    };
  }, [gl, scene, mode]);

  useFrame(({ clock }) => {
    const k = kit.current;
    if (!k || k.space) return;
    const now = clock.elapsedTime;
    const cover = Math.min(1, env.cloudy * 0.35 + env.rain * 0.65);
    const step = env.sunHeight < 12 && env.sunHeight > -12 ? 0.7 : 2.5;
    if (k.target && (now - k.at < 1.2 || (Math.abs(env.sunHeight - k.sun) < step && Math.abs(cover - k.cover) < 0.08))) return;
    k.at = now;
    k.sun = env.sunHeight;
    k.cover = cover;
    k.uniforms.overcast.value = cover;
    const next = k.pmrem.fromScene(k.envScene, 0, 0.1, 1000, { size: 128 });
    k.target?.dispose();
    k.target = next;
    scene.environment = next.texture;
  }, -0.5);

  return null;
}
