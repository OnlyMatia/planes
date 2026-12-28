import { carveTrenches, paintBox, sealGround } from './infantryDig.js';
import { battle } from './infantryMaps.js';

export const LANES = [-78, -52, -26, 0, 26, 52, 78];
const CROSSES = [96, 72, 48, 24, 0, -24, -48, -72, -96];
const COLUMNS = [-65, -39, -13, 13, 39, 65];
const ROWS = [
  { v: 84, plan: 'WSWWSW' },
  { v: 60, plan: 'SWSWWS' },
  { v: 36, plan: 'WWOSWW' },
  { v: 12, plan: 'WSOOSW' },
];
const OPEN = ['shop', 'ruin', 'halfruin', 'warehouse', 'ruin', 'shop'];
const SHUT = ['house', 'tallhouse', 'house', 'tallhouse'];
const STREET = ['carwreck', 'barricade', 'brokenwall', 'sandbags', 'van', 'rubble', 'planter', 'crates', 'barrier', 'rubblepile'];
const YARD = ['crates', 'fence', 'sandbags', 'brokenwall', 'rubble', 'bench', 'kiosk', 'hay'];

export function planArena(p) {
  const { r } = p;
  const { edge, home, far } = battle;
  const pick = (list) => list[Math.floor(r(0, list.length - 0.001))];
  const pair = (type, u, v, a, room = 1.2) => {
    if (!p.fits(type, u, v, a, room)) return false;
    p.put(type, u, v, a);
    if (p.fits(type, -u, -v, a + Math.PI, room)) p.put(type, -u, -v, a + Math.PI);
    return true;
  };

  for (const u of LANES) paintBox(u - 4.2, u + 4.2, -98, 98, -1);
  for (const v of CROSSES) paintBox(-edge.u, edge.u, v - 3.6, v + 3.6, -1);
  paintBox(-23, 23, -23, 23, -0.72);
  for (const q of [home, far]) paintBox(-34, 34, q.v - 15, q.v + 15, -0.72);

  p.put('tower', 0, 0, 0);
  p.put('hangar', 65.6, 0, 0);
  p.put('hangar', -65.6, 0, Math.PI);
  for (const s of [-1, 1]) {
    for (const v of [23.4, 37, 50.6, 64.2, 77.8]) pair('tunnel', s * 81.2, v, s > 0 ? 0 : Math.PI, 0.2);
    pair('tunnel', s * 30.4, 12, s > 0 ? 0 : Math.PI, 0.2);
    pair('tunnel', s * 47.6, 84, s > 0 ? 0 : Math.PI, 0.2);
  }
  for (const [type, u, v, a] of [
    ['fountain', 13.5, 13, 0], ['kiosk', -14, 14, 0.4], ['planter', 7, 17, 0], ['planter', 17.5, 4, 1.57], ['bench', 13, 7.5, 0], ['sandbags', -8, 9.5, 0.5], ['barricade', -17, 4.5, 1.45], ['carwreck', 4, 11, 0.5],
    ['sandbags', 6.5, home.v - 13, 0.1], ['sandbags', -6.5, home.v - 13, -0.1], ['sandbags', 13.5, home.v - 5, 1.35], ['sandbags', -13.5, home.v - 5, -1.35], ['barrier', 9, home.v + 7, 0.5], ['barrier', -9, home.v + 7, -0.5],
    ['crates', 19, home.v + 2, 0.4], ['crates', -20, home.v + 1, 1.1], ['truck', 30, home.v + 8, 1.3], ['tent', -31, home.v + 9, 0.3], ['hedgehog', 3, home.v - 17, 0.4], ['hedgehog', -4, home.v - 18, 1], ['container', 42, home.v + 3, 0.1], ['container', -43, home.v + 4, 1.5], ['jeep', -24, home.v - 6, 0.9], ['tent', 52, home.v + 9, -0.2], ['crates', 58, home.v - 3, 0.8], ['crates', -58, home.v - 4, 0.3], ['van', -64, home.v + 8, 0.2], ['carwreck', 68, home.v + 6, 1.1],
  ]) pair(type, u, v, a, 0.3);

  ROWS.forEach(({ v, plan }) => {
    COLUMNS.forEach((u, i) => {
      const kind = plan[i];
      if (kind === 'O') {
        for (let k = 0; k < 5; k++) pair(pick(YARD), u + r(-8, 8), v + r(-7, 7), r(0, 6.28), 1.6);
        return;
      }
      for (let k = 0; k < 14; k++) {
        const type = pick(kind === 'W' ? OPEN : SHUT);
        const a = Math.floor(r(0, 3.999)) * (Math.PI / 2) + r(-0.05, 0.05);
        const wide = type === 'warehouse' || type === 'halfruin';
        const turn = wide && Math.abs(Math.sin(a)) > 0.5 ? a + Math.PI / 2 : a;
        if (pair(type, u + (wide ? 0 : r(-2.4, 2.4)), v + (wide ? 0 : r(-2, 2)), turn, 2.2)) break;
      }
      for (let k = 0; k < 6; k++) pair(pick(YARD), u + r(-9.5, 9.5), v + r(-8.5, 8.5), r(0, 6.28), 1.7);
    });
  });

  for (let v = -124.3; v < 130; v += 22.6) {
    for (const s of [-1, 1]) p.put(r() < 0.6 ? 'flats' : 'tallhouse', s * (edge.u + 6.6), v, s > 0 ? -Math.PI / 2 : Math.PI / 2);
  }
  for (let u = -79; u < 90; u += 22.6) for (const s of [-1, 1]) p.put(r() < 0.5 ? 'flats' : 'tallhouse', u, s * (edge.v + 6.8), s > 0 ? Math.PI : 0);
  for (let v = -113; v < 124; v += 22.6) for (const s of [-1, 1]) if (p.fits('brokenwall', s * (edge.u + 1.4), v, Math.PI / 2, 0)) p.put('brokenwall', s * (edge.u + 1.4), v, Math.PI / 2);

  sealGround();
  const lines = [];
  const ditch = (u0, v0, u1, v1) => {
    const l = Math.hypot(u1 - u0, v1 - v0);
    const n = Math.max(2, Math.round(l / 5));
    const points = [];
    for (let i = 0; i <= n; i++) {
      const bow = i === 0 || i === n ? 0 : (i % 2 ? 0.7 : -0.7);
      const t = i / n;
      const across = Math.abs(u1 - u0) > Math.abs(v1 - v0);
      points.push({ u: u0 + (u1 - u0) * t + (across ? 0 : bow), v: v0 + (v1 - v0) * t + (across ? bow : 0) });
    }
    if (points.some((q) => !p.open(q.u, q.v, 1.6))) return;
    lines.push({ points }, { points: points.map((q) => ({ u: -q.u, v: -q.v })) });
  };
  for (const [a, b] of [[92, 76], [68, 52], [44, 28], [20, 4], [-4, -20]]) ditch(52, a, 52, b);
  for (const [a, b] of [[-28, -44], [-52, -68], [-76, -92]]) ditch(26, a, 26, b);
  ditch(48, -24, 30, -24);
  carveTrenches(lines);
  p.lines = lines;

  for (const u of LANES) {
    for (let k = 0; k < CROSSES.length - 5; k++) {
      const top = CROSSES[k] - 5;
      const low = CROSSES[k + 1] + 5;
      for (let i = 0; i < 2; i++) {
        const v = low + ((top - low) * (i + r(0.25, 0.75))) / 2;
        const x = Math.max(-edge.u + 3, Math.min(edge.u - 3, u + (i ? 1 : -1) * r(0.8, 2.4)));
        if (p.open(x, v, 2.4)) pair(pick(STREET), x, v, r(-0.35, 0.35) + (r() < 0.25 ? 1.57 : 0), 1.9);
      }
    }
  }
  for (const v of CROSSES.slice(0, 5)) {
    for (let i = 1; i < LANES.length; i++) {
      if (r() < 0.2) continue;
      const u = (LANES[i] + LANES[i - 1]) / 2 + r(-5, 5);
      if (p.open(u, v, 2.4)) pair(pick(STREET), u, v + r(-1.4, 1.4), 1.57 + r(-0.35, 0.35), 1.9);
    }
  }
  for (const [u, v] of [[0, 60], [-26, 72], [26, 48], [78, 36], [-78, 60], [0, 36]]) if (p.open(u, v, 3)) pair('bus', u, v, r(0.25, 0.5) * (r() < 0.5 ? 1 : -1), 0.9);
  for (const u of LANES) for (let v = 88; v > 0; v -= 31) pair('lamp', u + 4.6, v, u > 0 ? 1.57 : -1.57, 0.3);
  for (let k = 0, n = 0; k < 160 && n < 9; k++) {
    const u = r(-74, 74);
    const v = r(6, 118);
    if (p.open(u, v, 0.8) && pair('chest', u, v, r(0, 6.28), 0.8)) n += 1;
  }
}
