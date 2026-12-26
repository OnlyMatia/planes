'use client';

import { useEffect, useRef } from 'react';
import { warmRelief } from './mapRelief.js';

export default function Radar({ mode }) {
  const canvas = useRef(null);

  useEffect(() => {
    const el = canvas.current;
    const fit = () => {
      const size = Math.round(el.clientWidth);
      if (!size) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const wanted = Math.round(size * dpr);
      if (el.width !== wanted) {
        el.width = wanted;
        el.height = wanted;
      }
      el.radarSize = size;
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    if (mode !== 'fleet') warmRelief();
  }, [mode]);

  return (
    <div className="absolute top-3 right-3 flex flex-col items-center">
      <canvas ref={canvas} data-hud="radar" className="block aspect-square w-[clamp(7.25rem,13vw,13rem)]" />
      <div data-hud="sky" className="hud-plate mt-0.5 h-5 px-2 text-xs leading-5 font-semibold tabular-nums" />
    </div>
  );
}
