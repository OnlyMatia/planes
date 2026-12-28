import * as THREE from 'three';
import { holeUniforms, SHOWN } from './holeUniforms.js';
import { thicknessAt } from './infantryNav.js';
import { stuffOf } from './infantryNature.js';
import { toWorld } from './infantrySite.js';
import { cm, tell } from './netState.js';

export const KEEP = 0.62;
export const MOST_WALLS = 3;
const MOST = 120;
const THIN = 0.46;
const SEEN = 60;
const DENT = 0.05;

export const holes = { list: [], version: 0 };
const spot = new THREE.Vector3();
let drawn = -1;
let wait = 0;

export function resetHoles() {
  holes.list.length = 0;
  holes.version += 1;
}

export const wooden = (p) => !!p && !p.dead && stuffOf(p.type) === 'wood';

export function addHole(prop, a, b, size, through) {
  if (!wooden(prop)) return;
  if (holes.list.some((h) => h.prop === prop && Math.hypot(h.a.u - a.u, h.a.y - a.y, h.a.v - a.v) < 0.03)) return;
  if (holes.list.length >= MOST) holes.list.shift();
  holes.list.push({ prop, a, b, size, through });
  holes.version += 1;
}

function openAlready(prop, u, y, v, du, dy, dv) {
  for (const h of holes.list) {
    if (h.prop !== prop || !h.through) continue;
    for (const e of [h.a, h.b]) {
      const x = e.u - u;
      const q = e.y - y;
      const z = e.v - v;
      const along = x * du + q * dy + z * dv;
      if (along > -0.05 && along < 0.4 && Math.hypot(x - du * along, q - dy * along, z - dv * along) < h.size * 1.15) return true;
    }
  }
  return false;
}

export function passWall(solid, u, y, v, du, dy, dv) {
  if (!wooden(solid?.prop)) return null;
  const thick = thicknessAt(solid, u, y, v, du, dy, dv, THIN);
  if (thick < 0) return null;
  return { prop: solid.prop, thick, free: openAlready(solid.prop, u, y, v, du, dy, dv) };
}

export function punch(shooter, prop, u, y, v, du, dy, dv, thick, size, through) {
  const deep = through ? thick : DENT;
  const a = { u, y, v };
  const b = { u: u + du * deep, y: y + dy * deep, v: v + dv * deep };
  addHole(prop, a, b, size, through);
  tell('hole', shooter.id, prop.id, cm(a.u), cm(a.y), cm(a.v), cm(b.u), cm(b.y), cm(b.v), cm(size), through ? 1 : 0);
}

const far = (h, eye) => {
  toWorld(h.a.u, h.a.v, spot);
  spot.y = h.a.y;
  return spot.distanceToSquared(eye);
};

export function showHoles(origin, eye) {
  wait -= 1;
  if (holes.version === drawn && (wait > 0 || holes.list.length <= SHOWN)) return;
  drawn = holes.version;
  wait = 20;
  if (holes.list.some((h) => h.prop.dead)) holes.list = holes.list.filter((h) => !h.prop.dead);
  const near = holes.list.map((h) => ({ h, d: far(h, eye) })).filter((q) => q.d < SEEN * SEEN).sort((a, b) => a.d - b.d).slice(0, SHOWN);
  const { holeAt, holeCount, holeArea, holeA, holeB } = holeUniforms;
  holeAt.value.copy(origin);
  holeCount.value = near.length;
  const set = (e, w, out) => {
    toWorld(e.u, e.v, spot);
    out.set(spot.x - origin.x, e.y - origin.y, spot.z - origin.z, w);
  };
  const mid = holeArea.value.set(0, 0, 0, 0);
  near.forEach(({ h }, i) => {
    set(h.a, h.size, holeA.value[i]);
    set(h.b, h.through ? 1 : 0, holeB.value[i]);
    const p = holeA.value[i];
    mid.x += p.x / near.length;
    mid.y += p.y / near.length;
    mid.z += p.z / near.length;
  });
  for (let i = 0; i < near.length; i++) mid.w = Math.max(mid.w, Math.hypot(holeA.value[i].x - mid.x, holeA.value[i].y - mid.y, holeA.value[i].z - mid.z) + 0.8);
}

