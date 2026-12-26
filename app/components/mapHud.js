import * as THREE from 'three';
import { sight } from './bombs.js';
import { env } from './environment.js';
import { game, isDisabled } from './game.js';
import { callsign, trackedBody } from './mapSymbols.js';
import { lock } from './missiles.js';
import { playBeep } from './sfx.js';
import { terrainHeight, terrainState } from './terrain.js';

export const HOSTILE = 'rgb(248,80,66)';
export const FRIEND = 'rgb(56,189,248)';
export const LABEL_ROOM = 96;
const TOP_ROOM = 86;
const TOP_HALF = 270;
const ARRIVED = 350;
const WARN_TIME = 3.5;
const WARN_STEP = 0.25;
const WARN_MARGIN = 10;
const TEXT_TIME = 12;
const ORANGE = 'rgb(255,157,82)';
const AMBER = 'rgb(255,211,107)';
const MINT = 'rgb(143,224,186)';
const WHITE = 'rgb(255,255,255)';

const v = new THREE.Vector3();
const dir = new THREE.Vector3();
const probe = new THREE.Vector3();

export const createProjection = () => ({ onScreen: false, x: 0, y: 0, sx: 0, sy: 0 });
const shared = createProjection();

export function project(point, camera, size, out = shared) {
  v.copy(point).project(camera);
  const behind = v.z > 1;
  let x = behind ? -v.x : v.x;
  let y = behind ? -v.y : v.y;
  const onScreen = !behind && Math.abs(x) < 0.95 && Math.abs(y) < 0.92;
  if (!onScreen) {
    const m = Math.max(Math.abs(x) / 0.92, y > 0 ? y / 0.84 : -y / 0.56, 0.0001);
    x /= m;
    y /= m;
  }
  out.onScreen = onScreen;
  out.x = x;
  out.y = y;
  out.sx = (x * 0.5 + 0.5) * size.width;
  out.sy = (-y * 0.5 + 0.5) * size.height;
  if (!onScreen) keepClear(out, size);
  return out;
}

function keepClear(out, size) {
  const radar = game.hud.radar ? game.hud.radar.radarSize || 0 : 0;
  const left = size.width - radar - 34;
  const low = radar + 56;
  if (out.sx > left && out.sy < low) {
    if (out.sx - left < low - out.sy) out.sx = left;
    else out.sy = low;
  }
  const k = size.width <= 900 ? 0.72 : size.width >= 1600 && size.height >= 900 ? 1.25 : 1;
  const top = (game.mission ? 116 : TOP_ROOM) * Math.max(1, k);
  if (out.sy < top && Math.abs(out.sx - size.width / 2) < TOP_HALF * Math.max(1, k)) out.sy = top;
  const edge = size.width - 290 * k;
  const roof = size.height - 40 - 172 * k;
  if (out.sx > edge && out.sy > roof) {
    if (out.sx - edge < out.sy - roof) out.sx = edge;
    else out.sy = roof;
  }
  const deck = size.height - 40 - 118 * k;
  if (out.sy > deck && (out.sx < 250 * k || Math.abs(out.sx - size.width / 2) < 230 * k)) out.sy = deck;
}

export function inset(x, width) {
  return THREE.MathUtils.clamp(x, LABEL_ROOM, Math.max(LABEL_ROOM, width - LABEL_ROOM));
}

export function kids(el) {
  if (!el.hudKids) el.hudKids = Array.from(el.children);
  return el.hudKids;
}

export function text(el, value) {
  if (el.hudText === value) return;
  el.hudText = value;
  el.textContent = value;
}

export function number(el, value) {
  if (el.hudNumber === value) return;
  el.hudNumber = value;
  el.textContent = value.toLocaleString('en-US');
}

const rounded = (distance) => (distance > 1000 ? Math.round(distance / 50) * 50 : Math.round(distance / 10) * 10);

export function metres(el, prefix, distance) {
  const d = rounded(distance);
  if (el.hudNumber === d && el.hudText === prefix) return;
  el.hudNumber = d;
  el.hudText = prefix;
  el.textContent = `${prefix}${d.toLocaleString('en-US')} m`;
}

export function fade(el, value) {
  const k = Math.round(value * 50) / 50;
  if (el.hudFade === k) return;
  el.hudFade = k;
  el.style.opacity = k;
}

export function show(el, visible) {
  fade(el, visible ? 1 : 0);
}

export function present(el, visible) {
  if (el.hudHere === visible) return;
  el.hudHere = visible;
  el.style.display = visible ? '' : 'none';
}

export function move(el, x, y) {
  const px = Math.round(x * 2) / 2;
  const py = Math.round(y * 2) / 2;
  if (el.hudX === px && el.hudY === py) return;
  el.hudX = px;
  el.hudY = py;
  el.style.transform = `translate(${px}px, ${py}px)`;
}

export function turn(el, angle) {
  const a = Math.round(angle * 50) / 50;
  if (el.hudTurn === a) return;
  el.hudTurn = a;
  el.style.transform = `translate(-50%, -50%) rotate(${a}rad)`;
}

export function fill(el, value, axis = 'X') {
  const k = Math.round(THREE.MathUtils.clamp(value, 0, 1) * 200) / 200;
  if (el.hudFill === k) return;
  el.hudFill = k;
  el.style.transform = `scale${axis}(${k})`;
}

export function paint(el, property, value) {
  const key = property === 'color' ? 'hudColor' : 'hudBack';
  if (el[key] === value) return;
  el[key] = value;
  el.style[property] = value;
}

function orbit(el, angle, reach = 17) {
  const a = Math.round(angle * 50) / 50;
  if (el.hudTurn === a) return;
  el.hudTurn = a;
  el.style.transform = `rotate(${a}rad) translate(${reach}px, 0)`;
}

function flip(el, left) {
  if (el.hudSide === left) return;
  el.hudSide = left;
  el.style.transform = left ? 'translate(calc(-100% - 20px), -50%)' : 'translate(20px, -50%)';
}

const clocks = { at: 0, slow: false };

export function tickHud(now) {
  clocks.slow = now - clocks.at >= 100 || now < clocks.at;
  if (clocks.slow) clocks.at = now;
}

function guide(el, point, camera, size, framed) {
  const parts = kids(el);
  const icon = parts[0];
  const label = parts[1];
  const arrow = parts[2];
  const proj = project(point, camera, size);
  show(el, true);
  move(el, proj.sx, proj.sy);
  show(arrow, !proj.onScreen);
  if (!proj.onScreen) orbit(arrow, Math.atan2(-proj.y * size.height, proj.x * size.width), framed ? 0 : 17);
  show(icon, proj.onScreen || !framed);
  flip(label, proj.sx > size.width * 0.5 && (!proj.onScreen || proj.sx > size.width - 200));
  return label;
}

function duration(seconds) {
  if (seconds > 599) return '10+ min';
  return seconds >= 60 ? `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}` : `${Math.round(seconds)} s`;
}

export function syncGuides(hud, camera, size) {
  const p = game.player;
  const w = game.waypoint;
  if (w && !p.dead && Math.hypot(w.x - p.position.x, w.z - p.position.z) < ARRIVED) game.waypoint = null;
  if (!game.waypoint || p.dead) show(hud.way, false);
  else {
    const label = guide(hud.way, w, camera, size, false);
    if (clocks.slow) {
      const d = rounded(w.distanceTo(p.position));
      const left = duration(d / Math.max(20, p.velocity.length()));
      if (label.hudNumber !== d || label.hudText !== left) {
        label.hudNumber = d;
        label.hudText = left;
        label.textContent = `${d.toLocaleString('en-US')} m · ${left}`;
      }
    }
  }

  const body = trackedBody();
  if (body && !body.alive) game.tracked = null;
  if (!body || !body.alive || p.dead) {
    show(hud.tracked, false);
    return;
  }
  const label = guide(hud.tracked, body.position, camera, size, true);
  if (clocks.slow) metres(label, `${callsign(body)} · `, body.position.distanceTo(p.position));
}

const KIND_PATHS = {
  gun: 'M0 -6 A6 6 0 1 1 -0.01 -6 Z',
  sam: 'M0 -7 L7 5 H-7 Z',
  radar: 'M-7 -4 H7 Q0 12 -7 -4 Z',
  bunker: 'M0 -8 L7 -4 V4 L0 8 L-7 4 V-4 Z',
  hangar: 'M-6 -6 H6 V6 H-6 Z',
  fuel: 'M-6 -6 H6 V6 H-6 Z',
};

const aimed = { index: -1 };

export function syncObjectives(hud, camera, size) {
  const p = game.player;
  const list = game.objectives;
  const bombing = !!game.mission && game.mission.phase === 'bomb';
  let focus = null;
  let best = Infinity;
  if (list.length && !p.dead) {
    for (const o of list) {
      if (!o.alive || !o.required || (bombing && o.kind !== 'bunker') || (!bombing && o.kind === 'bunker')) continue;
      const d = o.position.distanceToSquared(p.position);
      if (d < best) {
        best = d;
        focus = o;
      }
    }
  }
  let central = -1;
  let offset = 90;
  for (let i = 0; i < hud.goals.length; i++) {
    const el = hud.goals[i];
    const o = list[i];
    if (!o || !o.alive || p.dead || (o.kind === 'bunker') !== bombing) {
      show(el, false);
      continue;
    }
    const parts = kids(el);
    const icon = parts[0];
    const bar = parts[1];
    const label = parts[2];
    const arrow = parts[3];
    const proj = project(o.position, camera, size);
    const main = o === focus;
    if (!proj.onScreen && !main) {
      show(el, false);
      continue;
    }
    if (el.hudKind !== o.kind) {
      el.hudKind = o.kind;
      icon.firstElementChild.setAttribute('d', KIND_PATHS[o.kind] || KIND_PATHS.hangar);
      label.style.top = o.kind === 'bunker' ? '30px' : '12px';
    }
    const d = o.position.distanceTo(p.position);
    const away = proj.onScreen ? Math.hypot(proj.sx - size.width / 2, proj.sy - size.height / 2) : Infinity;
    if (away < offset) {
      offset = away;
      central = i;
    }
    const centred = aimed.index === i;
    fade(el, main || centred ? 1 : THREE.MathUtils.clamp(1.25 - d / 9000, 0.4, 0.85));
    move(el, proj.onScreen ? proj.sx : inset(proj.sx, size.width), proj.sy);
    paint(el, 'color', o.kind === 'bunker' ? AMBER : ORANGE);
    const hurt = proj.onScreen && o.health < 0.995 && d < 3000;
    show(bar, hurt);
    if (hurt) fill(bar.firstElementChild, o.health);
    show(label, main || centred);
    if (main || centred) {
      if (label.hudGoal !== o) {
        label.hudGoal = o;
        label.hudPrefix = `${o.name} · `;
      }
      metres(label, label.hudPrefix, d);
    }
    show(arrow, !proj.onScreen);
    if (!proj.onScreen) orbit(arrow, Math.atan2(-proj.y * size.height, proj.x * size.width));
  }
  aimed.index = central;
}

const seen = { text: '', at: 0, phase: '', jets: -1, tickets: -1, line: '', order: '' };

function missionLine(m) {
  if (m.warning) return m.text && m.text.startsWith('Return') ? m.text : m.warning;
  if (seen.phase !== m.phase || seen.at > game.time) {
    seen.phase = m.phase;
    seen.at = game.time;
    seen.order = m.phase === 'bomb' && m.text ? m.text.split(' · ', 1)[0] : '';
  }
  const fresh = game.time - seen.at < TEXT_TIME;
  if (m.phase === 'bomb' && fresh) return seen.order;
  if (m.phase !== 'done' && m.tickets !== undefined) {
    if (seen.jets !== m.jets || seen.tickets !== m.tickets) {
      seen.jets = m.jets;
      seen.tickets = m.tickets;
      seen.line = `Enemy jets ${m.jets ?? 0} · Allied reserves ${m.tickets}`;
    }
    return seen.line;
  }
  if (seen.text !== m.text) {
    seen.text = m.text;
    seen.at = game.time;
  }
  return game.time - seen.at < TEXT_TIME ? m.text || '' : '';
}

function syncBomb(hud, bomb, aim, aiming) {
  if (!bomb) return;
  const ready = !!bomb.ready;
  text(hud.bombText, ready ? (bomb.onTarget ? 'Drop now' : 'Bomb ready') : 'Loading bomb');
  paint(hud.bombText, 'color', ready && bomb.onTarget ? MINT : WHITE);
  fill(hud.bombBar, ready ? 1 : bomb.reload);
  paint(hud.bombBar, 'background', ready ? MINT : AMBER);
  if (!aiming) return;
  move(hud.bombSight, aim.sx, aim.sy);
  paint(hud.bombSight, 'color', !ready ? 'rgba(255,255,255,0.6)' : bomb.onTarget ? MINT : AMBER);
  const hot = ready && bomb.onTarget;
  if (hud.bombSight.hudHot !== hot) {
    hud.bombSight.hudHot = hot;
    hud.bombRing.setAttribute('stroke-dasharray', hot ? 'none' : '9 6');
    hud.bombRing.setAttribute('stroke-width', hot ? 3 : 2);
  }
}

export function syncMission(hud, camera, size) {
  const m = game.mission;
  present(hud.mission, !!m);
  const bomb = sight.active ? sight : null;
  present(hud.bombRow, !!bomb);
  const aim = bomb && bomb.show && bomb.impact && !game.player.dead && !isDisabled(game.player) ? project(bomb.impact, camera, size) : null;
  const aiming = !!aim && aim.onScreen;
  show(hud.bombSight, aiming);
  syncBomb(hud, bomb, aim, aiming);
  if (!m) return;

  text(hud.missionTitle, m.title || '');
  const line = missionLine(m);
  text(hud.missionText, line);
  present(hud.missionText, line !== '');
  paint(hud.missionText, 'color', m.warning ? AMBER : 'rgba(255,255,255,0.88)');
  const counting = m.phase !== 'done' && m.total > 0;
  const pips = hud.missionPips.children;
  const wanted = counting && m.total <= pips.length ? m.total : 0;
  const key = wanted * 100 + (counting ? m.left : 0);
  if (hud.missionPips.hudNumber !== key) {
    hud.missionPips.hudNumber = key;
    for (let i = 0; i < pips.length; i++) {
      pips[i].style.display = i < wanted ? '' : 'none';
      pips[i].style.opacity = i < m.total - m.left ? 0.22 : 1;
    }
  }
  const left = counting ? m.left : -1;
  const count = left < 0 ? -1 : m.phase === 'bomb' ? 1000 + m.hull : left;
  if (hud.missionLeft.hudNumber !== count) {
    hud.missionLeft.hudNumber = count;
    hud.missionLeft.textContent = left < 0 ? '' : m.phase === 'bomb' ? `${m.hull}%` : `${left} left`;
  }
}

const warn = { left: Infinity, until: 0, turn: 0, beepAt: 0 };

function timeToGround() {
  const p = game.player;
  const speed = p.velocity.length();
  if (speed < 20) return Infinity;
  probe.copy(p.position);
  dir.copy(p.velocity).divideScalar(speed);
  const rate = Math.min(1, (p.fit ? p.fit.turn : 1) * 0.55 * WARN_STEP);
  for (let t = WARN_STEP; t <= WARN_TIME; t += WARN_STEP) {
    if (!p.maneuver && !p.stalled) dir.lerp(p.aim, rate).normalize();
    probe.addScaledVector(dir, speed * WARN_STEP);
    if (probe.y < terrainHeight(probe.x, probe.z) + WARN_MARGIN) return t;
  }
  return Infinity;
}

export function groundWarning() {
  const p = game.player;
  if (p.dead || game.mode === 'fleet' || !terrainState.active) {
    warn.left = Infinity;
    warn.until = 0;
    return 0;
  }
  warn.turn = (warn.turn + 1) % 4;
  if (warn.turn === 0) {
    warn.left = timeToGround();
    if (warn.left < Infinity) warn.until = game.time + 0.45;
  }
  if (warn.until > game.time + 1) warn.until = 0;
  if (game.time >= warn.until) return 0;
  const near = 1 - Math.min(1, (warn.left === Infinity ? 2.5 : warn.left) / WARN_TIME);
  if (warn.beepAt > game.time + 1) warn.beepAt = 0;
  if (!game.paused && game.time >= warn.beepAt) {
    playBeep(620, 0.09, 0.035);
    warn.beepAt = game.time + 0.5 - near * 0.28;
  }
  return 0.35 + near * 0.65;
}

export function syncBody(hud) {
  const p = game.player;
  const g = p.gLoad ?? 1;
  if (clocks.slow) {
    const shown = Math.round(g * 10) / 10;
    if (hud.gLoad.hudNumber !== shown) {
      hud.gLoad.hudNumber = shown;
      hud.gLoad.textContent = shown.toFixed(1);
    }
    paint(hud.gLoad, 'color', g >= 8.5 ? HOSTILE : g >= 6.5 ? AMBER : WHITE);
    if (hud.ground) {
      const floor = terrainHeight(p.position.x, p.position.z);
      const clear = Math.max(0, p.position.y - floor);
      const known = floor > -1e8;
      const value = known ? Math.round(clear / (clear > 1000 ? 50 : 10)) * (clear > 1000 ? 50 : 10) : -1;
      if (hud.ground.hudNumber !== value) {
        hud.ground.hudNumber = value;
        hud.ground.textContent = known ? value.toLocaleString('en-US') : '';
      }
      paint(hud.ground, 'color', known && clear < 120 ? AMBER : WHITE);
    }
  }
  const barrier = p.fit ? p.fit.barrier || 0 : 0;
  present(hud.barrierRow, barrier > 0);
  if (barrier > 0) {
    fill(hud.barrier, p.barrier || 0);
    const since = game.time - (p.barrierAt ?? -10);
    paint(hud.barrier, 'background', since >= 0 && since < 0.18 ? WHITE : (p.barrier || 0) < 0.02 ? 'rgba(127,231,255,0.35)' : 'rgb(127,231,255)');
    text(hud.barrierText, (p.barrier || 0) < 0.02 ? 'Down' : `${Math.ceil((p.barrier || 0) * 100)}%`);
  }
}

const power = { off: false, from: 0, span: 1, bootAt: -10 };

export function syncPower(hud) {
  const p = game.player;
  const off = !p.dead && isDisabled(p);
  if (off && !power.off) {
    power.from = game.time;
    power.span = Math.max(0.1, p.empUntil - game.time);
  }
  if (!off && power.off) power.bootAt = game.time;
  if (off && p.empUntil - power.from > power.span) power.span = p.empUntil - power.from;
  power.off = off;
  const since = game.time - power.bootAt;
  const stage = off ? 'off' : !p.dead && since >= 0 && since < 0.7 ? 'boot' : '';
  if (hud.panels.hudStage !== stage) {
    hud.panels.hudStage = stage;
    hud.panels.dataset.power = stage;
  }
  show(hud.contacts, !off);
  show(hud.offline, off);
  if (!off) return off;
  const left = Math.max(0, p.empUntil - game.time);
  fill(hud.offlineBar, 1 - left / power.span);
  if (clocks.slow) {
    const tenth = Math.ceil(left * 10);
    if (hud.offlineTime.hudNumber !== tenth) {
      hud.offlineTime.hudNumber = tenth;
      hud.offlineTime.textContent = `Restart in ${(tenth / 10).toFixed(1)} s`;
    }
  }
  return off;
}

const WEATHER = { clear: 'Clear', cloudy: 'Cloudy', rain: 'Rain', storm: 'Storm' };

export function clockText(step = 5) {
  const minutes = Math.floor(((((env.clock % 1) + 1) % 1) * 1440) / step) * step;
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

export function weatherText() {
  return WEATHER[env.weather] || 'Clear';
}

export function syncSky(hud) {
  if (!clocks.slow || game.mode === 'fleet') return;
  const key = Math.floor(env.clock * 288);
  if (hud.sky.hudNumber === key && hud.sky.hudText === env.weather) return;
  hud.sky.hudNumber = key;
  hud.sky.hudText = env.weather;
  hud.sky.textContent = `${clockText()} · ${weatherText()}`;
}

export function syncClutter(hud) {
  const amount = THREE.MathUtils.clamp(lock.clutter || 0, 0, 1);
  const step = Math.round(amount * 10) / 10;
  if (hud.lockFrame.hudClutter !== step) {
    hud.lockFrame.hudClutter = step;
    hud.lockFrame.setAttribute('stroke-dasharray', step < 0.15 ? 'none' : `${(9 - step * 6).toFixed(1)} ${(1 + step * 6).toFixed(1)}`);
    hud.lockFrame.setAttribute('stroke-opacity', (1 - step * 0.35).toFixed(2));
  }
  return step >= 0.3;
}
