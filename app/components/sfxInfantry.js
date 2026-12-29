import { playBeep, playExplosion } from './sfx.js';
import { field, place } from './infantry.js';
import { camPos, deafen, duck, gate, live, pick, play, vary } from './sfxCore.js';

const FAR = 130;
const beepAt = { x: 0, y: 0, z: 0 };

export function playShot(gun, position, id = 0) {
  if (!live()) return;
  if (!position) {
    if (gun === 'silent' || gun === 'smg' || gun === 'hush') {
      play(gun === 'hush' ? 'shotHush1' : 'shotHush0', null, { gain: gun === 'smg' ? 0.34 : gun === 'hush' ? 0.5 : 0.42, rate: (gun === 'smg' ? 1.18 : 1) * vary(0.04), bus: 'gun', priority: 2, limit: 5 });
      return;
    }
    if (gun === 'heavy') {
      play('shotSniper', null, { gain: 1, rate: 0.78 * vary(0.02), bus: 'gun', priority: 3, echo: 0.5, limit: 2 });
      play('shotHeavy0', null, { gain: 0.6, rate: 0.6, bus: 'gun', priority: 2 });
    } else if (gun === 'shotgun') {
      play('shotHeavy1', null, { gain: 0.85, rate: 0.72 * vary(0.04), bus: 'gun', priority: 3, echo: 0.2, limit: 3 });
      play('bolt', null, { gain: 0.22, rate: 0.9, bus: 'gun', priority: 1, delay: 0.3 });
    } else if (gun === 'golden') {
      play('shotSniper', null, { gain: 0.7, rate: 1.08 * vary(0.03), bus: 'gun', priority: 3, echo: 0.24, limit: 3 });
      play('clink', null, { gain: 0.2, rate: 1.9, bus: 'gun', priority: 1 });
    } else if (gun === 'pistol') play('shotRifle0', null, { gain: 0.5, rate: 1.42 * vary(0.04), bus: 'gun', priority: 2, echo: 0.1, limit: 4 });
    else if (gun === 'magnum') {
      play('shotHeavy1', null, { gain: 0.8, rate: 1.16 * vary(0.03), bus: 'gun', priority: 3, echo: 0.22, limit: 3 });
    } else if (gun === 'marks') play('shotSniper', null, { gain: 0.6, rate: 1.24 * vary(0.03), bus: 'gun', priority: 2, echo: 0.2, limit: 4 });
    else if (gun === 'launcher') {
      play('rocket', null, { gain: 0.42, rate: 1.25, bus: 'gun', priority: 2, limit: 2 });
      play('shotHeavy0', null, { gain: 0.4, rate: 0.7, bus: 'gun', priority: 2 });
    } else if (gun === 'sniper') play('shotSniper', null, { gain: 0.95, rate: vary(0.02), bus: 'gun', priority: 3, echo: 0.4, limit: 2 });
    else if (gun === 'lmg') play(pick('shotHeavy', 2), null, { gain: 0.62, rate: vary(0.03), bus: 'gun', priority: 2, echo: 0.08, limit: 5 });
    else play(pick('shotRifle', 3), null, { gain: 0.58, rate: vary(0.03), bus: 'gun', priority: 2, echo: 0.09, limit: 5 });
    duck('world', 0.72, 0, 0.09, 0.25);
    return;
  }
  const d = camPos.distanceTo(position);
  if (gun === 'silent' || gun === 'smg' || gun === 'hush') {
    if (d < 12) play('shotHush0', position, { gain: 0.16, rate: vary(0.06), ref: 3, max: 14, priority: 0, limit: 4 });
    return;
  }
  if (d > FAR) {
    if (gate(`far${id}`, 0.085)) play(pick('shotFar', 2), position, { gain: 0.9, rate: vary(0.08), ref: 40, max: 900, priority: 0, echo: 0.2, limit: 5 });
    return;
  }
  const name = gun === 'lmg' || gun === 'shotgun' || gun === 'magnum' ? pick('shotHeavy', 2) : gun === 'marks' || gun === 'golden' || gun === 'heavy' || gun === 'sniper' ? 'shotSniper' : pick('shotRifle', 3);
  play(name, position, { gain: 0.8, rate: vary(0.05) * (gun === 'pistol' ? 1.4 : gun === 'magnum' ? 1.15 : 1), ref: 9, max: 400, priority: d < 40 ? 1 : 0, echo: 0.16, limit: 5, tone: 2600 + 16000 * Math.exp(-d / 45) });
}

export function playWhiz(position) {
  if (!gate('whiz', 0.05)) return;
  play(pick('snap', 3), position, { gain: 0.42, rate: vary(0.12), ref: 3, max: 60, priority: 1, hrtf: true, lag: 0, limit: 4 });
}

export function playImpact(kind, position) {
  if (!live() || camPos.distanceToSquared(position) > 4900 || !gate('impact', 0.035)) return;
  const name = kind === 'metal' ? pick('metal', 3) : kind === 'stone' ? pick('hitStone', 2) : pick('hitDirt', 2);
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
  const soft = field.task?.squads ? 0.42 : 1;
  const name = pick(hard ? 'stepHard' : 'stepGrass', 3);
  if (!position) play(name, null, { gain: soft * (hard ? 0.13 : 0.15) * (0.35 + 0.65 * loud), rate: vary(0.08), priority: 1, limit: 3 });
  else play(name, position, { gain: soft * 0.42 * (0.4 + 0.6 * loud), rate: vary(0.1), ref: 4, max: 34, priority: 0, limit: 4 });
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

export function playFlame(position) {
  if (!live() || !gate(position ? 'flameFar' : 'flame', position ? 0.34 : 0.26)) return;
  play(pick('flames', 2), position, { gain: position ? 0.9 : 0.42, rate: 1.25 * vary(0.08), ref: 9, max: 140, priority: 2, bus: position ? 'world' : 'gun', limit: 7 });
}

export function playBurn(position) {
  if (!live() || !gate('burn', 0.5)) return;
  play(pick('flames', 2), position, { gain: 0.75, rate: 0.82 * vary(0.08), ref: 6, max: 90, priority: 0, limit: 5 });
}

export function playHeal() {
  if (!live()) return;
  play('magIn', null, { gain: 0.3, rate: 1.5, priority: 2, bus: 'gun' });
  playBeep(620, 0.1, 0.05);
  setTimeout(() => playBeep(930, 0.18, 0.05), 110);
}

export function playPop(spot) {
  if (!live()) return;
  const p = { ...place(spot.u, spot.y, spot.v, beepAt) };
  play('clink', p, { gain: 0.6, rate: 1.2, ref: 6, max: 90, priority: 1 });
  play(pick('flames', 2), p, { gain: 0.8, rate: 2.1, ref: 7, max: 90, priority: 1, limit: 4 });
}

export function playFlash(spot) {
  if (!live()) return;
  const p = { ...place(spot.u, spot.y, spot.v, beepAt) };
  play('shotHeavy0', p, { gain: 1, rate: 1.5, ref: 14, max: 260, priority: 3, echo: 0.3 });
}

export function playRinging(share) {
  if (!live()) return;
  deafen(0.55 * share);
  playBeep(3100, 1.6 * share, 0.035);
}

export function playCanopy(position) {
  if (!live()) return;
  play('whoosh', position, { gain: 0.5, rate: 0.8, ref: 12, max: 160, priority: 2 });
  play('thud', position, { gain: 0.5, rate: 0.55, ref: 12, max: 160, priority: 2, delay: 0.12 });
}

export function playThrow() {
  play('whoosh', null, { gain: 0.16, rate: 1.7, priority: 1, bus: 'gun' });
}

export function playSlash(hit) {
  if (!live()) return;
  play('whoosh', null, { gain: 0.24, rate: 2.2 * vary(0.08), priority: 2, bus: 'gun' });
  if (hit) play('thud', null, { gain: 0.42, rate: 1.5, priority: 2, bus: 'gun', delay: 0.02 });
}

const CLICKS = { karambit: [[0, 2.7, 0.1], [0.3, 3, 0.08]], flip: [[0, 2.2, 0.16], [0.07, 1.7, 0.2]], bayonet: [[0, 1.9, 0.12]], butterfly: [[0, 2.5, 0.16], [0.12, 2.9, 0.14], [0.26, 2.3, 0.16], [0.42, 2.7, 0.14], [0.56, 2.1, 0.2]] };

export function playSpin(kind, wait = 0) {
  if (!live()) return;
  for (const [at, rate, gain] of CLICKS[kind] || []) play('clink', null, { gain, rate: rate * vary(0.05), priority: 2, bus: 'gun', delay: wait + at });
  play('whoosh', null, { gain: 0.09, rate: 2.6, priority: 1, bus: 'gun', delay: wait });
}

export function playGate(spot, opens) {
  if (!live()) return;
  const p = { ...place(spot.u, spot.y, spot.v, beepAt) };
  play('bolt', p, { gain: 0.9, rate: 0.5, ref: 9, max: 120, priority: 2 });
  play('hitStone0', p, { gain: 0.55, rate: opens ? 0.34 : 0.28, ref: 9, max: 120, priority: 2, delay: 0.12 });
  play('thud', p, { gain: 0.8, rate: opens ? 0.6 : 0.46, ref: 9, max: 120, priority: 2, delay: 0.95 });
}

export function playEmpty() {
  if (gate('empty', 0.15)) play('dryFire', null, { gain: 0.35, priority: 2, bus: 'gun' });
}

export function playPickup() {
  play('magIn', null, { gain: 0.32, rate: 1.2, priority: 2, bus: 'gun' });
}

export function playChest() {
  if (!live()) return;
  play('bolt', null, { gain: 0.3, rate: 0.6, priority: 2, bus: 'gun' });
  play('magIn', null, { gain: 0.34, rate: 0.5, priority: 2, bus: 'gun', delay: 0.32 });
}

export function playFuse(spot) {
  if (!live()) return;
  const p = place(spot.u, 0, spot.v, beepAt);
  p.y = camPos.y - 1;
  play('clink', p, { gain: 0.8, rate: 2.1, ref: 9, max: 90, priority: 2 });
}

export function playBombSet(spot) {
  if (!live()) return;
  const p = place(spot.u, 0, spot.v, beepAt);
  p.y = camPos.y - 1;
  for (const [delay, rate] of [[0, 1.5], [0.13, 1.9], [0.26, 2.5]]) play('clink', p, { gain: 0.95, rate, ref: 14, max: 160, priority: 3, delay });
}

export function playDig(stuff) {
  if (!live()) return;
  const name = stuff === 'dirt' || stuff === 'cloth' ? 'hitDirt0' : stuff === 'wood' ? 'thud' : 'hitStone0';
  play(name, null, { gain: 0.5, rate: 0.72 + Math.random() * 0.16, priority: 2, bus: 'gun' });
}

export function playClang(position, force) {
  if (!live() || !gate('clang', 0.12)) return;
  play('hitStone0', position, { gain: Math.min(1, 0.35 + force * 0.09), rate: 0.42, ref: 12, max: 220, priority: 2 });
  play('clink', position, { gain: 0.6, rate: 0.4, ref: 12, max: 220, priority: 1 });
}

export function playCannon(position, own) {
  playExplosion(position, 0.7);
  if (!live()) return;
  play('thud', own ? null : position, { gain: 1, rate: 0.62, ref: 18, max: 400, priority: 3, bus: 'gun' });
}

export function playTreeFall(position, size) {
  if (!live()) return;
  play('hitDirt0', position, { gain: 1, rate: 0.42, ref: 14, max: 260, priority: 2 });
  play('thud', position, { gain: 1, rate: 0.5 - Math.min(0.2, size * 0.4), ref: 16, max: 260, priority: 2 });
}

export function playCollapse(position, size) {
  if (!live() || !gate('collapse', 0.05)) return;
  play('hitStone0', position, { gain: 0.8 + size * 0.2, rate: 0.62 - size * 0.3, ref: 10 + size * 30, max: 240 + size * 400, priority: 2 });
  play('hitDirt0', position, { gain: 0.7 + size * 0.3, rate: 0.5 - size * 0.2, ref: 10 + size * 30, max: 240 + size * 400, priority: 2, delay: 0.08 });
  if (size > 0.4) for (const delay of [0.35, 0.8, 1.3]) play('thud', position, { gain: 0.9, rate: 0.34 + Math.random() * 0.12, ref: 34, max: 600, priority: 2, delay });
}

export function playGlass(position) {
  if (!live() || !gate('glass', 0.06)) return;
  for (const [delay, rate] of [[0, 2.3], [0.05, 2.9], [0.12, 2.6], [0.2, 3.3]]) play('clink', position, { gain: 0.55, rate: rate * vary(0.08), ref: 8, max: 120, priority: 2, delay });
}

export function playCrack(position) {
  if (!live()) return;
  play('hitStone0', position, { gain: 0.9, rate: 0.55, ref: 12, max: 240, priority: 2 });
  play('dryFire', position, { gain: 0.8, rate: 0.4, ref: 12, max: 240, priority: 1, delay: 0.09 });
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
