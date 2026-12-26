import * as THREE from 'three';
import { game } from './game.js';

const probe = new THREE.Vector3();
const center = new THREE.Vector3();

export function insideCapital(point, margin = 0) {
  for (const c of game.capitals) {
    for (const b of c.colliders) {
      if (
        point.x > b.min.x - margin &&
        point.x < b.max.x + margin &&
        point.y > b.min.y - margin &&
        point.y < b.max.y + margin &&
        point.z > b.min.z - margin &&
        point.z < b.max.z + margin
      )
        return c;
    }
  }
  return null;
}

export function capitalAvoidance(position, velocity, out, lookahead = 2.5, margin = 160) {
  let hit = false;
  for (const c of game.capitals) {
    for (const b of c.colliders) {
      probe.copy(position).addScaledVector(velocity, lookahead);
      if (
        probe.x > b.min.x - margin &&
        probe.x < b.max.x + margin &&
        probe.y > b.min.y - margin &&
        probe.y < b.max.y + margin &&
        probe.z > b.min.z - margin &&
        probe.z < b.max.z + margin
      ) {
        b.getCenter(center);
        probe.sub(center).normalize();
        probe.y += 0.35;
        out.addScaledVector(probe.normalize(), 2.5);
        hit = true;
      }
    }
  }
  return hit;
}
