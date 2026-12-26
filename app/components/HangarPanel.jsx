'use client';

import { CLASS_ORDER, SHIP_CLASSES } from './classes.js';
import { activeCombo, MAX_LEVEL, PATTERNS, TRACKS } from './loadout.js';
import { BackItem, NavItem, Pips, Strip } from './MenuParts.jsx';
import { useProfile } from './useProfile.js';

const STATS = [
  ['speed', 'Speed'],
  ['agility', 'Agility'],
  ['armor', 'Armor'],
  ['stealth', 'Stealth'],
];

export default function HangarPanel({ selected, onSelect, onOpen, last, onBack }) {
  const jet = useProfile().jets[selected];
  const cls = SHIP_CLASSES[selected];
  const levels = TRACKS.reduce((sum, t) => sum + jet.levels[t.id], 0);
  const combo = activeCombo(jet);
  const page = (id) => ({ autoFocus: last === id, onClick: () => onOpen(id) });

  return (
    <>
      <Strip label="Jet" options={CLASS_ORDER.map((id) => SHIP_CLASSES[id])} value={selected} onChange={onSelect} autoFocus={!last} />
      <p className="mt-4 text-xl font-bold">{cls.role}</p>
      <p className="mt-0.5 min-h-[2lh] max-w-md text-lg leading-snug">{cls.description}</p>
      <dl className="mt-3">
        {STATS.map(([key, label]) => (
          <div key={key} className="flex items-center gap-4 py-0.5 text-lg">
            <dt className="w-20 shrink-0">{label}</dt>
            <dd className="flex-1">
              <Pips value={cls.stats[key]} total={5} label={`${cls.stats[key]} out of 5`} />
            </dd>
          </div>
        ))}
      </dl>
      <nav aria-label="Garage" className="mt-4">
        <NavItem value={PATTERNS.find((p) => p.id === jet.paint.pattern)?.name} {...page('paint')}>
          Paint
        </NavItem>
        <NavItem value={combo ? `${combo.name} combo` : 'No combo'} {...page('loadout')}>
          Loadout
        </NavItem>
        <NavItem value={`${levels} of ${TRACKS.length * MAX_LEVEL} levels`} {...page('upgrades')}>
          Upgrades
        </NavItem>
      </nav>
      <BackItem onBack={onBack} />
    </>
  );
}
