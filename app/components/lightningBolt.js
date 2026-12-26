import * as THREE from 'three';

const tmp = new THREE.Vector3();
const axis = new THREE.Vector3();
const p1 = new THREE.Vector3();
const p2 = new THREE.Vector3();
const ref = new THREE.Vector3();

function channel(start, end, levels, roughness) {
  let points = [start.clone(), end.clone()];
  let disp = start.distanceTo(end) * roughness;
  for (let l = 0; l < levels; l++) {
    const next = [];
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const mid = a.clone().lerp(b, 0.5);
      tmp.randomDirection().multiplyScalar(disp);
      tmp.y *= 0.35;
      mid.add(tmp);
      next.push(a, mid);
    }
    next.push(points[points.length - 1]);
    points = next;
    disp *= 0.55;
  }
  return points;
}

export function createBoltGeometry(start, end, width) {
  const segments = [];
  const main = channel(start, end, 6, 0.16);
  for (let i = 0; i < main.length - 1; i++) segments.push([main[i], main[i + 1], width]);
  const total = start.distanceTo(end);
  const branches = 2 + Math.floor(Math.random() * 4);
  for (let b = 0; b < branches; b++) {
    const idx = Math.floor(main.length * (0.15 + Math.random() * 0.55));
    const from = main[idx];
    const dir = main[Math.min(idx + 1, main.length - 1)].clone().sub(from).normalize();
    dir.add(tmp.randomDirection().multiplyScalar(0.9)).normalize();
    if (dir.y > -0.2) dir.y = -0.2 - Math.random() * 0.5;
    const to = from.clone().addScaledVector(dir.normalize(), total * (0.12 + Math.random() * 0.25));
    const branch = channel(from, to, 4, 0.18);
    for (let i = 0; i < branch.length - 1; i++) segments.push([branch[i], branch[i + 1], width * 0.45]);
  }

  const positions = new Float32Array(segments.length * 8 * 3);
  const indices = [];
  let v = 0;
  for (const [a, b, w] of segments) {
    axis.subVectors(b, a).normalize();
    ref.set(0, 1, 0);
    if (Math.abs(axis.dot(ref)) > 0.9) ref.set(1, 0, 0);
    p1.crossVectors(axis, ref).normalize().multiplyScalar(w * 0.5);
    p2.crossVectors(axis, p1).normalize().multiplyScalar(w * 0.5);
    for (const p of [p1, p2]) {
      const base = v;
      for (const [o, s] of [
        [a, 1],
        [a, -1],
        [b, 1],
        [b, -1],
      ]) {
        positions[v * 3] = o.x + p.x * s;
        positions[v * 3 + 1] = o.y + p.y * s;
        positions[v * 3 + 2] = o.z + p.z * s;
        v++;
      }
      indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}
