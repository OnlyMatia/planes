import * as THREE from 'three';
import { onSettings, settings } from './settings.js';
import { createSoundBank, warmSoundBank } from './soundBank.js';

export const SOUND_SPEED = 343;
const MAX_VOICES = 40;
const STALE = 0.9;
const IDLE = 1.2;
const OWN_LEVEL = 0.4;

export const camPos = new THREE.Vector3();
export const camDir = new THREE.Vector3(0, 0, -1);
export const camUp = new THREE.Vector3(0, 1, 0);
export const camRight = new THREE.Vector3(1, 0, 0);
export const camVelocity = new THREE.Vector3();
const lastPos = new THREE.Vector3();
const step = new THREE.Vector3();

export const audio = { ctx: null, out: null, bank: null, held: false, world: null, own: null, gun: null, cockpit: null, echo: null, ear: null, room: null };

const shots = Array.from({ length: 72 }, () => ({ src: null, level: null, name: '', score: 0, start: 0, end: 0 }));
const loops = [];
const ducks = { own: { until: 0, depth: 1 }, world: { until: 0, depth: 1 } };
const gates = {};
const lastPick = {};
let ending = 0;
const hearing = { deaf: 0, at: 0, sent: 0 };
let duckOwn = null;
let duckWorld = null;
let listenerAt = -1;
let keptAt = -1;

function softClip() {
  const curve = new Float32Array(4097);
  for (let i = 0; i < curve.length; i++) {
    const x = ((i / (curve.length - 1)) * 2 - 1) * 4;
    const v = Math.abs(x);
    curve[i] = Math.sign(x) * (v < 0.6 ? v : 0.6 + 0.36 * Math.tanh((v - 0.6) / 0.36));
  }
  return curve;
}

function gainNode(value, target) {
  const g = audio.ctx.createGain();
  g.gain.value = value;
  if (target) g.connect(target);
  return g;
}

function buildGraph() {
  const { ctx } = audio;
  const volume = gainNode(settings.volume, ctx.destination);
  audio.out = volume;
  const clip = ctx.createWaveShaper();
  clip.curve = softClip();
  clip.oversample = '2x';
  clip.connect(volume);
  const trim = gainNode(0.25 * 0.95, clip);
  const glue = ctx.createDynamicsCompressor();
  glue.threshold.value = -14;
  glue.knee.value = 14;
  glue.ratio.value = 3;
  glue.attack.value = 0.006;
  glue.release.value = 0.24;
  glue.connect(trim);
  const mix = gainNode(1, glue);
  const ear = ctx.createBiquadFilter();
  ear.type = 'lowpass';
  ear.frequency.value = 20000;
  ear.Q.value = 0.4;
  ear.connect(mix);
  audio.ear = ear;
  duckOwn = gainNode(1, ear);
  duckWorld = gainNode(1, ear);
  audio.room = gainNode(1, duckOwn);
  audio.own = gainNode(OWN_LEVEL * settings.engine, audio.room);
  audio.gun = gainNode(settings.effects, ear);
  audio.world = gainNode(settings.effects, duckWorld);
  audio.cockpit = gainNode(settings.alerts, mix);
  audio.echo = gainNode(settings.effects);
  onSettings((s) => {
    const t = ctx.currentTime;
    if (!audio.held) volume.gain.setTargetAtTime(s.volume, t, 0.03);
    audio.own.gain.setTargetAtTime(OWN_LEVEL * s.engine, t, 0.03);
    for (const node of [audio.gun, audio.world, audio.echo]) node.gain.setTargetAtTime(s.effects, t, 0.03);
    audio.cockpit.gain.setTargetAtTime(s.alerts, t, 0.03);
  });
}

function attachEcho() {
  if (audio.convolver || !audio.bank.valley) return;
  audio.convolver = audio.ctx.createConvolver();
  audio.convolver.buffer = audio.bank.valley;
  audio.echo.connect(audio.convolver);
  audio.convolver.connect(gainNode(1.5, duckWorld));
}

export function initAudio() {
  if (typeof window === 'undefined') return;
  if (!audio.ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    audio.ctx = new AudioCtx();
    audio.bank = createSoundBank(audio.ctx);
    buildGraph();
  }
  clearTimeout(ending);
  if (audio.held || audio.ctx.state !== 'running') {
    const t = audio.ctx.currentTime;
    audio.held = false;
    audio.out.gain.cancelScheduledValues(t);
    audio.out.gain.setTargetAtTime(settings.volume, t, 0.04);
    audio.ctx.resume().catch(() => {});
  }
}

export function clearSounds() {
  if (!audio.ctx) return;
  const t = audio.ctx.currentTime;
  for (const s of shots) silence(s, t);
  for (const loop of loops) loop.stop();
}

export function endSounds() {
  if (!audio.ctx || audio.held) return;
  const t = audio.ctx.currentTime;
  audio.held = true;
  audio.out.gain.cancelScheduledValues(t);
  audio.out.gain.setTargetAtTime(0, t, 0.1);
  clearTimeout(ending);
  ending = setTimeout(() => {
    clearSounds();
    audio.ctx.suspend().catch(() => {});
  }, 600);
}

export function suspendAudio() {
  if (!audio.ctx || audio.held) return;
  audio.held = true;
  audio.ctx.suspend().catch(() => {});
}

export function audioBus() {
  return audio.ctx && !audio.held ? { ctx: audio.ctx, master: audio.world, listener: camPos } : null;
}

export function live() {
  return audio.ctx !== null && !audio.held;
}

export function vary(amount) {
  return 1 + (Math.random() * 2 - 1) * amount;
}

export function clamp01(x) {
  return x > 0 ? (x < 1 ? x : 1) : 0;
}

export function smooth(x) {
  const k = clamp01(x);
  return k * k * (3 - 2 * k);
}

export function gate(name, gap) {
  if (!live()) return false;
  const now = audio.ctx.currentTime;
  if (now - (gates[name] ?? -10) < gap) return false;
  gates[name] = now;
  return true;
}

export function pick(name, count) {
  let k = Math.floor(Math.random() * count);
  if (count > 1 && k === lastPick[name]) k = (k + 1) % count;
  lastPick[name] = k;
  return name + k;
}

export function duck(bus, depth, at = 0, hold = 0.2, release = 0.35) {
  if (!live()) return;
  const state = ducks[bus];
  const t = Math.max(audio.ctx.currentTime, at);
  if (t + hold <= state.until && depth >= state.depth - 0.03) return;
  state.until = t + hold;
  state.depth = depth;
  const { gain } = bus === 'own' ? duckOwn : duckWorld;
  gain.setTargetAtTime(depth, t, 0.022);
  gain.setTargetAtTime(1, t + hold, release);
}

export function deafen(amount, at = 0) {
  if (!live() || amount <= hearing.deaf) return;
  const t = Math.max(audio.ctx.currentTime, at);
  hearing.deaf = Math.min(1, amount);
  hearing.at = t;
  audio.ear.frequency.setTargetAtTime(20000 * 2 ** (-5.4 * hearing.deaf), t, 0.012);
}

function free(shot) {
  shot.level.disconnect();
  shot.src = null;
  shot.level = null;
  shot.end = 0;
}

function silence(shot, t = audio.ctx.currentTime) {
  if (!shot || !shot.src) return;
  shot.level.gain.cancelScheduledValues(t);
  shot.level.gain.setTargetAtTime(0, t, 0.012);
  shot.src.stop(t + 0.08);
  shot.score = -1;
  shot.end = t;
}

function makeRoom(t) {
  let busy = 0;
  let weakest = null;
  for (const s of loops) if (s.src) busy += 1;
  for (const s of shots) {
    if (!s.src || s.score < 0 || s.start > t + 0.3 || s.end < t) continue;
    busy += 1;
    if (!weakest || s.score < weakest.score) weakest = s;
  }
  if (busy >= MAX_VOICES && weakest) silence(weakest, t);
}

function reserve(name, score, start, end, limit) {
  let slot = null;
  let busy = 0;
  let same = 0;
  let weakest = null;
  let oldest = null;
  for (const s of loops) if (s.src) busy += 1;
  for (const s of shots) {
    if (!s.src) {
      slot = s;
      continue;
    }
    if (s.score < 0 || s.start > end || s.end < start) continue;
    busy += 1;
    if (!weakest || s.score < weakest.score) weakest = s;
    if (s.name === name) {
      same += 1;
      if (!oldest || s.start < oldest.start) oldest = s;
    }
  }
  if (!slot) return null;
  if (same >= limit) silence(oldest);
  else if (busy >= MAX_VOICES) {
    if (!weakest || weakest.score > score) return null;
    silence(weakest);
  }
  slot.name = name;
  slot.score = score;
  slot.start = start;
  slot.end = end;
  return slot;
}

export function place(position, ref, near = false) {
  const { ctx } = audio;
  const pan = ctx.createPanner();
  pan.panningModel = near ? 'HRTF' : 'equalpower';
  pan.distanceModel = 'inverse';
  pan.refDistance = ref;
  pan.maxDistance = 20000;
  if (pan.positionX) {
    pan.positionX.value = position.x;
    pan.positionY.value = position.y;
    pan.positionZ.value = position.z;
  } else pan.setPosition(position.x, position.y, position.z);
  return pan;
}

export function play(name, position = null, options = {}) {
  if (!live()) return null;
  const { ctx, bank } = audio;
  const buffer = bank[name];
  if (!buffer) return null;
  const { gain = 1, rate = 1, slide = 0, ref = 60, max = 4000, priority = 1, echo = 0, length = 0, delay = 0, lag = 6, offset = 0, bus = 'world', air = true, hrtf = false, limit = 6, tone = 0 } = options;
  const distance = position ? camPos.distanceTo(position) : 0;
  if (distance > max) return null;
  const t = ctx.currentTime + delay + Math.min(distance / SOUND_SPEED, lag);
  const span = length || (buffer.duration - offset) / Math.min(rate, slide || rate);
  const loud = gain * (position ? ref / Math.max(ref, distance) : 1);
  if (loud < 0.0015) return null;
  const shot = reserve(name, priority + Math.min(0.99, loud), t, t + span, limit);
  if (!shot) return null;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = rate;
  if (slide) {
    src.playbackRate.setValueAtTime(rate, t);
    src.playbackRate.exponentialRampToValueAtTime(slide, t + span * 0.7);
  }
  const level = gainNode(gain);
  let node = src;
  if (tone || (air && distance > 90)) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.5;
    filter.frequency.value = Math.min(tone || 20000, air ? 230 + 17000 * Math.exp(-distance / 850) : 20000);
    node = node.connect(filter);
  }
  node.connect(level);
  let out = level;
  if (position) out = level.connect(place(position, ref, hrtf && distance < 250));
  out.connect(audio[bus]);
  if (echo > 0) out.connect(gainNode(echo, audio.echo));
  shot.src = src;
  shot.level = level;
  src.onended = () => {
    if (shot.src === src) free(shot);
    else level.disconnect();
  };
  if (length) {
    src.loop = true;
    level.gain.setValueAtTime(0, t);
    level.gain.linearRampToValueAtTime(gain, t + 0.014);
    level.gain.setValueAtTime(gain, t + Math.max(0.02, length - 0.06));
    level.gain.linearRampToValueAtTime(0, t + length);
    src.start(t, Math.random() * buffer.duration);
    src.stop(t + length + 0.02);
  } else src.start(t, offset);
  shot.at = t;
  return shot;
}

function moved(a, b, share) {
  return Math.abs(a - b) > share * Math.max(Math.abs(b), 1e-4);
}

export class Loop {
  constructor(name, { bus = 'own', filters = [], pan = false, wet = 0 } = {}) {
    this.name = name;
    this.bus = bus;
    this.filters = filters;
    this.pan = pan;
    this.wet = wet;
    this.src = null;
    this.nodes = null;
    this.level = null;
    this.side = null;
    this.gain = 0;
    this.rate = 1;
    this.tone = 0;
    this.sway = 0;
    this.freshAt = 0;
    this.quietAt = 0;
    loops.push(this);
  }

  start(rate) {
    const { ctx, bank } = audio;
    const buffer = bank[this.name];
    if (!buffer) return false;
    makeRoom(ctx.currentTime);
    this.src = ctx.createBufferSource();
    this.src.buffer = buffer;
    this.src.loop = true;
    this.src.playbackRate.value = rate;
    this.level = gainNode(0);
    let node = this.src;
    this.nodes = this.filters.map(({ type, frequency, q = 0.7, gain = 0 }) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = frequency;
      f.Q.value = q;
      f.gain.value = gain;
      node = node.connect(f);
      return f;
    });
    node = node.connect(this.level);
    if (this.pan) {
      this.side = ctx.createStereoPanner();
      node = node.connect(this.side);
    }
    node.connect(audio[this.bus]);
    if (this.wet) node.connect(gainNode(this.wet, audio.echo));
    this.src.start(ctx.currentTime, Math.random() * buffer.duration);
    this.rate = rate;
    this.gain = 0;
    this.tone = this.nodes[0]?.frequency.value || 0;
    this.sway = 0;
    return true;
  }

  set(gain, rate = 1, tone = 0, tau = 0.09) {
    const t = audio.ctx.currentTime;
    this.freshAt = t;
    if (gain < 0.0006) gain = 0;
    if (!this.src && (!gain || !this.start(rate))) return false;
    if (moved(gain, this.gain, 0.015) || (!gain && this.gain)) {
      this.level.gain.setTargetAtTime(gain, t, tau);
      if (!gain && this.gain) this.quietAt = t;
      this.gain = gain;
    }
    if (moved(rate, this.rate, 0.0015)) {
      this.src.playbackRate.setTargetAtTime(rate, t, tau);
      this.rate = rate;
    }
    if (tone && this.nodes.length && moved(tone, this.tone, 0.02)) {
      this.nodes[0].frequency.setTargetAtTime(Math.min(tone, 20000), t, tau);
      this.tone = tone;
    }
    return true;
  }

  steer(pan, tau = 0.03) {
    if (!this.side || Math.abs(pan - this.sway) < 0.008) return;
    this.side.pan.setTargetAtTime(pan, audio.ctx.currentTime, tau);
    this.sway = pan;
  }

  stop() {
    if (!this.src) return;
    this.src.stop();
    (this.side || this.level).disconnect();
    this.src.disconnect();
    this.src = null;
    this.gain = 0;
  }
}

function keep(t) {
  attachEcho();
  for (const s of shots) if (s.src && t > s.end + 0.6) free(s);
  for (const loop of loops) {
    if (!loop.src) continue;
    if (loop.gain && t - loop.freshAt > STALE) {
      loop.level.gain.setTargetAtTime(0, t, 0.15);
      loop.gain = 0;
      loop.quietAt = t;
    } else if (!loop.gain && t - loop.quietAt > IDLE) loop.stop();
  }
  if (!hearing.deaf || t < hearing.at + 0.05) return;
  const dt = Math.min(0.2, Math.max(0, t - Math.max(hearing.sent, hearing.at)));
  hearing.sent = t;
  hearing.deaf = Math.max(0, hearing.deaf - dt * (0.16 + hearing.deaf * 0.5));
  audio.ear.frequency.setTargetAtTime(20000 * 2 ** (-5.4 * hearing.deaf), t, 0.06);
}

function trackVelocity(t) {
  const dt = t - listenerAt;
  if (listenerAt < 0 || dt > 0.5) {
    listenerAt = t;
    lastPos.copy(camPos);
    return;
  }
  if (dt < 0.004) return;
  step.subVectors(camPos, lastPos).divideScalar(dt);
  if (step.lengthSq() < 640000) camVelocity.lerp(step, 1 - Math.exp(-dt / 0.12));
  lastPos.copy(camPos);
  listenerAt = t;
}

export function updateListener(camera) {
  if (!audio.ctx) return;
  const l = audio.ctx.listener;
  camera.getWorldPosition(camPos);
  camera.getWorldDirection(camDir);
  camUp.set(0, 1, 0).transformDirection(camera.matrixWorld);
  camRight.crossVectors(camDir, camUp).normalize();
  if (l.positionX) {
    l.positionX.value = camPos.x;
    l.positionY.value = camPos.y;
    l.positionZ.value = camPos.z;
    l.forwardX.value = camDir.x;
    l.forwardY.value = camDir.y;
    l.forwardZ.value = camDir.z;
    l.upX.value = camUp.x;
    l.upY.value = camUp.y;
    l.upZ.value = camUp.z;
  } else {
    l.setPosition(camPos.x, camPos.y, camPos.z);
    l.setOrientation(camDir.x, camDir.y, camDir.z, camUp.x, camUp.y, camUp.z);
  }
  if (audio.held) return;
  const t = audio.ctx.currentTime;
  trackVelocity(t);
  if (t - keptAt < 0.05 && t >= keptAt) return;
  keptAt = t;
  keep(t);
}

export function voiceCount() {
  if (!audio.ctx) return 0;
  const t = audio.ctx.currentTime;
  return loops.filter((l) => l.src).length + shots.filter((s) => s.src && s.score >= 0 && s.start <= t && s.end >= t).length;
}

if (typeof window !== 'undefined' && typeof Worker === 'function') setTimeout(warmSoundBank, 1200);
