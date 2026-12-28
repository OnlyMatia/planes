import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { holeUniforms, SHOWN } from './holeUniforms.js';

export const CONCRETE = 0;
export const CLOTH = 1;
export const WOOD = 2;
export const METAL = 3;
export const BARK = 4;
export const STONE = 5;
export const PLASTER = 6;
export const BRICK = 7;
export const TILE = 8;
export const GLASS = 9;
export const HAY = 10;
export const RUST = 11;
export const RUBBLE = 12;
export const FORMED = 13;
const color = new THREE.Color();

export function tinted(geometry, hex, kind, vary = 0) {
  const g = geometry.index ? geometry : geometry;
  const n = g.attributes.position.count;
  const colors = new Float32Array(n * 3);
  const kinds = new Float32Array(n).fill(kind);
  color.set(hex);
  const k = 1 + vary;
  for (let i = 0; i < n; i++) {
    colors[i * 3] = color.r * k;
    colors[i * 3 + 1] = color.g * k;
    colors[i * 3 + 2] = color.b * k;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));
  g.deleteAttribute('uv');
  return g;
}

export function rng(seed) {
  let s = seed;
  return (a = 0, b = 1) => {
    s = (s * 16807) % 2147483647;
    return a + (s / 2147483647) * (b - a);
  };
}

export function block(w, h, d, x, y, z, hex, kind, turn = 0, vary = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (turn) g.rotateY(turn);
  g.translate(x, y, z);
  return tinted(g, hex, kind, vary);
}

export function bag(w, h, d) {
  const g = new THREE.BoxGeometry(1, 1, 1, 4, 2, 2);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const m = mergeVertices(g, 1e-4);
  const p = m.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const l = v.length() || 1;
    const end = 1 - 0.16 * Math.abs(v.x * 2) ** 3;
    p.setXYZ(i, THREE.MathUtils.lerp(v.x, (v.x / l) * 0.56, 0.42) * w * 1.08, THREE.MathUtils.lerp(v.y, (v.y / l) * 0.6, 0.62) * h * 1.16 * end, THREE.MathUtils.lerp(v.z, (v.z / l) * 0.56, 0.5) * d * 1.08 * end);
  }
  m.computeVertexNormals();
  return m;
}

export function profile(points, length) {
  const shape = new THREE.Shape();
  points.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: true, bevelSize: 0.018, bevelThickness: 0.018, bevelSegments: 1 });
  g.translate(0, 0, -length / 2);
  g.rotateY(Math.PI / 2);
  return g;
}

export function crate(w, h, d, x, y, z, turn, hex) {
  const parts = [];
  const add = (a, b, c, px, py, pz, tone) => {
    const g = new THREE.BoxGeometry(a, b, c);
    g.translate(px, py, pz);
    g.rotateY(turn);
    g.translate(x, y, z);
    parts.push(tinted(g, tone, WOOD));
  };
  add(w - 0.05, h - 0.05, d - 0.05, 0, h / 2, 0, hex);
  const t = 0.075;
  const edge = '#6d5636';
  for (const sy of [t / 2, h - t / 2]) {
    for (const s of [-1, 1]) {
      add(w, t, t, 0, sy, s * (d / 2 - t / 2), edge);
      add(t, t, d - t * 2, s * (w / 2 - t / 2), sy, 0, edge);
    }
  }
  for (const s of [-1, 1]) for (const q of [-1, 1]) add(t, h - t * 2, t, s * (w / 2 - t / 2), h / 2, q * (d / 2 - t / 2), edge);
  for (const s of [-1, 1]) add(w * 0.52, 0.05, 0.02, 0, h * 0.62, s * (d / 2 - 0.012), '#3e4a38');
  return parts;
}

export function trunkPiece(radius, end, length, sides, hex, wavy = 0.05) {
  const g = new THREE.CylinderGeometry(end, radius, length, sides, 5, true);
  g.deleteAttribute('uv');
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const k = 1 + wavy * Math.sin(a * 3 + p.getY(i) * 1.3) + wavy * 0.6 * Math.sin(a * 5 - p.getY(i) * 2.1);
    p.setX(i, p.getX(i) * k);
    p.setZ(i, p.getZ(i) * k);
  }
  g.rotateZ(Math.PI / 2);
  return tinted(g, hex, BARK);
}

export function sawn(radius, x, hex = '#b08c5a') {
  const g = new THREE.CircleGeometry(radius, 14);
  g.rotateY(x > 0 ? Math.PI / 2 : -Math.PI / 2);
  g.translate(x, 0, 0);
  return tinted(g, hex, WOOD);
}

export function moved(parts, x, y, z, spinY = 0) {
  for (const g of parts) {
    if (spinY) g.rotateY(spinY);
    g.translate(x, y, z);
  }
  return parts;
}

export function stone(w, h, d, seed) {
  const g = new THREE.IcosahedronGeometry(1, 4);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const m = mergeVertices(g, 1e-4);
  const p = m.attributes.position;
  const v = new THREE.Vector3();
  const cuts = Array.from({ length: 9 }, (_, i) => {
    const a = i * 2.4 + seed;
    const y = Math.sin(i * 1.7 + seed * 2) * 0.75;
    const r = Math.sqrt(1 - y * y);
    return new THREE.Vector4(Math.cos(a) * r, y, Math.sin(a) * r, 0.7 + 0.16 * Math.sin(i * 3.1 + seed));
  });
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const c of cuts) {
      const over = v.x * c.x + v.y * c.y + v.z * c.z - c.w;
      if (over > 0) v.addScaledVector(new THREE.Vector3(c.x, c.y, c.z), -over * 0.88);
    }
    const bump = 1 + 0.035 * Math.sin(v.x * 9 + seed) * Math.sin(v.y * 8) + 0.02 * Math.sin(v.z * 19 + v.x * 13);
    p.setXYZ(i, v.x * bump * w * 0.62, v.y * bump * h * 0.72 + h * 0.36, v.z * bump * d * 0.62);
  }
  m.computeVertexNormals();
  return tinted(m, '#77746b', STONE);
}

const tones = new Map();

function toneOf(hex) {
  if (!tones.has(hex)) {
    color.set(hex);
    tones.set(hex, [color.r, color.g, color.b]);
  }
  return tones.get(hex);
}

export function builder() {
  const position = [];
  const normal = [];
  const tone = [];
  const kinds = [];
  let matrix = new THREE.Matrix4();
  const v = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const corners = [0, 1, 2, 3].map(() => new THREE.Vector3());
  const push = (p, n, c, k, kind) => {
    position.push(p.x, p.y, p.z);
    normal.push(n.x, n.y, n.z);
    tone.push(c[0] * k, c[1] * k, c[2] * k);
    kinds.push(kind);
  };
  const api = {
    at(x, y, z, turn, draw, tilt = 0, roll = 0) {
      const keep = matrix;
      const local = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tilt, turn, roll, 'YXZ')).setPosition(x, y, z);
      matrix = keep.clone().multiply(local);
      draw();
      matrix = keep;
      return api;
    },
    poly(points, hex, kind, shade = 1) {
      const c = toneOf(hex);
      const p = points.map((q, i) => (i < 4 ? corners[i] : new THREE.Vector3()).set(q[0], q[1], q[2]).applyMatrix4(matrix));
      const n = new THREE.Vector3();
      for (let i = 1; i < p.length - 1; i++) {
        e1.subVectors(p[i], p[0]);
        e2.subVectors(p[i + 1], p[0]);
        n.add(v.crossVectors(e1, e2));
      }
      if (n.lengthSq() < 1e-14) return api;
      n.normalize();
      const k = (i) => (Array.isArray(shade) ? shade[i] : shade);
      for (let i = 1; i < p.length - 1; i++) {
        e1.subVectors(p[i], p[0]);
        e2.subVectors(p[i + 1], p[0]);
        if (v.crossVectors(e1, e2).lengthSq() < 1e-14) continue;
        push(p[0], n, c, k(0), kind);
        push(p[i], n, c, k(i), kind);
        push(p[i + 1], n, c, k(i + 1), kind);
      }
      return api;
    },
    box(w, h, d, x, y, z, hex, kind, { turn = 0, tilt = 0, roll = 0, shade = 1, skip = '', taper = 1, foot = shade } = {}) {
      const a = w / 2;
      const b = h / 2;
      const c = d / 2;
      const q = [[-a, -b, c], [a, -b, c], [a * taper, b, c * taper], [-a * taper, b, c * taper], [-a, -b, -c], [a, -b, -c], [a * taper, b, -c * taper], [-a * taper, b, -c * taper]];
      const faces = { f: [0, 1, 2, 3], k: [5, 4, 7, 6], r: [1, 5, 6, 2], l: [4, 0, 3, 7], t: [3, 2, 6, 7], b: [4, 5, 1, 0] };
      return api.at(x, y, z, turn, () => {
        for (const id of 'fkrltb') if (!skip.includes(id)) api.poly(faces[id].map((i) => q[i]), hex, kind, id === 't' ? shade : id === 'b' ? foot : [foot, foot, shade, shade]);
      }, tilt, roll);
    },
    bar(from, to, w, h, hex, kind, options = {}) {
      const dx = to[0] - from[0];
      const dy = to[1] - from[1];
      const dz = to[2] - from[2];
      const flat = Math.hypot(dx, dz);
      return api.box(w, h, Math.hypot(flat, dy), (from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2, hex, kind, { ...options, turn: Math.atan2(dx, dz), tilt: -Math.atan2(dy, flat) });
    },
    add(geometry, hex, kind, shade = 1) {
      const g = geometry.index ? geometry.toNonIndexed() : geometry;
      if (!g.attributes.normal) g.computeVertexNormals();
      const c = toneOf(hex);
      const turn = new THREE.Matrix3().getNormalMatrix(matrix);
      const n = new THREE.Vector3();
      const p = new THREE.Vector3();
      for (let i = 0; i < g.attributes.position.count; i++) {
        p.fromBufferAttribute(g.attributes.position, i);
        const k = typeof shade === 'function' ? shade(p.x, p.y, p.z) : shade;
        p.applyMatrix4(matrix);
        n.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(turn).normalize();
        push(p, n, c, k, kind);
      }
      return api;
    },
    parts() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(position), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normal), 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(tone), 3));
      g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(kinds), 1));
      return [g];
    },
  };
  return api;
}

export function skin(rows, closed = false) {
  const m = rows[0].length;
  const points = rows.flat().flat();
  const index = [];
  for (let j = 0; j < rows.length - 1; j++) {
    for (let i = 0; i < (closed ? m : m - 1); i++) {
      const a = j * m + i;
      const b = j * m + ((i + 1) % m);
      index.push(a, b, b + m, a, b + m, a + m);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export function tube(points, radii, sides, wavy = 0, seed = 0) {
  const path = points.map((p) => new THREE.Vector3(...p));
  const side = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const along = new THREE.Vector3();
  const other = new THREE.Vector3();
  const rows = path.map((p, i) => {
    along.subVectors(path[Math.min(i + 1, path.length - 1)], path[Math.max(i - 1, 0)]).normalize();
    if (i === 0) side.crossVectors(Math.abs(along.y) > 0.92 ? new THREE.Vector3(1, 0, 0) : up, along).normalize();
    else side.addScaledVector(along, -side.dot(along)).normalize();
    other.crossVectors(along, side);
    const r = Array.isArray(radii) ? radii[i] : radii;
    return Array.from({ length: sides }, (_, k) => {
      const a = (k / sides) * Math.PI * 2;
      const q = r * (1 + wavy * Math.sin(a * 3 + i * 0.7 + seed) + wavy * 0.7 * Math.sin(a * 5 - i * 1.3 + seed * 2));
      return [p.x + (side.x * Math.cos(a) + other.x * Math.sin(a)) * q, p.y + (side.y * Math.cos(a) + other.y * Math.sin(a)) * q, p.z + (side.z * Math.cos(a) + other.z * Math.sin(a)) * q];
    });
  });
  return skin(rows, true);
}

export function chunk(w, h, d, r) {
  const g = new THREE.BoxGeometry(w, h, d);
  const p = g.attributes.position;
  const moves = Array.from({ length: 8 }, () => [r(0.62, 1.05), r(0.62, 1.05), r(0.62, 1.05)]);
  for (let i = 0; i < p.count; i++) {
    const m = moves[(p.getX(i) > 0 ? 1 : 0) + (p.getY(i) > 0 ? 2 : 0) + (p.getZ(i) > 0 ? 4 : 0)];
    p.setXYZ(i, p.getX(i) * m[0], p.getY(i) * m[1], p.getZ(i) * m[2]);
  }
  g.rotateX(r(-0.6, 0.6));
  g.rotateY(r(0, 6.28));
  g.rotateZ(r(-0.4, 0.4));
  const flat = g.toNonIndexed();
  flat.computeVertexNormals();
  return flat;
}

export function facade(b, { length, y0 = 0, y1, holes = [], hex, kind, rows = [], cols = [], shade = () => 1, x = 0, z = 0 }) {
  const order = (list) => [...new Set(list.map((n) => Math.round(n * 1000) / 1000))].sort((p, q) => p - q);
  const left = Math.round((x - length / 2) * 1000) / 1000;
  const right = Math.round((x + length / 2) * 1000) / 1000;
  const xs = order([left, right, ...cols, ...holes.flatMap((h) => [h.x - h.w / 2, h.x + h.w / 2])]).filter((n) => n >= left - 1e-3 && n <= right + 1e-3);
  const ys = order([y0, y1, ...rows, ...holes.flatMap((h) => [h.y, h.y + h.h])]).filter((n) => n >= y0 - 1e-3 && n <= y1 + 1e-3);
  const dark = (px, py) => {
    let k = shade(px, py);
    for (const h of holes) {
      if (!h.soot) continue;
      const over = py - (h.y + h.h);
      const wide = Math.max(Math.abs(px - h.x) - h.w / 2, 0);
      if (over > -0.05) k *= 1 - h.soot * Math.max(0, 1 - over / (h.h * 1.5)) * Math.max(0, 1 - wide / 1.1);
      else if (over > -h.h) k *= 1 - h.soot * 0.35 * Math.max(0, 1 - wide / 0.6);
    }
    return k;
  };
  for (let j = 0; j < ys.length - 1; j++) {
    for (let i = 0; i < xs.length - 1; i++) {
      const cx = (xs[i] + xs[i + 1]) / 2;
      const cy = (ys[j] + ys[j + 1]) / 2;
      if (holes.some((h) => Math.abs(cx - h.x) < h.w / 2 && cy > h.y && cy < h.y + h.h)) continue;
      b.poly([[xs[i], ys[j], z], [xs[i + 1], ys[j], z], [xs[i + 1], ys[j + 1], z], [xs[i], ys[j + 1], z]], hex, kind, [dark(xs[i], ys[j]), dark(xs[i + 1], ys[j]), dark(xs[i + 1], ys[j + 1]), dark(xs[i], ys[j + 1])]);
    }
  }
  return b;
}

export function reveal(b, { x, y, w, h }, from, to, hex, kind, shade = 0.8, sill = true) {
  const l = x - w / 2;
  const r = x + w / 2;
  const t = y + h;
  b.poly([[l, y, from], [l, y, to], [l, t, to], [l, t, from]], hex, kind, [shade, shade * 0.75, shade * 0.75, shade]);
  b.poly([[r, y, to], [r, y, from], [r, t, from], [r, t, to]], hex, kind, [shade * 0.75, shade, shade, shade * 0.75]);
  b.poly([[l, t, to], [r, t, to], [r, t, from], [l, t, from]], hex, kind, shade * 0.6);
  if (sill) b.poly([[l, y, from], [r, y, from], [r, y, to], [l, y, to]], hex, kind, shade);
  return b;
}

export function splitWall({ x = 0, z = 0, turn = 0, length, thick, y0 = 0, y1, holes = [] }) {
  const order = (list, low, top) => [...new Set(list.map((n) => Math.round(Math.min(Math.max(n, low), top) * 1000) / 1000))].sort((p, q) => p - q);
  const xs = order([-length / 2, length / 2, ...holes.flatMap((h) => [h.x - h.w / 2, h.x + h.w / 2])], -length / 2, length / 2);
  const ys = order([y0, y1, ...holes.flatMap((h) => [h.y, h.y + h.h])], y0, y1);
  const full = (i, j) => !holes.some((h) => Math.abs((xs[i] + xs[i + 1]) / 2 - h.x) < h.w / 2 && (ys[j] + ys[j + 1]) / 2 > h.y && (ys[j] + ys[j + 1]) / 2 < h.y + h.h);
  const pack = (wideFirst) => {
    const used = new Set();
    const out = [];
    const free = (i, j) => i < xs.length - 1 && j < ys.length - 1 && !used.has(`${i}:${j}`) && full(i, j);
    for (let j = 0; j < ys.length - 1; j++) {
      for (let i = 0; i < xs.length - 1; i++) {
        if (!free(i, j)) continue;
        let a = i + 1;
        let b = j + 1;
        const row = (k) => Array.from({ length: a - i }, (_, n) => n + i).every((n) => free(n, k));
        const column = (k) => Array.from({ length: b - j }, (_, n) => n + j).every((n) => free(k, n));
        if (wideFirst) {
          while (column(a)) a += 1;
          while (row(b)) b += 1;
        } else {
          while (row(b)) b += 1;
          while (column(a)) a += 1;
        }
        for (let m = i; m < a; m++) for (let n = j; n < b; n++) used.add(`${m}:${n}`);
        out.push([xs[i], xs[a], ys[j], ys[b]]);
      }
    }
    return out;
  };
  const wide = pack(true);
  const tall = pack(false);
  const c = Math.round(Math.cos(turn));
  const s = Math.round(Math.sin(turn));
  return (wide.length < tall.length ? wide : tall).map(([a, b, low, top]) => {
    const row = [x + ((a + b) / 2) * c, z - ((a + b) / 2) * s, c ? b - a : thick, c ? thick : b - a, top];
    if (low > 0.02) row.push(low);
    return row.map((n) => Math.round(n * 1000) / 1000);
  });
}

export function mound(b, { x = 0, z = 0, w, d, nx, nz, height, hex, kind, shade = 1 }) {
  const rows = [];
  for (let j = nz; j >= 0; j--) {
    rows.push(Array.from({ length: nx + 1 }, (_, i) => {
      const px = x + (i / nx - 0.5) * w;
      const pz = z + (j / nz - 0.5) * d;
      const y = height(px, pz);
      return [px, i && j && i < nx && j < nz ? y : Math.min(y, -0.06), pz];
    }));
  }
  const g = skin(rows).toNonIndexed();
  const p = g.attributes.position;
  const keep = [];
  for (let i = 0; i < p.count; i += 3) if (Math.max(p.getY(i), p.getY(i + 1), p.getY(i + 2)) > 0.015) keep.push(i, i + 1, i + 2);
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal']) {
    const a = g.attributes[name].array;
    out.setAttribute(name, new THREE.BufferAttribute(new Float32Array(keep.flatMap((i) => [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]])), 3));
  }
  return b.add(out, hex, kind, shade);
}

export function terraces(solids, r, rough = 0.06, spill = 0.38) {
  const waves = Array.from({ length: 5 }, () => [r(1.5, 5.2), r(1.5, 5.2), r(0, 6.3)]);
  return (x, z) => {
    let top = -0.12;
    for (const [cx, cz, w, d, h, low = 0] of solids) {
      if (low) continue;
      const round = Math.min(w, d) * 0.3;
      const out = Math.max(Math.hypot(Math.max(Math.abs(x - cx) - w / 2 + round, 0), Math.max(Math.abs(z - cz) - d / 2 + round, 0)) - round, 0) * (1.1 + 0.35 * Math.sin(Math.atan2(z - cz, x - cx) * 5 + h * 7));
      top = Math.max(top, h - (out / (spill * (0.55 + 0.45 * Math.min(h, 1)))) * Math.min(h, 0.75));
    }
    if (top <= 0) return -0.12;
    let bump = 0;
    for (const [fx, fz, o] of waves) bump += Math.sin(x * fx + z * fz + o);
    return Math.max(top + bump * rough * 0.4 * Math.min(1, top * 3), -0.12);
  };
}

export function finish(parts) {
  const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  return mergeGeometries(flat);
}

export function createPropMaterial() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, holeUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec3 holeAt;\nvarying vec3 vHole;\nattribute float aKind;\nvarying float vKind;\nvarying vec3 vSpot;\nvarying vec3 vFace;\nvarying vec3 vLocal;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = aKind;\nvSpot = position;\nvFace = normal;\nvLocal = position;\n#ifdef USE_INSTANCING\nvSpot += fract(instanceMatrix[3].xyz * 0.37) * 9.0;\nvHole = mat3(modelMatrix) * (instanceMatrix * vec4(position, 1.0)).xyz + (modelMatrix[3].xyz - holeAt);\n#else\nvHole = mat3(modelMatrix) * position + (modelMatrix[3].xyz - holeAt);\n#endif');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying float vKind;
varying vec3 vSpot;
varying vec3 vFace;
varying vec3 vLocal;
varying vec3 vHole;
uniform int holeCount;
uniform vec4 holeArea;
uniform vec4 holeA[${SHOWN}];
uniform vec4 holeB[${SHOWN}];
float propHigh = 0.0;
float propGloss = 0.92;
float propMetal = 0.0;
float propPx = 0.0;
float propHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1137, 0.0973)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
float propNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(propHash(i), propHash(i + vec3(1, 0, 0)), f.x), mix(propHash(i + vec3(0, 1, 0)), propHash(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(propHash(i + vec3(0, 0, 1)), propHash(i + vec3(1, 0, 1)), f.x), mix(propHash(i + vec3(0, 1, 1)), propHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
vec3 propHash3(vec3 p) { return vec3(propHash(p), propHash(p + 17.3), propHash(p + 41.7)); }
vec3 propBricks(vec2 uv, float px) {
  float row = floor(uv.y / 0.082);
  float along = uv.x / 0.26 + 0.5 * mod(row, 2.0);
  vec2 f = vec2(fract(along) * 0.26, fract(uv.y / 0.082) * 0.082);
  vec2 e = min(f, vec2(0.26, 0.082) - f);
  float sharp = clamp(1.4 - px * 34.0, 0.0, 1.0);
  float joint = 1.0 - smoothstep(0.003, 0.009 + px, min(e.x, e.y));
  return vec3(mix(0.24, joint, sharp), mix(0.5, propHash(vec3(floor(along), row, 3.0)), sharp), sharp);
}
vec2 propShots(vec2 p, float cluster) {
  vec2 cell = floor(p / 0.42);
  vec3 h = propHash3(vec3(cell, 7.0));
  if (h.z > cluster) return vec2(0.0);
  vec2 c = (cell + 0.25 + 0.5 * h.xy) * 0.42;
  float size = 0.013 + 0.024 * fract(h.z * 37.0);
  float d = length(p - c) * (1.0 + 0.1 * sin(atan(p.y - c.y, p.x - c.x) * 3.0 + h.x * 9.0) + 0.07 * sin(atan(p.y - c.y, p.x - c.x) * 7.0 + h.y * 9.0));
  return vec2(1.0 - smoothstep(size * 0.55, size, d), 1.0 - smoothstep(size, size * 2.4, d));
}
vec3 propChips(vec3 p) {
  vec3 b = floor(p - 0.5);
  float f1 = 9.0;
  float f2 = 9.0;
  float id = 0.0;
  for (int i = 0; i < 8; i++) {
    vec3 c = b + vec3(float(i & 1), float((i >> 1) & 1), float(i >> 2));
    vec3 h = propHash3(c);
    vec3 q = abs(p - c - 0.18 - 0.64 * h);
    float d = max(max(q.x * (0.75 + 0.5 * h.y), q.y * (0.85 + 0.5 * h.z)), q.z * (0.75 + 0.5 * h.x)) * 0.7 + 0.3 * length(q);
    if (d < f1) { f2 = f1; f1 = d; id = h.x; } else if (d < f2) f2 = d;
  }
  return vec3(id, f2 - f1, f1);
}
vec2 propTorn() {
  vec2 mark = vec2(0.0);
  if (holeCount == 0 || distance(vHole, holeArea.xyz) > holeArea.w) return mark;
  for (int i = 0; i < ${SHOWN}; i++) {
    if (i >= holeCount) break;
    vec3 way = holeB[i].xyz - holeA[i].xyz;
    vec3 off = vHole - holeA[i].xyz;
    float size = holeA[i].w;
    if (dot(off, off) > 0.5) continue;
    float len = max(length(way), 0.001);
    way /= len;
    float along = dot(off, way);
    if (along < -0.07 || along > len + 0.07) continue;
    vec3 side = off - way * along;
    float d = length(side);
    if (d > size * 2.6) continue;
    float rag = propNoise(side * 90.0 + float(i) * 7.0);
    float edge = size * (0.82 + 0.4 * rag);
    if (d < edge) {
      if (holeB[i].w > 0.5) discard;
      mark.x = 1.0;
    }
    mark.x = max(mark.x, 1.0 - smoothstep(edge, edge * 1.45, d));
    mark.y = max(mark.y, (1.0 - smoothstep(edge * 1.15, edge * (1.35 + 0.95 * rag), d)));
  }
  return mark;
}
void propTown(inout vec3 tone, float broad, float grain, float near1) {
  vec3 side = abs(vFace);
  float px = propPx;
  vec3 shift = vSpot - vLocal;
  vec2 wall = side.y > 0.72 ? vLocal.xz : (side.x > side.z ? vLocal.zy : vLocal.xy);
  vec2 loose = side.y > 0.72 ? vSpot.xz : (side.x > side.z ? vSpot.zy : vSpot.xy);
  float dusk = mix(0.66, 1.0, smoothstep(-0.05, 0.75, vLocal.y + 0.45 * broad));
  float upright = 1.0 - smoothstep(0.5, 0.8, side.y);
  if (vKind < 6.5) {
    vec3 brick = propBricks(wall, px);
    vec3 dye = mix(mix(vec3(1.06, 1.0, 0.9), vec3(0.86, 0.93, 0.94), 0.5 + 0.5 * sin(shift.x * 1.9 + shift.z * 0.7)), vec3(1.1, 0.86, 0.72), smoothstep(0.35, 1.0, sin(shift.z * 1.3 - shift.x * 0.8)));
    float rot = propNoise(vSpot * 0.62 + 3.0) * 0.6 + propNoise(vSpot * 2.3) * 0.26 + propNoise(vSpot * 8.0) * 0.14 + 0.09 * (1.0 - smoothstep(0.1, 1.5, vLocal.y));
    float bare = smoothstep(0.638, 0.638 + 0.006 + px * 0.5, rot) * upright;
    float rim = smoothstep(0.605, 0.636, rot) * (1.0 - bare) * upright;
    float streak = propNoise(vec3(loose.x * 6.0, loose.y * 0.4, 1.0)) * 0.7 + 0.3 * broad;
    float crack = 0.0;
    vec2 shot = vec2(0.0);
    if (px < 0.043) {
      float vein = abs(propNoise(vSpot * vec3(1.1, 0.8, 1.1) + 9.0) + 0.24 * propNoise(vSpot * 5.0) - 0.62);
      float zone = propNoise(vSpot * 0.45 + 13.0);
      crack = (1.0 - smoothstep(0.0025, 0.007 + px * 0.4, vein)) * smoothstep(0.42, 0.56, zone) * clamp(1.3 - px * 30.0, 0.0, 1.0);
      shot = propShots(loose, 0.55 * smoothstep(0.55, 0.75, zone)) * upright * clamp(4.0 - px * 93.0, 0.0, 1.0);
    }
    vec3 coat = tone * dye * (0.74 + broad * 0.32 + (grain - 0.5) * 0.12 * near1) * mix(1.0, 0.8, smoothstep(0.55, 0.82, streak) * upright);
    coat = mix(coat, coat * 1.22 + 0.02, rim * 0.7);
    coat = mix(coat, coat * 1.25 + 0.03, shot.y * 0.6) * (1.0 - 0.75 * shot.x) * (1.0 - 0.6 * crack);
    vec3 under = mix(vec3(0.2, 0.068, 0.036) * (0.62 + 0.75 * brick.y), vec3(0.25, 0.22, 0.17), brick.x) * (0.7 + 0.45 * broad) * (tone.g / 0.42 * 0.5 + 0.5);
    float deep = smoothstep(0.638, 0.655, rot);
    tone = mix(coat, under * mix(0.55, 1.0, deep), bare);
    propHigh = -0.016 * bare - 0.004 * brick.x * bare - 0.012 * shot.x - 0.004 * crack + 0.0015 * grain * near1;
  } else if (vKind < 7.5) {
    vec3 brick = propBricks(wall, px);
    vec2 shot = propShots(loose, 0.5 * smoothstep(0.52, 0.72, propNoise(vSpot * 0.5 + 13.0)));
    float age = smoothstep(0.55, 0.8, propNoise(vSpot * vec3(0.9, 0.5, 0.9)) * 0.7 + broad * 0.35);
    vec3 face = tone * (0.6 + 0.8 * brick.y) * mix(vec3(1.0), vec3(1.05, 0.92, 0.86), brick.y);
    face = mix(face, face * 0.5, step(0.88, brick.y) * brick.z);
    tone = mix(face, vec3(0.27, 0.24, 0.19), brick.x) * (0.74 + 0.4 * broad + (grain - 0.5) * 0.25 * near1);
    tone = mix(tone, tone * vec3(0.55, 0.53, 0.5), age);
    tone = mix(tone, tone * 1.5, shot.y * 0.5) * (1.0 - 0.7 * shot.x);
    propHigh = -0.006 * brick.x - 0.014 * shot.x + 0.002 * grain * near1;
  } else if (vKind < 8.5) {
    float rise = max(length(vFace.xz), 0.2);
    vec2 t = vec2(side.x > side.z ? vLocal.z : vLocal.x, vLocal.y / rise);
    float row = t.y / 0.27;
    float bow = fract(t.x / 0.21 + 0.5 * mod(floor(row), 2.0)) - 0.5;
    float lip = bow * bow * 1.3;
    float under = step(fract(row), lip);
    float line = floor(row) - under;
    float up = fract(row) - lip + under;
    float slot = t.x / 0.21 + 0.5 * mod(line, 2.0);
    float edge = min(fract(slot), 1.0 - fract(slot));
    float sharp = clamp(1.5 - px * 11.0, 0.0, 1.0);
    vec3 h = propHash3(vec3(floor(slot), line, floor(shift.x * 3.0 + 0.5)));
    float age = propNoise(vSpot * 0.8) * 0.6 + propNoise(vSpot * 3.1) * 0.4;
    float shadow = (1.0 - smoothstep(0.72, 1.0, up)) * mix(0.55, 1.0, smoothstep(0.0, 0.07 + px * 2.0, edge));
    vec3 clay = tone * mix(1.0, 0.62 + 0.76 * h.x, sharp) * mix(vec3(1.0), mix(vec3(0.8, 0.9, 1.0), vec3(1.07, 0.98, 0.92), h.y), sharp);
    tone = clay * mix(0.8, 0.35 + 0.65 * shadow, sharp) * (0.7 + 0.5 * broad + (grain - 0.5) * 0.2 * near1);
    tone = mix(tone, tone * vec3(0.5, 0.6, 0.5), smoothstep(0.45, 0.75, age));
    propHigh = (0.03 * (1.0 - up) + 0.012 * (0.25 - bow * bow)) * sharp;
  } else if (vKind < 9.5) {
    float dust = smoothstep(0.4, 0.85, propNoise(vSpot * vec3(2.0, 0.9, 2.0)) * 0.6 + propNoise(vSpot * 7.0) * 0.4);
    tone = mix(tone * (0.6 + 0.5 * broad), vec3(0.2, 0.18, 0.15), dust * 0.4);
    propGloss = 0.07 + 0.4 * dust;
    propMetal = 0.6 * (1.0 - dust);
  } else if (vKind < 10.5) {
    float s1 = propNoise(vSpot * vec3(74.0, 9.0, 74.0) + broad * 3.0);
    float s2 = propNoise(vec3(vSpot.x * 13.0 + vSpot.y * 40.0, vSpot.y * 52.0 - vSpot.x * 21.0, vSpot.z * 30.0));
    float s3 = propNoise(vec3(vSpot.x * 40.0, vSpot.y * 34.0 + vSpot.z * 30.0, vSpot.z * 9.0));
    float straw = mix(0.5, max(max(s1, s2), s3 * 0.95), near1 * 0.8 + 0.2);
    float clump = propNoise(vSpot * vec3(6.0, 9.0, 6.0));
    tone *= (0.42 + 0.8 * straw * straw + 0.35 * clump) * mix(vec3(0.86, 0.82, 0.7), vec3(1.12, 1.02, 0.86), broad);
    propHigh = 0.016 * straw * near1 + 0.02 * clump;
  } else if (vKind < 11.5) {
    float eat = propNoise(vSpot * 2.2) * 0.5 + propNoise(vSpot * 7.0) * 0.3 + propNoise(vSpot * 23.0) * 0.2 + 0.1 * (1.0 - smoothstep(0.02, 0.14, tone.g)) + 0.07 * (1.0 - smoothstep(0.2, 0.9, vLocal.y));
    float ash = propNoise(vSpot * vec3(1.6, 2.6, 1.6) + 31.0) * 0.65 + propNoise(vSpot * 9.0 + 5.0) * 0.35;
    vec3 iron = mix(vec3(0.15, 0.056, 0.022), vec3(0.052, 0.026, 0.016), propNoise(vSpot * 13.0)) * (0.7 + 0.7 * broad);
    tone = mix(tone * (0.7 + 0.5 * broad), iron, smoothstep(0.56, 0.62, eat));
    tone = mix(tone, vec3(0.19, 0.175, 0.16), smoothstep(0.62, 0.76, ash) * 0.45);
    propGloss = 0.62 + 0.3 * smoothstep(0.5, 0.62, eat);
    propMetal = 0.2;
    propHigh = 0.004 * eat * near1;
  } else if (vKind < 12.5) {
    vec3 big = propChips(vSpot * vec3(4.6, 6.4, 4.6) + 0.35 * broad);
    vec3 small = propChips(vSpot * 15.0 + 7.0);
    vec3 pick = big.x < 0.4 ? vec3(0.2, 0.075, 0.042) : big.x < 0.68 ? vec3(0.24, 0.22, 0.18) : big.x < 0.86 ? vec3(0.4, 0.35, 0.26) : vec3(0.07, 0.062, 0.055);
    vec3 bit = small.x < 0.36 ? vec3(0.17, 0.07, 0.042) : small.x < 0.75 ? vec3(0.25, 0.22, 0.17) : vec3(0.34, 0.3, 0.23);
    float gap = smoothstep(0.02, 0.17, big.y);
    float cover = smoothstep(0.3, 0.6, propNoise(vSpot * 1.7 + 5.0));
    vec3 heap = mix(bit * mix(0.5, 1.0, smoothstep(0.0, 0.2, small.y)), pick * (0.8 + 0.4 * fract(big.x * 53.0)), gap * (1.0 - cover * 0.75));
    tone = mix(tone, heap, 0.8) * (0.62 + 0.5 * broad + (grain - 0.5) * 0.3 * near1) * mix(0.55, 1.0, max(gap, cover));
    propHigh = (0.055 * min(big.y, 0.4) * (1.0 - cover * 0.8) + 0.012 * min(small.y, 0.4)) * clamp(1.6 - px * 12.0, 0.0, 1.0);
  } else {
    float board = fract(wall.y / 0.19);
    float seam = (1.0 - smoothstep(0.02, 0.07 + px * 4.0, min(board, 1.0 - board))) * upright * clamp(1.4 - px * 24.0, 0.0, 1.0);
    float plank = propHash(vec3(floor(wall.y / 0.19), floor(wall.x / 2.4), 5.0));
    float streak = propNoise(vec3(loose.x * 4.0, loose.y * 0.4, 1.0)) * 0.65 + propNoise(vec3(loose.x * 13.0, loose.y * 0.9, 4.0)) * 0.35;
    vec2 shot = propShots(loose, 0.5 * smoothstep(0.52, 0.72, propNoise(vSpot * 0.6 + 13.0)));
    float pit = near1 > 0.0 ? smoothstep(0.74, 0.84, propNoise(vSpot * 21.0)) * near1 : 0.0;
    tone *= (0.7 + 0.42 * broad + (grain - 0.5) * 0.3 * near1) * (0.93 + 0.14 * plank * upright) * mix(1.0, 0.6, smoothstep(0.5, 0.74, streak) * upright);
    tone = mix(tone, tone * 1.3 + 0.015, shot.y * 0.7) * (1.0 - 0.68 * shot.x) * (1.0 - 0.28 * seam) * (1.0 - 0.3 * pit);
    float moss = smoothstep(0.52, 0.78, broad + 0.22 * vFace.y - 0.1 - 0.1 * smoothstep(0.0, 1.2, vLocal.y) * upright);
    tone = mix(tone, vec3(0.06, 0.08, 0.024) * (0.7 + 0.6 * grain), moss * 0.55 * smoothstep(-0.1, 0.5, vFace.y + 0.45 * (1.0 - smoothstep(0.0, 0.9, vLocal.y))));
    propHigh = -0.003 * seam - 0.016 * shot.x - 0.004 * pit + 0.002 * grain * near1;
  }
  tone *= dusk;
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec2 torn = propTorn();
float near1 = clamp(1.0 - length(fwidth(vSpot)) * 14.0, 0.0, 1.0);
float broad = propNoise(vSpot * 1.7) * 0.6 + propNoise(vSpot * 4.3) * 0.4;
float grain = propNoise(vSpot * 34.0) * 0.55 + propNoise(vSpot * 79.0) * 0.45;
float ink = 1.0;
propPx = length(fwidth(vLocal));
if (vKind < 0.5) {
  ink = 0.74 + broad * 0.42 + (grain - 0.5) * 0.34 * near1 - 0.22 * smoothstep(0.62, 0.8, propNoise(vec3(vSpot.x * 3.0, vSpot.y * 0.6, vSpot.z * 3.0)));
} else if (vKind < 1.5) {
  float weave = sin(vSpot.x * 340.0) * sin((vSpot.y + vSpot.z) * 340.0);
  ink = 0.76 + broad * 0.38 + weave * 0.09 * near1 + (grain - 0.5) * 0.2 * near1;
} else if (vKind < 2.5) {
  vec3 q = abs(vFace.y) > 0.5 ? vSpot.xzy : vSpot;
  float fibre = propNoise(vec3(q.x * 2.2, q.y * 46.0, q.z * 2.2)) * 0.6 + propNoise(vec3(q.x * 5.0, q.y * 120.0, q.z * 5.0)) * 0.4;
  ink = (0.68 + fibre * 0.5 * mix(0.5, 1.0, near1) + broad * 0.16) * mix(1.0, 0.45, step(0.965, fract(q.y * 5.4)) * near1);
} else if (vKind < 3.5) {
  ink = 0.7 + broad * 0.44 + (grain - 0.5) * 0.18 * near1;
} else if (vKind < 5.5) {
  bool stony = vKind > 4.5;
  float ridge = stony ? propNoise(vSpot * vec3(7.0, 13.0, 7.0)) : propNoise(vSpot * vec3(3.0, 24.0, 24.0)) * 0.6 + propNoise(vSpot * vec3(9.0, 60.0, 60.0)) * 0.4;
  ink = 0.5 + ridge * 0.62 + broad * 0.22 + (grain - 0.5) * 0.3 * near1;
  float moss = smoothstep(0.42, 0.66, broad + 0.36 * vFace.y - 0.16) * smoothstep(-0.1, 0.55, vFace.y);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.062, 0.085, 0.022), moss * (stony ? 0.88 : 0.72));
}
if (vKind < 5.5) diffuseColor.rgb *= ink * mix(0.62, 1.0, smoothstep(-0.05, 0.45, vSpot.y - floor(vSpot.y / 50.0) * 50.0));
else propTown(diffuseColor.rgb, broad, grain, near1);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.245, 0.145), torn.y * 0.62) * (1.0 - 0.93 * torn.x);`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vKind > 2.5 && vKind < 3.5 ? 0.58 + 0.25 * broad : propGloss;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vKind > 2.5 && vKind < 3.5 ? 0.25 : propMetal;')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
vec3 propDx = dFdx(-vViewPosition);
vec3 propDy = dFdy(-vViewPosition);
vec2 propSlope = clamp(vec2(dFdx(propHigh), dFdy(propHigh)), -0.03, 0.03);
if (vKind > 5.5) {
  vec3 r1 = cross(propDy, normal);
  vec3 r2 = cross(normal, propDx);
  float det = dot(propDx, r1);
  normal = normalize(abs(det) * normal - sign(det) * (propSlope.x * r1 + propSlope.y * r2));
}`,
      );
  };
  return material;
}
