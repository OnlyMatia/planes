import { between, drift, drive, ease, Filter, finish, gauss, lognormal, noiseInto, plate, pulse, read, ring, rmsOf, rng, scale, settle, shaped, shock, steepen, sweep, TAU } from './sfxDsp.js';

const SOUND_SPEED = 343;

function hump(f, peak, up, down) {
  const x = f / peak;
  return (x ** up) / (1 + x ** (up + down));
}

function gusts(x, rate, seed, parts) {
  for (const [low, high, depth] of parts) {
    const g = drift(x.length, rate, seed + Math.round(high * 10), low, high);
    for (let i = 0; i < x.length; i++) x[i] *= Math.exp(g[i] * depth);
  }
  return x;
}

function skew(x, amount) {
  for (let i = 0; i < x.length; i++) x[i] += amount * (Math.min(9, x[i] * x[i]) - 1);
  return x;
}

function jetNoise(n, rate, seed, { peak, fine, shocks, bias, gust, bottom = 24, down = 1.05 }) {
  const x = shaped(n, rate, seed, (f) => (hump(f, peak, 1, down) + fine * hump(f, peak * 6, 0.8, 1.2)) * (1 / Math.sqrt(1 + (bottom / f) ** 4)) * (1 / Math.sqrt(1 + (f / 9000) ** 4)));
  return steepen(gusts(skew(x, bias), rate, seed + 5, gust), shocks * (rate / 48000));
}

function roar(rate, seed) {
  const x = jetNoise(131072, rate, seed, { peak: 150, fine: 0.2, shocks: 13, bias: 0.08, gust: [[0.3, 2.4, 0.13], [4, 15, 0.1]] });
  return settle(x, { rms: 0.2 });
}

function tear(rate, seed) {
  const n = 131072;
  const x = jetNoise(n, rate, seed, { peak: 230, fine: 0.3, shocks: 62, bias: 0.26, bottom: 70, gust: [[0.4, 3, 0.16], [7, 32, 0.3]] });
  const r = rng(seed + 9);
  const pops = new Float32Array(n);
  let at = 0;
  while (at < n / rate - 0.03) {
    const strength = Math.min(5, lognormal(r, 0.7));
    pulse(pops, rate, at, strength, between(r, 0.0007, 0.0024), 1.2);
    at += -Math.log(1 - r()) / 42;
  }
  for (let i = 0; i < n; i++) x[i] += pops[i] * 0.63;
  return settle(x, { rms: 0.19, ceiling: 0.98 });
}

function rumble(rate, seed) {
  const n = 65536;
  const x = shaped(n, rate, seed, (f) => hump(f, 44, 1.6, 1.7) + 0.45 * hump(f, 92, 3, 3.2) + 0.3 * hump(f, 180, 3, 2.4));
  gusts(x, rate, seed, [[0.3, 2, 0.2], [5, 13, 0.24]]);
  drive(x, 0.85, 0.35);
  return settle(x, { rms: 0.26 });
}

function whirl(rate, seed, { shaft, second, blades, fans, flutter, hiss, orders = 42, buzz = 1 }) {
  const n = 262144;
  const r = rng(seed);
  const loop = n / rate;
  const out = new Float32Array(n);
  const spin = drift(n, rate, seed + 1, 0.4, 5);
  const spin2 = drift(n, rate, seed + 2, 0.3, 4);
  const wander = [3, 4, 5, 6].map((k) => drift(n, rate, seed + k, 0.5, 9));
  const swell = [7, 8, 9].map((k) => drift(n, rate, seed + k, 0.2, 3));
  const voice = (order, base, theta, amp, k) => {
    const phase = r() * TAU;
    const pm = wander[k % 4];
    const am = swell[k % 3];
    const step = (TAU * order * Math.round(base * loop)) / n;
    const jitter = between(r, 0.25, 0.8);
    const wobble = between(r, 0.12, 0.4);
    for (let i = 0; i < n; i++) out[i] += amp * (1 + am[i] * wobble) * Math.sin(i * step + phase + order * theta[i] * flutter + pm[i] * jitter);
  };
  for (let k = 2; k <= orders; k++) {
    const f = k * shaft;
    if (f > rate * 0.4) break;
    const shape = buzz * Math.exp(-((Math.log(f / 1500) / 1.05) ** 2)) * 0.19;
    voice(k, shaft, spin, shape * lognormal(r, 0.85), k);
  }
  for (const [order, amp] of blades) voice(order, shaft, spin, amp, order);
  for (const [order, amp] of fans) if (order * second < rate * 0.42) voice(order, second, spin2, amp, order + 1);
  const main = blades[0][0] * shaft;
  const high = fans[0][0] * second;
  const air = shaped(n, rate, seed + 11, (f) => Math.exp(-((Math.log(f / main) / 0.32) ** 2)) + 0.8 * Math.exp(-((Math.log(f / high) / 0.25) ** 2)) + 0.25 * hump(f, 3200, 1.2, 0.9));
  const k = hiss * rmsOf(out);
  for (let i = 0; i < n; i++) out[i] += air[i] * k;
  return settle(out, { rms: 0.17 });
}

function turbine(rate, seed) {
  return whirl(rate, seed, { shaft: 109, second: 173, blades: [[23, 0.62], [46, 0.2]], fans: [[29, 0.44], [31, 0.14], [58, 0.08]], flutter: 0.017, hiss: 0.8 });
}

function wind(rate, seed) {
  const n = 131072;
  const x = shaped(n, rate, seed, (f) => hump(f, 420, 0.9, 0.75) + 0.5 * hump(f, 1500, 1.6, 1.5) + 0.14 * hump(f, 5200, 1.6, 1.4));
  gusts(x, rate, seed, [[0.3, 2.2, 0.2], [3, 11, 0.13]]);
  return settle(x, { rms: 0.18 });
}

function buffet(rate, seed) {
  const n = 131072;
  const r = rng(seed);
  const x = shaped(n, rate, seed, (f) => hump(f, 52, 2, 1.9) + 0.18 * hump(f, 260, 2, 1.7));
  const a = drift(n, rate, seed + 3, 8, 14);
  const b = drift(n, rate, seed + 4, 0.4, 2);
  const shakes = new Float32Array(n);
  let last = 0;
  for (let i = 0; i < n; i++) {
    const beat = Math.max(0, a[i]) ** 1.4 * Math.exp(b[i] * 0.35);
    x[i] *= 0.16 + beat;
    if (beat > 1.15 && i - last > rate * 0.035 && r() < 0.004) {
      last = i;
      ring(shakes, rate, i / rate, plate(r, 190, 2600, 6, 0.008, 0.035), beat * 0.42);
    }
  }
  for (let i = 0; i < n; i++) x[i] += shakes[i];
  drive(x, 0.9, 0.2);
  return settle(x, { rms: 0.2 });
}

function rotor(rate, seed) {
  const n = 131072;
  const loop = n / rate;
  const r = rng(seed);
  const beats = Math.round(17.5 * loop / 4) * 4;
  const out = new Float32Array(n * 2);
  const grit = noiseInto(n * 2, r);
  const f = new Filter(rate, 900, 0.7);
  for (let i = 0; i < grit.length; i++) {
    f.run(grit[i]);
    grit[i] = f.band;
  }
  const blade = [1, 0.86, 1.08, 0.93];
  for (let k = 0; k < beats; k++) {
    const at = ((k + (blade[k % 4] - 1) * 0.1) / beats) * loop + 0.004;
    const amp = blade[k % 4] * lognormal(r, 0.1);
    pulse(out, rate, at, 0.7 * amp, 0.011, 1);
    pulse(out, rate, at + 0.0035, -1.7 * amp, 0.0019, 1.4);
    pulse(out, rate, at + 0.0052, 1.5 * amp, 0.0009, 1.1);
    const s = Math.floor(at * rate);
    for (let i = 0; i < rate * 0.05; i++) out[s + i] += grit[s + i] * amp * 1.7 * Math.exp(-i / (rate * 0.013)) * Math.min(1, i / (rate * 0.003));
    ring(out, rate, at, [[52, 0.03, 0.55], [104, 0.022, 0.45], [163, 0.016, 0.4], [347, 0.009, 0.36], [620, 0.005, 0.22]], amp);
  }
  const x = out.slice(0, n);
  for (let i = 0; i < n; i++) x[i] += out[n + i];
  const wash = shaped(n, rate, seed + 3, (q) => hump(q, 240, 1, 1));
  for (let i = 0; i < n; i++) {
    const p = ((i / n) * beats) % 1;
    x[i] += wash[i] * 0.16 * (0.35 + Math.exp(-p * 3.4));
  }
  drive(x, 0.95);
  return settle(x, { rms: 0.22, ceiling: 0.98 });
}

function reactor(rate, seed) {
  const n = 262144;
  const loop = n / rate;
  const r = rng(seed);
  const out = new Float32Array(n);
  const sway = [1, 2, 3, 4].map((k) => drift(n, rate, seed + k, 0.12, 1.3));
  const nerve = drift(n, rate, seed + 7, 4, 18);
  const parts = [[34.2, 1], [36.6, 0.7], [51.7, 0.75], [73.4, 0.5], [97.3, 0.42], [103.9, 0.36], [146.8, 0.26], [217.1, 0.2], [311.3, 0.13], [329.6, 0.11], [466, 0.08], [701.7, 0.045]];
  parts.forEach(([f, amp], k) => {
    const step = (TAU * Math.round(f * loop)) / n;
    const phase = r() * TAU;
    const a = sway[k % 4];
    const b = sway[(k + 1) % 4];
    const bend = 0.3 + f / 160;
    for (let i = 0; i < n; i++) out[i] += amp * Math.exp(a[i] * 0.5) * Math.sin(i * step + phase + b[i] * bend + nerve[i] * f * 0.0009);
  });
  const beats = Math.round(1.35 * loop);
  const air = shaped(n, rate, seed + 9, (f) => hump(f, 130, 1.4, 1.35));
  for (let i = 0; i < n; i++) {
    const p = ((i / n) * beats) % 1;
    const throb = 0.62 + 0.75 * Math.exp(-p * 3.1) * ease(p * 9);
    out[i] = (out[i] * 0.62 + air[i] * 0.55) * throb;
  }
  drive(out, 0.85, 0.3);
  return settle(out, { rms: 0.24 });
}

function plasma(rate, seed) {
  const n = 131072;
  const loop = n / rate;
  const r = rng(seed);
  const x = shaped(n, rate, seed, (f) => hump(f, 620, 2.2, 1.35) + 0.5 * Math.exp(-((Math.log(f / 2450) / 0.12) ** 2)) + 0.4 * Math.exp(-((Math.log(f / 3710) / 0.1) ** 2)));
  const edge = drift(n, rate, seed + 1, 24, 90);
  const slow = drift(n, rate, seed + 2, 0.3, 2.6);
  const pitch = drift(n, rate, seed + 3, 0.3, 4);
  const tones = [[118, 0.5], [177.6, 0.4], [236.9, 0.34], [418.3, 0.22], [662.4, 0.14], [1187, 0.1], [1261, 0.09], [2093, 0.05]].map(([f, a]) => [(TAU * Math.round(f * loop)) / n, a, r() * TAU, f * 0.0035]);
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (const [w, a, p, b] of tones) v += a * Math.sin(i * w + p + pitch[i] * b);
    x[i] = (x[i] * 0.55 + v * 1.05) * Math.exp(slow[i] * 0.16) * (1 + 0.34 * Math.max(-1.6, Math.min(1.6, edge[i])));
  }
  return settle(steepen(x, 3 * (rate / 48000)), { rms: 0.18 });
}

function wingbeat(rate, seed) {
  const n = 65536;
  const loop = n / rate;
  const r = rng(seed);
  const beats = Math.round(6.8 * loop);
  const power = Array.from({ length: beats }, () => 0.84 + r() * 0.32);
  const low = shaped(n, rate, seed, (f) => hump(f, 95, 1.6, 1.5));
  const air = shaped(n, rate, seed + 1, (f) => hump(f, 520, 1.4, 1.15));
  const out = new Float32Array(n + rate);
  for (let i = 0; i < n; i++) {
    const beat = (i / n) * beats;
    const x = beat % 1;
    const k = power[Math.floor(beat) % beats];
    const down = x < 0.56 ? Math.sin((Math.PI * x) / 0.56) ** 2 : 0;
    const back = x >= 0.56 ? 0.42 * Math.sin((Math.PI * (x - 0.56)) / 0.44) ** 2 : 0;
    out[i] = (low[i] * 1.5 * (down + back * 0.6) + air[i] * 0.62 * (down ** 1.5 + back)) * k;
  }
  for (let k = 0; k < beats; k++) {
    const at = ((k + 0.12) / beats) * loop;
    ring(out, rate, at, [[46, 0.07, 1.1], [93, 0.045, 0.7], [151, 0.03, 0.4]], power[k]);
    pulse(out, rate, at + 0.012, 0.8 * power[k], 0.0035, 1.2);
    ring(out, rate, ((k + 0.6) / beats) * loop, plate(r, 210, 1500, 5, 0.01, 0.03), 0.1 * power[k]);
  }
  for (let i = n; i < out.length; i++) out[i - n] += out[i];
  return settle(drive(out.slice(0, n), 0.7, 0.2), { rms: 0.22 });
}

function rolling(out, rate, r, { from, to, count, fade, amp, width }) {
  for (let k = 0; k < count; k++) {
    const t = from + (to - from) * r() ** 1.5;
    pulse(out, rate, t, amp * Math.exp(-t / fade) * lognormal(r, 0.65) * (r() < 0.86 ? 1 : -0.7), width * (1 + t * 0.9) * between(r, 0.6, 1.7), 1.1);
  }
  return out;
}

function explosion(rate, seed, { seconds, size, near = 1, dirt = 1, second = 0 }) {
  const n = Math.floor(seconds * rate);
  const r = rng(seed);
  const span = size ** 0.55;
  const cool = drift(n, rate, seed + 1, 1.4, 9);
  const fire = sweep(noiseInto(n, r), rate, (t) => 260 / span + (6400 * near + 600) * Math.exp(-t / 0.06) + 1700 * Math.exp(-t / (0.5 * span)), { q: 0.8 });
  const depth = sweep(noiseInto(n, r), rate, (t) => 48 / span + 210 * Math.exp(-t / (0.5 * span)), { q: 0.8, poles: 2 });
  let phase = 0;
  const top = 21 / size ** 0.22;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const rise = Math.min(1, t / 0.0018);
    const shake = Math.exp(cool[i] * 0.34 * Math.min(1, t * 3));
    const flame = Math.exp(-t / (0.12 * span)) * 0.85 + (0.52 * Math.exp(-t / (0.62 * span)) + 0.13 * Math.exp(-t / (1.7 * span))) * Math.min(1, t * 14);
    const heavy = (1.9 * Math.exp(-t / (0.85 * span)) + 0.75 * Math.exp(-t / (2.1 * span))) * ease(t * 7);
    phase += (TAU * (top + 9 + 74 * Math.exp(-t / 0.075))) / rate;
    const sub = Math.tanh(Math.sin(phase) * 1.9 + 0.35) * Math.exp(-t / (0.36 * span)) * 1.05;
    out[i] = (fire[i] * flame * 2.5 * (1 + 0.6 * near * Math.exp(-t / 0.05)) + depth[i] * heavy * 3.6) * shake * rise + sub * Math.min(1, t * 200);
  }
  pulse(out, rate, 0, 2.6 * near + 0.5, 0.0055 * span, 1.1);
  shock(out, rate, 0, 2.4 * near, 0.0011);
  for (let k = 0; k < 5; k++) pulse(out, rate, between(r, 0.009, 0.07) * span, between(r, 0.4, 1.2) * near, between(r, 0.002, 0.007), 1.2);
  if (second) {
    pulse(out, rate, second, 2.2, 0.009, 1);
    shock(out, rate, second, 1.1 * near, 0.0016);
    ring(out, rate, second, [[31, 0.32, 1.1], [58, 0.2, 0.9], [87, 0.12, 0.6]], 1);
  }
  const roll = rolling(new Float32Array(n), rate, r, { from: 0.12, to: seconds * 0.85, count: Math.round(75 * seconds), fade: 1.05 * span, amp: 0.95, width: 0.005 });
  sweep(roll, rate, (t) => 230 + 1900 * Math.exp(-t / (0.7 * span)), { q: 0.6 });
  for (let i = 0; i < n; i++) out[i] += roll[i];
  drive(out, 0.62, 0.12);
  const bits = new Float32Array(n);
  let at = 0.16;
  while (at < seconds * 0.7) {
    const rush = 34 * Math.exp(-(((at - 0.62 * span) / (0.62 * span)) ** 2)) + 7 * Math.exp(-at / (1.5 * span));
    at += -Math.log(1 - r()) / Math.max(0.6, rush * dirt);
    ring(bits, rate, at, plate(r, 260, 5200, 4, 0.003, 0.02), Math.min(3.2, lognormal(r, 0.9)) * 0.045 * near * Math.exp(-at / (1.6 * span)));
  }
  at = 0.3;
  while (at < seconds * 0.8) {
    at += -Math.log(1 - r()) / (46 * Math.exp(-at / (1.4 * span)) + 1);
    shock(bits, rate, at, lognormal(r, 0.8) * 0.075 * near * Math.exp(-at / (1.9 * span)), between(r, 0.0002, 0.0011));
  }
  for (let i = 0; i < n; i++) out[i] += bits[i];
  return finish(out, rate, { peak: 0.96, fadeOut: seconds * 0.22, bottom: 30 });
}

function distant(rate, seed, seconds) {
  const n = Math.floor(seconds * rate);
  const r = rng(seed);
  const cool = drift(n, rate, seed + 1, 0.7, 4.5);
  const x = sweep(noiseInto(n, r), rate, (t) => 62 + 170 * Math.exp(-t / 0.7), { q: 0.8, poles: 2 });
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    x[i] *= ease(t / 0.07) * (Math.exp(-t / 0.5) + 0.52 * Math.exp(-t / 1.7)) * Math.exp(cool[i] * 0.5) * 3.2;
  }
  pulse(x, rate, 0.03, 1.1, 0.02, 1);
  rolling(x, rate, r, { from: 0.35, to: seconds * 0.8, count: 60, fade: 1.8, amp: 0.4, width: 0.016 });
  sweep(x, rate, (t) => 260 + 260 * Math.exp(-t / 0.5), { q: 0.6 });
  drive(x, 0.95, 0.25);
  return finish(x, rate, { peak: 0.92, fadeOut: seconds * 0.3, bottom: 28 });
}

function thunder(rate, seed, { seconds, distance, height, forks, crack }) {
  const n = Math.floor(seconds * rate);
  const out = new Float32Array(n);
  const r = rng(seed);
  const segments = [];
  const grow = (x, y, z, tilt, turn, length, strength) => {
    let left = length;
    let a = tilt;
    let b = turn;
    while (left > 0 && y < height) {
      const step = between(r, 4, 13);
      if (r() < 0.16) {
        a = tilt + gauss(r) * 0.5;
        b += gauss(r) * 1.1;
      }
      const ta = a + gauss(r) * 0.22;
      const tb = b + gauss(r) * 0.3;
      const dx = Math.sin(ta) * Math.cos(tb) * step;
      const dz = Math.sin(ta) * Math.sin(tb) * step;
      const dy = Math.cos(ta) * step;
      segments.push([x + dx / 2, y + dy / 2, z + dz / 2, dx / step, dy / step, dz / step, step, strength]);
      x += dx;
      y += dy;
      z += dz;
      left -= step;
      if (strength > 0.9 && r() < forks) grow(x, y, z, a + between(r, 0.5, 1.2), r() * TAU, between(r, 150, 900), 0.45);
    }
  };
  grow(distance, 0, 0, 0.18, r() * TAU, height * 1.6, 1);
  let first = Infinity;
  for (const s of segments) first = Math.min(first, Math.hypot(s[0], s[1], s[2]));
  for (const [x, y, z, ax, ay, az, step, strength] of segments) {
    const d = Math.hypot(x, y, z);
    const at = (d - first) / SOUND_SPEED + 0.004;
    if (at > seconds) continue;
    const along = Math.abs((x * ax + y * ay + z * az) / d);
    const base = between(r, 0.0035, 0.0085) * (1 + d / 2600);
    const width = base + (step * along) / SOUND_SPEED;
    shock(out, rate, at, strength * (first / d) ** 1.15 * (base / width) * lognormal(r, 0.45), width);
  }
  sweep(out, rate, (t) => {
    const d = first + t * SOUND_SPEED;
    return 95 + 9000 * Math.exp(-d / 620) + 700 * Math.exp(-d / 2600);
  }, { q: 0.62, poles: 1 });
  const mud = shaped(131072, rate, seed + 3, (f) => hump(f, 46, 1.7, 1.8));
  const level = drift(n, rate, seed + 4, 0.3, 1.7);
  const k = rmsOf(out);
  scale(out, 1 / k);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    out[i] = out[i] * Math.exp(-t * 0.07 + level[i] * 0.42 * ease(t / 0.8)) + mud[i % 131072] * Math.exp(level[i] * 0.7) * 0.6 * ease(t / 0.5) * Math.exp(-t / (seconds * 0.42));
    const v = Math.abs(out[i]);
    out[i] = Math.sign(out[i]) * v ** 0.86;
  }
  if (crack) {
    let at = 0;
    for (let k = 0; k < 26; k++) {
      shock(out, rate, at, between(r, 1.4, 4.2) * Math.exp(-at * 9), between(r, 0.0003, 0.0018));
      at += -Math.log(1 - r()) * 0.007;
    }
    pulse(out, rate, 0.03, 4, 0.011, 1);
  }
  drive(out, 0.42, 0.06);
  return finish(out, rate, { peak: 0.95, fadeIn: crack ? 0 : 0.06, fadeOut: seconds * 0.3, bottom: 38 });
}

const HULL = [[63, 0.05, 1], [117, 0.034, 0.72], [186, 0.022, 0.5], [311, 0.013, 0.34], [540, 0.007, 0.2]];

function gunLoop(rate, seed, { shots, rounds, barrels, width, body, bite, thump, gear }) {
  const loop = rounds / shots;
  const n = Math.round(loop * rate);
  const r = rng(seed);
  const pattern = Array.from({ length: barrels }, () => between(r, 0.82, 1.18));
  const offset = Array.from({ length: barrels }, () => gauss(r) * 0.018);
  const hits = Array.from({ length: rounds }, (_, k) => [((k + offset[k % barrels] + gauss(r) * 0.022 + 0.1) / rounds) * loop, pattern[k % barrels] * lognormal(r, 0.11)]);
  return [0, 1].map((c) => {
    const s = rng(seed + 17 + c * 5);
    const out = new Float32Array(n * 2);
    const grit = noiseInto(n * 2, s);
    const f = new Filter(rate, 2300, 0.55);
    for (let i = 0; i < grit.length; i++) {
      f.run(grit[i]);
      grit[i] = f.band * 0.75 + f.low * 0.5;
    }
    const tail = (1 / shots) * 0.55;
    for (const [at, amp] of hits) {
      pulse(out, rate, at, 1.5 * amp, width, 1.1);
      shock(out, rate, at + 0.0006 + c * 0.0002, 0.9 * bite * amp, 0.0005);
      ring(out, rate, at, HULL, amp * thump);
      const a = Math.floor(at * rate);
      for (let i = 0; i < rate * 0.03 && a + i < out.length; i++) out[a + i] += grit[a + i] * amp * body * Math.exp(-i / (rate * tail)) * Math.min(1, i / 12);
    }
    const x = out.slice(0, n);
    for (let i = 0; i < n; i++) x[i] += out[n + i];
    for (let i = 0; i < n; i++) {
      const t = i / n;
      x[i] += gear * (Math.sin(TAU * t * rounds * 7 + 2.2 * Math.sin(TAU * t * (rounds / barrels))) * 0.5 + Math.sin(TAU * t * rounds * 13) * 0.25);
    }
    drive(x, 0.78, 0.1);
    return settle(x, { rms: 0.24, ceiling: 0.98 });
  });
}

function ripTail(rate, seed) {
  const n = Math.floor(1.7 * rate);
  const r = rng(seed);
  const loose = sweep(noiseInto(n, r), rate, (t) => 280 + 3300 * Math.exp(-t / 0.09), { q: 0.6 });
  const out = new Float32Array(n);
  let spin = 0;
  let gear = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const f = 78 * Math.exp(-t / 0.42) + 6;
    spin += f / rate;
    gear += (f * 7) / rate;
    const clank = Math.exp(-((spin % 1) * 9));
    out[i] = loose[i] * (Math.exp(-t / 0.075) * 1.5 + 0.2 * Math.exp(-t / 0.5)) + (Math.sin(TAU * gear + 1.6 * Math.sin(TAU * spin)) * 0.13 + clank * loose[i] * 0.7) * Math.exp(-t / 0.36) * ease(t / 0.04);
  }
  ring(out, rate, 0, HULL, 0.8);
  rolling(out, rate, r, { from: 0.12, to: 1.5, count: 60, fade: 0.55, amp: 0.36, width: 0.002 });
  drive(out, 1);
  return finish(out, rate, { peak: 0.85, fadeOut: 0.4 });
}

function gunFar(rate, seed, shots) {
  const n = Math.floor(1.9 * rate);
  const r = rng(seed);
  const out = new Float32Array(n);
  const rounds = Math.round(shots * 0.42);
  for (const [lag, amp] of [[0, 1], [between(r, 0.18, 0.3), 0.36], [between(r, 0.42, 0.66), 0.22], [between(r, 0.8, 1.1), 0.11]]) {
    for (let k = 0; k < rounds; k++) pulse(out, rate, 0.004 + lag + (k + gauss(r) * 0.03) / shots, amp * lognormal(r, 0.2), 0.0024 * (1 + lag * 2), 1.1);
  }
  sweep(out, rate, (t) => 1500 * Math.exp(-t / 0.5) + 260, { q: 0.7, poles: 2 });
  drive(out, 0.8);
  return finish(out, rate, { peak: 0.85, fadeOut: 0.5 });
}

function cannon(rate, seed) {
  const n = Math.floor(1.25 * rate);
  const r = rng(seed);
  const blast = sweep(noiseInto(n, r), rate, (t) => 240 + 7200 * Math.exp(-t / 0.018) + 1500 * Math.exp(-t / 0.1), { q: 0.65 });
  const out = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    phase += (TAU * (44 + 96 * Math.exp(-t / 0.022))) / rate;
    out[i] = blast[i] * (Math.exp(-t / 0.032) * 2.6 + 0.8 * Math.exp(-t / 0.17)) + Math.tanh(Math.sin(phase) * 1.8 + 0.3) * Math.exp(-t / 0.085) * 0.95;
  }
  pulse(out, rate, 0, 2.6, 0.0021, 1);
  shock(out, rate, 0, 1.7, 0.0006);
  ring(out, rate, 0, HULL, 1.15);
  rolling(out, rate, r, { from: 0.1, to: 1.1, count: 30, fade: 0.3, amp: 0.34, width: 0.003 });
  drive(out, 0.72, 0.1);
  ring(out, rate, 0.052 + r() * 0.012, plate(r, 420, 3600, 9, 0.006, 0.026), 0.055);
  ring(out, rate, 0.088 + r() * 0.01, plate(r, 260, 2400, 7, 0.008, 0.03), 0.05);
  return finish(out, rate, { peak: 0.95, fadeOut: 0.3 });
}

function rail(rate, seed) {
  const n = Math.floor(2.3 * rate);
  const r = rng(seed);
  const blast = sweep(noiseInto(n, r), rate, (t) => 140 + 11000 * Math.exp(-t / 0.02) + 1600 * Math.exp(-t / 0.2), { q: 0.7 });
  const out = new Float32Array(n);
  let phase = 0;
  let coil = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    phase += (TAU * (31 + 170 * Math.exp(-t / 0.035))) / rate;
    coil += (92 + 2100 * Math.exp(-t / 0.16)) / rate;
    const saw = (coil % 1) * 2 - 1;
    out[i] = blast[i] * (1.7 * Math.exp(-t / 0.05) + 0.42 * Math.exp(-t / 0.36)) + Math.tanh(Math.sin(phase) * 2 + 0.3) * Math.exp(-t / 0.2) * 1.3 + Math.sin(TAU * coil) * saw * 0.17 * Math.exp(-t / 0.25);
  }
  shock(out, rate, 0, 3.2, 0.0008);
  pulse(out, rate, 0, 2.6, 0.004, 1);
  rolling(out, rate, r, { from: 0.12, to: 2, count: 70, fade: 0.6, amp: 0.42, width: 0.004 });
  drive(out, 0.72, 0.08);
  let at = 0.02;
  while (at < 1.3) {
    at += -Math.log(1 - r()) / (170 * Math.exp(-at / 0.32) + 2);
    shock(out, rate, at, lognormal(r, 0.7) * 0.13 * Math.exp(-at / 0.42) * (r() < 0.5 ? -1 : 1), between(r, 0.0001, 0.0005));
  }
  return finish(out, rate, { peak: 0.95, fadeOut: 0.5 });
}

function snap(rate, seed) {
  const n = Math.floor(0.34 * rate);
  const r = rng(seed);
  const out = new Float32Array(n);
  const width = between(r, 0.00024, 0.00042);
  shock(out, rate, 0.0008, 1, width);
  shock(out, rate, 0.0008 + between(r, 0.0024, 0.006), -0.34, width * 1.5);
  const zip = sweep(noiseInto(n, r), rate, (t) => 1500 + 5200 * Math.exp(-t / 0.03), { q: 2.2, type: 'band' });
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    out[i] += zip[i] * 0.17 * Math.exp(-t / 0.035) * ease(t / 0.002);
  }
  pulse(out, rate, 0.012, 0.16, 0.0022, 1);
  rolling(out, rate, r, { from: 0.03, to: 0.3, count: 16, fade: 0.09, amp: 0.13, width: 0.0008 });
  return finish(out, rate, { peak: 0.95, fadeOut: 0.12, bottom: 90 });
}

function rocket(rate, seed) {
  const n = Math.floor(3.3 * rate);
  const r = rng(seed);
  const burn = jetNoise(131072, rate, seed, { peak: 330, fine: 0.42, shocks: 52, bias: 0.3, bottom: 80, gust: [[0.8, 5, 0.12], [9, 40, 0.26]] });
  const low = shaped(131072, rate, seed + 3, (f) => hump(f, 72, 2, 1.8));
  const out = new Float32Array(n);
  let te = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const v = Math.min(330, 30 + 420 * te);
    te += 1 / rate / (1 + v / SOUND_SPEED);
    const d = 6 + 30 * te + 190 * te * te;
    out[i] = (read(burn, te * rate) + low[i % 131072] * 0.75 * Math.exp(-t / 0.7)) * (6 / d) ** 0.52 * ease(t / 0.035) * Math.exp(-t / 2.6);
  }
  sweep(out, rate, (t) => 420 + 10500 * Math.exp(-t / 0.52), { q: 0.6 });
  const kick = sweep(noiseInto(n, r), rate, (t) => 300 + 6000 * Math.exp(-t / 0.02), { q: 0.7 });
  for (let i = 0; i < Math.min(n, rate * 0.5); i++) out[i] += kick[i] * 2 * Math.exp(-i / (rate * 0.035));
  pulse(out, rate, 0, 3, 0.0042, 1);
  shock(out, rate, 0, 1.8, 0.0009);
  ring(out, rate, 0, HULL, 0.9);
  drive(out, 0.6, 0.12);
  return finish(out, rate, { peak: 0.92, fadeOut: 0.9 });
}

function whoosh(rate, seed) {
  const n = Math.floor(1.7 * rate);
  const r = rng(seed);
  const burn = jetNoise(65536, rate, seed, { peak: 560, fine: 0.5, shocks: 24, bias: 0.25, bottom: 110, gust: [[9, 45, 0.24]] });
  const out = new Float32Array(n);
  let te = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    te += 1 / rate / (0.86 + 0.75 * ease(t / 0.5));
    out[i] = read(burn, te * rate) * ease(t / 0.018) * (0.16 + Math.exp(-t / 0.24)) * Math.exp(-t / 0.75);
  }
  sweep(out, rate, (t) => 500 + 9000 * Math.exp(-t / 0.28), { q: 0.6 });
  pulse(out, rate, 0, 2, 0.0026, 1.1);
  shock(out, rate, 0, 1.1, 0.0007);
  ring(out, rate, 0, HULL, 0.5);
  ring(out, rate, 0.004, plate(r, 420, 2600, 6, 0.006, 0.03), 0.09);
  drive(out, 0.7, 0.1);
  return finish(out, rate, { peak: 0.9, fadeOut: 0.5 });
}

function flyby(rate, seed, { speed, miss, seconds = 2.9, closest = 0.42, peak = 270 }) {
  const n = Math.floor(seconds * rate);
  const jet = jetNoise(131072, rate, seed, { peak, fine: 0.36, shocks: 48, bias: 0.25, bottom: 45, gust: [[0.8, 5, 0.1], [9, 36, 0.24]] });
  const whine = whirl(rate, seed + 4, { shaft: 118, second: 181, blades: [[21, 0.8], [42, 0.2]], fans: [[27, 0.5]], flutter: 0.014, hiss: 0.8, orders: 34 });
  scale(jet, 1 / rmsOf(jet));
  scale(whine, 1 / rmsOf(whine));
  const out = new Float32Array(n);
  const filter = new Filter(rate, 4000, 0.6);
  let te = -closest - 0.6;
  const emit = (at, start) => {
    let x = start;
    for (let k = 0; k < 6; k++) {
      const d = Math.hypot(speed * x, miss);
      const f = x + d / SOUND_SPEED - at;
      x -= f / (1 + (speed * speed * x) / (d * SOUND_SPEED));
    }
    return x;
  };
  const lag = miss / SOUND_SPEED;
  for (let i = 0; i < n; i++) {
    const t = i / rate - closest + lag;
    te = emit(t, te);
    const d = Math.hypot(speed * te, miss);
    const angle = Math.acos(Math.max(-1, Math.min(1, (-speed * te) / d))) * (180 / Math.PI);
    const back = 0.09 + 1.15 * Math.exp(-(((angle - 128) / 34) ** 2));
    const front = 0.05 + 0.34 * Math.exp(-(((angle - 48) / 42) ** 2));
    if (i % 24 === 0) filter.set(500 + 12500 * Math.exp(-d / 210) * (0.35 + 0.65 * ease((angle - 40) / 70)), 0.6);
    const at = (te + 20) * rate;
    filter.run((read(jet, at) * back + read(whine, at) * front) * (miss / d) ** 0.92);
    out[i] = filter.low;
  }
  drive(out, 1.15, 0.12);
  return finish(out, rate, { peak: 0.95, fadeIn: 0.05, fadeOut: 0.9 });
}

function metal(rate, seed, { heavy = 0, seconds = 0.8 } = {}) {
  const n = Math.floor(seconds * rate);
  const r = rng(seed);
  const out = new Float32Array(n);
  const smash = sweep(noiseInto(n, r), rate, (t) => 400 + 7000 * Math.exp(-t / 0.012), { q: 0.7 });
  for (let i = 0; i < n; i++) out[i] = smash[i] * 1.5 * Math.exp(-i / (rate * (0.014 + heavy * 0.03)));
  pulse(out, rate, 0, 1.8 + heavy, 0.0016 + heavy * 0.003, 1.1);
  ring(out, rate, 0, plate(r, 210 - heavy * 90, 6200, 26, 0.018, 0.09 + heavy * 0.08), 0.17);
  if (heavy) {
    ring(out, rate, 0, HULL, 1.5 * heavy);
    ring(out, rate, between(r, 0.05, 0.09), plate(r, 150, 3000, 14, 0.02, 0.1), 0.12);
  }
  for (let k = 0; k < 5 + heavy * 9; k++) ring(out, rate, between(r, 0.03, seconds * 0.6), plate(r, 700, 5200, 4, 0.004, 0.02), 0.09 * r());
  drive(out, 0.95);
  return finish(out, rate, { peak: 0.92, fadeOut: seconds * 0.3 });
}

function groan(rate, seed, { seconds, from, to, low, high, grain }) {
  const n = Math.floor(seconds * rate);
  const r = rng(seed);
  const out = new Float32Array(n);
  const body = plate(r, low, high, 13, 0.006, 0.03);
  let at = 0.005;
  while (at < seconds * 0.92) {
    const x = at / seconds;
    const f = from * (to / from) ** x * lognormal(r, grain);
    ring(out, rate, at, body, lognormal(r, 0.5) * Math.sin(Math.PI * Math.min(1, x * 1.05 + 0.04)) ** 0.8);
    at += 1 / f;
  }
  drive(out, 0.6 / rmsOf(out));
  return finish(out, rate, { peak: 0.85, fadeOut: seconds * 0.25, bottom: 60 });
}

function rupture(rate, seed) {
  const n = Math.floor(1.5 * rate);
  const x = groan(rate, seed, { seconds: 1.5, from: 210, to: 38, low: 260, high: 5200, grain: 0.42 });
  const hit = metal(rate, seed + 3, { heavy: 1, seconds: 1.4 });
  for (let i = 0; i < n; i++) x[i] = x[i] * 0.55 * ease(i / (rate * 0.03)) + (hit[i] || 0) * 0.95;
  drive(x, 1.1);
  return finish(x, rate, { peak: 0.95, fadeOut: 0.4 });
}

function click(rate, seed) {
  const n = Math.floor(0.2 * rate);
  const r = rng(seed);
  const out = new Float32Array(n);
  for (const [at, amp] of [[0.001, 1], [0.038, 0.7], [0.052, 0.3]]) {
    shock(out, rate, at, amp, 0.0004);
    ring(out, rate, at, plate(r, 520, 5200, 9, 0.004, 0.016), 0.22 * amp);
  }
  return finish(out, rate, { peak: 0.85, fadeOut: 0.05 });
}

function hiss(rate, seed) {
  const n = Math.floor(1.9 * rate);
  const r = rng(seed);
  const out = sweep(noiseInto(n, r), rate, (t) => 1500 + 3600 * Math.exp(-t / 0.6), { q: 0.8, type: 'band' });
  const flow = drift(n, rate, seed + 1, 9, 40);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    out[i] *= ease(t / 0.02) * Math.exp(-t / 0.5) * Math.exp(flow[i] * 0.22);
  }
  let at = 0.1;
  while (at < 1.6) {
    ring(out, rate, at, plate(r, 1300, 4200, 3, 0.004, 0.02), 0.13 * r() * Math.exp(-at));
    at += between(r, 0.05, 0.16) * (1 + at);
  }
  return finish(out, rate, { peak: 0.85, fadeOut: 0.4, bottom: 200 });
}

function coins(rate) {
  const n = Math.floor(0.9 * rate);
  const out = new Float32Array(n);
  for (const [at, f] of [[0, 1318.5], [0.075, 1975.5], [0.15, 2637]]) ring(out, rate, at, [[f, 0.13, 1], [f * 2.76, 0.055, 0.3], [f * 5.4, 0.03, 0.14]], 0.4);
  return finish(out, rate, { peak: 0.85, fadeIn: 0.001, fadeOut: 0.2, bottom: 300 });
}

function flare(rate, seed) {
  const n = Math.floor(1.3 * rate);
  const r = rng(seed);
  const out = sweep(noiseInto(n, r), rate, (t) => 900 + 3900 * Math.exp(-t / 0.22), { q: 0.7, type: 'band' });
  const flow = drift(n, rate, seed + 1, 18, 80);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    out[i] *= ease(t / 0.012) * Math.exp(-t / 0.27) * Math.exp(flow[i] * 0.36) * 0.8;
  }
  pulse(out, rate, 0, 1.7, 0.0028, 1.1);
  ring(out, rate, 0, [[74, 0.035, 1.1], [143, 0.02, 0.6]], 1);
  let at = 0.03;
  while (at < 0.9) {
    shock(out, rate, at, lognormal(r, 0.6) * 0.4 * Math.exp(-at / 0.3), 0.0004);
    at += -Math.log(1 - r()) / 60;
  }
  drive(out, 0.9);
  return finish(out, rate, { peak: 0.9, fadeOut: 0.4, bottom: 40 });
}

function ignite(rate, seed) {
  const n = Math.floor(1.4 * rate);
  const r = rng(seed);
  const x = sweep(noiseInto(n, r), rate, (t) => 160 + 1500 * Math.exp(-(((t - 0.07) / 0.09) ** 2)), { q: 0.8 });
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    x[i] *= 2.4 * ease(t / 0.055) * (Math.exp(-t / 0.13) + 0.24 * Math.exp(-t / 0.45));
  }
  pulse(x, rate, 0.045, 1.9, 0.011, 1);
  ring(x, rate, 0.045, HULL, 0.9);
  drive(x, 0.85, 0.2);
  return finish(x, rate, { peak: 0.9, fadeOut: 0.5 });
}

function rainBed(rate, seed) {
  const x = shaped(131072, rate, seed, (f) => 0.6 * hump(f, 900, 1, 0.5) + 0.55 * hump(f, 4600, 1.8, 1.3));
  gusts(x, rate, seed, [[0.3, 2, 0.12], [12, 60, 0.07]]);
  return settle(x, { rms: 0.15 });
}

function drops(rate, seed) {
  const n = 131072;
  const loop = n / rate;
  const r = rng(seed);
  const out = new Float32Array(n + rate);
  for (let k = 0; k < 230 * loop; k++) {
    const size = Math.min(6, lognormal(r, 0.8));
    const at = r() * loop;
    const f = between(r, 1300, 5200) / size ** 0.35;
    ring(out, rate, at, [[f, 0.0022, 0.7], [f * 0.43, 0.005, 0.55], [between(r, 240, 620), 0.008, 0.55]], size * 0.12);
  }
  for (let i = n; i < out.length; i++) out[i - n] += out[i];
  return settle(out.slice(0, n), { rms: 0.13 });
}

function howl(rate, seed) {
  const n = 131072;
  const x = shaped(n, rate, seed, (f) => hump(f, 300, 0.6, 0.6));
  const a = drift(n, rate, seed + 1, 0.15, 0.8);
  const b = drift(n, rate, seed + 2, 0.15, 1);
  const c = drift(n, rate, seed + 3, 0.2, 1.2);
  const low = new Filter(rate, 300, 16);
  const mid = new Filter(rate, 480, 20);
  const out = new Float32Array(n);
  for (let i = -rate; i < n; i++) {
    const j = (i + n) % n;
    if (j % 32 === 0) {
      low.set(285 * Math.exp(a[j] * 0.17), 15);
      mid.set(505 * Math.exp(b[j] * 0.2), 19);
    }
    low.run(x[j]);
    mid.run(x[j]);
    if (i >= 0) out[i] = low.band * Math.exp(c[j] * 0.45) * 2.6 + mid.band * Math.exp(b[j] * 0.5) * 1.6 + x[j] * 0.13;
  }
  return settle(out, { rms: 0.18 });
}

function night(rate, seed) {
  const n = 131072;
  const loop = n / rate;
  const x = shaped(n, rate, seed, (f) => hump(f, 90, 1, 1.25));
  const a = drift(n, rate, seed + 1, 0.12, 0.6);
  const b = drift(n, rate, seed + 2, 0.12, 0.5);
  const thin = shaped(n, rate, seed + 5, (f) => Math.exp(-(((f - 742) / 5) ** 2)) + 0.7 * Math.exp(-(((f - 787) / 5) ** 2)));
  const tones = [[41.1, 0.6], [43.3, 0.55], [61.6, 0.36], [87.2, 0.26], [123.4, 0.17], [130.6, 0.14]].map(([f, k]) => [(TAU * Math.round(f * loop)) / n, k]);
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (const [w, k] of tones) v += k * Math.sin(i * w);
    x[i] = x[i] * 0.5 * Math.exp(a[i] * 0.4) + v * Math.exp(b[i] * 0.45) + thin[i] * 0.09 * Math.exp(a[i] * 0.9);
  }
  return settle(x, { rms: 0.2 });
}

const MOUTH = [[560, 0.7, 5], [1420, 0.55, 7], [2650, 0.35, 8]];

function breath(rate, seed, strain) {
  const n = Math.floor((strain ? 5.4 : 6.2) * rate);
  const r = rng(seed);
  const raw = noiseInto(n, r);
  const out = new Float32Array(n);
  const parts = MOUTH.map(([f, k, q]) => [new Filter(rate, f, q), k, f]);
  const base = new Filter(rate, 900, 0.6);
  const span = strain ? 1.8 : 3.1;
  const puffs = [];
  for (let k = 0; k < Math.round(n / rate / span); k++) {
    const t = k * span + between(r, 0, 0.12);
    if (strain) puffs.push([t + 0.12, 0.34, 1, 0.84], [t + 0.54, 0.46, 0.92, 1.2]);
    else puffs.push([t + 0.1, 1.05, 0.8, 1.16], [t + 1.5, 1.25, 0.7, 0.8]);
  }
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    let v = 0;
    let tone = 1;
    for (const [at, length, amp, pitch] of puffs) {
      const x = (t - at) / length;
      if (x < 0 || x > 1) continue;
      v = amp * Math.sin(Math.PI * x ** 0.62) ** 1.3;
      tone = pitch;
    }
    if (i % 64 === 0) for (const p of parts) p[0].set(p[2] * tone, p[0].q);
    base.run(raw[i]);
    let y = base.band * 0.3;
    for (const [f, k] of parts) {
      f.run(raw[i]);
      y += f.band * k;
    }
    out[i] = y * v;
  }
  if (strain) {
    for (const [at, length] of puffs) {
      if (length > 0.4) {
        let g = at + length + 0.05;
        while (g < at + length + 0.72) {
          ring(out, rate, g, [[610, 0.009, 0.5], [1180, 0.006, 0.3], [2400, 0.003, 0.14], [150, 0.012, 0.5]], 0.3 * lognormal(r, 0.3));
          g += (1 / 82) * lognormal(r, 0.09);
        }
      }
    }
  }
  for (const [at, length] of puffs) ring(out, rate, at + length, plate(r, 900, 3600, 4, 0.002, 0.008), 0.12);
  return settle(out, { rms: 0.12, ceiling: 0.9 });
}

function heart(rate, seed) {
  const n = Math.floor(0.75 * rate);
  const out = new Float32Array(n);
  ring(out, rate, 0.004, [[43, 0.055, 1], [71, 0.036, 0.62], [118, 0.02, 0.36]], 1);
  ring(out, rate, 0.29, [[56, 0.04, 0.62], [94, 0.026, 0.42], [151, 0.015, 0.24]], 1);
  const thud = sweep(noiseInto(n, rng(seed)), rate, () => 160, { q: 0.7, poles: 2 });
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    out[i] += thud[i] * (Math.exp(-(((t - 0.03) / 0.028) ** 2)) + 0.5 * Math.exp(-(((t - 0.31) / 0.022) ** 2))) * 1.6;
  }
  drive(out, 1.7, 0.35);
  return finish(out, rate, { peak: 0.9, fadeIn: 0.004, fadeOut: 0.2, bottom: 26 });
}

function ringing(rate, seed) {
  const n = Math.floor(3.4 * rate);
  const x = shaped(65536, rate, seed, (f) => Math.exp(-(((f - 4120) / 16) ** 2)) + 0.5 * Math.exp(-(((f - 5870) / 22) ** 2)) + 0.3 * Math.exp(-(((f - 2930) / 14) ** 2)));
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = (x[i % 65536] * 0.5 + Math.sin((TAU * 4120 * i) / rate)) * ease(i / rate / 0.12) * Math.exp(-i / rate / 1.05);
  return finish(out, rate, { peak: 0.7, fadeOut: 1, bottom: 500 });
}

function tones(rate, seconds, events, { rough = 0, depth = 0, grit = 1, top = 5200 } = {}) {
  const n = Math.floor(seconds * rate);
  const out = new Float32Array(n);
  for (const { at, length, from, to = from, amp = 1, parts = [[1, 1], [2, 0.42], [3, 0.3], [4, 0.12], [5, 0.1]], bend = 1, attack = 0.004 } of events) {
    const a = Math.floor(at * rate);
    const m = Math.min(n - a, Math.floor(length * rate));
    let phase = 0;
    for (let i = 0; i < m; i++) {
      const t = i / rate;
      const x = i / m;
      phase += (from * (to / from) ** (x ** bend)) / rate;
      let v = 0;
      for (const [k, g] of parts) v += g * Math.sin(TAU * phase * k);
      const mod = rough ? 1 - depth * (0.5 - 0.5 * Math.cos(TAU * rough * t)) : 1;
      out[a + i] += v * amp * mod * ease(t / attack) * ease((length - t) / 0.008);
    }
  }
  drive(out, grit);
  sweep(out, rate, () => top, { q: 0.6 });
  return finish(out, rate, { peak: 0.85, fadeOut: 0.004, bottom: 60 });
}

const REED = [[1, 1], [1.003, 0.7], [2, 0.5], [3.01, 0.42], [4, 0.2], [5.02, 0.16]];

function chirp(rate) {
  return tones(rate, 0.16, [0, 1, 2].map((k) => ({ at: k * 0.034, length: 0.026, from: 2650, to: 1480, amp: 1 - k * 0.12 })), { grit: 1.3 });
}

function chirpNear(rate) {
  return tones(rate, 0.17, [0, 1, 2, 3, 4].map((k) => ({ at: k * 0.027, length: 0.022, from: k % 2 ? 2280 : 3080, to: k % 2 ? 1610 : 2175 })), { grit: 1.7, rough: 92, depth: 0.5 });
}

function launchAlarm(rate) {
  const events = [];
  for (let k = 0; k < 12; k++) {
    const rise = 1 + k * 0.012;
    events.push({ at: k * 0.112, length: 0.106, from: (k % 2 ? 1046 : 740) * rise, to: (k % 2 ? 1120 : 705) * rise, parts: REED }, { at: k * 0.112, length: 0.106, from: (k % 2 ? 1109 : 1046) * rise, amp: 0.45, parts: REED });
  }
  events.push({ at: 0, length: 1.36, from: 92, to: 148, amp: 0.7, parts: [[1, 1], [2, 0.8], [3, 0.6], [4, 0.4]] });
  return tones(rate, 1.4, events, { rough: 71, depth: 0.72, grit: 1.4, top: 4600 });
}

function stallHorn(rate) {
  return tones(rate, 0.36, [{ at: 0, length: 0.34, from: 392, to: 398, parts: REED, attack: 0.012 }, { at: 0, length: 0.34, from: 415, amp: 0.6, parts: REED, attack: 0.012 }], { rough: 46, depth: 0.55, grit: 1.5, top: 2600 });
}

function pullUp(rate) {
  return tones(rate, 0.86, [0, 0.42].map((at) => ({ at, length: 0.36, from: 410, to: 1180, bend: 1.5, parts: REED, attack: 0.02 })), { rough: 63, depth: 0.45, grit: 1.5, top: 3800 });
}

function bleep(rate) {
  return tones(rate, 0.5, [0, 0.16, 0.32].map((at) => ({ at, length: 0.1, from: 932, parts: REED })), { rough: 58, depth: 0.5, grit: 1.3, top: 3600 });
}

function growl(rate, seed) {
  const n = 65536;
  const loop = n / rate;
  const r = rng(seed);
  const out = new Float32Array(n + rate);
  const base = drift(n, rate, seed, 0.6, 7);
  let at = 0.001;
  while (at < loop - 0.004) {
    const wobble = base[Math.floor(at * rate)];
    ring(out, rate, at, [[318, 0.006, 1], [835, 0.0042, 0.7], [1540, 0.003, 0.42], [2600, 0.0018, 0.18]], lognormal(r, 0.3) * Math.exp(wobble * 0.18));
    at += 1 / (71 * Math.exp(wobble * 0.05) * lognormal(r, 0.05));
  }
  for (let i = n; i < out.length; i++) out[i - n] += out[i];
  return settle(drive(out.slice(0, n), 0.9), { rms: 0.2 });
}

function lockTone(rate, seed) {
  const n = 32768;
  const loop = n / rate;
  const out = new Float32Array(n);
  const parts = [[1174, 1], [1245, 0.85], [2348, 0.3], [2490, 0.26], [587, 0.35], [3522, 0.1]].map(([f, k]) => [(TAU * Math.round(f * loop)) / n, k]);
  const wander = drift(n, rate, seed, 0.8, 6);
  for (let i = 0; i < n; i++) {
    let v = 0;
    for (const [w, k] of parts) v += k * Math.sin(i * w + wander[i] * 0.12);
    out[i] = v;
  }
  return settle(drive(out, 0.8), { rms: 0.2 });
}

function powerDown(rate, seed) {
  const n = Math.floor(2.6 * rate);
  const r = rng(seed);
  const out = new Float32Array(n);
  const phases = [0, 0, 0, 0];
  const ratio = [1, 1.51, 2.03, 3.97];
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const f = 34 + 780 * Math.exp(-t / 0.42);
    let v = 0;
    for (let k = 0; k < 4; k++) {
      phases[k] += (f * ratio[k]) / rate;
      v += Math.sin(TAU * phases[k]) / (1 + k * 0.8);
    }
    out[i] = v * 0.5 * Math.exp(-t / 1.05) * (1 - 0.35 * (Math.sin(TAU * (31 * t - 6 * t * t)) > 0.2 ? 1 : 0));
  }
  sweep(out, rate, (t) => 240 + 4800 * Math.exp(-t / 0.4), { q: 0.8 });
  let at = 0.01;
  while (at < 1.5) {
    shock(out, rate, at, lognormal(r, 0.7) * 0.5 * Math.exp(-at / 0.45) * (r() < 0.5 ? -1 : 1), between(r, 0.0001, 0.0007));
    at += -Math.log(1 - r()) / (90 * Math.exp(-at / 0.4) + 3);
  }
  pulse(out, rate, 0, 1.5, 0.012, 1);
  drive(out, 1.1, 0.1);
  return finish(out, rate, { peak: 0.9, fadeOut: 0.7 });
}

function reboot(rate, seed) {
  const r = rng(seed);
  const events = [{ at: 0, length: 1.15, from: 58, to: 392, bend: 1.7, attack: 0.3, amp: 0.8, parts: [[1, 1], [2.01, 0.6], [3, 0.3], [4.02, 0.2]] }];
  for (const [at, f] of [[0.62, 660], [0.8, 660], [1.02, 988]]) events.push({ at, length: 0.09, from: f, amp: 0.5, parts: REED });
  const out = tones(rate, 1.5, events, { grit: 1, top: 4200 });
  for (const at of [0.02, 0.31, 0.6, 1.0]) ring(out, rate, at, plate(r, 700, 4200, 6, 0.004, 0.02), 0.07);
  return finish(out, rate, { peak: 0.85, fadeOut: 0.3, bottom: 40 });
}

function valley(rate, seed) {
  const n = Math.floor(3.6 * rate);
  const plan = rng(seed);
  const faces = Array.from({ length: 11 }, (_, k) => [0.2 + 0.24 * k + plan() * 0.2, between(plan, 0.35, 1), between(plan, -1, 1)]);
  return [0, 1].map((c) => {
    const r = rng(seed + 31 + c);
    const x = noiseInto(n, r);
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      let env = 0.2 * ease(t / 0.35) * Math.exp(-t / 0.95) + 0.12 * Math.exp(-t / 0.05);
      for (const [at, amp, side] of faces) {
        const u = (t - at - side * (c ? 0.012 : -0.012)) / (0.035 + at * 0.03);
        if (u > -3 && u < 6) env += amp * (1 + side * (c ? 0.45 : -0.45)) * Math.exp(-at / 0.9) * Math.exp(-(u < 0 ? u * u : u));
      }
      x[i] *= env;
    }
    sweep(x, rate, (t) => 330 + 4200 * Math.exp(-t / 0.75), { q: 0.6 });
    return finish(x, rate, { peak: 0.8, fadeOut: 0.6, bottom: 50 });
  });
}

export const RECIPES = {
  roar: [32000, (rate) => [roar(rate, 11), roar(rate, 12)]],
  rumble: [12000, (rate) => rumble(rate, 21)],
  tear: [32000, (rate) => [tear(rate, 31), tear(rate, 32)]],
  turbine: [48000, (rate) => turbine(rate, 41)],
  wind: [32000, (rate) => wind(rate, 51)],
  rip: [48000, (rate) => gunLoop(rate, 61, { shots: 78, rounds: 96, barrels: 6, width: 0.0011, body: 1.35, bite: 1.5, thump: 0.5, gear: 0.07 })],
  ripTail: [32000, (rate) => ripTail(rate, 63)],
  rattle: [48000, (rate) => gunLoop(rate, 67, { shots: 36, rounds: 44, barrels: 2, width: 0.0008, body: 1.5, bite: 1.9, thump: 0.42, gear: 0.02 })],
  boom0: [32000, (rate) => explosion(rate, 101, { seconds: 4.6, size: 1 })],
  boom1: [32000, (rate) => explosion(rate, 211, { seconds: 4.4, size: 0.85, dirt: 1.5, second: 0.17 })],
  boom2: [32000, (rate) => explosion(rate, 307, { seconds: 4.8, size: 1.25, dirt: 0.7 })],
  metal0: [48000, (rate) => metal(rate, 91)],
  metal1: [48000, (rate) => metal(rate, 92)],
  metal2: [48000, (rate) => metal(rate, 93)],
  snap0: [48000, (rate) => snap(rate, 71)],
  snap1: [48000, (rate) => snap(rate, 72)],
  snap2: [48000, (rate) => snap(rate, 73)],
  gunFar0: [16000, (rate) => gunFar(rate, 75, 78)],
  gunFar1: [16000, (rate) => gunFar(rate, 76, 40)],
  rocket: [32000, (rate) => rocket(rate, 57)],
  whoosh: [32000, (rate) => whoosh(rate, 39)],
  flyby0: [32000, (rate) => flyby(rate, 33, { speed: 205, miss: 24 })],
  flyby1: [32000, (rate) => flyby(rate, 35, { speed: 268, miss: 30, peak: 340 })],
  chirp: [32000, (rate) => chirp(rate)],
  chirpNear: [32000, (rate) => chirpNear(rate)],
  launch: [24000, (rate) => launchAlarm(rate)],
  growl: [24000, (rate) => growl(rate, 81)],
  lockTone: [24000, (rate) => lockTone(rate, 82)],
  ignite: [16000, (rate) => ignite(rate, 23)],
  buffet: [24000, (rate) => buffet(rate, 25)],
  click: [48000, (rate) => click(rate, 5)],
  hiss: [32000, (rate) => hiss(rate, 27)],
  flare: [32000, (rate) => flare(rate, 28)],
  coins: [32000, (rate) => coins(rate)],
  cannon0: [32000, (rate) => cannon(rate, 29)],
  cannon1: [32000, (rate) => cannon(rate, 30)],
  hull0: [32000, (rate) => metal(rate, 94, { heavy: 1, seconds: 1.3 })],
  hull1: [32000, (rate) => metal(rate, 95, { heavy: 1, seconds: 1.3 })],
  rupture: [32000, (rate) => rupture(rate, 96)],
  creak0: [24000, (rate) => groan(rate, 97, { seconds: 0.9, from: 34, to: 74, low: 170, high: 1500, grain: 0.16 })],
  creak1: [24000, (rate) => groan(rate, 98, { seconds: 1.2, from: 88, to: 41, low: 120, high: 1100, grain: 0.12 })],
  heart: [8000, (rate) => heart(rate, 13)],
  breath: [16000, (rate) => breath(rate, 14, false)],
  strain: [16000, (rate) => breath(rate, 15, true)],
  ringing: [24000, (rate) => ringing(rate, 16)],
  stall: [16000, (rate) => stallHorn(rate)],
  pullup: [16000, (rate) => pullUp(rate)],
  bleep: [16000, (rate) => bleep(rate)],
  far0: [12000, (rate) => distant(rate, 401, 6)],
  far1: [12000, (rate) => distant(rate, 402, 7)],
  blast0: [32000, (rate) => explosion(rate, 411, { seconds: 7.6, size: 3, dirt: 1.2, second: 0.31 })],
  blast1: [32000, (rate) => explosion(rate, 423, { seconds: 7.8, size: 3.6, dirt: 1 })],
  rainBed: [48000, (rate) => rainBed(rate, 17)],
  drops: [32000, (rate) => drops(rate, 18)],
  thunderNear0: [32000, (rate) => thunder(rate, 501, { seconds: 8.6, distance: 420, height: 3600, forks: 0.05, crack: true })],
  thunderNear1: [24000, (rate) => thunder(rate, 517, { seconds: 7.4, distance: 620, height: 3300, forks: 0.06, crack: true })],
  thunderMid: [16000, (rate) => thunder(rate, 523, { seconds: 9.2, distance: 1900, height: 4400, forks: 0.05, crack: false })],
  thunderFar: [12000, (rate) => thunder(rate, 541, { seconds: 10, distance: 5200, height: 5600, forks: 0.05, crack: false })],
  howl: [16000, (rate) => howl(rate, 19)],
  night: [12000, (rate) => night(rate, 20)],
  rotor: [32000, (rate) => rotor(rate, 45)],
  reactor: [24000, (rate) => reactor(rate, 46)],
  plasma: [32000, (rate) => plasma(rate, 47)],
  wingbeat: [24000, (rate) => wingbeat(rate, 48)],
  rail: [32000, (rate) => rail(rate, 83)],
  powerdown: [24000, (rate) => powerDown(rate, 84)],
  reboot: [24000, (rate) => reboot(rate, 85)],
};

export const LOOPS = ['roar', 'rumble', 'tear', 'turbine', 'wind', 'rip', 'rattle', 'buffet', 'growl', 'lockTone', 'rainBed', 'drops', 'howl', 'night', 'rotor', 'reactor', 'plasma', 'wingbeat', 'breath', 'strain'];

export const ECHO = 'valley';

export function renderSound(name, echoRate = 48000) {
  const [rate, make] = name === ECHO ? [echoRate, (r) => valley(r, 200)] : RECIPES[name];
  const made = make(rate);
  return { name, rate, channels: Array.isArray(made) ? made : [made] };
}
