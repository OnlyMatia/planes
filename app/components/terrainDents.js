export const DENT_SIZE = 128;
export const DENT_CELL = 64;
export const DENT_REACH = 2.4;
export const DENT_SHAPE = 1.75;
export const DENT_STRETCH = 1.9;
export const DENT_FLOOR = 25;

const WORLD = 40960;
const CELLS = WORLD / DENT_CELL;
const SLOTS = 8192;
const LIST = SLOTS * 4;
const LIST_MAX = 16384;
const ITEMS = LIST + LIST_MAX;
const CRATERS = 512;
const MARKS = 384;
const TOTAL = CRATERS + MARKS;
const PER_CELL = 28;
const STRIDE = 16;

export const DENT_ROWS = { list: SLOTS / DENT_SIZE, items: ITEMS / 4 / DENT_SIZE };

export const dents = { count: 0, marks: 0, used: 0, dirty: false, urgent: false, data: new Float32Array(DENT_SIZE * DENT_SIZE * 4) };

const data = dents.data;
const stamp = new Float64Array(TOTAL);
const cells = new Map();
let craterNext = 0;
let markNext = 0;
let tick = 0;

function item(id) {
  return ITEMS + id * STRIDE;
}

function span(d) {
  const w = d % WORLD;
  return w > WORLD / 2 ? w - WORLD : w < -WORLD / 2 ? w + WORLD : w;
}

function hash(cx, cz) {
  return (cx * 73 + cz * 179) & (SLOTS - 1);
}

function write(id, x, z, radius, depth, seed, scorch, heat, birth, dir) {
  const o = item(id);
  const stretch = dir ? DENT_STRETCH : 1;
  data[o] = x;
  data[o + 1] = z;
  data[o + 2] = radius;
  data[o + 3] = radius * DENT_REACH * stretch;
  data[o + 4] = depth;
  data[o + 5] = seed;
  data[o + 6] = scorch;
  data[o + 7] = heat;
  data[o + 8] = birth;
  data[o + 9] = dir ? dir.x : 1;
  data[o + 10] = dir ? dir.z : 0;
  data[o + 11] = stretch;
  stamp[id] = ++tick;
}

export function addDent(x, z, radius, depth, scorch, heat, birth, dir) {
  const id = craterNext;
  craterNext = (craterNext + 1) % CRATERS;
  if (dents.count < CRATERS) dents.count++;
  write(id, x, z, radius, depth, Math.random(), scorch, heat, birth, dir);
  buildDents();
  return id;
}

export function deepen(id, radius, depth, scorch, heat, birth) {
  const o = item(id);
  data[o + 2] = radius;
  data[o + 3] = radius * DENT_REACH * data[o + 11];
  data[o + 4] = depth;
  data[o + 6] = Math.max(data[o + 6], scorch);
  data[o + 7] = heat;
  data[o + 8] = birth;
  stamp[id] = ++tick;
  buildDents();
}

export function addMark(x, z, radius, amount, heat, birth) {
  const first = Math.max(0, dents.marks - MARKS);
  for (let k = 0; k < Math.min(24, dents.marks - first); k++) {
    const id = CRATERS + ((markNext - 1 - k + MARKS * 2) % MARKS);
    const o = item(id);
    const dx = span(x - data[o]);
    const dz = span(z - data[o + 1]);
    const near = data[o + 2] * 0.55;
    if (dx * dx + dz * dz > near * near) continue;
    data[o + 6] = Math.min(1, data[o + 6] + amount * 0.5);
    data[o + 7] = Math.max(heat, data[o + 7] * 0.7);
    data[o + 8] = birth;
    dents.dirty = true;
    return;
  }
  const id = CRATERS + markNext;
  markNext = (markNext + 1) % MARKS;
  if (dents.marks < MARKS) dents.marks++;
  write(id, x, z, radius, 0, Math.random(), amount, heat, birth, null);
  dents.dirty = true;
}

function gather(from, to) {
  for (let id = from; id < to; id++) {
    const o = item(id);
    const reach = data[o + 3];
    const x0 = Math.floor((data[o] - reach) / DENT_CELL);
    const x1 = Math.floor((data[o] + reach) / DENT_CELL);
    const z0 = Math.floor((data[o + 1] - reach) / DENT_CELL);
    const z1 = Math.floor((data[o + 1] + reach) / DENT_CELL);
    for (let j = z0; j <= z1; j++) {
      for (let i = x0; i <= x1; i++) {
        const nx = Math.max(Math.abs((i + 0.5) * DENT_CELL - data[o]) - DENT_CELL / 2, 0);
        const nz = Math.max(Math.abs((j + 0.5) * DENT_CELL - data[o + 1]) - DENT_CELL / 2, 0);
        if (nx * nx + nz * nz > reach * reach) continue;
        const key = (((j % CELLS) + CELLS) % CELLS) * CELLS + (((i % CELLS) + CELLS) % CELLS);
        const list = cells.get(key);
        if (list) list.push(id);
        else cells.set(key, [id]);
      }
    }
  }
}

function newest(a, b) {
  const ca = a < CRATERS ? 1 : 0;
  const cb = b < CRATERS ? 1 : 0;
  return cb - ca || stamp[b] - stamp[a];
}

export function buildDents() {
  cells.clear();
  data.fill(0, 0, ITEMS);
  gather(0, dents.count);
  gather(CRATERS, CRATERS + dents.marks);
  let at = 0;
  let used = 0;
  for (const [key, list] of cells) {
    if (list.length > 1) list.sort(newest);
    const n = Math.min(list.length, PER_CELL);
    if (at + n > LIST_MAX || used > SLOTS * 0.8) break;
    const cx = key % CELLS;
    const cz = (key - cx) / CELLS;
    let h = hash(cx, cz);
    while (data[h * 4 + 3] > 0) h = (h + 1) & (SLOTS - 1);
    data[h * 4] = cx;
    data[h * 4 + 1] = cz;
    data[h * 4 + 2] = at;
    data[h * 4 + 3] = n;
    for (let k = 0; k < n; k++) data[LIST + at++] = list[k];
    used++;
  }
  dents.used = dents.count + dents.marks;
  dents.dirty = false;
  dents.urgent = true;
}

export function resetDents() {
  dents.count = 0;
  dents.marks = 0;
  craterNext = 0;
  markNext = 0;
  buildDents();
}

function slot(x, z) {
  const cx = ((Math.floor(x / DENT_CELL) % CELLS) + CELLS) % CELLS;
  const cz = ((Math.floor(z / DENT_CELL) % CELLS) + CELLS) % CELLS;
  let h = hash(cx, cz);
  while (data[h * 4 + 3] > 0) {
    if (data[h * 4] === cx && data[h * 4 + 1] === cz) return h * 4;
    h = (h + 1) & (SLOTS - 1);
  }
  return -1;
}

export function dentProfile(t, depth) {
  if (t >= DENT_SHAPE) return 0;
  const e = (t - 1.1) / 0.25;
  const k = t <= 1.3 ? 0 : (t - 1.3) / (DENT_SHAPE - 1.3);
  const rim = 0.26 * depth * Math.exp(-e * e) * (1 - k * k * (3 - 2 * k));
  return t < 1 ? rim - depth * Math.pow(1 - t * t, 1.25) : rim;
}

function distanceIn(o, x, z) {
  const dx = span(x - data[o]);
  const dz = span(z - data[o + 1]);
  const reach = data[o + 3];
  if (dx * dx + dz * dz > reach * reach) return 100;
  const a = (dx * data[o + 9] + dz * data[o + 10]) / data[o + 11];
  const b = dz * data[o + 9] - dx * data[o + 10];
  const d = Math.sqrt(a * a + b * b);
  const q = Math.atan2(b, a);
  const s = data[o + 5] * 6.2831853;
  const wob = 1 + 0.085 * Math.sin(3 * q + s) + 0.055 * Math.sin(5 * q + s * 2.7) + 0.035 * Math.sin(9 * q + s * 5.1);
  return d / (data[o + 2] * wob);
}

export function dentAt(x, z) {
  const c = slot(x, z);
  if (c < 0) return 0;
  let sum = 0;
  const end = data[c + 2] + data[c + 3];
  for (let k = data[c + 2]; k < end; k++) {
    const id = data[LIST + k];
    if (id >= CRATERS) break;
    const o = item(id);
    const t = distanceIn(o, x, z);
    if (t < DENT_SHAPE) sum += dentProfile(t, data[o + 4]);
  }
  return sum < -DENT_FLOOR ? -DENT_FLOOR : sum > 6 ? 6 : sum;
}

export function clearedAt(x, z, limit) {
  const c = slot(x, z);
  if (c < 0) return false;
  const end = data[c + 2] + data[c + 3];
  for (let k = data[c + 2]; k < end; k++) {
    const id = data[LIST + k];
    if (id >= CRATERS) return false;
    if (distanceIn(item(id), x, z) < limit) return true;
  }
  return false;
}

export function closestDent(x, z, radius) {
  const c = slot(x, z);
  if (c < 0) return -1;
  const end = data[c + 2] + data[c + 3];
  for (let k = data[c + 2]; k < end; k++) {
    const id = data[LIST + k];
    if (id >= CRATERS) return -1;
    const o = item(id);
    if (data[o + 11] > 1) continue;
    const dx = span(x - data[o]);
    const dz = span(z - data[o + 1]);
    const r = Math.max(radius, data[o + 2]) * 0.32;
    if (dx * dx + dz * dz < r * r) return id;
  }
  return -1;
}

export function dentInfo(id) {
  const o = item(id);
  return { radius: data[o + 2], depth: data[o + 4] };
}
