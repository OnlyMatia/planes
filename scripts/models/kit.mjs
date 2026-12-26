import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export { THREE };

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export function T(position = [0, 0, 0], rotation = [0, 0, 0], scale = [1, 1, 1]) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rotation[0], rotation[1], rotation[2], 'XYZ'));
  const s = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : new THREE.Vector3(...scale);
  m.compose(new THREE.Vector3(...position), q, s);
  return m;
}

export const MIRROR_X = new THREE.Matrix4().makeScale(-1, 1, 1);

export function superLoft(stations, { segments = 48, uvScale = 0.3, capStart = true, capEnd = true } = {}) {
  const positions = [];
  const uvs = [];
  const indices = [];
  const ring = segments + 1;
  let along = 0;
  let prevZ = stations[0].z;
  for (const st of stations) {
    along += Math.abs(st.z - prevZ);
    prevZ = st.z;
    const e = st.e ?? 2.5;
    const eb = st.eb ?? e;
    const bottom = st.bottom ?? 1;
    let arc = 0;
    let px0 = null;
    let py0 = null;
    for (let j = 0; j <= segments; j++) {
      const a = (j / segments) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const ex = s < 0 ? eb : e;
      const px = Math.sign(c) * Math.pow(Math.abs(c), 2 / ex) * st.w;
      let py = Math.sign(s) * Math.pow(Math.abs(s), 2 / ex) * st.h;
      if (py < 0) py *= bottom;
      const x = px + (st.x ?? 0);
      const y = py + (st.y ?? 0);
      if (px0 !== null) arc += Math.hypot(x - px0, y - py0);
      px0 = x;
      py0 = y;
      positions.push(x, y, st.z);
      uvs.push(arc * uvScale, along * uvScale);
    }
  }
  for (let i = 0; i < stations.length - 1; i++) {
    for (let j = 0; j < segments; j++) {
      const a = i * ring + j;
      const b = a + ring;
      if (stations[i].z > stations[i + 1].z) indices.push(a, b, a + 1, b, b + 1, a + 1);
      else indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const cap = (index, flip) => {
    const st = stations[index];
    const center = positions.length / 3;
    positions.push(st.x ?? 0, st.y ?? 0, st.z);
    uvs.push(0, 0);
    const base = index * ring;
    for (let j = 0; j < segments; j++) {
      if (flip) indices.push(base + j + 1, center, base + j);
      else indices.push(base + j, center, base + j + 1);
    }
  };
  const forward = stations[0].z > stations[stations.length - 1].z;
  if (capStart) cap(0, forward);
  if (capEnd) cap(stations.length - 1, !forward);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  return g;
}

function nacaHalf(s, t) {
  return 5 * t * (0.2969 * Math.sqrt(s) - 0.126 * s - 0.3516 * s * s + 0.2843 * s ** 3 - 0.1036 * s ** 4);
}

export function liftSurface(stations, { points = 22, vertical = false, uvScale = 0.3, camber = 0 } = {}) {
  const profile = [];
  for (let i = points; i >= 0; i--) {
    const s = (1 - Math.cos((i / points) * Math.PI)) / 2;
    profile.push([s, 1]);
  }
  for (let i = 1; i <= points; i++) {
    const s = (1 - Math.cos((i / points) * Math.PI)) / 2;
    profile.push([s, -1]);
  }
  const ring = profile.length;
  const positions = [];
  const uvs = [];
  const indices = [];
  for (const st of stations) {
    for (const [s, side] of profile) {
      const z = st.z - s * st.chord;
      const th = nacaHalf(s, st.t) * st.chord * side + camber * st.chord * 4 * s * (1 - s);
      if (vertical) {
        const x = (st.x ?? 0) + th;
        positions.push(x, st.y + (st.rake || 0) * s * st.chord, z);
        uvs.push(z * uvScale, st.y * uvScale);
      } else {
        const y = (st.y ?? 0) + th;
        positions.push(st.x + (st.rake || 0) * s * st.chord, y, z);
        uvs.push(st.x * uvScale, z * uvScale);
      }
    }
  }
  for (let i = 0; i < stations.length - 1; i++) {
    for (let j = 0; j < ring - 1; j++) {
      const a = i * ring + j;
      const b = a + ring;
      if (vertical) indices.push(a, b, a + 1, b, b + 1, a + 1);
      else indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const cap = (index, flip) => {
    const base = index * ring;
    for (let j = 0; j < points; j++) {
      const top = base + j;
      const bottom = base + ring - 1 - j;
      const top2 = base + j + 1;
      const bottom2 = base + ring - 2 - j;
      if (flip) indices.push(top, top2, bottom, bottom, top2, bottom2);
      else indices.push(top, bottom, top2, bottom, bottom2, top2);
    }
  };
  cap(0, vertical);
  cap(stations.length - 1, !vertical);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  return g;
}

export function lathe(profile, segments = 40, axis = 'z') {
  const g = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), segments);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  if (axis === 'x') g.rotateZ(-Math.PI / 2);
  return g;
}

export function nozzle(radius, length, { segments = 40, flare = 1.25, wall = 0.06 } = {}) {
  const r = radius;
  const w = wall * r * 4;
  return lathe(
    [
      [r * 0.82, 0],
      [r * 0.9, length * 0.05],
      [r * 0.97, length * 0.35],
      [r * flare, length],
      [r * flare + w * 0.5, length * 1.02],
      [r * flare + w, length * 0.98],
      [r + w, length * 0.3],
      [r * 0.92 + w, length * 0.02],
      [r * 0.82 + w, -length * 0.02],
    ].reverse(),
    segments,
  ).rotateX(Math.PI);
}

export function roundedBox(w, h, d, radius = 0.05, segments = 3) {
  const r = Math.min(radius, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
  return new RoundedBoxGeometry(w, h, d, segments, Math.max(r, 1e-3));
}

export function box(w, h, d) {
  return new THREE.BoxGeometry(w, h, d);
}

export function cylinder(rTop, rBottom, length, segments = 24, axis = 'z', open = false) {
  const g = new THREE.CylinderGeometry(rTop, rBottom, length, segments, 1, open);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  if (axis === 'x') g.rotateZ(-Math.PI / 2);
  return g;
}

export function sphere(radius, ws = 32, hs = 18, phiLength = Math.PI * 2, thetaLength = Math.PI) {
  return new THREE.SphereGeometry(radius, ws, hs, 0, phiLength, 0, thetaLength);
}

export function torus(radius, tube, radial = 12, tubular = 48, arc = Math.PI * 2) {
  return new THREE.TorusGeometry(radius, tube, radial, tubular, arc);
}

export function extrude(points, depth, { bevel = 0.02, bevelSegments = 3, curveSegments = 12 } = {}) {
  const sh = new THREE.Shape();
  sh.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) sh.lineTo(points[i][0], points[i][1]);
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, {
    depth,
    bevelEnabled: bevel > 0,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments,
    steps: 1,
    curveSegments,
  });
  g.translate(0, 0, -depth / 2);
  return g;
}

function triplanarUV(geometry, scale) {
  const pos = geometry.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    n.subVectors(c, b).cross(a.clone().sub(b));
    const ax = Math.abs(n.x);
    const ay = Math.abs(n.y);
    const az = Math.abs(n.z);
    for (let k = 0; k < 3; k++) {
      const p = k === 0 ? a : k === 1 ? b : c;
      let u;
      let v;
      if (ax >= ay && ax >= az) {
        u = p.z;
        v = p.y;
      } else if (ay >= az) {
        u = p.x;
        v = p.z;
      } else {
        u = p.x;
        v = p.y;
      }
      uv[(i + k) * 2] = u * scale;
      uv[(i + k) * 2 + 1] = v * scale;
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

export function signedVolume(g) {
  const p = g.attributes.position;
  let v = 0;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    v += a.dot(b.clone().cross(c)) / 6;
  }
  return v;
}

function flipWinding(geometry) {
  const pos = geometry.attributes.position;
  for (const name of Object.keys(geometry.attributes)) {
    const attr = geometry.attributes[name];
    const size = attr.itemSize;
    const arr = attr.array;
    for (let i = 0; i < pos.count; i += 3) {
      for (let k = 0; k < size; k++) {
        const i1 = (i + 1) * size + k;
        const i2 = (i + 2) * size + k;
        const t = arr[i1];
        arr[i1] = arr[i2];
        arr[i2] = t;
      }
    }
  }
}

export class Kit {
  constructor({ uvScale = 0.3, crease = 38, sliceLength = 1.4, pad = 0.5, minHit = 0.35 } = {}) {
    this.uvScale = uvScale;
    this.crease = (crease * Math.PI) / 180;
    this.sliceLength = sliceLength;
    this.pad = pad;
    this.minHit = minHit;
    this.parts = {};
    this.markers = [];
    this.hitBoxes = [];
    this.instances = [];
    this.nodes = [];
    this.stack = [new THREE.Matrix4()];
    this.group = 'core';
  }

  on(group, fn) {
    const before = this.group;
    this.group = group;
    fn();
    this.group = before;
  }

  get frame() {
    return this.stack[this.stack.length - 1];
  }

  push(matrix) {
    this.stack.push(this.frame.clone().multiply(matrix));
  }

  pop() {
    this.stack.pop();
  }

  within(matrix, fn) {
    this.push(matrix);
    fn();
    this.pop();
  }

  mirror(fn) {
    fn(1);
    this.within(MIRROR_X, () => fn(-1));
  }

  add(material, geometry, matrix = new THREE.Matrix4(), { hit = true, uv = 'triplanar', crease = null, slices = null, label = '' } = {}) {
    const world = this.frame.clone().multiply(matrix);
    let g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    for (const name of Object.keys(g.attributes)) if (!['position', 'uv'].includes(name)) g.deleteAttribute(name);
    g.applyMatrix4(world);
    if (world.determinant() < 0) flipWinding(g);
    if (Kit.debug) {
      const vol = signedVolume(g);
      if (vol < -1e-6) console.warn('inverted part', material, label, vol.toFixed(4));
    }
    if (uv === 'triplanar' || !g.attributes.uv) triplanarUV(g, this.uvScale);
    g = toCreasedNormals(g, crease == null ? this.crease : (crease * Math.PI) / 180);
    ((this.parts[this.group] ||= {})[material] ||= []).push(g);
    if (hit) this.collectHit(g, slices);
    return g;
  }

  collectHit(g, slices) {
    g.computeBoundingBox();
    const bb = g.boundingBox;
    const size = bb.getSize(new THREE.Vector3());
    if (Math.max(size.x, size.y, size.z) < this.minHit) return;
    const axis = size.x >= size.y && size.x >= size.z ? 'x' : size.z >= size.y ? 'z' : 'y';
    const length = size[axis];
    const count = slices ?? Math.max(1, Math.min(10, Math.round(length / this.sliceLength)));
    if (count <= 1) {
      this.pushHit(bb.clone().expandByScalar(this.pad));
      return;
    }
    const bins = Array.from({ length: count }, () => new THREE.Box3());
    const pos = g.attributes.position;
    const tri = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const tb = new THREE.Box3();
    const step = length / count;
    for (let i = 0; i < pos.count; i += 3) {
      for (let k = 0; k < 3; k++) tri[k].fromBufferAttribute(pos, i + k);
      tb.setFromPoints(tri);
      const lo = Math.max(0, Math.floor((tb.min[axis] - bb.min[axis]) / step));
      const hi = Math.min(count - 1, Math.floor((tb.max[axis] - bb.min[axis]) / step - 1e-6));
      for (let b = lo; b <= hi; b++) {
        const clip = tb.clone();
        clip.min[axis] = Math.max(clip.min[axis], bb.min[axis] + b * step);
        clip.max[axis] = Math.min(clip.max[axis], bb.min[axis] + (b + 1) * step);
        bins[b].union(clip);
      }
    }
    for (const b of bins) if (!b.isEmpty()) this.pushHit(b.expandByScalar(this.pad));
  }

  pushHit(b) {
    b.group = this.group;
    this.hitBoxes.push(b);
  }

  marker(name, position) {
    const p = new THREE.Vector3(...position).applyMatrix4(this.frame);
    this.markers.push({ name, group: this.group, position: p.toArray().map((v) => +v.toFixed(4)) });
  }

  scatter(material, geometry, count, place) {
    const m = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const matrices = [];
    for (let i = 0; i < count; i++) {
      p.set(0, 0, 0);
      q.identity();
      s.set(1, 1, 1);
      if (place(p, q, s, i) === false) continue;
      m.compose(p, q, s).premultiply(this.frame);
      matrices.push(m.clone());
    }
    this.instances.push({ material, geometry, matrices });
  }

  node(name, object) {
    this.nodes.push({ name, object });
  }

  build(materials, name = 'model', keep = null) {
    const root = new THREE.Group();
    root.name = name;
    let tris = 0;
    const counts = {};
    const single = Object.keys(this.parts).length === 1 && !keep;
    this.holders = {};
    for (const [group, parts] of Object.entries(this.parts)) {
      if (keep && !keep(group)) continue;
      const holder = single ? root : new THREE.Group();
      if (!single) {
        holder.name = `part-${group}`;
        root.add(holder);
      }
      this.holders[group] = holder;
      for (const [key, list] of Object.entries(parts)) {
        let merged = mergeGeometries(list, false);
        merged = mergeVertices(merged, 1e-4);
        merged.normalizeNormals();
        tris += merged.index.count / 3;
        counts[group] = (counts[group] || 0) + merged.index.count / 3;
        const mesh = new THREE.Mesh(merged, materials[key]);
        mesh.name = single ? key : `${group}-${key}`;
        holder.add(mesh);
      }
    }
    for (const inst of this.instances) {
      let g = inst.geometry.index ? inst.geometry : mergeVertices(inst.geometry);
      g = g.clone();
      for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
      const mesh = new THREE.InstancedMesh(g, materials[inst.material], inst.matrices.length);
      inst.matrices.forEach((mm, i) => mesh.setMatrixAt(i, mm));
      mesh.name = `${inst.material}-inst`;
      tris += (g.index ? g.index.count : g.attributes.position.count) / 3 * inst.matrices.length;
      root.add(mesh);
    }
    for (const n of this.nodes) {
      n.object.name = n.name;
      root.add(n.object);
    }
    return { root, tris, counts };
  }

  layout(extra = {}, keep = () => true) {
    const round = (v) => +v.toFixed(3);
    const marks = this.markers.filter((m) => keep(m.group));
    const at = (name) => marks.filter((m) => m.name === name).map((m) => m.position);
    return {
      muzzles: at('muzzle'),
      engines: at('engine'),
      wingtips: at('wingtip'),
      pylons: at('pylon'),
      drop: at('drop')[0] || [0, -1, -1],
      hit: this.hitBoxes.filter((b) => keep(b.group)).map((b) => [...b.min.toArray(), ...b.max.toArray()].map(round)),
      ...extra,
    };
  }

  pieces() {
    const round = (v) => +v.toFixed(3);
    const out = {};
    const slot = (group) => (out[group] ||= { hit: [] });
    for (const group of Object.keys(this.parts)) slot(group);
    for (const m of this.markers) (slot(m.group)[`${m.name}s`] ||= []).push(m.position.map(round));
    for (const b of this.hitBoxes) slot(b.group).hit.push([...b.min.toArray(), ...b.max.toArray()].map(round));
    return out;
  }
}

export function exportMaterials(spec) {
  const out = {};
  for (const [name, def] of Object.entries(spec)) {
    let m;
    if (def.emissive) {
      m = new THREE.MeshStandardMaterial({ color: '#000000', emissive: def.emissive, emissiveIntensity: def.strength ?? 4, roughness: 1, metalness: 0 });
    } else {
      m = new THREE.MeshStandardMaterial({ color: def.color, roughness: def.roughness ?? 0.5, metalness: def.metalness ?? 0.5 });
    }
    m.name = name;
    out[name] = m;
  }
  return out;
}
