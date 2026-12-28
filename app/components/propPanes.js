import * as THREE from 'three';
import { PROPS } from './infantryLayout.js';
import { GLASS } from './propKit.js';

const matrix = new THREE.Matrix4();
const local = new THREE.Matrix4();
const none = new THREE.Matrix4().makeScale(0, 0, 0);

export function withoutGlass(geometry, panes) {
  const p = geometry.attributes.position;
  const kind = geometry.attributes.aKind;
  const keep = [];
  for (let i = 0; i < p.count; i += 3) {
    const clear = kind.getX(i) === GLASS && panes.some((b) => [0, 1, 2].every((k) => {
      const [x, y, z] = [p.getX(i + k), p.getY(i + k), p.getZ(i + k)];
      return x > b[0] - 0.003 && y > b[1] - 0.003 && z > b[2] - 0.003 && x < b[3] + 0.003 && y < b[4] + 0.003 && z < b[5] + 0.003;
    }));
    if (!clear) keep.push(i, i + 1, i + 2);
  }
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(geometry.attributes)) {
    const list = new Float32Array(keep.length * a.itemSize);
    keep.forEach((from, to) => {
      for (let k = 0; k < a.itemSize; k++) list[to * a.itemSize + k] = a.array[from * a.itemSize + k];
    });
    out.setAttribute(name, new THREE.BufferAttribute(list, a.itemSize));
  }
  return out;
}

function glassMaterial() {
  const material = new THREE.MeshStandardMaterial({ color: '#7f979f', roughness: 0.07, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.25 });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPane;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPane = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPane;')
      .replace(
        '#include <opaque_fragment>',
        `float slant = pow(1.0 - abs(dot(normalize(vViewPosition), normalize(vNormal))), 3.0);
vec2 rim = min(vPane, 1.0 - vPane);
float dust = 1.0 - smoothstep(0.0, 0.16, min(rim.x, rim.y));
float streak = 0.5 + 0.5 * sin(vPane.x * 34.0 + sin(vPane.y * 9.0) * 2.0);
diffuseColor.a = clamp(0.1 + 0.62 * slant + 0.13 * dust + 0.03 * streak + 0.22 * smoothstep(18.0, 70.0, length(vViewPosition)), 0.0, 0.85);
#include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => 'window-pane-1';
  return material;
}

export class Panes {
  constructor(group, props) {
    this.slots = new Map();
    const list = [];
    for (const p of props) {
      const { panes } = PROPS[p.type];
      if (!panes?.length || !p.body) continue;
      this.slots.set(p, list.length);
      panes.forEach((box) => list.push([p, box]));
    }
    this.shape = new THREE.PlaneGeometry(1, 1);
    this.material = glassMaterial();
    this.mesh = new THREE.InstancedMesh(this.shape, this.material, Math.max(1, list.length));
    this.mesh.count = list.length;
    this.mesh.visible = list.length > 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    list.forEach(([p, b], i) => {
      const flat = b[5] - b[2] < b[3] - b[0];
      const w = flat ? b[3] - b[0] : b[5] - b[2];
      if (flat) local.makeScale(w, b[4] - b[1], 1);
      else local.makeRotationY(Math.PI / 2).multiply(matrix.makeScale(w, b[4] - b[1], 1));
      local.setPosition((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2);
      this.mesh.setMatrixAt(i, matrix.fromArray(p.body.m).multiply(local));
    });
    this.first = this.mesh.instanceMatrix.array.slice();
    group.add(this.mesh);
  }

  renew() {
    this.mesh.instanceMatrix.array.set(this.first);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  show(p) {
    const from = this.slots.get(p);
    if (from === undefined) return;
    const count = PROPS[p.type].panes.length;
    if (p.dead) for (let i = 0; i < count; i++) this.mesh.setMatrixAt(from + i, none);
    else if (p.cut) for (const c of p.carving.cells) if (!c.at && p.cut.gone[c.id]) this.mesh.setMatrixAt(from + c.pane, none);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.shape.dispose();
    this.material.dispose();
    this.mesh.dispose();
  }
}
