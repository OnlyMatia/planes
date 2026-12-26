'use client';

import { useEffect, useState } from 'react';
import { controlsFor } from './ControlsPanel.jsx';

export default function FlightHelp({ playing, shipClass }) {
  const [gone, setGone] = useState(false);

  useEffect(() => {
    if (!playing || gone) return;
    const id = setTimeout(() => setGone(true), 12000);
    return () => clearTimeout(id);
  }, [playing, gone]);

  if (!playing) return null;
  return (
    <div
      aria-hidden={gone}
      className={`pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap gap-x-4 gap-y-0.5 bg-linear-to-t from-black/55 to-transparent px-4 pt-8 pb-3 text-xs text-white/90 transition-opacity duration-1000 ${gone ? 'opacity-0' : ''}`}
    >
      {controlsFor(shipClass).map(([key, , label]) => (
        <span key={key}>
          <b>{key}</b> {label}
        </span>
      ))}
    </div>
  );
}
