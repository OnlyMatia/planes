'use client';

import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { resetFrameClock, steadyDelta } from './frameClock.js';

export default function FrameClock() {
  const clock = useThree((s) => s.clock);
  useEffect(() => {
    const original = clock.getDelta;
    resetFrameClock();
    clock.getDelta = function getDelta() {
      original.call(clock);
      const frame = document.timeline?.currentTime;
      return steadyDelta((typeof frame === 'number' ? frame : performance.now()) / 1000);
    };
    return () => {
      clock.getDelta = original;
    };
  }, [clock]);
  return null;
}
