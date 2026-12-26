import { audio, clamp01, deafen, duck, gate, live, Loop, pick, play, smooth, vary } from './sfxCore.js';
import { stress } from './sfxEngine.js';

const pilot = { at: -1, hull: -1, effort: 0, beatAt: 0, alarmAt: 0, hitAt: -10, down: false };
const lungs = {};
const seeker = { at: -10, voice: null, tone: null, level: 0, locked: false };
const threat = { at: -10, quietUntil: 0 };

export function playDamage(amount = 0.1) {
  if (!live()) return;
  const t = audio.ctx.currentTime;
  pilot.hitAt = t;
  const hard = clamp01(amount / 0.4);
  if (gate('hull', 0.055)) play(pick('hull', 2), null, { gain: 0.42 + 0.5 * hard, rate: vary(0.2) * (1.12 - 0.25 * hard), bus: 'gun', priority: 3, limit: 3, echo: 0.05 });
  if (hard > 0.28 && gate('rupture', 0.5)) play('rupture', null, { gain: 0.45 + 0.45 * hard, rate: vary(0.14), bus: 'gun', priority: 3, limit: 1 });
  if (hard > 0.42 && gate('concussion', 1.2)) {
    play('boom2', null, { gain: 0.6 * hard, rate: 0.72 * vary(0.08), bus: 'gun', priority: 3, limit: 1, tone: 900 });
    play('ringing', null, { gain: 0.05 + 0.09 * hard, rate: vary(0.05), bus: 'cockpit', priority: 2, limit: 1 });
    deafen(0.45 + 0.5 * hard, t + 0.05);
  }
  if (hard > 0.12) duck('own', 0.62 - 0.25 * hard, t, 0.12 + 0.5 * hard, 0.4);
  if (hard > 0.2 && gate('bleep', 1.6)) play('bleep', null, { gain: 0.16, rate: vary(0.01), delay: 0.28, bus: 'cockpit', priority: 3 });
}

function lung(name, gain, rate, tau) {
  if (!lungs[name]) {
    if (gain < 0.0006) return;
    lungs[name] = new Loop(name, { bus: 'cockpit' });
  }
  lungs[name].set(gain, rate, 0, tau);
}

export function updatePilot({ gLoad = 1, hull = 1, emp = false } = {}) {
  if (!live()) return;
  const t = audio.ctx.currentTime;
  const g = Math.abs(Number(gLoad) || 0);
  stress.gLoad = g;
  stress.at = t;
  const drop = pilot.hull - hull;
  if (pilot.hull > 0 && drop > 0.004 && t - pilot.hitAt > 0.05) playDamage(drop);
  if (pilot.hull > 0 && hull <= 0) {
    deafen(1, t);
    play('ringing', null, { gain: 0.13, bus: 'cockpit', priority: 3, limit: 1 });
  }
  pilot.hull = hull;
  if (!!emp !== pilot.down) {
    pilot.down = !!emp;
    if (emp) playPowerDown();
    else if (hull > 0) playReboot();
  }
  const dt = t - pilot.at;
  if (dt >= 0 && dt < 0.09) return;
  pilot.at = t;
  const span = Math.min(0.3, Math.max(0, dt));
  const pull = smooth((g - 4) / 3.4);
  pilot.effort += (Math.max(pull, hull < 0.35 && hull > 0 ? 0.6 : 0) - pilot.effort) * (1 - Math.exp(-span / (pull > pilot.effort ? 1.4 : 5)));
  const alive = hull > 0 ? 1 : 0;
  lung('strain', alive * pull * 0.6, 1 + 0.12 * pilot.effort, 0.3);
  lung('breath', alive * Math.max(0, pilot.effort - 0.12) * (1 - pull) * 0.5, 1.05 + 0.75 * pilot.effort, 0.45);
  const fear = alive * clamp01((0.38 - hull) / 0.34);
  if (fear > 0.02) {
    if (pilot.beatAt < t - 1.5) pilot.beatAt = t;
    if (pilot.beatAt < t + 0.12) {
      play('heart', null, { gain: 0.3 + 0.42 * fear, rate: 1 + 0.16 * fear, delay: Math.max(0, pilot.beatAt - t), bus: 'cockpit', priority: 3, limit: 3 });
      pilot.beatAt += (60 / (84 + 62 * fear)) * vary(0.03);
    }
    if (hull < 0.2 && t > pilot.alarmAt) {
      pilot.alarmAt = t + 3.4;
      play('bleep', null, { gain: 0.09, bus: 'cockpit', priority: 2 });
    }
  }
}

export function playPowerDown() {
  if (!gate('powerdown', 1)) return;
  play('powerdown', null, { gain: 0.62, rate: vary(0.05), bus: 'cockpit', priority: 3 });
  duck('own', 0.25, 0, 0.9, 1.2);
}

export function playReboot() {
  if (gate('reboot', 1)) play('reboot', null, { gain: 0.3, rate: vary(0.02), bus: 'cockpit', priority: 3 });
}

export function playStall() {
  if (!gate('stall', 0.42)) return;
  play('stall', null, { gain: 0.2, rate: vary(0.012), bus: 'cockpit', priority: 3, limit: 1 });
  duck('own', 0.72, 0, 0.3, 0.2);
}

export function playPullUp(danger = 0.5) {
  if (!gate('pullup', 1.15 - 0.27 * clamp01(danger))) return;
  play('pullup', null, { gain: 0.2 + 0.09 * clamp01(danger), rate: 1 + 0.05 * clamp01(danger), bus: 'cockpit', priority: 3, limit: 1 });
  duck('own', 0.62, 0, 0.75, 0.25);
}

export function playLaunchAlarm() {
  if (!gate('launch', 2.4)) return;
  threat.quietUntil = audio.ctx.currentTime + 1.05;
  play('launch', null, { gain: 0.34, rate: vary(0.015), bus: 'cockpit', priority: 3, limit: 1 });
  duck('own', 0.45, 0, 1.2, 0.35);
}

export function playWarning(close = false) {
  if (!live()) return;
  const t = audio.ctx.currentTime;
  const fresh = t - threat.at > 2.5;
  threat.at = t;
  if (fresh) {
    playLaunchAlarm();
    return;
  }
  if (t < threat.quietUntil) return;
  play(close ? 'chirpNear' : 'chirp', null, { gain: close ? 0.24 : 0.16, rate: vary(0.012), bus: 'cockpit', priority: 3, limit: 2 });
  duck('own', close ? 0.6 : 0.75, 0, 0.18, 0.2);
}

const GROWL = [{ type: 'lowpass', frequency: 700, q: 1.1 }];

export function updateSeeker(progress = 0, locked = false) {
  if (!live()) return;
  const t = audio.ctx.currentTime;
  const p = clamp01(progress);
  if (!p && !locked && !seeker.level) return;
  seeker.at = t;
  if (!seeker.voice) {
    seeker.voice = new Loop('growl', { bus: 'cockpit', filters: GROWL });
    seeker.tone = new Loop('lockTone', { bus: 'cockpit' });
  }
  if (locked && !seeker.locked) duck('own', 0.7, t, 0.35, 0.3);
  seeker.locked = locked;
  seeker.level = locked ? 1 : p;
  const on = p > 0.02 || locked;
  seeker.voice.set(on ? (locked ? 0.075 : 0.07 + 0.09 * p) : 0, 0.72 + 0.62 * p * p + (locked ? 0.12 : 0), 420 + 2600 * p * p, 0.06);
  seeker.tone.set(locked ? 0.095 : 0, 1, 0, 0.025);
}

export function seekerActive() {
  return live() && audio.ctx.currentTime - seeker.at < 0.5;
}
