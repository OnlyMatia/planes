'use client';

import { Strip } from './MenuParts.jsx';
import { MODE_ORDER, MODES } from './modes.js';

const OPTIONS = MODE_ORDER.map((id) => ({ id, name: MODES[id].name }));

export default function ModePanel({ mode, onMode }) {
  return (
    <div className="mt-2 mb-3">
      <Strip label="Game mode" options={OPTIONS} value={mode} onChange={onMode} columns={3} />
      <p className="mt-1.5 min-h-[2lh] text-base leading-snug">{MODES[mode].description}</p>
    </div>
  );
}
