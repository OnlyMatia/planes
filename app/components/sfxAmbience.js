import { audio, clamp01, live, Loop, pick, play, smooth, vary, duck } from './sfxCore.js';

const beds = {};
const weather = { at: -1, rainAt: -1, fullAt: -10 };
const sensed = { altitude: 1000, canyon: 0 };
let senseAt = -1;
let compass = 0;

function bed(name, key, gain, rate, tone, tau, filters = []) {
  if (!beds[key]) {
    if (gain < 0.0006) return;
    beds[key] = new Loop(name, { filters });
  }
  beds[key].set(gain, rate, tone, tau);
}

const RAIN = [{ type: 'lowpass', frequency: 9000, q: 0.5 }];
const GALE = [{ type: 'bandpass', frequency: 380, q: 0.6 }];

function rainfall(rain, speed) {
  bed('rainBed', 'rain', rain * (0.17 + 0.16 * speed), 0.86 + 0.22 * speed, 5200 + 6500 * rain, 0.4, RAIN);
  bed('drops', 'drops', rain * (0.2 + 0.2 * speed), 0.8 + 0.3 * speed, 0, 0.4);
}

export function updateRainSound(amount = 0, active = false) {
  if (!live()) return;
  const t = audio.ctx.currentTime;
  if (t - weather.fullAt < 1 || (t - weather.rainAt < 0.15 && active)) return;
  weather.rainAt = t;
  rainfall(active ? clamp01(amount) : 0, 0.5);
}

export function updateAmbience({ rain = 0, wind = 0, altitude = 1000, canyon = 0, night = 0, speed = 0 } = {}) {
  if (!live()) return;
  const t = audio.ctx.currentTime;
  weather.fullAt = t;
  if (t - weather.at < 0.09 && t >= weather.at) return;
  weather.at = t;
  const pace = clamp01(speed > 3 ? speed / 250 : speed);
  const wet = clamp01(rain);
  const gale = clamp01(wind);
  const low = smooth(1 - altitude / 620);
  const walls = clamp01(canyon) * low;
  const dark = clamp01(night);
  rainfall(wet, pace);
  bed('wind', 'gale', 0.05 * gale + 0.4 * gale * gale + 0.1 * walls, 0.62 + 0.25 * gale, 260 + 420 * gale + 200 * walls, 0.5, GALE);
  bed('howl', 'howl', walls * (0.16 + 0.2 * pace + 0.22 * gale) + dark * low * 0.045, 0.82 + 0.3 * pace + 0.16 * walls, 0, 0.6);
  bed('night', 'night', dark * (1 - 0.7 * wet) * (0.11 + 0.1 * low), 0.94, 0, 1.2);
}

export function senseTerrain(height, position) {
  if (!audio.ctx) return sensed;
  const t = audio.ctx.currentTime;
  if (t - senseAt < 0.12 && t >= senseAt) return sensed;
  senseAt = t;
  const ground = height(position.x, position.z);
  if (ground < -1e8) return sensed;
  sensed.altitude = position.y - ground;
  compass += 0.61;
  let walls = 0;
  for (let k = 0; k < 6; k++) {
    const a = compass + (k * Math.PI) / 3;
    const reach = 190 + 150 * (k % 2);
    walls += clamp01((height(position.x + Math.cos(a) * reach, position.z + Math.sin(a) * reach) - position.y + 90) / 190);
  }
  sensed.canyon += (clamp01(walls / 3.4) - sensed.canyon) * 0.22;
  return sensed;
}

export function playThunder(position, distance = 3000) {
  if (!live()) return;
  const close = clamp01(1 - (distance - 700) / 2600);
  const lag = 12;
  const shared = { ref: 1500, max: 30000, lag, priority: 3, air: false, limit: 2 };
  if (distance < 2500) {
    const shot = play(pick('thunderNear', 2), position, { ...shared, gain: 0.95 + 0.55 * close, rate: vary(0.08), echo: 0.4, tone: 2200 + 15000 * close * close });
    if (shot) duck('own', 0.5 - 0.15 * close, shot.at, 0.7, 0.9);
    play('far1', position, { ...shared, gain: 0.7, rate: 0.7 * vary(0.1), delay: 1.2 + Math.random() * 1.4, priority: 1 });
  } else if (distance < 5200) play('thunderMid', position, { ...shared, gain: 1.25, rate: vary(0.12), echo: 0.3 });
  else play('thunderFar', position, { ...shared, gain: 1.2, rate: vary(0.16), echo: 0.15 });
}
