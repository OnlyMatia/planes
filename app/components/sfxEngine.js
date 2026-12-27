import { audio, camDir, camPos, camRight, camVelocity, clamp01, live, Loop, pick, play, smooth, SOUND_SPEED, vary } from './sfxCore.js';

const NONE = {};
const PLAIN = { depth: 1, whine: 1, strain: 1, stage: 0 };
const voices = {};
const state = { kind: 'jet', active: false, at: -1, spool: 0.3, push: 0, load: 0, slip: 0, creakAt: 0, lit: false, unlitAt: -10 };
export const stress = { gLoad: 1, at: -10 };

const LAYERS = {
  roar: { filters: [{ type: 'lowpass', frequency: 900, q: 0.5 }, { type: 'peaking', frequency: 180, q: 0.8, gain: 5 }] },
  rumble: {},
  tear: { filters: [{ type: 'lowpass', frequency: 9000, q: 0.5 }] },
  turbine: { filters: [{ type: 'lowpass', frequency: 5000, q: 0.5 }] },
  wind: { filters: [{ type: 'bandpass', frequency: 900, q: 0.35 }] },
  buffet: {},
  rotor: { filters: [{ type: 'lowpass', frequency: 1800, q: 0.6 }] },
  rotorB: { name: 'rotor', filters: [{ type: 'lowpass', frequency: 1800, q: 0.6 }] },
  reactor: { filters: [{ type: 'lowpass', frequency: 700, q: 0.7 }] },
  reactorB: { name: 'reactor', filters: [{ type: 'lowpass', frequency: 500, q: 0.7 }] },
  plasma: { filters: [{ type: 'lowpass', frequency: 3000, q: 0.6 }] },
  wingbeat: { filters: [{ type: 'lowpass', frequency: 1500, q: 0.6 }] },
};

function layer(name, gain, rate, tone, tau) {
  let voice = voices[name];
  if (!voice) {
    if (gain < 0.0006) return;
    voice = voices[name] = new Loop(LAYERS[name].name || name, { filters: LAYERS[name].filters });
  }
  voice.set(gain, rate, tone, tau);
}

function quiet(names, tau = 0.25) {
  for (const name of names) if (voices[name]) voices[name].set(0, voices[name].rate, 0, tau);
}

const ALL = Object.keys(LAYERS);
const JET_ONLY = ['wingbeat', 'rotor', 'rotorB'];
const ROTOR_ONLY = ['wingbeat', 'reactor', 'reactorB', 'plasma'];
const SPACE_ONLY = ['wingbeat', 'rotor', 'rotorB', 'turbine'];
const WINGS_ONLY = ['rotor', 'rotorB', 'reactor', 'reactorB', 'plasma', 'rumble'];

function jet(n, speed, push, load, c, ion) {
  const depth = c.depth;
  const pitch = 1.08 - 0.09 * (depth - 1) * 1.6;
  layer('roar', (0.4 + 0.3 * n + 0.14 * push) * (1 - 0.35 * ion), (0.68 + 0.32 * n - 0.05 * load) * pitch, 420 + 2300 * n * n + 5200 * push + 900 * load);
  const roar = voices.roar;
  if (roar && roar.nodes && roar.src) roar.nodes[1].frequency.setTargetAtTime((95 + 150 * n + 95 * push - 30 * load) * pitch, audio.ctx.currentTime, 0.2);
  layer('rumble', (0.26 + 0.2 * n + 0.24 * push) * depth * (1 - 0.4 * ion), 0.74 + 0.3 * n + 0.1 * push);
  layer('tear', (push * push * 0.62 + 0.05 * n * n + 0.13 * load) * (1 - 0.55 * ion), (0.86 + 0.16 * push - 0.07 * load) * pitch, 1800 + 9000 * push + 2500 * n);
  layer('turbine', (0.07 + 0.075 * n - 0.03 * push) * c.whine * (1 - 0.3 * ion), (0.44 + 0.5 * n - 0.045 * load) * (1 + 0.18 * ion), 3000 + 4200 * n);
  layer('reactor', 0.5 * ion * (0.6 + 0.7 * push), 0.95 + 0.4 * n + 0.2 * push, 500 + 900 * push);
  layer('plasma', ion * (0.2 + 0.16 * n + 0.72 * push * push), (0.72 + 0.34 * n + 0.22 * push - 0.05 * load) * (1 + 0.1 * (c.whine - 1)), 1500 + 2600 * n + 6000 * push);
}

function rotorcraft(n, speed, push, load, c) {
  const slap = clamp01(0.25 + load * 0.9 + push * 0.25 + Math.max(0, speed - 0.6) * 0.5);
  const turn = 0.93 + 0.07 * n + 0.05 * push - 0.03 * load;
  layer('rotor', (0.42 + 0.34 * slap) * (0.8 + 0.2 * c.depth), turn, 900 + 5200 * slap * slap);
  layer('rotorB', 0.34 + 0.26 * slap, turn * 1.0157, 700 + 4200 * slap * slap);
  layer('turbine', (0.1 + 0.05 * n) * c.whine, 0.95 + 0.14 * n, 6500);
  layer('roar', 0.15 + 0.16 * n + 0.18 * push, 1.05 + 0.2 * push, 600 + 1500 * n + 2600 * push);
  layer('rumble', (0.16 + 0.1 * n) * c.depth, 1);
  layer('tear', push * push * 0.3, 1.08, 6500);
}

function spacecraft(n, speed, push, load, c) {
  layer('reactor', (0.62 + 0.24 * push) * c.depth, 0.86 + 0.26 * n + 0.18 * push, 420 + 500 * n + 1500 * push + 500 * load);
  layer('reactorB', 0.36 + 0.1 * push, (0.86 + 0.26 * n + 0.18 * push) * 1.496, 380 + 600 * n + 900 * push);
  layer('plasma', (0.14 + 0.14 * n + 0.6 * push * push + 0.14 * load) * c.whine, 0.62 + 0.36 * n + 0.3 * push - 0.06 * load, 900 + 2400 * n + 6000 * push);
  layer('rumble', 0.16 + 0.2 * push, 0.8 + 0.2 * n);
  layer('roar', 0.08 + 0.1 * n, 0.6 + 0.2 * n, 380 + 500 * n);
  layer('tear', push * push * 0.2, 0.7, 2600);
}

function ornithopter(n, speed, push, load, c) {
  layer('wingbeat', (0.8 + 0.3 * push + 0.2 * load) * (0.8 + 0.2 * c.depth), 0.86 + speed * 0.32 + push * 0.7, 800 + speed * 900 + push * 1800 + load * 900, 0.18);
  layer('turbine', 0.028 * c.whine, 0.4 + 0.12 * n + 0.1 * push, 2600);
  layer('roar', 0.06 + 0.05 * n + 0.06 * push, 0.8, 500 + 700 * n);
  layer('tear', 0, 1);
}

export function updateEngine(speedRatio = 0, boost = 0, active = false, kind = 'jet', character = null) {
  if (!live()) return;
  const t = audio.ctx.currentTime;
  const known = kind === 'rotor' || kind === 'wings' || kind === 'space' ? kind : 'jet';
  if (!active) {
    if (state.active) quiet(ALL, 0.09);
    state.active = false;
    state.push = 0;
    state.lit = false;
    return;
  }
  const since = t - state.at;
  if (state.active && since >= 0 && since < 0.045) return;
  const dt = Math.min(0.2, Math.max(0, since));
  if (!state.active || known !== state.kind) {
    state.spool = 0.25;
    state.creakAt = t + 4;
  }
  state.active = true;
  state.kind = known;
  state.at = t;
  const c = character || PLAIN;
  const depth = Math.min(1.7, Math.max(0.5, c.depth ?? 1));
  const whine = Math.min(2.2, Math.max(0, c.whine ?? 1));
  const strain = Math.min(2, Math.max(0, c.strain ?? 1));
  const stage = c.stage || 0;
  const speed = Math.min(1.5, Math.max(0, Number(speedRatio) || 0));
  const want = clamp01(Number(boost) || 0);
  state.push += (want - state.push) * (1 - Math.exp(-dt / (want > state.push ? 0.11 : 0.22)));
  const goal = 0.22 + 0.82 * Math.min(1.15, speed) + 0.16 * want;
  state.spool += (goal - state.spool) * (1 - Math.exp(-dt / (goal > state.spool ? 0.75 : 1.2)));
  const g = c.load ?? (t - stress.at < 0.6 ? stress.gLoad : 1);
  const load = clamp01(clamp01((Math.abs(g) - 2.6) / 5) * strain);
  state.load += (load - state.load) * (1 - Math.exp(-dt / 0.14));
  const n = state.spool;
  const push = state.push;
  tuned.depth = depth;
  tuned.whine = whine;
  const ion = known !== 'jet' ? 0 : stage >= 3 ? 1 : stage === 2 ? 0.6 : 0;
  if (known === 'rotor') {
    rotorcraft(n, speed, push, state.load, tuned);
    quiet(ROTOR_ONLY);
  } else if (known === 'space') {
    spacecraft(n, speed, push, state.load, tuned);
    quiet(SPACE_ONLY);
  } else if (known === 'wings') {
    ornithopter(n, speed, push, state.load, tuned);
    quiet(WINGS_ONLY);
  } else {
    jet(n, speed, push, state.load, tuned, ion);
    quiet(JET_ONLY);
  }
  const air = known === 'space' ? 0.45 : 1;
  layer('wind', (0.05 * speed + 0.4 * speed * speed + 0.24 * state.load * Math.min(1, speed * 1.6)) * air, 0.8 + 0.3 * speed + 0.14 * state.load, 520 + 1500 * speed + 700 * state.load);
  layer('buffet', smooth((state.load - 0.3) / 0.7) * 0.62 * Math.min(1, speed * 2), 0.9 + 0.3 * speed);
  if (want > 0.45 && !state.lit) {
    state.lit = true;
    if (t - state.unlitAt > 0.8 && known !== 'wings') play('ignite', null, { gain: known === 'space' || ion ? 0.5 : 0.62, rate: vary(0.06) * (ion ? 1.25 : 1), bus: 'own', priority: 2 });
  } else if (want < 0.15 && state.lit) {
    state.lit = false;
    state.unlitAt = t;
  }
  if (state.load > 0.45 && t > state.creakAt && known !== 'space') {
    state.creakAt = t + 1.1 + Math.random() * 4.2 * (1.3 - state.load);
    play(pick('creak', 2), null, { gain: (0.05 + 0.14 * state.load) * vary(0.3), rate: vary(0.22), bus: 'own', priority: 1, tone: 2600 });
  }
}

const tuned = { depth: 1, whine: 1 };

const profiles = new Map();

export function engineCharacter(cls) {
  if (!cls) return PLAIN;
  let found = profiles.get(cls);
  if (found) return found;
  let h = 7;
  for (const ch of String(cls.id || '')) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0;
  const a = (h % 101) / 100;
  const b = ((h >>> 8) % 101) / 100;
  const size = Math.min(1.4, Math.max(0.7, (cls.hitRadius || 8) / 8));
  found = { depth: 0.72 + 0.3 * size + 0.24 * a, whine: 0.65 + 0.8 * b, strain: 0.85 + 0.35 * a, stage: 0, kind: cls.flapping ? 'wings' : cls.rotor ? 'rotor' : cls.group === 'space' ? 'space' : 'jet', ...(cls.sound || NONE) };
  profiles.set(cls, found);
  return found;
}

const SLOTS = 4;
const TRACK = 40;
const MIXES = {
  jet: { a: 'tear', b: 'turbine' },
  rotor: { a: 'rotor', b: 'turbine' },
  space: { a: 'reactor', b: 'plasma' },
  wings: { a: 'tear', b: 'turbine' },
  missile: { a: 'tear', b: 'plasma' },
};
const slots = Array.from({ length: SLOTS }, () => ({ body: null, kind: null, near: 0, a: null, b: null, sets: {}, head: 0, count: 0, log: new Float32Array(TRACK * 8), detune: 1 }));
const picked = new Array(SLOTS).fill(null);
const ranks = new Float64Array(SLOTS);
const traffic = { at: -1, close: 0 };

export function trafficActive() {
  return live() && audio.ctx.currentTime - traffic.at < 0.5;
}

function bodyKind(body) {
  if (body.seeker) return 'missile';
  if (MIXES[body.kind]) return body.kind;
  const cls = body.cls;
  return cls ? engineCharacter(cls).kind : 'jet';
}

function choose(list) {
  for (const body of list) {
    if (!body || !body.position || body.alive === false || body.active === false || (body.seeker && body.owner === -1)) continue;
    let d = body.position.distanceTo(camPos);
    if (d > 1800) continue;
    for (const s of slots) if (s.body === body) d *= 0.8;
    if (body.seeker) d *= 0.7;
    for (let k = 0; k < SLOTS; k++) {
      if (d >= ranks[k]) continue;
      for (let j = SLOTS - 1; j > k; j--) {
        ranks[j] = ranks[j - 1];
        picked[j] = picked[j - 1];
      }
      ranks[k] = d;
      picked[k] = body;
      break;
    }
  }
}

function assign() {
  for (const s of slots) {
    const k = s.body ? picked.indexOf(s.body) : -1;
    if (k >= 0) picked[k] = null;
    else s.body = null;
  }
  for (const body of picked) {
    if (!body) continue;
    const s = slots.find((x) => !x.body);
    s.body = body;
    s.head = 0;
    s.count = 0;
    s.detune = vary(0.09);
    const kind = bodyKind(body);
    if (kind === s.kind) continue;
    if (s.a) {
      s.a.set(0, s.a.rate, 0, 0.05);
      s.b.set(0, s.b.rate, 0, 0.05);
    }
    s.kind = kind;
    if (!s.sets[kind]) {
      const filters = [{ type: 'lowpass', frequency: 1200, q: 0.5 }];
      const mix = MIXES[kind];
      s.sets[kind] = { a: new Loop(mix.a, { bus: 'world', filters, pan: true, wet: 0.16 }), b: new Loop(mix.b, { bus: 'world', filters, pan: true }) };
    }
    s.a = s.sets[kind].a;
    s.b = s.sets[kind].b;
  }
}

function record(s, t) {
  const { position: p, velocity: v } = s.body;
  const o = s.head * 8;
  s.log[o] = t % 4096;
  s.log[o + 1] = p.x;
  s.log[o + 2] = p.y;
  s.log[o + 3] = p.z;
  s.log[o + 4] = v ? v.x : 0;
  s.log[o + 5] = v ? v.y : 0;
  s.log[o + 6] = v ? v.z : 0;
  s.log[o + 7] = s.kind === 'missile' ? 1 : clamp01(Number(s.body.boost) || 0);
  s.head = (s.head + 1) % TRACK;
  s.count = Math.min(TRACK, s.count + 1);
}

function heard(s, t) {
  const now = t % 4096;
  let o = 0;
  for (let k = 1; k <= s.count; k++) {
    o = ((s.head - k + TRACK) % TRACK) * 8;
    const age = now - s.log[o];
    const d = Math.hypot(s.log[o + 1] - camPos.x, s.log[o + 2] - camPos.y, s.log[o + 3] - camPos.z);
    if (age < 0 || age * SOUND_SPEED >= d) break;
  }
  return o;
}

function silent(s) {
  if (!s.a) return;
  s.a.set(0, s.a.rate, 0, 0.12);
  s.b.set(0, s.b.rate, 0, 0.12);
}

export function updateTraffic(list, dt = 0.016, more = null) {
  if (!live()) return;
  const t = audio.ctx.currentTime;
  if ((!list?.length && !more?.length) || dt <= 0) {
    if (traffic.at > 0) for (const s of slots) silent(s);
    traffic.at = -1;
    room(0, t);
    return;
  }
  if (t - traffic.at < 0.028 && t >= traffic.at) return;
  traffic.at = t;
  picked.fill(null);
  ranks.fill(Infinity);
  if (list) choose(list);
  if (more) choose(more);
  assign();
  let close = 0;
  for (const s of slots) {
    if (!s.body) {
      silent(s);
      continue;
    }
    record(s, t);
    const o = heard(s, t);
    const { log } = s;
    const x = log[o + 1] - camPos.x;
    const y = log[o + 2] - camPos.y;
    const z = log[o + 3] - camPos.z;
    const d = Math.max(4, Math.hypot(x, y, z));
    const vx = log[o + 4];
    const vy = log[o + 5];
    const vz = log[o + 6];
    const push = log[o + 7];
    const speed = Math.hypot(vx, vy, vz);
    const toward = -(vx * x + vy * y + vz * z) / d;
    const fleeing = -(camVelocity.x * x + camVelocity.y * y + camVelocity.z * z) / d;
    const shift = Math.min(1.9, Math.max(0.5, (SOUND_SPEED - fleeing) / Math.max(SOUND_SPEED * 0.42, SOUND_SPEED - toward)));
    const nose = speed > 1 ? toward / speed : 0;
    const behind = Math.exp(-(((nose + 0.62) / 0.55) ** 2));
    const ahead = Math.exp(-(((nose - 0.62) / 0.6) ** 2));
    const reach = s.kind === 'missile' ? 26 : s.kind === 'jet' ? 38 : 46;
    const near = (reach / Math.max(reach, d)) ** 1.06 * smooth((1800 - d) / 500);
    const air = 260 + 15000 * Math.exp(-d / 330) * (0.3 + 0.7 * behind + 0.2 * ahead);
    const pan = Math.max(-0.92, Math.min(0.92, ((camRight.x * x + camRight.y * y + camRight.z * z) / d) * (d / (d + 14))));
    const front = (camDir.x * x + camDir.y * y + camDir.z * z) / d;
    const tone = air * (front < 0 ? 1 + front * 0.35 : 1);
    if (s.kind === 'jet' || s.kind === 'missile' || s.kind === 'wings') {
      const missile = s.kind === 'missile';
      s.a.set(near * (missile ? 0.95 : 0.24 + 0.95 * behind + 0.3 * push), shift * s.detune * (missile ? 1.45 : 0.92 + 0.12 * push), tone, 0.045);
      s.b.set(near * (missile ? 0.3 : 0.12 + 0.5 * ahead), shift * s.detune * (missile ? 1.5 : 0.86), tone * 1.3, 0.045);
    } else {
      s.a.set(near * (0.95 + 0.25 * push), Math.min(1.35, Math.max(0.75, shift)) * s.detune, tone, 0.045);
      s.b.set(near * (s.kind === 'space' ? 0.45 + 0.4 * push : 0.22), shift * s.detune, tone * 1.2, 0.045);
    }
    s.a.steer(pan);
    s.b.steer(pan);
    close = Math.max(close, smooth((150 - d) / 120) * (0.4 + 0.6 * behind) * Math.min(1, speed / 90));
  }
  room(close, t);
}

function room(close, t) {
  if (Math.abs(close - traffic.close) < 0.04 && (close || !traffic.close)) return;
  traffic.close = close;
  audio.room.gain.setTargetAtTime(1 - 0.45 * close, t, close > traffic.close ? 0.05 : 0.18);
}
