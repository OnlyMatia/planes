'use client';

import { useEffect, useRef, useState } from 'react';
import { env } from './environment.js';
import { createMapView, MAP_FILTERS } from './mapView.js';
import { clockText, weatherText } from './mapHud.js';
import { THEME } from './MenuParts.jsx';

const BIG = '[@media(min-width:1600px)_and_(min-height:900px)]:[zoom:1.25]';
const CUT = 'polygon(0 0, 100% 0, calc(100% - 9px) 100%, 0 100%)';
const GLOW = '0 1px 2px #0a131c, 0 0 5px #0a131c';
const PLATE = 'color-mix(in srgb, var(--haze) 84%, transparent)';
const TITLES = { ffa: 'Mountains', fleet: 'Open space', assault: 'Enemy base', race: 'Race course' };
const FILTER_NAMES = {
  ffa: [['enemies', 'Enemies']],
  race: [['enemies', 'Racers']],
  fleet: [['allies', 'Allies'], ['enemies', 'Enemies'], ['objectives', 'Ships']],
  assault: [['allies', 'Allies'], ['enemies', 'Enemies'], ['objectives', 'Targets']],
};

function MapButton({ children, hotkey, active, onClick, label, className = '' }) {
  return (
    <button
      type="button"
      data-map-button
      tabIndex={-1}
      aria-label={label}
      aria-pressed={active}
      onClick={onClick}
      style={{ clipPath: CUT }}
      className={`flex cursor-none items-center gap-2 py-1 pr-4 pl-2.5 text-base leading-tight whitespace-nowrap outline-none data-hot:bg-(--mark) data-hot:text-(--haze) max-[900px]:py-0.5 max-[900px]:text-sm ${active ? 'bg-(--ink) text-(--haze)' : 'bg-(--haze)/85'} ${className}`}
    >
      {hotkey && <span className="text-xs font-bold opacity-75">{hotkey}</span>}
      {children}
    </button>
  );
}

export default function MapPanel({ mode, open = true, onClose }) {
  if (!open) return null;
  return <OpenMap mode={mode} onClose={onClose} />;
}

function OpenMap({ mode, onClose }) {
  const root = useRef(null);
  const view = useRef(null);
  const close = useRef(onClose);
  const [following, setFollowing] = useState(false);
  const [filters, setFilters] = useState(MAP_FILTERS);
  const names = FILTER_NAMES[mode] || FILTER_NAMES.assault;

  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const parts = {};
    for (const el of root.current.querySelectorAll('[data-part]')) parts[el.dataset.part] = el;
    const map = createMapView({ mode, order: names.map(([id]) => id), root: root.current, parts, onFollow: setFollowing, onFilters: setFilters, onClose: () => close.current?.() });
    view.current = map;
    return () => {
      view.current = null;
      map.dispose();
    };
  }, [mode, names]);

  return (
    <div
      ref={root}
      role="dialog"
      aria-label="Map"
      style={{ ...THEME, background: '#0a131c' }}
      className="absolute inset-0 z-20 cursor-none overflow-hidden text-sm text-(--ink) transition-opacity duration-150 select-none starting:opacity-0 motion-reduce:transition-none"
    >
      <canvas data-part="canvas" className="absolute inset-0 h-full w-full" />

      <header className={`${BIG} pointer-events-none absolute top-0 left-0 flex items-baseline gap-4 py-2 pr-8 pl-5 max-[900px]:py-1 max-[900px]:pl-3`} style={{ background: PLATE, clipPath: 'polygon(0 0, 100% 0, calc(100% - 18px) 100%, 0 100%)' }}>
        <h2 className="text-2xl leading-none font-bold max-[900px]:text-lg">{TITLES[mode] || 'Map'}</h2>
        <span className="text-sm opacity-85">{mode === 'fleet' ? 'Battle paused' : `${clockText()}, ${weatherText().toLowerCase()}${env.night > 0.6 ? ' night' : ''}. Battle paused`}</span>
      </header>

      <div className={`${BIG} pointer-events-none absolute top-3 right-4 flex flex-col items-end gap-2 max-[900px]:top-2 max-[900px]:right-2`}>
        <svg width="34" height="44" viewBox="-17 -22 34 44" role="img" aria-label="North is up">
          <path d="M0 -20 L7 2 L0 -3 L-7 2 Z" fill="var(--ink)" stroke="var(--haze)" strokeWidth="1.5" strokeLinejoin="round" />
          <text y="19" textAnchor="middle" fontSize="16" fontWeight="700" fill="var(--ink)" stroke="var(--haze)" strokeWidth="3" paintOrder="stroke">
            N
          </text>
        </svg>
        <section data-part="card" aria-live="polite" className="w-52 border-l-4 border-(--coin) px-3 py-2" style={{ background: PLATE, display: 'none' }}>
          <p className="flex items-baseline justify-between gap-2 text-base leading-tight font-bold">
            <span data-part="cardName" />
            <span data-part="cardType" className="text-sm font-normal" />
          </p>
          <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 leading-snug [&_dd]:text-right [&_dd]:tabular-nums">
            <dt>Distance</dt>
            <dd data-part="cardDistance" />
            <dt>Altitude</dt>
            <dd data-part="cardAltitude" />
            <dt>Speed</dt>
            <dd data-part="cardSpeed" />
            <dt>Hull</dt>
            <dd data-part="cardHull" />
          </dl>
        </section>
      </div>

      <div className={`${BIG} pointer-events-none absolute bottom-4 left-5 max-[900px]:bottom-2 max-[900px]:left-2`}>
        <p className="mb-1.5 text-xs font-semibold max-[900px]:mb-1" style={{ textShadow: GLOW }}>
          Click a jet to track it. Click {mode === 'fleet' ? 'empty space' : 'the ground'} to set a waypoint. Drag to move, scroll to zoom.
        </p>
        <div data-map-ui className="pointer-events-auto flex flex-wrap gap-1.5 max-[900px]:gap-1">
          <MapButton hotkey="Space" onClick={() => view.current?.centre()}>
            My jet
          </MapButton>
          <MapButton hotkey="F" active={following} onClick={() => view.current?.follow()}>
            Follow
          </MapButton>
          <span className="w-2" />
          {names.map(([id, name], i) => (
            <MapButton key={id} hotkey={String(i + 1)} active={filters[id]} onClick={() => view.current?.filter(id)}>
              {name}
            </MapButton>
          ))}
          <span className="w-2" />
          <MapButton hotkey="M" onClick={() => view.current?.close()}>
            Close
          </MapButton>
        </div>
      </div>

      <div className="pointer-events-none absolute right-5 bottom-4 flex flex-col items-end gap-2 max-[900px]:right-2 max-[900px]:bottom-2">
        <div data-map-ui className={`${BIG} pointer-events-auto flex flex-col gap-1`}>
          <MapButton label="Zoom in" onClick={() => view.current?.zoom(1)} className="justify-center pr-2.5 font-bold">
            +
          </MapButton>
          <MapButton label="Zoom out" onClick={() => view.current?.zoom(-1)} className="justify-center pr-2.5 font-bold">
            −
          </MapButton>
        </div>
        <div className="pointer-events-none flex flex-col items-end text-xs font-semibold [@media(min-width:1600px)_and_(min-height:900px)]:text-base" style={{ textShadow: GLOW }}>
          <span data-part="ground" className="tabular-nums" />
          <span data-part="scaleText" className="tabular-nums" />
          <span data-part="scaleBar" className="mt-0.5 h-1.5 origin-right border-2 border-t-0 border-(--ink)" />
        </div>
      </div>

      <div data-part="tip" className="pointer-events-none absolute top-0 left-0 opacity-0">
        <div className={`${BIG} min-w-40 px-3 py-1.5`} style={{ background: 'color-mix(in srgb, var(--haze) 92%, transparent)' }}>
          <p data-part="tipName" className="text-base leading-tight font-bold whitespace-nowrap" />
          <p data-part="tipLine" className="whitespace-nowrap tabular-nums" />
          <p data-part="tipMore" className="whitespace-nowrap tabular-nums" />
          <p data-part="tipHint" className="text-xs whitespace-nowrap text-(--coin)" />
        </div>
      </div>

      <svg data-part="cursor" width="28" height="28" viewBox="-14 -14 28 28" className="pointer-events-none absolute top-0 left-0" style={{ marginLeft: -14, marginTop: -14, filter: 'drop-shadow(0 0 1.5px #0a131c) drop-shadow(0 1px 1px #0a131c)' }}>
        <path d="M-12 0 H-4 M12 0 H4 M0 -12 V-4 M0 12 V4" stroke="#fff" strokeWidth="2" />
        <circle r="1.4" fill="#fff" />
      </svg>
    </div>
  );
}
