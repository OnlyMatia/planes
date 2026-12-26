'use client';

import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { feedback, isJamming } from './arsenal.js';
import { game } from './game.js';
import { AWARD_LINES, PIP_SLOTS } from './Hud.jsx';
import { lock, playerHit } from './missiles.js';
import { MAX_AI } from './modes.js';
import { playCoins, playStall, playWarning } from './sfx.js';
import { tactics } from './tactics.js';

const ARROW_LIMIT = 6;
const ARROW_RANGE = 3000;
const LEAD_RANGE = 1600;
const LABEL_ROOM = 96;
const AWARD_TIME = 2.5;
const HOSTILE = 'rgb(248,80,66)';
const FRIEND = 'rgb(56,189,248)';
const POSTURE_WORDS = { attack: 'Attack', balanced: 'Balanced', defense: 'Defense' };
const MANEUVERS = { cobra: 'Cobra', kulbit: 'Kulbit', hover: 'Hover', airbrake: 'Air brake', break: 'Break turn', spin: '' };
const NO_GUN = 750;

const v = new THREE.Vector3();
const rel = new THREE.Vector3();
const lead = new THREE.Vector3();

function interceptTime(target, shooter, speed) {
  rel.subVectors(target.position, shooter);
  const a = target.velocity.lengthSq() - speed * speed;
  const b = 2 * rel.dot(target.velocity);
  const c = rel.lengthSq();
  if (Math.abs(a) < 1e-6) return b < 0 ? -c / b : Math.sqrt(c) / speed;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return Math.sqrt(c) / speed;
  const s = Math.sqrt(disc);
  const t1 = (-b - s) / (2 * a);
  const t2 = (-b + s) / (2 * a);
  const t = Math.min(t1 > 0 ? t1 : Infinity, t2 > 0 ? t2 : Infinity);
  return Number.isFinite(t) ? t : Math.sqrt(c) / speed;
}

const createProjection = () => ({ onScreen: false, x: 0, y: 0, sx: 0, sy: 0 });
const shared = createProjection();
const cross = { x: 0, y: 0 };
const slotViews = Array.from({ length: MAX_AI }, createProjection);
const slotDistance = new Float32Array(MAX_AI);
const nearestArrows = new Float32Array(ARROW_LIMIT);
const arrowPlaces = new Float32Array(MAX_AI * 2);
let arrowCount = 0;

function project(point, camera, size, out = shared) {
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
  return out;
}

function arrowCutoff() {
  const p = game.player;
  nearestArrows.fill(ARROW_RANGE);
  const n = Math.min(game.enemies.length, MAX_AI);
  for (let i = 0; i < n; i++) {
    const e = game.enemies[i];
    if (!e.alive || e.team === p.team || slotViews[i].onScreen) continue;
    let d = slotDistance[i];
    for (let j = 0; j < ARROW_LIMIT; j++) {
      if (d < nearestArrows[j]) {
        const swap = nearestArrows[j];
        nearestArrows[j] = d;
        d = swap;
      }
    }
  }
  return nearestArrows[ARROW_LIMIT - 1];
}

function claimLabel(x, y) {
  for (let i = 0; i < arrowCount; i++) {
    if (Math.abs(arrowPlaces[i * 2] - x) < 48 && Math.abs(arrowPlaces[i * 2 + 1] - y) < 18) return false;
  }
  arrowPlaces[arrowCount * 2] = x;
  arrowPlaces[arrowCount * 2 + 1] = y;
  arrowCount += 1;
  return true;
}

function inset(x, width) {
  return THREE.MathUtils.clamp(x, LABEL_ROOM, Math.max(LABEL_ROOM, width - LABEL_ROOM));
}

function text(el, value) {
  if (el.hudText === value) return;
  el.hudText = value;
  el.textContent = value;
}

function number(el, value) {
  if (el.hudNumber === value) return;
  el.hudNumber = value;
  el.textContent = value.toLocaleString('en-US');
}

function metres(el, prefix, distance) {
  const d = distance > 1000 ? Math.round(distance / 50) * 50 : Math.round(distance / 10) * 10;
  if (el.hudNumber === d && el.hudText === prefix) return;
  el.hudNumber = d;
  el.hudText = prefix;
  el.textContent = `${prefix}${d.toLocaleString('en-US')} m`;
}

function fade(el, value) {
  const k = Math.round(value * 50) / 50;
  if (el.hudFade === k) return;
  el.hudFade = k;
  el.style.opacity = k;
}

function show(el, visible) {
  fade(el, visible ? 1 : 0);
}

function move(el, x, y) {
  const px = Math.round(x * 2) / 2;
  const py = Math.round(y * 2) / 2;
  if (el.hudX === px && el.hudY === py) return;
  el.hudX = px;
  el.hudY = py;
  el.style.transform = `translate(${px}px, ${py}px)`;
}

function turn(el, angle) {
  const a = Math.round(angle * 50) / 50;
  if (el.hudTurn === a) return;
  el.hudTurn = a;
  el.style.transform = `translate(-50%, -50%) rotate(${a}rad)`;
}

function fill(el, value, axis = 'X') {
  const k = Math.round(THREE.MathUtils.clamp(value, 0, 1) * 200) / 200;
  if (el.hudFill === k) return;
  el.hudFill = k;
  el.style.transform = `scale${axis}(${k})`;
}

function paint(el, property, value) {
  const key = property === 'color' ? 'hudColor' : 'hudBack';
  if (el[key] === value) return;
  el[key] = value;
  el.style[property] = value;
}

const alarm = { phase: 0, time: 0, soundAt: 0 };

function syncThreat(hud, camera, size) {
  const p = game.player;
  const danger = p.dead ? null : p.incoming;
  const dt = Math.max(0, game.time - alarm.time);
  alarm.time = game.time;
  if (alarm.soundAt > game.time + 2) alarm.soundAt = 0;
  if (!danger) {
    alarm.phase = 0;
    show(hud.threat, false);
    show(hud.threatMark, false);
    return;
  }
  const near = 1 - THREE.MathUtils.clamp((danger.distance - 100) / 900, 0, 1);
  alarm.phase = (alarm.phase + dt * (2 + near * 6)) % 1;
  const lit = alarm.phase < 0.6;
  fade(hud.threat, lit ? 1 : 0.78);
  const flares = p.ammo ? p.ammo.flares : 0;
  const key = Math.round(danger.distance / 10) * 10000 + danger.count * 100 + flares;
  if (hud.threat.hudNumber !== key) {
    hud.threat.hudNumber = key;
    hud.threat.textContent = `MISSILE${danger.count > 1 ? ` ×${danger.count}` : ''} · ${Math.round(danger.distance / 10) * 10} m · ${flares ? 'Flares F' : 'No flares, break hard'}`;
  }

  const proj = project(danger.position, camera, size);
  fade(hud.threatMark, lit ? 1 : 0.4);
  move(hud.threatMark, proj.sx, proj.sy);
  show(hud.threatArrow, !proj.onScreen);
  show(hud.threatRing, proj.onScreen);
  if (!proj.onScreen) {
    const a = Math.round(Math.atan2(-proj.y * size.height, proj.x * size.width) * 50) / 50;
    if (hud.threatArrow.hudTurn !== a) {
      hud.threatArrow.hudTurn = a;
      hud.threatArrow.style.transform = `rotate(${a}rad)`;
    }
  }

  if (dt > 0 && game.time >= alarm.soundAt) {
    playWarning(danger.distance < 350);
    alarm.soundAt = game.time + 0.6 - near * 0.42;
  }
}

function syncFlight(hud) {
  const p = game.player;
  const value = THREE.MathUtils.clamp(p.throttle ?? 0.5, 0, 1);
  const best = value >= 0.4 && value <= 0.6;
  fill(hud.throttle, value);
  paint(hud.throttle, 'background', best ? 'rgb(110,231,183)' : 'rgb(255,255,255)');
  number(hud.speed, Math.round((p.velocity.length() * 3.6) / 5) * 5);
  if (hud.altitude) number(hud.altitude, Math.round(p.position.y / 5) * 5);
  fill(hud.fuel, p.fuel ?? 1);
  fill(hud.energy, p.energy ?? 1);
  paint(hud.fuel, 'background', (p.fuel ?? 1) < 0.2 ? HOSTILE : '#ffab5e');
  paint(hud.energy, 'background', (p.energy ?? 1) < 0.2 ? HOSTILE : '#8cc8f5');
  number(hud.hull, Math.ceil(p.shield * 100));
  fill(hud.hullBar, p.shield);
  paint(hud.hullBar, 'background', p.shield < 0.3 ? HOSTILE : p.shield < 0.6 ? '#ffc861' : '#8fd3a6');
  number(hud.armor, Math.round((p.fit ? p.fit.armor : p.armor) * 100));
}

function syncState(hud) {
  const p = game.player;
  const spin = !p.dead && p.maneuver === 'spin';
  const stalled = !p.dead && (spin || p.stalled);
  const label = p.dead || spin ? '' : MANEUVERS[p.maneuver] || '';
  if (label) text(hud.state, label);
  show(hud.state, !!label);
  if (!stalled) {
    show(hud.alert, false);
    return;
  }
  text(hud.alertTitle, spin ? 'SPIN' : 'STALL');
  text(hud.alertHint, spin ? 'hold W, centre the mouse' : 'nose down, add throttle');
  fade(hud.alert, (game.time * 2.6) % 1 < 0.68 ? 1 : 0.78);
  if (!game.paused) playStall();
}

const heatColors = ['rgb(255,255,255)', 'rgb(255,190,92)', HOSTILE];

function syncPips(el, stock, max, progress) {
  const many = max > PIP_SLOTS;
  const pips = el.children;
  for (let i = 0; i < pips.length; i++) {
    const on = !many && i < max;
    if (pips[i].hudOn !== on) {
      pips[i].hudOn = on;
      pips[i].style.display = on ? 'block' : 'none';
    }
    if (!on) continue;
    const inner = pips[i].firstChild;
    fill(inner, i < stock ? 1 : i === stock ? progress * 0.85 : 0, 'Y');
    paint(inner, 'background', i < stock ? 'rgb(255,255,255)' : 'rgba(255,255,255,0.5)');
  }
}

function syncStore(hud, id, slot, label, stock, max, progress, waiting, active) {
  const denied = game.time - feedback[slot];
  const row = hud[`${id}Row`];
  text(hud[`${id}Name`], label);
  paint(row, 'background', denied >= 0 && denied < 0.35 && (denied * 11) % 1 < 0.6 ? 'rgba(248,80,66,0.65)' : 'transparent');
  fade(row, max === 0 ? (active ? 0.9 : 0.55) : waiting || stock < 1 ? 0.65 : 1);
  syncPips(hud[`${id}Pips`], stock, max, progress);
  const count = hud[`${id}Count`];
  const wanted = max > PIP_SLOTS ? stock : -1;
  if (count.hudNumber !== wanted) {
    count.hudNumber = wanted;
    count.textContent = wanted < 0 ? '' : String(wanted);
  }
}

function syncWeapons(hud) {
  const p = game.player;
  const a = p.ammo;
  const fit = p.fit;
  if (!a || !fit) return;
  const t = game.time;
  const denied = t - feedback.gun;
  text(hud.gunName, fit.gun.name);
  number(hud.rounds, a.rounds);
  paint(hud.rounds, 'color', a.rounds < fit.gun.rounds * 0.15 ? HOSTILE : 'rgb(255,255,255)');
  paint(hud.gunRow, 'background', denied >= 0 && denied < 0.35 && (denied * 11) % 1 < 0.6 ? 'rgba(248,80,66,0.65)' : 'transparent');
  fill(hud.heat, a.heat);
  const level = a.overheated ? 2 : a.heat > 0.65 ? 1 : 0;
  paint(hud.heat, 'background', heatColors[level]);
  text(hud.heatText, a.overheated ? 'Overheated' : a.rounds < 1 ? 'Empty' : 'Gun heat');
  paint(hud.heatText, 'color', a.overheated || a.rounds < 1 ? HOSTILE : 'rgba(255,255,255,0.85)');
  syncStore(hud, 'missile', 'missile', fit.missile.name, a.missiles, fit.missile.count, a.missileReload, t < a.missileReadyAt, false);
  syncStore(hud, 'aux', 'aux', isJamming(p) ? 'Jamming' : fit.aux.name, a.aux, fit.aux.count, a.auxReload, t < a.auxReadyAt && !isJamming(p), fit.aux.id === 'tank');
  syncStore(hud, 'flare', 'flares', 'Flares', a.flares, fit.flares.count, a.flareReload, t < a.flareReadyAt, false);
}

function syncHitMark(hud) {
  if (playerHit.at > game.time) playerHit.at = playerHit.killAt = -10;
  const kill = game.time - playerHit.killAt < 0.5;
  const span = kill ? 0.5 : 0.22;
  const k = (game.time - playerHit.at) / span;
  if (k < 0 || k >= 1) {
    show(hud.hitMark, false);
    return;
  }
  fade(hud.hitMark, 1 - k * k);
  paint(hud.hitMark, 'color', kill ? 'rgb(255,70,45)' : 'rgb(255,255,255)');
  hud.hitMark.style.transform = `scale(${((kill ? 1.25 : 0.85) + 0.25 * Math.max(0, 1 - k * 3)).toFixed(2)})`;
}

const seenAward = { at: -10 };

function syncAwards(hud) {
  const list = game.awards;
  const t = game.time;
  while (list.length && (t - list[0].at > AWARD_TIME || list[0].at > t + 1)) list.shift();
  if (seenAward.at > t) seenAward.at = -10;
  const from = Math.max(0, list.length - AWARD_LINES);
  for (let i = 0; i < AWARD_LINES; i++) {
    const el = hud.awards[i];
    const award = list[from + i];
    if (!award) {
      show(el, false);
      continue;
    }
    if (el.hudAward !== award) {
      el.hudAward = award;
      el.children[0].textContent = award.coins ? `+${award.coins.toLocaleString('en-US')}` : '';
      el.children[1].textContent = award.text;
    }
    fade(el, Math.min(1, (AWARD_TIME - (t - award.at)) * 2));
    if (award.at > seenAward.at) {
      seenAward.at = award.at;
      if (award.coins) playCoins();
    }
  }
}

function syncLock(hud, camera, size) {
  const target = lock.target;
  const p = game.player;
  const proj = target && target.alive && !p.dead ? project(target.position, camera, size) : null;
  if (!proj || !proj.onScreen) {
    show(hud.lock, false);
    return;
  }
  show(hud.lock, true);
  move(hud.lock, proj.sx, proj.sy);
  paint(hud.lock, 'color', lock.locked ? 'rgb(255,84,60)' : 'rgb(255,205,110)');
  const offset = Math.round((1 - lock.progress) * 60) / 60;
  if (hud.lockRing.hudFill !== offset) {
    hud.lockRing.hudFill = offset;
    hud.lockRing.setAttribute('stroke-dashoffset', offset);
  }
  show(hud.lockRing, !lock.locked);
  const closing = lock.locked ? 1 : 1.35 - 0.25 * lock.progress;
  const scale = Math.round(closing * 50) / 50;
  if (hud.lockFrame.hudFill !== scale) {
    hud.lockFrame.hudFill = scale;
    hud.lockFrame.setAttribute('transform', `scale(${scale})`);
  }
  const left = Math.ceil((1 - lock.progress) * lock.time);
  metres(hud.lockText, lock.locked ? 'LOCKED · ' : `Locking ${left} s · `, target.position.distanceTo(p.position));
}

function syncAim(hud, camera, size) {
  const p = game.player;
  const zoom = p.dead ? 0 : p.zoom;
  show(hud.crosshair, !p.dead);
  show(hud.pointer, !p.dead && zoom < 0.5);
  v.copy(p.position).addScaledVector(p.aim, 300).project(camera);
  cross.x = (v.x * 0.5 + 0.5) * size.width;
  cross.y = (-v.y * 0.5 + 0.5) * size.height;
  move(hud.crosshair, cross.x, cross.y);
  v.copy(p.position).addScaledVector(p.forward, 300).project(camera);
  move(hud.pointer, (v.x * 0.5 + 0.5) * size.width, (-v.y * 0.5 + 0.5) * size.height);
  const sight = THREE.MathUtils.clamp((zoom - 0.35) * 2.5, 0, 1);
  fade(hud.gunsight, sight);
  fade(hud.reticle, 1 - sight);
}

const gunLead = { on: false, x: 0, y: 0, miss: 0, distance: 0 };

function considerLead(target, distance, x, y) {
  const miss = Math.hypot(x - cross.x, y - cross.y) * (target === lock.target ? 0.4 : 1);
  if (gunLead.on && miss >= gunLead.miss) return;
  gunLead.on = true;
  gunLead.x = x;
  gunLead.y = y;
  gunLead.miss = miss;
  gunLead.distance = distance;
}

function syncSight(hud) {
  const p = game.player;
  const on = gunLead.on && !p.dead && p.zoom > 0.5 && gunLead.miss < 420;
  show(hud.pipper, on);
  show(hud.sightRange, on);
  if (!on) return;
  move(hud.pipper, gunLead.x, gunLead.y);
  const aligned = Math.hypot(gunLead.x - cross.x, gunLead.y - cross.y) < 13;
  paint(hud.pipper, 'color', aligned ? 'rgb(122,240,160)' : 'rgb(255,205,110)');
  metres(hud.sightRange, '', gunLead.distance);
}

function syncShips(hud, camera, size, fleet) {
  const p = game.player;
  const n = Math.min(game.enemies.length, MAX_AI);
  for (let i = 0; i < n; i++) {
    const e = game.enemies[i];
    if (!e.alive) continue;
    slotDistance[i] = e.position.distanceTo(p.position);
    project(e.position, camera, size, slotViews[i]);
  }
  const cutoff = fleet ? 0 : arrowCutoff();
  arrowCount = 0;
  const boltSpeed = (p.fit ? p.fit.gun.speed : NO_GUN) + p.velocity.length();
  const leadFade = 1 - 0.75 * THREE.MathUtils.clamp(p.zoom * 2 - 0.6, 0, 1);

  for (let i = 0; i < MAX_AI; i++) {
    const el = hud.slots[i];
    const leadEl = hud.leads[i];
    const [arrow, bar, label, ally] = el.children;
    const e = i < n ? game.enemies[i] : null;
    if (!e || !e.alive || p.dead) {
      show(arrow, false);
      show(bar, false);
      show(label, false);
      show(ally, false);
      show(leadEl, false);
      continue;
    }
    const isHostile = e.team !== p.team;
    const heavy = e.role === 'heavy';
    const color = isHostile ? HOSTILE : FRIEND;
    const distance = slotDistance[i];
    const visible = e.playerCanSee !== false;
    const proj = slotViews[i];

    if (proj.onScreen) {
      const lift = Math.max(THREE.MathUtils.clamp((heavy ? 8000 : 2600) / Math.max(distance, 1), 14, 70), e === lock.target ? 40 : 0);
      const showBar = heavy || (isHostile && visible && distance < 1500);
      const showAlly = !isHostile && !heavy && distance < 2000;
      if (showBar || showAlly) move(el, proj.sx, proj.sy - (showAlly ? 0 : lift));
      show(arrow, false);
      show(bar, showBar);
      show(ally, showAlly);
      show(label, heavy);
      if (showBar) {
        fill(bar.firstChild, e.health);
        paint(bar.firstChild, 'background', color);
      }
      if (heavy) {
        metres(label, 'BOMBER · ', distance);
        paint(label, 'color', color);
      }
    } else {
      const showArrow = heavy || (isHostile && distance <= (fleet ? 2500 : cutoff) && distance < ARROW_RANGE);
      show(arrow, showArrow);
      show(bar, false);
      show(ally, false);
      show(label, showArrow && claimLabel(proj.sx, proj.sy));
      if (showArrow) {
        move(el, heavy ? inset(proj.sx, size.width) : proj.sx, proj.sy);
        if (arrow.hudColor !== color) {
          arrow.hudColor = color;
          arrow.style.borderLeftColor = color;
        }
        turn(arrow, Math.atan2(-proj.y * size.height, proj.x * size.width));
        metres(label, heavy ? 'BOMBER · ' : '', distance);
        paint(label, 'color', color);
      }
    }

    if (!isHostile || !visible || distance > LEAD_RANGE || !proj.onScreen) {
      show(leadEl, false);
      continue;
    }
    lead.copy(e.position).addScaledVector(e.velocity, interceptTime(e, p.position, boltSpeed));
    const at = project(lead, camera, size);
    if (!at.onScreen) {
      show(leadEl, false);
      continue;
    }
    considerLead(e, distance, at.sx, at.sy);
    fade(leadEl, THREE.MathUtils.clamp(1.4 - distance / LEAD_RANGE, 0.4, 1) * leadFade);
    move(leadEl, at.sx, at.sy);
  }
}

function syncTurrets(hud, camera, size) {
  const p = game.player;
  const boltSpeed = (p.fit ? p.fit.gun.speed : NO_GUN) + p.velocity.length();
  for (let i = 0; i < hud.turretBars.length; i++) {
    const el = hud.turretBars[i];
    const tu = game.turrets[i];
    if (!tu || !tu.alive || p.dead) {
      show(el, false);
      continue;
    }
    const distance = tu.position.distanceTo(p.position);
    const proj = distance < 2600 ? project(tu.position, camera, size) : null;
    const visible = !!proj && proj.onScreen;
    show(el, visible);
    if (!visible) continue;
    move(el, proj.sx, proj.sy - 20);
    const inner = el.firstChild.firstChild;
    fill(inner, tu.health);
    paint(inner, 'background', tu.team !== p.team ? 'rgb(251,146,60)' : FRIEND);
    if (tu.team !== p.team && distance < LEAD_RANGE && distance < boltSpeed * 1.6) considerLead(tu, distance, proj.sx, proj.sy);
  }
}

function syncReactors(hud, camera, size, fleet) {
  const p = game.player;
  for (let i = 0; i < hud.weak.length; i++) {
    const el = hud.weak[i];
    const c = game.capitals[i];
    if (!fleet || !c || c.destroyed || p.dead) {
      show(el, false);
      continue;
    }
    const foe = c.team !== p.team;
    const proj = project(c.weakPoint, camera, size);
    show(el, true);
    move(el, proj.onScreen ? proj.sx : inset(proj.sx, size.width), proj.sy);
    paint(el, 'color', foe ? HOSTILE : FRIEND);
    metres(el.children[1], foe ? 'BOMB TARGET · ' : 'DEFEND REACTOR · ', c.weakPoint.distanceTo(p.position));
  }
}

function syncShip(el, hits) {
  if (el.hudNumber === hits) return;
  el.hudNumber = hits;
  for (let i = 0; i < el.children.length; i++) el.children[i].style.background = i < el.children.length - hits ? 'currentColor' : 'transparent';
}

function syncFleet(hud) {
  if (!hud.posture || game.capitals.length !== 2) return;
  const p = game.player;
  for (const c of game.capitals) syncShip(c.team === p.team ? hud.ownShip : hud.foeShip, c.hits);
  const plan = tactics.teams[p.team];
  if (!plan || !plan.counts) {
    text(hud.posture, '');
    return;
  }
  const { attack, escort, defend } = plan.counts;
  const key = attack * 10000 + escort * 100 + defend;
  if (hud.posture.hudPlan !== plan.posture || hud.posture.hudNumber !== key) {
    hud.posture.hudPlan = plan.posture;
    hud.posture.hudNumber = key;
    hud.posture.textContent = `Team ${POSTURE_WORDS[plan.posture] || ''} · ${attack} attack, ${escort} escort, ${defend} defend`;
  }
  paint(hud.posture, 'color', game.time - plan.changedAt < 4 ? 'rgb(252,211,77)' : 'rgba(255,255,255,0.85)');
}

function syncRespawn(hud) {
  const p = game.player;
  const down = p.dead && !game.result;
  show(hud.respawn, down);
  if (!down) return;
  const left = Math.max(0, Math.ceil(p.respawnAt - game.time));
  if (hud.respawn.hudNumber === left) return;
  hud.respawn.hudNumber = left;
  hud.respawn.textContent = `Destroyed · back in ${left} s`;
}

export default function HudSync() {
  useFrame(({ camera, size }) => {
    const hud = game.hud;
    if (hud.crosshair) {
      const fleet = game.mode === 'fleet';
      gunLead.on = false;
      syncAim(hud, camera, size);
      syncShips(hud, camera, size, fleet);
      syncTurrets(hud, camera, size);
      syncReactors(hud, camera, size, fleet);
      syncSight(hud);
      syncLock(hud, camera, size);
      syncThreat(hud, camera, size);
      syncHitMark(hud);
      syncFlight(hud);
      syncState(hud);
      syncWeapons(hud);
      syncAwards(hud);
      syncRespawn(hud);
      if (fleet) syncFleet(hud);
      number(hud.kills, game.kills);
      number(hud.coins, Math.round(game.earned || 0));
      const age = game.time - game.player.lastHit;
      fade(hud.flash, age >= 0 ? Math.max(0, 1 - age / 0.4) : 0);
    }

    if (game.result && game.time >= game.resultAt && game.onResult) {
      const done = game.onResult;
      game.onResult = null;
      done(game.result);
    }
  });

  return null;
}
