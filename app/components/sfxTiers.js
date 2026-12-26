import * as sfx from './sfx.js';

const lookup = (key) => sfx[key];
const SOUND_SPEED = 343;
const LIMIT = 22;
let voices = 0;
let grain = null;
let beam = null;
const gate = {};

function open(position, gain, { ref = 60, max = 3000, lead = 0 } = {}) {
  const bus = lookup('audioBus') ? lookup('audioBus')() : null;
  if (!bus || bus.ctx.state !== 'running' || voices >= LIMIT) return null;
  const { ctx, master, listener } = bus;
  const distance = position ? listener.distanceTo(position) : 0;
  if (distance > max) return null;
  if (!grain) {
    grain = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = grain.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  const level = ctx.createGain();
  level.gain.value = gain;
  if (position) {
    const pan = ctx.createPanner();
    pan.panningModel = distance < 250 ? 'HRTF' : 'equalpower';
    pan.distanceModel = 'inverse';
    pan.refDistance = ref;
    pan.maxDistance = 10000;
    if (pan.positionX) {
      pan.positionX.value = position.x;
      pan.positionY.value = position.y;
      pan.positionZ.value = position.z;
    } else pan.setPosition(position.x, position.y, position.z);
    const air = ctx.createBiquadFilter();
    air.type = 'lowpass';
    air.frequency.value = Math.max(320, 16000 * Math.exp(-distance / 900));
    level.connect(air).connect(pan).connect(master);
  } else level.connect(master);
  return { ctx, out: level, t: ctx.currentTime + Math.min(distance / SOUND_SPEED, 5) + lead };
}

function seal(o, length) {
  voices += 1;
  const end = o.ctx.createConstantSource();
  end.offset.value = 0;
  end.connect(o.out);
  end.start(o.t);
  end.stop(o.t + length + 0.05);
  end.onended = () => {
    voices -= 1;
    o.out.disconnect();
  };
}

function envelope(o, at, attack, length, peak) {
  const g = o.ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + length);
  return g;
}

function tone(o, type, from, to, start, length, peak, { attack = 0.004, detune = 0, wobble = 0, depth = 0, filter = 0 } = {}) {
  const at = o.t + start;
  const osc = o.ctx.createOscillator();
  osc.type = type;
  osc.detune.value = detune;
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), at + length);
  if (wobble) {
    const lfo = o.ctx.createOscillator();
    const amount = o.ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = wobble;
    amount.gain.value = depth;
    lfo.connect(amount).connect(osc.frequency);
    lfo.start(at);
    lfo.stop(at + length);
  }
  const g = envelope(o, at, attack, length, peak);
  let node = osc;
  if (filter) {
    const low = o.ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = filter;
    node = osc.connect(low);
  }
  node.connect(g).connect(o.out);
  osc.start(at);
  osc.stop(at + length + 0.02);
}

function wash(o, type, from, to, q, start, length, peak, attack = 0.005) {
  const at = o.t + start;
  const src = o.ctx.createBufferSource();
  src.buffer = grain;
  src.loop = true;
  const f = o.ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  f.frequency.setValueAtTime(from, at);
  f.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + length);
  src.connect(f).connect(envelope(o, at, attack, length, peak)).connect(o.out);
  src.start(at, Math.random());
  src.stop(at + length + 0.02);
}

function ready(name, gap) {
  const now = performance.now() / 1000;
  if (now - (gate[name] ?? -10) < gap) return false;
  gate[name] = now;
  return true;
}

const vary = (amount) => 1 + (Math.random() * 2 - 1) * amount;

export function playPulse(position = null) {
  if (position && !ready('pulseFar', 0.07)) return;
  const o = open(position, position ? 0.5 : 0.2, { ref: 45, max: 1800 });
  if (!o) return;
  const k = vary(0.05);
  tone(o, 'sawtooth', 2100 * k, 190, 0, 0.11, 0.7, { attack: 0.002, filter: 5200 });
  tone(o, 'sine', 420 * k, 70, 0, 0.09, 0.9, { attack: 0.002 });
  wash(o, 'highpass', 5200, 2600, 0.6, 0, 0.035, 0.5, 0.001);
  seal(o, 0.13);
}

function stopBeam() {
  if (!beam) return;
  const { nodes, level, ctx } = beam;
  const t = ctx.currentTime;
  level.gain.cancelScheduledValues(t);
  level.gain.setTargetAtTime(0.0001, t, 0.03);
  for (const n of nodes) n.stop(t + 0.2);
  beam = null;
}

export function playBeam(position = null) {
  if (position) {
    if (!ready('beamFar', 0.16)) return;
    const o = open(position, 0.42, { ref: 60, max: 2200 });
    if (!o) return;
    tone(o, 'sawtooth', 118 * vary(0.03), 112, 0, 0.24, 0.6, { attack: 0.03, wobble: 41, depth: 9, filter: 1700 });
    tone(o, 'triangle', 940, 910, 0, 0.24, 0.16, { attack: 0.03, wobble: 27, depth: 30 });
    seal(o, 0.26);
    return;
  }
  const bus = lookup('audioBus') ? lookup('audioBus')() : null;
  if (!bus || bus.ctx.state !== 'running') return;
  const { ctx, master } = bus;
  const t = ctx.currentTime;
  if (!beam || t > beam.until + 0.05) {
    stopBeam();
    const level = ctx.createGain();
    level.gain.setValueAtTime(0.0001, t);
    level.gain.linearRampToValueAtTime(0.17, t + 0.05);
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.setValueAtTime(700, t);
    low.frequency.linearRampToValueAtTime(2400, t + 0.5);
    const nodes = [];
    for (const [type, f, gain] of [['sawtooth', 96, 0.5], ['sawtooth', 97.3, 0.5], ['square', 193, 0.16], ['triangle', 1180, 0.12]]) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = gain;
      osc.connect(g).connect(low);
      osc.start(t);
      nodes.push(osc);
    }
    low.connect(level).connect(master);
    nodes[0].onended = () => level.disconnect();
    beam = { ctx, level, nodes, until: 0 };
  }
  beam.until = t + 0.13;
  beam.level.gain.cancelScheduledValues(t);
  beam.level.gain.setTargetAtTime(0.17, t, 0.02);
  beam.level.gain.setTargetAtTime(0.0001, t + 0.12, 0.035);
}

export function playPlasma(position = null) {
  const o = open(position, position ? 1.1 : 0.55, { ref: 70, max: 2600 });
  if (!o) return;
  const k = vary(0.04);
  tone(o, 'sine', 210 * k, 42, 0, 0.42, 1, { attack: 0.006, wobble: 33, depth: 24 });
  tone(o, 'sawtooth', 620 * k, 90, 0, 0.3, 0.32, { attack: 0.004, filter: 1500, wobble: 58, depth: 60 });
  wash(o, 'bandpass', 1500, 240, 0.8, 0, 0.36, 0.55, 0.008);
  seal(o, 0.46);
}

export function playPlasmaBurst(position) {
  const o = open(position, 1.3, { ref: 95, max: 5000 });
  if (!o) return;
  tone(o, 'sine', 130, 30, 0, 0.8, 1, { attack: 0.004 });
  wash(o, 'lowpass', 3800, 160, 0.7, 0, 0.7, 0.9, 0.004);
  tone(o, 'triangle', 900, 120, 0.02, 0.4, 0.22, { wobble: 37, depth: 130 });
  seal(o, 0.85);
}

export function playLanceCharge(position = null, seconds = 0.3) {
  const o = open(position, position ? 0.8 : 0.34, { ref: 80, max: 2600 });
  if (!o) return;
  tone(o, 'sawtooth', 160, 1500, 0, seconds, 0.4, { attack: seconds * 0.85, filter: 2600 });
  tone(o, 'sine', 320, 3000, 0, seconds, 0.35, { attack: seconds * 0.9, wobble: 30, depth: 40 });
  seal(o, seconds + 0.05);
}

export function playLanceFire(position = null) {
  const o = open(position, position ? 1.7 : 0.8, { ref: 120, max: 7000 });
  if (!o) return;
  wash(o, 'highpass', 5000, 700, 0.5, 0, 0.16, 0.9, 0.001);
  tone(o, 'sawtooth', 1700, 52, 0, 0.55, 0.5, { attack: 0.002, filter: 4200 });
  tone(o, 'sine', 150, 28, 0, 1.1, 1, { attack: 0.003 });
  wash(o, 'bandpass', 900, 110, 0.7, 0.02, 1.2, 0.6, 0.01);
  tone(o, 'triangle', 2600, 380, 0.03, 0.7, 0.1, { wobble: 19, depth: 260 });
  seal(o, 1.3);
}

export function playEmp(position = null) {
  const o = open(position, position ? 1.6 : 0.7, { ref: 130, max: 6000 });
  if (!o) return;
  tone(o, 'sine', 46, 190, 0, 0.16, 0.8, { attack: 0.1 });
  tone(o, 'sine', 190, 24, 0.14, 1.3, 1, { attack: 0.005 });
  wash(o, 'bandpass', 5200, 260, 1.6, 0.12, 0.9, 0.8, 0.004);
  for (let i = 0; i < 7; i++) wash(o, 'highpass', 6500, 3000, 0.5, 0.16 + Math.random() * 0.9, 0.03 + Math.random() * 0.03, 0.5, 0.001);
  tone(o, 'square', 1240, 60, 0.14, 0.8, 0.09, { wobble: 50, depth: 300, filter: 2400 });
  seal(o, 1.6);
}

export function playEmpHit() {
  if (!ready('empHit', 1)) return;
  const o = open(null, 0.4);
  if (!o) return;
  tone(o, 'sawtooth', 640, 34, 0, 1.1, 0.5, { attack: 0.004, filter: 1500 });
  for (let i = 0; i < 9; i++) wash(o, 'highpass', 5200, 2600, 0.6, Math.random() * 1.6, 0.03, 0.5, 0.001);
  tone(o, 'triangle', 92, 60, 0.3, 1.4, 0.4, { attack: 0.2, wobble: 7, depth: 14 });
  seal(o, 1.9);
}

export function playWell(position, seconds = 2) {
  const o = open(position, 1.5, { ref: 140, max: 6000 });
  if (!o) return;
  tone(o, 'sine', 38, 92, 0, seconds, 1, { attack: seconds * 0.5, wobble: 5, depth: 7 });
  tone(o, 'sawtooth', 64, 300, 0, seconds, 0.24, { attack: seconds * 0.8, filter: 900, wobble: 9, depth: 16 });
  wash(o, 'bandpass', 180, 2600, 1.2, 0, seconds, 0.45, seconds * 0.85);
  seal(o, seconds + 0.05);
}

export function playWellBurst(position) {
  const o = open(position, 2, { ref: 170, max: 9000 });
  if (!o) return;
  tone(o, 'sine', 120, 20, 0, 1.9, 1, { attack: 0.004 });
  wash(o, 'lowpass', 6000, 90, 0.6, 0, 1.5, 1, 0.004);
  tone(o, 'triangle', 1500, 70, 0, 0.9, 0.18, { wobble: 23, depth: 240 });
  seal(o, 2);
}

export function playShield(position = null) {
  const o = open(position, position ? 0.9 : 0.34, { ref: 55, max: 1400 });
  if (!o) return;
  for (const [f, d] of [[220, 0], [331, 0.05], [442, 0.1], [663, 0.16]]) tone(o, 'sine', f * 0.6, f, d, 0.9, 0.35, { attack: 0.14 });
  wash(o, 'bandpass', 500, 4200, 1.4, 0, 0.5, 0.3, 0.2);
  seal(o, 1.15);
}

export function playBarrierHit(position = null) {
  if (!ready('barrier', 0.05)) return;
  const o = open(position, position ? 0.7 : 0.26, { ref: 45, max: 1200 });
  if (!o) return;
  const k = vary(0.1);
  tone(o, 'sine', 1250 * k, 520, 0, 0.22, 0.5, { attack: 0.002 });
  tone(o, 'triangle', 2480 * k, 1300, 0, 0.12, 0.25, { attack: 0.001 });
  seal(o, 0.25);
}

export function playHologram(position = null) {
  const o = open(position, position ? 0.9 : 0.36, { ref: 55, max: 1500 });
  if (!o) return;
  for (let i = 0; i < 6; i++) tone(o, 'square', 520 + i * 210 * vary(0.1), 880 + i * 260, i * 0.05, 0.09, 0.16, { filter: 3200 });
  wash(o, 'bandpass', 3000, 700, 2, 0, 0.55, 0.4, 0.02);
  seal(o, 0.6);
}

export function playDrones(position = null) {
  const o = open(position, position ? 0.9 : 0.34, { ref: 55, max: 1500 });
  if (!o) return;
  for (const s of [0, 0.22]) {
    wash(o, 'lowpass', 1500, 300, 0.8, s, 0.24, 0.7, 0.004);
    tone(o, 'sawtooth', 180, 520, s + 0.05, 0.5, 0.2, { attack: 0.1, filter: 1600, wobble: 60, depth: 20 });
  }
  seal(o, 0.85);
}

export function playDroneShot(position = null) {
  if (!ready('drone', 0.06)) return;
  const o = open(position, position ? 0.3 : 0.08, { ref: 40, max: 1000 });
  if (!o) return;
  tone(o, 'square', 1700 * vary(0.06), 420, 0, 0.06, 0.5, { attack: 0.001, filter: 4200 });
  seal(o, 0.08);
}

export function playPhase(position = null, seconds = 1.5) {
  const o = open(position, position ? 1 : 0.42, { ref: 60, max: 1800 });
  if (!o) return;
  tone(o, 'sine', 900, 90, 0, 0.4, 0.7, { attack: 0.004 });
  tone(o, 'sine', 140, 143, 0.1, seconds, 0.5, { attack: 0.3, wobble: 6, depth: 10 });
  wash(o, 'bandpass', 600, 5200, 2.2, 0.1, seconds, 0.3, seconds * 0.7);
  tone(o, 'sine', 120, 1100, seconds - 0.1, 0.3, 0.5, { attack: 0.2 });
  seal(o, seconds + 0.3);
}

export function playHyper(position = null) {
  const o = open(position, position ? 1.7 : 0.75, { ref: 100, max: 5000 });
  if (!o) return;
  wash(o, 'highpass', 900, 5200, 0.6, 0, 0.12, 1, 0.002);
  wash(o, 'lowpass', 5200, 220, 0.8, 0.02, 1.1, 1, 0.01);
  tone(o, 'sine', 170, 34, 0, 0.7, 1, { attack: 0.003 });
  seal(o, 1.2);
}

const guns = lookup('gunVoices');
if (guns) Object.assign(guns, { pulse: playPulse, beam: playBeam, plasma: playPlasma, lance: () => {} });
