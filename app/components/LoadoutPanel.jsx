'use client';

import { useState } from 'react';
import BuildStrip from './BuildStrip.jsx';
import { Coins, formatMoney, formatNumber } from './CoinBalance.jsx';
import { activeCombo, COMBOS, computeFit, gunEndurance, isUnlocked, needText, PARTS, SLOTS } from './loadout.js';
import { buyPart, equipPart } from './profile.js';
import { useProfile } from './useProfile.js';

const perSecond = (gun) => (gun.damage / gun.interval) * 100;
const reachOf = (f) => f.gun.reach || (f.gun.kind === 'pulse' ? 2300 : f.gun.kind === 'plasma' ? 1700 : (f.gun.speed + f.speed) * 1.7);

const FACTS = {
  gun: [
    ['Damage', (f) => `${formatNumber(perSecond(f.gun))}/s`],
    ['Range', (f) => `${formatNumber(reachOf(f))} m`],
    ['Longest burst', (f) => `${gunEndurance(f.gun).burst.toFixed(1)} s`],
  ],
  missile: [
    ['Damage', (f) => formatNumber((f.missile.damage || 0) * (f.missile.salvo || 1) * 100)],
    ['Lock', (f) => `${(f.missile.lockTime || 0).toFixed(1)} s`],
    ['Range', (f) => `${formatNumber(f.missile.range || 0)} m`],
  ],
  aux: [
    ['Uses', (f) => (f.aux.count ? formatNumber(f.aux.count) : 'always on')],
    ['Reload', (f) => (f.aux.reload ? `${formatNumber(f.aux.reload)} s` : 'none')],
  ],
  plating: [
    ['Armor', (f) => formatNumber(f.armor * 100)],
    ['Top speed', (f) => `${formatNumber(f.boost * 3.6)} km/h`],
  ],
};

function LockIcon() {
  return (
    <svg viewBox="0 0 12 14" aria-hidden="true" className="size-3.5 shrink-0 self-center" fill="none" stroke="currentColor" strokeWidth="1.6">
      <path d="M3 6.5 V4 a3 3 0 0 1 6 0 V6.5" />
      <rect x="1.5" y="6.5" width="9" height="6.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

function Tile({ name, active, note, onPick, onLook, id }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      data-nav
      data-part={id}
      data-current={active || undefined}
      onFocus={onLook}
      onMouseEnter={onLook}
      onClick={onPick}
      className={`flex min-h-12 cursor-pointer flex-col justify-center px-2 py-1 text-left text-base leading-tight outline-offset-1 outline-(--mark) focus:outline-3 ${active ? 'bg-(--ink) font-bold text-(--haze)' : 'bg-(--ink)/10 hover:bg-(--ink)/25'}`}
    >
      <span className="line-clamp-2 w-full">{name}</span>
      {note && <span className="text-sm font-normal">{note}</span>}
    </button>
  );
}

function comboPlan(combo, jet, owned) {
  let cost = 0;
  let locked = null;
  const picks = [];
  for (const [slot, ids] of Object.entries(combo.parts)) {
    if (ids.includes(jet[slot])) continue;
    const open = ids.filter((id) => isUnlocked(PARTS[slot][id], jet.bought));
    const use = open.find((id) => owned[slot].includes(id)) || [...open].sort((a, b) => PARTS[slot][a].price - PARTS[slot][b].price)[0];
    if (!use) {
      locked = PARTS[slot][ids[0]];
      continue;
    }
    if (!owned[slot].includes(use)) cost += PARTS[slot][use].price;
    picks.push([slot, use]);
  }
  return { cost, locked, picks };
}

export default function LoadoutPanel({ classId, onUpgrade }) {
  const { jets, owned, coins } = useProfile();
  const jet = jets[classId];
  const [look, setLook] = useState({ slot: 'gun', id: jet.gun });
  const combo = activeCombo(jet);

  const pick = (slot, part) => {
    setLook({ slot, id: part.id });
    if (!isUnlocked(part, jet.bought)) {
      onUpgrade(part.needs.track);
      return;
    }
    if (!owned[slot].includes(part.id) && !buyPart(slot, part.id, classId)) return;
    equipPart(classId, slot, part.id);
  };
  const pickCombo = (item, plan) => {
    setLook({ slot: 'combo', id: item.id });
    if (plan.locked) {
      onUpgrade(plan.locked.needs.track);
      return;
    }
    if (plan.cost > coins) return;
    for (const [slot, id] of plan.picks) {
      if (!owned[slot].includes(id)) buyPart(slot, id, classId);
      equipPart(classId, slot, id);
    }
  };

  const shownCombo = look.slot === 'combo' ? COMBOS.find((c) => c.id === look.id) : null;
  const part = shownCombo ? null : PARTS[look.slot][look.id];
  const levels = part?.needs ? { ...jet.bought, [part.needs.track]: Math.max(jet.bought[part.needs.track], part.needs.level) } : jet.bought;
  const fit = part ? computeFit(classId, { ...jet, [look.slot]: look.id, bought: levels }) : null;
  const plan = shownCombo ? comboPlan(shownCombo, jet, owned) : null;
  const status = part
    ? !isUnlocked(part, jet.bought)
      ? `${needText(part)}. Click to go there.`
      : jet[look.slot] === part.id
        ? 'Fitted'
        : owned[look.slot].includes(part.id)
          ? 'Click to fit'
          : part.price > coins
            ? `${formatMoney(part.price - coins)} coins short`
            : 'Click to buy and fit'
    : plan.locked
      ? `${needText(plan.locked)}. Click to go there.`
      : combo?.id === shownCombo.id
        ? 'Active'
        : 'Click to fit all its parts';

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <BuildStrip classId={classId} className="mb-2 shrink-0" />
      <div className="min-h-32 flex-1 overflow-x-hidden overflow-y-auto pr-1 pl-1 [scrollbar-color:var(--ink)_transparent] [scrollbar-width:thin]">
        {SLOTS.map(({ id: slot, name }) => (
          <div key={slot} className="mb-2.5">
            <p className="mb-1 text-lg leading-tight font-bold">{name}</p>
            <div role="radiogroup" aria-label={name} className="grid grid-cols-4 gap-1 max-[560px]:grid-cols-3">
              {Object.values(PARTS[slot]).map((p) => {
                const active = jet[slot] === p.id;
                const shut = !isUnlocked(p, jet.bought);
                const mine = owned[slot].includes(p.id);
                return (
                  <Tile
                    key={p.id}
                    id={p.id}
                    name={p.name}
                    active={active}
                    onLook={() => setLook({ slot, id: p.id })}
                    onPick={() => pick(slot, p)}
                    note={
                      shut ? (
                        <span className="flex gap-1">
                          <LockIcon /> level {p.needs.level}
                        </span>
                      ) : mine ? null : (
                        <Coins amount={p.price} className={p.price > coins ? 'opacity-60' : ''} />
                      )
                    }
                  />
                );
              })}
            </div>
          </div>
        ))}
        <p className="mb-1 text-lg leading-tight font-bold">Ready sets</p>
        <div role="radiogroup" aria-label="Ready sets" className="grid grid-cols-4 gap-1 max-[560px]:grid-cols-3">
          {COMBOS.map((c) => {
            const p = comboPlan(c, jet, owned);
            return (
              <Tile
                key={c.id}
                id={c.id}
                name={c.name}
                active={combo?.id === c.id}
                onLook={() => setLook({ slot: 'combo', id: c.id })}
                onPick={() => pickCombo(c, p)}
                note={
                  p.locked ? (
                    <span className="flex gap-1">
                      <LockIcon /> locked
                    </span>
                  ) : p.cost ? (
                    <Coins amount={p.cost} />
                  ) : null
                }
              />
            );
          })}
        </div>
      </div>
      <section aria-live="polite" className="mt-2 min-h-[7.6rem] shrink-0 border-l-4 border-(--mark) pl-3">
        <p className="flex items-baseline justify-between gap-3">
          <span className="text-xl leading-tight font-bold">{(part || shownCombo).name}</span>
          <span className="text-base">{status}</span>
        </p>
        <p className="min-h-[2lh] text-base leading-snug">{part ? part.description : `${shownCombo.description}.`}</p>
        <p className="mt-1 flex flex-wrap gap-x-5 text-base tabular-nums">
          {part
            ? (part.count === 0 && look.slot === 'missile' ? [] : FACTS[look.slot]).map(([label, of]) => (
                <span key={label}>
                  {label} <b>{of(fit)}</b>
                </span>
              ))
            : Object.entries(shownCombo.parts).map(([slot, ids]) => (
                <span key={slot}>{ids.map((id) => PARTS[slot][id].name).join(' or ')}</span>
              ))}
        </p>
      </section>
    </div>
  );
}
