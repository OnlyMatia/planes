function random(seed) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2147483648 - 1;
  };
}

function render(ctx, seconds, fill, { peak = 0.9, loop = 0 } = {}) {
  const rate = ctx.sampleRate;
  const n = Math.floor(seconds * rate);
  const extra = Math.floor(loop * rate);
  const raw = new Float32Array(n + extra);
  fill(raw, rate);
  for (let i = 0; i < extra; i++) {
    const k = i / extra;
    raw[i] = raw[i] * Math.sqrt(k) + raw[n + i] * Math.sqrt(1 - k);
  }
  let mean = 0;
  for (let i = 0; i < n; i++) mean += raw[i];
  mean /= n;
  let max = 1e-6;
  for (let i = 0; i < n; i++) {
    raw[i] -= mean;
    max = Math.max(max, Math.abs(raw[i]));
  }
  const buffer = ctx.createBuffer(1, n, rate);
  const out = buffer.getChannelData(0);
  const fade = loop ? 0 : Math.floor(rate * 0.02);
  for (let i = 0; i < n; i++) out[i] = (raw[i] / max) * peak * (fade && i > n - fade ? (n - i) / fade : 1);
  return buffer;
}

function boom(ctx, seed) {
  return render(ctx, 4.2, (d, sr) => {
    const r = random(seed);
    let low = 0;
    let mid = 0;
    let deep = 0;
    let phase = 0;
    let crack = 0;
    let gust = 0;
    let goal = 1;
    const second = 0.09 + Math.abs(r()) * 0.12;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      const w = r();
      const bright = 0.03 + 0.5 * Math.exp(-t * 9);
      low += (w - low) * bright;
      mid += (low - mid) * 0.12;
      deep += (w - deep) * 0.006;
      if (i % 900 === 0) goal = 0.65 + Math.abs(r()) * 0.7;
      gust += (goal - gust) * 0.0012;
      phase += (2 * Math.PI * (26 + 62 * Math.exp(-t * 7))) / sr;
      if (Math.abs(r()) > 0.99965) crack = 1;
      crack *= 0.994;
      const hit = Math.exp(-t * 26) * w * 1.3;
      const again = t > second ? Math.exp(-(t - second) * 11) * low * 1.4 : 0;
      const body = low * Math.exp(-t * 2.6) * 2.2 + mid * Math.exp(-t * 1.5) * 3 * gust;
      const tail = deep * 26 * Math.exp(-t * 0.95) * gust * Math.min(1, t * 8);
      const thump = Math.sin(phase) * Math.exp(-t * 3.4) * 1.3;
      const debris = crack * w * 0.28 * Math.exp(-t * 1.3) * Math.min(1, t * 4);
      d[i] = Math.tanh((hit + again + body + tail + thump + debris) * 1.5);
    }
  });
}

function cannon(ctx, seed, seconds, base, decay, dirt) {
  return render(ctx, seconds, (d, sr) => {
    const r = random(seed);
    let low = 0;
    let slow = 0;
    let phase = 0;
    let ring = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      const w = r();
      low += (w - low) * (0.06 + 0.7 * Math.exp(-t * decay * 1.8));
      slow += (w - slow) * 0.025;
      phase += (2 * Math.PI * (base + base * 2.6 * Math.exp(-t * decay * 1.6))) / sr;
      ring += (2 * Math.PI * base * 13.7) / sr;
      const snap = (w - low) * Math.exp(-t * 170) * 1.1;
      const blast = low * Math.exp(-t * decay) * dirt;
      const thump = Math.sin(phase) * Math.exp(-t * decay * 0.75);
      const action = Math.sin(ring) * Math.exp(-t * 60) * 0.12;
      const tail = slow * 3.2 * Math.exp(-t * decay * 0.32) * Math.min(1, t * 30);
      d[i] = Math.tanh((snap + blast + thump + action + tail) * 1.7);
    }
  });
}

function metal(ctx) {
  return render(ctx, 0.5, (d, sr) => {
    const r = random(91);
    const modes = [412, 987, 1630, 2741, 3890, 5210].map((f) => [f * (1 + r() * 0.03), 14 + Math.abs(r()) * 26, Math.abs(r()) * 0.5 + 0.2]);
    let low = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      const w = r();
      low += (w - low) * 0.3;
      let v = low * Math.exp(-t * 55) * 2.4 + w * Math.exp(-t * 240);
      for (const [f, k, a] of modes) v += Math.sin(2 * Math.PI * f * t) * Math.exp(-t * k) * a * 0.32;
      d[i] = Math.tanh(v * 1.3);
    }
  });
}

function rocket(ctx) {
  return render(ctx, 2.6, (d, sr) => {
    const r = random(57);
    let low = 0;
    let high = 0;
    let rough = 0;
    let goal = 1;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      const w = r();
      if (i % 260 === 0) goal = 0.5 + Math.abs(r());
      rough += (goal - rough) * 0.02;
      low += (w - low) * (0.05 + 0.16 * Math.exp(-t * 1.2));
      high += (w - high) * 0.5;
      const ignite = Math.exp(-t * 14) * w * 0.9;
      const burn = (low * 2.6 + (high - low) * 0.22) * rough * Math.min(1, t * 22) * Math.exp(-t * 1.35);
      d[i] = Math.tanh((ignite + burn) * 1.5);
    }
  });
}

function flyby(ctx) {
  return render(ctx, 1.7, (d, sr) => {
    const r = random(33);
    let low = 0;
    let phase = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      const x = (t - 0.5) / (t < 0.5 ? 0.2 : 0.42);
      const env = Math.exp(-x * x);
      const doppler = 1.35 - 0.6 / (1 + Math.exp(-(t - 0.5) * 11));
      low += (r() - low) * 0.09 * doppler * (0.6 + env);
      phase += (2 * Math.PI * 1650 * doppler) / sr;
      d[i] = Math.tanh((low * 3.4 + Math.sin(phase) * 0.07 + Math.sin(phase * 1.49) * 0.04) * env * 1.5);
    }
  });
}

function roar(ctx) {
  return render(ctx, 3.5, (d, sr) => {
    const r = random(12);
    let low = 0;
    let deep = 0;
    let sway = 1;
    let goal = 1;
    for (let i = 0; i < d.length; i++) {
      const w = r();
      if (i % Math.floor(sr / 14) === 0) goal = 0.78 + Math.abs(r()) * 0.4;
      sway += (goal - sway) * 0.0009;
      low += (w - low) * 0.14;
      deep += (w - deep) * 0.012;
      d[i] = (low * 0.7 + deep * 4.6) * sway;
    }
  }, { peak: 0.8, loop: 0.5 });
}

function turbine(ctx) {
  return render(ctx, 3, (d, sr) => {
    const r = random(71);
    let drift = 0;
    let band = 0;
    let slow = 0;
    const phases = [0, 0, 0, 0];
    const tones = [1180, 2371, 2388, 3560];
    for (let i = 0; i < d.length; i++) {
      drift += (r() - drift) * 0.0004;
      let v = 0;
      for (let k = 0; k < 4; k++) {
        phases[k] += (2 * Math.PI * tones[k] * (1 + drift * 0.6)) / sr;
        v += Math.sin(phases[k]) / (k + 1.5);
      }
      const w = r();
      band += (w - band) * 0.4;
      slow += (band - slow) * 0.2;
      d[i] = v * 0.4 + (band - slow) * 0.9;
    }
  }, { peak: 0.6, loop: 0.4 });
}

function crackle(ctx) {
  return render(ctx, 3.2, (d, sr) => {
    const r = random(45);
    let low = 0;
    let deep = 0;
    let pop = 0;
    for (let i = 0; i < d.length; i++) {
      const w = r();
      if (Math.abs(r()) > 0.9985) pop = 0.5 + Math.abs(r());
      pop *= 0.988;
      low += (w - low) * 0.22;
      deep += (w - deep) * 0.02;
      d[i] = Math.tanh(low * 0.8 + deep * 3 + pop * low * 3.4);
    }
  }, { peak: 0.8, loop: 0.4 });
}

function valley(ctx) {
  const sr = ctx.sampleRate;
  const n = Math.floor(sr * 3.4);
  const buffer = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) {
    const r = random(200 + c);
    const d = buffer.getChannelData(c);
    let low = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      low += (r() - low) * (0.03 + 0.16 * Math.exp(-t * 1.6));
      let env = Math.min(1, t * 3) * Math.exp(-t * 1.7) * 0.6;
      for (const [at, a] of [[0.42, 0.8], [0.95 + c * 0.07, 0.55], [1.7 - c * 0.09, 0.32]]) if (t > at) env += a * Math.exp(-(t - at) * 9);
      d[i] = low * env;
    }
  }
  return buffer;
}

function rip(ctx, seed, seconds, rate, { body, bite, tone }) {
  const beats = Math.round(seconds * rate);
  const length = beats / rate;
  return render(ctx, length, (d, sr) => {
    const r = random(seed);
    const kicks = Array.from({ length: beats }, () => [0.78 + Math.abs(r()) * 0.4, r() * 0.06]);
    let low = 0;
    let deep = 0;
    let mid = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      const w = r();
      const beat = t * rate;
      const n = Math.floor(beat);
      const kick = kicks[n % beats];
      const x = Math.max(0, beat - n - Math.abs(kick[1])) / rate;
      const env = Math.exp(-x * rate * 2.1);
      low += (w - low) * (0.09 + 0.3 * env);
      mid += (w - mid) * 0.32;
      deep += (w - deep) * 0.02;
      const pulse = Math.sin(2 * Math.PI * tone * x) * Math.exp(-x * rate * 1.5) * body;
      d[i] = Math.tanh((low * 2 * (0.35 + 0.65 * env) + pulse + (w - mid) * env * bite + deep * 2.4) * kick[0] * 1.25);
    }
  }, { peak: 0.85, loop: 0.12 });
}

function ripTail(ctx) {
  return render(ctx, 0.9, (d, sr) => {
    const r = random(63);
    let low = 0;
    let deep = 0;
    let phase = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      const w = r();
      low += (w - low) * (0.05 + 0.3 * Math.exp(-t * 16));
      deep += (w - deep) * 0.018;
      phase += (2 * Math.PI * (150 + 430 * Math.exp(-t * 5))) / sr;
      d[i] = Math.tanh(low * 2.2 * Math.exp(-t * 9) + deep * 6 * Math.exp(-t * 4.5) + Math.sin(phase) * 0.16 * Math.exp(-t * 5));
    }
  });
}

function railShot(ctx) {
  return render(ctx, 1.9, (d, sr) => {
    const r = random(83);
    let low = 0;
    let deep = 0;
    let phase = 0;
    let hum = 0;
    let spark = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      const w = r();
      low += (w - low) * (0.04 + 0.6 * Math.exp(-t * 30));
      deep += (w - deep) * 0.01;
      phase += (2 * Math.PI * (52 + 210 * Math.exp(-t * 24))) / sr;
      hum += (2 * Math.PI * (120 + 1900 * Math.exp(-t * 6))) / sr;
      if (Math.abs(r()) > 0.9988 - 0.004 * Math.exp(-t * 5)) spark = 1;
      spark *= 0.985;
      const crack = w * Math.exp(-t * 120) * 2.6;
      const blast = low * Math.exp(-t * 12) * 2.4;
      const thump = Math.sin(phase) * Math.exp(-t * 6) * 1.5;
      const arc = spark * w * 0.75 * Math.exp(-t * 4.5);
      const coil = Math.sign(Math.sin(hum)) * 0.13 * Math.exp(-t * 5.5);
      d[i] = Math.tanh((crack + blast + thump + arc + coil + deep * 9 * Math.exp(-t * 2.4)) * 1.5);
    }
  });
}

function click(ctx) {
  return render(ctx, 0.12, (d, sr) => {
    const r = random(5);
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      const second = Math.max(0, t - 0.035);
      const w = r();
      d[i] = w * Math.exp(-t * 420) + (t > 0.035 ? w * 0.7 * Math.exp(-second * 300) : 0) + Math.sin(2 * Math.PI * 1900 * t) * Math.exp(-t * 130) * 0.4 + Math.sin(2 * Math.PI * 610 * t) * Math.exp(-t * 90) * 0.4;
    }
  });
}

function hiss(ctx) {
  return render(ctx, 1.5, (d, sr) => {
    const r = random(27);
    let low = 0;
    let rough = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      const w = r();
      low += (w - low) * 0.42;
      rough += (Math.abs(r()) - rough) * 0.01;
      const tick = Math.sin(2 * Math.PI * 2300 * t) * Math.exp(-((t * 7) % 1) * 26) * Math.exp(-t * 2.4) * 0.22;
      d[i] = (w - low) * (0.6 + rough) * Math.min(1, t * 30) * Math.exp(-t * 2.8) + tick;
    }
  });
}

function whoosh(ctx) {
  return render(ctx, 1.1, (d, sr) => {
    const r = random(39);
    let low = 0;
    let high = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      const w = r();
      const cut = 0.08 + 0.34 * Math.exp(-t * 3.2);
      low += (w - low) * cut;
      high += (low - high) * 0.05;
      const pop = Math.sin(2 * Math.PI * 95 * t) * Math.exp(-t * 26) * 0.9;
      d[i] = Math.tanh(((low - high) * 2.8 * Math.min(1, t * 40) * Math.exp(-t * 3.4) + pop + w * Math.exp(-t * 60) * 0.7) * 1.4);
    }
  });
}

function coins(ctx) {
  return render(ctx, 0.85, (d, sr) => {
    const notes = [[0, 1318.5], [0.075, 1975.5], [0.15, 2637]];
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      let v = 0;
      for (const [at, f] of notes) {
        if (t < at) continue;
        const x = t - at;
        const env = Math.min(1, x * 900) * Math.exp(-x * 8);
        v += (Math.sin(2 * Math.PI * f * x) + 0.32 * Math.sin(2 * Math.PI * f * 2.76 * x) * Math.exp(-x * 16) + 0.16 * Math.sin(2 * Math.PI * f * 5.4 * x) * Math.exp(-x * 30)) * env;
      }
      d[i] = v * 0.5;
    }
  });
}

function wingbeat(ctx) {
  const rate = 7;
  const beats = 14;
  return render(ctx, beats / rate, (d, sr) => {
    const r = random(51);
    const power = Array.from({ length: beats }, () => 0.86 + Math.abs(r()) * 0.28);
    let low = 0;
    let deep = 0;
    let air = 0;
    let phase = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      const w = r();
      const beat = t * rate;
      const x = beat % 1;
      const k = power[Math.floor(beat) % beats];
      const down = Math.sin(Math.PI * Math.min(1, x / 0.58)) ** 2 * (x < 0.58 ? 1 : 0);
      const back = x >= 0.58 ? Math.sin((Math.PI * (x - 0.58)) / 0.42) ** 2 * 0.42 : 0;
      const env = (down + back) * k;
      low += (w - low) * (0.03 + 0.11 * env);
      deep += (w - deep) * 0.01;
      air += (w - air) * 0.3;
      phase += (2 * Math.PI * (44 + 34 * down)) / sr;
      d[i] = Math.tanh(low * 4.2 * env + deep * 6 * (0.25 + env) + Math.sin(phase) * down * 0.45 + (w - air) * env * 0.1);
    }
  }, { peak: 0.85, loop: 0.06 });
}

export function createSoundBank(ctx) {
  return {
    boom0: boom(ctx, 101),
    boom1: boom(ctx, 211),
    boom2: boom(ctx, 307),
    cannonHeavy: cannon(ctx, 29, 0.85, 44, 11, 1.8),
    rip: rip(ctx, 61, 1.2, 78, { body: 0.75, bite: 0.55, tone: 190 }),
    rattle: rip(ctx, 19, 1.2, 36, { body: 0.55, bite: 0.8, tone: 260 }),
    ripTail: ripTail(ctx),
    rail: railShot(ctx),
    click: click(ctx),
    hiss: hiss(ctx),
    whoosh: whoosh(ctx),
    coins: coins(ctx),
    wingbeat: wingbeat(ctx),
    metal: metal(ctx),
    rocket: rocket(ctx),
    flyby: flyby(ctx),
    roar: roar(ctx),
    turbine: turbine(ctx),
    crackle: crackle(ctx),
    valley: valley(ctx),
  };
}
