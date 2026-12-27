import * as THREE from 'three';
import { audio, camPos, clamp01, deafen, duck, gate, live, pick, place, play, vary } from './sfxCore.js';
import { trafficActive } from './sfxEngine.js';
import { seekerActive } from './sfxPilot.js';

export { audioBus, clearSounds, endSounds, initAudio, suspendAudio, updateListener, voiceCount } from './sfxCore.js';
export { engineCharacter, updateEngine, updateTraffic } from './sfxEngine.js';
export { playThunder, senseTerrain, updateAmbience, updateRainSound } from './sfxAmbience.js';
export { playDamage, playLaunchAlarm, playPowerDown, playPullUp, playReboot, playStall, playWarning, updatePilot, updateSeeker } from './sfxPilot.js';
export { soundBankState } from './soundBank.js';

export const gunVoices = {};

const LOOP_GUNS = {
  rotary20: { name: 'rip', gain: 0.52, tail: 0.5, hold: 0.13, far: 0 },
  twin12: { name: 'rattle', gain: 0.4, tail: 0.3, hold: 0.12, far: 1 },
};
const BURST_SLOTS = 6;
const BURST_REACH = 130;
const FAR_GUNS = 620;
const bursts = Array.from({ length: BURST_SLOTS }, () => ({ until: 0, nextAt: 0, position: new THREE.Vector3() }));
let gunLoop = null;
let gunTails = null;

function gunName(size, gunId) {
  if (gunId) return gunId;
  return size > 2.1 ? 'rail' : size > 1.4 ? 'cannon30' : size < 0.9 ? 'twin12' : 'rotary20';
}

function stopGunLoop() {
  if (!gunLoop) return;
  gunLoop.src.onended = null;
  gunLoop.level.disconnect();
  gunLoop = null;
}

function holdGun(kind) {
  const { ctx, bank } = audio;
  const spec = LOOP_GUNS[kind];
  if (!bank[spec.name] || !bank.ripTail) return;
  const now = ctx.currentTime;
  if (gunLoop && (gunLoop.kind !== kind || now > gunLoop.until)) stopGunLoop();
  if (!gunLoop) {
    const src = ctx.createBufferSource();
    src.buffer = bank[spec.name];
    src.loop = true;
    const pace = vary(0.025);
    src.playbackRate.setValueAtTime(pace * 0.8, now);
    src.playbackRate.setTargetAtTime(pace, now, 0.06);
    const level = ctx.createGain();
    level.gain.setValueAtTime(0, now);
    level.gain.linearRampToValueAtTime(spec.gain, now + 0.016);
    src.connect(level).connect(audio.gun);
    const wet = ctx.createGain();
    wet.gain.value = 0.16;
    level.connect(wet).connect(audio.echo);
    src.start(now, Math.random() * src.buffer.duration);
    gunLoop = { kind, src, level, until: 0, tail: null };
    src.onended = stopGunLoop;
    if (gate('spinup', 0.5)) play('click', null, { gain: 0.2, rate: 0.7 * vary(0.1), bus: 'gun', priority: 1 });
  }
  const end = now + spec.hold;
  gunLoop.until = end;
  gunLoop.level.gain.cancelScheduledValues(now);
  gunLoop.level.gain.setTargetAtTime(spec.gain, now, 0.012);
  gunLoop.level.gain.setTargetAtTime(0, end - 0.03, 0.012);
  gunLoop.src.stop(end + 0.07);
  duck('own', 0.74, now, spec.hold, 0.3);
  if (!gunTails) {
    gunTails = ctx.createGain();
    gunTails.connect(audio.gun);
  }
  gunTails.gain.value = spec.tail;
  if (gunLoop.tail) {
    gunLoop.tail.stop();
    gunLoop.tail.disconnect();
  }
  const tail = ctx.createBufferSource();
  tail.buffer = bank.ripTail;
  tail.playbackRate.value = gunLoop.src.playbackRate.value;
  tail.connect(gunTails);
  tail.onended = () => tail.disconnect();
  tail.start(end - 0.045);
  gunLoop.tail = tail;
}

function burstFrom(kind, position) {
  const now = audio.ctx.currentTime;
  let slot = null;
  let spare = null;
  for (const b of bursts) {
    if (now > b.until + 0.4) spare = b;
    else if (b.position.distanceToSquared(position) < BURST_REACH * BURST_REACH) slot = b;
  }
  slot = slot || spare;
  if (!slot) return;
  slot.position.copy(position);
  if (now < slot.nextAt) return;
  const spec = LOOP_GUNS[kind];
  if (camPos.distanceTo(position) > FAR_GUNS) {
    slot.nextAt = now + 0.42;
    slot.until = now + 0.46;
    play(`gunFar${spec.far}`, position, { gain: spec.gain * 2.6, rate: vary(0.07), ref: 70, max: 3400, priority: 0, echo: 0.25, limit: 5 });
    return;
  }
  slot.nextAt = now + 0.2;
  slot.until = now + 0.24;
  play(spec.name, position, { gain: spec.gain * 1.7, rate: vary(0.05), ref: 55, max: 1600, priority: 0, length: 0.27, echo: 0.2, limit: 8 });
}

export function playLaser(enemy = false, position = null, size = 1, gunId = null) {
  if (!live()) return;
  if (gunVoices[gunId]) {
    gunVoices[gunId](position, enemy);
    return;
  }
  const kind = gunName(size, gunId);
  if (LOOP_GUNS[kind]) {
    if (position) burstFrom(kind, position);
    else holdGun(kind);
    return;
  }
  const rail = kind === 'rail';
  const name = rail ? 'rail' : pick('cannon', 2);
  if (position) {
    play(name, position, { gain: (rail ? 1.5 : 1.15) * (enemy ? 1.1 : 1), rate: vary(0.07), ref: 60, max: rail ? 5000 : 3200, priority: rail ? 2 : 0, echo: 0.35, limit: 5 });
    return;
  }
  play(name, null, { gain: rail ? 0.95 : 0.6, rate: vary(0.05), bus: 'gun', priority: 2, echo: rail ? 0.3 : 0.16, limit: 4 });
  duck('own', rail ? 0.45 : 0.7, 0, rail ? 0.3 : 0.09, 0.3);
}

export function playSnap(position = null) {
  if (!gate('snap', 0.035)) return;
  play(pick('snap', 3), position, { gain: position ? 0.95 : 0.5, rate: vary(0.2), ref: 14, max: 160, lag: 0.1, priority: 2, air: false, hrtf: true, echo: 0.08, limit: 5 });
}

export function playDry() {
  if (gate('dry', 0.2)) play('click', null, { gain: 0.42, rate: vary(0.08), bus: 'gun', priority: 2 });
}

export function playOverheat() {
  if (gate('overheat', 0.5)) play('hiss', null, { gain: 0.4, rate: vary(0.08), bus: 'gun', priority: 3 });
}

export function playRocket(position = null) {
  play('whoosh', position, { gain: position ? 1.3 : 0.62, rate: vary(0.1), ref: 60, max: 2400, priority: position ? 1 : 2, bus: position ? 'world' : 'gun', echo: 0.15, limit: 5 });
}

export function playMineArm(position = null) {
  play('click', position, { gain: position ? 0.7 : 0.45, rate: 0.6 * vary(0.06), ref: 35, max: 700, bus: position ? 'world' : 'gun', priority: 1 });
  play(pick('metal', 3), position, { gain: position ? 0.4 : 0.2, rate: 0.6 * vary(0.06), ref: 35, max: 700, bus: position ? 'world' : 'gun', priority: 1 });
  if (!position) playBeep(620, 0.05, 0.03);
}

function shake(size, distance, at) {
  const force = Math.sqrt(size) * (160 / Math.max(160, distance));
  if (force < 0.12) return;
  duck('own', Math.max(0.26, 1 - 0.75 * force), at, 0.12 + 0.3 * Math.min(2, size) * Math.min(1, force * 1.5), 0.45);
  if (size >= 0.6 && distance < 34 * size + 14) deafen(Math.min(1, 0.45 + 0.25 * size), at + 0.09);
}

export function playExplosion(position, size = 1) {
  if (!live()) return;
  const scale = Math.max(0.2, size);
  const distance = position ? camPos.distanceTo(position) : 0;
  const ref = 125 * Math.sqrt(scale);
  const power = Math.min(1.9, 1.05 * scale ** 0.4);
  const rate = vary(0.11) / Math.min(2, Math.max(0.45, scale)) ** 0.24;
  if (distance > 1500) {
    play(pick('far', 2), position, { gain: power * 1.7, rate, ref, max: 11000, lag: 9, priority: 2, echo: 0.35, limit: 4 });
    return;
  }
  const huge = scale > 2;
  const shot = play(huge ? pick('blast', 2) : pick('boom', 3), position, { gain: power, rate: huge ? vary(0.08) : rate, ref, max: 9000, priority: 3, echo: huge ? 0.55 : 0.4, limit: 5 });
  if (!shot) return;
  shake(scale, distance, shot.at);
  if (scale < 0.55) return;
  const lag = shot.at - audio.ctx.currentTime;
  play(pick('far', 2), position, { gain: power * (huge ? 0.8 : 0.36), rate: rate * 0.85, ref: ref * 1.3, max: 9000, lag: 0, delay: lag + 0.45 + Math.random() * 1.3, priority: huge ? 2 : 0, limit: 4 });
}

export function playMineBlast(position) {
  if (!live()) return;
  const shot = play('boom1', position, { gain: 1.7, rate: 0.84 * vary(0.07), ref: 160, max: 9000, priority: 3, echo: 0.5 });
  if (shot) shake(1.6, position ? camPos.distanceTo(position) : 0, shot.at);
}

export function playShock(position = null) {
  if (!live()) return;
  const shot = play(pick('blast', 2), position, { gain: 1.4, rate: 0.8 * vary(0.06), ref: 180, max: 9000, priority: 3, echo: 0.5 });
  if (shot) shake(2.4, position ? camPos.distanceTo(position) : 0, shot.at);
}

export function playHit(position = null) {
  if (!gate('hit', 0.045)) return;
  play(pick('metal', 3), position, { gain: 1.25, rate: vary(0.3), ref: 60, max: 1300, lag: 0.35, priority: 1, echo: 0.06, limit: 5 });
}

export function playFlyby(position, power = 1) {
  if (!live()) return;
  const force = clamp01(power);
  const covered = trafficActive() ? 0.6 : 1;
  play(pick('flyby', 2), position, { gain: (0.75 + 0.55 * force) * covered, rate: (0.86 + force * 0.24) * vary(0.09), ref: 60, max: 900, lag: 0.12, offset: 0.16, priority: 2, echo: 0.22, limit: 3 });
  duck('own', 0.55, 0, 0.55, 0.45);
}

const MISSILE_PITCH = { heat: 1, radar: 0.88, swarm: 1.3, breaker: 0.7, hyper: 1.16, emp: 0.96, singularity: 0.64 };

export function playMissile(position = null, type = 'heat') {
  if (!live()) return;
  const pitch = (MISSILE_PITCH[type] || 1) * vary(0.06);
  const weight = type === 'breaker' || type === 'singularity' ? 1.2 : 1;
  play('rocket', position, { gain: (position ? 1.5 : 0.95) * weight, rate: pitch, ref: 75, max: 3400, priority: 2, bus: position ? 'world' : 'gun', echo: 0.3, limit: 4 });
  if (type === 'swarm') for (let k = 1; k < 4; k++) play('whoosh', position, { gain: position ? 0.9 : 0.42, rate: vary(0.16), ref: 75, max: 2400, delay: k * 0.085 * vary(0.3), priority: 1, bus: position ? 'world' : 'gun' });
  if (!position) duck('own', 0.45, 0, 0.35, 0.6);
}

export function playFlare(position = null) {
  if (!live() || (position && camPos.distanceTo(position) > 1400)) return;
  for (let k = 0; k < 3; k++) play('flare', position, { gain: (position ? 0.9 : 0.4) * (1 - 0.16 * k), rate: vary(0.16), ref: 50, max: 1400, delay: k * 0.085 * vary(0.35), priority: position ? 0 : 2, bus: position ? 'world' : 'gun', limit: 6 });
}

export function playCoins() {
  if (gate('coins', 0.12)) play('coins', null, { gain: 0.16, rate: vary(0.015), bus: 'cockpit', priority: 2 });
}

export function playBeep(frequency = 880, duration = 0.06, volume = 0.05) {
  if (!live() || (seekerActive() && (frequency === 880 || frequency === 1320))) return;
  const { ctx } = audio;
  const t = ctx.currentTime;
  const level = ctx.createGain();
  level.gain.setValueAtTime(0, t);
  level.gain.linearRampToValueAtTime(volume * 1.7, t + 0.004);
  level.gain.setValueAtTime(volume * 1.7, t + Math.max(0.005, duration * 0.8));
  level.gain.linearRampToValueAtTime(0, t + duration + 0.012);
  level.connect(audio.cockpit);
  for (const [type, ratio] of [['triangle', 1], ['sine', 2.003]]) {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = frequency * ratio;
    osc.connect(level);
    osc.start(t);
    osc.stop(t + duration + 0.03);
    if (ratio === 1) osc.onended = () => level.disconnect();
  }
}

export function playJammer(position = null, duration = 4) {
  if (!live() || (position && camPos.distanceTo(position) > 900)) return;
  const { ctx } = audio;
  const t = ctx.currentTime;
  const end = t + duration;
  const peak = position ? 0.3 : 0.085;
  const level = ctx.createGain();
  level.gain.setValueAtTime(0, t);
  level.gain.linearRampToValueAtTime(peak, t + 0.12);
  level.gain.setValueAtTime(peak, end - 0.3);
  level.gain.linearRampToValueAtTime(0, end);
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 1.4;
  filter.frequency.setValueAtTime(420, t);
  filter.frequency.linearRampToValueAtTime(1300, t + 0.35);
  filter.frequency.linearRampToValueAtTime(760, end);
  const wobble = ctx.createOscillator();
  wobble.type = 'triangle';
  wobble.frequency.value = 23 * vary(0.1);
  const depth = ctx.createGain();
  depth.gain.value = 300;
  wobble.connect(depth).connect(filter.frequency);
  wobble.start(t);
  wobble.stop(end);
  for (const f of [110, 164.5, 331]) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = f * vary(0.01);
    osc.connect(filter);
    osc.start(t);
    osc.stop(end);
  }
  wobble.onended = () => level.disconnect();
  filter.connect(level);
  if (position) level.connect(place(position, 60)).connect(audio.world);
  else level.connect(audio.cockpit);
}
