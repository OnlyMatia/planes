import { clearedAt, dentAt, dents } from './terrainDents.js';

const MATERIALS = ['grass', 'forest', 'rock', 'scree', 'gravel', 'snow', 'water', 'canopy'];

const VERSION = '?v=4';
const textures = { maps: `/terrain/maps.webp${VERSION}`, land: `/terrain/land.webp${VERSION}` };
for (const name of MATERIALS) {
  textures[`${name}A`] = `/terrain/${name}_albedo.webp${VERSION}`;
  textures[`${name}N`] = `/terrain/${name}_normal.webp${VERSION}`;
}

export const TERRAIN = {
  size: 2048,
  world: 40960,
  maxHeight: 3600,
  quant: 2,
  heightUrl: `/terrain/height.bin${VERSION}`,
  coverUrl: `/terrain/cover.bin${VERSION}`,
  sceneUrl: `/terrain/scene.bin${VERSION}`,
  placesUrl: `/terrain/places.json${VERSION}`,
  regionSize: 512,
  mapsUrl: `/terrain/maps.webp${VERSION}`,
  materials: MATERIALS,
  textures,
};

export const FOREST = { size: 1024, start: 0.3, full: 0.62, height: 17, line: 0.42 };

export const terrainState = { heights: null, depth: null, forest: null, road: null, region: null, places: null, active: false };

export const BASE_SITE = { x: 9200, z: -5200, radius: 800 };

const N = TERRAIN.size;
const MASK = N - 1;
const INV_CELL = TERRAIN.size / TERRAIN.world;
const FN = FOREST.size;
const FMASK = FN - 1;
const INV_FCELL = FN / TERRAIN.world;

export function decodeHeights(bytes) {
  const n = TERRAIN.size;
  const count = n * n;
  const values = new Int32Array(count);
  for (let j = 0, k = 0; j < n; j++) {
    for (let i = 0; i < n; i++, k++) {
      const zig = bytes[k] | (bytes[count + k] << 8);
      const r = (zig >>> 1) ^ -(zig & 1);
      let pred = 0;
      if (j === 0) pred = i === 0 ? 0 : values[k - 1];
      else if (i === 0) pred = values[k - n];
      else pred = values[k - 1] + values[k - n] - values[k - n - 1];
      values[k] = pred + r;
    }
  }
  const scale = (TERRAIN.quant * TERRAIN.maxHeight) / 65535;
  const out = new Float32Array(count);
  for (let k = 0; k < count; k++) out[k] = values[k] * scale;
  return out;
}

function decodePlane(bytes, offset, n) {
  const out = new Uint8Array(n * n);
  for (let j = 0, k = 0; j < n; j++) {
    let left = j === 0 ? 0 : out[k - n];
    for (let i = 0; i < n; i++, k++) {
      left = (left + bytes[offset + k]) & 255;
      out[k] = left;
    }
  }
  return out;
}

export function decodeCover(bytes) {
  return { depth: decodePlane(bytes, 0, N), forest: decodePlane(bytes, N * N, FN) };
}

export function decodeScene(bytes) {
  const q = TERRAIN.regionSize;
  const area = N * N;
  return {
    road: [decodePlane(bytes, 0, N), decodePlane(bytes, area, N)],
    region: [0, 1, 2, 3].map((k) => decodePlane(bytes, area * 2 + k * q * q, q)),
  };
}

async function places() {
  const res = await fetch(TERRAIN.placesUrl);
  if (!res.ok) throw new Error(`terrain ${res.status}`);
  return res.json();
}

async function unpack(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`terrain ${res.status}`);
  const buffer = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return new Uint8Array(buffer);
}

let loading = null;

export function loadTerrain(url = TERRAIN.heightUrl) {
  if (terrainState.heights) return Promise.resolve(terrainState.heights);
  if (!loading) {
    loading = Promise.all([unpack(url), unpack(TERRAIN.coverUrl), unpack(TERRAIN.sceneUrl), places()])
      .then(([heightBytes, coverBytes, sceneBytes, list]) => {
        const scene = decodeScene(sceneBytes);
        terrainState.road = scene.road;
        terrainState.region = scene.region;
        terrainState.places = list;
        const cover = decodeCover(coverBytes);
        terrainState.depth = cover.depth;
        terrainState.forest = cover.forest;
        terrainState.heights = decodeHeights(heightBytes);
        return terrainState.heights;
      })
      .catch((err) => {
        loading = null;
        throw err;
      });
  }
  return loading;
}

export function terrainHeight(x, z) {
  if (!terrainState.active) return -1e9;
  const h = surfaceHeight(x, z);
  if (dents.count === 0) return h;
  const d = dentAt(x, z);
  if (d >= 0) return h + d;
  return h + Math.max(d, Math.min(waterLevelDepth(x, z), 0));
}

export function surfaceHeight(x, z) {
  const h = terrainState.heights;
  if (h === null) return -1e9;
  const fx = x * INV_CELL - 0.5;
  const fz = z * INV_CELL - 0.5;
  const x0 = Math.floor(fx);
  const z0 = Math.floor(fz);
  const tx = fx - x0;
  const i0 = x0 & MASK;
  const i1 = (x0 + 1) & MASK;
  const j0 = (z0 & MASK) * N;
  const j1 = ((z0 + 1) & MASK) * N;
  const p = h[j0 + i0];
  const q = h[j1 + i0];
  const a = p + (h[j0 + i1] - p) * tx;
  const b = q + (h[j1 + i1] - q) * tx;
  return a + (b - a) * (fz - z0);
}

export function waterDepthAt(x, z) {
  const depth = waterLevelDepth(x, z);
  return dents.count === 0 || depth < -28 ? depth : depth - dentAt(x, z);
}

export function waterLevelDepth(x, z) {
  const d = terrainState.depth;
  if (d === null || !terrainState.active) return -32;
  const fx = x * INV_CELL - 0.5;
  const fz = z * INV_CELL - 0.5;
  const x0 = Math.floor(fx);
  const z0 = Math.floor(fz);
  const tx = fx - x0;
  const i0 = x0 & MASK;
  const i1 = (x0 + 1) & MASK;
  const j0 = (z0 & MASK) * N;
  const j1 = ((z0 + 1) & MASK) * N;
  const a = d[j0 + i0] + (d[j0 + i1] - d[j0 + i0]) * tx;
  const b = d[j1 + i0] + (d[j1 + i1] - d[j1 + i0]) * tx;
  return (a + (b - a) * (fz - z0) - 128) * 0.25;
}

export function waterAt(x, z) {
  return waterDepthAt(x, z) > 0;
}

export function forestAt(x, z) {
  const f = terrainState.forest;
  if (f === null || !terrainState.active) return 0;
  if (dents.count > 0 && clearedAt(x, z, 1.4)) return 0;
  const fx = x * INV_FCELL - 0.5;
  const fz = z * INV_FCELL - 0.5;
  const x0 = Math.floor(fx);
  const z0 = Math.floor(fz);
  const tx = fx - x0;
  const i0 = x0 & FMASK;
  const i1 = (x0 + 1) & FMASK;
  const j0 = (z0 & FMASK) * FN;
  const j1 = ((z0 + 1) & FMASK) * FN;
  const a = f[j0 + i0] + (f[j0 + i1] - f[j0 + i0]) * tx;
  const b = f[j1 + i0] + (f[j1 + i1] - f[j1 + i0]) * tx;
  return (a + (b - a) * (fz - z0)) / 252;
}

export function treeTopAt(x, z) {
  const d = forestAt(x, z);
  if (d <= FOREST.line) return 0;
  const t = Math.min((d - FOREST.line) / (FOREST.full - FOREST.line), 1);
  return FOREST.height * (0.55 + 0.45 * t);
}

const SPAN = 160;
const CELLS = TERRAIN.world / SPAN;
let sites = null;

function addSite(list, x, z, yaw, half, deep, top) {
  list.push(x, z, Math.cos(yaw), Math.sin(yaw), half, deep, top);
}

export function buildSites(places) {
  const list = [];
  for (const [x, y, z, yaw, kind, w, d, tall] of places.houses) addSite(list, x, z, yaw, w / 2, d / 2, y + (kind === 2 ? tall * 1.36 : kind === 3 ? tall : tall + d * 0.36));
  for (const [x, y, z, r, tall] of places.spires) addSite(list, x, z, 0, -r * 0.8, 0, y + tall);
  for (const [x, y, z, yaw, half, tall] of places.arches) {
    for (const s of [-1, 1]) addSite(list, x + Math.cos(yaw) * half * s, z + Math.sin(yaw) * half * s, 0, -half * 0.2, 0, y + tall * 0.8);
  }
  for (const [x, y, z] of places.pylons) addSite(list, x, z, 0, -2.4, 0, y + 33);
  const light = places.lighthouse;
  addSite(list, light.x, light.z, 0, -4.5, 0, light.y + 36);
  const dam = places.dam;
  addSite(list, dam.x + dam.dx * 28, dam.z + dam.dz * 28, Math.atan2(dam.dx, -dam.dz), 270, 13, dam.crest + 5);
  const count = list.length / 7;
  const data = Float32Array.from(list);
  const cells = Array.from({ length: CELLS * CELLS }, () => null);
  for (let k = 0; k < count; k++) {
    const o = k * 7;
    const reach = data[o + 4] < 0 ? -data[o + 4] : Math.hypot(data[o + 4], data[o + 5]);
    const x0 = Math.floor((data[o] - reach) / SPAN);
    const x1 = Math.floor((data[o] + reach) / SPAN);
    const z0 = Math.floor((data[o + 1] - reach) / SPAN);
    const z1 = Math.floor((data[o + 1] + reach) / SPAN);
    for (let j = z0; j <= z1; j++) {
      for (let i = x0; i <= x1; i++) {
        const c = (j & (CELLS - 1)) * CELLS + (i & (CELLS - 1));
        (cells[c] ||= []).push(o);
      }
    }
  }
  return { data, cells: cells.map((c) => (c ? Int32Array.from(c) : null)) };
}

export function obstacleTopAt(x, z) {
  if (!terrainState.active || !terrainState.places) return 0;
  if (!sites) sites = buildSites(terrainState.places);
  const cell = sites.cells[(Math.floor(z / SPAN) & (CELLS - 1)) * CELLS + (Math.floor(x / SPAN) & (CELLS - 1))];
  if (cell === null) return 0;
  const d = sites.data;
  let top = -1e9;
  for (let k = 0; k < cell.length; k++) {
    const o = cell[k];
    if (d[o + 6] <= top) continue;
    let dx = x - d[o];
    let dz = z - d[o + 1];
    dx -= TERRAIN.world * Math.round(dx / TERRAIN.world);
    dz -= TERRAIN.world * Math.round(dz / TERRAIN.world);
    const half = d[o + 4];
    if (half < 0) {
      if (dx * dx + dz * dz > half * half) continue;
    } else {
      if (Math.abs(dx * d[o + 2] + dz * d[o + 3]) > half) continue;
      if (Math.abs(dz * d[o + 2] - dx * d[o + 3]) > d[o + 5]) continue;
    }
    top = d[o + 6];
  }
  return top < 0 ? 0 : Math.max(0, top - surfaceHeight(x, z));
}

export function groundClearance(p) {
  return p.y - terrainHeight(p.x, p.z);
}

export function segmentBlockedByTerrain(a, b) {
  if (!terrainState.active || !terrainState.heights) return false;
  if (a.y > TERRAIN.maxHeight && b.y > TERRAIN.maxHeight) return false;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const steps = Math.min(Math.max(Math.ceil(distance / 60), 4), 48);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const y = a.y + dy * t;
    if (y > TERRAIN.maxHeight) continue;
    if (y < terrainHeight(a.x + dx * t, a.z + dz * t)) return true;
  }
  return false;
}
