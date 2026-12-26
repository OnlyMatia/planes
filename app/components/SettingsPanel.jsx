'use client';

import { useState, useSyncExternalStore } from 'react';
import { focusOnHover } from './menuNav.js';
import { BackItem, PanelTitle } from './MenuParts.jsx';
import { DEFAULTS, onSettings, settings, updateSettings } from './settings.js';

const QUALITY_OPTIONS = [
  ['low', 'Niska'],
  ['medium', 'Srednja'],
  ['high', 'Visoka'],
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

function Row({ label, children }) {
  return (
    <div className="-ml-4 flex min-h-12 items-center gap-4 border-l-4 border-transparent pl-3 focus-within:border-(--mark) focus-within:bg-(--ink)/10">
      <span className="w-40 shrink-0 text-lg">{label}</span>
      <div className="flex flex-1 items-center gap-4 pr-4">{children}</div>
    </div>
  );
}

function Slider({ label, value, min, max, step, text, onChange }) {
  return (
    <Row label={label}>
      <input
        type="range"
        data-nav
        aria-label={label}
        aria-valuetext={text}
        min={min}
        max={max}
        step={step}
        value={value}
        onMouseMove={focusOnHover}
        onChange={(e) => onChange(Number(e.target.value))}
        className="min-w-0 flex-1 cursor-pointer outline-none"
        style={{ accentColor: 'var(--mark)' }}
      />
      <span className="w-14 text-right text-lg tabular-nums">{text}</span>
    </Row>
  );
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
        {disabled ? 'Nije dostupno' : value ? 'Uključeno' : 'Isključeno'}
      </button>
    </Row>
  );
}

function Quality({ value, onChange }) {
  const onKeyDown = (e) => {
    const step = e.code === 'ArrowRight' ? 1 : e.code === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const at = QUALITY_OPTIONS.findIndex(([id]) => id === value);
    const next = Math.max(0, Math.min(QUALITY_OPTIONS.length - 1, at + step));
    onChange(QUALITY_OPTIONS[next][0]);
    e.currentTarget.children[next].focus();
  };
  return (
    <Row label="Kvaliteta">
      <div role="radiogroup" aria-label="Kvaliteta" onKeyDown={onKeyDown} className="flex border-2 border-(--ink)">
        {QUALITY_OPTIONS.map(([id, name]) => {
          const active = id === value;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={active}
              data-nav={active || undefined}
              tabIndex={active ? 0 : -1}
              onClick={() => onChange(id)}
              className={`cursor-pointer px-3 py-0.5 text-lg outline-none ${active ? 'bg-(--ink) text-(--haze)' : 'hover:bg-(--ink)/15'}`}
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
  const volume = useSetting('volume');
  const quality = useSetting('quality');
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
      <PanelTitle>Postavke</PanelTitle>
      <Slider
        label="Osjetljivost miša"
        value={sensitivity}
        min={0.3}
        max={2.5}
        step={0.1}
        text={sensitivity.toFixed(1).replace('.', ',')}
        onChange={(v) => updateSettings({ sensitivity: v })}
      />
      <Toggle label="Obrnuta os Y" value={invertY} onChange={(v) => updateSettings({ invertY: v })} />
      <Slider
        label="Glasnoća"
        value={Math.round(volume * 100)}
        min={0}
        max={100}
        step={5}
        text={`${Math.round(volume * 100)} %`}
        onChange={(v) => updateSettings({ volume: v / 100 })}
      />
      <Quality value={quality} onChange={(v) => updateSettings({ quality: v })} />
      <Toggle label="Cijeli zaslon" value={fullscreen} disabled={!document.fullscreenEnabled} onChange={toggleFullscreen} />
      {failed && (
        <p role="alert" className="mt-2 text-base text-(--mark)">
          Preglednik nije dopustio promjenu. Pokušaj tipkom F11.
        </p>
      )}
      <BackItem onBack={onBack} />
    </>
  );
}
