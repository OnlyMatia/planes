import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const lerp = THREE.MathUtils.lerp;

function sheet(cols, rows, at) {
  const positions = [];
  const index = [];
  const p = new THREE.Vector3();
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      at((i / cols) * 2 - 1, j / rows, p);
      positions.push(p.x, p.y, p.z);
    }
  }
  const w = cols + 1;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * w + i;
      index.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function profile(points, t, out) {
  const f = t * (points.length - 1);
  const i = Math.min(points.length - 2, Math.floor(f));
  const k = f - i;
  out[0] = lerp(points[i][0], points[i + 1][0], k);
  out[1] = lerp(points[i][1], points[i + 1][1], k);
  return out;
}

const pair = [0, 0];

function coaming() {
  const line = [[5.2, -1.36], [4.6, -1.17], [3.8, -1.0], [3.1, -0.92], [2.7, -0.91], [2.56, -0.94], [2.54, -0.99], [2.6, -1.03], [2.84, -1.04]];
  return sheet(36, 28, (u, v, p) => {
    profile(line, v, pair);
    const w = lerp(0.72, 1.62, Math.min(1, v * 1.7));
    const arch = 0.09 * Math.cos(u * Math.PI * 1.1) * (1 - Math.abs(u) * 0.4);
    p.set(u * w, pair[1] + arch - 0.3 * u * u * u * u, pair[0] - 0.24 * u * u);
  });
}

function panel() {
  return sheet(20, 6, (u, v, p) => p.set(u * 1.5, lerp(-1.02, -3.6, v) - 0.26 * u * u * u * u, 2.8 - 0.3 * v - 0.26 * u * u));
}

function sill(side) {
  const line = [[-0.34, -1.14], [0, -1.08], [0.13, -1.1], [0.2, -1.2], [0.22, -2.2]];
  return sheet(28, 12, (u, v, p) => {
    const z = lerp(-3.2, 4.4, (u + 1) / 2);
    profile(line, v, pair);
    const wide = 1.72 - Math.max(0, z - 1.6) * 0.33;
    p.set(side * (wide - pair[0]), pair[1] - Math.max(0, z - 2.4) * 0.05, z);
  });
}

function tube(points, radius, segments = 40, sides = 10) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((q) => new THREE.Vector3(...q))), segments, radius, sides, false);
}

function bow(z, lean, wide, high, radius) {
  const points = [];
  for (let i = 0; i <= 18; i++) {
    const a = (i / 18) * Math.PI;
    const s = Math.sin(a);
    points.push([Math.cos(a) * wide, -1.12 + (high + 1.12) * s ** 0.8, z - lean * s]);
  }
  return tube(points, radius, 60, 10);
}

function box(w, h, d, x, y, z, rx = 0, ry = 0) {
  return new THREE.BoxGeometry(w, h, d).rotateX(rx).rotateY(ry).translate(x, y, z);
}

function plain(list) {
  return mergeGeometries(
    list.map((g) => {
      const flat = g.index ? g.toNonIndexed() : g;
      flat.deleteAttribute('uv');
      return flat;
    }),
  );
}

export const SCREENS = [
  { x: 0.86, y: -1.42, z: 2.46, w: 0.68, h: 0.68, yaw: 0.2 },
  { x: 0, y: -1.42, z: 2.56, w: 0.74, h: 0.74, yaw: 0 },
  { x: -0.86, y: -1.42, z: 2.46, w: 0.68, h: 0.68, yaw: -0.2 },
];

export function buildCockpit(kind) {
  const shell = [coaming(), panel(), sill(1), sill(-1)];
  const metal = [];
  for (const s of SCREENS) {
    const t = 0.045;
    const frame = [box(s.w + t * 2, t, 0.05, 0, s.h / 2 + t / 2, 0), box(s.w + t * 2, t, 0.05, 0, -s.h / 2 - t / 2, 0), box(t, s.h, 0.05, s.w / 2 + t / 2, 0, 0), box(t, s.h, 0.05, -s.w / 2 - t / 2, 0, 0)];
    for (let i = 0; i < 5; i++) frame.push(box(0.05, 0.022, 0.03, (i - 2) * s.w * 0.2, s.h / 2 + t / 2, -0.035));
    for (const g of frame) metal.push(g.rotateX(0.24).rotateY(s.yaw).translate(s.x, s.y, s.z - 0.03));
  }
  if (kind === 'rotor') {
    metal.push(bow(2.4, 0.5, 1.62, 1.05, 0.05), bow(0.2, 0, 1.75, 1.3, 0.05));
    metal.push(tube([[0, -1, 4.2], [0, 0.1, 3.2], [0, 1.02, 1.95], [0, 1.28, 0.2], [0, 1.3, -2.4]], 0.034));
    for (const s of [1, -1]) metal.push(tube([[s * 1.15, -1.18, 4.1], [s * 1.38, 0.1, 2.9], [s * 1.3, 0.62, 1.4], [s * 1.36, 0.76, 0.2], [s * 1.36, 0.76, -2.4]], 0.034));
  } else if (kind === 'space') {
    metal.push(bow(2.1, 0.9, 1.7, 1.2, 0.045));
    for (const s of [1, -1]) metal.push(tube([[s * 0.62, -1.12, 4.7], [s * 0.82, -0.2, 3.6], [s * 0.72, 0.75, 2.2], [s * 0.62, 1.1, 0.4]], 0.045));
  } else {
    metal.push(bow(1.85, 0.7, 1.72, 1.22, 0.042), bow(1.78, 0.7, 1.76, 1.26, 0.03));
    metal.push(bow(-1.2, 0, 1.7, 1.25, 0.08));
    for (const s of [1, -1]) metal.push(box(0.05, 0.34, 0.07, s * 1.66, -0.42, 1.62), box(0.05, 0.05, 0.13, s * 1.64, -0.26, 1.62), box(0.05, 0.05, 0.13, s * 1.64, -0.58, 1.62));
  }
  metal.push(box(0.6, 0.05, 0.52, 0, -0.84, 3.02), box(0.42, 0.03, 0.3, 0, -0.81, 3.0), box(0.022, 0.42, 0.045, 0.4, -0.64, 3.1, -0.26), box(0.022, 0.42, 0.045, -0.4, -0.64, 3.1, -0.26));
  for (const s of [1, -1]) {
    metal.push(tube([[s * 1.76, -1.075, -3], [s * 1.76, -1.075, 1.5], [s * 1.5, -1.09, 2.4], [s * 1.16, -1.14, 3.4], [s * 0.84, -1.22, 4.3]], 0.022, 60, 8));
    for (let i = 0; i < 6; i++) metal.push(box(0.06, 0.03, 0.06, s * (0.43 + (i % 2) * 0.1), -1.2 - Math.floor(i / 2) * 0.15, 2.52, 0.24));
    for (let i = 0; i < 7; i++) metal.push(box(0.07, 0.035, 0.05, s * (1.86 - (i > 4 ? 0.02 : 0)), -1.09, 0.2 + i * 0.17));
    metal.push(box(0.2, 0.07, 0.1, s * 0.52, -0.87, 2.62));
  }
  const glass = new THREE.PlaneGeometry(0.8, 0.44).rotateX(-0.26).translate(0, -0.62, 3.1);
  const lamps = [1, -1].map((s) => new THREE.PlaneGeometry(0.15, 0.045).rotateY(Math.PI).translate(s * 0.52, -0.868, 2.565));
  return { shell: plain(shell), metal: plain(metal), glass, lamps };
}
