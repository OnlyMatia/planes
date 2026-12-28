import * as THREE from 'three';

export const FERN = 5;
export const TALL = [22, 19, 17, 15, 2.6, 1, 1.5];

export function rng(seed) {
  let s = seed;
  return (a = 0, b = 1) => {
    s = (s * 16807) % 2147483647;
    return a + (s / 2147483647) * (b - a);
  };
}

export function trunkLine(r, height, bend, steps) {
  const a = r(0, 6.28);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const off = Math.sin(t * 2.6) * bend;
    return new THREE.Vector3(Math.cos(a) * off, t * height - (i === 0 ? 0.3 : 0), Math.sin(a) * off);
  });
}

export function along(points, y) {
  for (let i = 1; i < points.length; i++) {
    if (points[i].y < y && i < points.length - 1) continue;
    const a = points[i - 1];
    const b = points[i];
    return a.clone().lerp(b, Math.min(1, Math.max(0, (y - a.y) / Math.max(0.001, b.y - a.y))));
  }
  return points[points.length - 1].clone();
}

export function flare(points, foot, top) {
  return points.map((_, i) => {
    const t = i / (points.length - 1);
    return (foot + (top - foot) * t ** 0.85) * (i === 0 ? 1.5 : i === 1 && points.length > 6 ? 1.04 : 1);
  });
}

function stem(seed, height, bend, steps, foot, top) {
  const line = trunkLine(rng(seed), height, bend, steps);
  return { line, radii: flare(line, foot, top) };
}

const STEMS = [
  stem(311, TALL[0] * 0.97, 0.28, 10, 0.3, 0.05),
  stem(733, TALL[1] * 0.98, TALL[1] * 0.006, 8, TALL[1] * 0.0137, TALL[1] * 0.001),
  stem(547, TALL[2] * 0.4, 0.2, 7, 0.32, 0.19),
  stem(991, TALL[3] * 0.8, 0.35, 7, 0.15, 0.035),
];

export function trunkAt(tree, height, out) {
  const s = STEMS[tree.kind];
  if (!s) return false;
  const y = (height * TALL[tree.kind]) / tree.size;
  const { line, radii } = s;
  if (y > line[line.length - 1].y) return false;
  let i = 1;
  while (i < line.length - 1 && line[i].y < y) i += 1;
  const a = line[i - 1];
  const b = line[i];
  const k = Math.min(1, Math.max(0, (y - a.y) / (b.y - a.y)));
  const x = (a.x + (b.x - a.x) * k) * tree.wide;
  const z = (a.z + (b.z - a.z) * k) * tree.wide;
  const c = Math.cos(tree.turn);
  const q = Math.sin(tree.turn);
  out.u = tree.u + x * c + z * q;
  out.v = tree.v - x * q + z * c;
  out.r = (radii[i - 1] + (radii[i] - radii[i - 1]) * k) * tree.wide * 0.98;
  return true;
}
