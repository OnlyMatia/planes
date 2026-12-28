import * as THREE from 'three';
import { env } from './environment.js';
import { field, place, worldYaw } from './infantry.js';
import { CLOUD, MINE, mines, sizeOf, smokes } from './infantryGear.js';
import { kit } from './infantryPlayer.js';
import { tags } from './infantryTags.js';
import { FLASH, PUFF, SPARK } from './particles.js';
import { block, builder, finish, METAL, PLASTER } from './propKit.js';

const MOST = 60;
const MARKS = 6;
const UP = new THREE.Vector3(0, 1, 0);
const rand = (a, b) => a + Math.random() * (b - a);
const spot = new THREE.Vector3();
const turn = new THREE.Quaternion();
const one = new THREE.Vector3(1, 1, 1);
const size = new THREE.Vector3();
const matrix = new THREE.Matrix4();
const tone = new THREE.Color();
const particle = { position: new THREE.Vector3(), velocity: new THREE.Vector3(), drag: 1, gravity: 0, life: 1, size: 1, grow: 1, kind: PUFF, heat: 0, cool: 1, shade: 0.7, opacity: 0.5, delay: 0, near: 1.4 };

function mineShape() {
  const b = builder();
  const n = 7;
  const arc = 0.42;
  const at = (i, r) => {
    const a = (i / n - 0.5) * 2 * arc;
    return [Math.sin(a) * r, Math.cos(a) * r - 0.3];
  };
  const [y0, y1] = [0.075, 0.215];
  for (let i = 0; i < n; i++) {
    const [ax, az] = at(i, 0.33);
    const [cx, cz] = at(i + 1, 0.33);
    const [bx, bz] = at(i, 0.29);
    const [dx, dz] = at(i + 1, 0.29);
    b.poly([[ax, y0, az], [cx, y0, cz], [cx, y1, cz], [ax, y1, az]], i % 2 ? '#5d6b40' : '#566339', PLASTER);
    b.poly([[dx, y0, dz], [bx, y0, bz], [bx, y1, bz], [dx, y1, dz]], '#4a5632', PLASTER);
    b.poly([[ax, y1, az], [cx, y1, cz], [dx, y1, dz], [bx, y1, bz]], '#66754a', PLASTER);
  }
  for (const i of [0, n]) {
    const [ax, az] = at(i, 0.33);
    const [bx, bz] = at(i, 0.29);
    const face = [[ax, y0, az], [ax, y1, az], [bx, y1, bz], [bx, y0, bz]];
    b.poly(i ? face.reverse() : face, '#4a5632', PLASTER);
  }
  for (const s of [-1, 1]) {
    b.bar([s * 0.085, y0 + 0.01, 0.01], [s * 0.12, 0, 0.075], 0.012, 0.012, '#2d3230', METAL);
    b.bar([s * 0.085, y0 + 0.01, 0.01], [s * 0.12, 0, -0.055], 0.012, 0.012, '#2d3230', METAL);
  }
  b.box(0.05, 0.026, 0.03, 0, y1 + 0.012, 0.01, '#23282a', METAL);
  return finish([...b.parts(), block(0.02, 0.03, 0.02, 0.055, y1 + 0.014, 0.01, '#8d9390', METAL)]);
}

export class GearScene {
  constructor(material) {
    this.group = new THREE.Group();
    this.mines = new THREE.InstancedMesh(mineShape(), material, MOST);
    this.lampPaint = new THREE.MeshBasicMaterial({ toneMapped: false });
    this.lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.013, 8, 6), this.lampPaint, MOST);
    this.edge = new THREE.RingGeometry(0.94, 1, 40, 1, Math.PI / 2 - 1.37, 2.74).rotateX(-Math.PI / 2).rotateY(Math.PI);
    this.reach = new THREE.Mesh(this.edge, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, depthWrite: false, depthTest: false, side: THREE.DoubleSide, fog: false, toneMapped: false }));
    this.reach.renderOrder = 42;
    this.reach.visible = false;
    for (const m of [this.mines, this.lamps]) {
      m.count = 0;
      m.frustumCulled = false;
      m.setColorAt(0, tone.set('#ffffff'));
    }
    this.mines.castShadow = true;
    this.markRing = new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2);
    this.markPaint = new THREE.MeshBasicMaterial({ color: '#58d8ff', transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
    this.marks = Array.from({ length: MARKS }, () => {
      const m = new THREE.Mesh(this.markRing, this.markPaint);
      m.visible = false;
      m.renderOrder = 41;
      this.group.add(m);
      return m;
    });
    this.light = new THREE.PointLight('#fff3dc', 0, 60, 1.2);
    this.group.add(this.mines, this.lamps, this.reach, this.light);
  }

  put(n, u, y, v, yaw, color, lamp) {
    place(u, y, v, spot);
    turn.setFromAxisAngle(UP, worldYaw(yaw));
    this.mines.setMatrixAt(n, matrix.compose(spot, turn, one));
    this.mines.setColorAt(n, tone.set(color));
    spot.y += 0.244;
    this.lamps.setMatrixAt(n, matrix.compose(spot, turn, size.setScalar(lamp ? 1 : 0.001)));
  }

  update(dt, pool) {
    const t = field.time;
    const { me } = field;
    let n = 0;
    for (const m of mines.list) {
      if (n >= MOST - 1) break;
      const left = m.until - t;
      const beat = left < 8 ? 0.36 : 1.4;
      this.put(n, m.u, m.y - Math.max(0, 1 - left) * 0.3, m.v, m.yaw, '#ffffff', t < m.at + MINE.arm || t % beat < beat * 0.5);
      this.lamps.setColorAt(n++, m.team === me.team ? tone.setRGB(0.2, 0.8, 2.4) : tone.setRGB(2.6, 0.15, 0.1));
    }
    const own = tags.list.filter((q) => q.team === me.team);
    this.markPaint.color.setRGB(0.3, 1.05, 1.35).multiplyScalar(1 - 0.6 * env.night);
    this.marks.forEach((m, i) => {
      const q = own[i];
      m.visible = !!q;
      if (!q) return;
      place(q.u, q.y + 0.12, q.v, m.position);
      m.scale.setScalar(1.1 + 0.18 * Math.sin(t * 4) + Math.max(0, 0.7 - (t - q.at)) * 4);
    });
    const plan = kit.spot;
    this.reach.visible = !!plan;
    if (plan) {
      const good = plan.ok ? '#8dffa6' : '#ff6a55';
      this.put(n, plan.u, plan.y, plan.v, plan.yaw, good, true);
      this.lamps.setColorAt(n++, tone.set(good));
      place(plan.u, plan.y + 0.06, plan.v, this.reach.position);
      this.reach.rotation.y = worldYaw(plan.yaw);
      this.reach.scale.setScalar(MINE.reach);
      this.reach.material.color.set(good).multiplyScalar(1 - 0.6 * env.night);
    }
    for (const m of [this.mines, this.lamps]) {
      m.count = n;
      if (!n) continue;
      m.instanceMatrix.needsUpdate = true;
      m.instanceColor.needsUpdate = true;
    }
    if (dt > 0) for (const c of smokes.list) this.smoke(c, pool, t, me);
    this.light.intensity *= Math.exp(-dt * 9);
    for (const b of field.fx.bangs) this.bang(b, pool);
    field.fx.bangs.length = 0;
  }

  smoke(c, pool, t, me) {
    if (c.puffAt > t + 1) c.puffAt = 0;
    if (t < c.puffAt || t > c.until - 1.4) return;
    const young = t - c.at < 1.6;
    const far = Math.hypot(c.u - me.u, c.v - me.v);
    c.puffAt = t + (young ? 0.045 : far > 90 ? 0.2 : 0.085);
    const r = Math.max(0.5, sizeOf(c)) * 0.72;
    const a = rand(0, 6.283);
    const k = Math.sqrt(Math.random()) * r;
    place(c.u + Math.cos(a) * k, c.y + rand(0.2, young ? 1 : 2.7) * (r / (CLOUD.radius * 0.72)), c.v + Math.sin(a) * k, particle.position);
    particle.velocity.set(rand(-0.5, 0.5), rand(0.05, 0.4), rand(-0.5, 0.5)).multiplyScalar(young ? 2.4 : 0.7);
    const life = Math.min(rand(3, 4.4), Math.max(1, c.until - t));
    pool.emit(Object.assign(particle, { kind: PUFF, drag: 0.7, gravity: 0.02, life, size: young ? 0.7 : 1.3, grow: rand(1.5, 2.3), heat: 0, cool: 1, shade: rand(0.7, 0.86), opacity: 0.74, delay: 0, near: 1.3 }));
  }

  bang(b, pool) {
    place(b.u, b.y + 0.4, b.v, particle.position);
    this.light.position.copy(particle.position);
    this.light.intensity = 90;
    particle.velocity.set(0, 0, 0);
    pool.emit(Object.assign(particle, { kind: FLASH, drag: 0, gravity: 0, life: 0.13, size: 1.6, grow: 3.4, heat: 14, cool: 9, opacity: 1, near: 0.4 }));
    for (let i = 0; i < 18; i++) {
      particle.velocity.randomDirection().multiplyScalar(rand(3, 11));
      pool.emit(Object.assign(particle, { kind: SPARK, drag: 2.2, gravity: -9, life: rand(0.2, 0.6), size: 0.02, grow: 0.02, heat: 1.8, cool: 3, near: 0.4 }));
    }
    for (let i = 0; i < 6; i++) {
      particle.velocity.randomDirection().multiplyScalar(rand(0.4, 1.4));
      pool.emit(Object.assign(particle, { kind: PUFF, drag: 1.6, gravity: 0.3, life: rand(0.8, 1.8), size: 0.3, grow: rand(0.8, 1.5), heat: 0, cool: 1, shade: 0.72, opacity: 0.4, near: 0.9 }));
    }
  }

  dispose() {
    for (const m of [this.mines, this.lamps]) {
      m.geometry.dispose();
      m.dispose();
    }
    this.edge.dispose();
    this.markRing.dispose();
    this.markPaint.dispose();
    this.reach.material.dispose();
    this.lampPaint.dispose();
  }
}
