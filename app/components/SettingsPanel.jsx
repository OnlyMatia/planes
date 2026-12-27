'use client';

import { useState, useSyncExternalStore } from 'react';
import { Row, Slider } from './MenuControls.jsx';
import { focusOnHover } from './menuNav.js';
import { BackItem } from './MenuParts.jsx';
import { DEFAULTS, onSettings, settings, updateSettings } from './settings.js';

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

export function useSetting(key) {
  return useSyncExternalStore(
    onSettings,
    () => settings[key],
    () => DEFAULTS[key],
  );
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

export default function SettingsPanel({ onBack }) {
  const sensitivity = useSetting('sensitivity');
  const invertY = useSetting('invertY');
  const quality = useSetting('quality');
  const sky = useSetting('sky');
  const view = useSetting('view');
  const [failed, setFailed] = useState(false);
  const fullscreen = useSyncExternalStore(
    watchFullscreen,
    () => !!document.fullscreenElement,
    () => false,
  );

  const toggleFullscreen = async (on) => {
    setFailed(false);
    try {
      if (on) await document.documentElement.requestFullscreen();
      else await document.exitFullscreen();
    } catch {
      setFailed(true);
    }
  };

  return (
    <>
      <Slider
        label="Mouse sensitivity"
        value={sensitivity}
        min={0.3}
        max={2.5}
        step={0.1}
        text={sensitivity.toFixed(1)}
        onChange={(v) => updateSettings({ sensitivity: v })}
      />
      <Toggle label="Invert up and down" value={invertY} onChange={(v) => updateSettings({ invertY: v })} />
      <Choice label="Quality" options={QUALITY_OPTIONS} value={quality} onChange={(v) => updateSettings({ quality: v })} />
      <Choice label="Camera" options={VIEW_OPTIONS} value={view} onChange={(v) => updateSettings({ view: v })} />
      <Choice label="Time and weather" options={SKY_OPTIONS} value={sky} columns={3} onChange={(v) => updateSettings({ sky: v })} />
      <Toggle label="Full screen" value={fullscreen} disabled={!document.fullscreenEnabled} onChange={toggleFullscreen} />
      {failed && (
        <p role="alert" className="mt-2 text-base text-(--mark)">
          The browser did not allow this. Try the F11 key.
        </p>
      )}
      <BackItem onBack={onBack} />
    </>
  );
}
