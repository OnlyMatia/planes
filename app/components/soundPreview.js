import { settings } from './settings.js';
import { audio, initAudio, suspendAudio } from './sfxCore.js';

const SAMPLES = {
  engine: { name: 'roar', gain: 0.22, tone: 1500, length: 0.7 },
  effects: { name: 'boom0', gain: 0.32 },
  alerts: { name: 'bleep', gain: 0.1 },
  volume: { name: 'boom0', gain: 0.32 },
};
let last = 0;
let context = null;

function open() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!context && AudioCtx) context = new AudioCtx();
  if (context && context.state !== 'running') context.resume().catch(() => {});
  return context;
}

export function previewSound(kind) {
  const spec = SAMPLES[kind];
  const now = performance.now();
  if (!spec || now - last < 180) return;
  last = now;
  if (!audio.ctx) {
    initAudio();
    suspendAudio();
  }
  const ctx = open();
  const buffer = audio.bank?.[spec.name];
  if (!ctx || !buffer) return;
  const t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const level = ctx.createGain();
  level.gain.value = spec.gain * settings.volume * (kind === 'volume' ? settings.effects : settings[kind]);
  let node = src;
  if (spec.tone) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = spec.tone;
    node = src.connect(filter);
  }
  node.connect(level).connect(ctx.destination);
  const length = spec.length || 1.4;
  level.gain.setTargetAtTime(0, t + length * 0.6, length * 0.14);
  src.start(t);
  src.stop(t + length + 0.4);
  src.onended = () => level.disconnect();
}
