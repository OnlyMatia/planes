import { isJamming } from './arsenal.js';
import { game, isDisabled } from './game.js';
import { relief, RELIEF_CELL, RELIEF_GRID } from './mapRelief.js';
import { dartPath, drawObjective, headingOf, jetPath, TONES, trackedBody } from './mapSymbols.js';
import { lock, missiles } from './missiles.js';

const PERIOD = 40;
const UNDER = 224;
const HALF = UNDER / 2;
const MASK = RELIEF_GRID - 1;
const RANGE_SKY = 4000;
const RANGE_SPACE = 13000;
const HIGHER = 250;
const FONT = "600 11px Bahnschrift, 'DIN Alternate', 'Roboto Condensed', 'Liberation Sans Narrow', 'Arial Narrow', sans-serif";
const TAU = Math.PI * 2;

const state = { at: 0, heading: 0, cu: NaN, cv: NaN, band: NaN, size: 0, noisy: false };
const spot = { x: 0, y: 0, d: 0 };
let under = null;
let underCtx = null;
let image = null;
let noise = null;

function paintUnder(cu, cv, altitude) {
  if (!under) {
    under = document.createElement('canvas');
    under.width = UNDER;
    under.height = UNDER;
    underCtx = under.getContext('2d');
    image = underCtx.createImageData(UNDER, UNDER);
  }
  const { height, shade, cover } = relief;
  const data = image.data;
  for (let j = 0, o = 0; j < UNDER; j++) {
    const row = ((cv - HALF + j) & MASK) * RELIEF_GRID;
    for (let i = 0; i < UNDER; i++, o += 4) {
      const k = row + ((cu - HALF + i) & MASK);
      const light = shade[k] / 150;
      const over = height[k] - altitude;
      let r = 40;
      let g = 62;
      let b = 68;
      if (cover[k] === 1) {
        r = 34;
        g = 84;
        b = 118;
      } else if (over > -350) {
        const t = over > 0 ? 1 : 1 + over / 350;
        r += 92 * t;
        g += 20 * t;
        b -= 16 * t;
      }
      data[o] = r * light;
      data[o + 1] = g * light;
      data[o + 2] = b * light;
      data[o + 3] = 255;
    }
  }
  underCtx.putImageData(image, 0, 0);
}

function makeNoise() {
  noise = document.createElement('canvas');
  noise.width = 96;
  noise.height = 96;
  const ctx = noise.getContext('2d');
  const img = ctx.createImageData(96, 96);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() ** 2 * 230;
    img.data[i] = v * 0.86;
    img.data[i + 1] = v * 0.96;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

function place(x, z, centre, scale) {
  const p = game.player.position;
  const du = p.x - x;
  const dv = p.z - z;
  const c = Math.cos(state.heading);
  const s = Math.sin(state.heading);
  spot.x = centre + (du * c + dv * s) * scale;
  spot.y = centre + (dv * c - du * s) * scale;
  spot.d = Math.sqrt(du * du + dv * dv) * scale;
  return spot;
}

function toRim(centre, rim) {
  const k = rim / Math.max(spot.d, 1e-3);
  spot.x = centre + (spot.x - centre) * k;
  spot.y = centre + (spot.y - centre) * k;
}

function diamond(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r, y);
  ctx.closePath();
}

function chevron(ctx, x, y, up) {
  const s = up ? -1 : 1;
  ctx.beginPath();
  ctx.moveTo(x - 3, y + s * 7.5);
  ctx.lineTo(x, y + s * 10.5);
  ctx.lineTo(x + 3, y + s * 7.5);
  ctx.stroke();
}

function drawContact(ctx, e, centre, radius, scale, dpr) {
  const p = game.player;
  const heavy = e.role === 'heavy';
  const color = e.team === p.team ? TONES.ally : TONES.hostile;
  place(e.position.x, e.position.z, centre, scale);
  const inside = spot.d < radius - 5;
  if (!inside && !heavy) return;
  if (!inside) toRim(centre, radius - 4);
  if (isJamming(e)) {
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = color;
    for (let i = 0; i < 3; i++) ctx.fillRect(spot.x + (Math.random() - 0.5) * 22, spot.y + (Math.random() - 0.5) * 22, 2, 2);
    ctx.globalAlpha = 1;
    return;
  }
  const { x, y } = spot;
  const angle = headingOf(e) - state.heading;
  const size = (heavy ? 0.78 : 0.92) * dpr;
  const c = Math.cos(angle) * size;
  const s = Math.sin(angle) * size;
  ctx.fillStyle = color;
  ctx.setTransform(c, s, -s, c, x * dpr, y * dpr);
  const shape = heavy ? jetPath('bomber') : dartPath();
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = 'rgba(9,15,21,0.7)';
  ctx.stroke(shape);
  ctx.fill(shape);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const rise = e.position.y - p.position.y;
  if (Math.abs(rise) > HIGHER && inside) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    chevron(ctx, x, y, rise > 0);
  }
  if (e === lock.target) {
    ctx.strokeStyle = lock.locked ? '#ff5438' : '#ffcd6e';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(x - 8, y - 8, 16, 16);
  }
}

function drawObjectives(ctx, centre, radius, scale) {
  let nearest = null;
  let best = Infinity;
  const bombing = game.mission && game.mission.phase === 'bomb';
  for (const o of game.objectives) {
    if (!o.alive) continue;
    place(o.position.x, o.position.z, centre, scale);
    if (spot.d < radius - 4) {
      ctx.fillStyle = o.kind === 'bunker' && bombing ? TONES.tracked : TONES.objective;
      drawObjective(ctx, o, spot.x, spot.y, o.kind === 'bunker' ? 4 : 2.8);
      ctx.fill();
      best = -1;
    } else if (o.required && spot.d < best && (!bombing || o.kind === 'bunker')) {
      best = spot.d;
      nearest = o;
    }
  }
  if (!nearest || best < 0) return;
  place(nearest.position.x, nearest.position.z, centre, scale);
  toRim(centre, radius - 1);
  ctx.fillStyle = TONES.objective;
  drawObjective(ctx, nearest, spot.x, spot.y, 4.2);
  ctx.fill();
}

function drawShips(ctx, centre, scale) {
  for (const c of game.capitals) {
    if (c.destroyed) continue;
    ctx.fillStyle = c.team === game.player.team ? 'rgba(92,196,255,0.55)' : 'rgba(255,90,72,0.55)';
    for (const box of c.colliders) {
      ctx.beginPath();
      place(box.min.x, box.min.z, centre, scale);
      ctx.moveTo(spot.x, spot.y);
      place(box.max.x, box.min.z, centre, scale);
      ctx.lineTo(spot.x, spot.y);
      place(box.max.x, box.max.z, centre, scale);
      ctx.lineTo(spot.x, spot.y);
      place(box.min.x, box.max.z, centre, scale);
      ctx.lineTo(spot.x, spot.y);
      ctx.fill();
    }
  }
}

function drawMissiles(ctx, centre, radius, scale, now) {
  if (now % 220 > 140) return;
  const p = game.player;
  ctx.fillStyle = '#ffb36b';
  ctx.strokeStyle = '#ff5438';
  ctx.lineWidth = 1.6;
  for (const m of missiles) {
    if (!m.active || m.target !== p) continue;
    place(m.position.x - m.velocity.x * 0.9, m.position.z - m.velocity.z * 0.9, centre, scale);
    const tx = spot.x;
    const ty = spot.y;
    place(m.position.x, m.position.z, centre, scale);
    if (spot.d > radius - 3) toRim(centre, radius - 3);
    else {
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(spot.x, spot.y);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(spot.x, spot.y, 2.8, 0, TAU);
    ctx.fill();
  }
}

function drawNoise(ctx, centre, radius) {
  if (!noise) makeNoise();
  ctx.save();
  ctx.beginPath();
  ctx.arc(centre, centre, radius, 0, TAU);
  ctx.clip();
  ctx.globalAlpha = 0.55 + Math.random() * 0.25;
  const w = radius * 2;
  const ox = Math.random() * 32;
  const oy = Math.random() * 32;
  ctx.drawImage(noise, ox, oy, 64, 64, centre - radius, centre - radius, w, w);
  ctx.globalAlpha = 0.8;
  ctx.fillStyle = '#0a131c';
  ctx.fillRect(centre - radius, centre - radius + Math.random() * w, w, 4 + Math.random() * 12);
  ctx.globalAlpha = 1;
  ctx.fillStyle = 'rgba(10,19,28,0.82)';
  ctx.fillRect(centre - 34, centre - 10, 68, 20);
  ctx.restore();
  ctx.fillStyle = '#ffd9d2';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('No signal', centre, centre + 0.5);
}

export function drawRadar(canvas, now, force = false) {
  const css = canvas.radarSize || 0;
  if (!css || (!force && now - state.at < PERIOD && now >= state.at && css === state.size)) return false;
  state.at = now;
  state.size = css;
  const p = game.player;
  const space = game.mode === 'fleet';
  const ctx = canvas.radarCtx || (canvas.radarCtx = canvas.getContext('2d'));
  const dpr = canvas.width / css;
  const centre = css / 2;
  const radius = centre - 7;
  const range = space ? RANGE_SPACE : RANGE_SKY;
  const scale = (radius - 2) / range;
  if (p.forward.x * p.forward.x + p.forward.z * p.forward.z > 0.02) state.heading = headingOf(p);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, css, css);
  ctx.font = FONT;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.arc(centre, centre, radius, 0, TAU);
  ctx.fillStyle = 'rgba(9,15,21,0.66)';
  ctx.fill();

  const blind = isDisabled(p);
  if (blind) drawNoise(ctx, centre, radius);
  else {
    if (!space && relief.ready) {
      const u = -p.position.x;
      const v = -p.position.z;
      const cu = Math.floor(u / RELIEF_CELL);
      const cv = Math.floor(v / RELIEF_CELL);
      const band = Math.round(p.position.y / 40) * 40;
      if (cu !== state.cu || cv !== state.cv || band !== state.band) {
        state.cu = cu;
        state.cv = cv;
        state.band = band;
        paintUnder(cu, cv, band);
      }
      ctx.save();
      ctx.clip();
      ctx.translate(centre, centre);
      ctx.rotate(-state.heading);
      ctx.scale(scale, scale);
      ctx.globalAlpha = 0.8;
      ctx.drawImage(under, (cu - HALF) * RELIEF_CELL - u, (cv - HALF) * RELIEF_CELL - v, UNDER * RELIEF_CELL, UNDER * RELIEF_CELL);
      ctx.restore();
    }
    ctx.strokeStyle = 'rgba(232,239,243,0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(centre, centre, (radius - 2) / 2, 0, TAU);
    ctx.stroke();
    if (space) drawShips(ctx, centre, scale);
    for (const e of game.enemies) if (e.alive) drawContact(ctx, e, centre, radius, scale, dpr);
    drawObjectives(ctx, centre, radius, scale);
    drawMissiles(ctx, centre, radius, scale, now);

    const tracked = trackedBody();
    if (tracked && tracked.alive) {
      place(tracked.position.x, tracked.position.z, centre, scale);
      ctx.strokeStyle = TONES.tracked;
      ctx.lineWidth = 1.8;
      if (spot.d > radius - 6) toRim(centre, radius - 1);
      ctx.beginPath();
      ctx.arc(spot.x, spot.y, 8.5, 0, TAU);
      ctx.stroke();
    }
    if (game.waypoint) {
      place(game.waypoint.x, game.waypoint.z, centre, scale);
      if (spot.d > radius - 4) toRim(centre, radius - 1);
      diamond(ctx, spot.x, spot.y, 4.6);
      ctx.fillStyle = TONES.waypoint;
      ctx.strokeStyle = '#0a131c';
      ctx.lineWidth = 1;
      ctx.fill();
      ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    ctx.setTransform(dpr, 0, 0, dpr, centre * dpr, centre * dpr);
    ctx.fill(dartPath());
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  ctx.strokeStyle = 'rgba(232,239,243,0.55)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(centre, centre, radius, 0, TAU);
  ctx.stroke();
  if (!blind) {
    const nx = centre - Math.sin(state.heading) * radius;
    const ny = centre - Math.cos(state.heading) * radius;
    ctx.beginPath();
    ctx.arc(nx, ny, 7, 0, TAU);
    ctx.fillStyle = '#e8eff3';
    ctx.fill();
    ctx.fillStyle = '#0a131c';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 0.5);
  }
  return true;
}
