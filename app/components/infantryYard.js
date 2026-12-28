import { levelPad, paintBox, sealGround } from './infantryDig.js';
import { cellU, cellV, MASSES, PIECES, YARD } from './yardPlan.js';

const SIGNS = [
  ['signARight', 16, 32.07, 0], ['signBLeft', -16, 32.07, 0], ['signALeft', 13, -40.07, Math.PI], ['signBRight', -13, -40.07, Math.PI], ['signA', 5.93, -10, -Math.PI / 2], ['signB', -5.93, -18, Math.PI / 2],
];

export function planYard(p, natural) {
  const level = natural(0, 0);
  levelPad(0, 0, 58, 62, 0, 9, level, natural);
  p.level = level;
  for (const m of MASSES) p.put(m.type, m.u, m.v, 0);
  p.put('passage', cellU(5), cellV(15.5), 0);
  p.put('gateway', cellU(10.5), cellV(10), 0);
  p.put('gateway', cellU(15.5), cellV(12), 0);
  for (const [type, u, v, a] of PIECES) if (!p.place(type, u, v, a, 0.05) && p.debug) p.debug(type, u, v);
  for (const s of YARD.sites) p.props.push({ type: `mark${s.letter}`, u: s.u, v: s.v, r: 0, dead: false, solids: [] });
  for (const [type, u, v, r] of SIGNS) p.props.push({ type, u, v, r, dead: false, solids: [] });
  sealGround();
  paintBox(-60, 60, -64, 64, -0.72);
  for (const s of YARD.sites) paintBox(s.u - 9, s.u + 9, s.v - 9, s.v + 9, -1);
}
