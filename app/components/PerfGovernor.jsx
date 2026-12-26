'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { game } from './game.js';
import { QUALITY, settings } from './settings.js';

const LEVELS = [1, 0.85, 0.72, 0.6, 0.5];
const SAMPLE = 45;
const MIN_DPR = 0.6;
const SLOW = 1 / 50;
const FAST = 1 / 57;

export default function PerfGovernor({ quality }) {
  const setDpr = useThree((s) => s.setDpr);
  const get = useThree((s) => s.get);
  const state = useRef({ level: 0, times: new Float32Array(SAMPLE), count: 0, wait: 3, good: 0, ceiling: 0, retryAt: 0, clock: 0 });

  useEffect(() => {
    const s = state.current;
    s.level = 0;
    s.ceiling = 0;
    s.count = 0;
    s.good = 0;
    s.wait = 3;
  }, [quality]);

  useFrame((_, delta) => {
    const s = state.current;
    s.clock += Math.min(delta, 0.1);
    const base = Math.min(window.devicePixelRatio || 1, QUALITY[settings.quality].dpr);
    const target = Math.max(MIN_DPR, base * LEVELS[s.level]);
    if (Math.abs(get().viewport.dpr - target) > 0.01) {
      setDpr(target);
      s.wait = 1.5;
      s.count = 0;
      return;
    }
    if (game.paused || delta > 0.25) {
      s.count = 0;
      return;
    }
    if (s.wait > 0) {
      s.wait -= delta;
      s.count = 0;
      return;
    }
    s.times[s.count++] = delta;
    if (s.count < SAMPLE) return;
    s.count = 0;
    s.times.sort();
    const median = s.times[SAMPLE >> 1];
    let next = s.level;
    if (median > SLOW) {
      s.good = 0;
      if (s.level < LEVELS.length - 1) {
        next = Math.min(LEVELS.length - 1, s.level + (median > 1 / 32 ? 2 : 1));
        s.ceiling = next;
        s.retryAt = s.clock + 45;
      }
    } else if (median < FAST) {
      s.good += 1;
      if (s.good >= 8 && s.level > 0 && (s.level > s.ceiling || s.clock > s.retryAt)) {
        next = s.level - 1;
        s.good = 0;
      }
    }
    if (next !== s.level) {
      s.level = next;
    }
  });

  return null;
}
