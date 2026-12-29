import { levelPad, paintBox, sealGround } from './infantryDig.js';
import { YARD } from './yardPlan.js';

const TOWERS = { dock: ['crane', -34, -44, 0.4], frost: ['dome', 34, -46, 0.3], mine: ['headframe', -38, 42, 0.5], brick: ['clockhouse', -30, 38, 0] };

export function planYard(p, natural) {
  const level = natural(0, 0);
  const { wide, deep, style } = YARD;
  levelPad(0, 0, wide / 2 + 4, deep / 2 + 3, 0, 9, level, natural);
  p.level = level;
  for (const m of YARD.masses) p.put(m.type, m.u, m.v, 0);
  for (const r of YARD.roofs) p.put(r.type, r.u, r.v, 0);
  for (const d of YARD.doors) p.put(`${style}Arch${d.n}x`, d.u, d.v, d.turn);
  for (const w of YARD.planks) {
    p.put(`${style}Arch${w.n}`, w.u, w.v, w.turn);
    p.put(`planks${w.n}`, w.u, w.v, w.turn);
  }
  for (const [type, u, v, a] of YARD.cover) {
    for (let k = 0; k < 40; k++) {
      const d = k * 0.055;
      const way = k * 2.4;
      if (p.place(type, u + Math.sin(way) * d, v + Math.cos(way) * d, a, 0.05)) break;
    }
  }
  const extra = (type, u, v, r) => p.props.push({ type, u, v, r, dead: false, solids: [] });
  for (const s of YARD.sites) extra(`mark${s.letter}`, s.u, s.v, 0);
  for (const [type, u, v, r] of YARD.signs) extra(type, u, v, r);
  if (TOWERS[style]) extra(...TOWERS[style]);
  sealGround();
  paintBox(-wide / 2 - 5, wide / 2 + 5, -deep / 2 - 4, deep / 2 + 4, -0.72);
  for (const s of YARD.sites) paintBox(s.u - 9, s.u + 9, s.v - 9, s.v + 9, -1);
}
