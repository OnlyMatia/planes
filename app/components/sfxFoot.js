import { between, drive, ease, finish, noiseInto, plate, pulse, ring, rng, shock, sweep, TAU } from './sfxDsp.js';

function shot(rate, seed, { seconds = 0.7, crack = 1, body = 1, deep = 70, tail = 0.12, bright = 6200, gear = 0.05 }) {
  const n = Math.floor(seconds * rate);
  const r = rng(seed);
  const blast = sweep(noiseInto(n, r), rate, (t) => 260 + bright * Math.exp(-t / 0.011) + 1500 * Math.exp(-t / tail), { q: 0.66 });
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    phase += (TAU * (deep + deep * 2.2 * Math.exp(-t / 0.012))) / rate;
    out[i] = blast[i] * (Math.exp(-t / 0.017) * 2.5 + 0.5 * Math.exp(-t / tail)) + Math.tanh(Math.sin(phase) * 1.7) * Math.exp(-t / (0.036 * body)) * 0.9 * body;
  }
  pulse(out, rate, 0, 2.2 * crack, 0.0012 * body, 1.1);
  shock(out, rate, 0, 1.7 * crack, 0.0005);
  for (const at of [between(r, 0.05, 0.08), between(r, 0.1, 0.16), between(r, 0.2, 0.28)]) if (at < seconds * 0.6) pulse(out, rate, at, 0.2 * Math.exp(-at / 0.14), 0.003, 1);
  drive(out, 0.78, 0.06);
  ring(out, rate, 0.026, plate(r, 900, 5200, 8, 0.004, 0.015), gear);
  return finish(out, rate, { peak: 0.95, fadeOut: seconds * 0.4, bottom: 34 });
}

function hushed(rate, seed, { deep = 128, low = 1900, seconds = 0.3, tube = 610, bolt = 0.056 }) {
  const n = Math.floor(seconds * rate);
  const r = rng(seed);
  const puff = sweep(noiseInto(n, r), rate, (t) => 420 + low * Math.exp(-t / 0.024), { q: 0.8 });
  const out = new Float32Array(n);
  let phase = 0;
  let hum = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    phase += (TAU * (deep * 0.82 + deep * 0.9 * Math.exp(-t / 0.012))) / rate;
    hum += (TAU * tube * (1 + 0.12 * Math.exp(-t / 0.02))) / rate;
    const start = Math.min(1, t / 0.0009);
    out[i] = start * (puff[i] * (1.35 * Math.exp(-t / 0.026) + 0.3 * Math.exp(-t / 0.085)) + Math.sin(phase) * Math.exp(-t / 0.034) * 0.72 + Math.sin(hum) * Math.exp(-t / 0.03) * 0.13);
  }
  ring(out, rate, 0.004, plate(r, 1500, 3400, 5, 0.005, 0.014), 0.09);
  ring(out, rate, bolt, plate(r, 1900, 4600, 6, 0.006, 0.018), 0.13);
  return finish(out, rate, { peak: 0.85, fadeOut: seconds * 0.35, bottom: 60 });
}

function flames(rate, seed) {
  const n = Math.floor(1.6 * rate);
  const r = rng(seed);
  const deep = sweep(noiseInto(n, r), rate, () => 300, { q: 0.6 });
  const high = sweep(noiseInto(n, r), rate, () => 1500, { q: 0.6 });
  const out = new Float32Array(n);
  let wave = 0.6;
  let goal = 0.6;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    if (i % Math.floor(rate * 0.045) === 0) goal = between(r, 0.35, 1);
    wave += (goal - wave) * 0.0016 * (24000 / rate);
    const edge = Math.min(1, t / 0.3) * Math.min(1, (1.6 - t) / 0.6);
    out[i] = (deep[i] * 1.5 + high[i] * 0.34 * wave) * wave * edge;
  }
  for (let k = 0; k < 16; k++) {
    const at = between(r, 0.1, 1.3);
    pulse(out, rate, at, between(r, 0.1, 0.4), between(r, 0.0004, 0.0012), 1);
  }
  return finish(out, rate, { peak: 0.8, fadeOut: 0.5, bottom: 50 });
}

function far(rate, seed) {
  const n = Math.floor(1.1 * rate);
  const r = rng(seed);
  const out = new Float32Array(n);
  for (const [lag, amp] of [[0.002, 1], [between(r, 0.12, 0.2), 0.36], [between(r, 0.3, 0.44), 0.2], [between(r, 0.55, 0.7), 0.1]]) pulse(out, rate, lag, amp, 0.0026 * (1 + lag * 2), 1);
  const wash = noiseInto(n, r);
  for (let i = 0; i < n; i++) out[i] += wash[i] * 0.06 * Math.exp(-i / (rate * 0.22));
  sweep(out, rate, (t) => 1700 * Math.exp(-t / 0.3) + 240, { q: 0.7, poles: 2 });
  return finish(out, rate, { peak: 0.85, fadeOut: 0.4 });
}

function footstep(rate, seed, hard) {
  const n = Math.floor((hard ? 0.2 : 0.26) * rate);
  const r = rng(seed);
  const out = new Float32Array(n);
  const grit = sweep(noiseInto(n, r), rate, (t) => (hard ? 1100 + 2600 * Math.exp(-t / 0.02) : 900 + 2300 * Math.exp(-t / 0.05)), { q: hard ? 0.9 : 0.7, type: 'band' });
  const toe = between(r, 0.05, 0.075);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const heel = ease(t / 0.003) * Math.exp(-t / (hard ? 0.013 : 0.03));
    const roll = t > toe ? ease((t - toe) / 0.008) * Math.exp(-(t - toe) / (hard ? 0.02 : 0.045)) : 0;
    out[i] = grit[i] * (heel * (hard ? 0.7 : 0.6) + roll * (hard ? 0.4 : 0.75));
  }
  pulse(out, rate, 0.001, hard ? 0.95 : 0.75, hard ? 0.0042 : 0.0075, 0.9);
  if (hard) ring(out, rate, 0.001, plate(r, 180, 900, 5, 0.008, 0.02), 0.12);
  else for (let k = 0; k < 9; k++) pulse(out, rate, between(r, 0.02, 0.17), 0.12 * r(), 0.0006, 1);
  return finish(out, rate, { peak: 0.8, fadeOut: 0.06, bottom: 45 });
}

function impact(rate, seed, kind) {
  const n = Math.floor(0.42 * rate);
  const r = rng(seed);
  const stone = kind === 'stone';
  const out = sweep(noiseInto(n, r), rate, (t) => (stone ? 900 + 7800 * Math.exp(-t / 0.016) : 260 + 3000 * Math.exp(-t / 0.02)), { q: 0.7 });
  for (let i = 0; i < n; i++) out[i] *= Math.exp(-i / (rate * (stone ? 0.016 : 0.03)));
  pulse(out, rate, 0, stone ? 1.4 : 1.9, stone ? 0.0011 : 0.0036, 1);
  for (let k = 0; k < 14; k++) {
    const at = between(r, 0.02, 0.34);
    pulse(out, rate, at, 0.26 * r() * Math.exp(-at / 0.13), stone ? 0.0004 : 0.001, 1);
  }
  if (stone) ring(out, rate, 0, plate(r, 1400, 6400, 7, 0.003, 0.012), 0.15);
  return finish(out, rate, { peak: 0.85, fadeOut: 0.12, bottom: 50 });
}

function clack(rate, seed, { seconds = 0.22, hits, low = 620, high = 5200, slide = 0 }) {
  const n = Math.floor(seconds * rate);
  const r = rng(seed);
  const out = new Float32Array(n);
  if (slide) {
    const scrape = sweep(noiseInto(n, r), rate, () => 2600, { q: 1.3, type: 'band' });
    for (let i = 0; i < n; i++) out[i] = scrape[i] * 0.12 * ease(i / (rate * 0.01)) * (i / rate < slide ? 1 : Math.exp(-(i / rate - slide) / 0.01));
  }
  for (const [at, amp] of hits) {
    shock(out, rate, at, amp, 0.0005);
    ring(out, rate, at, plate(r, low, high, 10, 0.004, 0.018), 0.2 * amp);
    pulse(out, rate, at, amp * 0.4, 0.002, 1);
  }
  return finish(out, rate, { peak: 0.85, fadeOut: 0.05, bottom: 90 });
}

function clink(rate, seed) {
  const n = Math.floor(0.3 * rate);
  const r = rng(seed);
  const out = new Float32Array(n);
  pulse(out, rate, 0, 0.8, 0.0016, 1);
  ring(out, rate, 0, plate(r, 900, 3400, 7, 0.02, 0.05), 0.2);
  return finish(out, rate, { peak: 0.75, fadeOut: 0.1, bottom: 120 });
}

function squelch(rate, seed) {
  const n = Math.floor(0.62 * rate);
  const r = rng(seed);
  const out = sweep(noiseInto(n, r), rate, () => 1900, { q: 1.1, type: 'band' });
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const open = t < 0.06 || t > 0.52 ? 1 : 0.12;
    const tone = (t > 0.1 && t < 0.2) || (t > 0.25 && t < 0.45) ? 1 : 0;
    phase += (TAU * (t < 0.22 ? 940 : 1250)) / rate;
    out[i] = out[i] * 0.3 * open + Math.sin(phase) * 0.5 * tone;
  }
  return finish(out, rate, { peak: 0.6, fadeIn: 0.004, fadeOut: 0.05, bottom: 300 });
}

function thud(rate, seed) {
  const n = Math.floor(0.24 * rate);
  const r = rng(seed);
  const out = sweep(noiseInto(n, r), rate, (t) => 180 + 1700 * Math.exp(-t / 0.012), { q: 0.7 });
  for (let i = 0; i < n; i++) out[i] *= Math.exp(-i / (rate * 0.022));
  pulse(out, rate, 0, 1.6, 0.006, 1);
  return finish(out, rate, { peak: 0.85, fadeOut: 0.08 });
}

export const FOOT_RECIPES = {
  shotRifle0: [48000, (rate) => shot(rate, 601, {})],
  shotRifle1: [48000, (rate) => shot(rate, 607, { deep: 66, bright: 5800 })],
  shotRifle2: [48000, (rate) => shot(rate, 613, { deep: 74, bright: 6600 })],
  shotHeavy0: [48000, (rate) => shot(rate, 617, { body: 1.35, deep: 56, bright: 5000, tail: 0.14 })],
  shotHeavy1: [48000, (rate) => shot(rate, 619, { body: 1.3, deep: 59, bright: 5300, tail: 0.14 })],
  shotSniper: [48000, (rate) => shot(rate, 631, { seconds: 2, crack: 1.4, body: 1.9, deep: 47, bright: 8200, tail: 0.34, gear: 0.03 })],
  shotHush0: [32000, (rate) => hushed(rate, 647, {})],
  shotHush1: [32000, (rate) => hushed(rate, 649, { deep: 98, low: 1500, seconds: 0.42, tube: 430, bolt: 0.12 })],
  flames0: [24000, (rate) => flames(rate, 655)],
  flames1: [24000, (rate) => flames(rate, 657)],
  shotFar0: [16000, (rate) => far(rate, 641)],
  shotFar1: [16000, (rate) => far(rate, 643)],
  stepHard0: [32000, (rate) => footstep(rate, 651, true)],
  stepHard1: [32000, (rate) => footstep(rate, 653, true)],
  stepHard2: [32000, (rate) => footstep(rate, 659, true)],
  stepGrass0: [32000, (rate) => footstep(rate, 661, false)],
  stepGrass1: [32000, (rate) => footstep(rate, 673, false)],
  stepGrass2: [32000, (rate) => footstep(rate, 677, false)],
  hitDirt0: [32000, (rate) => impact(rate, 683, 'dirt')],
  hitDirt1: [32000, (rate) => impact(rate, 691, 'dirt')],
  hitStone0: [32000, (rate) => impact(rate, 701, 'stone')],
  hitStone1: [32000, (rate) => impact(rate, 709, 'stone')],
  magOut: [32000, (rate) => clack(rate, 719, { hits: [[0.002, 0.7], [0.07, 0.4]], slide: 0.09 })],
  magIn: [32000, (rate) => clack(rate, 727, { hits: [[0.05, 0.5], [0.075, 1]], slide: 0.05, low: 480 })],
  bolt: [32000, (rate) => clack(rate, 733, { seconds: 0.3, hits: [[0.004, 0.7], [0.11, 1], [0.122, 0.5]], slide: 0.1, low: 700 })],
  dryFire: [32000, (rate) => clack(rate, 739, { seconds: 0.1, hits: [[0.002, 0.6]], low: 1100 })],
  clink: [32000, (rate) => clink(rate, 743)],
  squelch: [24000, (rate) => squelch(rate, 751)],
  thud: [24000, (rate) => thud(rate, 757)],
};
