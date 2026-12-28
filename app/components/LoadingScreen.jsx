'use client';

import { useState } from 'react';
import { useProgress } from './loading.js';
import { THEME } from './MenuParts.jsx';
import MenuScene from './MenuScene.jsx';
import { MODE_INFO } from './modeInfo.js';

export default function LoadingScreen({ mode, quiet = false }) {
  const progress = useProgress();
  const { name, tips } = MODE_INFO[mode];
  const [tip] = useState(() => tips[Math.floor(Math.random() * tips.length)]);
  return (
    <div role="status" aria-label={`Loading ${name}`} style={THEME} className="absolute inset-0 z-[9] text-(--ink) select-none">
      <MenuScene mode={mode} dim />
      <div className={`menu-size absolute inset-0 flex flex-col justify-end px-14 pb-14 ${quiet ? 'invisible' : ''}`}>
        <p className="text-7xl leading-none font-bold">{name}</p>
        <p className="mt-4 text-2xl">{tip}</p>
        <div className="mt-8 h-1.5 overflow-hidden bg-(--ink)/20">
          <div className="h-full origin-left bg-(--mark) transition-transform duration-1000 ease-out" style={{ transform: `scaleX(${Math.max(0.02, progress)})` }} />
        </div>
      </div>
    </div>
  );
}
