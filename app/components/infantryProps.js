import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BASE_HEADING, toWorld } from './baseLayout.js';
import { LOOK, readPrototypes } from './baseModel.js';
import { groundAt, nav } from './infantryNav.js';
import { SECTORS } from './infantryLayout.js';

const CONCRETE = 0;
const CLOTH = 1;
const WOOD = 2;
const METAL = 3;
const color = new THREE.Color();

function tinted(geometry, hex, kind, vary = 0) {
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

function rng(seed) {
  let s = seed;
  return (a = 0, b = 1) => {
    s = (s * 16807) % 2147483647;
    return a + (s / 2147483647) * (b - a);
  };
}

function block(w, h, d, x, y, z, hex, kind, turn = 0, vary = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (turn) g.rotateY(turn);
  g.translate(x, y, z);
  return tinted(g, hex, kind, vary);
}

function bag(w, h, d) {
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

function sandbags() {
  const r = rng(77);
  const parts = [];
  const tones = ['#8d8063', '#7f7356', '#978a6c', '#857a5e', '#756b50'];
  const rows = 6;
  for (let j = 0; j < rows; j++) {
    const deep = j < 3 ? 2 : 1;
    const y = 0.09 + j * 0.186;
    const shift = j % 2 ? 0.32 : 0;
    const count = j === rows - 1 ? 4 : 5;
    for (let k = 0; k < deep; k++) {
      for (let i = 0; i < count; i++) {
        const x = (i - (count - 1) / 2) * 0.645 + (shift - 0.16) * (j === rows - 1 ? 0.6 : 1);
        if (Math.abs(x) > 1.52) continue;
        const g = bag(0.67 * r(0.96, 1.04), 0.215, 0.42 * r(0.95, 1.06));
        g.rotateY(r(-0.09, 0.09));
        g.rotateZ(r(-0.035, 0.035));
        g.translate(x, y + r(-0.008, 0.008), deep === 2 ? (k - 0.5) * 0.42 : r(-0.05, 0.05));
        parts.push(tinted(g, tones[Math.floor(r(0, 5))], CLOTH, r(-0.12, 0.1)));
      }
    }
  }
  return parts;
}

function profile(points, length) {
  const shape = new THREE.Shape();
  points.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: true, bevelSize: 0.018, bevelThickness: 0.018, bevelSegments: 1 });
  g.translate(0, 0, -length / 2);
  g.rotateY(Math.PI / 2);
  return g;
}

function barrier() {
  const half = [[0.3, 0], [0.3, 0.1], [0.17, 0.32], [0.09, 0.94]];
  const points = [...half, ...half.slice().reverse().map(([x, y]) => [-x, y])];
  const parts = [];
  for (const x of [-0.92, 0.92]) {
    const g = profile(points, 1.74);
    g.translate(x, 0, 0);
    parts.push(tinted(g, x < 0 ? '#a29c8f' : '#989285', CONCRETE));
    for (const z of [-1, 1]) parts.push(block(0.34, 0.09, 0.02, x, 0.62, z * 0.142, '#b4432f', METAL));
  }
  return parts;
}

function crate(w, h, d, x, y, z, turn, hex) {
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

function crates() {
  return [...crate(1.34, 0.92, 1.16, -0.52, 0, 0.04, 0.05, '#8a6f48'), ...crate(1.02, 0.74, 0.92, 0.72, 0, -0.1, -0.22, '#7b633f'), ...crate(0.86, 0.46, 0.64, -0.46, 0.92, 0, 0.32, '#66704b')];
}

function tallwall() {
  const parts = [];
  const points = [[0.42, 0], [0.42, 0.14], [0.15, 0.34], [0.115, 2.68], [-0.115, 2.68], [-0.15, 0.34], [-0.42, 0.14], [-0.42, 0]];
  for (const x of [-0.78, 0.78]) {
    const g = profile(points, 1.49);
    g.translate(x, 0, 0);
    parts.push(tinted(g, x < 0 ? '#9d978a' : '#a8a294', CONCRETE));
    parts.push(block(0.06, 0.16, 0.06, x - 0.3, 2.74, 0, '#5b5a55', METAL), block(0.06, 0.16, 0.06, x + 0.3, 2.74, 0, '#5b5a55', METAL));
    parts.push(block(0.6, 0.18, 0.02, x, 0.9, 0.148, '#c39a2c', CONCRETE), block(0.6, 0.18, 0.02, x, 0.9, -0.148, '#c39a2c', CONCRETE));
  }
  return parts;
}

function hedgehog() {
  const parts = [];
  const length = 1.85;
  const beam = () => {
    const web = new THREE.BoxGeometry(0.03, 0.15, length);
    const top = new THREE.BoxGeometry(0.14, 0.025, length).translate(0, 0.08, 0);
    const low = new THREE.BoxGeometry(0.14, 0.025, length).translate(0, -0.08, 0);
    return mergeGeometries([web, top, low]);
  };
  const turns = [new THREE.Euler(0.62, 0, 0.2), new THREE.Euler(0.62, 2.094, 0.2), new THREE.Euler(0.62, 4.188, 0.2)];
  for (const e of turns) {
    const g = beam();
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(e));
    g.translate(0, 0.5, 0);
    parts.push(tinted(g, '#6a4a38', METAL));
  }
  return parts;
}

export function pouchGeometry() {
  const parts = [block(0.44, 0.24, 0.26, 0, 0.12, 0, '#55603c', CLOTH), block(0.46, 0.05, 0.28, 0, 0.24, 0, '#444d30', CLOTH), block(0.1, 0.25, 0.275, -0.12, 0.125, 0, '#7be08a', METAL), block(0.1, 0.25, 0.275, 0.12, 0.125, 0, '#7be08a', METAL)];
  return finish(parts);
}

function finish(parts) {
  const flat = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  return mergeGeometries(flat);
}

const KINDS = { 0: CONCRETE, 1: CONCRETE, 2: METAL, 3: METAL, 4: CONCRETE, 5: METAL, 10: CLOTH };

function fromBase(parts) {
  const out = [];
  for (const p of parts) {
    const look = LOOK[p.name] || LOOK.steel;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p.position.slice(), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(p.normal.slice(), 3));
    g.setIndex(Array.from(p.index));
    tinted(g, look[0], KINDS[look[3]] ?? METAL);
    const c = g.attributes.color.array;
    for (let i = 0; i < p.count; i++) for (let k = 0; k < 3; k++) c[i * 3 + k] *= 0.35 + 0.65 * p.ao[i];
    out.push(g);
  }
  return finish(out);
}

export function createPropMaterial() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aKind;\nvarying float vKind;\nvarying vec3 vSpot;\nvarying vec3 vFace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvKind = aKind;\nvSpot = position;\nvFace = normal;\n#ifdef USE_INSTANCING\nvSpot += fract(instanceMatrix[3].xyz * 0.37) * 9.0;\n#endif');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying float vKind;
varying vec3 vSpot;
varying vec3 vFace;
float propHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1137, 0.0973)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
float propNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(propHash(i), propHash(i + vec3(1, 0, 0)), f.x), mix(propHash(i + vec3(0, 1, 0)), propHash(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(propHash(i + vec3(0, 0, 1)), propHash(i + vec3(1, 0, 1)), f.x), mix(propHash(i + vec3(0, 1, 1)), propHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float near1 = clamp(1.0 - length(fwidth(vSpot)) * 14.0, 0.0, 1.0);
float broad = propNoise(vSpot * 1.7) * 0.6 + propNoise(vSpot * 4.3) * 0.4;
float grain = propNoise(vSpot * 34.0) * 0.55 + propNoise(vSpot * 79.0) * 0.45;
float ink = 1.0;
if (vKind < 0.5) {
  ink = 0.74 + broad * 0.42 + (grain - 0.5) * 0.34 * near1 - 0.22 * smoothstep(0.62, 0.8, propNoise(vec3(vSpot.x * 3.0, vSpot.y * 0.6, vSpot.z * 3.0)));
} else if (vKind < 1.5) {
  float weave = sin(vSpot.x * 340.0) * sin((vSpot.y + vSpot.z) * 340.0);
  ink = 0.76 + broad * 0.38 + weave * 0.09 * near1 + (grain - 0.5) * 0.2 * near1;
} else if (vKind < 2.5) {
  vec3 q = abs(vFace.y) > 0.5 ? vSpot.xzy : vSpot;
  float fibre = propNoise(vec3(q.x * 2.2, q.y * 46.0, q.z * 2.2)) * 0.6 + propNoise(vec3(q.x * 5.0, q.y * 120.0, q.z * 5.0)) * 0.4;
  float seam = smoothstep(0.035, 0.0, abs(fract(q.y * 5.4) - 0.5) - 0.46) ;
  ink = (0.68 + fibre * 0.5 * mix(0.5, 1.0, near1) + broad * 0.16) * mix(1.0, 0.45, step(0.965, fract(q.y * 5.4)) * near1);
} else {
  ink = 0.7 + broad * 0.44 + (grain - 0.5) * 0.18 * near1;
}
diffuseColor.rgb *= ink * mix(0.62, 1.0, smoothstep(-0.05, 0.45, vSpot.y - floor(vSpot.y / 50.0) * 50.0));`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vKind > 2.5 ? 0.58 + 0.25 * broad : 0.92;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vKind > 2.5 ? 0.25 : 0.0;');
  };
  return material;
}

const matrix = new THREE.Matrix4();
const place = new THREE.Vector3();
const turn = new THREE.Quaternion();
const one = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);

export function createProps(baseScene, origin) {
  const protos = baseScene ? readPrototypes(baseScene) : new Map();
  const shapes = { sandbags: finish(sandbags()), barrier: finish(barrier()), crates: finish(crates()), tallwall: finish(tallwall()), hedgehog: finish(hedgehog()) };
  for (const name of ['truck', 'container', 'jeep']) if (protos.has(name)) shapes[name] = fromBase(protos.get(name));
  const material = createPropMaterial();
  const group = new THREE.Group();
  group.position.copy(origin);
  const buckets = new Map();
  for (const p of nav.props) {
    if (!shapes[p.type]) continue;
    let zone = 0;
    let best = Infinity;
    SECTORS.forEach((s, i) => {
      const d = Math.hypot(p.u - s.u, p.v - s.v);
      if (d < best) {
        best = d;
        zone = i;
      }
    });
    const key = `${p.type}:${zone}${p.v > 540 ? 'b' : ''}`;
    if (!buckets.has(key)) buckets.set(key, { type: p.type, list: [] });
    buckets.get(key).list.push(p);
  }
  const at = { x: 0, z: 0 };
  for (const { type, list } of buckets.values()) {
    const mesh = new THREE.InstancedMesh(shapes[type], material, list.length);
    list.forEach((p, i) => {
      toWorld(p.u, p.v, at);
      place.set(at.x, groundAt(p.u, p.v) - 0.03, at.z).sub(origin);
      turn.setFromAxisAngle(UP, BASE_HEADING + p.r);
      mesh.setMatrixAt(i, matrix.compose(place, turn, one));
    });
    mesh.computeBoundingSphere();
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  let triangles = 0;
  for (const m of group.children) triangles += (m.geometry.attributes.position.count / 3) * m.count;
  return {
    group,
    material,
    triangles,
    dispose() {
      for (const m of group.children) m.dispose();
      for (const g of Object.values(shapes)) g.dispose();
      material.dispose();
    },
  };
}
