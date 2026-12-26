'use client';

import { MenuShell, NavItem } from './MenuParts.jsx';

export default function ResultScreen({ mode, result, kills, onAgain, onMainMenu }) {
  const win = result === 'win';
  return (
    <MenuShell mode={mode} view="result" footer="Strelice za kretanje, Enter za odabir">
      <h2 className={`mb-3 text-7xl leading-none font-bold ${win ? '' : 'text-(--mark)'}`}>{win ? 'Pobjeda' : 'Poraz'}</h2>
      <p className="text-xl">{win ? 'Neprijateljski brod je uništen.' : 'Tvoj matični brod je uništen.'}</p>
      <p className="mt-5 mb-6 flex items-baseline gap-3 text-xl">
        Oboreno brodova
        <span className="text-5xl font-bold tabular-nums">{kills}</span>
      </p>
      <NavItem primary onClick={onAgain}>
        Igraj ponovno
      </NavItem>
      <NavItem onClick={onMainMenu}>Glavni izbornik</NavItem>
    </MenuShell>
  );
}
