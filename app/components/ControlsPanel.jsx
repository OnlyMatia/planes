'use client';

import { SHIP_CLASSES } from './classes.js';
import { BackItem, PanelTitle } from './MenuParts.jsx';

export function controlsFor(shipClass) {
  const charge = SHIP_CLASSES[shipClass]?.special === 'charge';
  return [
    ['Miš', 'upravljanje', 'upravljanje'],
    ['W / S', 'gas (ostaje gdje ga postaviš)', 'gas'],
    ['Shift', 'pojačanje', 'pojačanje'],
    ['A / D', 'valjanje', 'valjanje'],
    ['Lijevi klik', 'topovi', 'topovi'],
    [
      'Desni klik',
      charge ? 'držati: zumiranje i zaključavanje, pustiti: udarni naboj' : 'držati: zumiranje i zaključavanje, pustiti: raketa',
      charge ? 'drži za zum, pusti za udarni naboj' : 'drži za zum, pusti za raketu',
    ],
    ['Q', charge ? 'udarni naboj odmah' : 'raketa odmah', charge ? 'udarni naboj' : 'raketa'],
    ['F', 'mamci', 'mamci'],
    ['C', 'pogled unatrag', 'pogled unatrag'],
    ['Razmaknica', 'izmicanje', 'izmicanje'],
    ['Esc', 'pauza', 'pauza'],
  ];
}

export default function ControlsPanel({ shipClass, onBack }) {
  return (
    <>
      <PanelTitle>Upravljanje</PanelTitle>
      <dl>
        {controlsFor(shipClass).map(([key, label]) => (
          <div key={key} className="flex gap-4 border-b border-(--ink)/15 py-1 text-base leading-snug">
            <dt className="w-28 shrink-0 font-bold">{key}</dt>
            <dd>{label}</dd>
          </div>
        ))}
      </dl>
      <BackItem onBack={onBack} />
    </>
  );
}
