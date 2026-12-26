'use client';

import { useEffect, useRef, useState } from 'react';
import BuildStrip from './BuildStrip.jsx';
import { CLASS_ORDER, GROUPS, SHIP_CLASSES } from './classes.js';
import { Coins, formatMoney } from './CoinBalance.jsx';
import { activeCombo, computeFit, jetRank, MAX_LEVEL, PATTERNS, totalLevels, TRACKS } from './loadout.js';
import { MANEUVERS } from './maneuvers.js';
import { BackItem, NavItem, Notice, Pips } from './MenuParts.jsx';
import { buyJet, selectJet } from './profile.js';
import { isEvolved, stagesFromLevels } from './stages.js';
import { useProfile } from './useProfile.js';
import { preloadShipParts } from './useShip.js';

const LIST = GROUPS.map((g) => ({ ...g, ids: CLASS_ORDER.filter((id) => (SHIP_CLASSES[id].group || 'fighter') === g.id) })).filter((g) => g.ids.length);

const STATS = [
  ['speed', 'Speed'],
  ['agility', 'Agility'],
  ['armor', 'Armor'],
  ['stealth', 'Stealth'],
];

const MOVE_LABELS = [
  ['evade', 'Evade'],
  ['stop', 'Stop'],
  ['attack', 'Attack'],
  ['special', 'Special'],
];

function JetList({ selected, hangar, coins, autoFocus }) {
  const box = useRef(null);
  useEffect(() => {
    box.current?.querySelector('[data-current]')?.scrollIntoView({ block: 'nearest' });
  }, [selected]);
  return (
    <div ref={box} role="radiogroup" aria-label="Aircraft" className="-ml-2 max-h-[min(30rem,62vh)] overflow-x-hidden overflow-y-auto py-1 pr-2 pl-2 [scrollbar-color:var(--ink)_transparent] [scrollbar-width:thin]">
      {LIST.map((group) => (
        <div key={group.id} role="presentation" className="mb-2">
          <p className="mb-1 text-base text-(--ink)/80">{group.name}</p>
          {group.ids.map((id) => {
            const cls = SHIP_CLASSES[id];
            const active = id === selected;
            const mine = hangar.includes(id);
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                data-nav
                data-jet={id}
                data-current={active || undefined}
                data-autofocus={(autoFocus && active) || undefined}
                tabIndex={active ? 0 : -1}
                onFocus={() => selectJet(id)}
                onClick={() => selectJet(id)}
                className={`flex w-full cursor-pointer items-baseline justify-between gap-2 px-2 py-1 text-left text-lg leading-tight outline-none focus:bg-(--mark) focus:text-(--haze) ${active ? 'bg-(--ink) text-(--haze)' : 'hover:bg-(--ink)/15'}`}
              >
                <span className={`truncate ${active ? 'font-bold' : ''}`}>{cls.name}</span>
                {mine ? <span className="text-base">Owned</span> : <Coins amount={cls.price} className={`text-base ${cls.price > coins ? 'opacity-60' : ''}`} />}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function Moves({ cls }) {
  const moves = cls.moves || {};
  return (
    <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-0.5 text-base leading-tight">
      {MOVE_LABELS.filter(([key]) => moves[key]).map(([key, label]) => (
        <div key={key} className="flex gap-2">
          <dt className="w-14 shrink-0 text-(--ink)/80">{label}</dt>
          <dd className="font-bold">{MANEUVERS[moves[key]]?.name || moves[key]}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function HangarPanel({ onOpen, last, onBack }) {
  const { jets, hangar, coins, selected } = useProfile();
  const [message, setMessage] = useState('');
  const jet = jets[selected];
  const cls = SHIP_CLASSES[selected];
  const owned = hangar.includes(selected);
  const combo = activeCombo(jet);
  const rank = jetRank(jet);
  const fit = computeFit(selected, jet);
  const short = (cls.price || 0) - coins;
  const evolved = isEvolved(stagesFromLevels(jet.levels));
  const page = (id) => ({ autoFocus: last === id, onClick: () => onOpen(id) });

  useEffect(() => {
    if (evolved) preloadShipParts(selected);
  }, [selected, evolved]);
  useEffect(() => setMessage(''), [selected]);

  const buy = () => {
    if (buyJet(selected)) setMessage(`${cls.name} is yours.`);
    else setMessage(`Not enough coins. You need ${formatMoney(short)} more.`);
  };

  return (
    <div className="grid gap-x-7 gap-y-3 sm:grid-cols-[14.5rem_minmax(0,1fr)]">
      <JetList selected={selected} hangar={hangar} coins={coins} autoFocus={!last} />
      <section aria-label={cls.name} className="min-w-0">
        <p className="flex items-baseline justify-between gap-3">
          <span className="text-2xl leading-tight font-bold">{cls.name}</span>
          {owned && (
            <span className="text-lg whitespace-nowrap">
              {rank.mark}, {rank.name.toLowerCase()}
            </span>
          )}
        </p>
        <p className="text-lg leading-tight">{cls.role}</p>
        <p className="mt-1 min-h-[3lh] text-base leading-snug">{cls.description}</p>
        <dl className="mt-2">
          {STATS.map(([key, label]) => (
            <div key={key} className="flex items-center gap-4 text-base leading-snug">
              <dt className="w-16 shrink-0">{label}</dt>
              <dd className="flex-1">
                <Pips value={cls.stats[key]} total={5} label={`${cls.stats[key]} out of 5`} />
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-1.5 text-base leading-snug tabular-nums">
          {Math.round(fit.boost * 3.6).toLocaleString('en-US')} km/h, armor {Math.round(fit.armor * 100)}, damage ×{(cls.firepower || 1).toFixed(2)}, reload ×{(cls.rearm || 1).toFixed(2)}, {fit.flares.count} flares
        </p>
        <Moves cls={cls} />
        {owned ? (
          <nav aria-label="Garage" className="mt-3">
            <BuildStrip classId={selected} className="mb-2" />
            <NavItem value={PATTERNS.find((p) => p.id === jet.paint.pattern)?.name} {...page('paint')}>
              Paint
            </NavItem>
            <NavItem value={combo ? `${combo.name} combo` : 'No combo'} {...page('loadout')}>
              Loadout
            </NavItem>
            <NavItem value={`${totalLevels(jet)} of ${TRACKS.length * MAX_LEVEL} levels`} {...page('upgrades')}>
              Upgrades
            </NavItem>
          </nav>
        ) : (
          <div className="mt-3">
            <NavItem primary disabled={short > 0} onClick={buy} value={<Coins amount={cls.price} className="text-xl font-bold" />}>
              Buy
            </NavItem>
          </div>
        )}
        <Notice>{message || (!owned && short > 0 ? `You need ${formatMoney(short)} more coins.` : '')}</Notice>
        <BackItem onBack={onBack} tight />
      </section>
    </div>
  );
}
