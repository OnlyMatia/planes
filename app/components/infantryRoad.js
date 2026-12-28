import { levelLine, paintLine } from './infantryDig.js';
import { battle, FIELD } from './infantryMaps.js';

const STEP = 3;
const HALF = 2.3;
const WHEEL = 0.92;
const TRUCK = { w: 8.4, d: 2.5 };
const JEEP = { w: 4.1, d: 1.9 };
const PARKED = ['jeep', 'truck', 'jeep', 'truck', 'jeep', 'jeep', 'truck'];

export const road = { points: [] };

export function clearRoad() {
  road.points = [];
}

export function roadDistance(u, v, most = 40) {
  let best = most * most;
  const { points } = road;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const x = u - a.u;
    const z = v - a.v;
    if (Math.abs(x) > most + STEP || Math.abs(z) > most + STEP) continue;
    const du = points[i].u - a.u;
    const dv = points[i].v - a.v;
    const t = Math.min(1, Math.max(0, (x * du + z * dv) / (du * du + dv * dv || 1)));
    const d = (x - du * t) ** 2 + (z - dv * t) ** 2;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

export function onRoad(size, u, v, r, gap = 0) {
  const { points } = road;
  if (!points.length) return false;
  const c = Math.cos(r);
  const s = Math.sin(r);
  const reach = HALF + 0.3 + Math.min(gap, 0.6);
  const far = Math.hypot(size.w, size.d) / 2 + reach;
  for (const q of points) {
    const du = q.u - u;
    const dv = q.v - v;
    if (Math.abs(du) > far || Math.abs(dv) > far) continue;
    const x = Math.max(Math.abs(du * c - dv * s) - size.w / 2, 0);
    const z = Math.max(Math.abs(du * s + dv * c) - size.d / 2, 0);
    if (x * x + z * z < reach * reach) return true;
  }
  return false;
}

function gapTo(solids, u, v, out) {
  let best = 9;
  for (const b of solids) {
    const du = u - b.u;
    const dv = v - b.v;
    if (Math.abs(du) > 22 || Math.abs(dv) > 22) continue;
    const x = du * b.c - dv * b.s;
    const z = du * b.s + dv * b.c;
    const ox = Math.abs(x) - b.hw;
    const oz = Math.abs(z) - b.hd;
    const d = ox > 0 && oz > 0 ? Math.hypot(ox, oz) : Math.max(ox, oz);
    if (d >= best) continue;
    best = d;
    const wide = ox > oz;
    const nx = ox > 0 && oz > 0 ? (Math.sign(x) * ox) / d : wide ? Math.sign(x || 1) : 0;
    const nz = ox > 0 && oz > 0 ? (Math.sign(z) * oz) / d : wide ? 0 : Math.sign(z || 1);
    out.u = nx * b.c + nz * b.s;
    out.v = -nx * b.s + nz * b.c;
  }
  return best;
}

const spline = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

function through(knots) {
  const raw = [];
  for (let i = 0; i < knots.length - 1; i++) {
    const [a, b, c, d] = [knots[Math.max(0, i - 1)], knots[i], knots[i + 1], knots[Math.min(knots.length - 1, i + 2)]];
    for (let k = 0; k < 40; k++) raw.push({ u: spline(a.u, b.u, c.u, d.u, k / 40), v: spline(a.v, b.v, c.v, d.v, k / 40) });
  }
  raw.push({ u: knots.at(-1).u, v: knots.at(-1).v });
  const out = [raw[0]];
  let left = STEP;
  for (let i = 1; i < raw.length; i++) {
    let a = raw[i - 1];
    const b = raw[i];
    let l = Math.hypot(b.u - a.u, b.v - a.v);
    while (l >= left) {
      a = { u: a.u + ((b.u - a.u) * left) / l, v: a.v + ((b.v - a.v) * left) / l };
      out.push(a);
      l -= left;
      left = STEP;
    }
    left -= l;
  }
  out.push(raw.at(-1));
  return out;
}

function relax(points, solids) {
  const push = { u: 0, v: 0 };
  for (let pass = 0; pass < 90; pass++) {
    const free = pass > 82;
    for (let i = 1; i < points.length - 1; i++) {
      const p = points[i];
      if (!free) {
        const a = points[i - 1];
        const b = points[i + 1];
        p.u += ((a.u + b.u) / 2 - p.u) * 0.34;
        p.v += ((a.v + b.v) / 2 - p.v) * 0.34;
      }
      const gap = gapTo(solids, p.u, p.v, push);
      if (gap < HALF + 1.1) {
        const k = Math.min(1.2, HALF + 1.1 - gap);
        p.u += push.u * k;
        p.v += push.v * k;
      }
      p.u = Math.min(FIELD.u1 - 9, Math.max(FIELD.u0 + 9, p.u));
    }
  }
  for (let pass = 0; pass < 12; pass++) {
    for (let i = 1; i < points.length - 1; i++) {
      const [a, p, b] = [points[i - 1], points[i], points[i + 1]];
      const u = p.u + ((a.u + b.u) / 2 - p.u) * 0.5;
      const v = p.v + ((a.v + b.v) / 2 - p.v) * 0.5;
      if (gapTo(solids, u, v, push) > HALF + 0.5) Object.assign(p, { u, v });
    }
  }
}

function besides(at, reach, solids, around, side) {
  const push = { u: 0, v: 0 };
  let best = null;
  for (let k = 0; k <= 10; k++) {
    for (const way of side ? [side] : [-1, 1]) {
      const off = way * (reach * 0.62 + k * 2);
      let cost = k * 0.7;
      for (let step = -4; step <= 4; step++) {
        const gap = gapTo(solids, at.u + around.u * off + around.v * step * 4, at.v + around.v * off - around.u * step * 4, push);
        cost += Math.max(0, HALF + 1.4 - gap) * 2;
      }
      if (!best || cost < best.cost) best = { u: at.u + around.u * off, v: at.v + around.v * off, cost, side: way };
    }
  }
  return best;
}

export function planRoad(p, r, natural) {
  const { route } = battle;
  const knots = [];
  let last = 0;
  for (let i = 0; i < route.length; i++) {
    const a = route[Math.max(0, i - 1)];
    const b = route[Math.min(route.length - 1, i + 1)];
    const l = Math.hypot(b.u - a.u, b.v - a.v);
    const around = { u: -(b.v - a.v) / l, v: (b.u - a.u) / l };
    const q = besides(route[i], route[i].radius || 14, p.solids, around, 0);
    if (i > 0) {
      const w = knots.at(-1);
      const sway = (last === q.side ? q.side : r() < 0.5 ? -1 : 1) * r(4, 11);
      knots.push({ u: (w.u + q.u) / 2 + around.u * sway, v: (w.v + q.v) / 2 + around.v * sway });
    }
    last = q.side;
    knots.push({ u: q.u, v: q.v });
  }
  const start = Math.sign(route[0].v) || 1;
  knots.unshift({ u: knots[0].u + r(-10, 10), v: start * (FIELD.v1 - 2) });
  knots.push({ u: knots.at(-1).u + r(-8, 8), v: -start * (FIELD.v1 - 2) });
  const points = through(knots);
  relax(points, p.solids);
  road.points = points;
  const rise = points.map((q) => natural(q.u, q.v));
  for (let pass = 0; pass < 6; pass++) for (let i = 1; i < rise.length - 1; i++) rise[i] = (rise[i - 1] + rise[i] * 2 + rise[i + 1]) / 4;
  points.forEach((q, i) => {
    q.y = rise[i];
  });
  levelLine(points, HALF + 0.5, 2.6, natural);
  let parked = 0;
  for (let k = 0; k < 240 && parked < PARKED.length; k++) {
    const type = PARKED[parked];
    const size = type === 'truck' ? TRUCK : JEEP;
    const i = 8 + Math.floor(((parked + r(0.1, 0.9)) / PARKED.length) * (points.length - 18));
    const a = points[i];
    const b = points[i + 1];
    const l = Math.hypot(b.u - a.u, b.v - a.v);
    const su = (b.u - a.u) / l;
    const sv = (b.v - a.v) / l;
    const side = r() < 0.5 ? -1 : 1;
    const off = side * (HALF + size.d / 2 + r(0.7, 1.3));
    if (p.place(type, a.u - sv * off, a.v + su * off, Math.atan2(-sv, su) + (r() < 0.5 ? Math.PI : 0) + r(-0.1, 0.1), 1.4)) parked += 1;
  }
}

export function paintRoad() {
  const { points } = road;
  if (!points.length) return;
  paintLine(points, HALF - 0.5, 0.4, 0.9);
  for (const side of [-1, 1]) {
    const rut = points.map((q, i) => {
      const a = points[Math.max(0, i - 1)];
      const b = points[Math.min(points.length - 1, i + 1)];
      const l = Math.hypot(b.u - a.u, b.v - a.v) || 1;
      return { u: q.u - ((b.v - a.v) / l) * side * WHEEL, v: q.v + ((b.u - a.u) / l) * side * WHEEL };
    });
    paintLine(rut, 0.34, 0.92, 0.5);
  }
}
