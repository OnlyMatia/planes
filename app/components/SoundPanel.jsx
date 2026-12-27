'use client';

import { Slider } from './MenuControls.jsx';
import { BackItem } from './MenuParts.jsx';
import { updateSettings } from './settings.js';
import { useSetting } from './SettingsPanel.jsx';
import { previewSound } from './soundPreview.js';

const SOUNDS = [
  ['volume', 'Everything'],
  ['music', 'Music'],
  ['engine', 'Engine and wind'],
  ['effects', 'Guns and explosions'],
  ['alerts', 'Cockpit alerts'],
];

function Level({ id, label, first }) {
  const value = Math.round(useSetting(id) * 100);
  const change = (v) => {
    updateSettings({ [id]: v / 100 });
    if (id !== 'music') previewSound(id);
  };
  return <Slider label={label} value={value} min={0} max={100} step={5} text={value ? `${value}%` : 'Off'} autoFocus={first} onChange={change} />;
}

export default function SoundPanel({ onBack }) {
  return (
    <>
      {SOUNDS.map(([id, label], i) => (
        <Level key={id} id={id} label={label} first={i === 0} />
      ))}
      <p className="mt-3 text-base text-(--ink)/80">In flight, N turns the music on or off.</p>
      <BackItem onBack={onBack} />
    </>
  );
}
