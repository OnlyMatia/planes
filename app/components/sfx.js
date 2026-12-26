import * as THREE from 'three';
import { createSoundBank } from './soundBank.js';
import { onSettings, settings } from './settings.js';

let ctx = null;
let master = null;
let held = false;
let engine = null;
let noiseBuffer = null;
let bank = null;
let echo = null;
let voices = 0;
const MAX_VOICES = 28;
const SOUND_SPEED = 343;

const camPos = new THREE.Vector3();
const camDir = new THREE.Vector3();
const camUp = new THREE.Vector3();

export function initAudio() {
  if (typeof window === 'undefined') return;
  if (!ctx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    ctx = new AudioCtx();
    master = ctx.createGain();
    master.gain.value = settings.volume;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.knee.value = 10;
    limiter.ratio.value = 6;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.22;
    master.connect(limiter).connect(ctx.destination);
    onSettings((s) => master.gain.setTargetAtTime(s.volume, ctx.currentTime, 0.03));
    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    bank = createSoundBank(ctx);
    echo = ctx.createConvolver();
    echo.buffer = bank.valley;
    echo.connect(master);
  }
  if (held || ctx.state !== 'running') {
    held = false;
    ctx.resume().catch(() => {});
  }
}

export function suspendAudio() {
  if (!ctx || held) return;
  held = true;
  ctx.suspend().catch(() => {});
}

function setParam(param, value, fallback) {
  if (param) param.value = value;
  else if (fallback) fallback();
}

export function updateListener(camera) {
  if (!ctx) return;
  const l = ctx.listener;
  camera.getWorldPosition(camPos);
  camera.getWorldDirection(camDir);
  camUp.set(0, 1, 0).transformDirection(camera.matrixWorld);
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
}

function output(position, refDistance = 60) {
  if (!position) return master;
  const panner = ctx.createPanner();
  panner.panningModel = 'HRTF';
  panner.distanceModel = 'inverse';
  panner.refDistance = refDistance;
  panner.rolloffFactor = 1;
  panner.maxDistance = 8000;
  setParam(panner.positionX, position.x, () => panner.setPosition(position.x, position.y, position.z));
  if (panner.positionY) panner.positionY.value = position.y;
  if (panner.positionZ) panner.positionZ.value = position.z;
  panner.connect(master);
  return panner;
}

function noise(start, duration) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  src.start(start, Math.random() * 2, duration);
  return src;
}

function vary(amount) {
  return 1 + (Math.random() * 2 - 1) * amount;
}

function play(name, position, { gain = 1, rate = 1, ref = 60, max = 4000, priority = 1, echo: wet = 0, length = 0 } = {}) {
  if (!ctx || held) return;
  const distance = position ? camPos.distanceTo(position) : 0;
  if (distance > max || voices > MAX_VOICES - 9 + priority * 4) return;
  const t = ctx.currentTime + Math.min(distance / SOUND_SPEED, 6);
  const src = ctx.createBufferSource();
  src.buffer = bank[name];
  src.playbackRate.value = rate;
  const level = ctx.createGain();
  level.gain.value = gain;
  let node = src;
  if (distance > 120) {
    const air = ctx.createBiquadFilter();
    air.type = 'lowpass';
    air.frequency.value = Math.max(260, 14000 * Math.exp(-distance / 900));
    node.connect(air);
    node = air;
  }
  node.connect(level);
  if (position) {
    const pan = ctx.createPanner();
    pan.panningModel = distance < 250 ? 'HRTF' : 'equalpower';
    pan.distanceModel = 'inverse';
    pan.refDistance = ref;
    pan.maxDistance = 10000;
    setParam(pan.positionX, position.x, () => pan.setPosition(position.x, position.y, position.z));
    if (pan.positionY) pan.positionY.value = position.y;
    if (pan.positionZ) pan.positionZ.value = position.z;
    level.connect(pan).connect(master);
    if (wet > 0) {
      const send = ctx.createGain();
      send.gain.value = wet;
      pan.connect(send).connect(echo);
    }
  } else {
    level.connect(master);
  }
  voices += 1;
  src.onended = () => {
    voices -= 1;
    level.disconnect();
  };
  if (!length) {
    src.start(t);
    return;
  }
  src.loop = true;
  level.gain.setValueAtTime(0.0001, t);
  level.gain.linearRampToValueAtTime(gain, t + 0.012);
  level.gain.setValueAtTime(gain, t + length - 0.05);
  level.gain.linearRampToValueAtTime(0.0001, t + length);
  src.start(t, Math.random() * 0.8);
  src.stop(t + length + 0.02);
}

const LOOP_GUNS = {
  rotary20: { name: 'rip', gain: 0.42, tail: 0.3, hold: 0.13 },
  twin12: { name: 'rattle', gain: 0.27, tail: 0.14, hold: 0.12 },
};
const SHOT_GUNS = {
  cannon30: { name: 'cannonHeavy', gain: 0.55, rate: 1, max: 2600 },
  rail: { name: 'rail', gain: 0.75, rate: 1, max: 4000, echo: 0.35 },
};
const BURST_SLOTS = 6;
const BURST_REACH = 130;
const bursts = Array.from({ length: BURST_SLOTS }, () => ({ until: 0, nextAt: 0, position: new THREE.Vector3() }));
let gunLoop = null;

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
  const now = ctx.currentTime;
  const spec = LOOP_GUNS[kind];
  if (gunLoop && (gunLoop.kind !== kind || now > gunLoop.until)) stopGunLoop();
  if (!gunLoop) {
    const src = ctx.createBufferSource();
    src.buffer = bank[spec.name];
    src.loop = true;
    src.playbackRate.value = vary(0.03);
    const level = ctx.createGain();
    level.gain.setValueAtTime(0.0001, now);
    level.gain.linearRampToValueAtTime(spec.gain, now + 0.012);
    src.connect(level).connect(master);
    src.start(now, Math.random() * 0.5);
    gunLoop = { kind, src, level, until: 0, tail: null };
    src.onended = () => {
      stopGunLoop();
    };
  }
  const end = now + spec.hold;
  gunLoop.until = end;
  gunLoop.level.gain.cancelScheduledValues(now);
  gunLoop.level.gain.setTargetAtTime(spec.gain, now, 0.01);
  gunLoop.level.gain.setTargetAtTime(0.0001, end - 0.03, 0.012);
  gunLoop.src.stop(end + 0.06);
  if (gunLoop.tail) gunLoop.tail.stop();
  const tail = ctx.createBufferSource();
  tail.buffer = bank.ripTail;
  const tailGain = ctx.createGain();
  tailGain.gain.value = spec.tail;
  tail.connect(tailGain).connect(master);
  tail.onended = () => tailGain.disconnect();
  tail.start(end - 0.04);
  gunLoop.tail = tail;
}

function burstFrom(kind, position) {
  const now = ctx.currentTime;
  let slot = null;
  let free = null;
  for (const b of bursts) {
    if (now > b.until + 0.4) free = b;
    else if (b.position.distanceToSquared(position) < BURST_REACH * BURST_REACH) slot = b;
  }
  slot = slot || free;
  if (!slot) return;
  slot.position.copy(position);
  if (now < slot.nextAt) return;
  slot.nextAt = now + 0.2;
  slot.until = now + 0.24;
  const spec = LOOP_GUNS[kind];
  play(spec.name, position, { gain: spec.gain * 1.9, rate: vary(0.05), ref: 45, max: 2200, priority: 0, length: 0.25 });
}

export function playLaser(enemy = false, position = null, size = 1, gunId = null) {
  if (!ctx || held) return;
  const kind = gunName(size, gunId);
  if (LOOP_GUNS[kind]) {
    if (position) burstFrom(kind, position);
    else holdGun(kind);
    return;
  }
  const spec = SHOT_GUNS[kind] || SHOT_GUNS.cannon30;
  play(spec.name, position, { gain: spec.gain * (enemy ? 1.15 : 1), rate: spec.rate * vary(0.05), ref: 50, max: spec.max, priority: enemy ? 0 : 2, echo: position ? spec.echo || 0 : 0 });
}

const lastPlayed = {};

function ready(name, gap) {
  if (!ctx || held) return false;
  const now = ctx.currentTime;
  if (now - (lastPlayed[name] ?? -10) < gap) return false;
  lastPlayed[name] = now;
  return true;
}

export function playDry() {
  if (ready('dry', 0.2)) play('click', null, { gain: 0.32, rate: vary(0.05), priority: 2 });
}

export function playOverheat() {
  if (ready('overheat', 0.5)) play('hiss', null, { gain: 0.34, priority: 3 });
}

export function playRocket(position = null) {
  play('whoosh', position, { gain: position ? 0.9 : 0.5, rate: vary(0.08), ref: 60, max: 2400, priority: position ? 1 : 2 });
}

export function playMineArm(position = null) {
  play('metal', position, { gain: position ? 0.35 : 0.24, rate: 0.62 * vary(0.04), ref: 35, max: 700, priority: 1 });
  if (!position) playBeep(620, 0.05, 0.03);
}

export function playMineBlast(position) {
  play('boom1', position, { gain: 1.9, rate: 0.82 * vary(0.05), ref: 150, max: 9000, priority: 3, echo: 0.55 });
}

export function playCoins() {
  if (ready('coins', 0.12)) play('coins', null, { gain: 0.24, rate: vary(0.015), priority: 2 });
}

export function playStall() {
  if (!ready('stall', 0.42)) return;
  const t = ctx.currentTime;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(0.085, t + 0.01);
  gain.gain.setValueAtTime(0.085, t + 0.26);
  gain.gain.linearRampToValueAtTime(0.0001, t + 0.3);
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 1500;
  for (const f of [233, 311]) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = f;
    osc.connect(tone);
    osc.start(t);
    osc.stop(t + 0.32);
  }
  tone.connect(gain).connect(master);
}

export function playJammer(position = null, duration = 4) {
  if (!ctx || held) return;
  if (position && camPos.distanceTo(position) > 900) return;
  const t = ctx.currentTime;
  const end = t + duration;
  const level = ctx.createGain();
  level.gain.setValueAtTime(0.0001, t);
  level.gain.linearRampToValueAtTime(position ? 0.3 : 0.075, t + 0.12);
  level.gain.setValueAtTime(position ? 0.3 : 0.075, end - 0.3);
  level.gain.linearRampToValueAtTime(0.0001, end);
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 1.4;
  filter.frequency.setValueAtTime(420, t);
  filter.frequency.linearRampToValueAtTime(1300, t + 0.35);
  filter.frequency.linearRampToValueAtTime(760, end);
  const wobble = ctx.createOscillator();
  wobble.type = 'square';
  wobble.frequency.value = 23;
  const depth = ctx.createGain();
  depth.gain.value = 260;
  wobble.connect(depth).connect(filter.frequency);
  wobble.start(t);
  wobble.stop(end);
  for (const f of [110, 164.5, 331]) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = f;
    osc.connect(filter);
    osc.start(t);
    osc.stop(end);
  }
  filter.connect(level).connect(output(position, 60));
}

export function playExplosion(position, size = 1) {
  const name = `boom${Math.floor(Math.random() * 3)}`;
  play(name, position, { gain: Math.min(2.2, 1.3 * Math.sqrt(size)), rate: vary(0.08) / Math.pow(Math.max(size, 0.3), 0.3), ref: 130, max: 9000, priority: 3, echo: 0.5 });
}

export function playHit(position) {
  play('metal', position, { gain: 0.5, rate: vary(0.25), ref: 35, max: 900, priority: 1 });
}

export function playFlyby(position, power = 1) {
  play('flyby', position, { gain: 0.5 + power * 0.7, rate: 0.85 + power * 0.35, ref: 50, max: 900, priority: 2 });
}

export function playThunder(position, distance) {
  if (!ctx) return;
  const t = ctx.currentTime + Math.min(distance / 343, 12);
  const near = Math.max(0, 1 - distance / 2500);
  const rumble = noise(t, 4);
  const low = ctx.createBiquadFilter();
  low.type = 'lowpass';
  low.frequency.setValueAtTime(260 + near * 500, t);
  low.frequency.exponentialRampToValueAtTime(55, t + 3.5);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(2.5, t + 0.08 + (1 - near) * 0.4);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 3.8);
  rumble.connect(low).connect(gain).connect(output(position, 500));
  if (near > 0.2) {
    const crack = noise(t, 0.4);
    const high = ctx.createBiquadFilter();
    high.type = 'highpass';
    high.frequency.value = 1200;
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(1.6 * near, t);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    crack.connect(high).connect(g2).connect(output(position, 500));
  }
}

export function playBeep(frequency = 880, duration = 0.06, volume = 0.05) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'square';
  osc.frequency.setValueAtTime(frequency, t);
  gain.gain.setValueAtTime(volume, t);
  gain.gain.setValueAtTime(volume, t + duration * 0.8);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.connect(gain).connect(master);
  osc.start(t);
  osc.stop(t + duration + 0.02);
}

const MISSILE_PITCH = { heat: 1, radar: 0.86, swarm: 1.35, breaker: 0.66 };

export function playMissile(position = null, type = 'heat') {
  const pitch = MISSILE_PITCH[type] || 1;
  play('rocket', position, { gain: (position ? 0.9 : 0.5) * (type === 'breaker' ? 1.25 : 1), rate: pitch * vary(0.05), ref: 70, max: 3000, priority: 2 });
}

export function playShock(position) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(140, t);
  osc.frequency.exponentialRampToValueAtTime(28, t + 1.4);
  const og = ctx.createGain();
  og.gain.setValueAtTime(1.6, t);
  og.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
  const out = output(position, 120);
  osc.connect(og).connect(out);
  osc.start(t);
  osc.stop(t + 1.7);
  const src = noise(t, 1.2);
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(3000, t);
  filter.frequency.exponentialRampToValueAtTime(200, t + 1.0);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.9, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
  src.connect(filter).connect(g).connect(output(position, 120));
}

export function playFlare(position) {
  if (!ctx || held || (position && camPos.distanceTo(position) > 1400)) return;
  const t = ctx.currentTime;
  const out = output(position, 50);
  const pop = ctx.createOscillator();
  pop.type = 'sine';
  pop.frequency.setValueAtTime(260, t);
  pop.frequency.exponentialRampToValueAtTime(70, t + 0.09);
  const popGain = ctx.createGain();
  popGain.gain.setValueAtTime(0.3, t);
  popGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  pop.connect(popGain).connect(out);
  pop.start(t);
  pop.stop(t + 0.14);
  const src = noise(t, 0.8);
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 0.8;
  filter.frequency.setValueAtTime(2600, t);
  filter.frequency.exponentialRampToValueAtTime(700, t + 0.7);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.22, t + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
  src.connect(filter).connect(gain).connect(out);
}

export function playWarning(close = false) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const length = close ? 0.06 : 0.1;
  const tones = close ? [1480, 1110] : [1040, 780];
  tones.forEach((frequency, i) => {
    const start = t + i * length;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.value = frequency;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(close ? 0.13 : 0.09, start + 0.008);
    gain.gain.setValueAtTime(close ? 0.13 : 0.09, start + length * 0.7);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    osc.connect(gain).connect(master);
    osc.start(start);
    osc.stop(start + length + 0.02);
  });
}

function engineLoop(out, name, gain, filterType, frequency, q = 0.7) {
  const src = ctx.createBufferSource();
  src.buffer = bank[name];
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.value = frequency;
  filter.Q.value = q;
  const level = ctx.createGain();
  level.gain.value = gain;
  src.connect(filter).connect(level).connect(out);
  src.start();
  return { src, filter, level };
}

function createJet(out) {
  return {
    roar: engineLoop(out, 'roar', 0.5, 'lowpass', 420),
    whine: engineLoop(out, 'turbine', 0.03, 'bandpass', 2600, 0.5),
    wind: engineLoop(out, 'roar', 0.05, 'bandpass', 900, 0.4),
    burner: engineLoop(out, 'crackle', 0, 'lowpass', 1600),
  };
}

function createWings(out) {
  return {
    beat: engineLoop(out, 'wingbeat', 0.8, 'lowpass', 900, 0.5),
    wind: engineLoop(out, 'roar', 0.05, 'bandpass', 900, 0.4),
    motor: engineLoop(out, 'turbine', 0.012, 'bandpass', 900, 0.8),
  };
}

function createEngine(kind) {
  const out = ctx.createGain();
  out.gain.value = 0;
  out.connect(master);
  return { kind, out, loops: kind === 'wings' ? createWings(out) : createJet(out), active: false, at: -1 };
}

function dropEngine() {
  const t = ctx.currentTime;
  const old = engine;
  engine = null;
  old.out.gain.setTargetAtTime(0, t, 0.05);
  for (const loop of Object.values(old.loops)) loop.src.stop(t + 0.4);
  setTimeout(() => old.out.disconnect(), 600);
}

export function updateEngine(speedRatio = 0, boost = 0, active = false, kind = 'jet') {
  if (!ctx || (!engine && !active)) return;
  if (engine && active && engine.kind !== kind) dropEngine();
  if (!engine) engine = createEngine(kind);
  const t = ctx.currentTime;
  if (active === engine.active && t - engine.at < 0.05) return;
  engine.active = active;
  engine.at = t;
  engine.out.gain.setTargetAtTime(active ? 0.5 : 0, t, active ? 0.25 : 0.08);
  if (!active) return;
  const speed = Math.max(0, Math.min(1.5, Number(speedRatio) || 0));
  const push = Math.max(0, Math.min(1, Number(boost) || 0));
  const { wind } = engine.loops;
  if (engine.kind === 'wings') {
    const { beat, motor } = engine.loops;
    beat.src.playbackRate.setTargetAtTime(0.85 + speed * 0.35 + push * 0.75, t, 0.18);
    beat.filter.frequency.setTargetAtTime(700 + speed * 500 + push * 900, t, 0.2);
    beat.level.gain.setTargetAtTime(0.85 + push * 0.35, t, 0.2);
    motor.src.playbackRate.setTargetAtTime(0.32 + speed * 0.1 + push * 0.12, t, 0.3);
    wind.filter.frequency.setTargetAtTime(500 + speed * 1200, t, 0.3);
    wind.level.gain.setTargetAtTime(0.03 + speed * speed * 0.14, t, 0.3);
    return;
  }
  const { roar, whine, burner } = engine.loops;
  roar.src.playbackRate.setTargetAtTime(0.7 + speed * 0.4 + push * 0.15, t, 0.25);
  roar.filter.frequency.setTargetAtTime(260 + speed * 420 + push * 700, t, 0.2);
  roar.level.gain.setTargetAtTime(0.35 + speed * 0.2 + push * 0.25, t, 0.2);
  whine.src.playbackRate.setTargetAtTime(0.7 + speed * 0.55 + push * 0.12, t, 0.45);
  whine.filter.frequency.setTargetAtTime(1900 + speed * 1900, t, 0.4);
  wind.filter.frequency.setTargetAtTime(600 + speed * 1500, t, 0.3);
  wind.level.gain.setTargetAtTime(speed * speed * 0.16, t, 0.3);
  burner.level.gain.setTargetAtTime(push * push * 0.55, t, 0.12);
}
