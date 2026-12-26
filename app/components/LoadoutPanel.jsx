'use client';

import { useRef, useState } from 'react';
import BuildStrip from './BuildStrip.jsx';
import { SHIP_CLASSES } from './classes.js';
import { Coins, formatMoney, formatNumber } from './CoinBalance.jsx';
import { activeCombo, COMBOS, computeFit, gunEndurance, isUnlocked, needText, PARTS, SLOTS } from './loadout.js';
import { BackItem, NavItem, Notice, Strip } from './MenuParts.jsx';
import { buyPart, equipPart } from './profile.js';
import { useProfile } from './useProfile.js';

const TABS = [...SLOTS, { id: 'combos', name: 'Combos' }];

const BODY_ROWS = [
  { label: 'Top speed', unit: 'km/h', of: (f) => f.boost * 3.6 },
  { label: 'Turn radius', unit: 'm', of: (f) => f.minRadius, lower: true },
  { label: 'Weight', unit: 'kg', of: (f) => f.mass, lower: true },
];

const SLOT_ROWS = {
  gun: [
    { label: 'Damage/s', of: (f) => (f.gun.damage / f.gun.interval) * 100 },
    { label: 'Damage in 30 s', of: (f) => gunEndurance(f.gun).total * 100 },
    { label: 'Longest burst', unit: 's', of: (f) => gunEndurance(f.gun).burst, digits: 1 },
    { label: 'Range', unit: 'm', of: (f) => f.gun.reach || (f.gun.kind === 'pulse' ? 2300 : f.gun.kind === 'plasma' ? 1700 : (f.gun.speed + f.speed) * 1.7) },
  ],
  missile: [
    { label: 'Damage', of: (f) => (f.missile.damage || 0) * (f.missile.salvo || 1) * 100 },
    { label: 'Lock time', unit: 's', of: (f) => f.missile.lockTime || 0, digits: 1, lower: true },
    { label: 'Lock range', unit: 'm', of: (f) => f.missile.range || 0 },
    { label: 'Reload', unit: 's', of: (f) => f.missile.reload || 0, lower: true },
  ],
  aux: [
    { label: 'Charges', of: (f) => f.aux.count },
    { label: 'Reload', unit: 's', of: (f) => f.aux.reload || 0, lower: true },
    { label: 'Afterburner', unit: 's', of: (f) => f.fuel, digits: 1 },
  ],
  plating: [
    { label: 'Armor', of: (f) => f.armor * 100 },
    { label: 'Barrier', of: (f) => f.barrier * 100 },
  ],
};

const show = (value, digits = 0) => (digits ? value.toFixed(digits) : formatNumber(value));
const comboOf = (id) => COMBOS.find((c) => c.id === id);

function specOf(slot, fit) {
  const part = fit[slot];
  if (slot === 'gun' && part.energy) return `Runs on charge: ${Math.floor(part.rounds / part.drain)} shots, refills ${formatNumber(part.refill)}% per second. Firing builds heat.`;
  if (slot === 'gun') return `${formatNumber(part.rounds)} rounds, ${formatNumber(part.damage * 100)} damage per hit`;
  if (slot === 'missile' && part.count) {
    const each = part.salvo > 1 ? `${part.count} launches of ${part.salvo}` : `${part.count} missiles`;
    if (part.emp) return `${each}, shuts targets down for up to ${part.emp.toFixed(1)} s within ${formatNumber(part.radius)} m`;
    if (part.hold) return `${each}, pulls targets in from ${formatNumber(part.radius)} m`;
    return `${each}, ${formatNumber(part.damage * 100)} damage each. Locks poorly on targets close to the ground.`;
  }
  if (slot === 'aux' && part.count) return `${part.count} ${part.count === 1 ? 'charge' : 'charges'}, press E to use`;
  return null;
}

function Comparison({ slot, now, next, changed }) {
  const rows = [...SLOT_ROWS[slot], ...BODY_ROWS];
  return (
    <table className="mt-2 w-full border-collapse text-base">
      <caption className="sr-only">{changed ? 'Jet with this part, and the change from now' : 'Jet as fitted now'}</caption>
      <tbody>
        {rows.map(({ label, unit, of, lower, digits }) => {
          const scale = digits ? 10 ** digits : 1;
          const value = Math.round(of(next) * scale) / scale;
          const delta = value - Math.round(of(now) * scale) / scale;
          const better = lower ? delta < 0 : delta > 0;
          return (
            <tr key={label} className="border-b border-(--ink)/15">
              <th scope="row" className="py-0.5 text-left font-normal">
                {label}
              </th>
              <td className="py-0.5 text-right font-bold whitespace-nowrap tabular-nums">
                {show(value, digits)}
                {unit && <span className="font-normal"> {unit}</span>}
              </td>
              <td className="w-28 py-0.5 text-right whitespace-nowrap tabular-nums">
                {changed && delta === 0 && <span className="opacity-60">same</span>}
                {changed && delta !== 0 && (
                  <span className={better ? 'text-(--good)' : 'text-(--mark)'}>
                    {delta > 0 ? '+' : '\u2212'}
                    {show(Math.abs(delta), digits)} {better ? 'better' : 'worse'}
                  </span>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function comboNote(now, next) {
  const before = comboOf(now.combo);
  const after = comboOf(next.combo);
  if (before?.id === after?.id) return after ? `Active combo: ${after.name}. ${after.description}.` : 'No combo active.';
  const parts = [];
  if (after) parts.push(`Starts the ${after.name} combo: ${after.description}.`);
  if (before) parts.push(`Ends the ${before.name} combo.`);
  return parts.join(' ');
}

function levelsFor(part, levels) {
  if (isUnlocked(part, levels)) return levels;
  return { ...levels, [part.needs.track]: part.needs.level };
}

function LockIcon() {
  return (
    <svg viewBox="0 0 12 14" aria-hidden="true" className="size-3.5 shrink-0 self-center" fill="none" stroke="currentColor" strokeWidth="1.6">
      <path d="M3 6.5 V4 a3 3 0 0 1 6 0 V6.5" />
      <rect x="1.5" y="6.5" width="9" height="6.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

function SlotPage({ classId, slot, jet, owned, coins }) {
  const [picked, setPicked] = useState(jet[slot]);
  const [message, setMessage] = useState('');
  const action = useRef(null);
  const pressedOn = useRef(null);

  const part = PARTS[slot][picked];
  const fitted = jet[slot] === picked;
  const isOwned = owned.includes(picked);
  const locked = !isUnlocked(part, jet.bought);
  const short = part.price - coins;
  const blocked = fitted || locked || (!isOwned && short > 0);
  const now = computeFit(classId, jet);
  const next = computeFit(classId, { ...jet, [slot]: picked, bought: levelsFor(part, jet.bought) });
  const spec = specOf(slot, next);

  const pick = (id) => {
    if (id === picked) return;
    setPicked(id);
    setMessage('');
  };
  const commit = () => {
    if (fitted) return;
    if (locked) {
      setMessage(`${needText(part)} on this jet.`);
      return;
    }
    if (isOwned) {
      if (equipPart(classId, slot, picked)) setMessage(`${part.name} fitted.`);
      return;
    }
    if (short > 0) {
      setMessage(`Not enough coins. You need ${formatMoney(short)} more.`);
      return;
    }
    if (buyPart(slot, picked, classId) && equipPart(classId, slot, picked)) setMessage(`${part.name} bought and fitted.`);
  };
  const press = (id) => {
    if (id !== picked) {
      pick(id);
      return;
    }
    if (isOwned || locked) commit();
    else action.current?.querySelector('button')?.focus();
  };

  return (
    <div className="mt-3 grid gap-x-8 gap-y-4 md:grid-cols-[minmax(0,1fr)_19rem]">
      <div role="radiogroup" aria-label={SLOTS.find((s) => s.id === slot).name} className="flex flex-col gap-2">
        {Object.values(PARTS[slot]).map((p) => {
          const isFitted = jet[slot] === p.id;
          const active = p.id === picked;
          const shut = !isUnlocked(p, jet.bought);
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={isFitted}
              data-nav
              data-part={p.id}
              data-current={active || undefined}
              onFocus={() => pick(p.id)}
              onPointerDown={() => {
                pressedOn.current = picked;
              }}
              onClick={(e) => {
                if (e.detail > 0 && pressedOn.current !== p.id) pick(p.id);
                else press(p.id);
              }}
              className={`cursor-pointer border-2 px-3 py-1.5 text-left outline-offset-2 outline-(--mark) focus:outline-3 ${active ? 'border-(--ink) bg-(--ink)/15' : 'border-(--ink)/25 hover:border-(--ink)/60'}`}
            >
              <span className="flex items-baseline justify-between gap-3 text-lg leading-tight">
                <span className="font-bold">{p.name}</span>
                {isFitted ? (
                  <span className="bg-(--ink) px-2 text-base text-(--haze)">Fitted</span>
                ) : shut ? (
                  <span className="flex items-baseline gap-1.5 text-base whitespace-nowrap text-(--ink)/80">
                    <LockIcon />
                    {needText(p)}
                  </span>
                ) : owned.includes(p.id) ? (
                  <span className="text-base">Owned</span>
                ) : (
                  <Coins amount={p.price} className={`text-base ${p.price > coins ? 'opacity-60' : ''}`} />
                )}
              </span>
              <span className="mt-0.5 flex items-baseline justify-between gap-3 text-base leading-tight text-(--ink)/80">
                <span>{p.description}</span>
                <span className="whitespace-nowrap tabular-nums">{p.mass < 0 ? `\u2212${-p.mass}` : p.mass} kg</span>
              </span>
            </button>
          );
        })}
      </div>
      <section aria-label={part.name}>
        <h3 className="text-2xl leading-tight font-bold">{part.name}</h3>
        {spec && <p className="mt-0.5 text-base leading-snug">{spec}</p>}
        <Comparison slot={slot} now={now} next={next} changed={!fitted} />
        <p className="mt-2 text-base leading-snug">{comboNote(now, next)}</p>
        <div ref={action} className="mt-2">
          <NavItem disabled={blocked} onClick={commit} value={!isOwned && <Coins amount={part.price} />}>
            {fitted ? 'Fitted' : locked ? 'Locked' : isOwned ? 'Fit this part' : short > 0 ? 'Not enough coins' : 'Buy and fit'}
          </NavItem>
        </div>
        <Notice>{message || (locked ? `${needText(part)} on this jet.` : !isOwned && short > 0 ? `You need ${formatMoney(short)} more coins.` : '')}</Notice>
      </section>
    </div>
  );
}

function planFor(combo, jet, ownedBySlot) {
  return Object.entries(combo.parts).map(([slot, ids]) => {
    const met = ids.includes(jet[slot]);
    const mine = ids.filter((id) => ownedBySlot[slot].includes(id));
    const use = met ? jet[slot] : mine.find((id) => isUnlocked(PARTS[slot][id], jet.bought)) || mine[0];
    const cheapest = [...ids].sort((a, b) => PARTS[slot][a].price - PARTS[slot][b].price)[0];
    return { slot, met, use, missing: use ? null : PARTS[slot][cheapest], names: ids.map((id) => PARTS[slot][id].name).join(' or ') };
  });
}

function ComboPage({ classId, jet, ownedBySlot }) {
  const [message, setMessage] = useState('');
  const active = activeCombo(jet);

  const fit = (combo, plan) => {
    const shut = plan.filter((c) => !c.met && !c.missing && !isUnlocked(PARTS[c.slot][c.use], jet.bought)).map((c) => `${PARTS[c.slot][c.use].name} (${needText(PARTS[c.slot][c.use])})`);
    if (shut.length) {
      setMessage(`Locked on this jet: ${shut.join(', ')}.`);
      return;
    }
    const missing = plan.filter((c) => c.missing).map((c) => c.missing.name);
    if (missing.length) {
      setMessage(`Buy first: ${missing.join(', ')}.`);
      return;
    }
    plan.forEach((c) => {
      if (!c.met) equipPart(classId, c.slot, c.use);
    });
    setMessage(`${combo.name} parts fitted.`);
  };

  return (
    <div className="mt-3">
      <p className="text-base">One combo works at a time. Choose one to fit its parts if you own them.</p>
      <div className="mt-2 grid gap-2 md:grid-cols-2">
        {COMBOS.map((combo) => {
          const plan = planFor(combo, jet, ownedBySlot);
          const isActive = combo.id === active?.id;
          const met = plan.filter((c) => c.met).length;
          return (
            <button
              key={combo.id}
              type="button"
              data-nav
              data-combo={combo.id}
              onClick={() => fit(combo, plan)}
              className={`flex cursor-pointer flex-col items-stretch border-2 px-3 py-1.5 text-left outline-offset-2 outline-(--mark) focus:outline-3 ${isActive ? 'border-(--ink) bg-(--ink)/15' : 'border-(--ink)/25 hover:border-(--ink)/60'}`}
            >
              <span className="flex items-baseline justify-between gap-3 text-lg leading-tight">
                <span className="font-bold">{combo.name}</span>
                {isActive ? (
                  <span className="bg-(--ink) px-2 text-base text-(--haze)">Active</span>
                ) : (
                  <span className="text-base">
                    {met} of {plan.length} fitted
                  </span>
                )}
              </span>
              <span className="block text-base leading-snug">{combo.description}</span>
              {plan.map((c) => (
                <span key={c.slot} className={`flex gap-2 text-base leading-snug ${c.met ? 'text-(--good)' : 'text-(--ink)/80'}`}>
                  <svg viewBox="0 0 12 12" aria-hidden="true" className="mt-1.5 size-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8">
                    {c.met ? <path d="M1.5 6.5 L4.8 9.8 L10.5 2.5" /> : <circle cx="6" cy="6" r="4.2" />}
                  </svg>
                  <span>
                    <span className="sr-only">{c.met ? 'Met: ' : 'Not met: '}</span>
                    {SLOTS.find((s) => s.id === c.slot).name}: {c.names}
                  </span>
                </span>
              ))}
            </button>
          );
        })}
      </div>
      <Notice className="mt-1">{message}</Notice>
    </div>
  );
}

export default function LoadoutPanel({ classId, onBack }) {
  const [tab, setTab] = useState('gun');
  const { jets, owned, coins } = useProfile();
  const jet = jets[classId];
  return (
    <>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <p className="text-base">Bought parts fit every jet. Fitting them here changes only the {SHIP_CLASSES[classId].name}.</p>
        <BuildStrip classId={classId} className="w-72" />
      </div>
      <Strip label="Slot" options={TABS} value={tab} onChange={setTab} autoFocus />
      {tab === 'combos' ? (
        <ComboPage classId={classId} jet={jet} ownedBySlot={owned} />
      ) : (
        <SlotPage key={`${tab}-${jet.build}`} classId={classId} slot={tab} jet={jet} owned={owned[tab]} coins={coins} />
      )}
      <BackItem onBack={onBack} tight />
    </>
  );
}
