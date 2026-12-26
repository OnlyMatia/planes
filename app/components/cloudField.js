import { CLOUD, cloudState } from './cloudParams.js';
import { env } from './environment.js';
import { segmentBlockedByTerrain } from './terrain.js';

const sample = [0, 0, 0, 0];

function smoothstep(e0, e1, x) {
  const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
  return t * t * (3 - 2 * t);
}

function remap(v, a, b, c, d) {
  return c + ((v - a) / (b - a)) * (d - c);
}

function clamp01(v) {
  return Math.min(Math.max(v, 0), 1);
}

function sampleNoise(x, y, z) {
  const data = cloudState.data;
  const n = cloudState.size;
  const fx = x * n - 0.5;
  const fy = y * n - 0.5;
  const fz = z * n - 0.5;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const z0 = Math.floor(fz);
  const tx = fx - x0;
  const ty = fy - y0;
  const tz = fz - z0;
  sample[0] = 0;
  sample[1] = 0;
  sample[2] = 0;
  sample[3] = 0;
  for (let dz = 0; dz < 2; dz++) {
    const iz = (((z0 + dz) % n) + n) % n;
    const wz = dz ? tz : 1 - tz;
    for (let dy = 0; dy < 2; dy++) {
      const iy = (((y0 + dy) % n) + n) % n;
      const wy = dy ? ty : 1 - ty;
      for (let dx = 0; dx < 2; dx++) {
        const ix = (((x0 + dx) % n) + n) % n;
        const w = (dx ? tx : 1 - tx) * wy * wz;
        const i = ((iz * n + iy) * n + ix) * 4;
        sample[0] += data[i] * w;
        sample[1] += data[i + 1] * w;
        sample[2] += data[i + 2] * w;
        sample[3] += data[i + 3] * w;
      }
    }
  }
  sample[0] /= 255;
  sample[1] /= 255;
  sample[2] /= 255;
  sample[3] /= 255;
  return sample;
}

export function cloudDensity(x, y, z) {
  if (!cloudState.data) return 0;
  const h = (y - CLOUD.bottom) / (CLOUD.top - CLOUD.bottom);
  if (h <= 0 || h >= 1) return 0;
  const qx = x + cloudState.time * CLOUD.windX;
  const qz = z + cloudState.time * CLOUD.windZ;
  const weather = clamp01(remap(sampleNoise(qx * CLOUD.weatherScale, 0.37, qz * CLOUD.weatherScale)[0], 0.6, 0.78, 0, 1));
  const cov = Math.min(Math.max((env.coverage + (weather - 0.5) * 0.5) * (1 - CLOUD.topTaper * h), 0), 0.97);
  const edge = smoothstep(0, 0.07, h) * (1 - smoothstep(0.35, 1, h));
  const s = sampleNoise(qx * CLOUD.baseScale, y * CLOUD.baseScale, qz * CLOUD.baseScale);
  const wf = s[1] * 0.625 + s[2] * 0.25 + s[3] * 0.125;
  const shape = clamp01(remap(remap(s[0], wf - 1, 1, 0, 1), 0.7, 0.9, 0, 1)) * edge;
  const d = clamp01(remap(shape, 1 - cov, 1, 0, 1));
  return smoothstep(0.12, 0.45, d);
}

export function cloudTransmittance(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const steps = Math.min(Math.max(Math.ceil(distance / 25), 6), 60);
  const stepLen = distance / steps;
  let od = 0;
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    od += cloudDensity(a.x + dx * t, a.y + dy * t, a.z + dz * t) * stepLen;
    if (od * CLOUD.extinction > 4) break;
  }
  return Math.exp(-od * CLOUD.extinction);
}

export function canSee(a, b) {
  if (segmentBlockedByTerrain(a, b)) return false;
  if (!cloudState.data) return true;
  return cloudTransmittance(a, b) > 0.25;
}
