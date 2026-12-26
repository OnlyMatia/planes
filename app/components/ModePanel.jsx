'use client';

import { BackItem, PanelTitle } from './MenuParts.jsx';
import { focusOnHover } from './menuNav.js';
import { MODE_ORDER, MODES } from './modes.js';

export default function ModePanel({ mode, onMode, onBack }) {
  return (
    <>
      <PanelTitle>Način igre</PanelTitle>
      <div role="radiogroup" aria-label="Način igre" className="flex flex-col gap-3">
        {MODE_ORDER.map((id) => {
          const active = id === mode;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={active}
              data-nav
              data-autofocus={active || undefined}
              onMouseMove={focusOnHover}
              onClick={() => {
                if (!active) onMode(id);
              }}
              className={`cursor-pointer border-2 px-4 py-3 text-left outline-offset-2 outline-(--mark) focus:outline-3 ${active ? 'border-(--ink) bg-(--ink) text-(--haze)' : 'border-(--ink)/40'}`}
            >
              <span className="flex items-baseline justify-between text-xl font-bold">
                {MODES[id].name}
                {active && <span className="text-base font-normal">Odabrano</span>}
              </span>
              <span className="mt-1 block text-base leading-snug">{MODES[id].description}</span>
            </button>
          );
        })}
      </div>
      <BackItem onBack={onBack} />
    </>
  );
}
