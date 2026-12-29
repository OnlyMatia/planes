import * as THREE from 'three';
import { env } from './environment.js';
import { field, place, worldYaw } from './infantry.js';
import { builder, CLOTH, createPropMaterial, finish, METAL } from './propKit.js';
import { doorPlace, doors } from './yardDoors.js';
import { doorShape } from './yardModel.js';
import { YARD } from './yardPlan.js';

const color = new THREE.Color();

function shape() {
  const b = builder();
  b.box(0.5, 0.15, 0.34, 0, 0.09, 0, '#2f3b36', METAL);
  b.box(0.54, 0.03, 0.38, 0, 0.03, 0, '#1e2623', METAL);
  for (const x of [-0.17, 0, 0.17]) {
    b.add(new THREE.CylinderGeometry(0.066, 0.066, 0.4, 12).rotateX(Math.PI / 2).translate(x, 0.225, 0), '#d9862b', METAL, 1);
    for (const z of [-0.2, 0.2]) b.add(new THREE.CylinderGeometry(0.071, 0.071, 0.035, 12).rotateX(Math.PI / 2).translate(x, 0.225, z), '#3b4145', METAL, 1);
  }
  for (const z of [-0.1, 0.1]) b.box(0.52, 0.035, 0.045, 0, 0.292, z, '#22282b', CLOTH);
  b.box(0.2, 0.05, 0.13, 0, 0.32, 0, '#14191b', METAL);
  b.box(0.012, 0.3, 0.012, 0.2, 0.4, -0.13, '#8f979b', METAL);
  for (const s of [-1, 1]) b.box(0.03, 0.11, 0.16, s * 0.265, 0.12, 0, '#8f979b', METAL);
  return finish(b.parts());
}

export class BombScene {
  constructor() {
    this.group = new THREE.Group();
    this.material = createPropMaterial();
    this.body = new THREE.Mesh(shape(), this.material);
    this.body.castShadow = true;
    this.body.receiveShadow = true;
    this.lampPaint = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
    this.lamp = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.014, 0.075).translate(0, 0.35, 0), this.lampPaint);
    this.ringPaint = new THREE.MeshBasicMaterial({ color: '#ff4a30', transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.88, 1, 48).rotateX(-Math.PI / 2), this.ringPaint);
    this.ring.renderOrder = 41;
    this.light = new THREE.PointLight('#ff3a1e', 0, 9, 1.6);
    this.light.position.y = 0.7;
    this.body.add(this.lamp, this.light);
    this.body.rotation.order = 'YXZ';
    this.kit = new THREE.Group();
    this.kit.add(this.body, this.ring);
    this.group.add(this.kit);
    this.kit.visible = false;
    this.leaves = [];
  }

  gates() {
    if (this.leaves.length !== doors.list.length || this.yard !== YARD.id) {
      this.clear();
      this.yard = YARD.id;
      this.leaves = doors.list.map((d) => {
        const mesh = new THREE.Mesh(finish(doorShape(YARD.style, d.n)), this.material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.group.add(mesh);
        return mesh;
      });
    }
    doors.list.forEach((d, i) => {
      const mesh = this.leaves[i];
      mesh.visible = !d.broken;
      doorPlace(d, mesh.position);
      mesh.rotation.y = worldYaw(d.turn);
    });
  }

  clear() {
    for (const m of this.leaves) {
      m.geometry.dispose();
      this.group.remove(m);
    }
    this.leaves = [];
  }

  update() {
    this.gates();
    const { task } = field;
    const bomb = task?.bomb;
    const on = !!bomb && bomb.state !== 'gone' && bomb.by !== field.me && !(bomb.by && (!bomb.by.alive || bomb.by.inside));
    this.kit.visible = on;
    this.light.intensity = 0;
    if (!on) return;
    const { by } = bomb;
    const t = field.time;
    if (by) {
      const s = Math.sin(by.yaw);
      const c = Math.cos(by.yaw);
      place(by.u - s * 0.27, by.y + 1 - by.crouch * 0.42, by.v - c * 0.27, this.body.position);
      this.body.rotation.set(Math.PI / 2, worldYaw(by.yaw) + Math.PI, 0);
      this.body.scale.setScalar(0.72);
    } else {
      place(bomb.u, bomb.y + 0.01, bomb.v, this.body.position);
      this.body.rotation.set(0, 0.7, 0);
      this.body.scale.setScalar(1);
    }
    const planted = bomb.state === 'planted';
    const left = Math.max(0.01, bomb.fuseAt - t);
    const pace = planted ? 1.2 + 9 / Math.max(1, left * 0.32) : 1;
    const blink = Math.sin(t * pace * Math.PI) > 0 ? 1 : 0.12;
    this.lampPaint.color.copy(color.set(planted ? '#ff3018' : '#ffb02e')).multiplyScalar(blink * (planted ? 5 : 2.5));
    this.ring.visible = !by;
    if (by) return;
    if (planted) this.light.intensity = blink * (2 + 6 * env.night);
    const wave = (t * (planted ? 0.8 : 0.5)) % 1;
    this.ring.position.copy(this.body.position);
    this.ring.position.y += 0.04;
    this.ring.scale.setScalar(planted ? 0.4 + wave * 2.6 : 0.4 + wave * 0.8);
    this.ringPaint.color.set(planted ? '#ff4a30' : '#ffb02e');
    this.ringPaint.opacity = 0.8 * (1 - wave);
  }

  dispose() {
    this.clear();
    for (const m of [this.body, this.lamp, this.ring]) m.geometry.dispose();
    this.material.dispose();
    this.lampPaint.dispose();
    this.ringPaint.dispose();
  }
}
