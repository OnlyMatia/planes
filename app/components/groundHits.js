import { carveCrater, scorchGround } from './craters.js';
import { game } from './game.js';
import { BASE_SITE, terrainHeight, waterAt } from './terrain.js';

const PAD = 960;
const heading = { x: 0, z: 0 };

function onPad(x, z) {
  return (game.mode === 'assault' || game.mode === 'ground') && Math.hypot(x - BASE_SITE.x, z - BASE_SITE.z) < PAD;
}

export function crater(position, radius, depth, options = {}) {
  if (game.mode === 'fleet') return false;
  const { x, z } = position;
  const ground = terrainHeight(x, z);
  if (ground < -1e8) return false;
  const gap = position.y - ground;
  if (gap > radius * 1.1 || waterAt(x, z)) return false;
  const near = gap > 0 ? 1 - (gap / (radius * 1.1)) * 0.6 : 1;
  const soft = onPad(x, z);
  if (soft && radius < 6) {
    scorchGround(x, z, radius * near, 0.9, 1);
    return true;
  }
  return carveCrater(x, z, { radius: radius * near, depth: depth * near * (soft ? 0.35 : 1), scorch: options.scorch ?? 1, heat: options.heat ?? 1, dir: options.dir || null });
}

export function crashCrater(position, velocity, size = 1) {
  const speed = Math.hypot(velocity.x, velocity.z);
  const flat = speed / Math.max(1, velocity.length ? velocity.length() : speed);
  let dir = null;
  if (flat > 0.55 && speed > 20) {
    heading.x = velocity.x / speed;
    heading.z = velocity.z / speed;
    dir = heading;
  }
  return crater(position, 13 * size, 5 * size, { dir });
}

export function bulletMark(position, size, heat) {
  if (game.mode === 'fleet' || waterAt(position.x, position.z)) return;
  if (size >= 1.6) {
    crater(position, 3 + size * 0.7, 0.8 + size * 0.35, { scorch: 0.7, heat });
    return;
  }
  scorchGround(position.x, position.z, 1.1 + size * 0.9, 0.55, heat);
}
