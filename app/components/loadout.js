import { classFor } from './classes.js';

export const SLOTS = [
  { id: 'gun', name: 'Gun' },
  { id: 'missile', name: 'Missiles' },
  { id: 'aux', name: 'Utility' },
  { id: 'plating', name: 'Airframe' },
];

export const PARTS = {
  gun: {
    rotary20: { id: 'rotary20', name: '20 mm Rotary', description: 'Balanced cannon with a steady stream of fire.', price: 0, mass: 110, damage: 0.11, interval: 0.07, speed: 950, spread: 0.004, size: 1, rounds: 520, heat: 0.026, cooling: 0.42 },
    twin12: { id: 'twin12', name: 'Twin 12.7 mm', description: 'Light guns. Weak hits, but the jet gets faster and nimbler.', price: 18000, mass: 40, damage: 0.062, interval: 0.055, speed: 880, spread: 0.007, size: 0.75, rounds: 900, heat: 0.015, cooling: 0.5 },
    cannon30: { id: 'cannon30', name: '30 mm Cannon', description: 'Slow, heavy shells that tear through armor.', price: 68000, mass: 250, damage: 0.28, interval: 0.17, speed: 820, spread: 0.005, size: 1.6, rounds: 190, heat: 0.06, cooling: 0.34 },
    rail: { id: 'rail', name: 'Rail Cannon', description: 'One precise, very fast slug at a time.', price: 340000, mass: 420, damage: 1, interval: 1.15, speed: 1900, spread: 0, size: 2.4, rounds: 36, heat: 0.34, cooling: 0.3 },
  },
  missile: {
    none: { id: 'none', name: 'Clean rails', description: 'No missiles. Saves weight.', price: 0, mass: 0, count: 0 },
    heat: { id: 'heat', name: 'Heat Seeker', description: 'Quick lock at short range.', price: 0, mass: 90, count: 4, salvo: 1, lockTime: 1.3, range: 1200, cone: 11, speed: 430, turn: 2.6, damage: 0.62, reload: 16, cooldown: 1.6, life: 6 },
    radar: { id: 'radar', name: 'Radar Missile', description: 'Long range and a hard hit, but slow to lock.', price: 58000, mass: 170, count: 4, salvo: 1, lockTime: 3, range: 2800, cone: 8, speed: 560, turn: 1.7, damage: 0.95, reload: 24, cooldown: 2.2, life: 8 },
    swarm: { id: 'swarm', name: 'Micro Swarm', description: 'Four small missiles per launch. Hard to decoy all of them.', price: 145000, mass: 150, count: 3, salvo: 4, lockTime: 1.9, range: 1400, cone: 12, speed: 400, turn: 3.1, damage: 0.2, reload: 26, cooldown: 3, life: 5 },
    breaker: { id: 'breaker', name: 'Hull Breaker', description: 'Slow heavy missile for bombers and turrets.', price: 220000, mass: 320, count: 2, salvo: 1, lockTime: 2.6, range: 2200, cone: 9, speed: 330, turn: 1, damage: 2.6, reload: 40, cooldown: 4, life: 9 },
  },
  aux: {
    none: { id: 'none', name: 'Empty bay', description: 'Nothing fitted. Saves weight.', price: 0, mass: 0, count: 0, active: false },
    rockets: { id: 'rockets', name: 'Rocket Pod', description: 'Unguided rockets fired in pairs.', price: 32000, mass: 140, count: 14, perUse: 2, active: true, damage: 0.32, speed: 620, life: 2.6, cooldown: 0.45, reload: 5 },
    mines: { id: 'mines', name: 'Air Mines', description: 'Dropped behind you. They blow up when a pursuer gets close.', price: 52000, mass: 130, count: 4, perUse: 1, active: true, damage: 0.8, radius: 70, life: 12, cooldown: 1.6, reload: 20 },
    tank: { id: 'tank', name: 'Fuel Tank', description: 'Much longer afterburner. Always on.', price: 24000, mass: 210, count: 0, active: false, fuel: 1.6 },
    jammer: { id: 'jammer', name: 'ECM Jammer', description: 'Breaks locks and confuses missiles for four seconds.', price: 125000, mass: 85, count: 3, perUse: 1, active: true, duration: 4, cooldown: 9, reload: 30 },
  },
  plating: {
    standard: { id: 'standard', name: 'Standard', description: 'Factory airframe.', price: 0, mass: 0, armor: 1 },
    stripped: { id: 'stripped', name: 'Stripped', description: 'Everything spare is removed. Lighter, but fragile.', price: 26000, mass: -160, armor: 0.78 },
    titanium: { id: 'titanium', name: 'Titanium', description: 'Armored cockpit and engines. Heavy.', price: 95000, mass: 280, armor: 1.4 },
  },
};

export const COMBOS = [
  { id: 'featherweight', name: 'Featherweight', description: '+7% speed, +9% turning', parts: { gun: ['twin12'], missile: ['none', 'heat'], aux: ['none'], plating: ['stripped'] }, speed: 1.07, turn: 1.09 },
  { id: 'sniper', name: 'Sniper', description: '+20% lock range, 15% less gun heat', parts: { gun: ['rail'], missile: ['radar'] }, lockRange: 1.2, heat: 0.85 },
  { id: 'brawler', name: 'Brawler', description: '+12% gun damage, +10% armor', parts: { gun: ['cannon30'], aux: ['rockets'], plating: ['titanium'] }, gunDamage: 1.12, armor: 1.1 },
  { id: 'ghost', name: 'Ghost', description: 'Enemies notice you 20% later', parts: { missile: ['radar'], aux: ['jammer'], plating: ['standard', 'stripped'] }, stealth: 0.8 },
  { id: 'trapper', name: 'Trapper', description: 'One extra mine and flare salvo', parts: { missile: ['swarm'], aux: ['mines'] }, auxCount: 1, flares: 1 },
  { id: 'interceptor', name: 'Interceptor', description: '+6% speed, +15% afterburner', parts: { gun: ['twin12', 'rotary20'], missile: ['radar'], aux: ['tank'] }, speed: 1.06, fuel: 1.15 },
];

export const MAX_LEVEL = 10;

export const TRACKS = [
  { id: 'gun', name: 'Gun', effect: '+4% damage', base: 7000 },
  { id: 'missile', name: 'Missiles', effect: '+4% damage, 3% faster reload', base: 9000 },
  { id: 'engine', name: 'Engine', effect: '+1.5% speed', base: 11000 },
  { id: 'fuel', name: 'Afterburner', effect: '+6% burn time', base: 6000 },
  { id: 'armor', name: 'Armor', effect: '+5% armor', base: 8000 },
  { id: 'handling', name: 'Handling', effect: '+2% turning, +4% energy', base: 10000 },
  { id: 'flares', name: 'Flares', effect: '4% faster reload, extra salvo every 3 levels', base: 5000 },
];

export function upgradePrice(trackId, level) {
  const track = TRACKS.find((t) => t.id === trackId);
  if (!track || level >= MAX_LEVEL) return null;
  const raw = track.base * Math.pow(1.75, level);
  const step = raw > 100000 ? 5000 : raw > 20000 ? 1000 : 500;
  return Math.round(raw / step) * step;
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

export function defaultJet(classId) {
  return {
    paint: { ...(DEFAULT_PAINT[classId] || DEFAULT_PAINT.f35) },
    gun: 'rotary20',
    missile: 'heat',
    aux: 'none',
    plating: 'standard',
    levels: { gun: 0, missile: 0, engine: 0, fuel: 0, armor: 0, handling: 0, flares: 0 },
  };
}

export function activeCombo(jet) {
  return COMBOS.find((c) => Object.entries(c.parts).every(([slot, ids]) => ids.includes(jet[slot]))) || null;
}

const BASE_MASS = 200;
const MASS_SCALE = 3200;

export function computeFit(classId, jet = defaultJet(classId)) {
  const cls = classFor(classId);
  const pick = (slot) => PARTS[slot][jet[slot]] || Object.values(PARTS[slot])[0];
  const gun = pick('gun');
  const missile = pick('missile');
  const aux = pick('aux');
  const plating = pick('plating');
  const lv = { ...defaultJet(classId).levels, ...jet.levels };
  const combo = activeCombo(jet) || {};
  const payload = cls.payload || 1;
  const mass = gun.mass + missile.mass + aux.mass + plating.mass;
  const light = Math.min(1.1, Math.max(0.8, 1 - (mass - BASE_MASS) / (MASS_SCALE * payload)));
  const engine = 1 + lv.engine * 0.015;
  const handling = 1 + lv.handling * 0.02;
  const speed = (combo.speed || 1) * engine * (0.4 + 0.6 * light);
  const turn = (combo.turn || 1) * handling * light;
  return {
    classId: cls.id,
    combo: combo.id || null,
    mass,
    speed: cls.speed * speed,
    boost: cls.boost * speed,
    turn: cls.turn * turn,
    minRadius: cls.minRadius / turn,
    gLimit: cls.gLimit * turn,
    roll: (cls.roll || 3) * (0.5 + 0.5 * light),
    armor: cls.armor * plating.armor * (combo.armor || 1) * (1 + lv.armor * 0.05),
    stealth: cls.stealth * (combo.stealth || 1),
    fuel: (cls.fuel || 8) * (aux.fuel || 1) * (combo.fuel || 1) * (1 + lv.fuel * 0.06),
    energy: (cls.energy || 100) * (1 + lv.handling * 0.04),
    gun: {
      ...gun,
      damage: gun.damage * (combo.gunDamage || 1) * (1 + lv.gun * 0.04),
      heat: gun.heat * (combo.heat || 1),
      rounds: Math.round(gun.rounds * Math.sqrt(payload)),
    },
    missile: {
      ...missile,
      damage: (missile.damage || 0) * (1 + lv.missile * 0.04),
      reload: (missile.reload || 0) * (1 - lv.missile * 0.03),
      range: (missile.range || 0) * (combo.lockRange || 1),
      count: Math.round(missile.count * payload),
    },
    aux: { ...aux, count: aux.count ? Math.round(aux.count * payload) + (combo.auxCount || 0) : 0 },
    flares: { count: 4 + Math.floor(lv.flares / 3) + (combo.flares || 0), reload: 18 * (1 - lv.flares * 0.04), cooldown: 2.5 },
  };
}
