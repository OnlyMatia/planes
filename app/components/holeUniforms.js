import * as THREE from 'three';

export const SHOWN = 32;

export const holeUniforms = {
  holeAt: { value: new THREE.Vector3() },
  holeCount: { value: 0 },
  holeArea: { value: new THREE.Vector4() },
  holeA: { value: Array.from({ length: SHOWN }, () => new THREE.Vector4()) },
  holeB: { value: Array.from({ length: SHOWN }, () => new THREE.Vector4()) },
};
