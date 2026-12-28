import * as THREE from 'three';
import { env } from './environment.js';
import { field, place, worldYaw } from './infantry.js';
import { groundAt } from './infantryNav.js';
import { block, finish, METAL, PLASTER, tinted, WOOD } from './propKit.js';

const BLUE = ['#2f7fd6', '#dfeaf5'];
const RED = ['#d23a2a', '#f3e2d8'];
const COLS = 28;
const ROWS = 18;
const WIDE = 1.75;
const TALL = 1.1;
const TOP = 3.15;

export function medGeometry() {
  const parts = [block(0.52, 0.3, 0.36, 0, 0.15, 0, '#eef0ec', PLASTER), block(0.54, 0.035, 0.38, 0, 0.2, 0, '#c9cdc8', METAL), block(0.18, 0.04, 0.05, 0, 0.33, 0, '#8d9390', METAL)];
  for (const z of [-1, 1]) parts.push(block(0.2, 0.065, 0.02, 0, 0.13, z * 0.186, '#1f9d55', PLASTER), block(0.065, 0.2, 0.02, 0, 0.13, z * 0.186, '#1f9d55', PLASTER));
  parts.push(block(0.22, 0.02, 0.07, 0, 0.308, 0.09, '#1f9d55', PLASTER), block(0.07, 0.02, 0.22, 0, 0.309, 0.09, '#1f9d55', PLASTER));
  return finish(parts);
}

function poleGeometry() {
  const pole = new THREE.CylinderGeometry(0.032, 0.04, TOP + 0.12, 10).translate(0, (TOP + 0.12) / 2, 0);
  const knob = new THREE.SphereGeometry(0.075, 12, 8).translate(0, TOP + 0.15, 0);
  return finish([tinted(pole, '#7a5b3b', WOOD), tinted(knob, '#d9b45a', METAL)]);
}

function clothGeometry([main, second]) {
  const g = new THREE.PlaneGeometry(WIDE, TALL, COLS, ROWS);
  g.translate(WIDE / 2, TOP - TALL / 2, 0);
  const flat = g.toNonIndexed();
  const p = flat.attributes.position;
  const colors = new Float32Array(p.count * 3);
  const a = new THREE.Color(main);
  const b = new THREE.Color(second);
  for (let i = 0; i < p.count; i += 3) {
    const x = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3 / WIDE;
    const y = (TOP - (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3) / TALL;
    const slant = (x * 1.6 + y) % 0.9;
    const c = x > 0.16 && slant > 0.3 && slant < 0.52 ? b : a;
    for (let k = 0; k < 3; k++) c.toArray(colors, (i + k) * 3);
  }
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  flat.userData.rest = p.array.slice();
  g.dispose();
  return flat;
}

export class Flags {
  constructor(material) {
    this.group = new THREE.Group();
    this.pole = poleGeometry();
    this.disc = new THREE.CylinderGeometry(1.5, 1.7, 0.12, 40);
    this.ring = new THREE.TorusGeometry(1.34, 0.055, 8, 48).rotateX(Math.PI / 2);
    this.stone = new THREE.MeshStandardMaterial({ color: '#6c6a63', roughness: 0.9 });
    this.items = [BLUE, RED].map((tones) => {
      const cloth = new THREE.Mesh(clothGeometry(tones), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, emissive: tones[0], emissiveIntensity: 0 }));
      const pole = new THREE.Mesh(this.pole, material);
      const flag = new THREE.Group();
      flag.add(pole, cloth);
      const glow = new THREE.MeshStandardMaterial({ color: tones[0], emissive: tones[0], emissiveIntensity: 0.6, roughness: 0.5 });
      const stand = new THREE.Group();
      stand.add(new THREE.Mesh(this.disc, this.stone), new THREE.Mesh(this.ring, glow));
      stand.children[1].position.y = 0.07;
      for (const m of [pole, cloth, ...stand.children]) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
      flag.rotation.order = 'YXZ';
      this.group.add(flag, stand);
      return { flag, cloth, stand, glow };
    });
    this.group.visible = false;
  }

  update() {
    const flags = field.task?.flags;
    this.group.visible = !!flags;
    if (!flags) return;
    const t = field.time;
    flags.forEach((f, i) => {
      const { flag, cloth, stand, glow } = this.items[i];
      place(f.home.u, groundAt(f.home.u, f.home.v) + 0.05, f.home.v, stand.position);
      const { by } = f;
      flag.visible = !(by && by === field.me);
      if (by) {
        const s = Math.sin(by.yaw);
        const c = Math.cos(by.yaw);
        place(by.u - s * 0.3, by.y + 0.55 - by.crouch * 0.5, by.v - c * 0.3, flag.position);
        flag.rotation.set(-0.22, worldYaw(by.yaw) - Math.PI / 2, 0);
      } else {
        place(f.u, f.y + (f.state === 'home' ? 0.08 : -0.1), f.v, flag.position);
        flag.rotation.set(f.state === 'home' ? 0 : 0.3, 0.6, 0);
      }
      cloth.material.emissiveIntensity = 0.05 + 0.1 * env.night;
      glow.emissiveIntensity = f.state === 'home' ? 0.35 + 0.15 * Math.sin(t * 2.4) : 0.05;
      const p = cloth.geometry.attributes.position;
      const rest = cloth.geometry.userData.rest;
      for (let k = 0; k < p.count; k++) {
        const x = rest[k * 3];
        const y = rest[k * 3 + 1];
        const w = x / WIDE;
        const wave = Math.sin(x * 4.4 - t * 6.2 + i) * 0.13 + Math.sin(x * 7.3 - t * 8.1 + y * 2) * 0.05;
        p.setXYZ(k, x * (1 - 0.05 * w), y - 0.14 * w * w + Math.sin(x * 3.1 - t * 5) * 0.03 * w, wave * w);
      }
      p.needsUpdate = true;
      cloth.geometry.computeVertexNormals();
    });
  }

  dispose() {
    for (const g of [this.pole, this.disc, this.ring]) g.dispose();
    this.stone.dispose();
    for (const { cloth, glow } of this.items) {
      cloth.geometry.dispose();
      cloth.material.dispose();
      glow.dispose();
    }
  }
}
