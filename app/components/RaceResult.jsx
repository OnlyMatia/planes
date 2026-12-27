'use client';

import { Coins } from './CoinBalance.jsx';
import { MenuShell, NavItem } from './MenuParts.jsx';
import { ordinal, raceClock } from './race.js';

function Row({ label, children }) {
  return (
    <div className="flex items-baseline justify-between border-b border-(--ink)/15 py-1">
      <dt>{label}</dt>
      <dd className="text-3xl leading-tight font-bold tabular-nums">{children}</dd>
    </div>
  );
}

export default function RaceResult({ race, coins = 0, onAgain, onGarage, onMainMenu }) {
  const leader = race.standings[0]?.time ?? null;
  return (
    <MenuShell view="result" footer="Arrow keys to move, Enter to choose">
      <h2 className={`mb-1 text-7xl leading-none font-bold ${race.place === 1 ? '' : 'text-(--mark)'}`}>{ordinal(race.place)} place</h2>
      <p className="text-xl">{race.record ? 'Your best time on this course.' : race.place === 1 ? 'You were the fastest.' : 'The race is over.'}</p>
      <dl className="mt-3 mb-3 text-xl">
        <Row label="Your time">{raceClock(race.time, 2)}</Row>
        {!race.record && <Row label="Best time">{raceClock(race.best, 2)}</Row>}
        <Row label="Coins earned">
          <Coins amount={coins} />
        </Row>
      </dl>
      <ol className="mb-4 grid grid-flow-col grid-cols-2 grid-rows-5 gap-x-8 text-base leading-snug">
        {race.standings.map((r) => (
          <li key={r.place} className={`flex gap-3 tabular-nums ${r.player ? 'font-bold text-(--mark)' : ''}`}>
            <span className="w-5 text-right">{r.place}</span>
            <span className="flex-1">{r.name}</span>
            <span>{r.time === null ? 'Flying' : r.place === 1 || leader === null ? raceClock(r.time, 2) : `+${(r.time - leader).toFixed(2)}`}</span>
          </li>
        ))}
      </ol>
      <NavItem primary onClick={onAgain}>
        Race again
      </NavItem>
      <NavItem onClick={onGarage}>Garage</NavItem>
      <NavItem onClick={onMainMenu}>Main menu</NavItem>
    </MenuShell>
  );
}
