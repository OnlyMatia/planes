import * as terrain from './terrain.js';

const { TERRAIN, terrainHeight, terrainState, waterAt } = terrain;

export const TILE = 256;
export const LEVELS = [80, 40, 20, 10, 5];
export const RELIEF_GRID = 1024;
export const RELIEF_CELL = TERRAIN.world / RELIEF_GRID;

const PAD = TILE + 2;
const MASK = RELIEF_GRID - 1;
const BROAD = 128;
const BROAD_STEP = RELIEF_GRID / BROAD;
const NODE = TERRAIN.world / TERRAIN.size;
const TILE_LIMIT = 110;
const WATER = 1;
const WOOD = 2;
const TREE_CLEARANCE = 3;
const BLOCK = 16;
const PEAK_REACH = 3;
const PEAK_MIN = 1700;
const CONTOURS = [0, 500, 250, 100, 50];
const MAJORS = [0, 1000, 1000, 500, 250];
const EXAGGERATION = [1.6, 1.35, 1.15, 1.05, 1];

const STOPS = [
  [0, 58, 78, 56],
  [500, 74, 92, 60],
  [1000, 96, 104, 68],
  [1500, 116, 110, 80],
  [2000, 124, 116, 98],
  [2600, 138, 134, 126],
  [3200, 158, 158, 156],
  [4000, 172, 174, 176],
];

export const relief = { ready: false, height: null, shade: null, cover: null, broad: null, peaks: [] };

const ramp = new Float32Array(401 * 3);
for (let i = 0; i <= 400; i++) {
  const h = i * 10;
  let k = 0;
  while (k < STOPS.length - 2 && h > STOPS[k + 1][0]) k++;
  const a = STOPS[k];
  const b = STOPS[k + 1];
  const t = Math.min(1, Math.max(0, (h - a[0]) / (b[0] - a[0])));
  for (let c = 0; c < 3; c++) ramp[i * 3 + c] = a[c + 1] + (b[c + 1] - a[c + 1]) * t;
}

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const wrapTo = (i, n) => ((i % n) + n) % n;

function hillshade(du, dv) {
  const len = Math.sqrt(du * du + dv * dv + 1);
  const main = Math.max(0, (0.5254 * du + 0.5254 * dv + 0.6691) / len);
  const fill = Math.max(0, (-0.45 * du + 0.45 * dv + 0.7714) / len);
  return (main * 0.8 + fill * 0.2) / 0.6896;
}

function hasTrees(probe, x, z) {
  if (!probe) return false;
  return probe(x, z) > TREE_CLEARANCE;
}

function* buildCoarse() {
  const n = RELIEF_GRID;
  const height = new Int16Array(n * n);
  const shade = new Uint8Array(n * n);
  const cover = new Uint8Array(n * n);
  const probe = Reflect.get(terrain, 'treeTopAt');
  const q = RELIEF_CELL / 4;
  for (let j = 0, k = 0; j < n; j++) {
    const z = -(j + 0.5) * RELIEF_CELL;
    for (let i = 0; i < n; i++, k++) {
      const x = -(i + 0.5) * RELIEF_CELL;
      height[k] = (terrainHeight(x - q, z - q) + terrainHeight(x + q, z - q) + terrainHeight(x - q, z + q) + terrainHeight(x + q, z + q)) / 4;
      if (waterAt(x - q, z - q) || waterAt(x + q, z + q) || waterAt(x + q, z - q) || waterAt(x - q, z + q)) cover[k] = WATER;
      else if (hasTrees(probe, x, z)) cover[k] = WOOD;
      if ((i & 255) === 255) yield;
    }
  }

  let broad = new Float32Array(BROAD * BROAD);
  for (let j = 0; j < BROAD; j++) {
    for (let i = 0; i < BROAD; i++) {
      let sum = 0;
      for (let b = 0; b < BROAD_STEP; b++) for (let a = 0; a < BROAD_STEP; a++) sum += height[(j * BROAD_STEP + b) * n + i * BROAD_STEP + a];
      broad[j * BROAD + i] = sum / (BROAD_STEP * BROAD_STEP);
    }
    if ((j & 15) === 15) yield;
  }
  for (let pass = 0; pass < 2; pass++) {
    const next = new Float32Array(BROAD * BROAD);
    for (let j = 0; j < BROAD; j++) {
      for (let i = 0; i < BROAD; i++) {
        let sum = 0;
        for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) sum += broad[wrapTo(j + b, BROAD) * BROAD + wrapTo(i + a, BROAD)];
        next[j * BROAD + i] = sum / 25;
      }
      if ((j & 15) === 15) yield;
    }
    broad = next;
  }

  const inv = EXAGGERATION[1] / (2 * RELIEF_CELL);
  for (let j = 0; j < n; j++) {
    const up = ((j - 1) & MASK) * n;
    const down = ((j + 1) & MASK) * n;
    const row = j * n;
    for (let i = 0; i < n; i++) {
      const du = (height[row + ((i + 1) & MASK)] - height[row + ((i - 1) & MASK)]) * inv;
      const dv = (height[down + i] - height[up + i]) * inv;
      shade[row + i] = Math.min(255, hillshade(du, dv) * 150);
    }
    if ((j & 7) === 7) yield;
  }

  const blocks = n / BLOCK;
  const best = new Int32Array(blocks * blocks);
  for (let j = 0; j < blocks; j++) {
    for (let i = 0; i < blocks; i++) {
      let top = (j * BLOCK) * n + i * BLOCK;
      for (let b = 0; b < BLOCK; b++) {
        for (let a = 0; a < BLOCK; a++) {
          const k = (j * BLOCK + b) * n + i * BLOCK + a;
          if (height[k] > height[top]) top = k;
        }
      }
      best[j * blocks + i] = top;
    }
    if ((j & 7) === 7) yield;
  }
  const peaks = [];
  for (let j = 0; j < blocks; j++) {
    for (let i = 0; i < blocks; i++) {
      const k = best[j * blocks + i];
      if (height[k] < PEAK_MIN) continue;
      let highest = true;
      for (let b = -PEAK_REACH; b <= PEAK_REACH && highest; b++) {
        for (let a = -PEAK_REACH; a <= PEAK_REACH; a++) {
          const other = best[wrapTo(j + b, blocks) * blocks + wrapTo(i + a, blocks)];
          if (height[other] > height[k] || (height[other] === height[k] && other < k)) {
            highest = false;
            break;
          }
        }
      }
      if (!highest) continue;
      const u = ((k & MASK) + 0.5) * RELIEF_CELL;
      const v = ((k / n | 0) + 0.5) * RELIEF_CELL;
      let top = -1e9;
      let pu = u;
      let pv = v;
      for (let b = -3; b <= 3; b++) {
        for (let a = -3; a <= 3; a++) {
          const h = terrainHeight(-(u + a * NODE), -(v + b * NODE));
          if (h > top) {
            top = h;
            pu = u + a * NODE;
            pv = v + b * NODE;
          }
        }
      }
      peaks.push({ u: pu, v: pv, label: Math.round(top).toLocaleString('en-US') });
    }
    if ((j & 7) === 7) yield;
  }

  relief.height = height;
  relief.shade = shade;
  relief.cover = cover;
  relief.broad = broad;
  relief.peaks = peaks;
  relief.ready = true;
}

const field = new Float32Array(PAD * PAD);
const wet = new Float32Array(PAD * PAD);
const wood = new Float32Array(PAD * PAD);
let nodes = null;
let nodeWet = null;
let nodeWood = null;
let across = null;
const NODE_SPAN = Math.ceil((PAD * LEVELS[2]) / NODE) + 5;

function weights(out, k, t) {
  const s = 1 - t;
  out[k] = (s * s * s) / 6;
  out[k + 1] = (3 * t * t * t - 6 * t * t + 4) / 6;
  out[k + 2] = (3 * s * s * s - 6 * s * s + 4) / 6;
  out[k + 3] = (t * t * t) / 6;
}

const colAt = new Int32Array(PAD);
const colW = new Float32Array(PAD * 4);
const rowAt = new Int32Array(PAD);
const rowW = new Float32Array(PAD * 4);

function* spread(source, target, cols, rows) {
  for (let j = 0; j < rows; j++) {
    const from = j * cols;
    for (let i = 0; i < PAD; i++) {
      const c = from + colAt[i];
      const w = i * 4;
      across[j * PAD + i] = source[c] * colW[w] + source[c + 1] * colW[w + 1] + source[c + 2] * colW[w + 2] + source[c + 3] * colW[w + 3];
    }
    if ((j & 31) === 31) yield;
  }
  for (let j = 0; j < PAD; j++) {
    const r = rowAt[j] * PAD;
    const w = j * 4;
    for (let i = 0; i < PAD; i++) {
      target[j * PAD + i] = across[r + i] * rowW[w] + across[r + PAD + i] * rowW[w + 1] + across[r + PAD * 2 + i] * rowW[w + 2] + across[r + PAD * 3 + i] * rowW[w + 3];
    }
    if ((j & 31) === 31) yield;
  }
}

function* sampleFine(res, tx, ty) {
  if (!nodes) {
    nodes = new Float32Array(NODE_SPAN * NODE_SPAN);
    nodeWet = new Float32Array(NODE_SPAN * NODE_SPAN);
    nodeWood = new Float32Array(NODE_SPAN * NODE_SPAN);
    across = new Float32Array(NODE_SPAN * PAD);
  }
  const probe = Reflect.get(terrain, 'treeTopAt');
  const u0 = (tx * TILE - 0.5) * res;
  const v0 = (ty * TILE - 0.5) * res;
  const c0 = Math.floor(u0 / NODE - 0.5) - 1;
  const r0 = Math.floor(v0 / NODE - 0.5) - 1;
  for (let i = 0; i < PAD; i++) {
    const fu = (u0 + i * res) / NODE - 0.5;
    const fv = (v0 + i * res) / NODE - 0.5;
    const cu = Math.floor(fu);
    const cv = Math.floor(fv);
    colAt[i] = cu - 1 - c0;
    rowAt[i] = cv - 1 - r0;
    weights(colW, i * 4, fu - cu);
    weights(rowW, i * 4, fv - cv);
  }
  const cols = Math.min(NODE_SPAN, colAt[PAD - 1] + 4);
  const rows = Math.min(NODE_SPAN, rowAt[PAD - 1] + 4);
  let anyWet = false;
  let anyWood = false;
  for (let j = 0; j < rows; j++) {
    const z = -(r0 + j + 0.5) * NODE;
    for (let i = 0; i < cols; i++) {
      const x = -(c0 + i + 0.5) * NODE;
      const k = j * cols + i;
      nodes[k] = terrainHeight(x, z);
      nodeWet[k] = waterAt(x, z) ? 1 : 0;
      nodeWood[k] = !nodeWet[k] && hasTrees(probe, x, z) ? 1 : 0;
      if (nodeWet[k]) anyWet = true;
      if (nodeWood[k]) anyWood = true;
    }
    yield;
  }
  yield* spread(nodes, field, cols, rows);
  if (anyWet) yield* spread(nodeWet, wet, cols, rows);
  else wet.fill(0);
  if (anyWood) yield* spread(nodeWood, wood, cols, rows);
  else wood.fill(0);
}

function* sampleCoarse(level, tx, ty) {
  const { height, cover } = relief;
  const step = LEVELS[level] / RELIEF_CELL;
  const part = 1 / (step * step);
  for (let j = 0, k = 0; j < PAD; j++) {
    const r = (ty * TILE + j - 1) * step;
    for (let i = 0; i < PAD; i++, k++) {
      const c = (tx * TILE + i - 1) * step;
      let h = 0;
      let w = 0;
      let t = 0;
      for (let b = 0; b < step; b++) {
        const row = ((r + b) & MASK) * RELIEF_GRID;
        for (let a = 0; a < step; a++) {
          const at = row + ((c + a) & MASK);
          h += height[at];
          if (cover[at] === WATER) w += part;
          else if (cover[at] === WOOD) t += part;
        }
      }
      field[k] = h * part;
      wet[k] = w;
      wood[k] = t;
    }
    if ((j & 7) === 7) yield;
  }
}

const STRIP = 8;
let strip = null;

function broadAt(u, v) {
  const span = TERRAIN.world / BROAD;
  const fu = u / span - 0.5;
  const fv = v / span - 0.5;
  const c = Math.floor(fu);
  const r = Math.floor(fv);
  const a = fu - c;
  const b = fv - r;
  const c0 = wrapTo(c, BROAD);
  const c1 = wrapTo(c + 1, BROAD);
  const r0 = wrapTo(r, BROAD) * BROAD;
  const r1 = wrapTo(r + 1, BROAD) * BROAD;
  const g = relief.broad;
  const top = g[r0 + c0] + (g[r0 + c1] - g[r0 + c0]) * a;
  const low = g[r1 + c0] + (g[r1 + c1] - g[r1 + c0]) * a;
  return top + (low - top) * b;
}

function lineAlpha(h, interval, spread, strength) {
  const f = h / interval;
  const d = (Math.abs(f - Math.round(f)) * interval) / Math.max(spread, 1e-4);
  return strength * clamp01(1.15 - d) * clamp01((interval / Math.max(spread, 1e-4) - 3) / 5);
}

function* buildTile(tile) {
  const { level, tx, ty } = tile;
  const res = LEVELS[level];
  if (res >= RELIEF_CELL) yield* sampleCoarse(level, tx, ty);
  else yield* sampleFine(res, tx, ty);

  if (!strip) strip = new ImageData(TILE, STRIP);
  const ctx = tile.canvas.getContext('2d');
  const data = strip.data;
  const slopeInv = 1 / (2 * res);
  const boost = EXAGGERATION[level];
  const interval = CONTOURS[level];
  const major = MAJORS[level];
  const wetAt = res >= RELIEF_CELL ? 0.35 : 0.3;
  for (let y0 = 0; y0 < TILE; y0 += STRIP) {
    for (let y = 0; y < STRIP; y++) {
      const v = (ty * TILE + y0 + y + 0.5) * res;
      for (let x = 0; x < TILE; x++) {
        const k = (y0 + y + 1) * PAD + x + 1;
        const o = (y * TILE + x) * 4;
        const h = field[k];
        const du = (field[k + 1] - field[k - 1]) * slopeInv;
        const dv = (field[k + PAD] - field[k - PAD]) * slopeInv;
        const g = Math.sqrt(du * du + dv * dv);
        const slope = 1 - 1 / Math.sqrt(1 + g * g);
        const base = broadAt((tx * TILE + x + 0.5) * res, v);
        const rise = Math.max(-1, Math.min(1, (h - base) / 520));
        const light = Math.max(0.3, hillshade(du * boost, dv * boost)) * (1 + rise * 0.2);
        const tone = Math.min(400, Math.max(0, Math.round(h / 10))) * 3;
        let r = ramp[tone];
        let gr = ramp[tone + 1];
        let b = ramp[tone + 2];
        const rock = smooth(0.18, 0.36, slope);
        r += (118 - r) * rock * 0.75;
        gr += (108 - gr) * rock * 0.75;
        b += (96 - b) * rock * 0.75;
        const trees = clamp01(wood[k] * 1.4);
        if (trees > 0) {
          r += (38 - r) * trees * 0.72;
          gr += (64 - gr) * trees * 0.72;
          b += (46 - b) * trees * 0.72;
        }
        const snow = smooth(2160, 2460, h) * (1 - smooth(0.4, 0.62, slope));
        r += (214 - r) * snow;
        gr += (222 - gr) * snow;
        b += (230 - b) * snow;
        const shade = 0.22 + 0.66 * Math.min(1.45, light);
        r *= shade;
        gr *= shade;
        b *= shade;
        if (interval) {
          const change = g * res;
          const ink = Math.max(lineAlpha(h, interval, change, 0.34), lineAlpha(h, major, change, 0.62));
          r += (18 - r) * ink;
          gr += (22 - gr) * ink;
          b += (24 - b) * ink;
        }
        const water = clamp01((wet[k] - wetAt) * 6 + 0.5);
        if (water > 0) {
          const deep = smooth(0.4, 1, wet[k]);
          r += (62 - 26 * deep - r) * water;
          gr += (112 - 34 * deep - gr) * water;
          b += (136 - 24 * deep - b) * water;
        }
        data[o] = r;
        data[o + 1] = gr;
        data[o + 2] = b;
        data[o + 3] = 255;
      }
    }
    ctx.putImageData(strip, 0, y0);
    yield;
  }
  tile.ready = true;
}

const tiles = new Map();
const spare = [];
let wanted = [];
let frame = 0;
let job = null;
let jobTile = null;

function evict() {
  let oldest = null;
  for (const tile of tiles.values()) {
    if (tile === jobTile || tile.level < 2 || tile.used >= frame - 1) continue;
    if (!oldest || tile.used < oldest.used) oldest = tile;
  }
  if (!oldest) return;
  tiles.delete(oldest.key);
  spare.push(oldest.canvas);
}

function createTile(key, level, tx, ty) {
  if (tiles.size >= TILE_LIMIT) evict();
  let canvas = spare.pop();
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.width = TILE;
    canvas.height = TILE;
  }
  const tile = { key, level, tx, ty, canvas, ready: false, shownAt: 0, used: frame, rank: 0 };
  tiles.set(key, tile);
  return tile;
}

export function levelTiles(level) {
  return TERRAIN.world / (TILE * LEVELS[level]);
}

export function peekTile(level, tx, ty) {
  const n = levelTiles(level);
  const tile = tiles.get(level * 1e6 + wrapTo(ty, n) * 1000 + wrapTo(tx, n));
  if (!tile || !tile.ready) return null;
  tile.used = frame;
  return tile;
}

export function beginTiles() {
  frame += 1;
  wanted.length = 0;
}

export function wantTile(level, tx, ty, rank) {
  const n = levelTiles(level);
  const wx = wrapTo(tx, n);
  const wy = wrapTo(ty, n);
  const key = level * 1e6 + wy * 1000 + wx;
  const tile = tiles.get(key) || createTile(key, level, wx, wy);
  tile.used = frame;
  if (tile.ready) return tile;
  tile.rank = rank;
  wanted.push(tile);
  return null;
}

function missingTile(level) {
  const n = levelTiles(level);
  for (let k = 0; k < n * n; k++) {
    const key = level * 1e6 + Math.floor(k / n) * 1000 + (k % n);
    const tile = tiles.get(key) || createTile(key, level, k % n, Math.floor(k / n));
    if (!tile.ready) return tile;
  }
  return null;
}

function nextJob() {
  if (!relief.ready) {
    jobTile = null;
    return buildCoarse();
  }
  let pick = missingTile(0);
  if (!pick) for (const tile of wanted) if (!tile.ready && (!pick || tile.rank < pick.rank)) pick = tile;
  if (!pick) pick = missingTile(1);
  jobTile = pick;
  return pick ? buildTile(pick) : null;
}

export function pumpRelief(budget) {
  if (!terrainState.active || !terrainState.heights) return false;
  const end = performance.now() + budget;
  do {
    if (!job) job = nextJob();
    if (!job) return false;
    if (job.next().done) {
      job = null;
      jobTile = null;
    }
  } while (performance.now() < end);
  return true;
}

let idling = false;

export function warmRelief() {
  if (idling || typeof window === 'undefined') return;
  idling = true;
  const later = window.requestIdleCallback ? (fn) => window.requestIdleCallback(fn, { timeout: 120 }) : (fn) => setTimeout(fn, 60);
  const tick = (deadline) => {
    const left = deadline && deadline.timeRemaining ? Math.min(6, Math.max(3, deadline.timeRemaining() - 1)) : 3;
    const waiting = !terrainState.active || !terrainState.heights;
    if (!waiting && !pumpRelief(left)) {
      idling = false;
      return;
    }
    if (waiting) setTimeout(() => later(tick), 500);
    else later(tick);
  };
  later(tick);
}
