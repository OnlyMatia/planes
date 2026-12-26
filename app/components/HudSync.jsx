'use client';

import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { playerBolts } from './bolts.js';
import { CHARGE_RADIUS, charges } from './charges.js';
import { SHIP_CLASSES } from './classes.js';
import { FLEET, MAX_AI, MAX_TURRETS } from './modes.js';
import { game, PLAYER_BOLT_SPEED } from './game.js';
import { lock, LOCK_TIME, playerHit } from './missiles.js';
import { playWarning } from './sfx.js';
import { POSTURES, tactics } from './tactics.js';

const ARROW_LIMIT = 6;
const ARROW_RANGE = 3000;

const v = new THREE.Vector3();
const rel = new THREE.Vector3();
const lead = new THREE.Vector3();

function interceptTime(enemy, shooter, speed) {
  rel.subVectors(enemy.position, shooter);
  const a = enemy.velocity.lengthSq() - speed * speed;
  const b = 2 * rel.dot(enemy.velocity);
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
const slotViews = Array.from({ length: MAX_AI }, createProjection);
const slotDistance = new Float32Array(MAX_AI);
const nearestArrows = new Float32Array(ARROW_LIMIT);

function project(point, camera, size, out = shared) {
  v.copy(point).project(camera);
  const behind = v.z > 1;
  let x = behind ? -v.x : v.x;
  let y = behind ? -v.y : v.y;
  const onScreen = !behind && Math.abs(x) < 0.95 && Math.abs(y) < 0.92;
  if (!onScreen) {
    const m = Math.max(Math.abs(x) / 0.92, Math.abs(y) / 0.86, 0.0001);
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

function setText(el, text) {
  if (el.dataset.text === text) return;
  el.dataset.text = text;
  el.textContent = text;
}

const boltLive = new Uint8Array(playerBolts.length);
const enemyHealth = new Float32Array(MAX_AI).fill(1);
const turretHealth = new Float32Array(MAX_TURRETS).fill(1);
const hitState = { time: -1, at: -10, kills: 0, killAt: -10 };

function nearPlayerShot(target) {
  const reach = (target.hitRadius || 10) + 45;
  for (let i = 0; i < playerBolts.length; i++) {
    const b = playerBolts[i];
    if (boltLive[i] && !b.active && b.owner === -1 && b.life > 0 && b.position.distanceToSquared(target.position) < reach * reach) return true;
  }
  for (const c of charges) {
    if (c.active && c.owner === -1 && c.state === 'blast' && c.age === 0 && c.position.distanceTo(target.position) < CHARGE_RADIUS) return true;
  }
  return false;
}

function detectHits() {
  const t = game.time;
  if (t === hitState.time) return;
  if (t < hitState.time) {
    hitState.at = -10;
    hitState.killAt = -10;
    hitState.kills = game.kills;
    boltLive.fill(0);
  }
  hitState.time = t;
  for (let i = 0; i < game.enemies.length && i < MAX_AI; i++) {
    const e = game.enemies[i];
    if (e.health < enemyHealth[i] - 1e-5 && e.lastHit === t && nearPlayerShot(e)) hitState.at = t;
    enemyHealth[i] = e.health;
  }
  for (let i = 0; i < game.turrets.length && i < MAX_TURRETS; i++) {
    const tu = game.turrets[i];
    if (tu.health < turretHealth[i] - 1e-5 && nearPlayerShot(tu)) hitState.at = t;
    turretHealth[i] = tu.health;
  }
  for (let i = 0; i < playerBolts.length; i++) boltLive[i] = playerBolts[i].active ? 1 : 0;
  if (playerHit.at > hitState.at) hitState.at = playerHit.at;
  if (game.kills > hitState.kills) {
    hitState.killAt = t;
    hitState.at = t;
  }
  hitState.kills = game.kills;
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
  hud.threat.style.opacity = lit ? '1' : '0.45';
  const wait = game.flareReadyAt - game.time;
  const count = danger.count > 1 ? ` ×${danger.count}` : '';
  setText(hud.threat, `RAKETA${count} · ${Math.round(danger.distance / 10) * 10} m · ${wait > 0 ? `MAMCI ${Math.ceil(wait)} s` : 'MAMCI [F]'}`);

  const proj = project(danger.position, camera, size);
  hud.threatMark.style.opacity = lit ? '1' : '0.4';
  hud.threatMark.style.transform = `translate(${proj.sx}px, ${proj.sy}px)`;
  const [arrow, ring] = hud.threatMark.children;
  show(arrow, !proj.onScreen);
  show(ring, proj.onScreen);
  if (!proj.onScreen) arrow.style.transform = `rotate(${Math.atan2(-proj.y * size.height, proj.x * size.width)}rad)`;

  if (dt > 0 && game.time >= alarm.soundAt) {
    playWarning(danger.distance < 350);
    alarm.soundAt = game.time + 0.6 - near * 0.42;
  }
}

function syncFlight(hud) {
  const p = game.player;
  const value = THREE.MathUtils.clamp(p.throttle ?? 0.5, 0, 1);
  const best = value >= 0.4 && value <= 0.6;
  const [fill, zone] = hud.throttle.children;
  fill.style.width = `${value * 100}%`;
  fill.style.background = best ? 'rgb(110,231,183)' : 'rgba(255,255,255,0.85)';
  zone.style.background = best ? 'rgba(110,231,183,0.25)' : 'transparent';
  setText(hud.speed, `${Math.round(p.velocity.length() * 3.6)} km/h`);
}

function syncHitMark(hud) {
  const age = game.time - hitState.at;
  const kill = game.time - hitState.killAt < 0.5;
  const span = kill ? 0.5 : 0.22;
  const k = age / span;
  hud.hitMark.style.opacity = k >= 0 && k < 1 ? String(1 - k * k) : '0';
  hud.hitMark.style.color = kill ? 'rgb(255,70,45)' : 'rgb(255,255,255)';
  hud.hitMark.style.transform = `translate(-50%, -50%) scale(${(kill ? 1.25 : 0.85) + 0.25 * Math.max(0, 1 - k * 3)})`;
}

function show(el, visible) {
  el.style.opacity = visible ? '1' : '0';
}

function pips(hits) {
  let out = '';
  for (let i = 0; i < FLEET.bombHitsToWin; i++) out += i < FLEET.bombHitsToWin - hits ? '■' : '□';
  return out;
}

export default function HudSync() {
  useFrame(({ camera, size }) => {
    const hud = game.hud;
    if (!hud.crosshair) return;
    const p = game.player;
    const fleet = game.mode === 'fleet';

    show(hud.crosshair, !p.dead);
    show(hud.pointer, !p.dead);
    v.copy(p.position).addScaledVector(p.aim, 300).project(camera);
    hud.crosshair.style.transform = `translate(${(v.x * 0.5 + 0.5) * size.width}px, ${(-v.y * 0.5 + 0.5) * size.height}px) translate(-50%, -50%)`;
    v.copy(p.position).addScaledVector(p.forward, 300).project(camera);
    hud.pointer.style.transform = `translate(${(v.x * 0.5 + 0.5) * size.width}px, ${(-v.y * 0.5 + 0.5) * size.height}px)`;

    detectHits();
    if (hud.hitMark) syncHitMark(hud);
    if (hud.threat) syncThreat(hud, camera, size);
    if (hud.throttle) syncFlight(hud);

    for (let i = 0; i < game.enemies.length && i < MAX_AI; i++) {
      const e = game.enemies[i];
      if (!e.alive) continue;
      slotDistance[i] = e.position.distanceTo(p.position);
      project(e.position, camera, size, slotViews[i]);
    }
    const cutoff = fleet ? 0 : arrowCutoff();

    const boltSpeed = ((SHIP_CLASSES[game.playerClass] || SHIP_CLASSES.fighter).boltSpeed || PLAYER_BOLT_SPEED) + p.velocity.length();
    for (let i = 0; i < hud.slots.length; i++) {
      const el = hud.slots[i];
      const leadEl = hud.leads[i];
      const e = game.enemies[i];
      if (!el) continue;
      const [arrow, bar, label, ally] = el.children;
      if (!e || !e.alive || p.dead) {
        show(arrow, false);
        show(bar, false);
        show(ally, false);
        setText(label, '');
        if (leadEl) show(leadEl, false);
        continue;
      }
      const isHostile = e.team !== p.team;
      const heavy = e.role === 'heavy';
      const color = isHostile ? 'rgb(239,68,68)' : 'rgb(56,189,248)';
      const distance = slotDistance[i];
      const visible = e.playerCanSee !== false;
      const proj = slotViews[i];
      const lift = THREE.MathUtils.clamp((heavy ? 8000 : 2600) / Math.max(distance, 1), 14, 70);

      if (proj.onScreen) {
        el.style.transform = `translate(${proj.sx}px, ${proj.sy - lift}px)`;
        show(arrow, false);
        const showBar = heavy || (isHostile && visible && distance < 1500);
        show(bar, showBar);
        bar.style.width = heavy ? '72px' : '48px';
        bar.children[0].style.width = `${Math.max(0, e.health) * 100}%`;
        bar.children[0].style.background = color;
        setText(label, heavy ? `BOMBARDER · ${Math.round(distance)} m` : '');
        label.style.color = color;
        ally.style.transform = `translate(-50%, ${lift - 4}px) rotate(45deg)`;
        show(ally, !isHostile && !heavy && distance < 2000);
      } else {
        el.style.transform = `translate(${proj.sx}px, ${proj.sy}px)`;
        const showArrow = heavy || (isHostile && distance <= (fleet ? 2500 : cutoff) && distance < ARROW_RANGE);
        show(arrow, showArrow);
        arrow.style.borderLeftColor = color;
        arrow.style.transform = `translate(-50%, -50%) rotate(${Math.atan2(-proj.y, proj.x)}rad)`;
        show(bar, false);
        show(ally, false);
        setText(label, showArrow ? `${heavy ? 'BOMBARDER ' : ''}${Math.round(distance)} m` : '');
        label.style.color = color;
      }

      if (leadEl) {
        if (!isHostile || !visible || distance > 1600 || !proj.onScreen) {
          show(leadEl, false);
        } else {
          lead.copy(e.position).addScaledVector(e.velocity, interceptTime(e, p.position, boltSpeed));
          const lp = project(lead, camera, size);
          show(leadEl, lp.onScreen);
          leadEl.style.opacity = lp.onScreen ? String(THREE.MathUtils.clamp(1.4 - distance / 1600, 0.4, 1)) : '0';
          leadEl.style.transform = `translate(${lp.sx}px, ${lp.sy}px) translate(-50%, -50%)`;
        }
      }
    }

    for (let i = 0; i < hud.turretBars.length; i++) {
      const el = hud.turretBars[i];
      const tu = game.turrets[i];
      if (!el) continue;
      if (!tu || !tu.alive || p.dead) {
        show(el, false);
        continue;
      }
      const distance = tu.position.distanceTo(p.position);
      const proj = project(tu.position, camera, size);
      const visible = proj.onScreen && distance < 2600;
      show(el, visible);
      if (visible) {
        el.style.transform = `translate(${proj.sx}px, ${proj.sy - 18}px) translate(-50%, -50%)`;
        el.children[0].style.width = `${Math.max(0, tu.health) * 100}%`;
        el.children[0].style.background = tu.team !== p.team ? 'rgb(251,146,60)' : 'rgb(56,189,248)';
      }
    }

    for (let i = 0; i < hud.weak.length; i++) {
      const el = hud.weak[i];
      const c = game.capitals[i];
      if (!el) continue;
      if (!fleet || !c || c.destroyed || p.dead) {
        show(el, false);
        continue;
      }
      const enemy = c.team !== p.team;
      const color = enemy ? 'rgb(239,68,68)' : 'rgb(56,189,248)';
      const proj = project(c.weakPoint, camera, size);
      show(el, true);
      el.style.transform = `translate(${proj.sx}px, ${proj.sy}px)`;
      el.children[0].style.borderColor = color;
      el.children[1].style.color = color;
      el.children[1].textContent = `${enemy ? 'CILJ BOMBARDIRANJA' : 'BRANI REAKTOR'} · ${Math.round(c.weakPoint.distanceTo(p.position))} m`;
    }

    if (hud.lock) {
      const target = lock.target;
      const proj = target && target.alive && !p.dead ? project(target.position, camera, size) : null;
      if (!proj || !proj.onScreen) {
        show(hud.lock, false);
      } else {
        show(hud.lock, true);
        hud.lock.style.transform = `translate(${proj.sx}px, ${proj.sy}px)`;
        const svg = hud.lock.children[0];
        svg.children[1].setAttribute('stroke-dashoffset', String(138.2 * (1 - lock.progress)));
        svg.children[2].setAttribute('opacity', lock.locked ? '1' : '0');
        svg.style.transform = lock.locked ? `translate(-50%, -50%) rotate(${(game.time * 90) % 360}deg)` : '';
        hud.lock.children[1].textContent = lock.locked ? 'ZAKLJUČANO' : `${Math.ceil((1 - lock.progress) * LOCK_TIME)} s`;
      }
    }

    if (hud.missile) {
      const special = (SHIP_CLASSES[game.playerClass] || SHIP_CLASSES.fighter).special;
      if (special === 'charge') {
        const wait = game.chargeReadyAt - game.time;
        setText(hud.missile, wait > 0 ? `Naboj: ${wait.toFixed(1)} s` : 'Naboj: spreman');
      } else {
        const wait = game.missileReadyAt - game.time;
        setText(hud.missile, wait > 0 ? `Raketa: ${wait.toFixed(1)} s` : lock.locked ? 'Raketa: spremna · ZAKLJUČANO' : 'Raketa: spremna');
      }
    }

    if (hud.flare) {
      const wait = game.flareReadyAt - game.time;
      setText(hud.flare, wait > 0 ? `Mamci: ${wait.toFixed(1)} s` : 'Mamci: spremni [F]');
    }

    if (hud.status) {
      if (fleet && game.capitals.length === 2) {
        const own = game.capitals.find((c) => c.team === p.team);
        const foe = game.capitals.find((c) => c.team !== p.team);
        const plan = tactics.teams[p.team];
        const fresh = plan && game.time - plan.changedAt < 4;
        const posture = plan ? `<span class="${fresh ? 'text-amber-300' : 'text-white/60'}">Tim: ${POSTURES[plan.posture].name} · ${plan.counts.attack} napad · ${plan.counts.escort} pratnja · ${plan.counts.defend} obrana</span>` : '';
        hud.status.innerHTML = `<span class="text-sky-300">Tvoj brod ${pips(own.hits)}</span><span class="text-white/40">vs</span><span class="text-red-300">Neprijatelj ${pips(foe.hits)}</span>${posture}`;
      } else {
        hud.status.innerHTML = '';
      }
    }

    if (hud.respawn) {
      if (p.dead && !game.result) {
        show(hud.respawn, true);
        hud.respawn.textContent = `Uništen · ponovno za ${Math.max(0, Math.ceil(p.respawnAt - game.time))} s`;
      } else {
        show(hud.respawn, false);
      }
    }

    hud.kills.textContent = String(game.kills);
    hud.shield.style.width = `${p.shield * 100}%`;
    hud.flash.style.opacity = String(Math.max(0, 1 - (game.time - p.lastHit) / 0.4));

    if (game.result && game.time >= game.resultAt && game.onResult) {
      const cb = game.onResult;
      game.onResult = null;
      cb(game.result);
    }
  });

  return null;
}
