export const GUNS = {
  rifle: { id: 'rifle', name: 'Assault rifle', short: 'Rifle', auto: true, gap: 0.092, damage: 27, head: 2, mag: 30, reserve: 150, pack: 45, reload: 2.1, hip: 0.024, aimed: 0.0026, bloom: 0.0042, kick: 0.0058, sway: 0.004, fall: 70, fov: 32, pace: 1, raise: 0.17 },
  lmg: { id: 'lmg', name: 'Machine gun', short: 'MG', auto: true, gap: 0.078, damage: 23, head: 1.8, mag: 100, reserve: 200, pack: 50, reload: 4.4, hip: 0.036, aimed: 0.0062, bloom: 0.0026, kick: 0.0048, sway: 0.006, fall: 80, fov: 35, pace: 0.84, raise: 0.26 },
  sniper: { id: 'sniper', name: 'Sniper rifle', short: 'Sniper', auto: false, gap: 1.25, damage: 105, head: 2.5, mag: 5, reserve: 30, pack: 5, reload: 3, hip: 0.05, aimed: 0.0002, bloom: 0, kick: 0.042, sway: 0.003, fall: 900, fov: 11, pace: 0.92, raise: 0.24, scope: true },
  launcher: { id: 'launcher', name: 'Rocket launcher', short: 'Rocket', auto: false, gap: 0.9, damage: 0, head: 1, mag: 1, reserve: 5, pack: 1, reload: 3.2, hip: 0.014, aimed: 0.002, bloom: 0, kick: 0.05, sway: 0.005, fall: 900, fov: 48, pace: 0.86, raise: 0.3, rocket: true },
  pick: { id: 'pick', name: 'Pickaxe', short: 'Pick', melee: true, auto: true, gap: 0.72, damage: 95, head: 1.3, mag: 1, reserve: 0, pack: 0, reload: 1, hip: 0.01, aimed: 0.01, bloom: 0, kick: 0, sway: 0.006, fall: 900, fov: 72, pace: 1, raise: 0.12 },
  flamer: { id: 'flamer', name: 'Flamethrower', short: 'Flame', text: 'Sets trees, wood and grass on fire', auto: true, flame: true, gap: 0.08, damage: 0, head: 1, mag: 100, reserve: 200, pack: 60, reload: 3.4, hip: 0.03, aimed: 0.012, bloom: 0, kick: 0.0006, sway: 0.006, fall: 900, fov: 58, pace: 0.86, raise: 0.28 },
  silent: { id: 'silent', name: 'Silenced rifle', short: 'Quiet', text: 'Enemies do not hear you shoot', auto: true, quiet: true, gap: 0.1, damage: 26, head: 2.3, mag: 30, reserve: 150, pack: 45, reload: 2, hip: 0.02, aimed: 0.0021, bloom: 0.0034, kick: 0.0044, sway: 0.004, fall: 60, fov: 24, pace: 1, raise: 0.17 },
  smg: { id: 'smg', name: 'Silenced SMG', short: 'SMG', text: 'Very fast, light and quiet', auto: true, quiet: true, gap: 0.064, damage: 19, head: 1.8, mag: 36, reserve: 216, pack: 54, reload: 1.7, hip: 0.018, aimed: 0.0052, bloom: 0.0026, kick: 0.0036, sway: 0.003, fall: 34, fov: 42, pace: 1.08, raise: 0.12 },
  hush: { id: 'hush', name: 'Silenced sniper', short: 'Hush', text: 'One quiet shot from far away', auto: false, quiet: true, gap: 0.95, damage: 92, head: 2.6, mag: 8, reserve: 40, pack: 8, reload: 2.7, hip: 0.045, aimed: 0.0003, bloom: 0, kick: 0.026, sway: 0.003, fall: 900, fov: 12, pace: 0.95, raise: 0.22, scope: true },
  marks: { id: 'marks', name: 'Scoped rifle', short: 'Scoped', text: 'Four times zoom, quick single shots', auto: false, gap: 0.2, damage: 52, head: 2.2, mag: 20, reserve: 100, pack: 20, reload: 2.3, hip: 0.032, aimed: 0.0006, bloom: 0.006, kick: 0.013, sway: 0.004, fall: 260, fov: 18, pace: 0.97, raise: 0.2, scope: true },
  heavy: { id: 'heavy', name: 'Heavy sniper', short: 'Heavy', text: 'The strongest shot and the longest scope', auto: false, gap: 1.75, damage: 210, head: 2, chip: 6, mag: 5, reserve: 25, pack: 4, reload: 3.6, hip: 0.07, aimed: 0.0001, bloom: 0, kick: 0.07, sway: 0.004, fall: 1400, fov: 6, pace: 0.8, raise: 0.34, scope: true },
  shotgun: { id: 'shotgun', name: 'Shotgun', short: 'Shotgun', text: 'Knocks down anyone up close', auto: false, gap: 0.72, damage: 15, pellets: 9, head: 1.3, mag: 8, reserve: 40, pack: 10, reload: 2.8, hip: 0.042, aimed: 0.032, bloom: 0, kick: 0.034, sway: 0.004, fall: 14, fov: 56, pace: 1, raise: 0.18 },
};

export const GUN_IDS = Object.keys(GUNS);
export const START_SLOTS = ['rifle', 'lmg', 'sniper', 'launcher', 'pick', null];
export const FINDS = ['flamer', 'silent', 'marks', 'heavy', 'smg', 'hush', 'shotgun'];
export const GRENADES = 3;
export const GRENADE_GAP = 1.4;
export const GRENADE_FUSE = 2.5;
export const STRIKE_COOLDOWN = 75;

export const BLASTS = {
  grenade: { radius: 7, damage: 125, size: 0.46 },
  rocket: { radius: 6.5, damage: 150, size: 0.6 },
  shell: { radius: 7.5, damage: 185, size: 0.8 },
  bomb: { radius: 10.5, damage: 190, size: 1.15 },
};

export const BOT_GUNS = {
  rifle: { gap: 0.105, damage: 22, mag: 30, reload: 2.4, burst: [3, 6], rest: [0.45, 1.25], error: 0.0135, reach: 125 },
  lmg: { gap: 0.085, damage: 18, mag: 80, reload: 4.2, burst: [7, 15], rest: [0.7, 1.6], error: 0.0195, reach: 125 },
  marks: { gap: 0.38, damage: 36, mag: 20, reload: 2.6, burst: [1, 3], rest: [0.8, 1.7], error: 0.0088, reach: 170 },
};

export const gunOf = (s) => BOT_GUNS[s.arm] || BOT_GUNS[s.gun] || BOT_GUNS.rifle;
