import * as sfx from './sfx.js';

const SOUND_SPEED = 343;
let noise = null;
let nextBeep = 0;

function bus() {
  const b = sfx.audioBus ? sfx.audioBus() : null;
  if (!b || !b.ctx || !b.master || b.ctx.state !== 'running') return null;
  return b;
}

function noiseBuffer(ctx) {
  if (noise && noise.sampleRate === ctx.sampleRate) return noise;
  noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return noise;
}

function place(b, position, ref) {
  if (!position) return b.master;
  const pan = b.ctx.createPanner();
  pan.panningModel = 'equalpower';
  pan.distanceModel = 'inverse';
  pan.refDistance = ref;
  pan.rolloffFactor = 1;
  if (pan.positionX) {
    pan.positionX.value = position.x;
    pan.positionY.value = position.y;
    pan.positionZ.value = position.z;
  } else pan.setPosition(position.x, position.y, position.z);
  pan.connect(b.master);
  return pan;
}

function delayTo(b, position) {
  return position && b.listener ? Math.min(b.listener.distanceTo(position) / SOUND_SPEED, 7) : 0;
}

export function playBigBlast(position) {
  sfx.playExplosion(position, 4);
}

export function playSiren(position) {
  const b = bus();
  if (!b) return;
  const { ctx } = b;
  const t = ctx.currentTime + delayTo(b, position);
  const length = 11;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(0.32, t + 1.4);
  gain.gain.setValueAtTime(0.32, t + length - 2.4);
  gain.gain.linearRampToValueAtTime(0.0001, t + length);
  const tone = ctx.createBiquadFilter();
  tone.type = 'bandpass';
  tone.frequency.value = 720;
  tone.Q.value = 0.7;
  for (const detune of [-7, 9]) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.detune.value = detune;
    osc.frequency.setValueAtTime(170, t);
    for (let i = 0; i < 3; i++) {
      osc.frequency.linearRampToValueAtTime(560, t + i * 3.6 + 1.7);
      osc.frequency.linearRampToValueAtTime(230, t + i * 3.6 + 3.6);
    }
    osc.connect(tone);
    osc.start(t);
    osc.stop(t + length + 0.1);
  }
  tone.connect(gain).connect(place(b, position, 320));
}

export function playDoors(position) {
  const b = bus();
  if (!b) return;
  const { ctx } = b;
  const t = ctx.currentTime + delayTo(b, position);
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(180, t);
  filter.frequency.linearRampToValueAtTime(340, t + 4.6);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(0.9, t + 0.4);
  gain.gain.setValueAtTime(0.9, t + 4.5);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 5.4);
  src.connect(filter).connect(gain).connect(place(b, position, 260));
  src.start(t);
  src.stop(t + 5.5);
}

export function playBombRelease() {
  const b = bus();
  if (!b) return;
  const { ctx } = b;
  const t = ctx.currentTime;
  const clunk = ctx.createOscillator();
  clunk.type = 'triangle';
  clunk.frequency.setValueAtTime(150, t);
  clunk.frequency.exponentialRampToValueAtTime(48, t + 0.14);
  const hit = ctx.createGain();
  hit.gain.setValueAtTime(0.55, t);
  hit.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
  clunk.connect(hit).connect(b.master);
  clunk.start(t);
  clunk.stop(t + 0.22);
  const fall = ctx.createOscillator();
  fall.type = 'sine';
  fall.frequency.setValueAtTime(1150, t + 0.2);
  fall.frequency.exponentialRampToValueAtTime(420, t + 3.2);
  const air = ctx.createGain();
  air.gain.setValueAtTime(0.0001, t + 0.2);
  air.gain.linearRampToValueAtTime(0.035, t + 0.7);
  air.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
  fall.connect(air).connect(b.master);
  fall.start(t + 0.2);
  fall.stop(t + 3.3);
}

export function playSamLock(progress) {
  if (progress < 0.05) return;
  const b = bus();
  if (!b) return;
  const { ctx } = b;
  const t = ctx.currentTime;
  if (nextBeep > t + 2) nextBeep = 0;
  if (t < nextBeep) return;
  nextBeep = t + 0.62 - 0.48 * progress;
  const osc = ctx.createOscillator();
  osc.type = 'square';
  osc.frequency.value = 620 + 240 * progress;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.03, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
  osc.connect(gain).connect(b.master);
  osc.start(t);
  osc.stop(t + 0.09);
}
