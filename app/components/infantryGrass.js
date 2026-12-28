import * as THREE from 'three';
import { depthAt, dig, paintAt } from './infantryDig.js';
import { gustGLSL, gustUniforms } from './infantryGust.js';
import { trailDistance } from './infantryLayout.js';
import { battle, FIELD } from './infantryMaps.js';
import { blockedAt, groundAt } from './infantryNav.js';
import { toWorld } from './infantrySite.js';

const CHUNK = 8;
const LEVELS = { high: { ring: 8, tufts: 190 }, medium: { ring: 6, tufts: 130 }, low: { ring: 0, tufts: 0 } };
const BLADES = 5;
const at = { x: 0, z: 0 };

function tuft() {
  const position = [];
  const color = [];
  const index = [];
  let s = 991;
  const r = (a, b) => {
    s = (s * 16807) % 2147483647;
    return a + (s / 2147483647) * (b - a);
  };
  for (let k = 0; k < BLADES; k++) {
    const a = (k / BLADES) * Math.PI * 2 + r(-0.5, 0.5);
    const out = r(0.02, 0.1);
    const lean = r(0.05, 0.17);
    const tall = r(0.62, 1);
    const wide = r(0.009, 0.016);
    const c = Math.cos(a);
    const d = Math.sin(a);
    const base = position.length / 3;
    const row = (t, w) => {
      const reach = out + lean * t * t;
      position.push(c * reach - d * w, t * tall, d * reach + c * w, c * reach + d * w, t * tall, d * reach - c * w);
      color.push(t, k / BLADES, 0, t, k / BLADES, 0);
    };
    row(0, wide);
    row(0.55, wide * 0.8);
    position.push(c * (out + lean), tall, d * (out + lean));
    color.push(1, k / BLADES, 0);
    index.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('aBlade', new THREE.Float32BufferAttribute(color, 3));
  g.setIndex(index);
  return g;
}

export class Grass {
  constructor(quality, origin) {
    const level = LEVELS[quality] || LEVELS.high;
    this.ring = level.ring;
    this.tufts = level.tufts;
    this.origin = origin;
    this.mesh = null;
    if (!this.ring) return;
    this.held = Array(this.ring * this.ring).fill(null);
    this.counts = Array(this.ring * this.ring).fill(0);
    const count = this.ring * this.ring * this.tufts;
    this.store = new Float32Array(count * 4);
    const geometry = tuft();
    this.spots = new THREE.InstancedBufferAttribute(new Float32Array(count * 4).fill(-9999), 4).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('aSpot', this.spots);
    geometry.instanceCount = 0;
    this.uniforms = { grassTime: { value: 0 }, grassReach: { value: (this.ring / 2) * CHUNK - 2 }, grassEye: { value: new THREE.Vector3() }, grassTall: { value: battle.map.type === 'trench' ? 1.7 : battle.map.type === 'town' ? 1.2 : 1 }, ...gustUniforms };
    this.material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, metalness: 0, side: THREE.DoubleSide });
    this.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aSpot;\nattribute vec3 aBlade;\nuniform float grassTime;\nuniform float grassReach;\nuniform vec3 grassEye;\nuniform float grassTall;\nvarying vec4 vBlade;' + gustGLSL)
        .replace(
          '#include <begin_vertex>',
          `float hue = fract(aSpot.w * 7.13);
float turn = aSpot.w * 6.2832;
float away = distance(aSpot.xz, grassEye.xz);
float grow = smoothstep(grassReach, grassReach * 0.62, away) * step(-9000.0, aSpot.y);
float tall = mix(0.15, 0.34, fract(aSpot.w * 3.71)) * grow * grassTall;
mat2 spin = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
vec3 transformed = vec3(spin * position.xz * mix(0.85, 1.5, hue) * grow, 0.0).xzy;
transformed.y = position.y * tall;
float sway = sin(grassTime * 1.7 + aSpot.x * 0.35 + aSpot.z * 0.21) * 0.6 + sin(grassTime * 3.9 + aSpot.x * 1.3) * 0.4;
transformed.xz += vec2(0.75, 0.4) * sway * 0.055 * aBlade.x * aBlade.x * grow;
vec2 blown = gustPush(aSpot.xz);
transformed.xz += blown * aBlade.x * aBlade.x * 0.34 * grow;
transformed.y -= min(length(blown) * 0.4, 0.75) * transformed.y;
transformed += aSpot.xyz;
vBlade = vec4(aBlade.x, hue, fract(aSpot.w * 13.7), aBlade.y);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vBlade;')
        .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
        .replace('#include <color_fragment>', 'vec3 blade = mix(vec3(0.036, 0.05, 0.014), vec3(0.078, 0.082, 0.026), vBlade.y);\nblade = mix(blade, vec3(0.13, 0.105, 0.045), step(0.78, vBlade.z) * 0.8);\ndiffuseColor.rgb = blade * mix(0.42, 1.22, vBlade.x) * mix(0.9, 1.1, vBlade.w);');
    };
    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.position.copy(origin);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
  }

  fill(slot, i, j) {
    const a = this.store;
    let seed = ((i * 73856093) ^ (j * 19349663)) >>> 0;
    const r = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const from = slot * this.tufts;
    let n = 0;
    for (let k = 0; k < this.tufts; k++) {
      const u = (i + r()) * CHUNK;
      const v = (j + r()) * CHUNK;
      const o = (from + n) * 4;
      const id = r();
      const inside = u > FIELD.u0 && u < FIELD.u1 && v > FIELD.v0 && v < FIELD.v1;
      const soil = inside ? paintAt(u, v) : 0;
      if (soil < -0.2 || soil > 0.22 + 0.5 * r() || (inside && Math.abs(depthAt(u, v)) > 0.3) || (inside && blockedAt(u, v) && r() < 0.6) || (inside && r() < 0.8 && trailDistance(u, v) < 1.5)) continue;
      toWorld(u, v, at);
      a[o] = at.x - this.origin.x;
      a[o + 1] = groundAt(u, v) - 0.03 - this.origin.y;
      a[o + 2] = at.z - this.origin.z;
      a[o + 3] = id;
      n += 1;
    }
    this.counts[slot] = n;
    this.dirty = true;
  }

  pack() {
    if (!this.dirty) return;
    this.dirty = false;
    let n = 0;
    this.counts.forEach((count, slot) => {
      const from = slot * this.tufts * 4;
      this.spots.array.set(this.store.subarray(from, from + count * 4), n * 4);
      n += count;
    });
    this.mesh.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    this.spots.clearUpdateRanges();
    this.spots.addUpdateRange(0, n * 4);
    this.spots.needsUpdate = true;
  }

  update(u, v, eye, time) {
    if (!this.mesh) return;
    this.uniforms.grassTime.value = time;
    this.uniforms.grassEye.value.copy(eye).sub(this.origin);
    const n = this.ring;
    if (dig.touched.length) {
      for (const d of dig.touched) for (let k = 0; k < this.held.length; k++) {
        if (!this.held[k]) continue;
        const [i, j] = this.held[k].split(',').map(Number);
        if (d.u + d.reach > i * CHUNK && d.u - d.reach < (i + 1) * CHUNK && d.v + d.reach > j * CHUNK && d.v - d.reach < (j + 1) * CHUNK) this.held[k] = null;
      }
      dig.touched.length = 0;
      this.pending = true;
    }
    const ci = Math.floor(u / CHUNK + 0.5) - Math.floor(n / 2);
    const cj = Math.floor(v / CHUNK + 0.5) - Math.floor(n / 2);
    if (ci === this.lastI && cj === this.lastJ && !this.pending) return;
    const first = this.lastI === undefined || Math.abs(ci - this.lastI) + Math.abs(cj - this.lastJ) > 4;
    this.lastI = ci;
    this.lastJ = cj;
    this.pending = false;
    let left = first ? n * n : 5;
    for (let j = cj; j < cj + n; j++) {
      for (let i = ci; i < ci + n; i++) {
        const slot = (((j % n) + n) % n) * n + (((i % n) + n) % n);
        const key = `${i},${j}`;
        if (this.held[slot] === key) continue;
        if (left <= 0) {
          this.pending = true;
          this.pack();
          return;
        }
        left -= 1;
        this.held[slot] = key;
        this.fill(slot, i, j);
      }
    }
    this.pack();
  }

  dispose() {
    this.mesh?.geometry.dispose();
    this.material?.dispose();
  }
}
