import * as THREE from 'three';
import { game } from './game.js';
import { fade, show } from './mapHud.js';

const DEG = 180 / Math.PI;
const STEP = 10;
const LEVEL_BANK = 3;
const LEVEL_CLIMB = 2;

const forward = new THREE.Vector3();
const right = new THREE.Vector3();
const up = new THREE.Vector3();
const flat = new THREE.Vector3();
const wing = new THREE.Vector3();
const state = { ladder: 0, turn: 1e9, slide: 1e9, bank: 1e9, level: null, zoomed: 0 };

export function resetHorizon() {
  state.ladder = 0;
  state.turn = 1e9;
  state.slide = 1e9;
  state.bank = 1e9;
  state.level = null;
}

function rebuild(hud, perDegree) {
  let path = '';
  let dive = '';
  for (let a = -80; a <= 80; a += STEP) {
    if (a === 0) continue;
    const y = (-a * perDegree).toFixed(1);
    const tick = a > 0 ? 7 : -7;
    const line = `M-92 ${y} H-50 M50 ${y} H92 M-92 ${y} v${tick} M92 ${y} v${tick} `;
    if (a > 0) path += line;
    else dive += line;
  }
  hud.ladderUp.setAttribute('d', path);
  hud.ladderDown.setAttribute('d', dive);
  for (const label of hud.ladderLabels.children) {
    const a = Number(label.dataset.angle);
    label.setAttribute('y', (-a * perDegree + 4).toFixed(1));
  }
  state.ladder = perDegree;
}

export function syncHorizon(hud, camera, size) {
  if (!hud.horizon) return;
  const p = game.player;
  show(hud.horizon, !p.dead);
  if (p.dead) return;
  const perDegree = size.height / 2 / Math.tan((camera.fov * Math.PI) / 360) / DEG;
  if (Math.abs(perDegree - state.ladder) > state.ladder * 0.015) rebuild(hud, perDegree);

  const e = camera.matrixWorld.elements;
  right.set(e[0], e[1], e[2]);
  up.set(e[4], e[5], e[6]);
  forward.set(-e[8], -e[9], -e[10]);
  flat.set(-forward.z, 0, forward.x);
  if (flat.lengthSq() < 1e-4) flat.copy(right).setY(0);
  flat.normalize();
  const turn = Math.atan2(-flat.dot(up), flat.dot(right)) * DEG;
  const slide = Math.asin(THREE.MathUtils.clamp(forward.y, -1, 1)) * DEG * perDegree;
  if (Math.abs(turn - state.turn) > 0.05 || Math.abs(slide - state.slide) > 0.2) {
    state.turn = turn;
    state.slide = slide;
    hud.ladder.setAttribute('transform', `rotate(${turn.toFixed(2)}) translate(0 ${slide.toFixed(1)})`);
  }

  wing.set(-1, 0, 0).applyQuaternion(p.hitQuat);
  const bank = Math.atan2(-wing.dot(up), wing.dot(right)) * DEG;
  if (Math.abs(bank - state.bank) > 0.1) {
    state.bank = bank;
    hud.wings.setAttribute('transform', `rotate(${bank.toFixed(2)})`);
  }
  const tilt = Math.asin(THREE.MathUtils.clamp(wing.y, -1, 1)) * DEG;
  const climb = Math.asin(THREE.MathUtils.clamp(p.forward.y, -1, 1)) * DEG;
  wing.set(0, 1, 0).applyQuaternion(p.hitQuat);
  const level = Math.abs(tilt) < LEVEL_BANK && Math.abs(climb) < LEVEL_CLIMB && wing.y > 0 ? 'level' : Math.abs(tilt) < LEVEL_BANK && wing.y > 0 ? 'wings' : 'off';
  if (level !== state.level) {
    state.level = level;
    hud.horizon.style.color = level === 'level' ? 'rgb(122,240,160)' : 'rgb(214,240,226)';
    hud.wings.style.color = level === 'off' ? 'rgb(255,217,138)' : 'rgb(122,240,160)';
    hud.levelText.style.opacity = level === 'level' ? 1 : 0;
  }
  fade(hud.ladderGroup, 1 - 0.75 * p.zoom);
}
