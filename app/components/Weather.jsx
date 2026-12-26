'use client';

import { useFrame, useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { env } from './environment.js';
import { game } from './game.js';
import { updateRainSound } from './sfx.js';
import { renderSkyLut, resetSkyLut } from './skyLut.js';
import { atmosphere } from './storm.js';
import { updateWeather } from './weather.js';

export default function Weather() {
  const gl = useThree((s) => s.gl);

  useEffect(() => {
    resetSkyLut();
    return () => updateRainSound(0, false);
  }, []);

  useFrame(({ camera, clock }, delta) => {
    const dt = game.paused ? 0 : Math.min(delta, 0.05);
    env.flash = atmosphere.flash;
    updateWeather(dt, camera.position.y);
    renderSkyLut(gl, camera.position.y, clock.elapsedTime);
    updateRainSound(env.rain * (1 - Math.min(1, Math.max(0, (camera.position.y - 2500) / 700))), !game.paused);
  }, -1);

  return null;
}
