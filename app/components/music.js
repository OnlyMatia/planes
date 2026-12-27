import { onSettings, settings } from './settings.js';

const PAD = 0.5;
const TRACKS = {
  menu: { files: ['menu'], length: 72 },
  battle: { files: ['battle-calm', 'battle-drive'], length: 72.7273 },
  fleet: { files: ['fleet-calm', 'fleet-drive'], length: 73.8461 },
  race: { files: ['race'], length: 76.8 },
};
const SCENES = { menu: 'menu', ffa: 'battle', assault: 'battle', ground: 'battle', fleet: 'fleet', race: 'race' };
const LEVEL = 0.8;
const PAUSED = 0.4;
const FADE_IN = 0.5;
const FADE_OUT = 0.45;
const VERSION = 1;

const buffers = new Map();
const state = { ctx: null, out: null, tone: null, wanted: null, playing: null, pause: false, energy: 0.3, listening: false, sent: -1 };

function decode(name) {
  if (!buffers.has(name)) {
    const job = fetch(`/music/${name}.mp3?v=${VERSION}`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(name))))
      .then((data) => state.ctx.decodeAudioData(data))
      .catch(() => {
        buffers.delete(name);
        return null;
      });
    buffers.set(name, job);
  }
  return buffers.get(name);
}

function volume() {
  return settings.volume * settings.music * LEVEL * (state.pause ? PAUSED : 1);
}

function apply(time = 0.12) {
  if (!state.ctx) return;
  const t = state.ctx.currentTime;
  state.out.gain.setTargetAtTime(volume(), t, time);
  state.tone.frequency.setTargetAtTime(state.pause ? 900 : 18000, t, time);
}

function stop(track) {
  if (!track) return;
  const t = state.ctx.currentTime;
  track.level.gain.cancelScheduledValues(t);
  track.level.gain.setTargetAtTime(0, t, FADE_OUT);
  for (const voice of track.voices) voice.src.stop(t + FADE_OUT * 6);
  track.voices[0].src.onended = () => track.level.disconnect();
}

function mood(track, time) {
  if (!track || track.voices.length < 2) return;
  const t = state.ctx.currentTime;
  track.voices[0].level.gain.setTargetAtTime(1 - 0.25 * state.energy, t, time);
  track.voices[1].level.gain.setTargetAtTime(state.energy, t, time);
}

async function begin(id) {
  const spec = TRACKS[id];
  const list = await Promise.all(spec.files.map(decode));
  if (state.wanted !== id || state.playing?.id === id || list.some((b) => !b)) return;
  const { ctx } = state;
  stop(state.playing);
  const t = ctx.currentTime + 0.08;
  const level = ctx.createGain();
  level.gain.setValueAtTime(0, t);
  level.gain.setTargetAtTime(1, t, FADE_IN);
  level.connect(state.tone);
  const voices = list.map((buffer) => {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.loopStart = PAD;
    src.loopEnd = PAD + spec.length;
    const own = ctx.createGain();
    src.connect(own).connect(level);
    src.start(t, PAD);
    return { src, level: own };
  });
  state.playing = { id, level, voices };
  mood(state.playing, 0.01);
  for (const name of buffers.keys()) if (name !== 'menu' && !spec.files.includes(name)) buffers.delete(name);
}

function open() {
  if (!state.ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    state.ctx = new AudioCtx({ latencyHint: 'playback' });
    state.out = state.ctx.createGain();
    state.out.gain.value = volume();
    state.tone = state.ctx.createBiquadFilter();
    state.tone.type = 'lowpass';
    state.tone.frequency.value = 18000;
    state.tone.Q.value = 0.4;
    state.tone.connect(state.out).connect(state.ctx.destination);
    onSettings(() => apply(0.04));
  }
  if (state.ctx.state !== 'running' && !document.hidden) state.ctx.resume().catch(() => {});
  if (state.wanted && state.playing?.id !== state.wanted) begin(state.wanted);
}

export function listenForMusic() {
  if (state.listening || typeof window === 'undefined') return () => {};
  state.listening = true;
  const wake = () => open();
  const hide = () => {
    if (!state.ctx) return;
    if (document.hidden) state.ctx.suspend().catch(() => {});
    else state.ctx.resume().catch(() => {});
  };
  window.addEventListener('pointerdown', wake);
  window.addEventListener('keydown', wake);
  document.addEventListener('visibilitychange', hide);
  return () => {
    state.listening = false;
    window.removeEventListener('pointerdown', wake);
    window.removeEventListener('keydown', wake);
    document.removeEventListener('visibilitychange', hide);
    if (state.ctx) state.ctx.suspend().catch(() => {});
  };
}

export function setMusic(scene, paused = false) {
  state.pause = paused;
  state.wanted = scene ? SCENES[scene] || 'menu' : null;
  if (!state.ctx) return;
  apply(0.2);
  if (!state.wanted) {
    stop(state.playing);
    state.playing = null;
  } else if (state.playing?.id !== state.wanted) begin(state.wanted);
}

export function setMusicEnergy(value) {
  state.energy = Math.min(1, Math.max(0, value));
  if (!state.ctx || Math.abs(state.energy - state.sent) < 0.02) return;
  state.sent = state.energy;
  mood(state.playing, 0.7);
}

export function musicContext() {
  open();
  return state.ctx;
}
