'use client';

import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { game } from './game.js';
import { fireMissile, MISSILE_SLOTS, missileQuaternion, missiles, updateLock, updateMissiles } from './missiles.js';

const nozzle = new THREE.Vector3();
const scale = new THREE.Vector3();
const quat = new THREE.Quaternion();
const matrix = new THREE.Matrix4();

const flameVertex = `
varying float vAlong;
void main() {
  vAlong = uv.y;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;

const flameFragment = `
varying float vAlong;
void main() {
  vec3 color = mix(vec3(17.0, 13.0, 8.0), vec3(9.0, 2.8, 0.5), smoothstep(0.0, 0.75, vAlong));
  gl_FragColor = vec4(color * (1.0 - 0.6 * vAlong), 1.0);
}`;

const SKIN = new THREE.Color('#c9ccd0');
const SEEKER = new THREE.Color('#22262c');
const BAND = new THREE.Color('#b9952f');
const FIN = new THREE.Color('#8f949b');

function paint(geometry, color) {
  const n = geometry.attributes.position.count;
  const data = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) color.toArray(data, i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(data, 3));
  return geometry;
}

function bodyGeometry() {
  const parts = [
    paint(new THREE.CylinderGeometry(0.15, 0.15, 2.1, 12).rotateX(Math.PI / 2), SKIN),
    paint(new THREE.CylinderGeometry(0.154, 0.154, 0.1, 12).rotateX(Math.PI / 2).translate(0, 0, 0.62), BAND),
    paint(new THREE.ConeGeometry(0.15, 0.55, 12).rotateX(Math.PI / 2).translate(0, 0, 1.32), SEEKER),
    paint(new THREE.CylinderGeometry(0.1, 0.13, 0.16, 12).rotateX(-Math.PI / 2).translate(0, 0, -1.12), SEEKER),
    paint(new THREE.BoxGeometry(0.95, 0.025, 0.4).translate(0, 0, -0.82), FIN),
    paint(new THREE.BoxGeometry(0.025, 0.95, 0.4).translate(0, 0, -0.82), FIN),
    paint(new THREE.BoxGeometry(0.6, 0.02, 0.22).translate(0, 0, 0.4), FIN),
    paint(new THREE.BoxGeometry(0.02, 0.6, 0.22).translate(0, 0, 0.4), FIN),
  ];
  return join(parts);
}

const DARK = new THREE.Color('#1a1d22');
const CERAMIC = new THREE.Color('#d9d4c7');
const COPPER = new THREE.Color('#a5663a');

function join(parts) {
  const flat = parts.map((g) => {
    if (!g.index) return g;
    const n = g.toNonIndexed();
    g.dispose();
    return n;
  });
  const merged = mergeGeometries(flat);
  for (const g of flat) g.dispose();
  return merged;
}

function hyperGeometry() {
  const wedge = new THREE.CylinderGeometry(0.5, 0.5, 1, 4, 1).rotateY(Math.PI / 4).rotateX(Math.PI / 2);
  const p = wedge.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const front = p.getZ(i) > 0;
    p.setXYZ(i, p.getX(i) * (front ? 0.06 : 0.72), p.getY(i) * (front ? 0.05 : 0.36), p.getZ(i) * 3.3 + 0.2);
  }
  wedge.computeVertexNormals();
  const parts = [
    paint(wedge, CERAMIC),
    paint(new THREE.CylinderGeometry(0.15, 0.17, 0.7, 14).rotateX(Math.PI / 2).translate(0, -0.03, -1.45), DARK),
    paint(new THREE.BoxGeometry(0.16, 0.05, 1.5).translate(0, -0.1, -0.5), DARK),
  ];
  for (const f of [1, -1]) parts.push(paint(new THREE.BoxGeometry(0.03, 0.42, 0.62).rotateX(-0.5).rotateZ(0.35 * f).translate(-0.24 * f, 0.14, -1.3), SEEKER));
  return join(parts);
}

function empGeometry() {
  const parts = [
    paint(new THREE.CylinderGeometry(0.15, 0.15, 1.9, 14).rotateX(Math.PI / 2).translate(0, 0, -0.1), SKIN),
    paint(new THREE.SphereGeometry(0.2, 16, 10).scale(1, 1, 1.5).translate(0, 0, 0.98), DARK),
    paint(new THREE.BoxGeometry(0.9, 0.025, 0.36).translate(0, 0, -0.84), FIN),
    paint(new THREE.BoxGeometry(0.025, 0.9, 0.36).translate(0, 0, -0.84), FIN),
  ];
  for (let i = 0; i < 4; i++) parts.push(paint(new THREE.TorusGeometry(0.19, 0.035, 8, 20).translate(0, 0, 0.62 - i * 0.2), COPPER));
  return join(parts);
}

function singularityGeometry() {
  const parts = [
    paint(new THREE.CylinderGeometry(0.17, 0.2, 1.3, 14).rotateX(Math.PI / 2).translate(0, 0, -0.55), DARK),
    paint(new THREE.SphereGeometry(0.24, 18, 12).translate(0, 0, 0.55), SEEKER),
  ];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const claw = new THREE.TorusGeometry(0.36, 0.035, 6, 14, Math.PI * 0.95).rotateZ(-Math.PI * 0.475).rotateY(-Math.PI / 2).rotateZ(a).translate(0, 0, 0.5);
    parts.push(paint(claw, SKIN));
    parts.push(paint(new THREE.BoxGeometry(0.42, 0.03, 0.42).translate(0.3, 0, -0.95).rotateZ(a), FIN));
  }
  parts.push(paint(new THREE.TorusGeometry(0.34, 0.03, 8, 24).translate(0, 0, 0.12), COPPER));
  return join(parts);
}

const BODIES = ['heat', 'hyper', 'emp', 'singularity'];
const BUILD = { heat: bodyGeometry, hyper: hyperGeometry, emp: empGeometry, singularity: singularityGeometry };
const counts = [0, 0, 0, 0];

export default function Missiles() {
  const bodies = useRef([]);
  const flames = useRef(null);
  const shapes = useMemo(() => BODIES.map((id) => BUILD[id]()), []);
  const flame = useMemo(() => new THREE.ConeGeometry(0.12, 1, 10, 4, true).rotateX(-Math.PI / 2).translate(0, 0, -0.5), []);
  const bodyMaterial = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.45 }), []);
  const flameMaterial = useMemo(() => new THREE.ShaderMaterial({ vertexShader: flameVertex, fragmentShader: flameFragment, side: THREE.DoubleSide }), []);

  useEffect(
    () => () => {
      for (const g of shapes) g.dispose();
      flame.dispose();
      bodyMaterial.dispose();
      flameMaterial.dispose();
    },
    [shapes, flame, bodyMaterial, flameMaterial],
  );

  useFrame((_, delta) => {
    const dt = game.paused ? 0 : Math.min(delta, 0.05);
    updateLock(dt);
    if (game.input.missile) {
      game.input.missile = false;
      if (!game.paused) fireMissile();
    }
    updateMissiles(dt);

    if (!bodies.current[0] || !flames.current) return;
    let count = 0;
    counts.fill(0);
    let burning = 0;
    for (const m of missiles) {
      if (!m.active) continue;
      const k = m.seeker.scale;
      missileQuaternion(m, quat);
      matrix.compose(m.position, quat, scale.setScalar(k));
      const kind = Math.max(0, BODIES.indexOf(m.type));
      bodies.current[kind].setMatrixAt(counts[kind], matrix);
      counts[kind] += 1;
      count += 1;
      if (!m.burning) continue;
      const length = (1.9 + 0.35 * Math.sin(game.time * 71 + count * 2.1)) * k * (m.type === 'hyper' ? 3 : 1);
      nozzle.set(0, 0, -1.18 * k).applyQuaternion(quat).add(m.position);
      matrix.compose(nozzle, quat, scale.set(k, k, length));
      flames.current.setMatrixAt(burning, matrix);
      burning += 1;
    }
    for (let i = 0; i < BODIES.length; i++) {
      const mesh = bodies.current[i];
      mesh.count = counts[i];
      mesh.visible = counts[i] > 0;
      if (counts[i]) mesh.instanceMatrix.needsUpdate = true;
    }
    flames.current.count = burning;
    if (burning) flames.current.instanceMatrix.needsUpdate = true;
  });

  return (
    <>
      {shapes.map((shape, i) => (
        <instancedMesh
          key={BODIES[i]}
          ref={(el) => {
            bodies.current[i] = el;
          }}
          args={[shape, bodyMaterial, MISSILE_SLOTS]}
          frustumCulled={false}
        />
      ))}
      <instancedMesh ref={flames} args={[flame, flameMaterial, MISSILE_SLOTS]} frustumCulled={false} />
    </>
  );
}
