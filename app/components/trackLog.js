import { game } from './game.js';

const POINTS = 72;
const STEP = 0.18;
const logs = new Map();

function logOf(body) {
  let log = logs.get(body);
  if (!log) {
    log = { data: new Float32Array(POINTS * 3), head: -1, count: 0, at: -10 };
    logs.set(body, log);
  }
  return log;
}

export function clearTracks() {
  logs.clear();
}

export function recordTrack(body, gone) {
  const log = logOf(body);
  const t = game.time;
  if (gone || t < log.at) {
    log.count = 0;
    log.at = t;
    return;
  }
  if (t - log.at < STEP) return;
  log.at = t;
  const d = log.data;
  if (log.count) {
    const i = log.head * 3;
    const jump = Math.abs(d[i] - body.position.x) + Math.abs(d[i + 1] - body.position.y) + Math.abs(d[i + 2] - body.position.z);
    if (jump > 700) log.count = 0;
  }
  log.head = (log.head + 1) % POINTS;
  log.count = Math.min(POINTS, log.count + 1);
  const k = log.head * 3;
  d[k] = body.position.x;
  d[k + 1] = body.position.y;
  d[k + 2] = body.position.z;
}

export function followTrack(body, from, ahead, out) {
  const log = logs.get(body);
  if (!log || log.count < 4) return Infinity;
  const d = log.data;
  let best = Infinity;
  let at = 0;
  for (let n = 0; n < log.count; n++) {
    const i = ((log.head - n + POINTS) % POINTS) * 3;
    const dx = d[i] - from.x;
    const dy = d[i + 1] - from.y;
    const dz = d[i + 2] - from.z;
    const q = dx * dx + dy * dy * 1.6 + dz * dz;
    if (q < best) {
      best = q;
      at = n;
    }
  }
  let left = ahead;
  let n = at;
  let i = ((log.head - n + POINTS) % POINTS) * 3;
  while (n > 0 && left > 0) {
    n -= 1;
    const j = ((log.head - n + POINTS) % POINTS) * 3;
    left -= Math.hypot(d[j] - d[i], d[j + 1] - d[i + 1], d[j + 2] - d[i + 2]);
    i = j;
  }
  if (n === 0) out.copy(body.position);
  else out.set(d[i], d[i + 1], d[i + 2]);
  return Math.sqrt(best);
}
