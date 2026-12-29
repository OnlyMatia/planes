export const GUNS = {
  rifle: { id: 'rifle', suits: [2, 3, 1], tier: 'gray', name: 'Assault rifle', short: 'Rifle', text: 'Red dot sight, no extras. Best from close to middle', auto: true, gap: 0.092, damage: 27, head: 2, mag: 30, reserve: 150, pack: 45, reload: 2.1, hip: 0.024, aimed: 0.0026, bloom: 0.0042, kick: 0.0058, sway: 0.004, near: 50, far: 150, least: 0.5, fov: 32, pace: 1, raise: 0.17 },
  lmg: { id: 'lmg', suits: [2, 3, 1], tier: 'blue', name: 'Machine gun', short: 'MG', text: 'A hundred bullets without a break. Best from close to middle', auto: true, gap: 0.078, damage: 28, head: 1.8, mag: 100, reserve: 200, pack: 50, reload: 4.4, hip: 0.036, aimed: 0.0062, bloom: 0.0026, kick: 0.0048, sway: 0.006, near: 55, far: 170, least: 0.45, fov: 35, pace: 0.84, raise: 0.26 },
  sniper: { id: 'sniper', suits: [1, 2, 3], tier: 'purple', name: 'Sniper rifle', short: 'Sniper', text: 'Big scope. The bullets never lose power. Aim for the head', auto: false, gap: 1.05, damage: 95, head: 2.5, mag: 5, reserve: 30, pack: 5, reload: 3, hip: 0.05, aimed: 0.0002, bloom: 0, kick: 0.042, sway: 0.003, near: 900, far: 1000, least: 1, fov: 11, pace: 0.92, raise: 0.24, scope: true },
  launcher: { id: 'launcher', tier: 'gold', name: 'Rocket launcher', short: 'Rocket', text: 'Blows up walls, cars and the tank', auto: false, gap: 0.9, damage: 0, head: 1, mag: 1, reserve: 5, pack: 1, reload: 3.2, hip: 0.014, aimed: 0.002, bloom: 0, kick: 0.05, sway: 0.005, near: 900, far: 1000, least: 1, fov: 48, pace: 0.86, raise: 0.3, rocket: true },
  pick: { id: 'pick', tier: 'gray', name: 'Pickaxe', short: 'Pick', melee: true, auto: true, gap: 0.72, damage: 95, head: 1.3, mag: 1, reserve: 0, pack: 0, reload: 1, hip: 0.01, aimed: 0.01, bloom: 0, kick: 0, sway: 0.006, near: 900, far: 1000, least: 1, fov: 72, pace: 1, raise: 0.12 },
  flamer: { id: 'flamer', tier: 'purple', name: 'Flamethrower', short: 'Flame', text: 'Sets trees, wood and grass on fire', auto: true, flame: true, gap: 0.08, damage: 0, head: 1, mag: 100, reserve: 200, pack: 60, reload: 3.4, hip: 0.03, aimed: 0.012, bloom: 0, kick: 0.0006, sway: 0.006, near: 900, far: 1000, least: 1, fov: 58, pace: 0.86, raise: 0.28 },
  silent: { id: 'silent', suits: [2, 3, 1], tier: 'blue', name: 'Silenced rifle', short: 'Quiet', text: 'Silencer: enemies do not hear you, but the bullets lose power sooner', auto: true, quiet: true, gap: 0.1, damage: 31, head: 2.3, mag: 30, reserve: 150, pack: 45, reload: 2, hip: 0.02, aimed: 0.0021, bloom: 0.0034, kick: 0.0044, sway: 0.004, near: 38, far: 120, least: 0.45, fov: 24, pace: 1, raise: 0.17 },
  smg: { id: 'smg', suits: [3, 1, 0], tier: 'green', name: 'Silenced SMG', short: 'SMG', text: 'Very fast and quiet. Strong up close, almost nothing far away', auto: true, quiet: true, gap: 0.064, damage: 25, head: 1.8, mag: 36, reserve: 216, pack: 54, reload: 1.7, hip: 0.018, aimed: 0.0052, bloom: 0.0026, kick: 0.0036, sway: 0.003, near: 15, far: 50, least: 0.18, fov: 42, pace: 1.08, raise: 0.12 },
  hush: { id: 'hush', suits: [1, 2, 3], tier: 'purple', name: 'Silenced sniper', short: 'Hush', text: 'A sniper that nobody hears', auto: false, quiet: true, gap: 1.1, damage: 76, head: 2.6, mag: 8, reserve: 40, pack: 8, reload: 2.7, hip: 0.045, aimed: 0.0003, bloom: 0, kick: 0.026, sway: 0.003, near: 180, far: 450, least: 0.65, fov: 12, pace: 0.95, raise: 0.22, scope: true },
  marks: { id: 'marks', suits: [1, 3, 2], tier: 'blue', name: 'Scoped rifle', short: 'Scoped', text: 'Long barrel and a scope. Quick single shots for far targets', auto: false, gap: 0.24, damage: 38, head: 2.2, mag: 20, reserve: 100, pack: 20, reload: 2.3, hip: 0.032, aimed: 0.0006, bloom: 0.006, kick: 0.013, sway: 0.004, near: 100, far: 280, least: 0.55, fov: 18, pace: 0.97, raise: 0.2, scope: true },
  heavy: { id: 'heavy', suits: [1, 3, 3], tier: 'gold', name: 'Heavy sniper', short: 'Heavy', text: 'One shot is enough, even through armor', auto: false, gap: 1.75, damage: 300, head: 2, chip: 6, mag: 5, reserve: 25, pack: 4, reload: 3.6, hip: 0.07, aimed: 0.0001, bloom: 0, kick: 0.07, sway: 0.004, near: 900, far: 1000, least: 1, fov: 6, pace: 0.8, raise: 0.34, scope: true },
  golden: { id: 'golden', suits: [3, 3, 2], tier: 'gold', name: 'Golden rifle', short: 'Gold', text: 'One bullet takes anyone down', auto: false, gap: 0.3, damage: 150, head: 2, chip: 2, mag: 12, reserve: 48, pack: 8, reload: 2.4, hip: 0.026, aimed: 0.0012, bloom: 0.008, kick: 0.02, sway: 0.004, near: 120, far: 340, least: 0.7, fov: 30, pace: 1, raise: 0.2 },
  scout: { id: 'scout', suits: [2, 3, 2], tier: 'green', name: 'Rifle with scope', short: 'Scope', text: 'A small scope for middle and far targets', auto: true, gap: 0.098, damage: 27, near: 70, far: 200, least: 0.5, head: 2.1, mag: 30, reserve: 150, pack: 45, reload: 2.2, hip: 0.028, aimed: 0.0015, bloom: 0.003, kick: 0.0056, sway: 0.004, fov: 22, pace: 0.98, raise: 0.18, scope: true },
  long: { id: 'long', suits: [1, 3, 3], tier: 'purple', name: 'Long barrel rifle', short: 'Long', text: 'Long barrel and a big scope. Strong even very far away', auto: true, gap: 0.115, damage: 34, near: 130, far: 340, least: 0.55, head: 2.2, mag: 25, reserve: 125, pack: 30, reload: 2.5, hip: 0.038, aimed: 0.0008, bloom: 0.0018, kick: 0.0044, sway: 0.004, fov: 15, pace: 0.92, raise: 0.22, scope: true },
  shotgun: { id: 'shotgun', suits: [3, 0, 0], tier: 'green', name: 'Shotgun', short: 'Shotgun', text: 'Very strong up close. Useless far away', auto: false, gap: 0.72, damage: 12, pellets: 9, head: 1.3, mag: 8, reserve: 40, pack: 10, reload: 2.8, hip: 0.042, aimed: 0.032, bloom: 0, kick: 0.034, sway: 0.004, near: 9, far: 26, least: 0.07, fov: 56, pace: 1, raise: 0.18 },
  pistol: { id: 'pistol', suits: [3, 2, 0], tier: 'gray', name: 'Pistol', short: 'Pistol', text: 'Small and quick. Aim for the head', auto: false, gap: 0.15, damage: 30, head: 3, mag: 12, reserve: 48, pack: 12, reload: 1.7, hip: 0.016, aimed: 0.0042, bloom: 0.009, kick: 0.011, sway: 0.003, near: 20, far: 70, least: 0.45, fov: 50, pace: 1.06, raise: 0.1, side: true },
  magnum: { id: 'magnum', suits: [3, 3, 1], tier: 'blue', name: 'Heavy pistol', short: 'Heavy pistol', text: 'Seven big bullets. One in the head is enough', auto: false, gap: 0.26, damage: 55, head: 3, mag: 7, reserve: 35, pack: 7, reload: 2, hip: 0.022, aimed: 0.0034, bloom: 0.02, kick: 0.03, sway: 0.004, near: 26, far: 90, least: 0.6, fov: 48, pace: 1.02, raise: 0.14, side: true },
  ...Object.fromEntries([['karambit', 'Karambit'], ['flip', 'Flip knife'], ['bayonet', 'Bayonet'], ['butterfly', 'Butterfly knife']].map(([id, name]) => [id, { id, tier: 'gold', name, short: 'Knife', melee: true, knife: true, auto: true, gap: 0.46, damage: 40, stab: 70, head: 1, mag: 1, reserve: 0, pack: 0, reload: 1, hip: 0.004, aimed: 0.004, bloom: 0, kick: 0, sway: 0.004, near: 900, far: 1000, least: 1, fov: 72, pace: 1.12, raise: 0.1 }])),
};
export const KNIVES = ['karambit', 'flip', 'bayonet', 'butterfly'];

const DUEL = {
  pistol: { damage: 34, head: 4, pierce: 0.55, pay: 300, error: 0.0125, burst: [1, 3], rest: [0.22, 0.5], gapBot: 0.2 },
  magnum: { damage: 55, head: 4, pierce: 0.93, pay: 300, gap: 0.27, error: 0.0115, burst: [1, 2], rest: [0.4, 0.7], gapBot: 0.34 },
  shotgun: { damage: 21, head: 1.5, pierce: 0.7, pay: 900, gap: 0.86, near: 8, far: 24, least: 0.12, error: 0.012, burst: [1, 1], rest: [0.1, 0.3], gapBot: 0.9 },
  smg: { damage: 25, head: 3.6, pierce: 0.6, pay: 600, near: 16, far: 60, least: 0.45, reserve: 108, error: 0.0145, burst: [5, 10], rest: [0.2, 0.5] },
  rifle: { damage: 36, head: 4, pierce: 0.775, pay: 300, gap: 0.1, reserve: 90, near: 60, far: 190, least: 0.75, error: 0.0105, burst: [2, 6], rest: [0.24, 0.55] },
  silent: { damage: 33, head: 4, pierce: 0.7, pay: 300, gap: 0.096, reserve: 90, near: 55, far: 180, least: 0.7, error: 0.0095, burst: [2, 6], rest: [0.24, 0.55] },
  lmg: { damage: 32, head: 3.6, pierce: 0.78, pay: 300, near: 60, far: 190, least: 0.7, error: 0.015, burst: [8, 16], rest: [0.4, 0.8] },
  hush: { damage: 82, head: 3, pierce: 0.85, pay: 300, gap: 1.2, near: 900, far: 1000, least: 1, error: 0.0052, burst: [1, 1], rest: [0.2, 0.6], gapBot: 1.3 },
  sniper: { damage: 115, head: 3, pierce: 0.975, pay: 100, gap: 1.4, error: 0.0046, burst: [1, 1], rest: [0.3, 0.8], gapBot: 1.5 },
};
const PLAIN = Object.fromEntries(Object.keys(DUEL).map((id) => [id, { ...GUNS[id] }]));
const DUEL_BOTS = {};
export let duel = false;

export function tuneGuns(on) {
  duel = on;
  for (const [id, more] of Object.entries(DUEL)) {
    for (const key of Object.keys(more)) if (!(key in PLAIN[id])) delete GUNS[id][key];
    Object.assign(GUNS[id], PLAIN[id], on ? more : null);
    const g = GUNS[id];
    if (on) DUEL_BOTS[id] = { gap: more.gapBot || g.gap, damage: g.damage, head: g.head, pellets: g.pellets || 1, mag: g.mag, reload: g.reload, burst: more.burst, rest: more.rest, error: more.error, reach: 120, near: g.near, far: g.far, least: g.least, quiet: !!g.quiet };
  }
}
export const pierceOf = (id) => GUNS[id]?.pierce ?? 0.7;

export function powerAt(gun, d) {
  if (d <= gun.near) return 1;
  return d >= gun.far ? gun.least : 1 - ((1 - gun.least) * (d - gun.near)) / (gun.far - gun.near);
}

export const TIERS = {
  gray: { name: 'Gray', tone: '#a9b4bd' },
  green: { name: 'Green', tone: '#58c96c' },
  blue: { name: 'Blue', tone: '#4aa5ff' },
  purple: { name: 'Purple', tone: '#b67cff' },
  gold: { name: 'Gold', tone: '#ffc33a' },
};

export const GUN_IDS = Object.keys(GUNS);
export const START_SLOTS = ['rifle', 'pick', null, null, null, null];
export const FINDS = { green: ['smg', 'shotgun', 'scout'], blue: ['lmg', 'silent', 'marks'], purple: ['sniper', 'long', 'hush', 'flamer'], gold: ['golden', 'launcher', 'heavy'] };
export const THROWS = ['grenade', 'smoke', 'flash', 'mine'];
export const THROW_NAMES = { grenade: 'Grenade', smoke: 'Smoke grenade', flash: 'Flash grenade', mine: 'Claymore mine' };
export const MOST = 3;
export const RADIOS = 2;
export const START_THROWS = { grenade: 3, smoke: 0, flash: 0, mine: 0 };
export const FUSES = { grenade: 2.5, smoke: 1.5, flash: 1.6 };
export const GRENADE_GAP = 1.4;
export const GRENADE_FUSE = 2.5;
export const STRIKE_COOLDOWN = 12;

export const BLASTS = {
  grenade: { radius: 7, damage: 125, size: 0.46 },
  rocket: { radius: 6.5, damage: 150, size: 0.6 },
  shell: { radius: 7.5, damage: 185, size: 0.8 },
  mine: { radius: 6, damage: 175, size: 0.5 },
  bomb: { radius: 10.5, damage: 190, size: 1.15 },
};

export const BOT_GUNS = {
  rifle: { gap: 0.105, damage: 22, mag: 30, reload: 2.4, burst: [3, 6], rest: [0.45, 1.25], error: 0.0135, reach: 125, near: 45, far: 150, least: 0.5 },
  lmg: { gap: 0.085, damage: 18, mag: 80, reload: 4.2, burst: [7, 15], rest: [0.7, 1.6], error: 0.0195, reach: 125, near: 55, far: 170, least: 0.45 },
  marks: { gap: 0.38, damage: 36, mag: 20, reload: 2.6, burst: [1, 3], rest: [0.8, 1.7], error: 0.0088, reach: 170, near: 130, far: 330, least: 0.65 },
};

const SHINY = new Set(['sniper', 'hush', 'heavy', 'marks', 'long']);
export const glares = (s) => s.alive && !s.down && s.aim > 0.55 && SHINY.has(s.arm || s.gun);
export const gunOf = (s) => (duel ? DUEL_BOTS[s.arm] || DUEL_BOTS.pistol : null) || BOT_GUNS[s.arm] || BOT_GUNS[s.gun] || BOT_GUNS.rifle;
