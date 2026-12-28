const LEAF = 5;

export class MeshRay {
  constructor(geometry, owner = null) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const src = g.attributes.position.array;
    const count = Math.floor(src.length / 9);
    const order = Array.from({ length: count }, (_, i) => i);
    const mid = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) mid[i * 3 + k] = (src[i * 9 + k] + src[i * 9 + 3 + k] + src[i * 9 + 6 + k]) / 3;
    this.nodes = [];
    this.build(order, 0, count, src, mid);
    this.tri = new Float32Array(count * 9);
    order.forEach((from, to) => {
      for (let k = 0; k < 9; k++) this.tri[to * 9 + k] = src[from * 9 + k];
    });
    this.owner = owner ? Uint16Array.from(order, (i) => owner[i]) : null;
    this.cell = -1;
    this.box = Float32Array.from(this.nodes.slice(0, 6));
    this.data = Float32Array.from(this.nodes);
    this.nodes = null;
    this.normal = [0, 1, 0];
    this.point = [0, 0, 0];
    this.stack = new Int32Array(96);
    if (g !== geometry) g.dispose();
  }

  build(order, from, to, src, mid) {
    const at = this.nodes.length;
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    const cl = [Infinity, Infinity, Infinity];
    const ch = [-Infinity, -Infinity, -Infinity];
    for (let i = from; i < to; i++) {
      const o = order[i];
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], src[o * 9 + k], src[o * 9 + 3 + k], src[o * 9 + 6 + k]);
        hi[k] = Math.max(hi[k], src[o * 9 + k], src[o * 9 + 3 + k], src[o * 9 + 6 + k]);
        cl[k] = Math.min(cl[k], mid[o * 3 + k]);
        ch[k] = Math.max(ch[k], mid[o * 3 + k]);
      }
    }
    this.nodes.push(...lo, ...hi, from, to);
    if (to - from <= LEAF) return at;
    let axis = 0;
    for (let k = 1; k < 3; k++) if (ch[k] - cl[k] > ch[axis] - cl[axis]) axis = k;
    if (ch[axis] - cl[axis] < 1e-6) return at;
    const part = order.slice(from, to).sort((a, b) => mid[a * 3 + axis] - mid[b * 3 + axis]);
    for (let i = 0; i < part.length; i++) order[from + i] = part[i];
    const half = (from + to) >> 1;
    this.build(order, from, half, src, mid);
    const right = this.build(order, half, to, src, mid);
    this.nodes[at + 6] = -right;
    this.nodes[at + 7] = -1;
    return at;
  }

  cast(ox, oy, oz, dx, dy, dz, limit, gone = null) {
    const { data, tri, stack, owner } = this;
    const ix = 1 / (dx || 1e-12);
    const iy = 1 / (dy || 1e-12);
    const iz = 1 / (dz || 1e-12);
    let best = limit;
    let found = -1;
    let top = 0;
    stack[top++] = 0;
    while (top > 0) {
      const n = stack[--top];
      const ax = (data[n] - ox) * ix;
      const bx = (data[n + 3] - ox) * ix;
      const ay = (data[n + 1] - oy) * iy;
      const by = (data[n + 4] - oy) * iy;
      const az = (data[n + 2] - oz) * iz;
      const bz = (data[n + 5] - oz) * iz;
      const near = Math.max(ax < bx ? ax : bx, ay < by ? ay : by, az < bz ? az : bz, 0);
      const far = Math.min(ax < bx ? bx : ax, ay < by ? by : ay, az < bz ? bz : az, best);
      if (near > far) continue;
      if (data[n + 7] < 0) {
        stack[top++] = -data[n + 6];
        stack[top++] = n + 8;
        continue;
      }
      for (let i = data[n + 6]; i < data[n + 7]; i++) {
        if (gone && gone[owner[i]]) continue;
        const o = i * 9;
        const x1 = tri[o + 3] - tri[o];
        const y1 = tri[o + 4] - tri[o + 1];
        const z1 = tri[o + 5] - tri[o + 2];
        const x2 = tri[o + 6] - tri[o];
        const y2 = tri[o + 7] - tri[o + 1];
        const z2 = tri[o + 8] - tri[o + 2];
        const px = dy * z2 - dz * y2;
        const py = dz * x2 - dx * z2;
        const pz = dx * y2 - dy * x2;
        const det = x1 * px + y1 * py + z1 * pz;
        if (det > -1e-10 && det < 1e-10) continue;
        const inv = 1 / det;
        const tx = ox - tri[o];
        const ty = oy - tri[o + 1];
        const tz = oz - tri[o + 2];
        const a = (tx * px + ty * py + tz * pz) * inv;
        if (a < -1e-5 || a > 1.00001) continue;
        const qx = ty * z1 - tz * y1;
        const qy = tz * x1 - tx * z1;
        const qz = tx * y1 - ty * x1;
        const b = (dx * qx + dy * qy + dz * qz) * inv;
        if (b < -1e-5 || a + b > 1.00001) continue;
        const t = (x2 * qx + y2 * qy + z2 * qz) * inv;
        if (t > 1e-4 && t < best) {
          best = t;
          found = o;
        }
      }
    }
    if (found < 0) return -1;
    if (owner) this.cell = owner[found / 9];
    const x1 = tri[found + 3] - tri[found];
    const y1 = tri[found + 4] - tri[found + 1];
    const z1 = tri[found + 5] - tri[found + 2];
    const x2 = tri[found + 6] - tri[found];
    const y2 = tri[found + 7] - tri[found + 1];
    const z2 = tri[found + 8] - tri[found + 2];
    let nx = y1 * z2 - z1 * y2;
    let ny = z1 * x2 - x1 * z2;
    let nz = x1 * y2 - y1 * x2;
    const l = Math.hypot(nx, ny, nz) || 1;
    const side = nx * dx + ny * dy + nz * dz > 0 ? -1 / l : 1 / l;
    nx *= side;
    ny *= side;
    nz *= side;
    this.normal[0] = nx;
    this.normal[1] = ny;
    this.normal[2] = nz;
    return best;
  }

  closest(x, y, z, radius, gone = null) {
    const { data, tri, stack, point, owner } = this;
    let best = radius * radius;
    let hit = false;
    let top = 0;
    stack[top++] = 0;
    while (top > 0) {
      const n = stack[--top];
      const gx = Math.max(data[n] - x, 0, x - data[n + 3]);
      const gy = Math.max(data[n + 1] - y, 0, y - data[n + 4]);
      const gz = Math.max(data[n + 2] - z, 0, z - data[n + 5]);
      if (gx * gx + gy * gy + gz * gz >= best) continue;
      if (data[n + 7] < 0) {
        stack[top++] = -data[n + 6];
        stack[top++] = n + 8;
        continue;
      }
      for (let i = data[n + 6]; i < data[n + 7]; i++) {
        if (gone && gone[owner[i]]) continue;
        const d = nearTriangle(tri, i * 9, x, y, z);
        if (d >= best) continue;
        best = d;
        hit = true;
        point[0] = near[0];
        point[1] = near[1];
        point[2] = near[2];
      }
    }
    return hit ? Math.sqrt(best) : -1;
  }
}

const near = [0, 0, 0];

function nearTriangle(t, o, x, y, z) {
  const abx = t[o + 3] - t[o];
  const aby = t[o + 4] - t[o + 1];
  const abz = t[o + 5] - t[o + 2];
  const acx = t[o + 6] - t[o];
  const acy = t[o + 7] - t[o + 1];
  const acz = t[o + 8] - t[o + 2];
  const apx = x - t[o];
  const apy = y - t[o + 1];
  const apz = z - t[o + 2];
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  let v = 0;
  let w = 0;
  if (d1 > 0 || d2 > 0) {
    const bpx = x - t[o + 3];
    const bpy = y - t[o + 4];
    const bpz = z - t[o + 5];
    const d3 = abx * bpx + aby * bpy + abz * bpz;
    const d4 = acx * bpx + acy * bpy + acz * bpz;
    const cpx = x - t[o + 6];
    const cpy = y - t[o + 7];
    const cpz = z - t[o + 8];
    const d5 = abx * cpx + aby * cpy + abz * cpz;
    const d6 = acx * cpx + acy * cpy + acz * cpz;
    const vc = d1 * d4 - d3 * d2;
    const vb = d5 * d2 - d1 * d6;
    const va = d3 * d6 - d5 * d4;
    if (d3 >= 0 && d4 <= d3) v = 1;
    else if (d6 >= 0 && d5 <= d6) w = 1;
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) v = d1 / (d1 - d3);
    else if (vb <= 0 && d2 >= 0 && d6 <= 0) w = d2 / (d2 - d6);
    else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
      w = (d4 - d3) / (d4 - d3 + (d5 - d6));
      v = 1 - w;
    } else {
      const k = 1 / (va + vb + vc);
      v = vb * k;
      w = vc * k;
    }
  }
  near[0] = t[o] + abx * v + acx * w;
  near[1] = t[o + 1] + aby * v + acy * w;
  near[2] = t[o + 2] + abz * v + acz * w;
  return (near[0] - x) ** 2 + (near[1] - y) ** 2 + (near[2] - z) ** 2;
}
