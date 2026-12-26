'use client';

import { CLASS_ORDER, SHIP_CLASSES } from './classes.js';
import { BackItem, PanelTitle } from './MenuParts.jsx';

const STATS = [
  ['speed', 'Brzina'],
  ['fire', 'Vatrena moć'],
  ['armor', 'Oklop'],
];

export default function HangarPanel({ selected, onSelect, onBack }) {
  const ship = SHIP_CLASSES[selected];
  const onKeyDown = (e) => {
    if (e.code !== 'Enter' && e.code !== 'NumpadEnter') return;
    e.preventDefault();
    onBack();
  };
  return (
    <>
      <PanelTitle>Hangar</PanelTitle>
      <div role="radiogroup" aria-label="Brod" onKeyDown={onKeyDown} className="grid grid-cols-2 gap-x-3 gap-y-2">
        {CLASS_ORDER.map((id) => {
          const active = id === selected;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={active}
              data-nav
              data-autofocus={active || undefined}
              onFocus={() => onSelect(id)}
              onClick={() => onSelect(id)}
              className={`cursor-pointer border-2 px-3 py-1.5 text-left text-xl outline-offset-2 outline-(--mark) focus:outline-3 ${active ? 'border-(--ink) bg-(--ink) text-(--haze)' : 'border-(--ink)/40 hover:border-(--ink)'}`}
            >
              {SHIP_CLASSES[id].name}
            </button>
          );
        })}
      </div>
      <p className="mt-4 text-lg leading-snug">{ship.description}</p>
      <p className="mt-1 text-base leading-snug opacity-75">{ship.nature}</p>
      <dl className="mt-3">
        {STATS.map(([key, label]) => (
          <div key={key} className="flex items-center gap-4 py-1 text-lg">
            <dt className="w-28 shrink-0">{label}</dt>
            <dd className="flex flex-1 gap-1" aria-label={`${ship.stats[key]} od 5`}>
              {Array.from({ length: 5 }, (_, i) => (
                <span key={i} className={`h-3 flex-1 -skew-x-[24deg] ${i < ship.stats[key] ? 'bg-(--mark)' : 'bg-(--ink)/20'}`} />
              ))}
            </dd>
          </div>
        ))}
        <div className="flex gap-4 py-1 text-lg">
          <dt className="w-28 shrink-0">Oružje</dt>
          <dd>{ship.special === 'charge' ? 'topovi i udarni naboj' : 'topovi i rakete'}</dd>
        </div>
      </dl>
      <BackItem onBack={onBack} />
    </>
  );
}
