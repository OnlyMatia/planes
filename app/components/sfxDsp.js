export const TAU = Math.PI * 2;

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gauss(r) {
  return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(TAU * r());
}

export function between(r, a, b) {
  return a + (b - a) * r();
}

export function lognormal(r, spread) {
  return Math.exp(gauss(r) * spread);
}

export function ease(x) {
  const k = x < 0 ? 0 : x > 1 ? 1 : x;
  return k * k * (3 - 2 * k);
}

export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const a = re[i];
      re[i] = re[j];
      re[j] = a;
      const b = im[i];
      im[i] = im[j];
      im[j] = b;
    }
  }
  const cos = new Float64Array(n / 2);
  const sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) {
    cos[i] = Math.cos((TAU * i) / n);
    sin[i] = Math.sin((TAU * i) / n);
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = n / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0, w = 0; k < half; k++, w += step) {
        const a = start + k;
        const b = a + half;
        const x = re[b] * cos[w] - im[b] * sin[w];
        const y = re[b] * sin[w] + im[b] * cos[w];
        re[b] = re[a] - x;
        im[b] = im[a] - y;
        re[a] += x;
        im[a] += y;
      }
    }
  }
}

export function rmsOf(x) {
  let sum = 0;
  for (let i = 0; i < x.length; i++) sum += x[i] * x[i];
  return Math.sqrt(sum / x.length) || 1e-9;
}

export function scale(x, k) {
  for (let i = 0; i < x.length; i++) x[i] *= k;
  return x;
}

export function shaped(n, rate, seed, curve) {
  const r = rng(seed);
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  const step = rate / n;
  for (let k = 1; k < n / 2; k++) {
    const mag = curve(k * step);
    if (mag < 1e-7) continue;
    re[k] = mag * gauss(r);
    im[k] = mag * gauss(r);
  }
  fft(re, im);
  const out = Float32Array.from(re);
  return scale(out, 1 / rmsOf(out));
}

export function drift(n, rate, seed, low, high) {
  const span = n / rate;
  let m = 16;
  while (m < span * high * 8) m *= 2;
  const coarse = shaped(m, m / span, seed, (f) => (f >= low * 0.7 && f <= high ? 1 / Math.sqrt(1 + (f / low) ** 2) : 0));
  const out = new Float32Array(n);
  const k = m / n;
  for (let i = 0; i < n; i++) {
    const x = i * k;
    const a = Math.floor(x);
    const t = x - a;
    const p0 = coarse[(a - 1 + m) % m];
    const p1 = coarse[a % m];
    const p2 = coarse[(a + 1) % m];
    const p3 = coarse[(a + 2) % m];
    out[i] = p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
  }
  return out;
}

export function steepen(x, amount) {
  const n = x.length;
  let peak = 0;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += x[i];
  mean /= n;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(x[i] - mean));
  const pad = Math.ceil(amount * peak) + 4;
  const m = n + 2 * pad;
  const g = new Float64Array(m);
  let sum = 0;
  for (let i = 0; i < m; i++) {
    g[i] = -2 * amount * sum;
    sum += x[(((i - pad) % n) + n) % n] - mean;
  }
  const v = new Int32Array(m);
  const z = new Float64Array(m + 1);
  let k = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < m; q++) {
    let s;
    for (;;) {
      const p = v[k];
      s = (g[q] + q * q - g[p] - p * p) / (2 * (q - p));
      if (s > z[k] || k === 0) break;
      k -= 1;
    }
    if (s <= z[k]) s = z[k];
    k += 1;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  const out = new Float32Array(n);
  k = 0;
  let last = 0;
  for (let t = pad; t <= n + pad; t++) {
    while (z[k + 1] < t) k += 1;
    const d = t - v[k];
    const psi = -(d * d + g[v[k]]) / (2 * amount);
    if (t > pad) out[t - pad - 1] = psi - last;
    last = psi;
  }
  return out;
}

export class Filter {
  constructor(rate, frequency = 1000, q = 0.707) {
    this.rate = rate;
    this.a = 0;
    this.b = 0;
    this.low = 0;
    this.band = 0;
    this.high = 0;
    this.set(frequency, q);
  }

  set(frequency, q = this.q) {
    this.q = q;
    const g = Math.tan(Math.PI * Math.min(0.49, Math.max(1e-5, frequency / this.rate)));
    this.k = 1 / q;
    this.c1 = 1 / (1 + g * (g + this.k));
    this.c2 = g * this.c1;
    this.c3 = g * this.c2;
  }

  run(x) {
    const v3 = x - this.b;
    const v1 = this.c1 * this.a + this.c2 * v3;
    const v2 = this.b + this.c2 * this.a + this.c3 * v3;
    this.a = 2 * v1 - this.a;
    this.b = 2 * v2 - this.b;
    this.low = v2;
    this.band = v1 * this.k;
    this.high = x - this.k * v1 - v2;
    return v2;
  }
}

export function sweep(x, rate, cutoff, { q = 0.707, poles = 1, type = 'low' } = {}) {
  const filters = Array.from({ length: poles }, () => new Filter(rate, cutoff(0), q));
  for (let i = 0; i < x.length; i++) {
    if (i % 32 === 0) for (const f of filters) f.set(cutoff(i / rate), q);
    let y = x[i];
    for (const f of filters) {
      f.run(y);
      y = f[type];
    }
    x[i] = y;
  }
  return x;
}

export function noiseInto(n, r) {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = gauss(r);
  return out;
}

export function pulse(out, rate, at, amp, width, bend = 1) {
  const start = Math.max(0, Math.ceil(at * rate));
  const n = Math.min(out.length, start + Math.ceil(width * rate * 9));
  for (let i = start; i < n; i++) {
    const x = (i / rate - at) / width;
    out[i] += amp * (1 - x) * Math.exp(-bend * x);
  }
}

export function shock(out, rate, at, amp, width) {
  const start = Math.max(0, Math.ceil(at * rate));
  const n = Math.min(out.length, start + Math.max(2, Math.ceil(width * rate)));
  for (let i = start; i < n; i++) out[i] += amp * (1 - (2 * (i / rate - at)) / width);
}

export function ring(out, rate, at, modes, gain = 1) {
  const start = Math.max(0, Math.ceil(at * rate));
  for (const [f, decay, amp, phase = 0] of modes) {
    if (f > rate * 0.46) continue;
    const w = (TAU * f) / rate;
    const k = Math.exp(-1 / (decay * rate));
    const n = Math.min(out.length, start + Math.ceil(decay * rate * 8));
    const c = 2 * k * Math.cos(w);
    const k2 = k * k;
    let y1 = Math.sin(phase - w) / k;
    let y2 = Math.sin(phase - 2 * w) / k2;
    const a = amp * gain;
    for (let i = start; i < n; i++) {
      const y = c * y1 - k2 * y2;
      y2 = y1;
      y1 = y;
      out[i] += y * a;
    }
  }
}

export function plate(r, low, high, count, short, long) {
  return Array.from({ length: count }, () => {
    const f = low * (high / low) ** r();
    return [f, between(r, short, long) * (low / f) ** 0.35, 0.3 + r() * 0.7, r() * TAU];
  });
}

export function drive(x, amount, bias = 0) {
  const rest = Math.tanh(bias);
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * amount + bias) - rest;
  return x;
}

export function finish(x, rate, { peak = 0.9, fadeIn = 0, fadeOut = 0.05, bottom = 16 } = {}) {
  const n = x.length;
  const f = new Filter(rate, bottom, 0.6);
  let max = 1e-6;
  for (let i = 0; i < n; i++) {
    f.run(x[i]);
    x[i] = f.high;
  }
  const a = Math.floor(fadeIn * rate);
  const b = Math.floor(fadeOut * rate);
  for (let i = 0; i < a; i++) x[i] *= ease(i / a);
  for (let i = 0; i < b; i++) x[n - 1 - i] *= ease(i / b);
  for (let i = 0; i < n; i++) max = Math.max(max, Math.abs(x[i]));
  return scale(x, peak / max);
}

export function settle(x, { rms = 0.2, ceiling = 0.95 } = {}) {
  let mean = 0;
  for (let i = 0; i < x.length; i++) mean += x[i];
  mean /= x.length;
  for (let i = 0; i < x.length; i++) x[i] -= mean;
  scale(x, rms / rmsOf(x));
  const knee = ceiling * 0.6;
  for (let i = 0; i < x.length; i++) {
    const v = Math.abs(x[i]);
    if (v > knee) x[i] = Math.sign(x[i]) * (knee + (ceiling - knee) * Math.tanh((v - knee) / (ceiling - knee)));
  }
  return x;
}

export function read(x, at) {
  const n = x.length;
  const a = Math.floor(at);
  const t = at - a;
  const p0 = x[(((a - 1) % n) + n) % n];
  const p1 = x[((a % n) + n) % n];
  const p2 = x[(((a + 1) % n) + n) % n];
  const p3 = x[(((a + 2) % n) + n) % n];
  return p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
}
