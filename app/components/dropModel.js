import * as THREE from 'three';
import { env } from './environment.js';
import { FALLING, HANGING, PLANE, RING, drop, planeAt } from './infantryDrop.js';
import { field, MAX_SOLDIERS, place, worldYaw } from './infantry.js';
import { groundAt } from './infantryNav.js';
import { SITE, toWorld } from './infantrySite.js';
import { builder, CLOTH, finish, GLASS, METAL, RUST } from './propKit.js';

const UP = new THREE.Vector3(0, 1, 0);
const TAU = Math.PI * 2;
const SKIN = '#66727a';
const BELLY = '#9aa4aa';
const DOOR = { z0: -0.95, z1: 1.25, y0: 0, y1: 2.02 };
const TONES = ['#2f86df', '#d8452f'];
const FOLD = 1.5;
const spot = new THREE.Vector3();
const size = new THREE.Vector3();
const turn = new THREE.Quaternion();
const lean = new THREE.Quaternion();
const matrix = new THREE.Matrix4();
const tone = new THREE.Color();
const euler = new THREE.Euler(0, 0, 0, 'YXZ');
const flight = { u: 0, v: 0, y: 0, along: 0 };

const STATIONS = [
  [-10.2, 0.16, 0.34, 2.35], [-9, 0.5, 0.66, 2.02], [-7.4, 1.02, 1.05, 1.6], [-5.8, 1.42, 1.38, 1.27], [-4.6, 1.55, 1.5, 1.15], [-2.6, 1.55, 1.5, 1.15], [DOOR.z0, 1.55, 1.5, 1.15], [DOOR.z1, 1.55, 1.5, 1.15],
  [3, 1.55, 1.5, 1.15], [4.6, 1.53, 1.48, 1.14], [5.5, 1.42, 1.36, 1.05], [6.4, 1.18, 1.1, 0.9], [7.2, 0.78, 0.74, 0.72], [7.7, 0.34, 0.34, 0.62], [7.85, 0.02, 0.02, 0.6],
];
const ROUND = 2.7;

const slant = (y) => Math.asin(Math.sign(y - 1.15) * (Math.abs(y - 1.15) / 1.5) ** (ROUND / 2));

function angles() {
  const list = [slant(DOOR.y0), slant(DOOR.y1)];
  for (let i = 0; i < 34; i++) {
    const a = -Math.PI / 2 + (i / 34) * TAU;
    if (list.slice(0, 2).every((b) => Math.abs(a - b) > 0.07)) list.push(a);
  }
  return list.sort((a, b) => a - b);
}

function hull(b, inset, out) {
  const ring = angles();
  const from = slant(DOOR.y0);
  const to = slant(DOOR.y1);
  const point = ([z, a, h, cy], t) => {
    const c = Math.cos(t);
    const s = Math.sin(t);
    return [Math.sign(c) * Math.abs(c) ** (2 / ROUND) * Math.max(0.01, a - inset), cy + Math.sign(s) * Math.abs(s) ** (2 / ROUND) * Math.max(0.01, h - inset), z];
  };
  const list = out ? STATIONS : STATIONS.slice(4, 10);
  for (let k = 0; k < list.length - 1; k++) {
    const p = list[k];
    const q = list[k + 1];
    const doorway = p[0] >= DOOR.z0 - 0.01 && q[0] <= DOOR.z1 + 0.01;
    for (let i = 0; i < ring.length; i++) {
      const t0 = ring[i];
      const t1 = i === ring.length - 1 ? ring[0] + TAU : ring[i + 1];
      const mid = (t0 + t1) / 2;
      if (doorway && mid > from && mid < to) continue;
      const quad = [point(p, t0), point(p, t1), point(q, t1), point(q, t0)];
      const high = Math.sin(mid);
      const pane = out && p[0] >= 4.55 && q[0] <= 6.45 && high > 0.2 && high < 0.82;
      const hex = out ? (pane ? '#20303a' : high < -0.45 ? BELLY : SKIN) : k % 2 ? '#c9c5b6' : '#d6d2c4';
      b.poly(out ? quad.reverse() : quad, hex, pane ? GLASS : METAL);
    }
  }
}

function foil(b, { x0, x1, z0, z1, y0, y1, chord0, chord1, thick, hex }) {
  const side = Math.sign(x1 - x0);
  const slice = (x, z, y, c, t) => [[x, y, z], [x, y + t * 0.75, z - c * 0.12], [x, y + t, z - c * 0.35], [x, y + t * 0.5, z - c * 0.72], [x, y + 0.01, z - c], [x, y - t * 0.3, z - c * 0.5], [x, y - t * 0.35, z - c * 0.16]];
  const a = slice(x0, z0, y0, chord0, thick);
  const c = slice(x1, z1, y1, chord1, thick * 0.6);
  for (let i = 0; i < a.length; i++) {
    const j = (i + 1) % a.length;
    const quad = [a[i], a[j], c[j], c[i]];
    b.poly(side > 0 ? quad : quad.reverse(), hex, METAL, i > 3 ? 0.8 : 1);
  }
  b.poly(side > 0 ? c.slice().reverse() : c, hex, METAL, 0.9);
}

export function planeShape() {
  const b = builder();
  hull(b, 0, true);
  hull(b, 0.09, false);
  const { z0, z1, y0, y1 } = DOOR;
  b.box(0.2, 0.07, z1 - z0 + 0.14, 1.46, y1 + 0.03, (z0 + z1) / 2, '#d7a92c', METAL);
  for (const z of [z0 - 0.03, z1 + 0.03]) b.box(0.2, y1 - y0, 0.07, 1.49, (y0 + y1) / 2, z, '#d7a92c', METAL);
  b.box(3, 0.08, 9.2, 0, -0.04, 0, '#8d8a7e', METAL);
  for (let i = 0; i < 9; i++) b.box(2.9, 0.012, 0.05, 0, 0.006, -4.3 + i, '#5c5a52', METAL);
  for (const [z, face] of [[4.5, -1], [-4.6, 1]]) {
    b.box(2.9, 2.75, 0.05, 0, 1.2, z, '#c9c5b6', METAL);
    b.box(0.8, 1.7, 0.05, 0, 0.88, z + face * 0.03, '#a39f90', METAL);
  }
  for (const z of [-3.6, -2.6, -1.4, 1.7, 2.7, 3.7]) for (const s of [-1, 1]) b.bar([s * 1.4, 0.35, z], [s * 1.12, 2.28, z], 0.05, 0.07, '#b3af9f', METAL);
  for (const [x, a, c] of [[-1.12, -4.2, 4.1], [1.12, -4.2, -1.25], [1.12, 1.5, 4.1]]) {
    b.box(0.5, 0.05, c - a, x, 0.46, (a + c) / 2, '#a8432f', CLOTH);
    b.box(0.05, 0.62, c - a, x + Math.sign(x) * 0.24, 0.86, (a + c) / 2, '#c4553c', CLOTH);
    for (let z = a + 0.2; z < c; z += 1.1) b.box(0.05, 0.44, 0.05, x - Math.sign(x) * 0.18, 0.22, z, '#3a403c', METAL);
  }
  b.bar([0.62, 2.14, -4.3], [0.62, 2.14, 4.2], 0.02, 0.02, '#cfd4d1', METAL);
  for (let i = 0; i < 5; i++) b.bar([0.62, 2.14, -3.4 + i * 0.5], [0.66, 1.6, -3.4 + i * 0.52], 0.035, 0.012, '#e0b43c', CLOTH);
  for (const s of [-1, 1]) {
    foil(b, { x0: s * 0.6, x1: s * 13.2, z0: 3.1, z1: 2.3, y0: 2.62, y1: 3.05, chord0: 3, chord1: 1.5, thick: 0.42, hex: SKIN });
    foil(b, { x0: s * 0.2, x1: s * 4.8, z0: -8.1, z1: -8.7, y0: 2.5, y1: 2.6, chord0: 1.9, chord1: 1.1, thick: 0.2, hex: SKIN });
    b.box(1, 0.012, 1.2, s * 12, 3.2, 1.7, '#d7a92c', METAL, { roll: s * 0.03 });
    const n = 14;
    const rows = [[4.5, 0.34], [4.3, 0.52], [3.4, 0.6], [1.6, 0.56], [0.2, 0.36], [-0.6, 0.1]];
    for (let k = 0; k < rows.length - 1; k++) {
      for (let i = 0; i < n; i++) {
        const p = (r, z, a) => [s * 4.7 + Math.cos(a) * r, 2.35 + Math.sin(a) * r * 1.08, z];
        const [a0, a1] = [(i / n) * TAU, ((i + 1) / n) * TAU];
        b.poly([p(rows[k][1], rows[k][0], a0), p(rows[k][1], rows[k][0], a1), p(rows[k + 1][1], rows[k + 1][0], a1), p(rows[k + 1][1], rows[k + 1][0], a0)].reverse(), k === 0 ? '#2b3034' : SKIN, METAL);
      }
    }
    b.box(0.7, 0.62, 2.6, s * 1.75, -0.12, -0.4, BELLY, METAL, { taper: 0.8 });
  }
  b.at(0, 0, 0, 0, () => {
    const fin = [[-7.2, 2.7], [-8.9, 5.7], [-10.1, 5.7], [-10, 2.5]];
    const side = (x) => fin.map(([z, y]) => [x * (y > 4 ? 0.4 : 1), y, z]);
    b.poly(side(0.14).reverse(), SKIN, METAL);
    b.poly(side(-0.14), SKIN, METAL);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const r = side(0.14);
      const l = side(-0.14);
      b.poly([r[i], r[j], l[j], l[i]], SKIN, METAL, 0.9);
    }
  });
  return finish(b.parts());
}

function propShape() {
  const b = builder();
  for (let i = 0; i < 4; i++) b.at(0, 0, 0, 0, () => {
    b.box(0.2, 1.62, 0.05, 0, 0.98, 0, '#23272a', METAL, { turn: 0.5 });
    b.box(0.2, 0.2, 0.052, 0, 1.88, 0, '#e3b62f', METAL, { turn: 0.5 });
  }, 0, (i / 4) * TAU);
  b.box(0.36, 0.36, 0.46, 0, 0, 0.16, '#3b4247', METAL, { taper: 0.6 });
  return finish(b.parts());
}

export function canopyShape() {
  const b = builder();
  const cells = 9;
  const deep = 2.7;
  const top = 6.9;
  const radius = 5.4;
  const spread = 0.86;
  const at = (i, z, lift) => {
    const a = (i / cells - 0.5) * 2 * spread;
    return [Math.sin(a) * (radius + lift), top - radius + Math.cos(a) * (radius + lift), z];
  };
  for (let i = 0; i < cells; i++) {
    const hex = i === 4 ? '#f3f3ef' : i % 2 ? '#e9ecee' : '#ffffff';
    const row = [[1.35, 0.06], [1.2, 0.34], [0.55, 0.42], [-0.4, 0.3], [-1.35, 0.03]];
    for (let k = 0; k < row.length - 1; k++) {
      const [zk, h] = row[k];
      const [zn, g] = row[k + 1];
      for (const half of [0, 1]) {
        const swell = half ? [0.07, 0] : [0, 0.07];
        const [p, q] = [i + half * 0.5, i + half * 0.5 + 0.5];
        b.poly([at(p, zk, h + swell[0]), at(p, zn, g + swell[0]), at(q, zn, g + swell[1]), at(q, zk, h + swell[1])], hex, CLOTH, k === 0 ? 0.8 : 1);
      }
    }
    b.poly([at(i, deep / 2, 0), at(i + 1, deep / 2, 0), at(i + 1, -deep / 2, 0), at(i, -deep / 2, 0)], hex, CLOTH, 0.72);
    b.poly([at(i, deep / 2, 0.04), at(i + 1, deep / 2, 0.04), at(i + 1, deep / 2, 0), at(i, deep / 2, 0)].reverse(), '#3c4046', CLOTH);
  }
  for (const i of [0, 1.5, 3, 6, 7.5, 9]) {
    const s = i < 4.5 ? -1 : 1;
    for (const z of [1.15, -0.95]) b.bar([s * 0.24, 1.5, 0.02], at(i, z, 0), 0.014, 0.014, '#e8e6dc', CLOTH, { skip: 'fk' });
  }
  for (const s of [-1, 1]) b.bar([s * 0.2, 1.3, 0], [s * 0.26, 1.75, 0.02], 0.045, 0.02, '#30343a', CLOTH);
  return finish(b.parts());
}

const RINGS = 96;

function ringShape(u, v, radius, wide, lift) {
  const position = [];
  const index = [];
  for (let i = 0; i <= RINGS; i++) {
    const a = (i / RINGS) * TAU;
    for (const r of [radius - wide / 2, radius + wide / 2]) {
      const x = u + Math.cos(a) * r;
      const z = v + Math.sin(a) * r;
      toWorld(x, z, spot);
      position.push(spot.x - SITE.x, groundAt(x, z) + lift, spot.z - SITE.z);
    }
    if (i < RINGS) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  return g;
}

function wallShape(u, v, radius, high) {
  const position = [];
  const color = [];
  const index = [];
  const rows = [0, 0.18, 0.5, 1];
  for (let i = 0; i <= RINGS; i++) {
    const a = (i / RINGS) * TAU;
    const x = u + Math.cos(a) * radius;
    const z = v + Math.sin(a) * radius;
    toWorld(x, z, spot);
    const y = groundAt(x, z);
    for (const k of rows) {
      position.push(spot.x - SITE.x, y - 0.3 + k * high, spot.z - SITE.z);
      color.push(1, 1, 1, (1 - k) ** 1.8);
    }
    if (i === RINGS) continue;
    for (let k = 0; k < rows.length - 1; k++) {
      const p = i * rows.length + k;
      index.push(p, p + 1, p + rows.length, p + 1, p + rows.length + 1, p + rows.length);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(color, 4));
  g.setIndex(index);
  return g;
}

export class DropScene {
  constructor(material) {
    this.group = new THREE.Group();
    this.plane = new THREE.Group();
    const body = new THREE.Mesh(planeShape(), material);
    body.castShadow = true;
    body.receiveShadow = true;
    const blades = propShape();
    this.blades = [-1, 1].map((s) => {
      const m = new THREE.Mesh(blades, material);
      m.position.set(s * 4.7, 2.35, 4.62);
      return m;
    });
    this.lampPaint = new THREE.MeshBasicMaterial({ color: '#34ff6a' });
    this.lamp = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), this.lampPaint);
    this.lamp.position.set(1.36, 1.75, DOOR.z1 + 0.2);
    this.plane.add(body, ...this.blades, this.lamp);
    this.plane.visible = false;
    this.cloth = material.clone();
    this.cloth.onBeforeCompile = material.onBeforeCompile;
    this.cloth.customProgramCacheKey = material.customProgramCacheKey;
    this.cloth.side = THREE.DoubleSide;
    this.canopies = new THREE.InstancedMesh(canopyShape(), this.cloth, MAX_SOLDIERS);
    this.canopies.frustumCulled = false;
    this.canopies.castShadow = true;
    this.canopies.count = 0;
    this.canopies.setColorAt(0, tone.set('#ffffff'));
    this.open = new Float32Array(MAX_SOLDIERS);
    this.fold = Array.from({ length: MAX_SOLDIERS }, () => ({ at: -1, u: 0, y: 0, v: 0, yaw: 0 }));
    this.paint = new THREE.MeshBasicMaterial({ color: '#ffb733', transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.glow = new THREE.MeshBasicMaterial({ color: '#ffb733', transparent: true, opacity: 0.3, vertexColors: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false });
    this.zone = new THREE.Group();
    this.zone.position.set(SITE.x, 0, SITE.z);
    this.zoneKey = '';
    this.group.add(this.plane, this.canopies, this.zone);
  }

  mark(on) {
    this.zone.visible = on;
    if (!on) return;
    const key = `${drop.tu}:${drop.tv}`;
    if (key !== this.zoneKey) {
      this.zoneKey = key;
      this.clearZone();
      this.zone.add(new THREE.Mesh(ringShape(drop.tu, drop.tv, RING, 1.1, 0.22), this.paint), new THREE.Mesh(ringShape(drop.tu, drop.tv, 2.2, 0.8, 0.22), this.paint), new THREE.Mesh(wallShape(drop.tu, drop.tv, RING, 34), this.glow));
      for (const m of this.zone.children) {
        m.frustumCulled = false;
        m.renderOrder = 30;
      }
    }
    const shade = 1 - 0.62 * env.night;
    this.paint.color.setRGB(1.25 * shade, 0.72 * shade, 0.12 * shade);
    this.glow.color.copy(this.paint.color);
    this.glow.opacity = 0.34 + 0.1 * Math.sin(field.time * 3);
  }

  clearZone() {
    for (const m of [...this.zone.children]) {
      m.geometry.dispose();
      this.zone.remove(m);
    }
  }

  update(dt) {
    const { me } = field;
    const t = field.time;
    this.mark(me.alive && !!me.air && !!drop.stage);
    const p = drop.plane;
    const along = p ? planeAt(p, flight).along : Infinity;
    this.plane.visible = !!p && along < PLANE.gone && t >= p.at;
    if (this.plane.visible) {
      place(flight.u, flight.y, flight.v, this.plane.position);
      const sway = drop.stage === 'plane' ? 0 : 1;
      euler.set(-Math.min(0.12, Math.max(0, along - PLANE.late) * 0.0006) * sway, worldYaw(Math.atan2(p.du, p.dv)), 0);
      this.plane.quaternion.setFromEuler(euler);
      this.blades.forEach((m, i) => {
        m.rotation.z = t * 47 + i;
      });
      this.lampPaint.color.set(along > -170 ? '#34ff6a' : '#ff3a24');
    }
    let n = 0;
    for (const s of field.soldiers) {
      const f = this.fold[s.id];
      if (s.alive && s.air === HANGING) {
        this.open[s.id] = Math.min(1, this.open[s.id] + dt / 0.9);
        const k = s === me ? drop.open : this.open[s.id];
        const puff = k < 1 ? k * k * (3 - 2 * k) : 1;
        const wave = Math.sin(t * 1.3 + s.id) * 0.05;
        Object.assign(f, { at: t, u: s.u, y: s.y, v: s.v, yaw: s.yaw });
        place(s.u, s.y, s.v, spot);
        turn.setFromAxisAngle(UP, worldYaw(s.yaw));
        lean.setFromEuler(euler.set(0.06 + Math.sin(t * 0.9 + s.id * 2) * 0.03, 0, wave));
        size.set(0.12 + 0.88 * puff, 0.75 + 0.25 * puff, 0.2 + 0.8 * puff);
        this.canopies.setMatrixAt(n, matrix.compose(spot, turn.multiply(lean), size));
        this.canopies.setColorAt(n++, tone.set(TONES[s.team]));
        continue;
      }
      this.open[s.id] = 0;
      if (s.air === FALLING) f.at = -1;
      const age = t - f.at;
      if (f.at < 0 || age > FOLD || age < 0) continue;
      const k = age / FOLD;
      const back = 2 + 4.5 * k;
      place(f.u - Math.sin(f.yaw) * back * k, f.y + 0.05 - 1.2 * k, f.v - Math.cos(f.yaw) * back * k, spot);
      turn.setFromAxisAngle(UP, worldYaw(f.yaw));
      lean.setFromEuler(euler.set(-1.35 * Math.min(1, k * 1.5), 0, 0));
      size.set(1 - 0.35 * k, 1 - 0.3 * k, Math.max(0.05, 1 - 0.95 * k));
      this.canopies.setMatrixAt(n, matrix.compose(spot, turn.multiply(lean), size));
      this.canopies.setColorAt(n++, tone.set(TONES[s.team]));
    }
    this.canopies.count = n;
    if (!n) return;
    this.canopies.instanceMatrix.needsUpdate = true;
    this.canopies.instanceColor.needsUpdate = true;
  }

  dispose() {
    this.clearZone();
    for (const m of [this.plane.children[0], this.blades[0], this.lamp, this.canopies]) m.geometry.dispose();
    this.canopies.dispose();
    for (const m of [this.cloth, this.paint, this.glow, this.lampPaint]) m.dispose();
  }
}
