import * as THREE from 'three';
import { game } from './game.js';
import { beginTiles, LEVELS, peekTile, pumpRelief, relief, TILE, wantTile } from './mapRelief.js';
import { callsign, drawObjective, headingOf, jetPath, threatRange, TONES, trackedBody, typeName } from './mapSymbols.js';
import { drawTrail } from './mapTrails.js';
import { missiles } from './missiles.js';
import { FLEET } from './modes.js';
import { TERRAIN, terrainHeight, waterAt } from './terrain.js';

export const MAP_FILTERS = { allies: true, enemies: true, objectives: true };

const FONT = "Bahnschrift, 'DIN Alternate', 'Roboto Condensed', 'Liberation Sans Narrow', 'Arial Narrow', sans-serif";
const LABEL = 0;
const SMALL = 1;
const HALO = 'rgba(10,19,28,0.85)';
const TAU = Math.PI * 2;
const MAX_MARKS = 96;
const MAX_LABELS = 160;
const PAN_SPEED = 720;
const DRAG_START = 4;
const FADE = 180;
const SPACE_LIMIT = 13000;
const BUDGET = 7;
const SLOW_FRAME = 34;
const EXTRA_SLICES = 12;
const SCALE_STEPS = [100, 200, 500, 1000, 2000, 5000, 10000, 20000];
const PAN_KEYS = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  KeyA: [-1, 0],
  KeyD: [1, 0],
  KeyW: [0, -1],
  KeyS: [0, 1],
};
const memory = { mode: null, scale: 0 };
let stars = null;

const comma = (n) => Math.round(n).toLocaleString('en-US');

function far(distance) {
  return distance >= 1000 ? `${(distance / 1000).toFixed(1)} km` : `${Math.round(distance / 10) * 10} m`;
}

function until(distance, speed) {
  const s = distance / Math.max(20, speed);
  if (s > 599) return 'over 10 min';
  return s >= 60 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${Math.round(s)} s`;
}

function starField() {
  if (stars) return stars;
  stars = document.createElement('canvas');
  stars.width = 512;
  stars.height = 512;
  const ctx = stars.getContext('2d');
  for (let i = 0; i < 260; i++) {
    const size = 0.4 + Math.random() ** 4 * 1.5;
    ctx.globalAlpha = 0.25 + Math.random() * 0.6;
    ctx.fillStyle = Math.random() < 0.2 ? '#ffd9b8' : '#dbe8ff';
    ctx.beginPath();
    ctx.arc(2 + Math.random() * 508, 2 + Math.random() * 508, size, 0, TAU);
    ctx.fill();
  }
  return stars;
}

function setText(el, value) {
  if (el && el.mapText !== value) {
    el.mapText = value;
    el.textContent = value;
  }
}

export function createMapView({ mode, order, root, parts, onFollow, onFilters, onClose }) {
  const space = mode === 'fleet';
  const canvas = parts.canvas;
  const ctx = canvas.getContext('2d', { alpha: false });
  const view = { u: 0, v: 0, scale: 0.05, cx: 0, cy: 0, w: 1, h: 1, dpr: 1, ui: 1 };
  const goal = { u: 0, v: 0, gliding: false, scale: 0.05, ax: 0, ay: 0 };
  const cursor = { x: 0, y: 0, down: false, overUi: false, dragging: false, fromX: 0, fromY: 0, button: null, hot: null, awake: false };
  const speed = { u: 0, v: 0, pulledU: 0, pulledV: 0 };
  const held = new Set();
  const marks = Array.from({ length: MAX_MARKS }, () => ({ kind: 'air', ref: null, x: 0, y: 0, r: 10 }));
  const boxes = new Float32Array(MAX_LABELS * 4);
  const fonts = ['', ''];
  let boxCount = 0;
  let markCount = 0;
  let hovered = null;
  let hoveredKind = '';
  let filters = { ...MAP_FILTERS };
  let following = false;
  let request = 0;
  let last = 0;
  let textAt = 0;
  let rect = { left: 0, top: 0 };
  let tipWidth = 0;
  let tipHeight = 0;
  let tipKey = null;
  let cardKey = null;
  let started = false;
  let extra = 0;
  let extraTimer = 0;

  const minScale = () => (space ? Math.min(view.w, view.h) / (FLEET.bounds.max.z * 2.2) : view.h / TERRAIN.world);
  const maxScale = () => (space ? 0.3 : 0.42);
  const clampScale = (s) => Math.min(maxScale(), Math.max(minScale(), s));
  const screenX = (x) => view.cx + (-x - view.u) * view.scale;
  const screenY = (z) => view.cy + (-z - view.v) * view.scale;

  function setFollow(on) {
    if (following === on) return;
    following = on;
    onFollow(on);
  }

  function firstView() {
    const p = game.player.position;
    view.u = -p.x;
    view.v = -p.z;
    if (memory.mode === mode && memory.scale) view.scale = clampScale(memory.scale);
    else if (space) {
      view.u = 0;
      view.v = 0;
      view.scale = clampScale((view.h - 130) / 11500);
    } else {
      view.scale = clampScale(view.h / 13000);
      let minU = -p.x;
      let maxU = -p.x;
      let minV = -p.z;
      let maxV = -p.z;
      for (const o of game.objectives) {
        if (!o.alive) continue;
        minU = Math.min(minU, -o.position.x);
        maxU = Math.max(maxU, -o.position.x);
        minV = Math.min(minV, -o.position.z);
        maxV = Math.max(maxV, -o.position.z);
      }
      if (maxU > minU) {
        view.u = (minU + maxU) / 2;
        view.v = (minV + maxV) / 2;
        view.scale = clampScale(Math.min((view.w - 260) / (maxU - minU + 1200), (view.h - 200) / (maxV - minV + 1200), view.h / 9000));
      }
    }
    goal.u = view.u;
    goal.v = view.v;
    goal.scale = view.scale;
    goal.ax = view.cx;
    goal.ay = view.cy;
  }

  function resize() {
    const box = root.getBoundingClientRect();
    if (!box.width || !box.height) return;
    rect = { left: box.left, top: box.top };
    view.w = box.width;
    view.h = box.height;
    view.cx = box.width / 2;
    view.cy = box.height / 2;
    view.dpr = Math.min(2, window.devicePixelRatio || 1);
    view.ui = Math.min(1.5, Math.max(1, Math.min(view.w / 1280, view.h / 720) * 0.85));
    fonts[LABEL] = `600 ${Math.round(12 * view.ui)}px ${FONT}`;
    fonts[SMALL] = `500 ${Math.round(11 * view.ui)}px ${FONT}`;
    canvas.width = Math.round(view.w * view.dpr);
    canvas.height = Math.round(view.h * view.dpr);
    if (!started) {
      started = true;
      firstView();
      cursor.x = view.cx;
      cursor.y = view.cy;
    }
    goal.scale = clampScale(goal.scale);
    view.scale = clampScale(view.scale);
  }

  function zoomBy(factor, ax, ay) {
    goal.scale = clampScale(goal.scale * factor);
    goal.ax = following ? view.cx : ax;
    goal.ay = following ? view.cy : ay;
    if (!following) goal.gliding = false;
  }

  function centre() {
    goal.u = -game.player.position.x;
    goal.v = -game.player.position.z;
    goal.gliding = true;
    goal.ax = view.cx;
    goal.ay = view.cy;
    speed.u = 0;
    speed.v = 0;
  }

  function follow(on = !following) {
    setFollow(on);
    if (on) centre();
  }

  function filter(id) {
    filters = { ...filters, [id]: !filters[id] };
    onFilters(filters);
  }

  function track(id) {
    game.tracked = game.tracked === id ? null : id;
    tipKey = null;
  }

  function cycle(step) {
    const p = game.player;
    const list = game.enemies.filter((e) => e.alive && (e.team === p.team ? filters.allies : filters.enemies));
    if (!list.length) return;
    list.sort((a, b) => a.position.distanceToSquared(p.position) - b.position.distanceToSquared(p.position));
    const at = list.findIndex((e) => e.id === game.tracked);
    const next = list[at < 0 ? (step > 0 ? 0 : list.length - 1) : (at + step + list.length) % list.length];
    game.tracked = next.id;
    setFollow(false);
    goal.u = -next.position.x;
    goal.v = -next.position.z;
    goal.gliding = true;
    goal.ax = view.cx;
    goal.ay = view.cy;
  }

  function click() {
    if (hovered) {
      if (hoveredKind === 'way') game.waypoint = null;
      else if (hoveredKind === 'air' && hovered !== game.player) track(hovered.id);
      else if (hovered !== game.player) game.waypoint = (game.waypoint || new THREE.Vector3()).copy(hoveredKind === 'ship' ? hovered.weakPoint : hovered.position);
      return;
    }
    const x = -(view.u + (cursor.x - view.cx) / view.scale);
    const z = -(view.v + (cursor.y - view.cy) / view.scale);
    const y = space ? game.player.position.y : Math.max(0, terrainHeight(x, z)) + 120;
    game.waypoint = (game.waypoint || new THREE.Vector3()).set(x, y, z);
  }

  function uiAt() {
    const el = document.elementFromPoint(cursor.x + rect.left, cursor.y + rect.top);
    const area = el && root.contains(el) ? el.closest('[data-map-ui]') : null;
    return area ? el.closest('[data-map-button]') || area : null;
  }

  function hover() {
    const el = cursor.dragging ? null : uiAt();
    cursor.overUi = !!el;
    const button = el && el.hasAttribute('data-map-button') ? el : null;
    if (cursor.hot === button) return;
    if (cursor.hot) cursor.hot.removeAttribute('data-hot');
    if (button) button.setAttribute('data-hot', '');
    cursor.hot = button;
  }

  function onMove(e) {
    cursor.awake = true;
    let dx;
    let dy;
    if (document.pointerLockElement) {
      dx = Math.max(-400, Math.min(400, e.movementX));
      dy = Math.max(-400, Math.min(400, e.movementY));
      cursor.x = Math.min(view.w - 1, Math.max(0, cursor.x + dx));
      cursor.y = Math.min(view.h - 1, Math.max(0, cursor.y + dy));
    } else {
      dx = e.clientX - rect.left - cursor.x;
      dy = e.clientY - rect.top - cursor.y;
      cursor.x += dx;
      cursor.y += dy;
    }
    if (cursor.down && !cursor.button) {
      if (!cursor.dragging && Math.hypot(cursor.x - cursor.fromX, cursor.y - cursor.fromY) > DRAG_START) {
        cursor.dragging = true;
        setFollow(false);
        goal.gliding = false;
      }
      if (cursor.dragging) {
        view.u -= dx / view.scale;
        view.v -= dy / view.scale;
        speed.pulledU -= dx / view.scale;
        speed.pulledV -= dy / view.scale;
      }
    }
    hover();
  }

  function onDown(e) {
    if (e.button === 2) {
      game.waypoint = null;
      return;
    }
    if (e.button !== 0) return;
    hover();
    cursor.down = true;
    cursor.dragging = false;
    cursor.fromX = cursor.x;
    cursor.fromY = cursor.y;
    cursor.button = cursor.overUi ? cursor.hot || root : null;
    speed.u = 0;
    speed.v = 0;
  }

  function onUp(e) {
    if (e.button !== 0 || !cursor.down) return;
    cursor.down = false;
    if (cursor.button) {
      const pressed = cursor.button;
      cursor.button = null;
      if (document.pointerLockElement && pressed !== root && cursor.hot === pressed) pressed.click();
      return;
    }
    if (cursor.dragging) {
      cursor.dragging = false;
      return;
    }
    click();
  }

  function onWheel(e) {
    e.preventDefault();
    const delta = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
    zoomBy(Math.exp(-Math.max(-300, Math.min(300, delta)) * 0.0022), cursor.x, cursor.y);
  }

  function onKey(e) {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const { code } = e;
    if (PAN_KEYS[code]) {
      held.add(code);
      setFollow(false);
      goal.gliding = false;
    } else if (code === 'Equal' || code === 'NumpadAdd' || e.key === '+') zoomBy(1.35, view.cx, view.cy);
    else if (code === 'Minus' || code === 'NumpadSubtract' || e.key === '-') zoomBy(1 / 1.35, view.cx, view.cy);
    else if (code === 'Tab') cycle(e.shiftKey ? -1 : 1);
    else if (e.repeat) {
      if (code !== 'Space' && code !== 'Enter') return;
    } else if (code === 'Space') centre();
    else if (code === 'KeyF') follow();
    else if (code === 'Enter' || code === 'NumpadEnter') click();
    else if (code === 'KeyM' || code === 'Escape') onClose();
    else if (/^(Digit|Numpad)[1-9]$/.test(code) && order[Number(code.at(-1)) - 1]) filter(order[Number(code.at(-1)) - 1]);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  function onKeyUp(e) {
    held.delete(e.code);
  }

  function onBlur() {
    held.clear();
    cursor.down = false;
    cursor.dragging = false;
  }

  function advance(dt) {
    let px = 0;
    let py = 0;
    for (const code of held) {
      px += PAN_KEYS[code][0];
      py += PAN_KEYS[code][1];
    }
    if (px || py) {
      view.u += (px * PAN_SPEED * dt) / view.scale;
      view.v += (py * PAN_SPEED * dt) / view.scale;
    }
    if (cursor.dragging && dt > 0) {
      speed.u += (speed.pulledU / dt - speed.u) * 0.4;
      speed.v += (speed.pulledV / dt - speed.v) * 0.4;
    }
    speed.pulledU = 0;
    speed.pulledV = 0;
    if (following) {
      goal.u = -game.player.position.x;
      goal.v = -game.player.position.z;
      goal.gliding = true;
    }
    const ease = 1 - Math.exp(-dt * 11);
    if (Math.abs(goal.scale / view.scale - 1) > 1e-4) {
      const next = view.scale * Math.exp(Math.log(goal.scale / view.scale) * (1 - Math.exp(-dt * 15)));
      view.u += (goal.ax - view.cx) * (1 / view.scale - 1 / next);
      view.v += (goal.ay - view.cy) * (1 / view.scale - 1 / next);
      view.scale = next;
    } else view.scale = goal.scale;
    if (goal.gliding) {
      view.u += (goal.u - view.u) * ease;
      view.v += (goal.v - view.v) * ease;
      if (!following && Math.hypot(goal.u - view.u, goal.v - view.v) * view.scale < 0.2) goal.gliding = false;
    } else if (!cursor.down && Math.hypot(speed.u, speed.v) * view.scale > 12) {
      view.u += speed.u * dt;
      view.v += speed.v * dt;
      const drag = Math.exp(-dt * 6);
      speed.u *= drag;
      speed.v *= drag;
    }
    if (space) {
      view.u = Math.max(-SPACE_LIMIT, Math.min(SPACE_LIMIT, view.u));
      view.v = Math.max(-SPACE_LIMIT, Math.min(SPACE_LIMIT, view.v));
    }
  }

  function workOn() {
    extra -= 1;
    if (pumpRelief(BUDGET - 1) && extra > 0) extraTimer = setTimeout(workOn, 3);
  }

  function drawTerrain(now, interval) {
    ctx.fillStyle = '#1b2723';
    ctx.fillRect(0, 0, view.w, view.h);
    beginTiles();
    if (relief.ready) {
      const { dpr } = view;
      const perPixel = 1 / (view.scale * dpr);
      let level = LEVELS.length - 1;
      for (let i = 0; i < LEVELS.length; i++) {
        if (LEVELS[i] <= perPixel * 1.35) {
          level = i;
          break;
        }
      }
      const span = TILE * LEVELS[level];
      const u0 = view.u - view.cx / view.scale;
      const v0 = view.v - view.cy / view.scale;
      const tx0 = Math.floor(u0 / span);
      const ty0 = Math.floor(v0 / span);
      const tx1 = Math.floor((u0 + view.w / view.scale) / span);
      const ty1 = Math.floor((v0 + view.h / view.scale) / span);
      const mx = (cursor.x / view.scale + u0) / span - 0.5;
      const my = (cursor.y / view.scale + v0) / span - 0.5;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      for (let ty = ty0; ty <= ty1; ty++) {
        const y0 = Math.round((ty * span - v0) * view.scale * dpr);
        const y1 = Math.round(((ty + 1) * span - v0) * view.scale * dpr);
        for (let tx = tx0; tx <= tx1; tx++) {
          const x0 = Math.round((tx * span - u0) * view.scale * dpr);
          const x1 = Math.round(((tx + 1) * span - u0) * view.scale * dpr);
          const tile = wantTile(level, tx, ty, Math.hypot(tx - mx, ty - my));
          let alpha = 0;
          if (tile) {
            if (!tile.shownAt) tile.shownAt = now;
            alpha = Math.min(1, (now - tile.shownAt + 16) / FADE);
          }
          if (alpha < 1) {
            for (let l = level - 1; l >= 0; l--) {
              const d = level - l;
              const parent = peekTile(l, tx >> d, ty >> d);
              if (!parent) continue;
              const part = TILE >> d;
              const mask = (1 << d) - 1;
              ctx.drawImage(parent.canvas, (tx & mask) * part, (ty & mask) * part, part, part, x0, y0, x1 - x0, y1 - y0);
              break;
            }
          }
          if (alpha > 0) {
            ctx.globalAlpha = alpha;
            ctx.drawImage(tile.canvas, x0, y0, x1 - x0, y1 - y0);
            ctx.globalAlpha = 1;
          }
        }
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    const busy = pumpRelief(BUDGET);
    clearTimeout(extraTimer);
    if (busy && interval > SLOW_FRAME) {
      extra = Math.min(EXTRA_SLICES, Math.floor(interval / 14));
      extraTimer = setTimeout(workOn, 2);
    }
    if (!relief.ready) {
      ctx.font = fonts[LABEL];
      ctx.fillStyle = 'rgba(232,239,243,0.8)';
      ctx.textAlign = 'center';
      ctx.fillText('Drawing the terrain', view.cx, view.cy - 40);
    }
  }

  function drawSpace() {
    ctx.fillStyle = '#070c16';
    ctx.fillRect(0, 0, view.w, view.h);
    const field = starField();
    const ox = -((((view.u * view.scale * 0.25) % 512) + 512) % 512);
    const oy = -((((view.v * view.scale * 0.25) % 512) + 512) % 512);
    for (let y = oy; y < view.h; y += 512) for (let x = ox; x < view.w; x += 512) ctx.drawImage(field, x, y);
    const b = FLEET.bounds;
    ctx.strokeStyle = 'rgba(140,200,245,0.4)';
    ctx.lineWidth = 1.2;
    ctx.setLineDash([10, 7]);
    ctx.strokeRect(screenX(b.max.x), screenY(b.max.z), (b.max.x - b.min.x) * view.scale, (b.max.z - b.min.z) * view.scale);
    ctx.setLineDash([]);
  }

  function drawGrid() {
    const step = view.scale > 0.13 ? 1000 : view.scale > 0.03 ? 5000 : 10000;
    const u0 = view.u - view.cx / view.scale;
    const v0 = view.v - view.cy / view.scale;
    ctx.strokeStyle = space ? 'rgba(140,200,245,0.13)' : 'rgba(10,19,28,0.24)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let u = Math.ceil(u0 / step) * step; u < u0 + view.w / view.scale; u += step) {
      const x = Math.round(view.cx + (u - view.u) * view.scale) + 0.5;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, view.h);
    }
    for (let v = Math.ceil(v0 / step) * step; v < v0 + view.h / view.scale; v += step) {
      const y = Math.round(view.cy + (v - view.v) * view.scale) + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(view.w, y);
    }
    ctx.stroke();
  }

  function claim(x, y, w, h) {
    for (let i = 0; i < boxCount; i++) {
      const k = i * 4;
      if (x < boxes[k + 2] && x + w > boxes[k] && y < boxes[k + 3] && y + h > boxes[k + 1]) return false;
    }
    if (boxCount < MAX_LABELS) {
      const k = boxCount * 4;
      boxes[k] = x;
      boxes[k + 1] = y;
      boxes[k + 2] = x + w;
      boxes[k + 3] = y + h;
      boxCount += 1;
    }
    return true;
  }

  function label(value, x, y, color, font = LABEL, force = false) {
    ctx.font = fonts[font];
    const w = ctx.measureText(value).width;
    if (!claim(x - 2, y - 8 * view.ui, w + 4, 15 * view.ui) && !force) return false;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3;
    ctx.strokeStyle = HALO;
    ctx.strokeText(value, x, y);
    ctx.fillStyle = color;
    ctx.fillText(value, x, y);
    return true;
  }

  function mark(kind, ref, x, y, r) {
    if (markCount >= MAX_MARKS || x < -40 || y < -40 || x > view.w + 40 || y > view.h + 40) return;
    const m = marks[markCount++];
    m.kind = kind;
    m.ref = ref;
    m.x = x;
    m.y = y;
    m.r = r;
  }

  function drawPeaks() {
    if (view.scale < 0.032 || !relief.ready) return;
    const world = TERRAIN.world;
    const u0 = view.u - view.cx / view.scale;
    const v0 = view.v - view.cy / view.scale;
    ctx.globalAlpha = Math.min(1, (view.scale - 0.032) / 0.015) * 0.85;
    for (const peak of relief.peaks) {
      const u = peak.u + Math.ceil((u0 - peak.u) / world) * world;
      const v = peak.v + Math.ceil((v0 - peak.v) / world) * world;
      const x = view.cx + (u - view.u) * view.scale;
      const y = view.cy + (v - view.v) * view.scale;
      if (x > view.w || y > view.h) continue;
      if (!label(peak.label, x + 7, y, '#e8eff3', SMALL)) continue;
      ctx.beginPath();
      ctx.moveTo(x, y - 4.5);
      ctx.lineTo(x + 4.5, y + 3.5);
      ctx.lineTo(x - 4.5, y + 3.5);
      ctx.closePath();
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawThreats() {
    if (!filters.objectives || !game.objectives.length) return;
    ctx.beginPath();
    for (const o of game.objectives) {
      const reach = o.alive ? threatRange(o) : 0;
      if (!reach) continue;
      const x = screenX(o.position.x);
      const y = screenY(o.position.z);
      ctx.moveTo(x + reach * view.scale, y);
      ctx.arc(x, y, reach * view.scale, 0, TAU);
    }
    ctx.fillStyle = 'rgba(255,90,72,0.075)';
    ctx.fill();
    for (const o of game.objectives) {
      const reach = o.alive ? threatRange(o) : 0;
      if (!reach) continue;
      ctx.beginPath();
      ctx.arc(screenX(o.position.x), screenY(o.position.z), reach * view.scale, 0, TAU);
      ctx.setLineDash(o.kind === 'sam' ? [] : [5, 5]);
      ctx.strokeStyle = o === hovered ? 'rgba(255,140,120,0.95)' : o.kind === 'sam' ? 'rgba(255,90,72,0.42)' : 'rgba(255,157,82,0.34)';
      ctx.lineWidth = o === hovered ? 2 : 1;
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  function drawTargets() {
    if (!filters.objectives) return;
    const size = Math.min(9, Math.max(5, view.scale * 90)) * view.ui;
    const exposed = game.mission && game.mission.phase === 'bomb';
    for (const o of game.objectives) claim(screenX(o.position.x) - size, screenY(o.position.z) - size, size * 2, size * 2);
    for (const o of game.objectives) {
      const x = screenX(o.position.x);
      const y = screenY(o.position.z);
      drawObjective(ctx, o, x, y, o.kind === 'bunker' ? size * 1.15 : size);
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = HALO;
      ctx.stroke();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = o.alive ? '#ffe2c8' : TONES.dead;
      ctx.fillStyle = o.alive ? (o.kind === 'bunker' && exposed ? TONES.tracked : TONES.objective) : 'rgba(20,28,34,0.9)';
      ctx.fill();
      ctx.stroke();
      if (!o.alive) {
        ctx.beginPath();
        ctx.moveTo(x - size, y - size);
        ctx.lineTo(x + size, y + size);
        ctx.moveTo(x + size, y - size);
        ctx.lineTo(x - size, y + size);
        ctx.stroke();
      }
      mark('goal', o, x, y, size + 4);
      if (view.scale > 0.09 || (o.kind === 'bunker' && view.scale > 0.03)) label(o.name, x + size + 6, y, o.alive ? '#ffe2c8' : TONES.dead, SMALL);
    }
  }

  function drawShips() {
    if (!filters.objectives) return;
    for (const c of game.capitals) {
      const own = c.team === game.player.team;
      const color = c.destroyed ? TONES.dead : own ? TONES.ally : TONES.hostile;
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.55;
      let left = Infinity;
      let right = -Infinity;
      let top = Infinity;
      let low = -Infinity;
      ctx.beginPath();
      for (const box of c.colliders) {
        const x = screenX(box.max.x);
        const y = screenY(box.max.z);
        const w = (box.max.x - box.min.x) * view.scale;
        const h = (box.max.z - box.min.z) * view.scale;
        ctx.rect(x, y, w, h);
        left = Math.min(left, x);
        right = Math.max(right, x + w);
        top = Math.min(top, y);
        low = Math.max(low, y + h);
      }
      ctx.fill();
      ctx.globalAlpha = 1;
      const x = screenX(c.weakPoint.x);
      const y = screenY(c.weakPoint.z);
      if (!c.destroyed) {
        ctx.beginPath();
        ctx.moveTo(x, y - 6);
        ctx.lineTo(x + 6, y);
        ctx.lineTo(x, y + 6);
        ctx.lineTo(x - 6, y);
        ctx.closePath();
        ctx.fillStyle = '#0a131c';
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.fill();
        ctx.stroke();
      }
      label(own ? 'Your ship' : 'Enemy ship', right + 8, (top + low) / 2, color, LABEL);
      mark('ship', c, (left + right) / 2, (top + low) / 2, Math.max(16, Math.min(right - left, low - top) / 2));
    }
  }

  function drawJet(body, color, size, rim) {
    const x = screenX(body.position.x);
    const y = screenY(body.position.z);
    const a = headingOf(body);
    const { dpr } = view;
    const c = Math.cos(a) * size * dpr;
    const s = Math.sin(a) * size * dpr;
    const path = jetPath(body.role === 'heavy' ? 'bomber' : body.cls ? body.cls.id : body.fit ? body.fit.classId : game.playerClass);
    ctx.setTransform(c, s, -s, c, x * dpr, y * dpr);
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3 / size;
    ctx.strokeStyle = rim;
    ctx.stroke(path);
    ctx.fillStyle = color;
    ctx.fill(path);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function visible(e) {
    return e.alive && (e.team === game.player.team ? filters.allies : filters.enemies);
  }

  function drawAircraft(now) {
    const p = game.player;
    const size = Math.min(1.35, Math.max(0.82, 0.7 + view.scale * 4)) * view.ui;
    ctx.lineCap = 'round';
    for (let i = 0; i < game.enemies.length; i++) {
      const e = game.enemies[i];
      if (!visible(e)) continue;
      const strong = e === hovered || e.id === game.tracked;
      ctx.strokeStyle = e.team === p.team ? TONES.ally : TONES.hostile;
      ctx.lineWidth = strong ? 2.6 : 1.5;
      ctx.globalAlpha = strong ? 1 : 0.72;
      drawTrail(ctx, i + 1, e, view);
    }
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.8;
    ctx.globalAlpha = 0.85;
    drawTrail(ctx, 0, p, view);
    ctx.globalAlpha = 1;

    ctx.fillStyle = '#ffd9b0';
    for (const m of missiles) {
      if (!m.active) continue;
      ctx.beginPath();
      ctx.arc(screenX(m.position.x), screenY(m.position.z), 2.2, 0, TAU);
      ctx.fill();
    }

    for (const e of game.enemies) if (visible(e)) claim(screenX(e.position.x) - 6, screenY(e.position.z) - 5, 12, 10);
    for (let i = 0; i < game.enemies.length; i++) {
      const e = game.enemies[i];
      if (!visible(e)) continue;
      const x = screenX(e.position.x);
      const y = screenY(e.position.z);
      const heavy = e.role === 'heavy';
      drawJet(e, e.team === p.team ? TONES.ally : TONES.hostile, heavy ? size * 1.25 : size, HALO);
      mark('air', e, x, y, (heavy ? 14 : 11) * view.ui);
      const strong = e === hovered || e.id === game.tracked;
      if (e.id === game.tracked) drawBrackets(x, y, 17 * view.ui + Math.sin(now / 260) * 1.2, TONES.tracked);
      else if (e === hovered) drawBrackets(x, y, 16 * view.ui, '#ffffff');
      if (strong || heavy || view.scale > 0.04) {
        const far = view.scale > 0.075 || strong;
        label(far ? `${callsign(e)}, ${typeName(e)}` : callsign(e), x + 16 * view.ui, y, e.team === p.team ? '#cdeaff' : '#ffd0c8', LABEL, strong);
      }
    }

    if (!p.dead) {
      const x = screenX(p.position.x);
      const y = screenY(p.position.z);
      const reach = Math.min(230, Math.max(54, 1500 * view.scale)) * view.ui;
      const a = headingOf(p) - Math.PI / 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.arc(x, y, reach, a - 0.52, a + 0.52);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,0.13)';
      ctx.fill();
      const pulse = (now % 2200) / 2200;
      ctx.beginPath();
      ctx.arc(x, y, 14 + pulse * 20, 0, TAU);
      ctx.strokeStyle = `rgba(255,255,255,${((1 - pulse) * 0.55).toFixed(2)})`;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      drawJet(p, TONES.player, size * 1.15, HALO);
      mark('air', p, x, y, 11);
      edgePointer(x, y, '#ffffff');
    }
    const tracked = trackedBody();
    if (tracked && tracked.alive) edgePointer(screenX(tracked.position.x), screenY(tracked.position.z), TONES.tracked);
  }

  function drawBrackets(x, y, r, color) {
    const s = r * 0.45;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const dx = i === 0 || i === 3 ? -1 : 1;
      const dy = i < 2 ? -1 : 1;
      ctx.moveTo(x + dx * r, y + dy * (r - s));
      ctx.lineTo(x + dx * r, y + dy * r);
      ctx.lineTo(x + dx * (r - s), y + dy * r);
    }
    ctx.lineWidth = 4;
    ctx.strokeStyle = HALO;
    ctx.stroke();
    ctx.lineWidth = 2;
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  function edgePointer(x, y, color) {
    const pad = 26;
    if (x >= 0 && y >= 0 && x <= view.w && y <= view.h) return;
    const dx = x - view.cx;
    const dy = y - view.cy;
    const k = Math.min((view.cx - pad) / Math.max(1, Math.abs(dx)), (view.cy - pad) / Math.max(1, Math.abs(dy)));
    const a = Math.atan2(dy, dx);
    const ex = view.cx + dx * k;
    const ey = view.cy + dy * k;
    ctx.beginPath();
    ctx.moveTo(ex + Math.cos(a) * 13, ey + Math.sin(a) * 13);
    ctx.lineTo(ex + Math.cos(a + 2.4) * 11, ey + Math.sin(a + 2.4) * 11);
    ctx.lineTo(ex + Math.cos(a - 2.4) * 11, ey + Math.sin(a - 2.4) * 11);
    ctx.closePath();
    ctx.lineWidth = 3;
    ctx.strokeStyle = HALO;
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fill();
  }

  function drawWaypoint() {
    const w = game.waypoint;
    if (!w) return;
    const p = game.player;
    const x = screenX(w.x);
    const y = screenY(w.z);
    if (!p.dead) {
      ctx.beginPath();
      ctx.moveTo(screenX(p.position.x), screenY(p.position.z));
      ctx.lineTo(x, y);
      ctx.setLineDash([7, 6]);
      ctx.lineWidth = 3.4;
      ctx.strokeStyle = 'rgba(10,19,28,0.5)';
      ctx.stroke();
      ctx.lineWidth = 1.7;
      ctx.strokeStyle = TONES.waypoint;
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.beginPath();
    ctx.moveTo(x, y - 9);
    ctx.lineTo(x + 9, y);
    ctx.lineTo(x, y + 9);
    ctx.lineTo(x - 9, y);
    ctx.closePath();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = HALO;
    ctx.stroke();
    ctx.fillStyle = TONES.waypoint;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, 2.4, 0, TAU);
    ctx.fillStyle = '#0a131c';
    ctx.fill();
    const d = Math.hypot(w.x - p.position.x, w.z - p.position.z);
    label(`${far(d)}, ${until(d, p.velocity.length())}`, x + 14, y, '#d3f5e6', LABEL, true);
    mark('way', w, x, y, 11);
  }

  function pick() {
    let best = null;
    let nearest = Infinity;
    if (cursor.awake && !cursor.dragging && !cursor.overUi) {
      for (let i = 0; i < markCount; i++) {
        const m = marks[i];
        const d = Math.hypot(m.x - cursor.x, m.y - cursor.y) - m.r;
        if (d < 8 && d < nearest) {
          nearest = d;
          best = m;
        }
      }
    }
    hovered = best ? best.ref : null;
    hoveredKind = best ? best.kind : '';
  }

  function tooltip(refresh) {
    const tip = parts.tip;
    if (!hovered) {
      if (tipKey !== null) {
        tipKey = null;
        tip.style.opacity = 0;
      }
      return;
    }
    const p = game.player;
    if (tipKey !== hovered || refresh) {
      const fresh = tipKey !== hovered;
      tipKey = hovered;
      const o = hovered;
      let name = '';
      let line = '';
      let more = '';
      let hint = '';
      if (hoveredKind === 'air') {
        const me = o === p;
        name = me ? 'You' : `${callsign(o)}, ${typeName(o)}`;
        line = me ? `${comma(p.position.y)} m high` : `${o.team === p.team ? 'Ally' : 'Enemy'}, ${far(o.position.distanceTo(p.position))} away, ${comma(Math.round(o.position.y / 10) * 10)} m high`;
        more = `${comma(o.velocity.length() * 3.6)} km/h, hull ${Math.max(0, Math.round((me ? p.shield : o.health) * 100))}%`;
        hint = me ? '' : game.tracked === o.id ? 'Click to stop tracking' : 'Click to track';
      } else if (hoveredKind === 'goal') {
        name = o.name;
        line = `${o.alive ? `Condition ${Math.round(o.health * 100)}%` : 'Destroyed'}, ${far(o.position.distanceTo(p.position))} away`;
        more = o.alive && threatRange(o) ? `Reaches ${far(threatRange(o))}` : '';
        hint = 'Click to set a waypoint';
      } else if (hoveredKind === 'ship') {
        name = o.team === p.team ? 'Your ship' : 'Enemy ship';
        line = o.destroyed ? 'Destroyed' : `${FLEET.bombHitsToWin - o.hits} more bomber hits will destroy it`;
        more = `${far(o.weakPoint.distanceTo(p.position))} to its reactor`;
        hint = 'Click to set a waypoint';
      } else {
        const d = Math.hypot(o.x - p.position.x, o.z - p.position.z);
        name = 'Waypoint';
        line = `${far(d)} away, ${until(d, p.velocity.length())}`;
        hint = 'Click to remove';
      }
      setText(parts.tipName, name);
      setText(parts.tipLine, line);
      setText(parts.tipMore, more);
      setText(parts.tipHint, hint);
      if (fresh) tip.style.opacity = 1;
      tipWidth = tip.offsetWidth;
      tipHeight = tip.offsetHeight;
    }
    const x = cursor.x + 22 + tipWidth > view.w - 8 ? cursor.x - 22 - tipWidth : cursor.x + 22;
    const y = Math.max(8, Math.min(view.h - tipHeight - 8, cursor.y + 14));
    const at = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    if (tip.mapAt !== at) {
      tip.mapAt = at;
      tip.style.transform = at;
    }
  }

  function trackCard() {
    const body = trackedBody();
    const on = !!body && body.alive;
    if (!on) {
      if (cardKey !== null) {
        cardKey = null;
        parts.card.style.display = 'none';
      }
      return;
    }
    if (cardKey !== body) {
      cardKey = body;
      parts.card.style.display = '';
    }
    const p = game.player;
    setText(parts.cardName, callsign(body));
    setText(parts.cardType, `${body.team === p.team ? 'Ally' : 'Enemy'} ${typeName(body)}`);
    setText(parts.cardDistance, far(body.position.distanceTo(p.position)));
    setText(parts.cardAltitude, `${comma(Math.round(body.position.y / 10) * 10)} m`);
    setText(parts.cardSpeed, `${comma(body.velocity.length() * 3.6)} km/h`);
    setText(parts.cardHull, `${Math.max(0, Math.round(body.health * 100))}%`);
  }

  function readouts() {
    let step = SCALE_STEPS[0];
    for (const s of SCALE_STEPS) if (s * view.scale <= 150) step = s;
    setText(parts.scaleText, step >= 1000 ? `${step / 1000} km` : `${step} m`);
    const width = Math.round(step * view.scale);
    if (parts.scaleBar.mapWidth !== width) {
      parts.scaleBar.mapWidth = width;
      parts.scaleBar.style.width = `${width}px`;
    }
    if (space) return;
    const x = -(view.u + (cursor.x - view.cx) / view.scale);
    const z = -(view.v + (cursor.y - view.cy) / view.scale);
    const h = terrainHeight(x, z);
    setText(parts.ground, h < -1e8 ? '' : waterAt(x, z) ? 'Water' : `Ground ${comma(Math.round(h / 10) * 10)} m`);
  }

  function frame(now) {
    request = requestAnimationFrame(frame);
    if (!started) return;
    const interval = now - last;
    const dt = Math.min(0.05, Math.max(0, interval / 1000));
    last = now;
    advance(dt);
    markCount = 0;
    boxCount = 0;
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    if (space) drawSpace();
    else drawTerrain(now, interval);
    drawGrid();
    drawThreats();
    drawTargets();
    if (space) drawShips();
    drawAircraft(now);
    drawWaypoint();
    if (!space) drawPeaks();
    pick();
    const refresh = now - textAt > 180;
    tooltip(refresh);
    if (refresh) {
      textAt = now;
      trackCard();
      readouts();
    }
    const at = `translate(${cursor.x.toFixed(1)}px, ${cursor.y.toFixed(1)}px)`;
    if (parts.cursor.mapAt !== at) {
      parts.cursor.mapAt = at;
      parts.cursor.style.transform = at;
    }
  }

  const watch = new ResizeObserver(resize);
  watch.observe(root);
  resize();
  game.mapOpen = true;
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mousedown', onDown);
  window.addEventListener('mouseup', onUp);
  window.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  request = requestAnimationFrame(frame);

  return {
    centre,
    follow: () => follow(),
    filter,
    zoom: (direction) => zoomBy(direction > 0 ? 1.6 : 1 / 1.6, view.cx, view.cy),
    close: () => onClose(),
    view,
    dispose() {
      cancelAnimationFrame(request);
      clearTimeout(extraTimer);
      watch.disconnect();
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      memory.mode = mode;
      memory.scale = goal.scale;
      game.mapOpen = false;
    },
  };
}
