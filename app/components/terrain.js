export const TERRAIN = {
  size: 2048,
  world: 40960,
  maxHeight: 3600,
  quant: 2,
  heightUrl: '/terrain/height.bin',
  mapsUrl: '/terrain/maps.webp',
  textures: {
    grassA: '/terrain/grass_albedo.webp',
    grassN: '/terrain/grass_normal.webp',
    rockA: '/terrain/rock_albedo.webp',
    rockN: '/terrain/rock_normal.webp',
    snowA: '/terrain/snow_albedo.webp',
    snowN: '/terrain/snow_normal.webp',
    dirtA: '/terrain/dirt_albedo.webp',
    dirtN: '/terrain/dirt_normal.webp',
    maps: '/terrain/maps.webp',
  },
};

export const terrainState = { heights: null, active: false };

const CELL = TERRAIN.world / TERRAIN.size;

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

let loading = null;

export function loadTerrain(url = TERRAIN.heightUrl) {
  if (terrainState.heights) return Promise.resolve(terrainState.heights);
  if (!loading) {
    loading = fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`terrain ${res.status}`);
        return new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
      })
      .then((buffer) => {
        terrainState.heights = decodeHeights(new Uint8Array(buffer));
        return terrainState.heights;
      })
      .catch((err) => {
        loading = null;
        throw err;
      });
  }
  return loading;
}

function wrap(i, n) {
  const r = i % n;
  return r < 0 ? r + n : r;
}

export function terrainHeight(x, z) {
  const h = terrainState.heights;
  if (!terrainState.active || !h) return -1e9;
  const n = TERRAIN.size;
  const fx = x / CELL - 0.5;
  const fz = z / CELL - 0.5;
  const x0 = Math.floor(fx);
  const z0 = Math.floor(fz);
  const tx = fx - x0;
  const tz = fz - z0;
  const i0 = wrap(x0, n);
  const i1 = wrap(x0 + 1, n);
  const j0 = wrap(z0, n) * n;
  const j1 = wrap(z0 + 1, n) * n;
  const a = h[j0 + i0] + (h[j0 + i1] - h[j0 + i0]) * tx;
  const b = h[j1 + i0] + (h[j1 + i1] - h[j1 + i0]) * tx;
  return a + (b - a) * tz;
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
