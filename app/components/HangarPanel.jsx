'use client';

import { useEffect, useRef, useState } from 'react';
import { CLASS_ORDER, GROUPS, SHIP_CLASSES } from './classes.js';
import { Coins, formatMoney } from './CoinBalance.jsx';
import { computeFit } from './loadout.js';
import LoadoutPanel from './LoadoutPanel.jsx';
import { Meter, NavItem, Strip, Warning } from './MenuParts.jsx';
import PaintPanel from './PaintPanel.jsx';
import { buyJet, selectJet } from './profile.js';
import { capStages, isEvolved, stagesFromLevels } from './stages.js';
import UpgradePanel from './UpgradePanel.jsx';
import { useProfile } from './useProfile.js';
import { preloadShipParts } from './useShip.js';

const LIST = GROUPS.map((g) => ({ ...g, ids: CLASS_ORDER.filter((id) => (SHIP_CLASSES[id].group || 'fighter') === g.id) })).filter((g) => g.ids.length);
const TABS = [
  { id: 'jets', name: 'Aircraft' },
  { id: 'weapons', name: 'Weapons' },
  { id: 'upgrades', name: 'Upgrades' },
  { id: 'paint', name: 'Looks' },
];

const firepower = (f) => (f.gun.damage / f.gun.interval) * 100;
const BARS = [
  ['Top speed', (f) => f.boost * 3.6, (v) => `${Math.round(v).toLocaleString('en-US')} km/h`],
  ['Turning', (f) => f.turn * 57.3, (v) => `${Math.round(v)}°/s`],
  ['Armor', (f) => (f.armor + (f.barrier || 0)) * 100, (v) => Math.round(v).toLocaleString('en-US')],
  ['Firepower', firepower, (v) => `${Math.round(v).toLocaleString('en-US')}/s`],
];

let ceilings = null;

function topValues() {
  if (!ceilings) {
    const fits = CLASS_ORDER.map((id) => computeFit(id, { gun: 'rotary20', missile: 'heat', aux: 'none', plating: 'standard' }));
    ceilings = BARS.map(([, of]) => Math.max(...fits.map(of)));
  }
  return ceilings;
}

function Stats({ classId, jet }) {
  const fit = computeFit(classId, jet);
  const top = topValues();
  return (
    <dl className="mt-2 grid grid-cols-2 gap-x-6 gap-y-1.5">
      {BARS.map(([label, of, text], i) => {
        const value = of(fit);
        return (
          <div key={label} className="text-base leading-tight">
            <div className="flex items-baseline justify-between gap-2">
              <dt>{label}</dt>
              <dd className="font-bold tabular-nums">{text(value)}</dd>
            </div>
            <Meter value={value / top[i]} />
          </div>
        );
      })}
    </dl>
  );
}

function JetList({ selected, hangar, coins }) {
  const box = useRef(null);
  useEffect(() => {
    box.current?.querySelector('[data-current]')?.scrollIntoView({ block: 'nearest' });
  }, [selected]);
  return (
    <div ref={box} role="radiogroup" aria-label="Aircraft" className="-ml-2 min-h-32 flex-1 overflow-x-hidden overflow-y-auto pr-2 pl-2 [scrollbar-color:var(--ink)_transparent] [scrollbar-width:thin]">
      {LIST.map((group) => (
        <div key={group.id} role="presentation" className="mb-2">
          <p className="mb-1 text-base text-(--ink)/80">{group.name}</p>
          <div role="presentation" className="grid grid-cols-2 gap-1">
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
                  tabIndex={active ? 0 : -1}
                  onFocus={() => selectJet(id)}
                  onClick={() => selectJet(id)}
                  className={`flex cursor-pointer items-baseline justify-between gap-2 px-2.5 py-1.5 text-left text-lg leading-tight outline-offset-1 outline-(--mark) focus:outline-3 ${active ? 'bg-(--ink) text-(--haze)' : 'bg-(--ink)/10 hover:bg-(--ink)/25'}`}
                >
                  <span className={`truncate ${active ? 'font-bold' : ''}`}>{cls.name}</span>
                  {!mine && <Coins amount={cls.price} className={`text-base ${cls.price > coins ? 'opacity-60' : ''}`} />}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function HangarPanel({ onPlay, onBack, warning }) {
  const { jets, hangar, coins, selected } = useProfile();
  const [tab, setTab] = useState('jets');
  const [track, setTrack] = useState(null);
  const jet = jets[selected];
  const cls = SHIP_CLASSES[selected];
  const owned = hangar.includes(selected);
  const short = (cls.price || 0) - coins;
  const evolved = isEvolved(capStages(stagesFromLevels(jet.levels), jet.look));
  const shown = owned ? tab : 'jets';

  useEffect(() => {
    if (evolved) preloadShipParts(selected);
  }, [selected, evolved]);

  const open = (id) => {
    setTrack(null);
    setTab(id);
  };
  const upgrade = (id) => {
    setTrack(id);
    setTab('upgrades');
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <Strip label="Garage" options={owned ? TABS : TABS.slice(0, 1)} value={shown} onChange={open} autoFocus />
      <div className="mt-3 flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto [scrollbar-color:var(--ink)_transparent] [scrollbar-width:thin]">
        {shown === 'jets' && (
          <>
            <JetList selected={selected} hangar={hangar} coins={coins} />
            <section aria-label={cls.name} className="mt-3 shrink-0 border-t-2 border-(--ink)/20 pt-2">
              <p className="flex items-baseline justify-between gap-3">
                <span className="text-2xl leading-tight font-bold">{cls.name}</span>
                <span className="text-lg">{cls.role}</span>
              </p>
              <p className="min-h-[2lh] text-base leading-snug">{cls.description}</p>
              <Stats classId={selected} jet={jet} />
            </section>
          </>
        )}
        {shown === 'weapons' && <LoadoutPanel key={selected} classId={selected} onUpgrade={upgrade} />}
        {shown === 'upgrades' && <UpgradePanel key={selected} classId={selected} start={track} />}
        {shown === 'paint' && <PaintPanel key={selected} classId={selected} />}
      </div>
      <div className="mt-3 shrink-0 border-t-2 border-(--ink)/20 pt-3">
        <Warning>{warning}</Warning>
        <div className="flex items-center gap-8">
          <div className="min-w-0 flex-1">
            {owned ? (
              <NavItem primary onClick={onPlay}>
                Play
              </NavItem>
            ) : (
              <NavItem primary disabled={short > 0} onClick={() => buyJet(selected)} value={<Coins amount={cls.price} className="text-xl font-bold" />}>
                {short > 0 ? `${formatMoney(short)} coins short` : `Buy ${cls.name}`}
              </NavItem>
            )}
          </div>
          <NavItem inline onClick={onBack}>
            Back
          </NavItem>
        </div>
      </div>
    </div>
  );
}
