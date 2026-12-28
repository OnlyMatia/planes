import * as THREE from 'three';
import { cloudState, cloudUniforms } from './cloudParams.js';
import { craterUniforms } from './terrainCraters.js';
import { skyUniforms } from './sky.js';
import { TERRAIN } from './terrain.js';
import { terrainFragment, terrainVertex } from './terrainShader.js';
import { battleClearUniforms } from './battleClear.js';
import { digUniforms } from './infantryDig.js';
import { fieldShadowUniforms } from './fieldShadow.js';
import { terrainShadowUniforms } from './terrainShadow.js';

const GRID = 128;
const TEXEL = TERRAIN.world / TERRAIN.size;
const FOOT_CELL = 0.3125;

export const TERRAIN_QUALITY = {
  low: { finest: 1, levels: 8, relief: 0, range: 0, reflect: 0, crags: false, blend: false, anisotropy: 2, shadow: 512, strips: 32 },
  medium: { finest: 0.5, levels: 9, relief: 7, range: 260, reflect: 7, crags: true, blend: true, anisotropy: 4, shadow: 1024, strips: 64 },
  high: { finest: 0.25, levels: 10, relief: 13, range: 420, reflect: 12, crags: true, blend: true, anisotropy: 8, shadow: 1024, strips: 48 },
};

const SECTORS = 24;
const SLICE = (Math.PI * 2) / SECTORS;
const MARGIN = 0.24;
const ray = new THREE.Vector3();
const nose = new THREE.Vector3();

function sliced(ring) {
  const pos = ring.attributes.position;
  const src = ring.index.array;
  const bins = Array.from({ length: SECTORS }, () => []);
  for (let i = 0; i < src.length; i += 3) {
    let x = 0;
    let y = 0;
    for (let k = 0; k < 3; k++) {
      x += pos.getX(src[i + k]);
      y -= pos.getY(src[i + k]);
    }
    const a = (Math.atan2(y, x) + Math.PI * 2) % (Math.PI * 2);
    bins[Math.min(SECTORS - 1, Math.floor(a / SLICE))].push(src[i], src[i + 1], src[i + 2]);
  }
  const starts = [0];
  for (const list of [...bins, ...bins]) starts.push(starts[starts.length - 1] + list.length);
  ring.setIndex([...bins, ...bins].flat());
  ring.userData.starts = starts;
  ring.setDrawRange(0, starts[SECTORS]);
}

function facing(camera) {
  const { elements: e } = camera.matrixWorld;
  const p = camera.projectionMatrix.elements;
  const tx = 1 / p[0];
  const ty = 1 / p[5];
  nose.set(-e[8], -e[9], -e[10]);
  for (const way of [1, -1]) {
    const depth = nose.y * way;
    if (depth > 0.02 && Math.abs(e[1]) / depth < tx * 1.25 && Math.abs(e[5]) / depth < ty * 1.25) return null;
  }
  const middle = Math.atan2(nose.z, nose.x);
  let most = 0;
  for (const sx of [-1, 0, 1]) {
    for (const sy of [-1, 0, 1]) {
      ray.set(nose.x + e[0] * sx * tx + e[4] * sy * ty, 0, nose.z + e[2] * sx * tx + e[6] * sy * ty);
      const d = Math.atan2(ray.z, ray.x) - middle;
      most = Math.max(most, Math.abs(d - Math.round(d / (Math.PI * 2)) * Math.PI * 2));
    }
  }
  return [middle, most + MARGIN];
}

function ringGeometry(full) {
  const hole = GRID / 4 - 3;
  const pos = full.attributes.position;
  const index = [];
  const src = full.index.array;
  for (let i = 0; i < src.length; i += 3) {
    let inside = true;
    for (let k = 0; k < 3; k++) {
      const v = src[i + k];
      if (Math.max(Math.abs(pos.getX(v)), Math.abs(pos.getY(v))) > hole) inside = false;
    }
    if (!inside) index.push(src[i], src[i + 1], src[i + 2]);
  }
  const ring = full.clone();
  ring.setIndex(index);
  return ring;
}

export function terrainUniforms({ heightTex, forestTex, strataTex, regionTex, roadTex, villages, maps, land, albedo, normal }) {
  for (const tex of [maps, land]) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.NoColorSpace;
    tex.flipY = false;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
  }
  return {
    ...skyUniforms(),
    ...cloudUniforms,
    ...terrainShadowUniforms,
    ...fieldShadowUniforms,
    ...battleClearUniforms,
    ...digUniforms,
    ...craterUniforms,
    heightTex: { value: heightTex },
    forestTex: { value: forestTex },
    strataTex: { value: strataTex },
    regionTex: { value: regionTex },
    roadTex: { value: roadTex },
    villages: { value: villages },
    mapsTex: { value: maps },
    landTex: { value: land },
    matA: { value: albedo },
    matN: { value: normal },
    cloudShadowAmount: { value: 0 },
    camPos: { value: new THREE.Vector3() },
    worldSize: { value: TERRAIN.world },
    texelSize: { value: TEXEL },
    treeFar: { value: 1 },
    pixelAngle: { value: 0.001 },
  };
}

export class TerrainMesh {
  constructor(shared, quality, relief = true) {
    this.shared = shared;
    this.group = new THREE.Group();
    const full = new THREE.PlaneGeometry(GRID, GRID, GRID, GRID);
    const ring = ringGeometry(full);
    sliced(ring);
    this.geometries = [full, ring];
    const defines = { RELIEF_STEPS: relief ? quality.relief : 0, RELIEF_RANGE: quality.range.toFixed(1), REFLECT_STEPS: quality.reflect };
    if (quality.crags) defines.CRAGS = 1;
    if (quality.blend) defines.BLEND_OCTAVES = 1;
    const vertexShader = terrainVertex(GRID);
    this.extra = Math.round(Math.log2((TEXEL * quality.finest) / FOOT_CELL));
    this.near = false;
    this.levels = Array.from({ length: quality.levels + this.extra }, (_, n) => {
      const k = n - this.extra;
      const cell = TEXEL * quality.finest * 2 ** k;
      const material = new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader: terrainFragment,
        defines,
        uniforms: {
          ...shared,
          cell: { value: cell },
          center: { value: new THREE.Vector2() },
          innerCenter: { value: new THREE.Vector2() },
          innerHalf: { value: 0 },
        },
        side: quality.crags ? THREE.DoubleSide : THREE.FrontSide,
        polygonOffset: k > 0,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: Math.max(0, k) * 2,
      });
      const mesh = new THREE.Mesh(k === 0 ? full : ring, material);
      mesh.visible = k >= 0;
      mesh.frustumCulled = false;
      mesh.renderOrder = 20 + n;
      this.group.add(mesh);
      return { material, cell, mesh };
    });
  }

  closeUp(on) {
    if (on === this.near) return;
    this.near = on;
    const first = on ? 0 : this.extra;
    this.levels.forEach((l, n) => {
      l.mesh.visible = n >= first;
      l.mesh.geometry = n === first ? this.geometries[0] : this.geometries[1];
    });
  }

  aim(camera) {
    const ring = this.geometries[1];
    const { starts } = ring.userData;
    camera.updateMatrixWorld();
    const view = facing(camera);
    if (!view || view[1] * 2 > Math.PI * 2 - SLICE * 2) {
      ring.setDrawRange(0, starts[SECTORS]);
      return;
    }
    const turn = Math.PI * 2;
    const from = (((view[0] - view[1]) % turn) + turn) % turn;
    const first = Math.floor(from / SLICE);
    const count = Math.min(SECTORS, Math.ceil((from - first * SLICE + view[1] * 2) / SLICE));
    ring.setDrawRange(starts[first], starts[first + count] - starts[first]);
  }

  update(camera, pixels) {
    this.aim(camera);
    this.closeUp(digUniforms.digOn.value > 0.5);
    const first = this.near ? 0 : this.extra;
    this.shared.pixelAngle.value = 2 / (camera.projectionMatrix.elements[5] * Math.max(pixels, 1));
    const cx = camera.position.x;
    const cz = camera.position.z;
    this.shared.camPos.value.copy(camera.position);
    this.shared.cloudShadowAmount.value = cloudState.texture ? 1 : 0;
    let prevX = 0;
    let prevZ = 0;
    let prevHalf = 0;
    for (let k = first; k < this.levels.length; k++) {
      const { cell, material } = this.levels[k];
      const snap = cell * 2;
      const x = Math.floor(cx / snap + 0.5) * snap;
      const z = Math.floor(cz / snap + 0.5) * snap;
      const u = material.uniforms;
      u.center.value.set(x, z);
      u.innerHalf.value = 0;
      if (k > first) {
        u.innerCenter.value.set(prevX, prevZ);
        u.innerHalf.value = prevHalf - cell * 0.25;
      }
      prevX = x;
      prevZ = z;
      prevHalf = (GRID / 2) * cell;
    }
  }

  dispose() {
    this.levels.forEach((l) => l.material.dispose());
    this.geometries.forEach((g) => g.dispose());
  }
}
