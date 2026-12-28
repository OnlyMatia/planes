import { field } from './infantry.js';
import { battle, FIELD } from './infantryMaps.js';
import { blockedAt, groundAt } from './infantryNav.js';
import { ask, net } from './netState.js';
import { playHeal, playKit, playPickup } from './sfxInfantry.js';

export const HEALS = 4;
export const START_HEALS = 0;
export const HEAL_TIME = 1.9;
const DOSE_AT = 0.6;
export const HEAL_HP = 60;
export const MEDS = 26;
const BACK = 45;
export const meds = [];

export function placeMeds() {
  meds.length = 0;
  const spots = [];
  const { edge } = battle;
  const most = battle.map.yard ? 4 : MEDS;
  if (edge) for (let i = 0; i < most; i++) spots.push({ u: 0, v: 0, su: edge.u - 6, sv: edge.v - 12 });
  else {
    for (const z of battle.zones) for (let i = 0; i < 3; i++) spots.push({ u: z.u, v: z.v, su: z.radius, sv: z.radius });
    while (spots.length < MEDS) spots.push({ u: 0, v: 0, su: 95, sv: FIELD.v1 - 40 });
  }
  for (const s of spots) {
    for (let k = 0; k < 40; k++) {
      const u = s.u + (Math.random() * 2 - 1) * s.su;
      const v = s.v + (Math.random() * 2 - 1) * s.sv;
      if (blockedAt(u, v) || meds.some((m) => (m.u - u) ** 2 + (m.v - v) ** 2 < 160)) continue;
      meds.push({ u, v, y: groundAt(u, v), at: 0 });
      break;
    }
  }
}

export function collectMeds(me, kit) {
  if (kit.heals >= HEALS) return;
  for (const m of meds) {
    if (field.time < m.at || (m.u - me.u) ** 2 + (m.v - me.v) ** 2 > 2.4 || Math.abs(m.y - me.y) > 2) continue;
    m.at = field.time + BACK;
    kit.heals += 1;
    kit.healed = field.time;
    playPickup();
    return;
  }
}

export function healSelf(me, kit, press, dt) {
  if (kit.healing > 0) {
    kit.healing += dt / HEAL_TIME;
    kit.readyAt = Math.max(kit.readyAt, field.time + 0.2);
    if (!kit.dosed && kit.healing >= DOSE_AT) {
      kit.dosed = true;
      kit.heals -= 1;
      kit.glowAt = field.time;
      if (net.role === 'client') ask('heal');
      else me.hp = Math.min(100, me.hp + HEAL_HP);
      playHeal();
    }
    if (kit.healing >= 1) kit.healing = 0;
    return;
  }
  if (!press.heal || kit.heals <= 0 || me.hp > 97 || kit.throwing > 0) return;
  kit.healing = 0.0001;
  kit.dosed = false;
  kit.reload = 0;
  playKit('swap');
}
