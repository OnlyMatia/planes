'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { game } from './game.js';
import { QUALITY, settings } from './settings.js';

const KEY = 'storm-wings-scale';
const LEVELS = [1, 0.85, 0.72, 0.6, 0.5];
const SAMPLE = 90;
const MIN_DPR = 0.6;
const SLOW = 1 / 48;
const FAST = 1 / 57;

function recall(quality) {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) || '{}');
    const level = saved[quality];
    return Number.isInteger(level) && level >= 0 && level < LEVELS.length ? level : 0;
  } catch {
    return 0;
  }
}

function remember(quality, level) {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) || '{}');
    saved[quality] = level;
    window.localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {}
}

export default function PerfGovernor({ quality }) {
  const setDpr = useThree((s) => s.setDpr);
  const get = useThree((s) => s.get);
  const state = useRef({ level: 0, times: new Float32Array(SAMPLE), count: 0, wait: 3, good: 0, slow: 0, patience: 60, retryAt: 0, clock: 0 });

  useEffect(() => {
    const s = state.current;
    s.level = recall(quality);
    s.count = 0;
    s.good = 0;
    s.slow = 0;
    s.wait = 3;
    s.patience = 60;
    s.retryAt = s.clock + 60;
  }, [quality]);

  useFrame((_, delta) => {
    const s = state.current;
    s.clock += Math.min(delta, 0.1);
    const base = Math.min(window.devicePixelRatio || 1, QUALITY[settings.quality].dpr);
    const target = Math.max(MIN_DPR, base * LEVELS[s.level]);
    if (Math.abs(get().viewport.dpr - target) > 0.01) {
      setDpr(target);
      s.wait = 2.5;
      s.count = 0;
      return;
    }
    if (game.paused) {
      s.count = 0;
      s.slow = 0;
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
      s.slow += median > 1 / 32 ? 2 : 1;
      if (s.slow >= 2 && s.level < LEVELS.length - 1) {
        next = Math.min(LEVELS.length - 1, s.level + (median > 1 / 32 ? 2 : 1));
        s.slow = 0;
        s.patience = Math.min(600, s.patience * 2);
        s.retryAt = s.clock + s.patience;
      }
    } else {
      s.slow = 0;
      s.good = median < FAST ? s.good + 1 : 0;
      if (s.good >= 10 && s.level > 0 && s.clock > s.retryAt) {
        next = s.level - 1;
        s.good = 0;
      }
    }
    if (next !== s.level) {
      s.level = next;
      remember(settings.quality, next);
    }
  });

  return null;
}
