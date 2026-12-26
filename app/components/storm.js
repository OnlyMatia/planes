import * as THREE from 'three';

export const LIGHTNING_SLOTS = 2;

export const atmosphere = { flash: 0 };

export const flashes = [
  { position: new THREE.Vector3(), intensity: 0, color: new THREE.Color('#d6deff') },
  { position: new THREE.Vector3(), intensity: 0, color: new THREE.Color('#d6deff') },
  { position: new THREE.Vector3(), intensity: 0, color: new THREE.Color(1, 0.42, 0.1) },
];
