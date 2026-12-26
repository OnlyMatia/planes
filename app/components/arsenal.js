import { game } from './game.js';
import { playDry, playOverheat } from './sfx.js';

export const OVERHEAT_RELEASE = 0.35;
const COOL_DELAY = 0.4;
const FIRING_COOL = 0.2;
const TRICKLE_DELAY = 6;
const TRICKLE_RATE = 0.04;
const DENY_GAP = 0.45;
const FRAME_CREDIT = 0.05;

export const feedback = { gun: -10, missile: -10, aux: -10, flares: -10 };

export function deny(body, slot) {
  if (body.kind !== 'player') return;
  const t = game.time;
  if (t >= feedback[slot] && t - feedback[slot] < DENY_GAP) return;
  feedback[slot] = t;
  playDry();
}

export function resetArsenal(body) {
  const fit = body.fit;
  body.ammo = {
    rounds: fit.gun.rounds,
    heat: 0,
    overheated: false,
    nextShot: 0,
    lastShot: -100,
    trickle: 0,
    missiles: fit.missile.count,
    missileReadyAt: 0,
    missileReload: 0,
    aux: fit.aux.count,
    auxReadyAt: 0,
    auxReload: 0,
    flares: fit.flares.count,
    flareReadyAt: 0,
    flareReload: 0,
  };
  body.jamUntil = 0;
  if (body.kind === 'player') feedback.gun = feedback.missile = feedback.aux = feedback.flares = -10;
}

function restock(a, stock, progress, max, seconds, dt) {
  if (a[stock] >= max || !seconds) {
    a[progress] = 0;
    return;
  }
  a[progress] += dt / seconds;
  if (a[progress] < 1) return;
  a[progress] = 0;
  a[stock] = Math.min(max, a[stock] + 1);
}

export function updateArsenal(body, dt) {
  const a = body.ammo;
  const fit = body.fit;
  if (!a || !fit || dt <= 0) return;
  const idle = game.time - a.lastShot;
  if (a.heat > 0) {
    const rate = a.overheated || idle > COOL_DELAY ? 1 : FIRING_COOL;
    a.heat = Math.max(0, a.heat - fit.gun.cooling * rate * dt);
    if (a.overheated && a.heat <= OVERHEAT_RELEASE) a.overheated = false;
  }
  if (idle > TRICKLE_DELAY && a.rounds < fit.gun.rounds) {
    a.trickle += fit.gun.rounds * TRICKLE_RATE * dt;
    const whole = Math.floor(a.trickle);
    a.trickle -= whole;
    a.rounds = Math.min(fit.gun.rounds, a.rounds + whole);
  }
  restock(a, 'missiles', 'missileReload', fit.missile.count, fit.missile.reload, dt);
  restock(a, 'aux', 'auxReload', fit.aux.count, fit.aux.reload, dt);
  restock(a, 'flares', 'flareReload', fit.flares.count, fit.flares.reload, dt);
}

export function consumeGun(body) {
  const a = body.ammo;
  if (!a || !body.fit) return false;
  if (a.overheated || a.rounds < 1) {
    deny(body, 'gun');
    return false;
  }
  const t = game.time;
  if (t < a.nextShot) return false;
  const gun = body.fit.gun;
  const late = t - a.nextShot;
  a.nextShot = t + gun.interval - (late < FRAME_CREDIT ? late : 0);
  a.lastShot = t;
  a.rounds -= 1;
  a.heat += gun.heat;
  if (a.heat >= 1 - 1e-6) {
    a.heat = 1;
    a.overheated = true;
    if (body.kind === 'player') playOverheat();
  }
  return true;
}

function draw(body, slot, stock, ready, cooldown, amount) {
  const a = body.ammo;
  if (!a || a[stock] < 1 || game.time < a[ready]) {
    deny(body, slot);
    return 0;
  }
  const taken = Math.min(amount, a[stock]);
  a[stock] -= taken;
  a[ready] = game.time + cooldown;
  return taken;
}

export function takeMissile(body) {
  return draw(body, 'missile', 'missiles', 'missileReadyAt', body.fit.missile.cooldown || 1, 1);
}

export function takeAux(body) {
  return draw(body, 'aux', 'aux', 'auxReadyAt', body.fit.aux.cooldown || 1, body.fit.aux.perUse || 1);
}

export function takeFlares(body) {
  return draw(body, 'flares', 'flares', 'flareReadyAt', body.fit.flares.cooldown, 1);
}

export function hasMissile(body) {
  const a = body.ammo;
  return !!a && a.missiles >= 1 && game.time >= a.missileReadyAt;
}

export function hasAux(body) {
  const a = body.ammo;
  return !!a && !!body.fit && body.fit.aux.active === true && a.aux >= 1 && game.time >= a.auxReadyAt;
}

export function hasFlares(body) {
  const a = body.ammo;
  return !!a && a.flares >= 1 && game.time >= a.flareReadyAt;
}

export function isJamming(body) {
  return (body.jamUntil || 0) > game.time;
}
