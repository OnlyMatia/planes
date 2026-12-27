export const GUNS = {
  rifle: { id: 'rifle', name: 'Assault rifle', auto: true, gap: 0.092, damage: 27, head: 2, mag: 30, reserve: 150, reload: 2.1, hip: 0.024, aimed: 0.0026, bloom: 0.0042, kick: 0.0058, sway: 0.004, fall: 70, fov: 44, pace: 1, raise: 0.17 },
  lmg: { id: 'lmg', name: 'Machine gun', auto: true, gap: 0.078, damage: 23, head: 1.8, mag: 100, reserve: 200, reload: 4.4, hip: 0.036, aimed: 0.0062, bloom: 0.0026, kick: 0.0048, sway: 0.006, fall: 80, fov: 46, pace: 0.84, raise: 0.26 },
  sniper: { id: 'sniper', name: 'Sniper rifle', auto: false, gap: 1.25, damage: 105, head: 2.5, mag: 5, reserve: 30, reload: 3, hip: 0.05, aimed: 0.0002, bloom: 0, kick: 0.042, sway: 0.003, fall: 900, fov: 13, pace: 0.92, raise: 0.24, scope: true },
  launcher: { id: 'launcher', name: 'Rocket launcher', auto: false, gap: 0.9, damage: 0, head: 1, mag: 1, reserve: 5, reload: 3.2, hip: 0.014, aimed: 0.002, bloom: 0, kick: 0.05, sway: 0.005, fall: 900, fov: 48, pace: 0.86, raise: 0.3, rocket: true },
};

export const GUN_ORDER = ['rifle', 'lmg', 'sniper', 'launcher'];
export const GRENADES = 3;
export const GRENADE_GAP = 1.4;
export const GRENADE_FUSE = 2.5;
export const STRIKE_COOLDOWN = 75;

export const BLASTS = {
  grenade: { radius: 7, damage: 125, size: 0.46 },
  rocket: { radius: 6.5, damage: 150, size: 0.6 },
  bomb: { radius: 10.5, damage: 190, size: 1.15 },
};

export const BOT_GUNS = {
  rifle: { gap: 0.105, damage: 22, mag: 30, reload: 2.4, burst: [3, 6], rest: [0.45, 1.25], error: 0.0135, reach: 125 },
  lmg: { gap: 0.085, damage: 18, mag: 80, reload: 4.2, burst: [7, 15], rest: [0.7, 1.6], error: 0.0195, reach: 125 },
};
