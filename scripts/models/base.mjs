import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MeshBVH } from 'three-mesh-bvh';
import { box, cylinder, extrude, Kit, lathe, roundedBox, sphere, superLoft, T, THREE, torus } from './kit.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const tools = createRequire(path.join(process.env.MODEL_TOOLS || root, 'package.json'));
const load = (name) => import(pathToFileURL(tools.resolve(name)).href);
const { NodeIO } = await load('@gltf-transform/core');
const { ALL_EXTENSIONS } = await load('@gltf-transform/extensions');
const { dedup, meshopt, prune, reorder, simplify, weld } = await load('@gltf-transform/functions');
const { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } = await load('meshoptimizer');

const PI = Math.PI;
const SKIRT = 7;

function rng(seed) {
  let s = seed >>> 0;
  return (min = 0, max = 1) => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return min + (s / 4294967296) * (max - min);
  };
}

function baseKit() {
  const k = new Kit({ uvScale: 1, crease: 34 });
  k.minHit = Infinity;
  return k;
}

function skirt(k, w, d, material = 'concrete') {
  k.add(material, box(w, SKIRT, d), T([0, -SKIRT / 2, 0]));
}

function windowRow(k, count, spacing, y, z, { w = 1.5, h = 1.3, flip = 1, material = 'glass' } = {}) {
  for (let i = 0; i < count; i++) {
    const x = (i - (count - 1) / 2) * spacing;
    k.add('trim', box(w + 0.3, h + 0.3, 0.16), T([x, y, z + 0.02 * flip]));
    k.add(material, box(w, h, 0.2), T([x, y, z + 0.05 * flip]));
    k.add('trim', box(w + 0.5, 0.12, 0.4), T([x, y - h / 2 - 0.16, z + 0.1 * flip]));
  }
}

function arch(half, wall, rise, steps, inset = 0) {
  const pts = [];
  pts.push([-(half - inset), 0]);
  pts.push([-(half - inset), wall]);
  for (let i = 1; i < steps; i++) {
    const a = PI - (i / steps) * PI;
    pts.push([Math.cos(a) * (half - inset), wall + Math.pow(Math.sin(a), 0.86) * (rise - inset)]);
  }
  pts.push([half - inset, wall]);
  pts.push([half - inset, 0]);
  return pts;
}

function shell(outer, inner, depth) {
  const sh = new THREE.Shape();
  sh.moveTo(outer[0][0], outer[0][1]);
  for (const p of outer.slice(1)) sh.lineTo(p[0], p[1]);
  for (const p of [...inner].reverse()) sh.lineTo(p[0], p[1]);
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false, steps: 1 });
  g.translate(0, 0, -depth / 2);
  return g;
}

function hangar() {
  const k = baseKit();
  const W = 33;
  const D = 52;
  const wall = 6.2;
  const rise = 12.5;
  const outer = arch(W, wall, rise, 22);
  const inner = arch(W, wall, rise, 22, 0.55);
  k.add('concrete', box(W * 2 + 3, SKIRT, D + 4), T([0, -SKIRT / 2 + 0.05, 0]));
  k.add('hangarRoof', shell(outer, inner, D), T(), { crease: 20 });
  for (let i = 0; i <= 8; i++) {
    const z = -D / 2 + (i / 8) * D;
    k.add('steel', shell(arch(W + 0.42, wall, rise + 0.42, 22), arch(W, wall, rise, 22, -0.05), 0.5), T([0, 0, z]), { crease: 20 });
    if (i > 0 && i < 8) k.add('dark', shell(arch(W, wall, rise, 22, 0.6), arch(W, wall, rise, 22, 1.3), 0.35), T([0, 0, z]), { crease: 20 });
  }
  k.add('concrete', box(0.8, 2.4, D + 0.2), T([-W - 0.25, 1.2, 0]));
  k.add('concrete', box(0.8, 2.4, D + 0.2), T([W + 0.25, 1.2, 0]));
  const back = new THREE.Shape();
  outer.forEach((p, i) => (i ? back.lineTo(p[0], p[1]) : back.moveTo(p[0], p[1])));
  back.closePath();
  k.add('hangarWall', new THREE.ExtrudeGeometry(back, { depth: 0.5, bevelEnabled: false }), T([0, 0, D / 2 - 0.5]));
  for (let i = -3; i <= 3; i++) k.add('steel', box(0.4, wall + rise * Math.sqrt(1 - (i / 4.2) ** 2) - 0.4, 0.5), T([i * 7.6, (wall + rise * Math.sqrt(1 - (i / 4.2) ** 2)) / 2, D / 2 + 0.2]));
  windowRow(k, 6, 7.6, 9.6, D / 2 + 0.1, { w: 4.2, h: 1.6 });
  const doorH = 11.4;
  const doorHalf = 27;
  const front = new THREE.Shape();
  outer.forEach((p, i) => (i ? front.lineTo(p[0], p[1]) : front.moveTo(p[0], p[1])));
  front.closePath();
  const hole = new THREE.Path();
  hole.moveTo(-doorHalf, -0.01);
  hole.lineTo(doorHalf, -0.01);
  hole.lineTo(doorHalf, doorH);
  hole.lineTo(-doorHalf, doorH);
  hole.closePath();
  const frontShape = new THREE.Shape();
  const top = outer.filter((p) => p[1] >= wall);
  frontShape.moveTo(-W, 0);
  top.forEach((p) => frontShape.lineTo(p[0], p[1]));
  frontShape.lineTo(W, 0);
  frontShape.lineTo(doorHalf, 0);
  frontShape.lineTo(doorHalf, doorH);
  frontShape.lineTo(-doorHalf, doorH);
  frontShape.lineTo(-doorHalf, 0);
  frontShape.closePath();
  k.add('hangarWall', new THREE.ExtrudeGeometry(frontShape, { depth: 0.6, bevelEnabled: false }), T([0, 0, -D / 2 + 0.1]));
  k.add('steel', box(doorHalf * 2 + 5, 1, 1.5), T([0, doorH + 0.4, -D / 2 - 0.5]));
  k.add('steel', box(1, doorH, 1.2), T([-doorHalf - 0.4, doorH / 2, -D / 2 - 0.4]));
  k.add('steel', box(1, doorH, 1.2), T([doorHalf + 0.4, doorH / 2, -D / 2 - 0.4]));
  windowRow(k, 5, 6.4, 14.2, -D / 2 - 0.02, { w: 4.4, h: 1.5, flip: -1 });
  const leaf = 9;
  const leaves = [-22.5, -21.2, -13.4, 22.5, 21.4];
  leaves.forEach((x, i) => {
    const z = -D / 2 - 0.55 + (i % 3) * 0.45;
    k.add('door', box(leaf, doorH - 0.2, 0.28), T([x, doorH / 2, z]));
    for (let r = 0; r < 5; r++) k.add('steel', box(leaf, 0.18, 0.42), T([x, 0.6 + r * 2.5, z]));
    k.add('steel', box(0.25, doorH - 0.2, 0.44), T([x - leaf / 2 + 0.1, doorH / 2, z]));
    k.add('steel', box(0.25, doorH - 0.2, 0.44), T([x + leaf / 2 - 0.1, doorH / 2, z]));
    k.add('glass', box(leaf * 0.72, 1.1, 0.34), T([x, 8.8, z]));
  });
  k.add('hazard', box(doorHalf * 2, 0.35, 0.5), T([0, doorH - 0.35, -D / 2 - 0.95]));
  for (let r = 0; r < 3; r++) for (let c = -2; c <= 2; c++) k.add('lampCool', box(3.2, 0.14, 0.5), T([c * 9.5, wall + rise * Math.sqrt(1 - (c / 3.6) ** 2) - 2.4, -16 + r * 15]));
  for (let i = 0; i < 7; i++) {
    const x = [-28, -25.5, -28, 27, 28, 25, 27.5][i];
    const z = [6, 11, 18, 4, 9, 15, 20][i];
    k.add(['olive', 'red', 'steel', 'yellow', 'olive', 'steel', 'red'][i], roundedBox(1.8, 1.4 + (i % 3) * 0.5, 2.4, 0.08), T([x, 0.8, z]));
  }
  k.within(T([W + 6.4, 0, 6]), () => {
    skirt(k, 13, 31);
    k.add('plaster', box(12, 5.4, 30), T([0, 2.7, 0]));
    k.add('roofFlat', box(12.8, 0.5, 30.8), T([0, 5.6, 0]));
    k.add('trim', box(12.9, 0.35, 30.9), T([0, 5.25, 0]));
    k.within(T([6.1, 0, 0], [0, PI / 2, 0]), () => windowRow(k, 7, 3.9, 3, 0, { w: 2, h: 1.5 }));
    k.add('door', box(0.2, 2.4, 1.6), T([6.05, 1.25, -13.6]));
    k.add('door', box(2.2, 2.4, 0.2), T([1, 1.25, -15.05]));
    for (let i = 0; i < 4; i++) {
      k.add('steel', roundedBox(2.4, 1.3, 2, 0.12), T([(i % 2) * 4 - 2, 6.5, i * 6 - 9]));
      k.add('dark', cylinder(0.7, 0.7, 0.1, 18, 'y'), T([(i % 2) * 4 - 2, 7.18, i * 6 - 9]));
    }
    k.add('steel', cylinder(0.25, 0.25, 3.4, 10, 'y'), T([-3.5, 7.2, 12]));
  });
  for (let i = 0; i < 4; i++) {
    const z = -18 + i * 12;
    k.add('steel', cylinder(1.05, 1.2, 1.6, 16, 'y'), T([0, wall + rise + 0.9, z]));
    k.add('steel', cylinder(1.5, 1.5, 0.35, 16, 'y'), T([0, wall + rise + 1.9, z]));
  }
  k.add('steel', box(0.2, 5, 0.2), T([W - 2, wall + rise * 0.32 + 4, D / 2 - 2]));
  return k;
}

function octagon(rBottom, rTop, h, material, k, y, seg = 8) {
  k.add(material, cylinder(rTop, rBottom, h, seg, 'y'), T([0, y + h / 2, 0], [0, PI / seg, 0]), { crease: 10 });
}

function tower() {
  const k = baseKit();
  k.within(T([0, 0, 8]), () => {
    skirt(k, 36, 20);
    k.add('plaster', box(35, 7.6, 19), T([0, 3.8, 0]));
    k.add('plaster', box(20, 3.6, 13), T([-6, 9.4, 1]));
    k.add('roofFlat', box(36, 0.5, 20), T([0, 7.8, 0]));
    k.add('roofFlat', box(21, 0.4, 14), T([-6, 11.4, 1]));
    k.add('trim', box(35.3, 0.3, 19.3), T([0, 4, 0]));
    windowRow(k, 9, 3.6, 2.2, 9.5, { w: 2.2, h: 1.5 });
    windowRow(k, 9, 3.6, 6, 9.5, { w: 2.2, h: 1.5 });
    k.within(T([0, 0, 0], [0, PI, 0]), () => {
      windowRow(k, 9, 3.6, 6, 9.5, { w: 2.2, h: 1.5 });
      windowRow(k, 3, 3.6, 2.2, 9.5, { w: 2.2, h: 1.5 });
    });
    k.within(T([17.5, 0, 0], [0, PI / 2, 0]), () => windowRow(k, 4, 3.8, 6, 0, { w: 2.2, h: 1.5 }));
    k.within(T([-17.5, 0, 0], [0, -PI / 2, 0]), () => windowRow(k, 4, 3.8, 2.4, 0, { w: 2.2, h: 1.5 }));
    k.add('door', box(3.2, 2.7, 0.3), T([11, 1.4, -9.55]));
    k.add('concrete', box(5, 0.3, 2.6), T([11, 3.3, -10.6]));
    for (const [x, z] of [[10, 3], [13, -4], [8, -5]]) k.add('steel', roundedBox(2.6, 1.5, 2.2, 0.1), T([x, 8.7, z]));
    k.add('steel', cylinder(0.09, 0.14, 9, 8, 'y'), T([-13, 15.8, 4]));
    k.add('steel', cylinder(0.06, 0.1, 7, 8, 'y'), T([-10, 14.8, 5]));
    k.within(T([2, 13, 3], [-0.7, 0.5, 0]), () => k.add('white', lathe([[0, 0], [0.9, 0.12], [1.6, 0.45], [1.62, 0.5], [0.9, 0.2], [0, 0.08]], 24, 'y')));
    k.add('steel', cylinder(0.12, 0.12, 1.8, 8, 'y'), T([2, 12.3, 3]));
  });
  k.within(T([0, 0, -8]), () => {
    skirt(k, 12, 12);
    octagon(5, 4.2, 25, 'concreteLight', k, 0);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * PI * 2;
      k.within(T([0, 0, 0], [0, a, 0]), () => k.add('concrete', box(0.9, 25, 0.5), T([0, 12.5, 4.35], [-0.03, 0, 0])));
    }
    for (let i = 0; i < 6; i++) k.add('glass', box(1, 1.8, 0.3), T([0, 3 + i * 3.7, -4.55 + i * 0.12], [0.03, 0, 0]));
    octagon(4.3, 7.4, 3.2, 'concreteLight', k, 24.6);
    k.add('concrete', cylinder(8.6, 8.6, 0.5, 8, 'y'), T([0, 28, 0], [0, PI / 8, 0]), { crease: 10 });
    for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * PI * 2;
      k.within(T([0, 28.2, 0], [0, a, 0]), () => {
        for (let r = 0; r < 3; r++) k.add('steel', box(6.4, 0.07, 0.07), T([0, 0.45 + r * 0.42, 7.75]));
        for (let r = -2; r <= 2; r++) k.add('steel', box(0.07, 1.3, 0.07), T([r * 1.55, 0.65, 7.75]));
      });
    }
    octagon(6, 6, 1.1, 'concreteLight', k, 28.2);
    octagon(6, 7, 3.1, 'glassCab', k, 29.3);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * PI * 2;
      k.within(T([0, 29.3, 0], [0, a, 0]), () => k.add('dark', box(0.28, 3.25, 0.28), T([0, 1.55, 6.55], [0.31, 0, 0])));
    }
    k.add('lampWarm', cylinder(4.6, 4.6, 0.12, 16, 'y'), T([0, 32.1, 0]));
    k.add('white', cylinder(7.6, 7.3, 0.7, 8, 'y'), T([0, 32.7, 0], [0, PI / 8, 0]), { crease: 10 });
    k.add('steel', cylinder(3, 3.2, 1.2, 8, 'y'), T([0, 33.6, 0]));
    k.add('white', sphere(2.1, 24, 16), T([0, 35.9, 0]));
    k.add('steel', cylinder(0.05, 0.11, 7.5, 8, 'y'), T([4, 36.5, 2]));
    k.add('steel', cylinder(0.05, 0.11, 6, 8, 'y'), T([-4.2, 35.8, -2]));
    k.add('steel', cylinder(0.05, 0.09, 5, 8, 'y'), T([-3, 35.4, 3.4]));
    for (const y of [36, 37.2, 38.4]) k.add('steel', box(1.6, 0.05, 0.05), T([4, y, 2]));
  });
  return k;
}

function lattice(k, half, h, bays, material = 'steel', taper = 0.7) {
  const at = (y) => half * (1 - (1 - taper) * (y / h));
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    beam(k, material, [sx * half, 0, sz * half], [sx * at(h), h, sz * at(h)], 0.42);
  }
  for (let b = 0; b < bays; b++) {
    const y0 = (b / bays) * h;
    const y1 = ((b + 1) / bays) * h;
    const a = at(y0);
    const c = at(y1);
    for (let s = 0; s < 4; s++) {
      k.within(T([0, 0, 0], [0, (s * PI) / 2, 0]), () => {
        beam(k, material, [-a, y0, a], [c, y1, c], 0.2);
        beam(k, material, [a, y0, a], [-c, y1, c], 0.2);
        beam(k, material, [-c, y1, c], [c, y1, c], 0.26);
      });
    }
  }
}

function beam(k, material, from, to, size, depth = size) {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const dir = b.clone().sub(a);
  const length = dir.length();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.normalize());
  m.compose(a.add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1));
  k.add(material, box(size, depth, length), m);
}

function radar() {
  const k = baseKit();
  skirt(k, 17, 17);
  k.add('concrete', box(16, 1.2, 16), T([0, 0.6, 0]));
  k.within(T([0, 1.2, 0]), () => lattice(k, 5.4, 14, 4, 'steel', 0.72));
  k.add('steel', box(11, 0.5, 11), T([0, 15.4, 0]));
  for (let s = 0; s < 4; s++) {
    k.within(T([0, 15.6, 0], [0, (s * PI) / 2, 0]), () => {
      k.add('steel', box(11, 0.08, 0.08), T([0, 1.2, 5.4]));
      k.add('steel', box(11, 0.08, 0.08), T([0, 0.65, 5.4]));
      for (let i = -3; i <= 3; i++) k.add('steel', box(0.08, 1.2, 0.08), T([i * 1.75, 0.6, 5.4]));
    });
  }
  k.add('plaster', box(6.5, 4.2, 4.5), T([0, 3.3, 0]));
  k.add('door', box(1.3, 2.2, 0.2), T([1.6, 2.3, -2.3]));
  k.add('dark', cylinder(1.8, 2.2, 1.6, 20, 'y'), T([0, 16.4, 0]));
  beam(k, 'steel', [-5, 1.2, 4.6], [-4.2, 15.4, 4.3], 0.12);
  beam(k, 'steel', [-4.3, 1.2, 4.6], [-3.5, 15.4, 4.3], 0.12);
  for (let i = 0; i < 26; i++) k.add('steel', box(0.7, 0.06, 0.06), T([-4.62 + i * 0.03, 1.6 + i * 0.53, 4.58 - i * 0.011]));
  return k;
}

function radarHead() {
  const k = baseKit();
  k.add('dark', cylinder(1.3, 1.6, 2.4, 20, 'y'), T([0, 1.2, 0]));
  k.add('steel', roundedBox(3.4, 1.6, 2.6, 0.2), T([0, 2.9, -0.4]));
  const cols = 22;
  const rows = 10;
  const half = 8;
  const high = 3.6;
  const depthAt = (x, y) => 0.028 * x * x + 0.05 * y * y;
  const pos = [];
  const idx = [];
  const edge = (x) => high * Math.sqrt(Math.max(0, 1 - (x / (half * 1.03)) ** 4));
  for (let layer = 0; layer < 2; layer++) {
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const x = (i / cols - 0.5) * 2 * half;
        const y = (j / rows - 0.5) * 2 * edge(x);
        pos.push(x, y, depthAt(x, y) - layer * 0.16);
      }
    }
  }
  const ring = cols + 1;
  const off = ring * (rows + 1);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const a = j * ring + i;
      idx.push(a, a + 1, a + ring, a + 1, a + ring + 1, a + ring);
      const b = a + off;
      idx.push(b, b + ring, b + 1, b + 1, b + ring, b + ring + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  k.within(T([0, 5.6, 0.2], [-0.12, 0, 0]), () => {
    k.add('white', g, T(), { crease: 60 });
    for (let i = -4; i <= 4; i++) beam(k, 'steel', [i * 1.8, -edge(i * 1.8) * 0.96, depthAt(i * 1.8, 3) - 0.35], [i * 1.8, edge(i * 1.8) * 0.96, depthAt(i * 1.8, 3) - 0.35], 0.16);
    for (const y of [-2.2, 0, 2.2]) {
      beam(k, 'steel', [-6.6, y, depthAt(6.6, y) - 0.5], [0, y, -0.45], 0.2);
      beam(k, 'steel', [6.6, y, depthAt(6.6, y) - 0.5], [0, y, -0.45], 0.2);
    }
    beam(k, 'steel', [0, -3.2, 0.1], [0, -1, 6.4], 0.22);
    beam(k, 'steel', [-2.6, -2.9, 0.3], [0, -1, 6.4], 0.14);
    beam(k, 'steel', [2.6, -2.9, 0.3], [0, -1, 6.4], 0.14);
    k.add('dark', box(2.6, 0.9, 0.9), T([0, -0.8, 6.5]));
  });
  k.add('steel', box(2.6, 1.6, 1.6), T([0, 4.3, -2.2]));
  beam(k, 'steel', [0, 3.4, -0.6], [0, 5.2, -0.4], 0.9);
  k.add('red', cylinder(0.18, 0.18, 0.5, 10, 'y'), T([0, 9.6, 0.4]));
  return k;
}

function tank(k, x, z, r, h, seg = 40) {
  k.within(T([x, 0, z]), () => {
    k.add('concrete', cylinder(r + 0.8, r + 0.8, 0.6, seg, 'y'), T([0, 0.3, 0]));
    k.add('tank', cylinder(r, r, h, seg, 'y', true), T([0, 0.6 + h / 2, 0]));
    k.add('tank', lathe([[0, h + r * 0.17], [r * 0.35, h + r * 0.155], [r * 0.7, h + r * 0.09], [r + 0.12, h]].reverse(), seg, 'y'), T([0, 0.6, 0]), { crease: 20 });
    for (let i = 1; i < 5; i++) k.add('tankBand', torus(r + 0.03, 0.09, 4, seg), T([0, 0.6 + (h * i) / 5, 0], [PI / 2, 0, 0]));
    k.add('steel', torus(r + 0.02, 0.14, 4, seg), T([0, 0.6 + h, 0], [PI / 2, 0, 0]));
    const steps = 30;
    for (let i = 0; i < steps; i++) {
      const a = 0.4 + (i / steps) * 2.5;
      k.within(T([0, 0.8 + (i / steps) * h, 0], [0, a, 0]), () => {
        k.add('steel', box(0.4, 0.07, 1.1), T([0, 0, r + 0.6]));
        if (i % 3 === 0) k.add('steel', box(0.06, 1.1, 0.06), T([0, 0.55, r + 1.1]));
      });
    }
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * PI * 2;
      k.add('steel', box(0.06, 1, 0.06), T([Math.sin(a) * (r - 0.1), 0.6 + h + 0.5, Math.cos(a) * (r - 0.1)]));
    }
    k.add('steel', torus(r - 0.1, 0.05, 3, seg), T([0, h + 1.6, 0], [PI / 2, 0, 0]));
    k.add('hazardRed', cylinder(r + 0.02, r + 0.02, 0.9, seg, 'y', true), T([0, 0.6 + h * 0.86, 0]));
    k.add('steel', cylinder(0.5, 0.5, 0.8, 12, 'y'), T([r * 0.3, h + r * 0.16 + 0.7, 0]));
  });
}

function pipeRun(k, points, r = 0.24, material = 'pipe') {
  for (let i = 0; i < points.length - 1; i++) {
    const a = new THREE.Vector3(...points[i]);
    const b = new THREE.Vector3(...points[i + 1]);
    const dir = b.clone().sub(a);
    const m = new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir.clone().normalize()), new THREE.Vector3(1, 1, 1));
    k.add(material, cylinder(r, r, dir.length() + r, 10, 'z'), m);
  }
}

function fuel() {
  const k = baseKit();
  skirt(k, 76, 64);
  k.add('concrete', box(76, 0.3, 64), T([0, 0.1, 0]));
  for (const [x, z, w, d] of [[0, -31.6, 76, 0.8], [0, 31.6, 76, 0.8], [-37.6, 0, 0.8, 64], [37.6, 0, 0.8, 64], [2, 0, 0.8, 63]]) k.add('concrete', box(w, 2, d), T([x, 1, z]));
  tank(k, -18, -15, 11.5, 13);
  tank(k, -18, 15.5, 11.5, 13);
  tank(k, 21, -14, 12.5, 11);
  tank(k, 15, 17, 8, 9.5, 32);
  for (let i = 0; i < 3; i++) {
    k.within(T([29, 3.1, 9 + i * 6.6]), () => {
      k.add('tank', cylinder(2.1, 2.1, 10, 24, 'x'));
      k.add('tank', sphere(2.1, 20, 12), T([5, 0, 0], [0, 0, 0], [0.45, 1, 1]));
      k.add('tank', sphere(2.1, 20, 12), T([-5, 0, 0], [0, 0, 0], [0.45, 1, 1]));
      for (const x of [-3.4, 3.4]) k.add('concrete', box(0.8, 2.4, 3.2), T([x, -1.8, 0]));
    });
  }
  pipeRun(k, [[-18, 1.4, -3], [-18, 1.4, 3.6]]);
  pipeRun(k, [[-6, 1.4, 0], [5, 1.4, 0], [5, 1.4, -29], [5, 1.4, -36]]);
  pipeRun(k, [[-18, 1.4, 0], [-5, 1.4, 0]]);
  pipeRun(k, [[5.8, 1.9, 2], [5.8, 1.9, -36]], 0.18, 'red');
  pipeRun(k, [[8, 1.3, -14], [5, 1.3, -14]]);
  for (const z of [-24, -12, 0]) k.add('steel', box(2.6, 1.3, 0.25), T([5.4, 0.7, z]));
  k.within(T([5, 0, -37]), () => {
    k.add('plaster', box(9, 3.6, 5), T([0, 1.8, 0]));
    k.add('roofFlat', box(10, 0.35, 6), T([0, 3.75, 0]));
    k.add('door', box(2.6, 2.5, 0.2), T([-1.5, 1.35, -2.55]));
    skirt(k, 9, 5);
  });
  return k;
}

function igloo() {
  const k = baseKit();
  const g = new THREE.SphereGeometry(1, 28, 10, 0, PI * 2, 0, PI / 2);
  k.add('earth', g, T([0, -0.6, 4], [0, 0, 0], [16, 8.4, 19]), { crease: 60 });
  k.add('concrete', extrude([[-11, -SKIRT], [11, -SKIRT], [9.5, 3.4], [6, 7.4], [-6, 7.4], [-9.5, 3.4]], 1.2, { bevel: 0.08, bevelSegments: 1 }), T([0, 0, -11.4]));
  k.add('door', box(3.4, 4.4, 0.4), T([-1.75, 2.2, -12.15]));
  k.add('door', box(3.4, 4.4, 0.4), T([1.75, 2.2, -12.15]));
  k.add('hazard', box(8.4, 0.5, 0.3), T([0, 4.9, -12.1]));
  for (const s of [-1, 1]) {
    k.add('concrete', box(0.8, 3.2, 9), T([s * 6.2, 1.4, -16], [0, s * 0.22, 0]));
    k.add('steel', cylinder(0.35, 0.35, 2, 12, 'y'), T([s * 3, 8.4, 6]));
    k.add('steel', cylinder(0.6, 0.5, 0.4, 12, 'y'), T([s * 3, 9.5, 6]));
  }
  k.add('concrete', box(14, 0.4, 10), T([0, 0, -16.4]));
  return k;
}

function gableRoof(w, d, h, over = 0.8) {
  return extrude([[-d / 2 - over, 0], [0, h], [d / 2 + over, 0], [d / 2 + over, 0.3], [0, h + 0.34], [-d / 2 - over, 0.3]].map(([a, b]) => [a, b]), w + over * 2, { bevel: 0 }).rotateY(PI / 2);
}

function barracks() {
  const k = baseKit();
  const W = 48;
  const D = 12.5;
  const H = 6.6;
  skirt(k, W + 0.6, D + 0.6);
  k.add('plaster', box(W, H, D), T([0, H / 2, 0]));
  k.add('concrete', box(W + 0.4, 0.9, D + 0.4), T([0, 0.45, 0]));
  k.add('roofTin', gableRoof(W, D, 3.4), T([0, H, 0]));
  const gable = extrude([[-D / 2, 0], [0, 3.35], [D / 2, 0]], W - 0.1, { bevel: 0 }).rotateY(PI / 2);
  k.add('plaster', gable, T([0, H, 0]));
  for (const flip of [0, PI]) {
    k.within(T([0, 0, 0], [0, flip, 0]), () => {
      windowRow(k, 11, 4, 2.3, D / 2, { w: 1.7, h: 1.5 });
      windowRow(k, 11, 4, 5.2, D / 2, { w: 1.7, h: 1.4 });
      k.add('door', box(1.8, 2.5, 0.3), T([-22.4, 1.6, D / 2 + 0.05]));
      k.add('concrete', box(3, 0.6, 2), T([-22.4, 0.3, D / 2 + 1]));
      k.add('roofTin', box(3.4, 0.16, 2), T([-22.4, 3.3, D / 2 + 1], [0.12, 0, 0]));
      k.add('steel', cylinder(0.09, 0.09, H, 8, 'y'), T([W / 2 - 0.5, H / 2, D / 2 + 0.12]));
    });
  }
  k.within(T([W / 2, 0, 0], [0, PI / 2, 0]), () => {
    k.add('steel', box(1.6, 0.12, 2.2), T([1.4, 3.4, 1.1]));
    beam(k, 'steel', [0.7, 3.4, 2.1], [-4.8, 0.2, 2.1], 0.14);
    beam(k, 'steel', [0.7, 3.4, 0.9], [-4.8, 0.2, 0.9], 0.14);
    for (let i = 0; i < 10; i++) k.add('steel', box(0.36, 0.06, 1.2), T([0.4 - i * 0.55, 3.2 - i * 0.32, 1.5]));
    k.add('door', box(1.2, 2.2, 0.2), T([1.4, 4.6, 0.05]));
  });
  for (let i = 0; i < 4; i++) {
    k.add('steel', cylinder(0.3, 0.3, 1.8, 10, 'y'), T([-18 + i * 12, H + 2.6, 2.2]));
    k.add('steel', roundedBox(1.1, 0.9, 0.6, 0.06), T([-14 + i * 9.5, 3.9, -D / 2 - 0.35]));
  }
  return k;
}

function workshop() {
  const k = baseKit();
  skirt(k, 57, 24);
  k.add('hangarWall', box(56, 8.4, 23), T([0, 4.2, 0]));
  k.add('concrete', box(56.4, 1.4, 23.4), T([0, 0.7, 0]));
  k.add('roofTin', gableRoof(56, 23, 3), T([0, 8.4, 0]));
  k.add('hangarWall', extrude([[-11.5, 0], [0, 2.95], [11.5, 0]], 55.9, { bevel: 0 }).rotateY(PI / 2), T([0, 8.4, 0]));
  for (let i = 0; i < 5; i++) {
    const x = -22 + i * 11;
    k.add('steel', box(7.6, 6.2, 0.4), T([x, 3.1, -11.55]));
    k.add(i === 2 ? 'dark' : 'door', box(6.8, 5.6, 0.3), T([x, 2.8, -11.72]));
    k.add('lampWarm', box(1.2, 0.2, 0.3), T([x, 6.8, -11.9]));
  }
  windowRow(k, 9, 6, 6.2, 11.55, { w: 3.4, h: 1.2 });
  for (let i = 0; i < 5; i++) k.add('steel', cylinder(0.8, 0.95, 1.5, 14, 'y'), T([-22 + i * 11, 11.6, 0]));
  return k;
}

const BUNKER = { w: 33, d: 26, h: 13.5, shaftX: 11, shaftZ: 8.5 };

function bunker() {
  const k = baseKit();
  const { w, d, h, shaftX, shaftZ } = BUNKER;
  const tw = 24.5;
  const td = 18.5;
  const pos = [];
  const quad = (a, b, c, e) => pos.push(...a, ...b, ...c, ...a, ...c, ...e);
  const B = [[-w, -SKIRT, -d], [w, -SKIRT, -d], [w, -SKIRT, d], [-w, -SKIRT, d]];
  const M = [[-w, 1.2, -d], [w, 1.2, -d], [w, 1.2, d], [-w, 1.2, d]];
  const P = [[-tw, h, -td], [tw, h, -td], [tw, h, td], [-tw, h, td]];
  const S = [[-shaftX, h, -shaftZ], [shaftX, h, -shaftZ], [shaftX, h, shaftZ], [-shaftX, h, shaftZ]];
  const F = S.map(([x, , z]) => [x, -1, z]);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    quad(B[j], B[i], M[i], M[j]);
    quad(M[j], M[i], P[i], P[j]);
    quad(P[j], P[i], S[i], S[j]);
    quad(S[j], S[i], F[i], F[j]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  k.add('armor', g, T(), { crease: 8 });
  k.add('dark', box(shaftX * 2, 0.6, shaftZ * 2), T([0, -0.8, 0]));
  k.add('core', cylinder(4.6, 5.4, 7, 28, 'y', true), T([0, 3.4, 0]));
  k.add('steel', cylinder(5.8, 6.2, 1, 28, 'y'), T([0, 0.2, 0]));
  k.add('steel', torus(5.3, 0.35, 8, 36), T([0, 3.2, 0], [PI / 2, 0, 0]));
  k.add('steel', torus(5, 0.35, 8, 36), T([0, 6.4, 0], [PI / 2, 0, 0]));
  k.add('dark', cylinder(4.4, 4.7, 0.8, 28, 'y'), T([0, 7.2, 0]));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2;
    beam(k, 'pipe', [Math.cos(a) * 5.4, 1, Math.sin(a) * 5.4], [Math.cos(a) * 8.2, 7 + (i % 3), Math.sin(a) * 7.8], 0.5);
  }
  for (const [x, z, sx, sz] of [[0, -shaftZ - 1.2, shaftX * 2 + 4.8, 2.4], [0, shaftZ + 1.2, shaftX * 2 + 4.8, 2.4], [-shaftX - 1.2, 0, 2.4, shaftZ * 2], [shaftX + 1.2, 0, 2.4, shaftZ * 2]]) {
    k.add('hazard', box(sx, 0.12, sz), T([x, h + 0.06, z]));
  }
  for (const z of [-shaftZ - 2.9, shaftZ + 2.9]) k.add('steel', box(46, 0.7, 0.8), T([0, h + 0.35, z]));
  for (let i = 0; i < 6; i++) {
    const x = -25 + i * 10;
    for (const s of [-1, 1]) {
      const pts = [[0, -SKIRT], [4.6, -SKIRT], [4.2, 0.4], [-6.4, h - 1.2], [-9, h - 1.2]];
      k.add('concrete', extrude(pts, 1.5, { bevel: 0.1, bevelSegments: 1 }), T([x, 0, s * d], [0, s > 0 ? -PI / 2 : PI / 2, 0]));
    }
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const pts = [[0, -SKIRT], [4.6, -SKIRT], [4.2, 0.4], [-6.8, h - 1.2], [-9.6, h - 1.2]];
      k.add('concrete', extrude(pts, 1.5, { bevel: 0.1, bevelSegments: 1 }), T([s * w, 0, -18 + i * 12], [0, s > 0 ? 0 : PI, 0]));
    }
  }
  k.within(T([0, 0, -d - 1.5]), () => {
    k.add('concrete', box(14, 7.4, 9), T([0, 3.7, 1]));
    k.add('concrete', box(15.4, 1.3, 10.4), T([0, 7.8, 0.6]));
    k.add('dark', box(8.6, 5.4, 0.4), T([0, 2.7, -3.55]));
    k.add('door', box(4, 5.1, 0.7), T([-2.05, 2.6, -3.8]));
    k.add('door', box(4, 5.1, 0.7), T([2.05, 2.6, -3.8]));
    k.add('hazard', box(9.4, 0.5, 0.5), T([0, 5.75, -3.9]));
    k.add('lampRed', box(0.5, 0.5, 0.4), T([-5.6, 6, -3.7]));
    k.add('lampRed', box(0.5, 0.5, 0.4), T([5.6, 6, -3.7]));
    skirt(k, 14, 9);
  });
  for (const [x, z] of [[-20, -14.5], [20, -14.5], [-20, 14.5], [20, 14.5]]) {
    k.within(T([x, h, z]), () => {
      k.add('armor', cylinder(2.6, 3.2, 2.2, 8, 'y'), T([0, 1.1, 0]), { crease: 10 });
      k.add('dark', box(4.4, 0.4, 0.8), T([0, 1.5, z < 0 ? -2.2 : 2.2]));
      k.add('steel', cylinder(0.08, 0.16, 11, 8, 'y'), T([0, 7.4, 0]));
      for (let i = 0; i < 4; i++) k.add('steel', box(2.2 - i * 0.4, 0.06, 0.06), T([0, 7 + i * 1.3, 0]));
      k.add('lampRed', sphere(0.28, 10, 8), T([0, 13, 0]));
    });
  }
  for (const x of [-17, 17]) {
    k.add('steel', roundedBox(4, 2, 6, 0.2), T([x, h + 1, 0]));
    k.add('dark', cylinder(1.3, 1.3, 0.2, 20, 'y'), T([x, h + 2.05, 1.4]));
    k.add('dark', cylinder(1.3, 1.3, 0.2, 20, 'y'), T([x, h + 2.05, -1.5]));
  }
  return k;
}

function bunkerDoor() {
  const k = baseKit();
  const { shaftX, shaftZ } = BUNKER;
  k.add('armor', roundedBox(shaftX, 1.5, shaftZ * 2 + 2.4, 0.16), T([shaftX / 2, 0.85, 0]));
  for (let i = 0; i < 4; i++) k.add('steel', box(shaftX - 1, 0.5, 0.9), T([shaftX / 2, 1.75, -7.2 + i * 4.8]));
  k.add('hazard', box(0.9, 0.12, shaftZ * 2 + 2), T([0.5, 1.64, 0]));
  k.add('steel', box(0.8, 1.2, 3), T([shaftX - 1.4, 1.9, 0]));
  return k;
}

function crater(k, radius, depth, seed) {
  const r = rng(seed);
  const rings = 7;
  const seg = 28;
  const pos = [];
  const idx = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    for (let j = 0; j < seg; j++) {
      const a = (j / seg) * PI * 2;
      const rr = radius * t * (1 + r(-0.09, 0.09));
      const y = t < 0.72 ? -depth * (1 - (t / 0.72) ** 2) + r(-0.3, 0.3) : Math.sin(((t - 0.72) / 0.28) * PI) * depth * 0.42 + r(-0.2, 0.2) - (t > 0.98 ? 1.5 : 0);
      pos.push(Math.cos(a) * rr, y + 0.4, Math.sin(a) * rr);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * seg + j;
      const b = i * seg + ((j + 1) % seg);
      idx.push(a, b, a + seg, b, b + seg, a + seg);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  k.add('char', g, T(), { crease: 50 });
}

function rubble(k, count, rx, rz, seed, size = 2.4) {
  const r = rng(seed);
  for (let i = 0; i < count; i++) {
    const a = r(0, PI * 2);
    const d = Math.sqrt(r(0, 1));
    const s = size * r(0.3, 1);
    k.add(r() < 0.6 ? 'char' : r() < 0.5 ? 'burntConcrete' : 'rust', box(s * r(0.6, 1.8), s * r(0.4, 1), s * r(0.6, 1.4)), T([Math.cos(a) * d * rx, s * 0.25, Math.sin(a) * d * rz], [r(-0.6, 0.6), r(0, 3), r(-0.6, 0.6)]));
  }
}

function bunkerWreck() {
  const k = baseKit();
  crater(k, 34, 9, 91);
  rubble(k, 46, 40, 32, 17, 6);
  const r = rng(33);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * PI * 2 + r(-0.2, 0.2);
    const x = Math.cos(a) * 29;
    const z = Math.sin(a) * 23;
    k.add('burntConcrete', extrude([[-5, -4], [5, -4], [r(2, 5), r(3, 8)], [r(-3, 0), r(5, 11)], [-4.5, r(2, 6)]], 2.2, { bevel: 0.1, bevelSegments: 1 }), T([x, 0, z], [r(-0.3, 0.3), PI / 2 - a, r(-0.25, 0.25)]));
    for (let j = 0; j < 3; j++) beam(k, 'rust', [x + r(-3, 3), 3, z + r(-3, 3)], [x + r(-6, 6), r(7, 13), z + r(-6, 6)], 0.18);
  }
  return k;
}

function gunBase() {
  const k = baseKit();
  k.add('concrete', cylinder(8.6, 9.2, SKIRT + 0.6, 24, 'y'), T([0, -SKIRT / 2 + 0.3, 0]), { crease: 30 });
  const seg = 20;
  for (let i = 0; i < seg; i++) {
    if (i === 5) continue;
    const a = (i / seg) * PI * 2;
    k.within(T([0, 0.6, 0], [0, a, 0]), () => {
      k.add('sandbag', roundedBox(2.35, 0.75, 1.5, 0.3, 1), T([0, 0.36, 7]));
      k.add('sandbag', roundedBox(2.3, 0.72, 1.25, 0.3, 1), T([0.35, 1.05, 7]));
      k.add('sandbag', roundedBox(2.2, 0.66, 1, 0.28, 1), T([-0.1, 1.68, 6.95]));
    });
  }
  k.add('steel', cylinder(2.6, 2.9, 1.1, 24, 'y'), T([0, 1, 0]));
  k.add('dark', cylinder(2.2, 2.2, 0.4, 24, 'y'), T([0, 1.6, 0]));
  for (const [x, z, r] of [[-4.6, 2.2, 0.3], [-4.2, 3.6, 0.9], [4.5, -2.6, -0.4], [3.4, -4.2, 0.2]]) {
    k.add('olive', roundedBox(1.7, 0.8, 0.9, 0.05), T([x, 1, z], [0, r, 0]));
    k.add('dark', box(1.72, 0.1, 0.92), T([x, 1.2, z], [0, r, 0]));
  }
  return k;
}

const PIVOT_Y = 2.35;

function gunYaw() {
  const k = baseKit();
  k.add('olive', cylinder(2.3, 2.5, 0.7, 28, 'y'), T([0, 0.35, 0]));
  k.mirror(() => {
    k.add('olive', extrude([[-1.9, 0], [1.6, 0], [1.1, 2], [0.4, 3.1], [-0.7, 3.1], [-1.7, 1.8]], 0.55, { bevel: 0.05, bevelSegments: 1 }), T([1.55, 0.6, 0], [0, -PI / 2, 0]));
    k.add('dark', cylinder(0.5, 0.5, 0.75, 18, 'x'), T([1.6, PIVOT_Y, 0]));
    k.add('olive', roundedBox(0.9, 1.5, 2.1, 0.12), T([2.25, 1.5, -0.6]));
  });
  k.add('olive', extrude([[-1.4, 0], [1.4, 0], [1.4, 1.2], [0.9, 2], [-0.9, 2], [-1.4, 1.2]], 1.5, { bevel: 0.06, bevelSegments: 1 }), T([0, 0.6, -1.9]));
  k.add('glass', box(1.3, 0.6, 0.1), T([0, 2, -1.1], [-0.4, 0, 0]));
  k.within(T([0, 3.7, -1.9], [-0.35, 0, 0]), () => {
    k.add('dark', cylinder(0.12, 0.16, 1, 10, 'y'), T([0, -0.5, 0]));
    k.add('white', lathe([[0, 0], [0.5, 0.08], [0.95, 0.34], [0.97, 0.4], [0.5, 0.15], [0, 0.06]], 22));
    k.add('dark', cylinder(0.09, 0.09, 0.5, 8), T([0, 0, 0.35]));
  });
  return k;
}

function gunPitch() {
  const k = baseKit();
  k.add('olive', roundedBox(2.1, 1, 2.4, 0.14), T([0, 0, -0.2]));
  k.mirror(() => {
    k.add('olive', roundedBox(0.5, 0.62, 2.2, 0.08), T([0.62, 0.05, 1.2]));
    k.add('dark', cylinder(0.15, 0.2, 1.2, 14), T([0.62, 0.05, 2.7]));
    k.add('dark', cylinder(0.105, 0.13, 3.8, 14), T([0.62, 0.05, 4.9]));
    k.add('dark', cylinder(0.2, 0.18, 0.75, 14), T([0.62, 0.05, 6.9]));
    for (let i = 0; i < 4; i++) k.add('steel', cylinder(0.21, 0.21, 0.07, 14), T([0.62, 0.05, 2.4 + i * 0.28]));
  });
  k.add('dark', roundedBox(0.7, 0.45, 0.9, 0.08), T([0, 0.72, 0.2]));
  k.add('glass', cylinder(0.16, 0.16, 0.05, 14), T([0, 0.75, 0.68]));
  return k;
}

function samBase() {
  const k = baseKit();
  k.add('concrete', box(21, SKIRT + 0.5, 21), T([0, -SKIRT / 2 + 0.25, 0]));
  for (let s = 0; s < 4; s++) {
    k.within(T([0, 0.5, 0], [0, (s * PI) / 2, 0]), () => {
      if (s !== 1) k.add('earth', extrude([[-2.6, -0.6], [2.6, -0.6], [0.7, 2.5], [-0.7, 2.5]], 21, { bevel: 0.3, bevelSegments: 1 }).rotateY(PI / 2), T([0, 0, 10.4]));
      else for (const x of [-7.6, 7.6]) k.add('concrete', box(5.4, 2.3, 0.8), T([x, 1.1, 10.2]));
    });
  }
  k.add('steel', cylinder(2.7, 3, 1, 28, 'y'), T([0, 0.9, 0]));
  k.within(T([-6.4, 0.5, -5.6]), () => {
    k.add('olive', roundedBox(4.4, 2.5, 2.5, 0.1), T([0, 1.5, 0]));
    k.add('dark', box(4.6, 0.3, 2.2), T([0, 0.15, 0]));
    k.add('steel', cylinder(0.06, 0.1, 7, 8, 'y'), T([1.6, 6, 0]));
    k.add('dark', box(1.2, 1, 0.1), T([-1, 1.7, 1.26]));
  });
  pipeRun(k, [[-4.2, 0.62, -5], [-1, 0.62, -2]], 0.12, 'dark');
  return k;
}

function samYaw() {
  const k = baseKit();
  k.add('olive', cylinder(2.4, 2.6, 0.6, 28, 'y'), T([0, 0.3, 0]));
  k.mirror(() => k.add('olive', extrude([[-1.6, 0], [1.6, 0], [0.7, 2.7], [-0.7, 2.7]], 0.6, { bevel: 0.05, bevelSegments: 1 }), T([2.1, 0.5, 0], [0, -PI / 2, 0])));
  k.add('dark', box(3.6, 1, 2.4), T([0, 1, -0.4]));
  k.add('olive', roundedBox(2.2, 1.4, 1.5, 0.1), T([0, 1.3, -2.4]));
  return k;
}

function samPitch() {
  const k = baseKit();
  k.add('olive', box(3.5, 0.4, 6.4), T([0, -1.45, 0.6]));
  k.add('dark', cylinder(0.4, 0.4, 4.2, 16, 'x'), T([0, -0.3, 0]));
  for (const x of [-0.9, 0.9]) {
    for (const y of [-0.55, 1.05]) {
      k.add('olive', roundedBox(1.6, 1.44, 7.4, 0.1), T([x, y, 0.8]));
      k.add('white', cylinder(0.56, 0.56, 0.1, 20), T([x, y, 4.52]));
      k.add('dark', torus(0.6, 0.07, 8, 24), T([x, y, 4.54]));
      for (const z of [-2, 0.4, 2.8]) k.add('dark', box(1.68, 1.52, 0.18), T([x, y, z]));
    }
  }
  return k;
}

function wheels(k, xs, z, r = 0.56, w = 0.42) {
  for (const x of xs) {
    for (const s of [-1, 1]) {
      k.add('rubber', cylinder(r, r, w, 16, 'z'), T([x, r, s * z]));
      k.add('steel', cylinder(r * 0.5, r * 0.5, w + 0.06, 10, 'z'), T([x, r, s * z]));
    }
  }
}

function truck(tanker = false) {
  const k = baseKit();
  k.add('dark', box(8, 0.35, 1), T([0, 1, 0]));
  wheels(k, [-2.9, -1.6, 2.8], 1.05);
  k.add('olive', extrude([[2, 0.9], [4.2, 0.9], [4.2, 1.9], [3.3, 2.1], [2.95, 3], [2, 3.05]], 2.35, { bevel: 0.06, bevelSegments: 1 }));
  k.add('glass', box(0.08, 0.72, 2), T([3.16, 2.56, 0], [0, 0, 0.37]));
  k.add('glass', box(0.8, 0.6, 2.5), T([2.5, 2.5, 0]));
  k.add('dark', box(0.25, 0.4, 2.4), T([4.28, 1, 0]));
  if (tanker) {
    k.add('tank', superLoft([{ z: -4.1, w: 0.9, h: 0.6, e: 3 }, { z: -4, w: 1.15, h: 0.85, e: 3 }, { z: 1.4, w: 1.15, h: 0.85, e: 3 }, { z: 1.5, w: 0.9, h: 0.6, e: 3 }], { segments: 24 }), T([0, 2.2, 0], [0, PI / 2, 0]));
    k.add('hazardRed', box(5, 0.2, 2.36), T([-1.2, 2.2, 0]));
  } else {
    k.add('olive', box(5.6, 0.5, 2.4), T([-1.2, 1.5, 0]));
    k.add('canvas', superLoft([{ z: -4, w: 1.2, h: 1.15, e: 3.4 }, { z: 1.6, w: 1.2, h: 1.15, e: 3.4 }], { segments: 20 }), T([0, 2.3, 0], [0, PI / 2, 0]));
  }
  return k;
}

function jeep() {
  const k = baseKit();
  wheels(k, [-1.25, 1.25], 0.8, 0.44, 0.3);
  k.add('olive', roundedBox(4, 0.75, 1.75, 0.14), T([0, 0.95, 0]));
  k.add('olive', extrude([[-1.7, 0], [0.5, 0], [0.1, 0.72], [-1.6, 0.72]], 1.55, { bevel: 0.05, bevelSegments: 1 }), T([0, 1.3, 0]));
  k.add('glass', box(1.7, 0.45, 1.66), T([-0.75, 1.68, 0]));
  k.add('dark', box(0.15, 0.25, 1.6), T([2.05, 0.75, 0]));
  return k;
}

function helicopter() {
  const k = baseKit();
  k.add('olive', superLoft([
    { z: 4.6, w: 0.25, h: 0.3, y: 1.7, e: 2.2 },
    { z: 4, w: 0.8, h: 0.75, y: 1.8, e: 2.4 },
    { z: 2.6, w: 1.15, h: 1.15, y: 2.05, e: 2.8 },
    { z: 0, w: 1.25, h: 1.3, y: 2.15, e: 3 },
    { z: -2, w: 1.1, h: 1.1, y: 2.3, e: 2.8 },
    { z: -3.4, w: 0.45, h: 0.5, y: 2.65, e: 2.3 },
    { z: -8.4, w: 0.2, h: 0.26, y: 3, e: 2.2 },
  ], { segments: 28 }));
  k.add('glass', superLoft([{ z: 4.1, w: 0.5, h: 0.35, y: 2.1 }, { z: 3.3, w: 0.95, h: 0.62, y: 2.42 }, { z: 2.2, w: 1.17, h: 0.6, y: 2.62 }], { segments: 24 }));
  k.add('olive', superLoft([{ z: 1.4, w: 0.5, h: 0.35, y: 3.4 }, { z: 0.6, w: 0.8, h: 0.55, y: 3.55 }, { z: -2, w: 0.7, h: 0.45, y: 3.5 }], { segments: 20 }));
  k.add('dark', cylinder(0.14, 0.2, 0.9, 12, 'y'), T([0, 4.3, -0.3]));
  for (let i = 0; i < 4; i++) k.add('dark', box(0.36, 0.06, 7.2), T([0, 4.75, -0.3], [0.03, (i * PI) / 2 + 0.35, 0]).multiply(T([0, 0, 3.7])));
  k.add('olive', box(0.12, 2, 0.9), T([0, 3.9, -8.5], [-0.3, 0, 0]));
  k.add('dark', box(0.05, 2.2, 0.18), T([0.24, 4.3, -8.6], [0.6, 0, 0]));
  k.mirror(() => {
    k.add('dark', cylinder(0.06, 0.06, 4.4, 8), T([1.2, 0.25, 0.4]));
    beam(k, 'dark', [1.2, 0.25, 1.6], [0.8, 1.1, 1.5], 0.09);
    beam(k, 'dark', [1.2, 0.25, -0.8], [0.8, 1.1, -0.7], 0.09);
  });
  return k;
}

function mast() {
  const k = baseKit();
  k.add('concrete', box(2, SKIRT, 2), T([0, -SKIRT / 2 + 0.5, 0]));
  k.add('steel', cylinder(0.2, 0.42, 24, 12, 'y'), T([0, 12.4, 0]));
  k.add('steel', box(5.4, 0.25, 1.2), T([0, 24.4, 0]));
  k.add('steel', box(5.4, 0.06, 0.06), T([0, 25.5, -0.55]));
  for (let i = 0; i < 4; i++) {
    const x = -2.1 + i * 1.4;
    k.within(T([x, 25, 0.5], [0.75, 0, 0]), () => {
      k.add('dark', roundedBox(1.05, 0.8, 0.5, 0.06));
      k.add('lampFlood', box(0.9, 0.64, 0.06), T([0, 0, 0.27]));
    });
  }
  return k;
}

function watchtower() {
  const k = baseKit();
  skirt(k, 6, 6);
  lattice(k, 2.3, 9, 3, 'steel', 0.85);
  k.add('concrete', box(5.2, 0.35, 5.2), T([0, 9.1, 0]));
  k.add('plaster', box(4.2, 1.3, 4.2), T([0, 9.9, 0]));
  k.add('glass', box(4, 1.3, 4), T([0, 11.2, 0]));
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) k.add('steel', box(0.18, 1.5, 0.18), T([x * 2.05, 11.2, z * 2.05]));
  k.add('roofTin', new THREE.ConeGeometry(4, 1.4, 4), T([0, 12.6, 0], [0, PI / 4, 0]), { crease: 10 });
  k.add('lampFlood', box(0.6, 0.45, 0.3), T([0, 12, 2.4], [0.5, 0, 0]));
  return k;
}

function wall() {
  const k = baseKit();
  k.add('concreteLight', box(9.94, 3 + SKIRT * 0.5, 0.26), T([0, 1.5 - SKIRT * 0.25, 0]));
  k.add('concrete', box(0.5, 3.3 + SKIRT * 0.5, 0.5), T([-5, 1.65 - SKIRT * 0.25, 0]));
  k.add('concrete', box(9.98, 0.18, 0.4), T([0, 3.05, 0]));
  k.add('steel', cylinder(0.24, 0.24, 9.9, 6, 'x', true), T([0, 3.42, 0]));
  return k;
}

function gatehouse() {
  const k = baseKit();
  skirt(k, 8, 6);
  k.add('plaster', box(7, 3.2, 5), T([0, 1.6, 0]));
  k.add('roofFlat', box(8.4, 0.35, 6.4), T([0, 3.4, 0]));
  windowRow(k, 3, 2.1, 1.9, 2.5, { w: 1.5, h: 1.2 });
  windowRow(k, 3, 2.1, 1.9, -2.5, { w: 1.5, h: 1.2, flip: -1 });
  k.add('steel', box(0.4, 1.2, 0.4), T([5.4, 0.6, 0]));
  k.add('hazardRed', box(8, 0.16, 0.1), T([9.4, 1.1, 0]));
  return k;
}

function watertower() {
  const k = baseKit();
  skirt(k, 9, 9);
  lattice(k, 3.4, 17, 4, 'steel', 0.8);
  k.add('white', cylinder(4.6, 4.6, 5.6, 32, 'y'), T([0, 20, 0]));
  k.add('white', lathe([[0, 2.1], [2.4, 1.6], [4.7, 0]].reverse(), 32, 'y'), T([0, 22.8, 0]), { crease: 20 });
  k.add('white', lathe([[4.6, 0], [2.4, -1.4], [0, -1.8]].reverse(), 32, 'y'), T([0, 17.2, 0]), { crease: 20 });
  k.add('hazardRed', cylinder(4.63, 4.63, 1.1, 32, 'y', true), T([0, 21, 0]));
  k.add('pipe', cylinder(0.4, 0.4, 16, 12, 'y'), T([0, 8, 0]));
  k.add('steel', torus(5.1, 0.05, 6, 32), T([0, 18.4, 0], [PI / 2, 0, 0]));
  k.add('steel', cylinder(5.2, 5.2, 0.14, 32, 'y'), T([0, 17.3, 0]));
  return k;
}

function antenna() {
  const k = baseKit();
  k.add('concrete', box(4, SKIRT, 4), T([0, -SKIRT / 2 + 0.4, 0]));
  for (let b = 0; b < 6; b++) {
    k.within(T([0, 0.4 + b * 7, 0]), () => lattice(k, 0.95, 7, 3, b % 2 ? 'white' : 'red', 1));
  }
  k.add('white', cylinder(1.3, 1.3, 0.5, 20, 'z'), T([1.4, 30, 0.6]));
  k.add('white', cylinder(1, 1, 0.5, 20, 'x'), T([-1.4, 35, 0]));
  k.add('steel', cylinder(0.05, 0.1, 6, 8, 'y'), T([0, 45, 0]));
  k.add('lampRed', sphere(0.35, 10, 8), T([0, 48, 0]));
  return k;
}

function container() {
  const k = baseKit();
  k.add('container', box(6.1, 2.6, 2.44), T([0, 1.35, 0]));
  for (const x of [-3, 3]) for (const z of [-1.18, 1.18]) k.add('dark', box(0.2, 2.66, 0.2), T([x, 1.36, z]));
  k.add('dark', box(0.08, 2.4, 0.08), T([3.1, 1.3, 0.3]));
  return k;
}

function generator() {
  const k = baseKit();
  skirt(k, 15, 9);
  for (const x of [-4.4, 0, 4.4]) {
    k.add('steel', roundedBox(3.4, 2.8, 5.6, 0.12), T([x, 1.6, 0]));
    k.add('dark', box(2.6, 1.6, 0.1), T([x, 1.7, 2.83]));
    k.add('dark', cylinder(0.8, 0.8, 0.12, 18, 'y'), T([x, 3.05, 1]));
    k.add('steel', cylinder(0.2, 0.2, 2.6, 10, 'y'), T([x, 4.2, -2]));
  }
  return k;
}

function windsock() {
  const k = baseKit();
  k.add('concrete', box(1.4, SKIRT, 1.4), T([0, -SKIRT / 2 + 0.2, 0]));
  k.add('white', cylinder(0.08, 0.12, 7, 8, 'y'), T([0, 3.6, 0]));
  k.add('hazardRed', cylinder(0.5, 0.26, 3.4, 14, 'x', true), T([1.9, 6.6, 0], [0, 0, -0.2]));
  return k;
}

function noise3(x, y, z) {
  const s = Math.sin(x * 1.7 + 1.3 * Math.sin(y * 1.1 + z)) + Math.sin(y * 2.1 + 1.7 * Math.sin(z * 0.9 + x)) + Math.sin(z * 1.9 + 1.1 * Math.sin(x * 1.3 + y));
  return s / 3;
}

const KEEP = { steel: 'rust', dark: 'char', glass: null, glassCab: null, trim: null, lampWarm: null, lampCool: null, lampRed: null, lampFlood: null, hazard: null, core: null };

function wreckOf(kit, { height, radius, seed = 1, holes = 0.12, sink = 0.55, cell = 7, edge = 3.2, debris = 16, size = 2.4 }) {
  const out = baseKit();
  const tess = new TessellateModifier(edge, 5);
  const p = new THREE.Vector3();
  for (const [name, list] of Object.entries(kit.parts)) {
    if (KEEP[name] === null) continue;
    for (const src of list) {
      src.computeBoundingBox();
      const small = src.boundingBox.getSize(p).length() < 1.8;
      if (small && noise3(src.boundingBox.min.x, seed, src.boundingBox.min.z) > -0.1) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', src.attributes.position.clone());
      const fine = small ? g : tess.modify(g);
      const pos = fine.attributes.position;
      const kept = [];
      const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
      for (let i = 0; i < pos.count; i += 3) {
        let cx = 0;
        let cy = 0;
        let cz = 0;
        for (let j = 0; j < 3; j++) {
          v[j].fromBufferAttribute(pos, i + j);
          cx += v[j].x / 3;
          cy += v[j].y / 3;
          cz += v[j].z / 3;
        }
        const n = noise3(cx / cell + seed, cy / cell, cz / cell - seed) + 0.35 * noise3(cx / 1.9, cy / 1.7 + seed, cz / 1.9);
        const high = Math.max(0, cy) / height;
        if (cy > 0.4 && n > holes + 0.55 - high * 0.75) continue;
        for (let j = 0; j < 3; j++) {
          const q = v[j];
          if (q.y > 0) {
            const drop = 1 - sink * (0.5 + 0.5 * noise3(q.x / 11 + seed * 2, 0.3, q.z / 11)) * Math.min(1, q.y / height + 0.25);
            const lean = 0.09 * noise3(seed, q.x / 30, q.z / 30) * q.y;
            q.x += lean + 0.3 * noise3(q.x, q.y, q.z + seed);
            q.z += lean * 0.7 + 0.3 * noise3(q.z, q.x, q.y + seed);
            q.y = q.y * drop;
          }
          kept.push(q.x, q.y, q.z);
        }
      }
      if (!kept.length) continue;
      const w = new THREE.BufferGeometry();
      w.setAttribute('position', new THREE.Float32BufferAttribute(kept, 3));
      const material = KEEP[name] || (['concrete', 'concreteLight', 'plaster', 'armor'].includes(name) ? 'burntConcrete' : name === 'earth' ? 'earth' : name === 'sandbag' ? 'burntConcrete' : 'char');
      out.add(material, w, T(), { crease: 30 });
    }
  }
  rubble(out, debris, radius, radius, seed * 7 + 3, size);
  return out;
}

const INTACT = { hangar, tower, radar, fuel, igloo, barracks, workshop, bunker, gunBase, samBase, watchtower, watertower, truck: () => truck(false), tanker: () => truck(true), jeep, helicopter };
const PLAIN = { bunkerDoor, bunkerWreck, radarHead, gunYaw, gunPitch, samYaw, samPitch, mast, wall, gatehouse, antenna, container, generator, windsock };
const WRECKS = {
  hangar: { height: 18, radius: 34, seed: 3, holes: 0.02, sink: 0.55, cell: 8, edge: 6.7, debris: 40, size: 4 },
  tower: { height: 36, radius: 16, seed: 5, holes: -0.15, sink: 0.72, cell: 6, edge: 5.2, debris: 26, size: 3.4 },
  radar: { height: 17, radius: 9, seed: 2, holes: 0.2, sink: 0.75, cell: 5, edge: 4.3, debris: 18, size: 2.4 },
  fuel: { height: 14, radius: 36, seed: 7, holes: -0.1, sink: 0.6, cell: 6, edge: 5.2, debris: 34, size: 3 },
  igloo: { height: 9, radius: 14, seed: 4, holes: 0.25, sink: 0.7, cell: 7, edge: 5.8, debris: 12, size: 2.4 },
  barracks: { height: 10, radius: 18, seed: 6, holes: -0.05, sink: 0.6, cell: 5, edge: 4.9, debris: 22, size: 2.6 },
  workshop: { height: 11, radius: 22, seed: 8, holes: 0, sink: 0.6, cell: 6, edge: 6.1, debris: 24, size: 3 },
  gunBase: { height: 3, radius: 7, seed: 9, holes: 0.2, sink: 0.4, cell: 3, edge: 3.2, debris: 14, size: 1.6 },
  samBase: { height: 6, radius: 9, seed: 11, holes: 0.2, sink: 0.4, cell: 4, edge: 4.3, debris: 18, size: 1.9 },
  watchtower: { height: 13, radius: 4, seed: 12, holes: 0.1, sink: 0.75, cell: 3, edge: 3.5, debris: 8, size: 1.4 },
  watertower: { height: 24, radius: 7, seed: 13, holes: 0.1, sink: 0.78, cell: 4, edge: 4.1, debris: 10, size: 1.8 },
  truck: { height: 3.4, radius: 3, seed: 14, holes: 0.25, sink: 0.45, cell: 2, edge: 2.3, debris: 5, size: 0.9 },
  tanker: { height: 3.2, radius: 3, seed: 15, holes: 0.1, sink: 0.5, cell: 2, edge: 2.3, debris: 5, size: 0.9 },
  helicopter: { height: 5, radius: 4, seed: 16, holes: 0.1, sink: 0.6, cell: 2.4, edge: 2.6, debris: 6, size: 0.9 },
};

globalThis.FileReader = class {
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((buffer) => {
      this.result = buffer;
      this.onloadend?.();
    });
  }
};

const materials = {};
function materialFor(name) {
  if (!materials[name]) {
    materials[name] = new THREE.MeshStandardMaterial({ color: '#888888' });
    materials[name].name = name;
  }
  return materials[name];
}

const AO_RAYS = 26;
const AO_REACH = 26;
const directions = Array.from({ length: AO_RAYS }, (_, i) => {
  const z = Math.sqrt((i + 0.5) / AO_RAYS);
  const a = i * 2.39996;
  const r = Math.sqrt(1 - z * z);
  return new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, z);
});

function bakeOcclusion(group) {
  const meshes = group.children.filter((c) => c.isMesh);
  const solid = meshes.map((m) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', m.geometry.attributes.position.clone());
    g.setIndex(Array.from(m.geometry.index.array));
    return g;
  });
  const bvh = new MeshBVH(mergeGeometries(solid, false));
  const ray = new THREE.Ray();
  const n = new THREE.Vector3();
  const o = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const z = new THREE.Vector3(0, 0, 1);
  const tri = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const centre = new THREE.Vector3();
  const openness = (origin, normal) => {
    q.setFromUnitVectors(z, normal);
    let open = 0;
    for (const d of directions) {
      ray.origin.copy(origin);
      ray.direction.copy(d).applyQuaternion(q);
      const hit = bvh.raycastFirst(ray, THREE.DoubleSide);
      const far = hit ? hit.distance : Infinity;
      const ground = ray.direction.y < -0.01 ? Math.max(origin.y, 0) / -ray.direction.y : Infinity;
      if (far < ground) open += Math.min(1, (far / AO_REACH) ** 0.8);
      else open += ground < Infinity ? 0.55 + 0.45 * Math.min(1, ground / 14) : 1;
    }
    return open / AO_RAYS;
  };
  for (const m of meshes) {
    const pos = m.geometry.attributes.position;
    const normal = m.geometry.attributes.normal;
    const index = m.geometry.index.array;
    const best = new Float32Array(pos.count);
    for (let f = 0; f < index.length; f += 3) {
      for (let k = 0; k < 3; k++) tri[k].fromBufferAttribute(pos, index[f + k]);
      centre.copy(tri[0]).add(tri[1]).add(tri[2]).divideScalar(3);
      for (let k = 0; k < 3; k++) {
        const i = index[f + k];
        if (best[i] > 0.75) continue;
        n.fromBufferAttribute(normal, i).normalize();
        o.copy(tri[k]).lerp(centre, Math.min(0.3, 0.9 / Math.max(tri[k].distanceTo(centre), 0.1))).addScaledVector(n, 0.06);
        best[i] = Math.max(best[i], openness(o, n));
      }
    }
    const color = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) color.fill(Math.max(0.12, Math.min(1, best[i])), i * 3, i * 3 + 3);
    m.geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
  }
}

function assemble() {
  const root = new THREE.Group();
  root.name = 'base';
  const report = [];
  const place = (name, kit) => {
    const mats = new Proxy({}, { get: (_, key) => materialFor(key) });
    const { root: group, tris } = kit.build(mats, name);
    if (!name.endsWith('Wreck')) bakeOcclusion(group);
    root.add(group);
    report.push(`${name} ${Math.round(tris)}`);
  };
  for (const [name, build] of Object.entries(INTACT)) {
    const kit = build();
    place(name, kit);
    if (WRECKS[name]) place(`${name}Wreck`, wreckOf(kit, WRECKS[name]));
  }
  for (const [name, build] of Object.entries(PLAIN)) place(name, build());
  console.log(report.join(', '));
  return root;
}

const outDir = path.join(root, 'public', 'models');
await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const raw = new Uint8Array(await new GLTFExporter().parseAsync(assemble(), { binary: true }));
const count = (d) => Math.round(d.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + p.getIndices().getCount() / 3, 0));

const full = await io.readBinary(raw);
for (const n of full.getRoot().listNodes()) {
  if (!n.getName().endsWith('Wreck')) continue;
  for (const c of n.listChildren()) for (const p of c.getMesh()?.listPrimitives() ?? []) p.setAttribute('TEXCOORD_0', null);
}
await full.transform(dedup({ keepUniqueNames: true }), weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.6, error: 0.0012 }), prune({ keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 15, quantizeNormal: 8, quantizeTexcoord: 12 }));
await io.write(path.join(outDir, 'base.glb'), full);
const lod = await io.readBinary(raw);
for (const n of lod.getRoot().listNodes()) {
  const names = n.getMesh()?.listPrimitives().map((p) => p.getMaterial()?.getName()) ?? [];
  const owner = n.getParentNode?.()?.getName() ?? '';
  if (names.includes('trim') || owner.endsWith('Wreck')) n.dispose();
}
await lod.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.12, error: 0.045 }), prune({ keepAttributes: true }), weld(), reorder({ encoder: MeshoptEncoder }), meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 12 }));
await io.write(path.join(outDir, 'base-lod.glb'), lod);
for (const [name, d] of [['base.glb', full], ['base-lod.glb', lod]]) console.log(name, 'tris', count(d), 'kb', Math.round(fs.statSync(path.join(outDir, name)).size / 1024));
