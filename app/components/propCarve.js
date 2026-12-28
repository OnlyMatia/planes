import * as THREE from 'three';
import { MeshRay } from './meshRay.js';
import { BARK, CLOTH, GLASS, HAY, METAL, RUST, WOOD } from './propKit.js';

const WOODEN = new Set([WOOD, BARK]);
const METALLIC = new Set([METAL, RUST]);
const SOFT = new Set([CLOTH, HAY]);
const HOLDS = { stone: 540, wood: 240, metal: 980, dirt: 330, cloth: 150, glass: 6 };
const THICK = 0.42;
const SIDES = [[0, -1], [0, 1], [1, -1], [1, 1], [2, -1], [2, 1]];

function cutsFor(lo, hi, cell) {
  const n = Math.max(1, Math.round((hi - lo) / cell));
  return Array.from({ length: n - 1 }, (_, i) => lo + ((hi - lo) * (i + 1)) / n);
}

function layers(box, storeys, cell) {
  if (!storeys?.length) return cutsFor(Math.max(0, box[1]), box[4], cell);
  const cuts = [];
  storeys.forEach((f, i) => {
    if (i > 0) cuts.push(f - 0.3, f + 0.03);
    cuts.push(f + 1.05);
    const next = storeys[i + 1];
    if (!next) for (let y = f + 2.72; y < box[4] - 0.6; y += 1.7) cuts.push(y);
  });
  return cuts.filter((y) => y > 0.4 && y < box[4] - 0.25);
}

function components(position) {
  const count = position.length / 9;
  const root = Int32Array.from({ length: count }, (_, i) => i);
  const find = (i) => {
    while (root[i] !== i) {
      root[i] = root[root[i]];
      i = root[i];
    }
    return i;
  };
  const seen = new Map();
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) {
      const o = i * 9 + k * 3;
      const key = `${Math.round(position[o] * 500)},${Math.round(position[o + 1] * 500)},${Math.round(position[o + 2] * 500)}`;
      const other = seen.get(key);
      if (other === undefined) seen.set(key, i);
      else root[find(i)] = find(other);
    }
  }
  const boxes = new Map();
  for (let i = 0; i < count; i++) {
    const r = find(i);
    let b = boxes.get(r);
    if (!b) boxes.set(r, (b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]));
    for (let k = 0; k < 9; k++) {
      const a = k % 3;
      b[a] = Math.min(b[a], position[i * 9 + k]);
      b[a + 3] = Math.max(b[a + 3], position[i * 9 + k]);
    }
  }
  return Array.from({ length: count }, (_, i) => boxes.get(find(i)));
}

function clearOfWalls(cuts, axis, position, normal) {
  const faces = new Map();
  const count = position.length / 9;
  for (let i = 0; i < count; i++) {
    const o = i * 9;
    if (Math.abs(normal[o + axis]) < 0.8) continue;
    const [p, q] = [0, 1, 2].filter((k) => k !== axis);
    const size = Math.abs((position[o + 3 + p] - position[o + p]) * (position[o + 6 + q] - position[o + q]) - (position[o + 6 + p] - position[o + p]) * (position[o + 3 + q] - position[o + q])) / 2;
    const at = Math.round(position[o + axis] * 50) / 50;
    faces.set(at, (faces.get(at) || 0) + size);
  }
  const big = [...faces].filter(([, size]) => size > 0.9).map(([at]) => at).sort((a, b) => a - b);
  return cuts.map((cut) => {
    let low = Infinity;
    let high = -Infinity;
    for (const at of big) {
      if (Math.abs(at - cut) > THICK) continue;
      low = Math.min(low, at);
      high = Math.max(high, at);
    }
    if (low > cut || high < cut) return cut;
    const [down, up] = [cut - low + 0.05, high - cut + 0.05];
    return down < up ? low - 0.05 : high + 0.05;
  });
}

const slot = (cuts, x) => {
  let i = 0;
  while (i < cuts.length && x >= cuts[i]) i += 1;
  return i;
};

function splitBy(polys, axis, at) {
  const out = [];
  for (const poly of polys) {
    let low = false;
    let high = false;
    for (const p of poly) {
      if (p[axis] < at - 1e-4) low = true;
      else if (p[axis] > at + 1e-4) high = true;
    }
    if (!low || !high) {
      out.push(poly);
      continue;
    }
    const a = [];
    const b = [];
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      const dp = p[axis] - at;
      const dq = q[axis] - at;
      if (dp <= 0) a.push(p);
      if (dp >= 0) b.push(p);
      if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) {
        const t = dp / (dp - dq);
        const m = p.map((x, k) => x + (q[k] - x) * t);
        m[axis] = at;
        a.push(m);
        b.push(m);
      }
    }
    if (a.length > 2) out.push(a);
    if (b.length > 2) out.push(b);
  }
  return out;
}

export class Carving {
  constructor(geometry, { stuff = 'stone', panes = [], storeys = null, cell = 2.4, tall = 1.7 } = {}) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const position = g.attributes.position.array;
    const normal = g.attributes.normal.array;
    const color = g.attributes.color.array;
    const kind = g.attributes.aKind.array;
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    const box = [min.x, min.y, min.z, max.x, max.y, max.z];
    const cuts = [cutsFor(box[0], box[3], cell), layers(box, storeys, tall), cutsFor(box[2], box[5], cell)];
    for (const k of [0, 2]) cuts[k] = clearOfWalls(cuts[k], k, position, normal);
    const parts = components(position);
    const groups = new Map();
    const put = (key, at, tris) => {
      let c = groups.get(key);
      if (!c) groups.set(key, (c = { at, pane: at ? -1 : key, tris: [] }));
      c.tris.push(...tris);
    };
    const count = position.length / 9;
    const size = [cell * 1.25, tall * 1.25, cell * 1.25];
    const span = [box[3] - box[0], box[4] - box[1], box[5] - box[2]];
    for (let i = 0; i < count; i++) {
      const poly = [];
      for (let k = 0; k < 3; k++) {
        const o = i * 9 + k * 3;
        poly.push([position[o], position[o + 1], position[o + 2], normal[o], normal[o + 1], normal[o + 2], color[o], color[o + 1], color[o + 2], kind[i * 3 + k]]);
      }
      const pane = panes.findIndex((q) => poly.every((p) => p[0] >= q[0] - 0.002 && p[1] >= q[1] - 0.002 && p[2] >= q[2] - 0.002 && p[0] <= q[3] + 0.002 && p[1] <= q[4] + 0.002 && p[2] <= q[5] + 0.002));
      if (pane >= 0) {
        put(pane, null, [poly]);
        continue;
      }
      const b = parts[i];
      const whole = [0, 1, 2].every((k) => b[k + 3] - b[k] <= Math.min(size[k], span[k] * 0.8 + 0.01));
      if (whole) {
        const at = [0, 1, 2].map((k) => slot(cuts[k], (b[k] + b[k + 3]) / 2));
        put(`${at}`, at, [poly]);
        continue;
      }
      let polys = [poly];
      for (let k = 0; k < 3; k++) for (const c of cuts[k]) polys = splitBy(polys, k, c);
      for (const q of polys) {
        const at = [0, 1, 2].map((k) => slot(cuts[k], q.reduce((sum, p) => sum + p[k], 0) / q.length));
        const tris = [];
        for (let k = 2; k < q.length; k++) tris.push([q[0], q[k - 1], q[k]]);
        put(`${at}`, at, tris);
      }
    }
    if (g !== geometry) g.dispose();
    const keys = [...groups.keys()].sort((a, b) => (String(a) < String(b) ? -1 : 1));
    const lists = keys.map((k) => groups.get(k));
    const total = lists.reduce((n, c) => n + c.tris.length, 0);
    const out = { position: new Float32Array(total * 9), normal: new Float32Array(total * 9), color: new Float32Array(total * 9), aKind: new Float32Array(total * 3) };
    const owner = new Uint16Array(total);
    this.cells = [];
    let n = 0;
    lists.forEach((c, id) => {
      const lo = [Infinity, Infinity, Infinity];
      const hi = [-Infinity, -Infinity, -Infinity];
      const from = n;
      const mix = {};
      const clear = c.at ? 0 : c.tris.filter((tri) => tri[0][9] === GLASS).length;
      if (clear) c.tris.sort((a, b) => (a[0][9] === GLASS) - (b[0][9] === GLASS));
      for (const tri of c.tris) {
        owner[n] = id;
        tri.forEach((p, k) => {
          for (let q = 0; q < 3; q++) {
            out.position[n * 9 + k * 3 + q] = p[q];
            out.normal[n * 9 + k * 3 + q] = p[q + 3];
            out.color[n * 9 + k * 3 + q] = p[q + 6];
            lo[q] = Math.min(lo[q], p[q]);
            hi[q] = Math.max(hi[q], p[q]);
          }
          out.aKind[n * 3 + k] = p[9];
        });
        const sort = WOODEN.has(tri[0][9]) ? 'wood' : METALLIC.has(tri[0][9]) ? 'metal' : SOFT.has(tri[0][9]) ? 'cloth' : tri[0][9] === GLASS ? 'glass' : 'stone';
        mix[sort] = (mix[sort] || 0) + area(tri);
        n += 1;
      }
      const main = Object.entries(mix).sort((a, b) => b[1] - a[1])[0][0];
      const made = !c.at ? 'glass' : stuff === 'dirt' ? 'dirt' : main === 'glass' ? stuff : main;
      const w = hi.map((x, k) => x - lo[k]);
      const face = Math.max(w[0] * w[1], w[1] * w[2], w[0] * w[2]);
      const region = c.at ? [0, 1, 2].map((k) => (c.at[k] === 0 ? -99 : cuts[k][c.at[k] - 1])).concat([0, 1, 2].map((k) => (c.at[k] === cuts[k].length ? 99 : cuts[k][c.at[k]]))) : null;
      this.cells.push({ id, at: c.at, pane: c.at ? -1 : c.pane, clear, box: [...lo, ...hi], region, from, count: n - from, stuff: made, hp: c.at ? HOLDS[made] * Math.min(1.35, Math.max(0.3, face / 3.2)) : HOLDS.glass, near: [], ends: [], ground: !!c.at && lo[1] < 0.4, bears: !!c.at && w[1] > 0.45, layer: c.at ? c.at[1] : -1 });
    });
    this.join(out.position, stuff !== 'dirt' && cell >= 1);
    this.layers = cuts[1].length + 1;
    this.bearing = Array.from({ length: this.layers }, (_, k) => this.cells.filter((c) => c.layer === k && c.bears).length);
    this.footing = this.cells.filter((c) => c.ground && c.bears).length;
    this.geometry = new THREE.BufferGeometry();
    for (const [name, list] of Object.entries(out)) this.geometry.setAttribute(name, new THREE.BufferAttribute(list, name === 'aKind' ? 1 : 3));
    this.geometry.boundingBox = geometry.boundingBox.clone();
    this.geometry.computeBoundingSphere();
    this.ray = new MeshRay(this.geometry, owner);
    this.total = this.cells.reduce((sum, c) => sum + (c.at ? c.hp : 0), 0);
  }

  join(position, torn) {
    const { cells } = this;
    for (const a of cells) {
      for (const b of cells) {
        if (b.id <= a.id) continue;
        let touch = true;
        for (let k = 0; k < 3 && touch; k++) if (a.box[k] > b.box[k + 3] + 0.09 || b.box[k] > a.box[k + 3] + 0.09) touch = false;
        if (!touch) continue;
        a.near.push(b.id);
        b.near.push(a.id);
      }
    }
    for (const c of cells) {
      if (!c.at || !torn) continue;
      for (const [axis, way] of SIDES) {
        const plane = c.region[axis + (way > 0 ? 3 : 0)];
        if (Math.abs(plane) > 90) continue;
        const at = c.at.slice();
        at[axis] += way;
        const other = cells.find((o) => o.at && o.at[0] === at[0] && o.at[1] === at[1] && o.at[2] === at[2]);
        if (!other) continue;
        const lo = [Infinity, Infinity, Infinity];
        const hi = [-Infinity, -Infinity, -Infinity];
        for (let i = c.from * 9; i < (c.from + c.count) * 9; i += 3) {
          if (Math.abs(position[i + axis] - plane) > 0.002) continue;
          for (let k = 0; k < 3; k++) {
            lo[k] = Math.min(lo[k], position[i + k]);
            hi[k] = Math.max(hi[k], position[i + k]);
          }
        }
        const [p, q] = [0, 1, 2].filter((k) => k !== axis);
        const wide = hi[p] - lo[p];
        const tall = hi[q] - lo[q];
        if (!(wide > 0.06 && tall > 0.06) || Math.min(wide, tall) > 0.75) continue;
        c.ends.push({ to: other.id, axis, way, lo, hi });
      }
    }
  }

  find(x, y, z, gone) {
    let best = -1;
    let least = Infinity;
    for (const c of this.cells) {
      if (gone?.[c.id]) continue;
      const b = c.box;
      const d = Math.hypot(Math.max(b[0] - x, 0, x - b[3]), Math.max(b[1] - y, 0, y - b[4]), Math.max(b[2] - z, 0, z - b[5])) - (c.at ? 0 : 0.03);
      if (d < least) {
        least = d;
        best = c.id;
      }
    }
    return best;
  }

  paneAt(x, y, z, gone) {
    for (const c of this.cells) {
      if (c.at || gone?.[c.id]) continue;
      const b = c.box;
      if (x > b[0] - 0.04 && y > b[1] - 0.04 && z > b[2] - 0.04 && x < b[3] + 0.04 && y < b[4] + 0.04 && z < b[5] + 0.04) return c.id;
    }
    return -1;
  }

  loose(gone) {
    const { cells } = this;
    const held = new Uint8Array(cells.length);
    let ceiling = Infinity;
    for (let k = 0; k < this.layers; k++) {
      if (this.bearing[k] < 4) continue;
      let left = 0;
      for (const c of cells) if (c.layer === k && c.bears && !gone[c.id]) left += 1;
      if (left / this.bearing[k] < 0.3) {
        ceiling = k;
        break;
      }
    }
    const queue = [];
    for (const c of cells) {
      if (!c.ground || gone[c.id]) continue;
      held[c.id] = 1;
      queue.push(c.id);
    }
    while (queue.length) {
      for (const id of cells[queue.pop()].near) {
        if (held[id] || gone[id] || cells[id].layer > ceiling) continue;
        held[id] = 1;
        if (cells[id].at) queue.push(id);
      }
    }
    const out = [];
    for (const c of cells) if (!gone[c.id] && !held[c.id]) out.push(c.id);
    return out;
  }

  footingLeft(gone) {
    let left = 0;
    for (const c of this.cells) if (c.ground && c.bears && !gone[c.id]) left += 1;
    return this.footing ? left / this.footing : 1;
  }

  indexFor(gone, index) {
    let n = 0;
    for (const c of this.cells) {
      if (gone[c.id]) continue;
      for (let i = c.from * 3; i < (c.from + c.count - c.clear) * 3; i++) index[n++] = i;
    }
    return n;
  }
}

function area([a, b, c]) {
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const vx = c[0] - a[0];
  const vy = c[1] - a[1];
  const vz = c[2] - a[2];
  return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
}

export function cutBox(b, r) {
  const x0 = b[0] - b[2] / 2;
  const x1 = b[0] + b[2] / 2;
  const z0 = b[1] - b[3] / 2;
  const z1 = b[1] + b[3] / 2;
  const y0 = b[5] || 0;
  const y1 = b[4];
  if (x1 <= r[0] || x0 >= r[3] || z1 <= r[2] || z0 >= r[5] || y1 <= r[1] || y0 >= r[4]) return null;
  const out = [];
  const add = (ax, az, ay, bx, bz, by) => {
    if (bx - ax < 0.08 || bz - az < 0.08 || by - ay < 0.08) return;
    out.push([(ax + bx) / 2, (az + bz) / 2, bx - ax, bz - az, by, ay]);
  };
  add(x0, z0, y0, Math.min(x1, r[0]), z1, y1);
  add(Math.max(x0, r[3]), z0, y0, x1, z1, y1);
  const mx0 = Math.max(x0, r[0]);
  const mx1 = Math.min(x1, r[3]);
  add(mx0, z0, y0, mx1, Math.min(z1, r[2]), y1);
  add(mx0, Math.max(z0, r[5]), y0, mx1, z1, y1);
  const mz0 = Math.max(z0, r[2]);
  const mz1 = Math.min(z1, r[5]);
  add(mx0, mz0, y0, mx1, mz1, Math.min(y1, r[1]));
  add(mx0, mz0, Math.max(y0, r[4]), mx1, mz1, y1);
  return out;
}
