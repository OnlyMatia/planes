import { game } from './game.js';

export const TONES = {
  hostile: '#ff5a48',
  ally: '#5cc4ff',
  player: '#ffffff',
  tracked: '#ffd36b',
  waypoint: '#8fe0ba',
  objective: '#ff9d52',
  dead: '#8b979f',
};

const HALVES = {
  f35: [0, -10, 0.9, -7.6, 1.5, -4.4, 2.2, -2.2, 7, 2.2, 7, 3.7, 2.7, 3.9, 4.7, 7.2, 4.7, 8.4, 1.7, 7.6, 1.2, 9, 0, 9],
  f22: [0, -10.4, 1, -7.4, 1.8, -4.2, 2.4, -2.8, 7.1, 1.7, 7.1, 3.2, 3.3, 4.8, 5.1, 7.6, 5.1, 8.8, 2.2, 8.2, 1.6, 9.6, 0, 9.2],
  su35: [0, -12, 0.9, -8.8, 1.3, -5.8, 2.2, -3, 7.6, 2.4, 7.6, 3.8, 2.8, 4.2, 2.8, 6.2, 5.4, 8.8, 5.4, 10, 2.5, 9.6, 1.7, 8.2, 0.8, 8.4, 0.6, 11, 0, 11],
  f15e: [0, -11.6, 0.9, -8.6, 1.4, -5.2, 2.5, -3.2, 6.9, 1.8, 7.1, 4, 2.7, 4.6, 2.7, 6.6, 5.6, 9.2, 5.6, 10.6, 2.7, 10, 0.8, 9.2, 0, 9.2],
  orni: [0, -7.6, 1, -5.8, 1.2, -3.2, 8.4, -5.4, 10.2, -4, 5.4, -0.9, 1.4, 0.6, 9, 2.6, 7.6, 4.2, 1.2, 2.8, 0.7, 10, 0, 11],
  bomber: [0, -9, 1.8, -7.6, 2.3, -3.6, 11, 4.4, 11, 6.6, 3.2, 4.6, 2.4, 8.4, 0, 9.2],
};
const DART = [0, -6, 1.2, -2, 5, 2.6, 5, 4, 1.4, 3.2, 1.4, 5, 0, 4.4];

function outline(half) {
  const path = new Path2D();
  path.moveTo(half[0], half[1]);
  for (let i = 2; i < half.length; i += 2) path.lineTo(half[i], half[i + 1]);
  for (let i = half.length - 2; i >= 0; i -= 2) if (half[i] > 0) path.lineTo(-half[i], half[i + 1]);
  path.closePath();
  return path;
}

const cache = {};

export function jetPath(id) {
  const key = HALVES[id] ? id : 'f35';
  if (!cache[key]) cache[key] = outline(HALVES[key]);
  return cache[key];
}

export function dartPath() {
  if (!cache.dart) cache.dart = outline(DART);
  return cache.dart;
}

export function headingOf(body) {
  return Math.atan2(-body.forward.x, body.forward.z);
}

const NAMES = [
  'Kestrel', 'Magpie', 'Goshawk', 'Heron', 'Raven', 'Skua', 'Petrel', 'Lanner', 'Jackdaw', 'Curlew', 'Hobby', 'Gannet',
  'Swift', 'Plover', 'Buzzard', 'Tern', 'Saker', 'Lapwing', 'Rook', 'Dunlin', 'Shearwater', 'Bittern', 'Chough', 'Wagtail',
];

export function callsign(body) {
  if (body.callsign) return body.callsign;
  return NAMES[Math.abs(body.id) % NAMES.length];
}

export function typeName(body) {
  return body.role === 'heavy' ? 'Bomber' : body.cls ? body.cls.name : 'Jet';
}

const THREAT = { sam: 5200, gun: 1950 };

function radarLost() {
  for (const o of game.objectives) if (o.kind === 'radar') return !o.alive;
  return false;
}

export function threatRange(objective) {
  const reach = objective.range ?? THREAT[objective.kind] ?? 0;
  return objective.kind === 'sam' && radarLost() ? reach * 0.5 : reach;
}

export function trackedBody() {
  if (game.tracked === null || game.tracked === undefined) return null;
  for (const e of game.enemies) if (e.id === game.tracked) return e;
  return null;
}

export function drawObjective(ctx, objective, x, y, size) {
  const s = size;
  ctx.beginPath();
  if (objective.kind === 'sam') {
    ctx.moveTo(x, y - s * 1.1);
    ctx.lineTo(x + s, y + s * 0.8);
    ctx.lineTo(x - s, y + s * 0.8);
    ctx.closePath();
  } else if (objective.kind === 'gun') {
    ctx.arc(x, y, s * 0.85, 0, Math.PI * 2);
  } else if (objective.kind === 'bunker') {
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + Math.PI / 6;
      ctx.lineTo(x + Math.cos(a) * s * 1.3, y + Math.sin(a) * s * 1.3);
    }
    ctx.closePath();
  } else if (objective.kind === 'radar') {
    ctx.moveTo(x - s, y - s * 0.6);
    ctx.quadraticCurveTo(x, y + s * 1.7, x + s, y - s * 0.6);
    ctx.closePath();
  } else {
    ctx.rect(x - s * 0.9, y - s * 0.9, s * 1.8, s * 1.8);
  }
}
