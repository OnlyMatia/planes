import * as THREE from 'three';
import { air } from './airState.js';
import { env, START_CLOCK, updateLight } from './environment.js';
import { atmosphereUniforms } from './scatter.js';
import { settings } from './settings.js';
import { skyDiskUniforms } from './sky.js';

export const DAY_SECONDS = 720;
const NIGHT_PACE = 1.6;

export const STATES = {
  clear: { cloudy: 0, rain: 0, storm: 0, time: [70, 120], next: [['cloudy', 1]] },
  cloudy: { cloudy: 1, rain: 0, storm: 0, time: [35, 60], next: [['rain', 0.65], ['storm', 0.15], ['clear', 0.2]] },
  rain: { cloudy: 1, rain: 0.7, storm: 0.1, time: [55, 95], next: [['storm', 0.5], ['cloudy', 0.2], ['clear', 0.3]] },
  storm: { cloudy: 1, rain: 1, storm: 1, time: [65, 110], next: [['rain', 0.35], ['clear', 0.65]] },
};

const FIXED = {
  day: { clock: 0.42, weather: 'clear' },
  sunset: { clock: 0.728, weather: 'clear' },
  night: { clock: 0.9, weather: 'clear' },
  rain: { clock: 0.46, weather: 'rain' },
  storm: { clock: 0.62, weather: 'storm' },
};

let until = 0;
let applied = null;

function rand(range) {
  return range[0] + Math.random() * (range[1] - range[0]);
}

function snap(state) {
  env.weather = state;
  env.cloudy = STATES[state].cloudy;
  env.rain = STATES[state].rain;
  env.storm = STATES[state].storm;
  env.wet = env.rain > 0.3 ? 1 : 0;
}

export function resetWeather() {
  applied = null;
  env.time = 0;
  env.clock = START_CLOCK;
  env.flash = 0;
  snap('clear');
  until = rand([60, 85]);
}

export const weatherNow = () => [env.clock, env.weather, env.cloudy, env.rain, env.storm, env.wet];

export function followWeather([clock, weather, cloudy, rain, storm, wet]) {
  if (!STATES[weather] || FIXED[settings.sky]) return;
  env.weather = weather;
  const off = clock - env.clock - Math.round(clock - env.clock);
  if (Math.abs(off) > 0.02) {
    env.clock = clock;
    Object.assign(env, { cloudy, rain, storm, wet });
  } else env.clock = (env.clock + off * 0.2 + 1) % 1;
}

function choose(options) {
  let roll = Math.random();
  for (const [id, share] of options) {
    roll -= share;
    if (roll <= 0) return id;
  }
  return options[0][0];
}

function approach(value, target, seconds, dt) {
  const step = dt / seconds;
  return value < target ? Math.min(target, value + step) : Math.max(target, value - step);
}

export function updateWeather(dt, altitude) {
  const choice = FIXED[settings.sky] ? settings.sky : 'dynamic';
  if (choice !== applied) {
    const fixed = FIXED[choice];
    if (fixed) {
      env.clock = fixed.clock;
      snap(fixed.weather);
    } else if (applied) {
      snap('clear');
      until = env.time + rand(STATES.clear.time);
    }
    applied = choice;
  }
  env.time += dt;
  if (dt > 0 && choice === 'dynamic') {
    env.clock = (env.clock + (dt / DAY_SECONDS) * (1 + (NIGHT_PACE - 1) * env.night)) % 1;
    if (env.time > until && (!air.on || air.host)) {
      env.weather = choose(STATES[env.weather].next);
      until = env.time + rand(STATES[env.weather].time);
    }
  }
  const goal = STATES[env.weather];
  env.cloudy = approach(env.cloudy, goal.cloudy, 32, dt);
  env.rain = approach(env.rain, env.cloudy > 0.6 ? goal.rain : 0, 22, dt);
  env.storm = approach(env.storm, env.rain > 0.5 || !goal.storm ? goal.storm : 0, 16, dt);
  env.wet = approach(env.wet, env.rain > 0.12 ? 1 : 0, env.rain > 0.12 ? 22 : 70, dt);
  env.coverage = 0.47 + 0.14 * env.cloudy + 0.24 * env.rain + 0.1 * env.storm;

  const dawn = THREE.MathUtils.smoothstep(env.sunHeight, -9, 1) * (1 - THREE.MathUtils.smoothstep(env.sunHeight, 6, 20));
  env.haze = 1 + 9 * dawn + 3 * env.night + 7 * env.cloudy + 46 * env.rain + 14 * env.storm;
  updateLight(altitude);

  const u = atmosphereUniforms;
  u.haze.value = env.haze;
  u.wetness.value = env.wet;
  u.rainAmount.value = env.rain;
  u.nightAmount.value = env.night;
  u.envFlash.value = env.flash;
  u.envTime.value = env.time;
  skyDiskUniforms.starTurn.value = env.clock * Math.PI * 2;
}

export function clockText() {
  const minutes = Math.floor(env.clock * 24 * 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h < 10 ? '0' : ''}${h}:${m < 10 ? '0' : ''}${m}`;
}
