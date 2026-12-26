import * as THREE from 'three';

export const VORTEX_POINTS = 72;
export const VORTEX_TELEPORT = 150;

function smoothstep(a, b, x) {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
}

export function vortexStrength({ turnRate = 0, speed = 0, boost = 0 } = {}) {
  const v = Math.max(speed, 0);
  const accel = Math.abs(turnRate) * v;
  const pull = smoothstep(45, 170, accel);
  const fast = smoothstep(150, 240, v) * 0.3;
  return Math.min(1, Math.max(pull, fast) * (1 + Math.min(Math.max(boost, 0), 1) * 0.15));
}

export function createTrail(points = VORTEX_POINTS) {
  return {
    points,
    pos: new Float32Array(points * 3),
    age: new Float32Array(points),
    power: new Float32Array(points),
    head: 0,
    count: 0,
    sinceEmit: 0,
    prevTip: new THREE.Vector3(),
    hasPrev: false,
  };
}

export function clearTrail(trail) {
  trail.count = 0;
  trail.head = 0;
  trail.sinceEmit = 0;
  trail.hasPrev = false;
}

export function stepTrail(trail, tip, dt, power, life, emitting) {
  if (trail.hasPrev && trail.prevTip.distanceToSquared(tip) > VORTEX_TELEPORT * VORTEX_TELEPORT) clearTrail(trail);
  trail.prevTip.copy(tip);
  trail.hasPrev = true;
  const n = trail.points;
  for (let i = 0; i < trail.count; i++) {
    const idx = (trail.head - 1 - i + n * 2) % n;
    trail.age[idx] += dt;
  }
  while (trail.count > 0) {
    const oldest = (trail.head - trail.count + n * 2) % n;
    if (trail.age[oldest] < life) break;
    trail.count -= 1;
  }
  if (!emitting) {
    trail.sinceEmit = 0;
    return;
  }
  trail.sinceEmit += dt;
  const interval = life / (n - 2);
  if (trail.count === 0 || trail.sinceEmit >= interval) {
    trail.sinceEmit = Math.min(Math.max(trail.sinceEmit - interval, 0), interval);
    const k = trail.head;
    trail.pos[k * 3] = tip.x;
    trail.pos[k * 3 + 1] = tip.y;
    trail.pos[k * 3 + 2] = tip.z;
    trail.age[k] = 0;
    trail.power[k] = power;
    trail.head = (k + 1) % n;
    trail.count = Math.min(trail.count + 1, n);
  }
}

const pa = new THREE.Vector3();
const pb = new THREE.Vector3();
const pc = new THREE.Vector3();
const tangent = new THREE.Vector3();
const view = new THREE.Vector3();
const side = new THREE.Vector3();
const lastSide = new THREE.Vector3();

function pointAt(trail, list, j, out) {
  if (j === 0 && list.head) return out.copy(list.tip);
  const i = j - (list.head ? 1 : 0);
  const idx = (trail.head - 1 - i + trail.points * 2) % trail.points;
  return out.set(trail.pos[idx * 3], trail.pos[idx * 3 + 1], trail.pos[idx * 3 + 2]);
}

function pointInfo(trail, list, j) {
  if (j === 0 && list.head) return list.headInfo.set(0, list.power);
  const i = j - (list.head ? 1 : 0);
  const idx = (trail.head - 1 - i + trail.points * 2) % trail.points;
  return list.headInfo.set(trail.age[idx], trail.power[idx]);
}

const listState = { head: false, tip: new THREE.Vector3(), power: 0, headInfo: new THREE.Vector2() };

export function writeRibbon(trail, tip, emitting, power, camera, width, life, opacity, arrays, vertexOffset) {
  const { position, uv, alpha } = arrays;
  listState.head = emitting && trail.count > 0;
  listState.tip.copy(tip);
  listState.power = power;
  const m = trail.count + (listState.head ? 1 : 0);
  if (m < 2) return 0;
  lastSide.set(0, 1, 0);
  let visible = 0;
  for (let j = 0; j < m; j++) {
    pointAt(trail, listState, j, pb);
    pointAt(trail, listState, Math.max(j - 1, 0), pa);
    pointAt(trail, listState, Math.min(j + 1, m - 1), pc);
    tangent.subVectors(pa, pc);
    view.subVectors(camera.position, pb);
    side.crossVectors(tangent, view);
    const len = side.length();
    if (len > 1e-6) {
      side.multiplyScalar(1 / len);
      if (side.dot(lastSide) < 0) side.negate();
      lastSide.copy(side);
    } else {
      side.copy(lastSide);
    }
    const info = pointInfo(trail, listState, j);
    const f = Math.min(info.x / life, 1);
    const w = width * (0.55 + 1.9 * Math.pow(f, 0.7)) * 0.5;
    const fadeIn = Math.min(info.x / 0.05, 1);
    const near = smoothstep(width * 8, width * 40, view.length());
    const a = info.y * Math.pow(1 - f, 1.6) * (0.35 + 0.65 * fadeIn) * near * opacity;
    if (a > 0.003) visible += 1;
    const v = (vertexOffset + j * 2) * 3;
    position[v] = pb.x - side.x * w;
    position[v + 1] = pb.y - side.y * w;
    position[v + 2] = pb.z - side.z * w;
    position[v + 3] = pb.x + side.x * w;
    position[v + 4] = pb.y + side.y * w;
    position[v + 5] = pb.z + side.z * w;
    const u = (vertexOffset + j * 2) * 2;
    uv[u] = f;
    uv[u + 1] = -1;
    uv[u + 2] = f;
    uv[u + 3] = 1;
    const al = vertexOffset + j * 2;
    alpha[al] = a;
    alpha[al + 1] = a;
  }
  return visible > 0 ? m : 0;
}
