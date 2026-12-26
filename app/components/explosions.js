import * as THREE from 'three';
import { flashes } from './storm.js';

export const EXPLOSION_SLOTS = 28;
export const EXPLOSION_DURATION = 5.5;
export const SPARK_DURATION = 0.6;
export const SPARK_LIMIT = 0.4;

export const explosions = Array.from({ length: EXPLOSION_SLOTS }, () => ({
  active: false,
  fresh: false,
  age: 0,
  duration: EXPLOSION_DURATION,
  size: 1,
  position: new THREE.Vector3(),
}));

let cursor = 0;

function takeSlot() {
  let best = null;
  let bestLeft = Infinity;
  for (let i = 0; i < EXPLOSION_SLOTS; i++) {
    const ex = explosions[(cursor + i) % EXPLOSION_SLOTS];
    const left = ex.active ? (ex.fresh ? 100 : 0) + ex.duration - ex.age : -1;
    if (left < bestLeft) {
      bestLeft = left;
      best = ex;
      if (left < 0) break;
    }
  }
  cursor = (explosions.indexOf(best) + 1) % EXPLOSION_SLOTS;
  return best;
}

export function spawnExplosion(position, size = 1) {
  const ex = takeSlot();
  ex.active = true;
  ex.fresh = true;
  ex.age = 0;
  ex.size = size;
  ex.duration = size < SPARK_LIMIT ? SPARK_DURATION : EXPLOSION_DURATION;
  ex.position.copy(position);
  if (size >= 0.5) {
    const flash = flashes[2];
    flash.color.setRGB(1, 0.42, 0.1);
    flash.position.copy(position);
    flash.intensity = 1.6 * size;
  }
}
