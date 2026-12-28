'use client';

import { useState, useSyncExternalStore } from 'react';
import { Row, Slider } from './MenuControls.jsx';
import { focusOnHover } from './menuNav.js';
import { BackItem } from './MenuParts.jsx';
import { updateSettings } from './settings.js';
import { useSetting } from './useSetting.js';

export { useSetting };

const QUALITY_OPTIONS = [
  ['low', 'Low'],
  ['medium', 'Medium'],
  ['high', 'High'],
];

const VIEW_OPTIONS = [
  ['chase', 'Behind the jet'],
  ['cockpit', 'Cockpit'],
];

const SKY_OPTIONS = [
  ['dynamic', 'Changing'],
  ['day', 'Day'],
  ['sunset', 'Sunset'],
  ['night', 'Night'],
  ['rain', 'Rain'],
  ['storm', 'Storm'],
];

const SOUNDS = [
  ['volume', 'Everything'],
  ['music', 'Music'],
  ['engine', 'Engine and wind'],
  ['effects', 'Guns and explosions'],
  ['alerts', 'Cockpit alerts'],
];

function preview(id) {
  import('./soundPreview.js').then((m) => m.previewSound(id)).catch(() => {});
}

function watchFullscreen(fn) {
  document.addEventListener('fullscreenchange', fn);
  return () => document.removeEventListener('fullscreenchange', fn);
}

function Toggle({ label, value, disabled, onChange }) {
  return (
    <Row label={label}>
      <button
        type="button"
        role="switch"
        data-nav
        aria-label={label}
        aria-checked={value}
        disabled={disabled}
        onMouseMove={focusOnHover}
        onClick={() => onChange(!value)}
        className="flex cursor-pointer items-center gap-3 text-lg outline-none disabled:cursor-default disabled:opacity-60"
      >
        <span className={`flex h-6 w-11 items-center border-2 border-(--ink) p-0.5 ${value ? 'justify-end bg-(--ink)' : ''}`}>
          <span className={`h-full w-4 ${value ? 'bg-(--haze)' : 'bg-(--ink)'}`} />
        </span>
        {disabled ? 'Not available' : value ? 'On' : 'Off'}
      </button>
    </Row>
  );
}

function Choice({ label, options, value, onChange, columns }) {
  return (
    <Row label={label}>
      <div role="radiogroup" aria-label={label} className={`border-2 border-(--ink) ${columns ? 'my-1 grid flex-1' : 'flex'}`} style={columns ? { gridTemplateColumns: `repeat(${columns}, 1fr)` } : undefined}>
        {options.map(([id, name]) => {
          const active = id === value;
          const choose = () => {
            if (!active) onChange(id);
          };
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={active}
              data-nav
              tabIndex={active ? 0 : -1}
              onFocus={choose}
              onClick={choose}
              className={`cursor-pointer px-3 py-0.5 text-lg outline-none focus:bg-(--mark) focus:text-(--haze) ${active ? 'bg-(--ink) text-(--haze)' : 'hover:bg-(--ink)/15'}`}
            >
              {name}
            </button>
          );
        })}
      </div>
    </Row>
  );
}

function Level({ id, label }) {
  const value = Math.round(useSetting(id) * 100);
  const change = (v) => {
    updateSettings({ [id]: v / 100 });
    if (id !== 'music') preview(id);
  };
  return <Slider label={label} value={value} min={0} max={100} step={5} text={value ? `${value}%` : 'Off'} onChange={change} />;
}

function FullScreen() {
  const [failed, setFailed] = useState(false);
  const on = useSyncExternalStore(
    watchFullscreen,
    () => !!document.fullscreenElement,
    () => false,
  );
  const change = async (wanted) => {
    setFailed(false);
    try {
      if (wanted) await document.documentElement.requestFullscreen();
      else await document.exitFullscreen();
    } catch {
      setFailed(true);
    }
  };
  return (
    <>
      <Toggle label="Full screen" value={on} disabled={!document.fullscreenEnabled} onChange={change} />
      {failed && (
        <p role="alert" className="mt-2 text-base text-(--mark)">
          The browser did not allow this. Try the F11 key.
        </p>
      )}
    </>
  );
}

export default function SettingsPanel({ onBack }) {
  const sensitivity = useSetting('sensitivity');
  const invertY = useSetting('invertY');
  const quality = useSetting('quality');
  const sky = useSetting('sky');
  const view = useSetting('view');

  return (
    <>
      <div className="grid gap-x-14 gap-y-6 sm:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <section>
          <h3 className="mb-2 text-2xl font-bold">Game</h3>
          <Slider label="Mouse speed" value={sensitivity} min={0.3} max={2.5} step={0.1} text={sensitivity.toFixed(1)} autoFocus onChange={(v) => updateSettings({ sensitivity: v })} />
          <Toggle label="Flip up and down" value={invertY} onChange={(v) => updateSettings({ invertY: v })} />
          <Choice label="Picture quality" options={QUALITY_OPTIONS} value={quality} onChange={(v) => updateSettings({ quality: v })} />
          <Choice label="Camera" options={VIEW_OPTIONS} value={view} onChange={(v) => updateSettings({ view: v })} />
          <Choice label="Sky" options={SKY_OPTIONS} value={sky} columns={3} onChange={(v) => updateSettings({ sky: v })} />
          <FullScreen />
        </section>
        <section>
          <h3 className="mb-2 text-2xl font-bold">Sound</h3>
          {SOUNDS.map(([id, label]) => (
            <Level key={id} id={id} label={label} />
          ))}
          <p className="mt-3 text-lg text-(--ink)/80">In the game, N turns the music on or off.</p>
        </section>
      </div>
      <BackItem onBack={onBack} />
    </>
  );
}
