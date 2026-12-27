'use client';

import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import { game } from './game.js';
import { field } from './infantry.js';
import { setMusicEnergy } from './music.js';

const NEAR = 1700;
const NEAR_SQ = NEAR * NEAR;

function battle() {
  const me = field.me;
  let level = 0.24;
  if (field.time - me.lastHit < 5) level += 0.4;
  if (field.time - (me.loud || -9) < 3) level += 0.3;
  if (field.contested) level += 0.15;
  for (const s of field.soldiers) if (s.alive && s.team !== me.team && (s.u - me.u) ** 2 + (s.v - me.v) ** 2 < 3600) level += 0.05;
  return Math.min(1, level);
}

function danger() {
  const p = game.player;
  if (p.dead) return 0.35;
  if (field.active) return battle();
  let level = 0.22;
  if (p.incoming) level += 0.4;
  if (game.input.firing) level += 0.35;
  if (game.time - p.lastHit < 5) level += 0.45;
  for (const e of game.enemies) {
    if (!e.alive || e.team === p.team) continue;
    const d = e.position.distanceToSquared(p.position);
    if (d < NEAR_SQ) level += 0.14;
    if (e.target === p) level += 0.18;
  }
  for (const t of game.turrets) if (t.alive && t.team !== p.team && t.target === p) level += 0.15;
  return Math.min(1, level);
}

export default function MusicMood() {
  const state = useRef({ at: 0, value: 0.4 });
  useFrame((_, delta) => {
    const s = state.current;
    if (game.paused) return;
    s.at -= delta;
    if (s.at > 0) return;
    s.at = 0.4;
    const goal = danger();
    s.value += (goal - s.value) * (goal > s.value ? 0.45 : 0.06);
    setMusicEnergy(s.value);
  });
  return null;
}
