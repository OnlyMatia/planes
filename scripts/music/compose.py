import subprocess
import sys
from functools import lru_cache
from pathlib import Path

import numpy as np
from scipy.signal import butter, sosfilt

SR = 44100
OUT = Path(sys.argv[1] if len(sys.argv) > 1 else 'public/music')
REPORT = '--report' in sys.argv
ONLY = set(a for a in sys.argv[2:] if not a.startswith('--'))
RNG = np.random.default_rng(7)
NAMES = {'C': 0, 'C#': 1, 'D': 2, 'Eb': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'Ab': 8, 'A': 9, 'Bb': 10, 'B': 11}


def midi(name):
    return NAMES[name[:-1]] + 12 * (int(name[-1]) + 1)


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


@lru_cache(maxsize=256)
def sos(kind, freq, order=2):
    if kind == 'band':
        return butter(order, [freq[0] / (SR / 2), min(freq[1], 20000) / (SR / 2)], 'bandpass', output='sos')
    return butter(order, min(freq, 20000) / (SR / 2), kind, output='sos')


def low(x, f, order=2):
    return sosfilt(sos('low', f, order), x)


def high(x, f, order=2):
    return sosfilt(sos('high', f, order), x)


def band(x, a, b, order=1):
    return sosfilt(sos('band', (a, b), order), x)


def saw(f, n, phase=None, vibrato=0.0, rate=5.2):
    phase = RNG.random() if phase is None else phase
    dt = f / SR
    if vibrato:
        t = np.arange(n) / SR
        inc = dt * (1 + vibrato * np.clip((t - 0.25) / 0.5, 0, 1) * np.sin(2 * np.pi * rate * t + phase * 6))
        p = (phase + np.cumsum(inc)) % 1
    else:
        p = (phase + dt * np.arange(n)) % 1
    y = 2 * p - 1
    a = p < dt
    u = p[a] / dt
    y[a] -= u + u - u * u - 1
    b = p > 1 - dt
    u = (p[b] - 1) / dt
    y[b] -= u * u + u + u + 1
    return y


def env(n, attack, hold, release, curve=1.0):
    t = np.arange(n) / SR
    up = np.clip(t / max(attack, 1e-4), 0, 1) ** curve
    down = np.clip((attack + hold + release - t) / max(release, 1e-4), 0, 1) ** 1.6
    return up * np.where(t < attack + hold, 1, down)


def noise(n):
    return RNG.standard_normal(n)


class Song:
    def __init__(self, bpm, bars):
        self.beat = 60 / bpm
        self.bars = bars
        self.n = int(round(bars * 4 * self.beat * SR))
        self.stems = {}
        self.kicks = []

    def bus(self, stem, name):
        return self.stems.setdefault(stem, {}).setdefault(name, np.zeros((2, self.n)))

    def add(self, bus, beat, x, gain=1.0, pan=0.0):
        start = int(round((beat * self.beat) * SR)) % self.n
        if x.ndim == 1:
            a = (pan + 1) * np.pi / 4
            x = np.stack([x * np.cos(a), x * np.sin(a)]) * 1.2
        x = x * gain
        while x.shape[1] > self.n:
            x[:, : x.shape[1] - self.n] += x[:, self.n:]
            x = x[:, : self.n]
        end = start + x.shape[1]
        if end <= self.n:
            bus[:, start:end] += x
        else:
            cut = self.n - start
            bus[:, start:] += x[:, :cut]
            bus[:, : x.shape[1] - cut] += x[:, cut:]

    def duck(self, x, amount=0.5, time=0.2):
        t = np.arange(int(time * 2.2 * SR)) / SR
        dip = 1 - amount * np.exp(-((t / time) ** 1.4) * 2.2)
        g = np.ones(self.n)
        for b in self.kicks:
            i = int(round(b * self.beat * SR)) % self.n
            idx = (i + np.arange(len(dip))) % self.n
            g[idx] = np.minimum(g[idx], dip)
        return x * g


def room(n, seconds=2.4, dark=3800, seed=3):
    r = np.random.default_rng(seed)
    m = int(seconds * 1.6 * SR)
    t = np.arange(m) / SR
    out = []
    for c in range(2):
        x = r.standard_normal(m) * np.exp(-t * 6.9 / seconds)
        x[: int(0.012 * SR)] = 0
        a = low(x, dark)
        b = low(x, dark * 0.35)
        k = np.clip(t / (seconds * 0.7), 0, 1)
        out.append(high(a * (1 - k) + b * k, 160))
    ir = np.zeros((2, n))
    ir[:, :m] = np.stack(out)
    return np.fft.rfft(ir / np.sqrt((ir ** 2).sum(axis=1, keepdims=True)))


def reverb(x, ir):
    return np.fft.irfft(np.fft.rfft(x) * ir, n=x.shape[1])


def echo(x, delay, feedback=0.4, taps=4):
    d = int(delay * SR)
    out = np.zeros_like(x)
    g = 1.0
    for k in range(1, taps + 1):
        g *= feedback
        y = np.roll(x, d * k, axis=1)
        out += g * (y[::-1] if k % 2 else y)
    return np.stack([low(high(c, 300), 4200) for c in out])


def stack(f, n, voices, cents, width=0.9, vibrato=0.0):
    out = np.zeros((2, n))
    for i in range(voices):
        k = (i / max(1, voices - 1)) * 2 - 1
        x = saw(f * 2 ** (cents * k / 1200) * (1 + RNG.normal(0, 0.0004)), n, vibrato=vibrato, rate=4.7 + RNG.random())
        a = (k * width * (1 if i % 2 else -1) + 1) * np.pi / 4
        out[0] += x * np.cos(a)
        out[1] += x * np.sin(a)
    return out / np.sqrt(voices)


def filt(x, f, order=2):
    return np.stack([low(c, f, order) for c in x])


def pad(m, dur, bright=1.0, attack=0.7, release=1.4):
    n = int((dur + release) * SR)
    x = stack(hz(m), n, 6, 11)
    t = np.linspace(0, 1, n)
    swell = np.sin(np.pi * np.clip(t * 1.05, 0, 1)) ** 1.2
    y = filt(x, 620 * bright) * (1 - 0.6 * swell) + filt(x, 1900 * bright) * 0.55 * swell
    return y * env(n, attack, max(0.05, dur - attack), release) * 0.34


def strings(m, dur, bright=1.0, attack=0.18, release=0.5):
    n = int((dur + release) * SR)
    x = stack(hz(m), n, 5, 9, vibrato=0.0045)
    y = np.stack([high(low(c, 3600 * bright), 180) for c in x])
    return y * env(n, attack, max(0.05, dur - attack), release) * 0.3


@lru_cache(maxsize=4096)
def spic(m, length, accent):
    n = int((length + 0.12) * SR)
    x = stack(hz(m), n, 3, 7, 0.5)
    t = np.arange(n) / SR
    body = np.exp(-t / (0.085 + 0.05 * accent)) * np.clip(t / 0.006, 0, 1)
    y = filt(x, 1500 + 2300 * accent) * body
    bow = band(noise(n), 1800, 5200) * np.exp(-t / 0.016) * 0.22 * accent
    return (y + bow) * (0.32 + 0.34 * accent)


def brass(m, dur, power=1.0, release=0.35):
    n = int((dur + release) * SR)
    x = stack(hz(m), n, 4, 6, 0.55, vibrato=0.003)
    t = np.arange(n) / SR
    open_ = np.clip(t / 0.09, 0, 1) * (0.55 + 0.45 * np.exp(-t / 0.7))
    y = filt(x, 700) * (1 - open_ * 0.5) + filt(x, 1700 + 1900 * power) * open_
    y = np.tanh(y * 1.1) * env(n, 0.055, max(0.05, dur - 0.055), release)
    return y * 0.36


def horn(m, dur, release=0.8):
    n = int((dur + release) * SR)
    x = stack(hz(m), n, 3, 5, 0.4, vibrato=0.0045)
    y = filt(x, 900, 2) + filt(x, 1900) * 0.25
    return y * env(n, 0.16, max(0.05, dur - 0.16), release) * 0.42


def choir(m, dur, attack=0.5, release=1.2):
    n = int((dur + release) * SR)
    x = stack(hz(m), n, 6, 14, vibrato=0.006)
    y = np.stack([band(c, 500, 800) * 1.0 + band(c, 950, 1250) * 0.7 + band(c, 2300, 2900) * 0.28 + low(c, 420) * 0.25 for c in x])
    return y * env(n, attack, max(0.05, dur - attack), release) * 0.62


@lru_cache(maxsize=1024)
def bell(m, vel):
    n = int(3.2 * SR)
    t = np.arange(n) / SR
    f = hz(m)
    y = np.zeros(n)
    for ratio, amp, life in [(1, 1, 1.5), (2.0, 0.42, 0.9), (3.01, 0.2, 0.5), (4.17, 0.1, 0.28), (5.43, 0.06, 0.16)]:
        if f * ratio < 14000:
            y += amp * np.sin(2 * np.pi * f * ratio * t) * np.exp(-t / life * (1 + m / 90))
    y += band(noise(n), 2000, 6000) * np.exp(-t / 0.006) * 0.08
    return y * np.clip(t / 0.003, 0, 1) * 0.3 * vel


@lru_cache(maxsize=1024)
def bass(m, length, grit):
    n = int((length + 0.06) * SR)
    t = np.arange(n) / SR
    f = hz(m)
    x = saw(f, n, 0.0) * 0.6 + saw(f * 1.004, n, 0.3) * 0.6
    y = low(x, 260) * 0.7 + low(x, 900 + 900 * grit, 4) * np.exp(-t / 0.13) * (0.5 + 0.7 * grit)
    y += np.sin(2 * np.pi * f * t) * 0.85
    return np.tanh(y * 0.9) * env(n, 0.004, length - 0.01, 0.05) * 0.5


def sub(m, dur):
    n = int((dur + 0.4) * SR)
    t = np.arange(n) / SR
    f = hz(m)
    return (np.sin(2 * np.pi * f * t) + 0.2 * np.sin(4 * np.pi * f * t)) * env(n, 0.05, dur - 0.05, 0.35) * 0.42


@lru_cache(maxsize=32)
def kick(power):
    n = int(0.42 * SR)
    t = np.arange(n) / SR
    f = 46 + 95 * np.exp(-t / 0.028)
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.15)
    y += band(noise(n), 1500, 7000) * np.exp(-t / 0.004) * 0.25
    return np.tanh(y * 1.5) * 0.85 * power


@lru_cache(maxsize=64)
def taiko(tune, power, take):
    n = int(1.5 * SR)
    t = np.arange(n) / SR
    f0 = 62 * tune
    y = np.zeros(n)
    for ratio, amp, life in [(1, 1, 0.42), (1.59, 0.55, 0.22), (2.14, 0.35, 0.15), (2.65, 0.2, 0.1), (3.5, 0.12, 0.06)]:
        f = f0 * ratio * (1 + 0.35 * np.exp(-t / 0.03))
        y += amp * np.sin(2 * np.pi * np.cumsum(f) / SR + take) * np.exp(-t / life)
    y += low(noise(n), 900) * np.exp(-t / 0.05) * 0.7 + band(noise(n), 900, 3500) * np.exp(-t / 0.012) * 0.45
    return np.tanh(y * 1.1) * 0.6 * power


@lru_cache(maxsize=32)
def snare(power):
    n = int(0.5 * SR)
    t = np.arange(n) / SR
    y = np.sin(2 * np.pi * np.cumsum(178 + 60 * np.exp(-t / 0.02)) / SR) * np.exp(-t / 0.075) * 0.7
    y += band(noise(n), 900, 9000) * np.exp(-t / 0.11) * 0.62 + band(noise(n), 2500, 11000) * np.exp(-t / 0.03) * 0.5
    return np.tanh(y * 1.2) * 0.5 * power


@lru_cache(maxsize=64)
def hat(length, power, take):
    n = int((length * 5 + 0.02) * SR)
    t = np.arange(n) / SR
    return high(noise(n), 7600, 4) * np.exp(-t / length) * 0.2 * power


def crash(power=1.0, dur=3.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    out = [high(noise(n), 3600) * (np.exp(-t / 0.9) * 0.8 + np.exp(-t / 0.08) * 0.5) for _ in range(2)]
    return np.stack(out) * 0.17 * power


def riser(dur, power=1.0):
    n = int(dur * SR)
    t = np.linspace(0, 1, n)
    out = []
    for _ in range(2):
        x = noise(n)
        out.append((band(x, 500, 2200) * (1 - t) + high(x, 3000) * t) * t ** 2.6)
    return np.stack(out) * 0.3 * power


def boom(power=1.0):
    n = int(3.2 * SR)
    t = np.arange(n) / SR
    y = np.sin(2 * np.pi * np.cumsum(33 + 42 * np.exp(-t / 0.09)) / SR) * np.exp(-t / 0.85)
    y += low(noise(n), 240) * np.exp(-t / 0.3) * 0.9
    return np.tanh(y * 1.3) * 0.7 * power


CHORDS = {
    'Dm': ('D', ['D', 'F', 'A']), 'Bb': ('Bb', ['Bb', 'D', 'F']), 'F': ('F', ['F', 'A', 'C']), 'C': ('C', ['C', 'E', 'G']), 'Gm': ('G', ['G', 'Bb', 'D']), 'A': ('A', ['A', 'C#', 'E']),
    'Cm': ('C', ['C', 'Eb', 'G']), 'Ab': ('Ab', ['Ab', 'C', 'Eb']), 'Eb': ('Eb', ['Eb', 'G', 'Bb']), 'Fm': ('F', ['F', 'Ab', 'C']), 'G': ('G', ['G', 'B', 'D']),
    'Em': ('E', ['E', 'G', 'B']), 'D': ('D', ['D', 'F#', 'A']), 'Am': ('A', ['A', 'C', 'E']), 'B': ('B', ['B', 'Eb', 'F#']),
}


def tones(chord, lowest):
    out = []
    for name in CHORDS[chord][1]:
        m = NAMES[name]
        while m < lowest:
            m += 12
        out.append(m)
    return sorted(out)


def root(chord, lowest):
    m = NAMES[CHORDS[chord][0]]
    while m < lowest:
        m += 12
    return m


def melody(song, bus, start, line, voice, gain=1.0, shift=0, pan=0.0):
    at = start
    for item in line.split():
        name, _, length = item.partition(':')
        length = float(length or 1)
        if name != '-':
            song.add(bus, at, voice(midi(name) + shift, length * song.beat * 0.96), gain, pan)
        at += length


def finish(song, stem, mix, sends, seconds=2.4, dark=3800, delay=None):
    ir = room(song.n, seconds, dark)
    dry = np.zeros((2, song.n))
    wet = np.zeros((2, song.n))
    tap = np.zeros((2, song.n))
    for name, x in song.stems[stem].items():
        g, send, repeat, dip = {**{name: (1, 0.2, 0, 0)}, **mix}[name]
        y = song.duck(x, dip) if dip else x
        if REPORT:
            z = np.abs(band(tilt(y * g).mean(axis=0), 200, 6000))
            print('   ', stem, name.ljust(7), round(20 * np.log10(np.sqrt((z[z > z.max() * 0.03] ** 2).mean()) + 1e-9), 1))
        dry += y * g
        wet += y * g * send
        tap += y * g * repeat
    out = dry + reverb(wet, ir) * sends
    if delay:
        e = echo(tap, delay * song.beat)
        out += e + reverb(e, ir) * 0.25
    return np.stack([high(c, 28) for c in out])


def tilt(x):
    f = np.fft.rfftfreq(x.shape[1], 1 / SR)
    points = [20, 45, 90, 150, 280, 1000, 2500, 6000, 12000, 20000]
    gains = [-14, -7, -5.5, -4, 0, 2.5, 6.5, 7, 4.5, 2]
    g = 10 ** (np.interp(np.log(np.maximum(f, 20)), np.log(points), gains) / 20)
    return np.fft.irfft(np.fft.rfft(x) * g, n=x.shape[1])


def level(x):
    k = np.stack([high(c, 90) for c in x])
    size = int(0.4 * SR)
    m = k.shape[1] // size
    p = (k[:, : m * size].reshape(2, m, size) ** 2).mean(axis=2).sum(axis=0)
    p = p[p > p.max() * 0.01]
    return np.sqrt(p.mean())


def limit(x, ceiling=0.92):
    peak = np.abs(x).max(axis=0)
    size = int(0.004 * SR)
    pad_ = np.concatenate([peak[-size:], peak, peak[:size]])
    shape = np.lib.stride_tricks.sliding_window_view(pad_, 2 * size + 1).max(axis=1)
    g = np.minimum(1, ceiling / np.maximum(shape, 1e-9))
    kernel = np.hanning(2 * size + 3)[1:-1]
    g = np.convolve(np.concatenate([g[-size:], g, g[:size]]), kernel / kernel.sum(), 'valid')
    return x * g


def write(name, x):
    wrap = int(0.5 * SR)
    y = np.concatenate([x[:, -wrap:], x, x[:, :wrap]], axis=1)
    OUT.mkdir(parents=True, exist_ok=True)
    data = (np.clip(y.T, -1, 1) * 32767).astype('<i2').tobytes()
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 's16le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '112k', '-map_metadata', '-1', str(OUT / f'{name}.mp3')], input=data, check=True)
    print(name, 'seconds', round(x.shape[1] / SR, 4), 'peak', round(float(np.abs(x).max()), 2), 'rms', round(float(level(x)), 4))


def menu():
    s = Song(80, 24)
    chords = ['Dm', 'Bb', 'F', 'C', 'Gm', 'Dm', 'Bb', 'A'] * 3
    pads, bells, lows, lead, high_, air = (s.bus('main', n) for n in ['pads', 'bells', 'low', 'lead', 'high', 'air'])
    shape = [0, 1, 2, 3, 2, 1, 4, 2]
    for bar, c in enumerate(chords):
        b = bar * 4
        for m in tones(c, 50):
            s.add(pads, b, pad(m, 4 * s.beat, 0.95 + 0.25 * (bar // 8), 0.9, 1.6))
        s.add(lows, b, sub(root(c, 34), 3.7 * s.beat), 0.8)
        notes = tones(c, 62) + tones(c, 74)
        for i, k in enumerate(shape):
            if bar < 8 and i % 2:
                continue
            s.add(bells, b + i * 0.5, bell(notes[k], 0.55 + 0.35 * (i % 4 == 0)), 0.7, 0.5 * np.sin(i * 1.9 + bar))
        if 8 <= bar < 16:
            for i in range(8):
                s.add(air, b + i * 0.5, spic(root(c, 38) + (12 if i % 4 == 2 else 0), 0.2, 0.25 + 0.2 * (i % 4 == 0)), 0.5)
    theme = 'D4:3 F4:0.5 E4:0.5 D4:4 C4:3 A3:1 G4:4 Bb4:2 A4:1 G4:1 A4:3 F4:1 D4:2 F4:2 E4:4'
    melody(s, lead, 32, theme, horn, 0.8)
    melody(s, high_, 64, theme, strings, 0.55, 12)
    melody(s, lead, 64, 'D3:4 D3:4 F3:4 E3:4 G3:4 F3:4 D3:4 C#3:4', horn, 0.5)
    for b in (32, 64):
        s.add(air, b, crash(0.5, 4))
        s.add(air, b - 4, riser(4 * s.beat, 0.45))
        s.add(lows, b, boom(0.5))
    return s, {'main': finish(s, 'main', {'pads': (0.72, 0.35, 0, 0), 'bells': (1.05, 0.5, 0.5, 0), 'low': (0.85, 0.05, 0, 0), 'lead': (1.1, 0.45, 0.1, 0), 'high': (1.2, 0.5, 0, 0), 'air': (1.0, 0.4, 0.1, 0)}, 0.55, 3.2, 4200, 0.75)}


def pulse(s, bus, bar, chord, accents, lowest=50, gain=1.0, octave=0, skip=()):
    r = root(chord, lowest)
    t = tones(chord, lowest)
    third = next(m for m in t + [m + 12 for m in t] if m > r)
    fifth = next(m for m in t + [m + 12 for m in t] if m > third)
    row = [r, r, fifth, r, third, r, fifth, r, r + 12, r, fifth, r, third, fifth, third, r]
    for i, m in enumerate(row):
        if i in skip:
            continue
        s.add(bus, bar * 4 + i * 0.25 + RNG.normal(0, 0.004), spic(m + octave, 0.16, accents[i % len(accents)]), gain, 0.25 * np.sin(i * 2.4))


def battle():
    s = Song(132, 40)
    a = ['Dm', 'Dm', 'Bb', 'C', 'Dm', 'F', 'Gm', 'A']
    b_ = ['Bb', 'C', 'Dm', 'Dm', 'Bb', 'C', 'F', 'A']
    chords = a + a + b_ + a + ['Dm', 'Dm', 'Bb', 'Bb', 'Gm', 'Gm', 'A', 'A']
    pads, puls, lows, tick = (s.bus('calm', n) for n in ['pads', 'pulse', 'low', 'tick'])
    drums, kicks, basses, ost, horns, choirs, fx = (s.bus('drive', n) for n in ['drums', 'kick', 'bass', 'ost', 'brass', 'choir', 'fx'])
    soft = [0.6, 0.15, 0.3, 0.15]
    hard = [1, 0.35, 0.55, 0.4, 0.8, 0.35, 0.6, 0.4]
    for bar, c in enumerate(chords):
        b = bar * 4
        section = bar // 8
        for m in tones(c, 50):
            s.add(pads, b, pad(m, 4 * s.beat, 0.8, 0.35, 0.8))
        pulse(s, puls, bar, c, soft, 38, 0.75)
        s.add(lows, b, sub(root(c, 34), 3.6 * s.beat), 0.8)
        for i in range(8):
            s.add(tick, b + i * 0.5, hat(0.018 if i % 2 else 0.03, 0.55 + 0.25 * (i % 2), i % 3), 0.8, 0.3)
        pulse(s, ost, bar, c, hard, 50, 0.8, 12 if section == 2 else 0)
        for i in range(8):
            if section == 4 and bar % 2:
                continue
            s.add(basses, b + i * 0.5, bass(root(c, 29) + (12 if i in (3, 6) else 0), 0.42 * s.beat, 0.8 if i % 2 == 0 else 0.45), 0.85)
        beats = [0, 1.5, 2, 3.5] if section != 4 else [0, 0.75, 1.5, 2.5]
        for k in beats:
            s.kicks.append(b + k)
            s.add(kicks, b + k, kick(1.0 if k == 0 else 0.8))
        if section != 4:
            for k in (1, 3):
                s.add(drums, b + k, snare(1.0))
            for i in range(16):
                s.add(drums, b + i * 0.25, hat(0.05 if i % 4 == 2 else 0.02, 0.9 if i % 4 == 2 else 0.5, i % 4), 0.8, -0.25)
        fills = {0: [(0, 1), (0.75, 0.6), (1.5, 0.8), (2.5, 0.7), (3, 0.6), (3.5, 0.9)], 1: [(0, 1), (1.5, 0.7), (2, 0.9), (2.75, 0.55), (3.25, 0.65), (3.5, 0.75), (3.75, 0.85)]}[bar % 2]
        for k, p in fills:
            if section in (0, 1, 3) and k not in (0, 1.5, 3.5):
                continue
            s.add(drums, b + k, taiko(1 if k < 2 else 1.32, p, int(k * 4) % 3), 0.9, 0.3 if k >= 2 else -0.2)
        if bar % 8 == 0:
            s.add(fx, b, crash(1))
            s.add(fx, b, boom(0.75))
        if bar % 8 == 7:
            s.add(fx, b, riser(4 * s.beat, 0.8))
            for i in range(8):
                s.add(drums, b + 2 + i * 0.25, snare(0.3 + 0.09 * i), 0.8)
    theme = 'D4:2 F4:1 E4:1 D4:3 A3:1 D4:2 F4:1 G4:1 E4:4 A4:3 G4:1 F4:2 C4:2 D4:1.5 F4:0.5 G4:2 E4:2 C#4:2'
    lift = 'F4:2 Bb4:2 G4:2 C5:2 A4:3 F4:1 D5:4 D5:2 Bb4:2 C5:2 G4:2 A4:2 C5:2 C#5:4'
    melody(s, horns, 32, theme, lambda m, d: brass(m, d, 1), 0.9)
    melody(s, horns, 32, theme, lambda m, d: brass(m, d, 0.6), 0.55, -12)
    melody(s, choirs, 64, lift, choir, 0.9)
    melody(s, horns, 64, lift, lambda m, d: brass(m, d, 0.7), 0.6, -12)
    melody(s, horns, 96, theme, lambda m, d: brass(m, d, 1), 0.95)
    melody(s, choirs, 96, theme, choir, 0.6, 12)
    for bar in range(32, 40, 2):
        c = chords[bar]
        for m in tones(c, 38):
            s.add(horns, bar * 4, brass(m, 1.4 * s.beat, 1), 0.55)
            s.add(horns, bar * 4 + 3.5, brass(m, 0.45 * s.beat, 1), 0.5)
    calm = finish(s, 'calm', {'pads': (0.85, 0.3, 0, 0), 'pulse': (1.5, 0.25, 0.2, 0), 'low': (0.8, 0.05, 0, 0), 'tick': (1.1, 0.2, 0.2, 0)}, 0.45, 2.2, 3600, 0.75)
    drive = finish(s, 'drive', {'drums': (0.95, 0.24, 0, 0), 'kick': (0.95, 0.04, 0, 0), 'bass': (0.85, 0.03, 0, 0.55), 'ost': (0.85, 0.28, 0.12, 0.25), 'brass': (0.72, 0.4, 0, 0.15), 'choir': (0.72, 0.5, 0, 0.15), 'fx': (0.8, 0.35, 0, 0)}, 0.5, 2.2, 4200, 0.75)
    return s, {'calm': calm, 'drive': drive}


def fleet():
    s = Song(104, 32)
    chords = ['Cm', 'Ab', 'Eb', 'Bb', 'Fm', 'Ab', 'Cm', 'G'] * 4
    pads, puls, lows, stars = (s.bus('calm', n) for n in ['pads', 'pulse', 'low', 'stars'])
    drums, kicks, basses, ost, horns, choirs, fx = (s.bus('drive', n) for n in ['drums', 'kick', 'bass', 'ost', 'brass', 'choir', 'fx'])
    for bar, c in enumerate(chords):
        b = bar * 4
        section = bar // 8
        for m in tones(c, 48):
            s.add(pads, b, pad(m, 4 * s.beat, 1.0, 0.6, 1.3))
        s.add(lows, b, sub(root(c, 32), 3.7 * s.beat), 0.85)
        notes = tones(c, 60) + tones(c, 72)
        for i, k in enumerate([0, 2, 4, 2, 1, 3, 5, 3]):
            s.add(stars, b + i * 0.5, bell(notes[k], 0.45 + 0.3 * (i % 4 == 0)), 0.6, 0.6 * np.sin(i * 2.2 + bar))
        for i in range(8):
            s.add(puls, b + i * 0.5, spic(root(c, 36), 0.24, 0.5 if i % 4 == 0 else 0.2), 0.8)
        pulse(s, ost, bar, c, [1, 0.3, 0.45, 0.3, 0.75, 0.3, 0.5, 0.35], 48, 0.75, 12 if section == 3 else 0)
        for i in range(8):
            s.add(basses, b + i * 0.5, bass(root(c, 28), 0.4 * s.beat, 0.6 if i % 2 == 0 else 0.3), 0.75)
        for k, p in [(0, 1), (1, 0.55), (1.5, 0.7), (2, 0.9), (3, 0.6), (3.25, 0.6), (3.5, 0.8)]:
            if section == 0 and k in (1, 3.25):
                continue
            s.add(drums, b + k, taiko(0.85 if k in (0, 2) else 1.25, p, int(k * 4) % 3), 1.0, 0.35 if k % 1 else -0.2)
        for k in (0, 2):
            s.kicks.append(b + k)
            s.add(kicks, b + k, kick(0.85))
        if section:
            s.add(drums, b + 2, snare(0.8), 0.8)
            for i in range(8):
                s.add(drums, b + i * 0.5 + 0.25, hat(0.03, 0.6, i % 3), 0.7, 0.3)
        if bar % 8 == 0:
            s.add(fx, b, crash(1, 4))
            s.add(fx, b, boom(1))
        if bar % 8 == 7:
            s.add(fx, b, riser(4 * s.beat, 0.8))
    theme = 'G4:3 Eb4:1 C5:4 Bb4:3 G4:1 F4:4 Ab4:3 F4:1 Eb4:2 C5:2 G4:2 Eb4:1 D4:1 B3:2 D4:2'
    melody(s, horns, 32, theme, lambda m, d: brass(m, d, 0.9), 0.9, -12)
    melody(s, horns, 32, theme, lambda m, d: brass(m, d, 0.8), 0.6)
    melody(s, choirs, 64, theme, choir, 0.9)
    melody(s, horns, 64, 'C3:4 C3:4 Bb2:4 D3:4 C3:4 Ab2:4 C3:4 B2:4', lambda m, d: brass(m, d, 0.8), 0.7)
    melody(s, horns, 96, theme, lambda m, d: brass(m, d, 1), 0.85)
    melody(s, choirs, 96, theme, choir, 0.75, 12)
    calm = finish(s, 'calm', {'pads': (0.95, 0.4, 0, 0), 'pulse': (1.4, 0.3, 0.2, 0), 'low': (0.85, 0.05, 0, 0), 'stars': (0.65, 0.5, 0.5, 0)}, 0.55, 3.4, 4000, 0.75)
    drive = finish(s, 'drive', {'drums': (1.0, 0.34, 0, 0), 'kick': (0.85, 0.05, 0, 0), 'bass': (0.8, 0.03, 0, 0.45), 'ost': (0.8, 0.32, 0.12, 0.2), 'brass': (0.75, 0.45, 0, 0), 'choir': (0.8, 0.55, 0, 0), 'fx': (0.85, 0.4, 0, 0)}, 0.55, 3.0, 4200, 0.75)
    return s, {'calm': calm, 'drive': drive}


def glide(m, dur, release=0.18):
    n = int((dur + release) * SR)
    x = stack(hz(m), n, 3, 9, 0.6, vibrato=0.004)
    t = np.arange(n) / SR
    y = filt(x, 1500) * 0.6 + filt(x, 4200) * (0.35 + 0.5 * np.exp(-t / 0.16))
    return y * env(n, 0.008, max(0.03, dur - 0.01), release) * 0.3


def race():
    s = Song(150, 48)
    chords = ['Em', 'C', 'G', 'D', 'Em', 'C', 'Am', 'B'] * 6
    pads, arp, drums, kicks, basses, lead, fx = (s.bus('main', n) for n in ['pads', 'arp', 'drums', 'kick', 'bass', 'lead', 'fx'])
    for bar, c in enumerate(chords):
        b = bar * 4
        section = bar // 8
        quiet = section == 3
        for m in tones(c, 52):
            s.add(pads, b, pad(m, 4 * s.beat, 1.25 if not quiet else 0.9, 0.12, 0.4), 0.85)
        notes = tones(c, 64) + tones(c, 76)
        for i in range(16):
            k = [0, 2, 1, 3, 2, 4, 3, 5][i % 8]
            s.add(arp, b + i * 0.25, spic(notes[k], 0.1, 0.85 if i % 4 == 0 else 0.45), 0.55 if section else 0.4, 0.5 * np.sin(i * 1.3))
        for k in range(4):
            s.kicks.append(b + k)
            if not quiet or bar % 8 >= 6:
                s.add(kicks, b + k, kick(1.0))
        for i in range(16):
            if i % 4 == 0 or (quiet and i % 2):
                continue
            s.add(basses, b + i * 0.25, bass(root(c, 28) + (12 if i % 8 == 6 else 0), 0.2 * s.beat, 0.8 if i % 4 == 2 else 0.4), 0.9)
        if section and not quiet:
            for k in (1, 3):
                s.add(drums, b + k, snare(0.95))
        if not quiet:
            for i in range(16):
                s.add(drums, b + i * 0.25, hat(0.06 if i % 4 == 2 else 0.018, 1.0 if i % 4 == 2 else 0.4, i % 4), 0.8, 0.2 * (-1) ** i)
        if bar % 8 == 0:
            s.add(fx, b, crash(0.9))
        if bar % 8 == 7:
            s.add(fx, b, riser(4 * s.beat, 0.8))
            for i in range(8):
                s.add(drums, b + 2 + i * 0.25, snare(0.3 + 0.08 * i), 0.8)
    hook = 'E5:0.5 -:0.5 G5:0.5 B5:1 A5:0.5 G5:1 E5:0.5 -:0.5 G5:0.5 C6:1 B5:0.5 G5:1 D5:0.5 -:0.5 G5:0.5 B5:1 A5:0.5 G5:1 F#5:1.5 A5:1.5 D5:1 E5:0.5 -:0.5 G5:0.5 B5:1 A5:0.5 G5:1 E5:1 G5:1 C6:1 B5:1 A5:1.5 C6:1.5 A5:1 F#5:2 Eb5:2'
    long_ = 'B4:3 G4:1 C5:3 G4:1 D5:3 B4:1 A4:4 B4:2 E5:2 G5:3 E5:1 E5:2 C5:2 Eb5:4'
    melody(s, lead, 32, hook, glide, 0.9, -12)
    melody(s, lead, 64, hook, glide, 0.9, -12)
    melody(s, lead, 64, long_, strings, 0.8)
    melody(s, lead, 96, long_, strings, 0.9)
    melody(s, lead, 128, hook, glide, 0.9, -12)
    melody(s, lead, 128, long_, strings, 0.7, 12)
    melody(s, lead, 160, hook, glide, 0.85, -12)
    melody(s, lead, 160, long_, strings, 0.8)
    main = finish(s, 'main', {'pads': (0.8, 0.25, 0, 0.6), 'arp': (0.7, 0.25, 0.35, 0.3), 'drums': (0.8, 0.14, 0, 0), 'kick': (1.0, 0.02, 0, 0), 'bass': (0.9, 0.02, 0, 0.4), 'lead': (0.72, 0.3, 0.3, 0.2), 'fx': (0.7, 0.3, 0, 0)}, 0.4, 1.8, 4600, 0.75)
    return s, {'main': main}


SONGS = {'menu': (menu, 0.115), 'battle': (battle, 0.16), 'fleet': (fleet, 0.16), 'race': (race, 0.16)}

for name, (make, goal) in SONGS.items():
    if ONLY and name not in ONLY:
        continue
    _, stems = make()
    stems = {key: tilt(x) for key, x in stems.items()}
    k = goal / level(sum(stems.values()))
    for stem, x in stems.items():
        write(name if stem == 'main' else f'{name}-{stem}', limit(np.tanh(x * k * 1.05)))
