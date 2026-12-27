import { playBeep, playExplosion } from './sfx.js';
import { camPos, deafen, duck, gate, live, pick, play, vary } from './sfxCore.js';

const FAR = 130;

export function playShot(gun, position, id = 0) {
  if (!live()) return;
  if (!position) {
    if (gun === 'launcher') {
      play('rocket', null, { gain: 0.42, rate: 1.25, bus: 'gun', priority: 2, limit: 2 });
      play('shotHeavy0', null, { gain: 0.4, rate: 0.7, bus: 'gun', priority: 2 });
    } else if (gun === 'sniper') play('shotSniper', null, { gain: 0.95, rate: vary(0.02), bus: 'gun', priority: 3, echo: 0.4, limit: 2 });
    else if (gun === 'lmg') play(pick('shotHeavy', 2), null, { gain: 0.62, rate: vary(0.03), bus: 'gun', priority: 2, echo: 0.08, limit: 5 });
    else play(pick('shotRifle', 3), null, { gain: 0.58, rate: vary(0.03), bus: 'gun', priority: 2, echo: 0.09, limit: 5 });
    duck('world', 0.72, 0, 0.09, 0.25);
    return;
  }
  const d = camPos.distanceTo(position);
  if (d > FAR) {
    if (gate(`far${id}`, 0.085)) play(pick('shotFar', 2), position, { gain: 0.9, rate: vary(0.08), ref: 40, max: 900, priority: 0, echo: 0.2, limit: 5 });
    return;
  }
  const name = gun === 'lmg' ? pick('shotHeavy', 2) : pick('shotRifle', 3);
  play(name, position, { gain: 0.8, rate: vary(0.05), ref: 9, max: 400, priority: d < 40 ? 1 : 0, echo: 0.16, limit: 5, tone: 2600 + 16000 * Math.exp(-d / 45) });
}

export function playWhiz(position) {
  if (!gate('whiz', 0.05)) return;
  play(pick('snap', 3), position, { gain: 0.42, rate: vary(0.12), ref: 3, max: 60, priority: 1, hrtf: true, lag: 0, limit: 4 });
}

export function playImpact(kind, position) {
  if (!live() || camPos.distanceToSquared(position) > 4900 || !gate('impact', 0.035)) return;
  const name = kind === 'metal' ? pick('metal', 3) : kind === 'dirt' ? pick('hitDirt', 2) : pick('hitStone', 2);
  play(name, position, { gain: kind === 'metal' ? 0.3 : 0.5, rate: vary(0.14) * (kind === 'metal' ? 1.35 : 1), ref: 5, max: 90, priority: 0, limit: 4 });
}

export function playBlast(kind, position) {
  playExplosion(position, kind === 'bomb' ? 1.5 : kind === 'rocket' ? 0.95 : 0.8);
  if (!live()) return;
  const d = camPos.distanceTo(position);
  if (d < 11) deafen(0.62 * (1 - d / 14));
}

export function playBounce(position) {
  if (gate('bounce', 0.08)) play('clink', position, { gain: 0.45, rate: vary(0.1), ref: 4, max: 60, priority: 0 });
}

export function playStep(position, hard, speed) {
  if (!live()) return;
  const loud = Math.min(1, speed / 6.5);
  const name = pick(hard ? 'stepHard' : 'stepGrass', 3);
  if (!position) play(name, null, { gain: (hard ? 0.13 : 0.15) * (0.35 + 0.65 * loud), rate: vary(0.08), priority: 1, limit: 3 });
  else play(name, position, { gain: 0.42 * (0.4 + 0.6 * loud), rate: vary(0.1), ref: 4, max: 34, priority: 0, limit: 4 });
}

export function playHurt(amount) {
  if (!gate('hurt', 0.09)) return;
  play('thud', null, { gain: Math.min(0.7, 0.35 + amount / 120), rate: vary(0.08), priority: 3, bus: 'gun' });
}

export function playKit(what, length = 2) {
  if (!live()) return;
  const soft = { gain: 0.34, rate: vary(0.05), priority: 2, bus: 'gun' };
  if (what === 'swap') {
    play('magOut', null, { ...soft, gain: 0.22, rate: 0.85 });
    play('bolt', null, { ...soft, gain: 0.2, delay: 0.28 });
  } else if (what === 'pin') play('clink', null, { ...soft, gain: 0.24, rate: 1.5 });
  else if (what === 'rocket') {
    play('magOut', null, { ...soft, rate: 0.7, delay: length * 0.2 });
    play('magIn', null, { ...soft, rate: 0.62, gain: 0.44, delay: length * 0.62 });
    play('bolt', null, { ...soft, rate: 0.75, delay: length * 0.86 });
  } else {
    play('magOut', null, { ...soft, delay: length * 0.2 });
    play('magIn', null, { ...soft, gain: 0.42, delay: length * 0.58 });
    play('bolt', null, { ...soft, delay: length * 0.82 });
  }
}

export function playThrow() {
  play('whoosh', null, { gain: 0.16, rate: 1.7, priority: 1, bus: 'gun' });
}

export function playEmpty() {
  if (gate('empty', 0.15)) play('dryFire', null, { gain: 0.35, priority: 2, bus: 'gun' });
}

export function playPickup() {
  play('magIn', null, { gain: 0.32, rate: 1.2, priority: 2, bus: 'gun' });
}

export function playRadio() {
  play('squelch', null, { gain: 0.3, priority: 3, bus: 'cockpit' });
}

export function playMark(down, head) {
  if (!live()) return;
  playBeep(down ? 880 : 1500, down ? 0.09 : 0.03, down ? 0.09 : 0.05);
  if (down && head) playBeep(1320, 0.12, 0.07);
}

export function playSector() {
  playBeep(660, 0.16, 0.1);
  setTimeout(() => playBeep(990, 0.32, 0.1), 170);
}

export function playJetPass(position) {
  play('flyby0', position, { gain: 1, ref: 90, max: 4000, priority: 4, lag: 0 });
}
