import * as THREE from 'three';
import { env } from './environment.js';
import { field } from './infantry.js';
import { blaze } from './infantryFire.js';
import { floorAt, groundAt, outsideOf } from './infantryNav.js';
import { HOLES, nature } from './infantryNature.js';
import { SITE, toWorld } from './infantrySite.js';
import { PUFF, SPARK } from './particles.js';
import { playBurn, playCollapse, playCrack, playGlass, playTreeFall } from './sfxInfantry.js';

const rand = (a, b) => a + Math.random() * (b - a);
const KINDS = {
  leaf: { cap: 320, size: [0.05, 0.11], life: [2.4, 5], drag: 2.6, fall: 2.2, speed: 3.2, tones: ['#4d5b22', '#5f6d2a', '#7c7a2c', '#3d4a1c', '#8a6a28'] },
  wood: { cap: 200, size: [0.03, 0.12], life: [1.6, 3.4], drag: 0.5, fall: 11, speed: 5.6, tones: ['#b18b58', '#8d6b42', '#5a452f', '#c4a06a'] },
  dirt: { cap: 260, size: [0.03, 0.11], life: [1.2, 2.6], drag: 0.4, fall: 12, speed: 5.4, tones: ['#3b2b1d', '#4c3825', '#2e2218', '#5a4530'] },
  plank: { cap: 170, size: [0.16, 0.42], life: [2.2, 4.4], drag: 0.35, fall: 11, speed: 5.4, tones: ['#8a6d48', '#6f5538', '#a58458', '#564430'] },
  brick: { cap: 300, size: [0.1, 0.42], life: [2.4, 5], drag: 0.25, fall: 12, speed: 5, tones: ['#8f887b', '#a08a72', '#7d5a48', '#6c675e', '#b1a894'] },
  sheet: { cap: 130, size: [0.14, 0.46], life: [2.2, 4.4], drag: 0.6, fall: 10.5, speed: 5.8, tones: ['#5d615c', '#75543f', '#474b4d', '#8b8f8a'] },
  glass: { cap: 520, size: [0.05, 0.17], life: [5, 9], drag: 0.25, fall: 10.5, speed: 3.6, tones: ['#c6d8de', '#dfeaee', '#a3b8c0'] },
  chip: { cap: 180, size: [0.03, 0.12], life: [1.4, 3], drag: 0.4, fall: 12, speed: 5.2, tones: ['#8b867c', '#6e6a62', '#a09a8c', '#565450'] },
};
const spot = { x: 0, z: 0 };
const at = { u: 0, y: 0, v: 0 };
const matrix = new THREE.Matrix4();
const turn = new THREE.Quaternion();
const euler = new THREE.Euler();
const size = new THREE.Vector3();
const color = new THREE.Color();
const particle = { position: new THREE.Vector3(), velocity: new THREE.Vector3(), drag: 2, gravity: 0, life: 1, size: 0.1, grow: 0.5, kind: PUFF, heat: 0, cool: 1, shade: 0.4, opacity: 0.6, delay: 0, near: 0.6 };

function shapeOf(kind) {
  if (kind === 'leaf') {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -1, 0.42, 0.12, 0, -0.42, 0.12, 0, 0, 0, 1], 3));
    g.setIndex([0, 2, 1, 1, 2, 3]);
    g.computeVertexNormals();
    return g;
  }
  if (kind === 'wood') return new THREE.BoxGeometry(0.34, 0.26, 2.4);
  if (kind === 'plank') return new THREE.BoxGeometry(0.4, 0.14, 3);
  if (kind === 'glass') {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.9, -0.5, 0, 0.8, -0.75, 0, 0.35, 0.95, 0, -0.55, 0.6, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.computeVertexNormals();
    return g;
  }
  if (kind === 'sheet') return new THREE.BoxGeometry(1.5, 0.07, 1.1);
  if (kind === 'dirt') return new THREE.IcosahedronGeometry(0.8, 0);
  return new THREE.BoxGeometry(1.3, 0.8, 1);
}

function holeShape() {
  const position = [0, 0, -0.004];
  const tone = [0.012, 0.009, 0.006];
  const index = [];
  const rings = [[0.011, -0.002, [0.03, 0.02, 0.012]], [0.024, 0.006, [0.5, 0.34, 0.17]], [0.036, 0.003, [0.36, 0.24, 0.12]], [0.047, -0.004, [0.14, 0.1, 0.06]]];
  const n = 9;
  rings.forEach(([radius, z, c], k) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const r = radius * (1 + 0.24 * Math.sin(a * 3 + k * 1.7) + 0.16 * Math.cos(a * 5 + k));
      position.push(Math.cos(a) * r, Math.sin(a) * r * 1.35, z);
      tone.push(...c);
      const here = 1 + k * n + i;
      const next = 1 + k * n + ((i + 1) % n);
      if (k === 0) index.push(0, here, next);
      else index.push(here - n, here, next, here - n, next, next - n);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(tone, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

export class NatureEffects {
  constructor() {
    this.group = new THREE.Group();
    this.group.position.set(SITE.x, 0, SITE.z);
    this.material = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
    this.clear = new THREE.MeshStandardMaterial({ roughness: 0.08, metalness: 0, side: THREE.DoubleSide, transparent: true, opacity: 0.5, depthWrite: false, envMapIntensity: 1.6 });
    this.pools = {};
    for (const [kind, def] of Object.entries(KINDS)) {
      const mesh = new THREE.InstancedMesh(shapeOf(kind), kind === 'glass' ? this.clear : this.material, def.cap);
      for (let i = 0; i < def.cap; i++) mesh.setColorAt(i, color.set(def.tones[i % def.tones.length]));
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(mesh);
      this.pools[kind] = { def, mesh, list: [] };
    }
    this.holeMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.holes = new THREE.InstancedMesh(holeShape(), this.holeMaterial, HOLES);
    this.holes.count = 0;
    this.holes.frustumCulled = false;
    this.holes.position.set(0, SITE.y, 0);
    this.group.add(this.holes);
    this.light = new THREE.PointLight('#ff8a3c', 0, 22, 1.7);
    this.group.add(this.light);
    this.marked = -1;
    this.fireAt = 0;
  }

  throwOut(d) {
    const kind = this.pools[d.kind] ? d.kind : d.kind === 'cloth' ? 'leaf' : 'chip';
    const { def, list } = this.pools[kind];
    toWorld(d.u, d.v, spot);
    const x = spot.x - SITE.x;
    const z = spot.z - SITE.z;
    toWorld(d.u + d.nu, d.v + d.nv, spot);
    let nx = spot.x - SITE.x - x;
    let nz = spot.z - SITE.z - z;
    const l = Math.hypot(nx, nz) || 1;
    nx /= l;
    nz /= l;
    const lean = d.nu || d.nv ? 0.75 : 0;
    const floor = groundAt(d.u, d.v);
    const spread = kind === 'leaf' ? 0.9 * d.power : 0.18;
    for (let i = 0; i < d.count; i++) {
      if (list.length >= def.cap) list.shift();
      const speed = def.speed * d.power * rand(0.3, 1);
      const a = rand(0, 6.28);
      const up = rand(0.15, 1);
      const flat = Math.sqrt(1 - up * up * 0.8);
      list.push({
        x: x + rand(-spread, spread), y: d.y + rand(-spread, spread) * 0.6, z: z + rand(-spread, spread),
        vx: (Math.cos(a) * flat + nx * lean) * speed, vy: up * speed * (kind === 'leaf' ? 0.7 : 1), vz: (Math.sin(a) * flat + nz * lean) * speed,
        size: rand(def.size[0], def.size[1]) * (0.7 + 0.3 * d.power), age: 0, life: rand(def.life[0], def.life[1]), floor, rest: false,
        rx: rand(0, 6.28), ry: rand(0, 6.28), rate: rand(4, 14), phase: rand(0, 6.28),
      });
    }
  }

  shatter({ p, box, du, dv }) {
    const { def, list } = this.pools.glass;
    const flat = box[5] - box[2] < box[3] - box[0];
    const w = flat ? box[3] - box[0] : box[5] - box[2];
    const h = box[4] - box[1];
    const mid = outsideOf(p, (box[0] + box[3]) / 2, (box[1] + box[4]) / 2, (box[2] + box[5]) / 2, at);
    const [mu, my, mv] = [mid.u, mid.y, mid.v];
    if (Math.hypot(mu - field.me.u, mv - field.me.v) > 110) return;
    const yaw = p.r + SITE.heading + (flat ? 0 : Math.PI / 2);
    const nu = Math.sin(p.r + (flat ? 0 : Math.PI / 2));
    const nv = Math.cos(p.r + (flat ? 0 : Math.PI / 2));
    const along = du * nu + dv * nv >= 0 ? 1 : -1;
    const floors = [1, -1].map((k) => floorAt(mu + nu * 0.7 * k * along, mv + nv * 0.7 * k * along, my - 0.4, 0.05, true));
    const count = Math.min(56, Math.max(14, Math.round(w * h * 30)));
    for (let i = 0; i < count; i++) {
      if (list.length >= def.cap) list.shift();
      const x = rand(-0.5, 0.5) * w;
      const y = rand(-0.5, 0.5) * h;
      outsideOf(p, (box[0] + box[3]) / 2 + (flat ? x : 0), (box[1] + box[4]) / 2 + y, (box[2] + box[5]) / 2 + (flat ? 0 : x), at);
      toWorld(at.u, at.v, spot);
      const [px, pz] = [spot.x - SITE.x, spot.z - SITE.z];
      const forth = Math.random() < 0.72;
      const push = (forth ? rand(0.3, 2.1) : -rand(0.2, 0.9)) * along;
      toWorld(at.u + nu, at.v + nv, spot);
      const wait = Math.random() * 0.1 + (0.5 - y / h) * 0.05;
      list.push({
        x: px, y: at.y, z: pz, vx: (spot.x - SITE.x - px) * push + rand(-0.3, 0.3), vy: rand(-0.4, 0.5), vz: (spot.z - SITE.z - pz) * push + rand(-0.3, 0.3),
        size: rand(def.size[0], def.size[1]) * (Math.random() < 0.3 ? 1.5 : 1), age: -wait, life: rand(def.life[0], def.life[1]), floor: floors[forth ? 0 : 1], rest: false,
        rx: 0, ry: yaw, rz: rand(0, 6.28), rate: rand(1.5, 8), phase: 0,
      });
    }
    toWorld(mu, mv, spot);
    playGlass(particle.position.set(spot.x, my, spot.z));
  }

  fly(dt) {
    for (const { def, mesh, list } of Object.values(this.pools)) {
      const leafy = def === KINDS.leaf;
      let n = 0;
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.age += dt;
        if (p.age > p.life) {
          list.splice(i, 1);
          continue;
        }
        if (!p.rest && p.age > 0) {
          const slow = Math.exp(-def.drag * dt);
          p.vx *= slow;
          p.vz *= slow;
          p.vy = leafy ? p.vy * slow - def.fall * dt * 1.6 : p.vy - def.fall * dt;
          if (leafy) {
            p.vx += Math.sin(p.age * 5 + p.phase) * 1.6 * dt;
            p.vz += Math.cos(p.age * 4 + p.phase) * 1.6 * dt;
          }
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.z += p.vz * dt;
          p.rx += p.rate * dt;
          p.ry += p.rate * 0.6 * dt;
          if (p.y < p.floor + 0.02) {
            p.y = p.floor + 0.02;
            if (leafy || Math.abs(p.vy) < 1.6) {
              p.rest = true;
              if (def === KINDS.glass) p.rx = Math.PI / 2;
            }
            else {
              p.vy = -p.vy * 0.3;
              p.vx *= 0.5;
              p.vz *= 0.5;
              p.rate *= 0.5;
            }
          }
        }
        euler.set(p.rx, p.ry, p.rz || 0);
        size.setScalar(p.size * Math.min(1, (p.life - p.age) * 2.5));
        mesh.setMatrixAt(n++, matrix.compose(particle.position.set(p.x, p.y, p.z), turn.setFromEuler(euler), size));
      }
      mesh.count = n;
      mesh.visible = n > 0;
      if (n) mesh.instanceMatrix.needsUpdate = true;
    }
  }

  flames(pool, f, far) {
    const t = field.time;
    const young = Math.min(1, (t - f.born) / (f.kind === 'tree' ? 5 : 0.8));
    const left = Math.min(1, (f.until - t) / (f.kind === 'tree' ? 4 : 1.6));
    const power = Math.max(0.12, young * left);
    const tree = f.kind === 'tree';
    const soft = tree && f.tree.solid?.soft;
    const high = tree ? (soft ? 1.4 : Math.min(15, f.tree.size * 0.72)) * young : 0;
    const count = (tree && !soft ? 4 : 1) * (far > 70 ? 0.5 : 1) * Math.min(1, 14 / blaze.list.length);
    for (let i = 0; i < count; i++) {
      if (count - i < 1 && Math.random() > count - i) return;
      const h = tree ? high * Math.random() ** 0.8 : 0;
      const wide = tree ? (soft ? 0.6 : 0.35 + 1.5 * (h > high * 0.35 ? 1 - h / (high * 1.25 + 0.1) : 0.12)) : 0.75 * f.size;
      const a = rand(0, 6.28);
      const r = Math.sqrt(Math.random()) * wide;
      toWorld(f.u + Math.cos(a) * r, f.v + Math.sin(a) * r, spot);
      const s = (tree ? (soft ? 0.7 : 0.75 + 0.7 * (h / 10)) : f.size) * (0.45 + 0.55 * power);
      particle.position.set(spot.x, f.y + h + rand(0, 0.2), spot.z);
      particle.velocity.set(rand(-0.4, 0.4), rand(1.6, 3.6) * s, rand(-0.4, 0.4));
      pool.emit(Object.assign(particle, { kind: PUFF, drag: 0.8, gravity: 1.4, life: rand(0.55, 1.15), size: 0.3 * s, grow: rand(0.85, 1.6) * s, heat: rand(0.62, 0.98), cool: 1.15, shade: 0.1, opacity: 0.7, delay: 0 }));
      if (Math.random() < 0.3) {
        particle.position.y += 0.9 * s;
        particle.velocity.set(rand(-0.4, 0.4), rand(1.8, 3.2), rand(-0.4, 0.4));
        pool.emit(Object.assign(particle, { kind: PUFF, drag: 0.4, gravity: 0.7, life: rand(1.8, 3.2), size: 0.5 * s, grow: rand(1.6, 2.8) * s, heat: 0, cool: 1, shade: 0.09, opacity: 0.4, delay: 0 }));
      }
      if (far < 60 && Math.random() < 0.14) {
        particle.velocity.set(rand(-1.2, 1.2), rand(2, 5), rand(-1.2, 1.2));
        pool.emit(Object.assign(particle, { kind: SPARK, drag: 0.8, gravity: 1, life: rand(0.6, 1.5), size: 0.015, grow: 0.012, heat: 1.35, cool: 1.3, shade: 1, opacity: 1, delay: 0 }));
      }
    }
  }

  stream(pool, from, way, reach, own) {
    const speed = 21;
    const life = Math.min(0.85, Math.max(0.12, reach / speed));
    for (let i = 0; i < 9; i++) {
      particle.velocity.randomDirection().multiplyScalar(rand(0.2, 1.7)).addScaledVector(way, speed * rand(0.86, 1.08));
      particle.position.copy(from).addScaledVector(particle.velocity, rand(0, 0.055)).addScaledVector(way, own ? 0.18 : 0.05);
      pool.emit(Object.assign(particle, { kind: PUFF, drag: 0.55, gravity: -0.6, life: life * rand(0.75, 1.1), size: own ? 0.03 : 0.07, grow: own ? rand(0.3, 0.68) : rand(0.42, 0.85), heat: own ? rand(0.42, 0.7) : rand(0.6, 0.95), cool: 0.7, shade: 0.1, opacity: own ? 0.42 : 0.6, delay: 0, near: own ? 0.25 : 0.6 }));
    }
    if (Math.random() < 0.6) {
      particle.velocity.copy(way).multiplyScalar(speed * 0.5);
      particle.velocity.y += 1.6;
      particle.position.copy(from).addScaledVector(way, Math.max(0.6, reach * rand(0.5, 1)));
      pool.emit(Object.assign(particle, { kind: PUFF, drag: 1.4, gravity: 0.9, life: rand(0.9, 1.9), size: 0.3, grow: rand(0.9, 1.6), heat: 0.25, cool: 3, shade: 0.09, opacity: 0.34, delay: 0, near: 0.8 }));
    }
  }

  burn(pool, dt) {
    const me = field.me;
    let near = null;
    let best = 30;
    this.fireAt -= dt;
    const puff = this.fireAt <= 0;
    if (puff) this.fireAt = 0.055;
    for (const f of nature.fires) {
      const d = Math.hypot(f.u - me.u, f.v - me.v);
      if (d < best) {
        best = d;
        near = f;
      }
      if (!puff || d > 190 || (d > 60 && Math.random() < 0.5)) continue;
      const left = Math.min(1, (f.until - field.time) / 4);
      const s = f.size * (0.45 + 0.55 * left);
      toWorld(f.u + rand(-0.7, 0.7) * s, f.v + rand(-0.7, 0.7) * s, spot);
      particle.position.set(spot.x, f.y + rand(0, 0.3) * s, spot.z);
      particle.velocity.set(rand(-0.3, 0.3), rand(1.2, 2.6) * s, rand(-0.3, 0.3));
      pool.emit(Object.assign(particle, { kind: PUFF, drag: 0.8, gravity: 1.2, life: rand(0.45, 0.9), size: 0.2 * s, grow: rand(0.5, 0.9) * s, heat: rand(1.1, 1.7), cool: 2.6, shade: 0.12, opacity: 0.75, delay: 0 }));
      if (Math.random() < 0.55) {
        particle.position.y += 1.1 * s;
        particle.velocity.set(rand(-0.3, 0.3), rand(1.6, 2.6), rand(-0.3, 0.3));
        pool.emit(Object.assign(particle, { kind: PUFF, drag: 0.5, gravity: 0.6, life: rand(1.8, 3.4), size: 0.5 * s, grow: rand(1.6, 2.6) * s, heat: 0, cool: 1, shade: 0.1, opacity: 0.42, delay: 0 }));
      }
      if (Math.random() < 0.12) {
        particle.velocity.set(rand(-1, 1), rand(2, 5), rand(-1, 1));
        pool.emit(Object.assign(particle, { kind: SPARK, drag: 0.9, gravity: 1, life: rand(0.5, 1.3), size: 0.014, grow: 0.012, heat: 1.3, cool: 1.4, shade: 1, opacity: 1, delay: 0 }));
      }
    }
    for (const f of blaze.list) {
      const d = Math.hypot(f.u - me.u, f.v - me.v);
      if (d < best) {
        best = d;
        near = f;
      }
      if (puff && d < 230) this.flames(pool, f, d);
    }
    if (near) {
      toWorld(near.u, near.v, spot);
      this.light.position.set(spot.x - SITE.x, near.y + (near.kind === 'tree' ? 2.4 : 1.2), spot.z - SITE.z);
    }
    if (near) playBurn(particle.position.set(spot.x, near.y + 1, spot.z));
    const goal = near ? (near.kind === 'tree' ? 1.7 : 1) * near.size * (7 + 5 * Math.sin(field.time * 13) * Math.sin(field.time * 7.3)) * (1 - 0.72 * env.night) : 0;
    this.light.intensity += (goal - this.light.intensity) * Math.min(1, dt * 14);
  }

  update(dt, pool, forest) {
    const { fx } = field;
    for (const d of fx.debris) if (Math.hypot(d.u - field.me.u, d.v - field.me.v) < 130) this.throwOut(d);
    for (const t of fx.fell) {
      if (t.solid.soft) continue;
      toWorld(t.u, t.v, spot);
      playCrack(particle.position.set(spot.x, t.y + 1, spot.z));
    }
    for (const t of fx.thuds) {
      toWorld(t.u, t.v, spot);
      playTreeFall(particle.position.set(spot.x, t.y, spot.z), t.size);
    }
    for (const c of fx.cracks) {
      toWorld(c.u, c.v, spot);
      playCollapse(particle.position.set(spot.x, c.y, spot.z), c.size);
    }
    for (const s of fx.shatter) this.shatter(s);
    fx.shatter.length = 0;
    fx.cracks.length = 0;
    fx.debris.length = 0;
    fx.fell.length = 0;
    fx.thuds.length = 0;
    this.fly(dt);
    if (dt > 0) this.burn(pool, dt);
    if (this.marked !== nature.marked) {
      this.marked = nature.marked;
      let n = 0;
      for (const h of nature.holes) if (n < HOLES && forest.holeAt(h, matrix)) this.holes.setMatrixAt(n++, matrix);
      this.holes.count = n;
      this.holes.visible = n > 0;
      this.holes.instanceMatrix.needsUpdate = true;
    }
  }

  dispose() {
    for (const { mesh } of Object.values(this.pools)) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.holes.geometry.dispose();
    this.holes.dispose();
    this.holeMaterial.dispose();
    this.material.dispose();
    this.clear.dispose();
  }
}

const DOTS = 64;

export class ThrowPath {
  constructor() {
    this.group = new THREE.Group();
    this.dot = new THREE.SphereGeometry(1, 8, 6);
    this.ring = new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2);
    this.edge = new THREE.RingGeometry(0.975, 1, 72).rotateX(-Math.PI / 2);
    this.paint = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.35, 0.6), transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false, fog: false });
    this.mark = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 0.75, 0.25), transparent: true, opacity: 0.85, depthWrite: false, depthTest: false, toneMapped: false, fog: false, side: THREE.DoubleSide });
    this.wash = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.5, 0.15), transparent: true, opacity: 0.6, depthWrite: false, depthTest: false, toneMapped: false, fog: false, side: THREE.DoubleSide });
    this.dots = new THREE.InstancedMesh(this.dot, this.paint, DOTS);
    this.dots.frustumCulled = false;
    this.end = new THREE.Mesh(this.ring, this.mark);
    this.area = new THREE.Mesh(this.edge, this.wash);
    this.touch = new THREE.Mesh(this.ring, this.paint);
    for (const m of [this.dots, this.end, this.area, this.touch]) {
      m.renderOrder = 42;
      this.group.add(m);
    }
    this.group.visible = false;
  }

  update(arc, eye) {
    const list = arc.points;
    const count = list.length / 3;
    this.group.visible = count > 2;
    if (count <= 2) return;
    const shade = 1 - 0.78 * env.night;
    this.paint.color.setRGB(1.05 * shade, 0.95 * shade, 0.6 * shade);
    this.mark.color.setRGB(1.2 * shade, 0.42 * shade, 0.12 * shade);
    this.wash.color.setRGB(1.1 * shade, 0.36 * shade, 0.1 * shade);
    const step = Math.max(1, (count - 1) / DOTS);
    let n = 0;
    turn.identity();
    for (let k = 2; k < count && n < DOTS; k += step) {
      const o = Math.floor(k) * 3;
      toWorld(list[o], list[o + 2], spot);
      particle.position.set(spot.x, list[o + 1], spot.z);
      const d = particle.position.distanceTo(eye);
      size.setScalar(0.012 + d * 0.0034);
      this.dots.setMatrixAt(n++, matrix.compose(particle.position, turn, size));
    }
    this.dots.count = n;
    this.dots.instanceMatrix.needsUpdate = true;
    const last = (count - 1) * 3;
    toWorld(list[last], list[last + 2], spot);
    this.end.position.set(spot.x, list[last + 1] + 0.06, spot.z);
    this.end.scale.setScalar(0.55);
    this.area.position.copy(this.end.position);
    this.area.scale.setScalar(4.2);
    const first = Math.min(count - 1, arc.first) * 3;
    toWorld(list[first], list[first + 2], spot);
    this.touch.position.set(spot.x, list[first + 1] + 0.05, spot.z);
    this.touch.scale.setScalar(0.3);
  }

  dispose() {
    for (const o of [this.dot, this.ring, this.edge, this.paint, this.mark, this.wash]) o.dispose();
    this.dots.dispose();
  }
}
