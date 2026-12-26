import { env } from './environment.js';
import { surfaceHeight, terrainState, waterLevelDepth } from './terrain.js';
import { addDent, addMark, closestDent, deepen, dentAt, dentInfo, DENT_FLOOR, dents, resetDents } from './terrainDents.js';

export const craterState = { count: 0, version: 0 };

const heading = { x: 1, z: 0 };

function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v;
}

function ready() {
  return terrainState.active && terrainState.heights !== null;
}

function changed() {
  craterState.count = dents.count;
  craterState.version++;
}

export function carveCrater(x, z, { radius = 10, depth = 4, scorch = 1, heat = 1, dir = null } = {}) {
  if (!ready() || !Number.isFinite(x) || !Number.isFinite(z) || waterLevelDepth(x, z) > -0.3) return false;
  const r = clamp(radius, 3, 60);
  const limit = Math.min(r * 0.6, DENT_FLOOR);
  const old = closestDent(x, z, r);
  if (old >= 0 && !dir) {
    const was = dentInfo(old);
    const wide = Math.min(60, Math.max(was.radius, r) * 1.04);
    const goal = Math.min(wide * 0.6, DENT_FLOOR, was.depth + clamp(depth, 0, limit) * 0.55);
    deepen(old, wide, Math.max(goal, was.depth), clamp(scorch, 0, 1), clamp(heat, 0, 1.5), env.time);
    changed();
    return goal > was.depth + 0.02;
  }
  const taken = Math.max(0, -dentAt(x, z));
  const e = Math.min(r, 12);
  const gx = surfaceHeight(x + e, z) - surfaceHeight(x - e, z);
  const gz = surfaceHeight(x, z + e) - surfaceHeight(x, z - e);
  const steep = Math.hypot(gx, gz) / (2 * e);
  const room = Math.max(0, limit - taken);
  const deep = Math.min(clamp(depth, 0, limit), room) * (steep > 1 ? Math.max(0.35, 1.6 - steep * 0.6) : 1);
  let way = null;
  if (dir) {
    const l = Math.hypot(dir.x, dir.z);
    if (l > 1e-4) {
      heading.x = dir.x / l;
      heading.z = dir.z / l;
      way = heading;
    }
  }
  addDent(x, z, r, Math.max(deep, 0.05), clamp(scorch, 0, 1), clamp(heat, 0, 1.5), env.time, way);
  changed();
  return deep > 0.05;
}

export function scorchGround(x, z, radius, amount = 0.6, heat = 0) {
  if (!ready() || !Number.isFinite(x) || !Number.isFinite(z) || waterLevelDepth(x, z) > -0.1) return;
  addMark(x, z, clamp(radius, 0.4, 40), clamp(amount, 0, 1), clamp(heat, 0, 1.5), env.time);
}

export function clearCraters() {
  if (dents.count === 0 && dents.marks === 0) return;
  resetDents();
  changed();
}
