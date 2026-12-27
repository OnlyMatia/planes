import { BASE_SITE, terrainHeight } from './terrain.js';

export const BASE_HEADING = 0.42;
export const RUNWAY = { u: 0, v: -170, length: 840, width: 45 };
export const RUNWAY_TWO = { u: 0, v: -430, length: 1000, width: 45 };
export const RUNWAYS = [RUNWAY, RUNWAY_TWO];
export const PERIMETER = { u: 810, v0: -520, v1: 520 };
export const WALL_GAPS = [[80, 120], [-60, -30], [210, 240]];
export const BUNKER = { u: 0, v: 215, radius: 45, height: 13.5 };
const COS = Math.cos(BASE_HEADING);
const SIN = Math.sin(BASE_HEADING);

export function toWorld(u, v, out) {
  out.x = BASE_SITE.x + u * COS + v * SIN;
  out.z = BASE_SITE.z - u * SIN + v * COS;
  return out;
}

export function toLocal(x, z, out) {
  const dx = x - BASE_SITE.x;
  const dz = z - BASE_SITE.z;
  out.u = dx * COS - dz * SIN;
  out.v = dx * SIN + dz * COS;
  return out;
}

export function wallGap(u) {
  return WALL_GAPS.some(([a, b]) => u > a && u < b);
}

const spot = { x: 0, z: 0 };

export function heightAt(u, v) {
  toWorld(u, v, spot);
  return terrainHeight(spot.x, spot.z);
}

export const SURFACES = [
  { kind: 'runway', u0: -420, u1: 420, v0: -192.5, v1: -147.5 },
  { kind: 'blast', u0: -478, u1: -420, v0: -192.5, v1: -147.5 },
  { kind: 'blast', u0: 420, u1: 478, v0: -192.5, v1: -147.5, flip: true },
  { kind: 'runway', u0: -500, u1: 500, v0: -452.5, v1: -407.5 },
  { kind: 'blast', u0: -558, u1: -500, v0: -452.5, v1: -407.5 },
  { kind: 'blast', u0: 500, u1: 558, v0: -452.5, v1: -407.5, flip: true },
  { kind: 'link', u0: -416, u1: -394, v0: -407.5, v1: -192.5 },
  { kind: 'link', u0: 394, u1: 416, v0: -407.5, v1: -192.5 },
  { kind: 'taxi', u0: 420, u1: 772, v0: -95, v1: -73 },
  { kind: 'taxi', u0: -772, u1: -420, v0: -95, v1: -73 },
  { kind: 'apron', u0: 512, u1: 772, v0: -73, v1: 70 },
  { kind: 'apron', u0: -772, u1: -540, v0: -73, v1: 48 },
  { kind: 'pad', u0: 546, u1: 720, v0: 70, v1: 126 },
  { kind: 'road', u0: 330, u1: 780, v0: 134, v1: 143, along: 'u' },
  { kind: 'road', u0: -780, u1: -344, v0: 134, v1: 143, along: 'u' },
  { kind: 'road', u0: 498, u1: 507, v0: 143, v1: 400, along: 'v' },
  { kind: 'road', u0: -507, u1: -498, v0: 143, v1: 400, along: 'v' },
  { kind: 'road', u0: 420, u1: 498, v0: 287, v1: 296, along: 'u' },
  { kind: 'road', u0: -498, u1: -344, v0: 287, v1: 296, along: 'u' },
  { kind: 'link', u0: -416, u1: -394, v0: -147.5, v1: -95 },
  { kind: 'link', u0: -161, u1: -139, v0: -147.5, v1: -95 },
  { kind: 'link', u0: 139, u1: 161, v0: -147.5, v1: -95 },
  { kind: 'link', u0: 394, u1: 416, v0: -147.5, v1: -95 },
  { kind: 'taxi', u0: -420, u1: 420, v0: -95, v1: -73 },
  { kind: 'apron', u0: -306, u1: 84, v0: -73, v1: 70 },
  { kind: 'apron', u0: 128, u1: 336, v0: -73, v1: 4 },
  { kind: 'pad', u0: -286, u1: -12, v0: 70, v1: 126 },
  { kind: 'pad', u0: -12, u1: 84, v0: 70, v1: 118 },
  { kind: 'helipad', u0: 258, u1: 298, v0: 34, v1: 74 },
  { kind: 'link', u0: 272, u1: 284, v0: 4, v1: 34, plain: true },
  { kind: 'pad', u0: -62, u1: 62, v0: 152, v1: 270 },
  { kind: 'pad', u0: 86, u1: 196, v0: 150, v1: 232 },
  { kind: 'road', u0: -344, u1: 330, v0: 134, v1: 143, along: 'u' },
  { kind: 'road', u0: 98, u1: 107, v0: 4, v1: 134, along: 'v' },
  { kind: 'road', u0: 98, u1: 107, v0: 232, v1: 720, along: 'v' },
  { kind: 'road', u0: -344, u1: -335, v0: 14, v1: 134, along: 'v' },
  { kind: 'road', u0: -344, u1: -335, v0: 143, v1: 296, along: 'v' },
  { kind: 'road', u0: -335, u1: 98, v0: 287, v1: 296, along: 'u' },
  { kind: 'road', u0: 107, u1: 420, v0: 287, v1: 296, along: 'u' },
  { kind: 'road', u0: -10, u1: 10, v0: 143, v1: 152, along: 'v', plain: true },
  { kind: 'road', u0: 130, u1: 150, v0: 143, v1: 150, along: 'v', plain: true },
  { kind: 'road', u0: 280, u1: 300, v0: 143, v1: 158, along: 'v', plain: true },
];

const HALF = Math.PI / 2;

export const SCENERY = [
  { type: 'tower', u: 40, v: 96, r: 0, size: [36, 32] },
  { type: 'igloo', u: -378, v: 40, r: HALF, size: [34, 38] },
  { type: 'igloo', u: -378, v: 92, r: HALF, size: [34, 38] },
  { type: 'igloo', u: -378, v: 144, r: HALF, size: [34, 38] },
  { type: 'igloo', u: -378, v: 196, r: HALF, size: [34, 38] },
  { type: 'barracks', u: -270, v: 172, r: 0, size: [48, 13] },
  { type: 'barracks', u: -270, v: 206, r: 0, size: [48, 13] },
  { type: 'barracks', u: -270, v: 240, r: 0, size: [48, 13] },
  { type: 'barracks', u: -202, v: 172, r: 0, size: [48, 13] },
  { type: 'barracks', u: -202, v: 206, r: 0, size: [48, 13] },
  { type: 'barracks', u: -134, v: 172, r: 0, size: [48, 13] },
  { type: 'workshop', u: 141, v: 219, r: Math.PI * 0, size: [56, 24] },
  { type: 'watertower', u: -202, v: 250, r: 0.4, size: [9, 9] },
  { type: 'antenna', u: -104, v: 236, r: 0.2, size: [4, 4] },
  { type: 'generator', u: 190, v: 258, r: 0, size: [15, 9] },
  { type: 'gatehouse', u: 88, v: 510, r: 0, size: [8, 6] },
  { type: 'windsock', u: -80, v: -122, r: 0.7, size: [2, 2] },
  { type: 'windsock', u: 330, v: -122, r: 0.7, size: [2, 2] },
  { type: 'helicopter', u: 278, v: 54, r: 0.6, size: [8, 14] },
  { type: 'watchtower', u: -800, v: -510, r: 0.8, size: [6, 6] },
  { type: 'watchtower', u: 800, v: -510, r: -0.8, size: [6, 6] },
  { type: 'watchtower', u: -800, v: 510, r: 2.3, size: [6, 6] },
  { type: 'watchtower', u: 800, v: 510, r: -2.3, size: [6, 6] },
  { type: 'watchtower', u: 124, v: 510, r: 3.1, size: [6, 6] },
  { type: 'watchtower', u: -800, v: 0, r: 1.57, size: [6, 6] },
  { type: 'watchtower', u: 800, v: 0, r: -1.57, size: [6, 6] },
  { type: 'tower', u: -470, v: -300, r: 0, size: [36, 32] },
  { type: 'barracks', u: 560, v: 180, r: 0, size: [48, 13] },
  { type: 'barracks', u: 560, v: 214, r: 0, size: [48, 13] },
  { type: 'barracks', u: 560, v: 248, r: 0, size: [48, 13] },
  { type: 'barracks', u: 628, v: 180, r: 0, size: [48, 13] },
  { type: 'barracks', u: 628, v: 214, r: 0, size: [48, 13] },
  { type: 'barracks', u: 628, v: 248, r: 0, size: [48, 13] },
  { type: 'workshop', u: 730, v: 186, r: 0, size: [56, 24] },
  { type: 'workshop', u: -580, v: 176, r: 0, size: [56, 24] },
  { type: 'workshop', u: -580, v: 222, r: 0, size: [56, 24] },
  { type: 'igloo', u: -470, v: 330, r: 0, size: [34, 38] },
  { type: 'igloo', u: -416, v: 330, r: 0, size: [34, 38] },
  { type: 'igloo', u: -362, v: 330, r: 0, size: [34, 38] },
  { type: 'igloo', u: -470, v: 400, r: 0, size: [34, 38] },
  { type: 'igloo', u: -416, v: 400, r: 0, size: [34, 38] },
  { type: 'igloo', u: -362, v: 400, r: 0, size: [34, 38] },
  { type: 'watertower', u: 700, v: 262, r: 0.8, size: [9, 9] },
  { type: 'antenna', u: -720, v: 330, r: 0.4, size: [4, 4] },
  { type: 'generator', u: -664, v: 172, r: 0, size: [15, 9] },
  { type: 'generator', u: 728, v: 230, r: 0, size: [15, 9] },
  { type: 'windsock', u: -80, v: -372, r: 0.7, size: [2, 2] },
  { type: 'container', u: 528, v: 120, r: 1.5, size: [6, 3], tint: 1 },
  { type: 'container', u: 533, v: 121, r: 1.6, size: [6, 3], tint: 2 },
  { type: 'container', u: -560, v: 62, r: 0.1, size: [6, 3] },
  { type: 'container', u: 60, v: 134 - 8, r: 0, size: [6, 3] },
  { type: 'container', u: 68, v: 134 - 8, r: 0.06, size: [6, 3], tint: 1 },
  { type: 'container', u: 214, v: 120, r: 1.5, size: [6, 3], tint: 2 },
  { type: 'container', u: 219, v: 121, r: 1.62, size: [6, 3] },
  { type: 'container', u: 224, v: 119, r: 1.5, size: [6, 3], tint: 1 },
  { type: 'container', u: -300, v: 122, r: 0.1, size: [6, 3], tint: 2 },
  { type: 'container', u: -292, v: 128, r: 0, size: [6, 3] },
];

const TRUCKS = [
  ['truck', 96, 160, 1.57], ['truck', 101, 160, 1.57], ['truck', 106, 160, 1.6], ['truck', 116, 160, 1.55], ['truck', 121, 160, 1.57],
  ['tanker', 132, 161, 1.57], ['tanker', 138, 161, 1.57], ['jeep', 150, 159, 1.57], ['jeep', 154, 159, 1.6], ['jeep', 162, 159, 1.57],
  ['truck', 180, 178, 0.1], ['truck', 180, 186, 0], ['jeep', 170, 196, 2.4], ['tanker', -212, 30, 0.3], ['truck', -96, 58, 2.9],
  ['jeep', -18, 32, 0.8], ['tanker', 214, -10, 3], ['jeep', 72, 60, 1.3], ['truck', 40, 139, 0], ['truck', 24, 139.4, 0.02],
  ['jeep', 102.5, 60, 1.57], ['truck', 102.6, 262, 1.57], ['jeep', -44, 160, 0.6], ['truck', 50, 166, 1.9], ['truck', -300, 291.5, 0], ['jeep', 102.5, 350, 1.57],
  ['truck', 502.5, 200, 1.57], ['truck', 502.6, 330, 1.57], ['tanker', 640, -14, 0.2], ['truck', -620, 34, 2.8], ['jeep', -502.4, 240, 1.57], ['tanker', -700, -40, 0.4],
];
for (const [type, u, v, r] of TRUCKS) SCENERY.push({ type, u, v, r, size: [8, 3] });

export const PARKED = [
  { jet: 'su35', u: -276, v: -20, r: Math.PI },
  { jet: 'su35', u: -250, v: -20, r: Math.PI },
  { jet: 'su35', u: -224, v: -20, r: Math.PI },
  { jet: 'f15e', u: -120, v: -16, r: Math.PI },
  { jet: 'f15e', u: -92, v: -16, r: Math.PI },
  { jet: 'su35', u: 8, v: -26, r: Math.PI * 0.93 },
  { jet: 'f15e', u: 160, v: -34, r: Math.PI },
  { jet: 'f15e', u: 190, v: -34, r: Math.PI },
  { jet: 'su35', u: 220, v: -34, r: Math.PI },
  { jet: 'su35', u: -152, v: 92, r: Math.PI, inside: true },
  { jet: 'f15e', u: -56, v: 94, r: Math.PI, inside: true },
  { jet: 'su35', u: 584, v: 92, r: Math.PI, inside: true },
  { jet: 'f15e', u: 680, v: 94, r: Math.PI, inside: true },
  { jet: 'f15e', u: 560, v: -30, r: Math.PI },
  { jet: 'f15e', u: 590, v: -30, r: Math.PI },
  { jet: 'su35', u: 712, v: -30, r: Math.PI },
  { jet: 'su35', u: 740, v: -30, r: Math.PI },
  { jet: 'su35', u: -740, v: -24, r: Math.PI },
  { jet: 'su35', u: -712, v: -24, r: Math.PI },
];

export const FLOODS = [
  [-316, -66], [-316, 60], [-200, 62], [-103, 62], [-6, 64], [92, -66], [92, 66], [122, 10], [232, 12], [342, -66], [342, 10],
  [-72, 148], [72, 148], [-72, 276], [72, 276], [200, 146], [-170, 262], [240, 128], [366, 240],
  [506, -66], [778, -66], [506, 60], [778, 60], [632, 62], [-778, -66], [-534, -66], [-778, 46], [-534, 46], [536, 160], [660, 160], [-536, 150], [-440, 364],
];

export const TARGETS = [
  { id: 'gun-1', kind: 'gun', name: 'AA gun 1', u: -462, v: -128, r: 0 },
  { id: 'gun-2', kind: 'gun', name: 'AA gun 2', u: 462, v: -128, r: 0 },
  { id: 'gun-3', kind: 'gun', name: 'AA gun 3', u: -446, v: 268, r: 0 },
  { id: 'gun-4', kind: 'gun', name: 'AA gun 4', u: 446, v: 262, r: 0 },
  { id: 'gun-5', kind: 'gun', name: 'AA gun 5', u: 106, v: -108, r: 0 },
  { id: 'gun-6', kind: 'gun', name: 'Canyon gun 1', outer: 0 },
  { id: 'gun-7', kind: 'gun', name: 'Canyon gun 2', outer: 1 },
  { id: 'gun-8', kind: 'gun', name: 'Canyon gun 3', outer: 2 },
  { id: 'gun-9', kind: 'gun', name: 'AA gun 6', u: -752, v: -300, r: 0 },
  { id: 'gun-10', kind: 'gun', name: 'AA gun 7', u: 752, v: -300, r: 0 },
  { id: 'gun-11', kind: 'gun', name: 'AA gun 8', u: -740, v: 440, r: 0 },
  { id: 'gun-12', kind: 'gun', name: 'AA gun 9', u: 740, v: 440, r: 0 },
  { id: 'sam-1', kind: 'sam', name: 'SAM site 1', u: -430, v: 88, r: -HALF },
  { id: 'sam-2', kind: 'sam', name: 'SAM site 2', u: 416, v: 90, r: HALF },
  { id: 'sam-3', kind: 'sam', name: 'Canyon SAM', outer: 3 },
  { id: 'sam-4', kind: 'sam', name: 'SAM site 3', u: 0, v: -300, r: Math.PI },
  { id: 'sam-5', kind: 'sam', name: 'SAM site 4', u: -690, v: 236, r: -HALF },
  { id: 'radar', kind: 'radar', name: 'Radar 1', u: 236, v: 262, r: 0.3 },
  { id: 'radar-2', kind: 'radar', name: 'Radar 2', u: -610, v: 380, r: -0.6 },
  { id: 'hangar-1', kind: 'hangar', name: 'Hangar 1', u: -248, v: 98, r: 0 },
  { id: 'hangar-2', kind: 'hangar', name: 'Hangar 2', u: -152, v: 98, r: 0 },
  { id: 'hangar-3', kind: 'hangar', name: 'Hangar 3', u: -56, v: 98, r: 0 },
  { id: 'hangar-4', kind: 'hangar', name: 'Hangar 4', u: 584, v: 98, r: 0 },
  { id: 'hangar-5', kind: 'hangar', name: 'Hangar 5', u: 680, v: 98, r: 0 },
  { id: 'fuel', kind: 'fuel', name: 'Fuel depot 1', u: 300, v: 190, r: 0 },
  { id: 'fuel-2', kind: 'fuel', name: 'Fuel depot 2', u: 610, v: 380, r: 0 },
  { id: 'bunker', kind: 'bunker', name: 'Command bunker', u: BUNKER.u, v: BUNKER.v, r: 0 },
];

const FOOTPRINT = { gun: [17, 17], sam: [21, 21], radar: [17, 17], hangar: [69, 56], fuel: [76, 64], bunker: [66, 58] };

export function padHeight(x, z, heading, width, depth) {
  const c = Math.cos(heading);
  const s = Math.sin(heading);
  let top = -1e9;
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      const a = (i * width) / 2;
      const b = (j * depth) / 2;
      top = Math.max(top, terrainHeight(x + a * c + b * s, z - a * s + b * c));
    }
  }
  return top;
}

const ROUTE_STEP = 130;
const ROUTE_LENGTH = 7600;

function traceRoute(approach) {
  let heading = approach.angle;
  let x = BASE_SITE.x + Math.cos(heading) * 1150;
  let z = BASE_SITE.z + Math.sin(heading) * 1150;
  const route = [{ x, z, along: 1150 }];
  for (let run = 1150 + ROUTE_STEP; run <= ROUTE_LENGTH; run += ROUTE_STEP) {
    const outward = Math.atan2(z - BASE_SITE.z, x - BASE_SITE.x);
    let best = Infinity;
    let turn = 0;
    for (let k = -6; k <= 6; k++) {
      const a = heading + k * 0.15;
      const dx = Math.cos(a);
      const dz = Math.sin(a);
      let cost = Math.abs(k) * 5 + (1 - Math.cos(a - outward)) * 55;
      for (let d = 120; d <= 480; d += 120) cost += terrainHeight(x + dx * d, z + dz * d) * 0.35;
      if (cost < best) {
        best = cost;
        turn = k * 0.15;
      }
    }
    heading += turn * 0.6;
    x += Math.cos(heading) * ROUTE_STEP;
    z += Math.sin(heading) * ROUTE_STEP;
    route.push({ x, z, along: run });
  }
  return route;
}

function findApproaches() {
  const list = [];
  for (let i = 0; i < 32; i++) {
    const angle = (i / 32) * Math.PI * 2;
    const route = traceRoute({ angle });
    const end = route[route.length - 1];
    const reach = Math.hypot(end.x - BASE_SITE.x, end.z - BASE_SITE.z);
    let sum = 0;
    for (const p of route) sum += terrainHeight(p.x, p.z);
    list.push({ angle, route, end, cost: sum / route.length + Math.max(0, 6000 - reach) * 0.6 });
  }
  list.sort((a, b) => a.cost - b.cost);
  const picked = [];
  for (let gap = 3200; picked.length < 3 && gap > 0; gap -= 1500) {
    for (const c of list) {
      if (picked.length === 3) break;
      if (picked.every((p) => Math.hypot(p.end.x - c.end.x, p.end.z - c.end.z) > gap)) picked.push(c);
    }
  }
  return picked;
}

export function routePoint(approach, along) {
  const i = Math.round((along - 1150) / ROUTE_STEP);
  return approach.route[Math.min(approach.route.length - 1, Math.max(0, i))];
}

function findPost(approach, near, far, taken) {
  let best = null;
  let bestScore = -Infinity;
  for (let d = near; d <= far; d += ROUTE_STEP) {
    const at = routePoint(approach, d);
    const next = routePoint(approach, d + ROUTE_STEP);
    const floor = terrainHeight(at.x, at.z);
    const l = Math.hypot(next.x - at.x, next.z - at.z) || 1;
    const nx = -(next.z - at.z) / l;
    const nz = (next.x - at.x) / l;
    for (let s = -640; s <= 640; s += 40) {
      const x = at.x + nx * s;
      const z = at.z + nz * s;
      if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < 700)) continue;
      const h = terrainHeight(x, z);
      let relief = 0;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        relief = Math.max(relief, Math.abs(terrainHeight(x + Math.cos(a) * 14, z + Math.sin(a) * 14) - h));
      }
      const above = h - floor;
      const score = Math.min(Math.max(above, 0), 220) * 0.4 - relief * 14 - Math.abs(s) * 0.05;
      if (score > bestScore) {
        bestScore = score;
        best = { x, z };
      }
    }
  }
  return best;
}

export function planBase() {
  const approaches = findApproaches();
  const posts = [];
  approaches.forEach((a, i) => posts.push(findPost(a, 1700 + i * 150, 2700 + i * 150, posts)));
  posts.push(findPost(approaches[0], 2900, 3800, posts));
  const point = { x: 0, z: 0 };
  const targets = TARGETS.map((def) => {
    const place = def.outer === undefined ? toWorld(def.u, def.v, point) : posts[def.outer];
    const heading = def.outer === undefined ? BASE_HEADING + def.r : Math.atan2(place.x - BASE_SITE.x, place.z - BASE_SITE.z);
    const [w, d] = FOOTPRINT[def.kind];
    return { ...def, x: place.x, z: place.z, heading, y: padHeight(place.x, place.z, heading, w, d) + 0.4 };
  });
  const scenery = SCENERY.map((def) => {
    const place = toWorld(def.u, def.v, point);
    const heading = BASE_HEADING + def.r;
    const flat = def.size[0] < 9 && def.type !== 'watchtower';
    const y = flat ? terrainHeight(place.x, place.z) + 0.42 : padHeight(place.x, place.z, heading, def.size[0], def.size[1]) + 0.3;
    return { ...def, x: place.x, z: place.z, heading, y };
  });
  return { approaches, targets, scenery };
}
