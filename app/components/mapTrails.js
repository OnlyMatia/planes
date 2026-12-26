import { game } from './game.js';
import { MAX_AI } from './modes.js';

export const TRAIL_POINTS = 41;
export const TRAIL_STEP = 0.5;
const SLOTS = MAX_AI + 1;
const JUMP = 500;

const points = new Float32Array(SLOTS * TRAIL_POINTS * 2).fill(NaN);
const state = { head: 0, count: 0, at: -1 };

function put(slot, body) {
  const k = (slot * TRAIL_POINTS + state.head) * 2;
  points[k] = body && body.alive ? body.position.x : NaN;
  points[k + 1] = body && body.alive ? body.position.z : NaN;
}

export function clearTrails() {
  points.fill(NaN);
  state.head = 0;
  state.count = 0;
  state.at = -1;
}

export function recordTrails() {
  const t = game.time;
  if (t < state.at) clearTrails();
  if (state.at >= 0 && t - state.at < TRAIL_STEP) return;
  state.at = t;
  state.head = (state.head + 1) % TRAIL_POINTS;
  state.count = Math.min(TRAIL_POINTS, state.count + 1);
  put(0, game.player);
  for (let i = 0; i < MAX_AI; i++) put(i + 1, game.enemies[i]);
}

export function drawTrail(ctx, slot, body, view, bands = 4) {
  if (state.count < 2) return;
  const per = Math.ceil(state.count / bands);
  const alpha = ctx.globalAlpha;
  for (let b = 0; b < bands; b++) {
    const from = state.count - 1 - b * per;
    if (from < 0) break;
    const to = Math.max(0, from - per);
    ctx.globalAlpha = alpha * ((b + 1) / bands) * 0.85;
    ctx.beginPath();
    let open = false;
    let lx = 0;
    let lz = 0;
    for (let i = from; i >= to; i--) {
      const k = (slot * TRAIL_POINTS + ((state.head - i + TRAIL_POINTS * 2) % TRAIL_POINTS)) * 2;
      const x = points[k];
      const z = points[k + 1];
      if (x !== x) {
        open = false;
        continue;
      }
      const sx = view.cx + (-x - view.u) * view.scale;
      const sy = view.cy + (-z - view.v) * view.scale;
      if (open && Math.abs(x - lx) + Math.abs(z - lz) < JUMP) ctx.lineTo(sx, sy);
      else ctx.moveTo(sx, sy);
      open = true;
      lx = x;
      lz = z;
    }
    if (b === bands - 1 && open && body && Math.abs(body.position.x - lx) + Math.abs(body.position.z - lz) < JUMP) {
      ctx.lineTo(view.cx + (-body.position.x - view.u) * view.scale, view.cy + (-body.position.z - view.v) * view.scale);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = alpha;
}
