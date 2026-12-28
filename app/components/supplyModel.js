import * as THREE from 'three';
import { canopyShape, planeShape } from './dropModel.js';
import { env } from './environment.js';
import { field, place, worldYaw } from './infantry.js';
import { FALL, heightNow, supply } from './infantrySupply.js';
import { builder, finish, METAL } from './propKit.js';

const MOST = 3;
const UP = new THREE.Vector3(0, 1, 0);
const spot = new THREE.Vector3();

function crateShape() {
  const b = builder();
  b.box(1.2, 0.9, 1.2, 0, 0.5, 0, '#3f5d49', METAL);
  for (const s of [-1, 1]) {
    for (const q of [-1, 1]) {
      b.box(0.1, 1.02, 0.1, s * 0.58, 0.51, q * 0.58, '#d9a22b', METAL);
      b.box(0.24, 0.1, 0.24, s * 0.5, 0.05, q * 0.5, '#242b2e', METAL);
    }
    b.box(1.22, 0.1, 0.1, 0, 0.94, s * 0.58, '#d9a22b', METAL);
    b.box(0.1, 0.1, 1.22, s * 0.58, 0.94, 0, '#d9a22b', METAL);
    b.box(0.34, 0.09, 0.06, 0, 0.62, s * 0.63, '#cfd5d3', METAL);
    b.box(0.06, 0.09, 0.34, s * 0.63, 0.62, 0, '#cfd5d3', METAL);
  }
  b.box(1.08, 0.05, 1.08, 0, 0.98, 0, '#55775f', METAL);
  return finish(b.parts());
}

export class SupplyScene {
  constructor(material) {
    this.group = new THREE.Group();
    this.crate = crateShape();
    this.canopy = canopyShape();
    this.cloth = material.clone();
    this.cloth.onBeforeCompile = material.onBeforeCompile;
    this.cloth.customProgramCacheKey = material.customProgramCacheKey;
    this.cloth.side = THREE.DoubleSide;
    this.beam = new THREE.CylinderGeometry(0.42, 0.42, 26, 20, 1, true).translate(0, 13, 0);
    const shade = new Float32Array(this.beam.attributes.position.count * 3);
    for (let i = 0; i < shade.length; i += 3) shade.fill(this.beam.attributes.position.getY(i / 3) > 13 ? 0 : 1, i, i + 3);
    this.beam.setAttribute('color', new THREE.BufferAttribute(shade, 3));
    this.light = new THREE.MeshBasicMaterial({ color: '#ffb42e', vertexColors: true, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false });
    this.plane = new THREE.Mesh(planeShape(), material);
    this.plane.castShadow = false;
    this.plane.visible = false;
    this.group.add(this.plane);
    this.sets = Array.from({ length: MOST }, () => {
      const set = { crate: new THREE.Mesh(this.crate, material), canopy: new THREE.Mesh(this.canopy, this.cloth), beam: new THREE.Mesh(this.beam, this.light) };
      set.crate.castShadow = true;
      set.crate.receiveShadow = true;
      set.canopy.castShadow = true;
      set.beam.renderOrder = 44;
      for (const m of Object.values(set)) {
        m.visible = false;
        this.group.add(m);
      }
      return set;
    });
  }

  update() {
    const t = field.time;
    this.plane.visible = false;
    this.light.opacity = 0.2 + 0.06 * Math.sin(t * 2.4) + 0.12 * env.night;
    this.sets.forEach((set, i) => {
      const c = supply.list[i];
      set.crate.visible = !!c;
      set.canopy.visible = !!c && t < c.land + 1.6;
      set.beam.visible = !!c && c.landed && !c.looted;
      if (!c) return;
      const h = heightNow(c);
      const sway = h > 0 ? Math.sin(t * 1.1 + i) * 0.07 : 0;
      place(c.u, c.y + h, c.v, spot);
      set.crate.position.copy(spot);
      set.crate.rotation.set(sway, worldYaw(h > 0 ? c.way + (t - c.at) * 0.25 : c.way + (c.land - c.at) * 0.25), sway * 0.7);
      set.beam.position.copy(spot);
      if (set.canopy.visible) {
        const k = Math.min(1, Math.max(0, (t - c.land) / 1.6));
        const open = Math.min(1, (t - c.at) / 1.4);
        set.canopy.position.copy(spot);
        set.canopy.position.y += 0.6 - 4.6 * k;
        set.canopy.rotation.set(sway * 0.5 - 1.1 * k, set.crate.rotation.y, sway);
        set.canopy.scale.set(0.2 + 0.8 * open, (0.6 + 0.4 * open) * (1 - 0.6 * k), (0.2 + 0.8 * open) * (1 - 0.5 * k));
      }
      const gone = t - c.at;
      if (gone < 0 || gone > FALL.over || this.plane.visible) return;
      const along = (gone - 0.4) * FALL.plane;
      place(c.u + Math.sin(c.way) * along, c.y + FALL.high + 7, c.v + Math.cos(c.way) * along, this.plane.position);
      this.plane.quaternion.setFromAxisAngle(UP, worldYaw(c.way));
      this.plane.visible = true;
    });
  }

  dispose() {
    for (const g of [this.crate, this.canopy, this.beam, this.plane.geometry]) g.dispose();
    this.cloth.dispose();
    this.light.dispose();
  }
}
