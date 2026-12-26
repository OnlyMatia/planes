'use client';

import { useEffect, useState } from 'react';
import { useControls } from './ControlsPanel.jsx';
import { THEME } from './MenuParts.jsx';

export default function FlightHelp({ playing, shipClass, mode }) {
  const [gone, setGone] = useState(false);
  const { brief } = useControls(shipClass, mode);

  useEffect(() => {
    if (!playing || gone) return;
    const id = setTimeout(() => setGone(true), 12000);
    return () => clearTimeout(id);
  }, [playing, gone]);

  if (!playing) return null;
  return (
    <div
      aria-hidden={gone}
      style={{ fontFamily: THEME.fontFamily }}
      className={`pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap justify-center gap-x-4 bg-linear-to-t from-black/70 to-transparent px-4 pt-6 pb-1 text-[13px] leading-4 text-white transition-opacity duration-1000 ${gone ? 'opacity-0' : ''}`}
    >
      {brief.map(([key, label]) => (
        <span key={key} className="whitespace-nowrap">
          <b>{key}</b> {label}
        </span>
      ))}
    </div>
  );
}
