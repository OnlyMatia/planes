import { classFor, SHIP_CLASSES } from './classes.js';
import { STAGE_STARTS, stageOf, stagesFromLevels } from './stages.js';

export const SLOTS = [
  { id: 'gun', name: 'Gun' },
  { id: 'missile', name: 'Missiles' },
  { id: 'aux', name: 'Utility' },
  { id: 'plating', name: 'Airframe' },
];

const need = (track, stage) => ({ track, level: STAGE_STARTS[stage] });

export const PARTS = {
  gun: {
    rotary20: { id: 'rotary20', name: '20 mm Rotary', description: 'Balanced cannon with a steady stream of fire.', price: 0, mass: 110, damage: 0.11, interval: 0.07, speed: 950, spread: 0.004, size: 1, rounds: 520, heat: 0.026, cooling: 0.42 },
    twin12: { id: 'twin12', name: 'Twin 12.7 mm', description: 'Light guns. Weak hits, but the jet gets faster and nimbler.', price: 18000, mass: 40, damage: 0.062, interval: 0.055, speed: 880, spread: 0.007, size: 0.75, rounds: 900, heat: 0.015, cooling: 0.5 },
    cannon30: { id: 'cannon30', name: '30 mm Cannon', description: 'Slow, heavy shells that tear through armor.', price: 68000, mass: 250, damage: 0.28, interval: 0.17, speed: 820, spread: 0.005, size: 1.6, rounds: 190, heat: 0.06, cooling: 0.34 },
    rail: { id: 'rail', name: 'Rail Cannon', description: 'One precise, very fast slug at a time.', price: 340000, mass: 420, damage: 1, interval: 1.15, speed: 1900, spread: 0, size: 2.4, rounds: 36, heat: 0.34, cooling: 0.3 },
    pulse: { id: 'pulse', name: 'Pulse Laser', description: 'Light bolts that arrive almost at once. Runs on charge, not on ammo.', price: 950000, needs: need('gun', 1), mass: 130, energy: true, kind: 'pulse', damage: 0.135, interval: 0.08, speed: 2600, spread: 0.0012, size: 1.05, rounds: 100, drain: 0.6, refill: 7, heat: 0.026, cooling: 0.46, soft: 0.7 },
    beam: { id: 'beam', name: 'Beam Laser', description: 'A continuous beam with no travel time. Hold it on the target.', price: 2600000, needs: need('gun', 2), mass: 260, energy: true, kind: 'beam', damage: 0.125, interval: 0.05, speed: 6000, spread: 0, size: 1.3, rounds: 100, drain: 0.85, refill: 7, heat: 0.021, cooling: 0.38, reach: 1500, fade: 800, soft: 0.42 },
    plasma: { id: 'plasma', name: 'Plasma Cannon', description: 'Slow orbs that burst and burn everything near the impact.', price: 2900000, needs: need('gun', 2), mass: 360, energy: true, kind: 'plasma', damage: 1.15, interval: 0.7, speed: 560, spread: 0.002, size: 2, rounds: 100, drain: 7, refill: 6.5, heat: 0.17, cooling: 0.3, splash: 34, splashDamage: 0.75, soft: 0.45 },
    lance: { id: 'lance', name: 'Fusion Lance', description: 'Charges for a moment, then cuts through everything in one line.', price: 7500000, needs: need('gun', 3), mass: 460, energy: true, kind: 'lance', damage: 3.4, interval: 1.7, speed: 9000, spread: 0, size: 3, rounds: 100, drain: 15, refill: 6.5, heat: 0.36, cooling: 0.24, reach: 3200, charge: 0.28, soft: 0.16 },
  },
  missile: {
    none: { id: 'none', name: 'Clean rails', description: 'No missiles. Saves weight.', price: 0, mass: 0, count: 0 },
    heat: { id: 'heat', name: 'Heat Seeker', description: 'Quick lock at short range.', price: 0, mass: 90, count: 4, salvo: 1, lockTime: 1.3, range: 1200, cone: 11, speed: 430, turn: 2.6, damage: 0.62, reload: 16, cooldown: 1.6, life: 6 },
    radar: { id: 'radar', name: 'Radar Missile', description: 'Long range and a hard hit, but slow to lock.', price: 58000, mass: 170, count: 4, salvo: 1, lockTime: 3, range: 2800, cone: 8, speed: 560, turn: 1.7, damage: 0.95, reload: 24, cooldown: 2.2, life: 8 },
    swarm: { id: 'swarm', name: 'Micro Swarm', description: 'Four small missiles per launch. Hard to decoy all of them.', price: 145000, mass: 150, count: 3, salvo: 4, lockTime: 1.9, range: 1400, cone: 12, speed: 400, turn: 3.1, damage: 0.2, reload: 26, cooldown: 3, life: 5 },
    breaker: { id: 'breaker', name: 'Hull Breaker', description: 'Slow heavy missile for bombers and turrets.', price: 220000, mass: 320, count: 2, salvo: 1, lockTime: 2.6, range: 2200, cone: 9, speed: 330, turn: 1, damage: 2.6, reload: 40, cooldown: 4, life: 9 },
    hyper: { id: 'hyper', name: 'Hypersonic Missile', description: 'Reaches the target before it can react. Turns poorly, so fire it straight.', price: 1100000, needs: need('missile', 1), mass: 230, count: 3, salvo: 1, lockTime: 2.2, range: 3800, cone: 8, speed: 1250, turn: 1.5, damage: 1.25, reload: 28, cooldown: 3, life: 5 },
    emp: { id: 'emp', name: 'EMP Missile', description: 'Little damage. Shuts down the electronics of everything near the burst.', price: 2400000, needs: need('missile', 2), mass: 190, count: 3, salvo: 1, lockTime: 1.8, range: 2200, cone: 12, speed: 500, turn: 2.8, damage: 0.22, emp: 4, radius: 130, reload: 32, cooldown: 5, life: 7 },
    singularity: { id: 'singularity', name: 'Micro Singularity', description: 'Opens a short-lived gravity well that pulls targets in, then bursts.', price: 7000000, needs: need('missile', 3), mass: 380, count: 2, salvo: 1, lockTime: 2.6, range: 2600, cone: 11, speed: 460, turn: 1.9, damage: 3.4, radius: 190, hold: 2.1, reload: 46, cooldown: 7, life: 9 },
  },
  aux: {
    none: { id: 'none', name: 'Empty bay', description: 'Nothing fitted. Saves weight.', price: 0, mass: 0, count: 0, active: false },
    rockets: { id: 'rockets', name: 'Rocket Pod', description: 'Unguided rockets fired in pairs.', price: 32000, mass: 140, count: 14, perUse: 2, active: true, damage: 0.32, speed: 620, life: 2.6, cooldown: 0.45, reload: 5 },
    mines: { id: 'mines', name: 'Air Mines', description: 'Dropped behind you. They blow up when a pursuer gets close.', price: 52000, mass: 130, count: 4, perUse: 1, active: true, damage: 0.8, radius: 70, life: 12, cooldown: 1.6, reload: 20 },
    tank: { id: 'tank', name: 'Fuel Tank', description: 'Much longer afterburner. Always on.', price: 24000, mass: 210, count: 0, active: false, fuel: 1.6 },
    jammer: { id: 'jammer', name: 'ECM Jammer', description: 'Breaks locks and confuses missiles for four seconds.', price: 125000, mass: 85, count: 3, perUse: 1, active: true, duration: 4, cooldown: 9, reload: 30 },
    shield: { id: 'shield', name: 'Energy Shield', description: 'A field around the jet soaks up damage for six seconds.', price: 900000, needs: need('flares', 1), mass: 160, count: 2, perUse: 1, active: true, duration: 6, strength: 2.4, cooldown: 12, reload: 36 },
    hologram: { id: 'hologram', name: 'Decoy Hologram', description: 'Two false copies of the jet draw missiles and pilots away.', price: 1300000, needs: need('flares', 1), mass: 95, count: 2, perUse: 1, active: true, duration: 7, copies: 2, cooldown: 11, reload: 34 },
    drones: { id: 'drones', name: 'Escort Drones', description: 'Two small drones fly with you, shoot at enemies and stop missiles.', price: 2800000, needs: need('flares', 2), mass: 240, count: 1, perUse: 1, active: true, duration: 15, copies: 2, damage: 0.075, cooldown: 24, reload: 52 },
    empBurst: { id: 'empBurst', name: 'EMP Burst', description: 'Shuts down every enemy around you and kills missiles in the air.', price: 3200000, needs: need('flares', 2), mass: 210, count: 1, perUse: 1, active: true, emp: 4, radius: 320, cooldown: 22, reload: 50 },
    phase: { id: 'phase', name: 'Phase Drive', description: 'For a moment nothing can touch the jet. Pursuers chase the afterimages.', price: 6800000, needs: need('flares', 3), mass: 230, count: 2, perUse: 1, active: true, duration: 1.5, copies: 3, cooldown: 10, reload: 38 },
  },
  plating: {
    standard: { id: 'standard', name: 'Standard', description: 'Factory airframe.', price: 0, mass: 0, armor: 1 },
    stripped: { id: 'stripped', name: 'Stripped', description: 'Everything spare is removed. Lighter, but fragile.', price: 26000, mass: -160, armor: 0.78 },
    titanium: { id: 'titanium', name: 'Titanium', description: 'Armored cockpit and engines. Heavy.', price: 95000, mass: 280, armor: 1.4 },
    composite: { id: 'composite', name: 'Composite', description: 'Woven ceramic skin. Stronger than the factory frame and lighter too.', price: 850000, needs: need('armor', 1), mass: -60, armor: 1.18 },
    adaptive: { id: 'adaptive', name: 'Adaptive Skin', description: 'Stiffens where it is hit and feeds the barrier.', price: 3400000, needs: need('armor', 2), mass: 90, armor: 1.45, barrier: 0.6 },
  },
};

export const COMBOS = [
  { id: 'featherweight', name: 'Featherweight', description: '+7% speed, +9% turning', parts: { gun: ['twin12'], missile: ['none', 'heat'], aux: ['none'], plating: ['stripped'] }, speed: 1.07, turn: 1.09 },
  { id: 'sniper', name: 'Sniper', description: '+20% lock range, 15% less gun heat', parts: { gun: ['rail'], missile: ['radar', 'hyper'] }, lockRange: 1.2, heat: 0.85 },
  { id: 'brawler', name: 'Brawler', description: '+12% gun damage, +10% armor', parts: { gun: ['cannon30'], aux: ['rockets'], plating: ['titanium'] }, gunDamage: 1.12, armor: 1.1 },
  { id: 'ghost', name: 'Ghost', description: 'Enemies notice you 20% later', parts: { missile: ['radar'], aux: ['jammer'], plating: ['standard', 'stripped'] }, stealth: 0.8 },
  { id: 'trapper', name: 'Trapper', description: 'One extra mine and flare salvo', parts: { missile: ['swarm'], aux: ['mines'] }, auxCount: 1, flares: 1 },
  { id: 'interceptor', name: 'Interceptor', description: '+6% speed, +15% afterburner', parts: { gun: ['twin12', 'rotary20'], missile: ['radar'], aux: ['tank'] }, speed: 1.06, fuel: 1.15 },
  { id: 'horizon', name: 'Event Horizon', description: '+15% gun damage, gravity wells reach 25% wider', parts: { gun: ['lance', 'plasma'], missile: ['singularity'] }, gunDamage: 1.15, radius: 1.25 },
  { id: 'blackout', name: 'Blackout', description: 'EMP lasts 30% longer and reaches 15% wider', parts: { missile: ['emp'], aux: ['empBurst'] }, emp: 1.3, radius: 1.15 },
  { id: 'reactor', name: 'Open Reactor', description: 'Energy guns refill 35% faster, 12% less heat', parts: { gun: ['pulse', 'beam', 'plasma', 'lance'], aux: ['shield'], plating: ['composite', 'adaptive'] }, refill: 1.35, heat: 0.88 },
  { id: 'hive', name: 'Hive', description: 'One extra drone, +10% missile damage', parts: { missile: ['swarm'], aux: ['drones'] }, copies: 1, missileDamage: 1.1 },
  { id: 'mirage', name: 'Mirage', description: '+6% speed, enemies notice you 25% later', parts: { missile: ['hyper'], aux: ['hologram', 'phase'], plating: ['stripped', 'composite'] }, speed: 1.06, stealth: 0.75 },
];

export const MAX_LEVEL = 15;

const ramp = (a, one, b, two, c, three) => {
  const steps = [a, a, a, a, one, b, b, b, b, two, c, c, c, c, three];
  const sums = [0];
  for (const v of steps) sums.push(sums[sums.length - 1] + v);
  return sums;
};

const CURVES = {
  power: ramp(4, 10, 5, 14, 6, 24),
  reload: ramp(2, 5, 2.5, 6, 3, 9),
  speed: ramp(1.5, 4, 2, 5, 3, 10),
  burn: ramp(6, 12, 8, 16, 10, 30),
  armor: ramp(5, 12, 7, 18, 11, 28),
  turn: ramp(2, 5, 2.5, 7, 4, 14),
  energy: ramp(4, 8, 5, 10, 6, 16),
  utility: ramp(1.5, 4, 2, 5, 2, 7),
};
const BARRIER = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.9, 1.05, 1.2, 1.35, 1.5, 2.6];

const more = (curve) => (level) => `+${CURVES[curve][level]}%`;
const less = (curve) => (level) => (level ? `\u2212${CURVES[curve][level]}%` : '0%');
const barrierText = (level) => (BARRIER[level] ? `${Math.round(BARRIER[level] * 100)}` : 'none');

export const TRACKS = [
  { id: 'gun', name: 'Gun', base: 1, part: 'gun', effects: [['Damage', more('power')]], looks: ['Twin barrel pod with a visible rotary gun', 'Paired emitter barrels beside the canopy', 'Long fusion prongs that reach past the nose'] },
  { id: 'missile', name: 'Missiles', base: 1.05, part: 'missile', effects: [['Damage', more('power')], ['Reload', less('reload')]], looks: ['Loaded launch rails under the wings', 'Smooth weapon bays along the belly', 'Glowing energy racks'] },
  { id: 'engine', name: 'Engine', base: 1.2, part: 'engine', effects: [['Speed', more('speed')]], looks: ['Bigger intakes and a longer nozzle', 'Vectoring petals and extra intakes', 'Glowing ion drives'] },
  { id: 'fuel', name: 'Afterburner', base: 0.8, part: 'engine', effects: [['Burn time', more('burn')]], looks: ['Bigger intakes and a longer nozzle', 'Vectoring petals and extra intakes', 'Glowing ion drives'] },
  { id: 'armor', name: 'Armor', base: 1.05, part: 'armor', effects: [['Armor', more('armor')], ['Barrier', barrierText]], looks: ['Bolted armor panels', 'Faceted hull plates and a barrier that recharges', 'Sleek shell with glowing seams'] },
  { id: 'handling', name: 'Wings', base: 1.1, part: 'wings', effects: [['Turning', more('turn')], ['Move energy', more('energy')]], looks: ['Sharper sweep and reshaped tail', 'New planform with lit edges', 'Split wing blades with energy edges'] },
  { id: 'flares', name: 'Countermeasures', base: 0.7, part: 'missile', effects: [['Flare reload', less('reload')], ['Utility reload', less('utility')]], looks: ['Brighter flares, ten per salvo', 'Plasma flares that fool more missiles', 'Phantom flares that burn longer'] },
];

const PRICES = [6000, 15000, 38000, 95000, 250000, 320000, 400000, 510000, 650000, 1100000, 1350000, 1650000, 2000000, 2500000, 4500000];

export const trackOf = (id) => TRACKS.find((t) => t.id === id);

export function upgradePrice(trackId, level) {
  const track = trackOf(trackId);
  if (!track || level >= MAX_LEVEL) return null;
  const raw = track.base * PRICES[level];
  const step = raw > 1000000 ? 50000 : raw > 100000 ? 5000 : raw > 20000 ? 1000 : 500;
  return Math.round(raw / step) * step;
}

export function levelsCost(trackId, from, to) {
  let sum = 0;
  for (let level = from; level < to; level++) sum += upgradePrice(trackId, level) || 0;
  return sum;
}

export function isUnlocked(part, levels) {
  return !part.needs || (levels?.[part.needs.track] || 0) >= part.needs.level;
}

export function needText(part) {
  return part.needs ? `Needs ${trackOf(part.needs.track).name} level ${part.needs.level}` : '';
}

export const REWARDS = { fighter: 1500, heavy: 7500, turret: 1200, bomb: 5000, win: 25000, loss: 6000, streak: 0.25, streakMax: 2 };

export const PATTERNS = [
  { id: 'solid', name: 'Solid' },
  { id: 'twotone', name: 'Two-tone' },
  { id: 'splinter', name: 'Splinter' },
  { id: 'camo', name: 'Camo' },
  { id: 'digital', name: 'Digital' },
  { id: 'stripes', name: 'Stripes' },
  { id: 'tiger', name: 'Tiger' },
  { id: 'fade', name: 'Fade' },
];

export const DEFAULT_PAINT = {
  f35: { primary: '#6d747c', secondary: '#474d55', pattern: 'twotone' },
  f22: { primary: '#8a929b', secondary: '#5a626c', pattern: 'camo' },
  su35: { primary: '#5f7f9c', secondary: '#2c3d50', pattern: 'splinter' },
  f15e: { primary: '#4a5058', secondary: '#33383f', pattern: 'solid' },
  orni: { primary: '#8c7a5b', secondary: '#3d3a33', pattern: 'fade' },
};

const noLevels = () => ({ gun: 0, missile: 0, engine: 0, fuel: 0, armor: 0, handling: 0, flares: 0 });

export function defaultJet(classId) {
  return {
    paint: { ...(DEFAULT_PAINT[classId] || SHIP_CLASSES[classId]?.paint || DEFAULT_PAINT.f35) },
    look: 3,
    trail: { id: 'off', color: '#ff6a00' },
    gun: 'rotary20',
    missile: 'heat',
    aux: 'none',
    plating: 'standard',
    levels: noLevels(),
    bought: noLevels(),
    builds: [null, null, null],
    build: 0,
  };
}

export function totalLevels(jet) {
  return TRACKS.reduce((sum, t) => sum + (jet.levels[t.id] || 0), 0);
}

const MARKS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
const RANKS = ['Service', 'Prototype', 'Experimental', 'Space-age'];

export function jetRank(jet) {
  const share = totalLevels(jet) / (TRACKS.length * MAX_LEVEL);
  const mark = Math.min(9, Math.floor(share * 10));
  const stages = Object.values(stagesFromLevels(jet.levels));
  const stage = Math.min(3, Math.floor(stages.reduce((a, v) => a + v, 0) / stages.length + 0.4));
  return { mark: `Mk ${MARKS[mark]}`, name: RANKS[stage], stage, share };
}

export function activeCombo(jet) {
  return COMBOS.find((c) => Object.entries(c.parts).every(([slot, ids]) => ids.includes(jet[slot]))) || null;
}

export const FALLBACK = { gun: 'rotary20', missile: 'heat', aux: 'none', plating: 'standard' };

export function rivalJet(classId, power = 0) {
  const jet = defaultJet(classId);
  const ace = Math.random() < 0.14;
  const reach = Math.max(0, Math.min(1, power)) * MAX_LEVEL * (ace ? 0.8 : 0.3 + Math.random() * 0.25);
  for (const key of Object.keys(jet.levels)) jet.levels[key] = Math.max(0, Math.min(MAX_LEVEL, Math.round(reach + Math.random() * 3 - 1)));
  jet.bought = { ...jet.levels };
  const roll = (slot, weights) => {
    const open = Object.entries(weights).filter(([id]) => isUnlocked(PARTS[slot][id], jet.levels));
    let left = Math.random() * open.reduce((sum, [, w]) => sum + w, 0);
    for (const [id, w] of open) {
      left -= w;
      if (left <= 0) return id;
    }
    return FALLBACK[slot];
  };
  jet.gun = roll('gun', { rotary20: 50, twin12: 18, cannon30: 20, rail: 8, pulse: 40, plasma: 14, beam: 14, lance: 6 });
  jet.missile = roll('missile', { heat: 50, radar: 30, swarm: 17, hyper: 14, emp: 7, singularity: 3 });
  jet.aux = roll('aux', { none: 26, rockets: 22, mines: 19, jammer: 16, tank: 10, shield: 14, hologram: 12, drones: 7, empBurst: 5, phase: 5 });
  jet.plating = roll('plating', { standard: 66, stripped: 16, titanium: 14, composite: 18, adaptive: 10 });
  return jet;
}

export function jetPower(jet, classId = null) {
  const tier = (classId && SHIP_CLASSES[classId]?.tier) || 1;
  return Math.min(1, totalLevels(jet) / (TRACKS.length * MAX_LEVEL) + (tier - 1) * 0.09);
}

const BASE_MASS = 200;
const MASS_SCALE = 3200;
const FLARE_TIERS = [
  { perSalvo: 8, decoy: 1, life: 1 },
  { perSalvo: 10, decoy: 1.12, life: 1.1 },
  { perSalvo: 11, decoy: 1.3, life: 1.2 },
  { perSalvo: 12, decoy: 1.5, life: 1.35 },
];

export function computeFit(classId, jet = defaultJet(classId)) {
  const cls = classFor(classId);
  const lv = { ...defaultJet(classId).levels, ...jet.levels };
  for (const key of Object.keys(lv)) lv[key] = Math.max(0, Math.min(MAX_LEVEL, Math.floor(lv[key]) || 0));
  const bought = jet.bought || {};
  const reached = Object.fromEntries(Object.keys(lv).map((key) => [key, Math.max(lv[key], bought[key] || 0)]));
  const pick = (slot) => {
    const part = PARTS[slot][jet[slot]];
    return part && isUnlocked(part, reached) ? part : PARTS[slot][FALLBACK[slot]];
  };
  const gun = pick('gun');
  const missile = pick('missile');
  const aux = pick('aux');
  const plating = pick('plating');
  const used = { gun: gun.id, missile: missile.id, aux: aux.id, plating: plating.id };
  const combo = activeCombo(used) || {};
  const stages = stagesFromLevels(lv);
  const payload = cls.payload || 1;
  const punch = cls.firepower || 1;
  const rearm = cls.rearm || 1;
  const mass = gun.mass + missile.mass + aux.mass + plating.mass;
  const load = mass > BASE_MASS ? (mass - BASE_MASS) * (1 - lv.engine * 0.03) : mass - BASE_MASS;
  const light = Math.min(1.1, Math.max(0.8, 1 - load / (MASS_SCALE * payload)));
  const gain = (curve, level) => 1 + CURVES[curve][level] / 100;
  const cut = (curve, level) => 1 - CURVES[curve][level] / 100;
  const engine = gain('speed', lv.engine);
  const weight = (combo.speed || 1) * (0.4 + 0.6 * light);
  const turn = (combo.turn || 1) * gain('turn', lv.handling) * light;
  const barrier = BARRIER[lv.armor] ? BARRIER[lv.armor] + (plating.barrier || 0) : 0;
  const flare = FLARE_TIERS[stageOf(lv.flares)];
  return {
    classId: cls.id,
    combo: combo.id || null,
    mass,
    stages,
    speed: cls.speed * weight * engine,
    boost: cls.boost * weight * (1 + (engine - 1) * 0.75),
    turn: cls.turn * turn,
    minRadius: cls.minRadius / turn,
    gLimit: cls.gLimit * turn * (1 + (engine - 1) * 0.9),
    roll: (cls.roll || 3) * (0.5 + 0.5 * light) * (1 + CURVES.turn[lv.handling] / 250),
    armor: cls.armor * plating.armor * (combo.armor || 1) * gain('armor', lv.armor),
    barrier,
    stealth: cls.stealth * (combo.stealth || 1),
    fuel: (cls.fuel || 8) * (aux.fuel || 1) * (combo.fuel || 1) * gain('burn', lv.fuel),
    energy: (cls.energy || 100) * gain('energy', lv.handling),
    gun: {
      ...gun,
      damage: gun.damage * punch * (combo.gunDamage || 1) * gain('power', lv.gun),
      splashDamage: (gun.splashDamage || 0) * punch * (combo.gunDamage || 1) * gain('power', lv.gun),
      heat: gun.heat * (combo.heat || 1),
      cooling: gun.cooling / Math.sqrt(rearm),
      refill: ((gun.refill || 0) * (combo.refill || 1)) / rearm,
      rounds: gun.energy ? gun.rounds : Math.round(gun.rounds * Math.sqrt(payload)),
    },
    missile: {
      ...missile,
      damage: (missile.damage || 0) * punch * (combo.missileDamage || 1) * gain('power', lv.missile),
      reload: (missile.reload || 0) * rearm * cut('reload', lv.missile),
      cooldown: (missile.cooldown || 0) * rearm,
      range: (missile.range || 0) * (combo.lockRange || 1),
      radius: (missile.radius || 0) * (combo.radius || 1),
      emp: (missile.emp || 0) * (combo.emp || 1),
      count: Math.round(missile.count * payload),
    },
    aux: {
      ...aux,
      count: aux.count ? Math.round(aux.count * (aux.needs ? 1 : payload)) + (combo.auxCount || 0) : 0,
      copies: (aux.copies || 0) + (aux.copies ? combo.copies || 0 : 0),
      radius: (aux.radius || 0) * (combo.radius || 1),
      emp: (aux.emp || 0) * (combo.emp || 1),
      damage: (aux.damage || 0) * punch,
      reload: (aux.reload || 0) * rearm * cut('utility', lv.flares),
      cooldown: (aux.cooldown || 0) * rearm,
    },
    flares: {
      count: 4 + Math.floor(lv.flares / 3) + (combo.flares || 0) + (cls.flareCount || 0),
      reload: 18 * rearm * cut('reload', lv.flares),
      cooldown: 2.5 * Math.max(0.6, rearm),
      tier: stageOf(lv.flares),
      ...flare,
    },
  };
}

const FIRING_COOL = 0.2;
const FIRING_REFILL = 0.5;

export function gunEndurance(gun) {
  if (!gun.interval) return { burst: 0, total: 0 };
  const dt = gun.interval;
  let heat = 0;
  let rounds = gun.rounds;
  let hot = false;
  let dry = false;
  let burst = 0;
  let total = 0;
  const cost = gun.energy ? gun.drain : 1;
  for (let t = 0; t < 30; t += dt) {
    heat = Math.max(0, heat - gun.cooling * (hot ? 1 : FIRING_COOL) * dt);
    if (hot && heat <= 0.35) hot = false;
    if (gun.energy) rounds = Math.min(gun.rounds, rounds + gun.refill * FIRING_REFILL * dt);
    if (dry && rounds >= gun.rounds * 0.2) dry = false;
    if (hot || dry || rounds < cost) {
      if (!burst) burst = t;
      if (gun.energy && rounds < cost) dry = true;
      continue;
    }
    rounds -= cost;
    heat += gun.heat;
    total += gun.damage + (gun.splashDamage || 0) * 0.35;
    if (heat >= 1) hot = true;
  }
  return { burst: burst || 30, total };
}
