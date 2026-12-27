'use client';

import { useEffect, useState } from 'react';
import BuildStrip from './BuildStrip.jsx';
import { Coins, formatMoney } from './CoinBalance.jsx';
import { levelsCost, MAX_LEVEL, PARTS, TRACKS } from './loadout.js';
import { focusOnHover } from './menuNav.js';
import { LevelPicker, NavItem } from './MenuParts.jsx';
import { buyLevels, equipLevel, maxOut } from './profile.js';
import { capStages, STAGE_NAMES, stageOf, stagesFromLevels } from './stages.js';
import { useProfile } from './useProfile.js';
import { preloadShipParts, previewStages } from './useShip.js';

const ALL_PARTS = Object.values(PARTS).flatMap((slot) => Object.values(slot));

function unlocksBetween(trackId, from, to) {
  return ALL_PARTS.filter((p) => p.needs && p.needs.track === trackId && p.needs.level > from && p.needs.level <= to).map((p) => p.name);
}

export default function UpgradePanel({ classId, start }) {
  const { jets, coins } = useProfile();
  const { levels, bought, look: shape } = jets[classId];
  const [look, setLook] = useState({ id: start || TRACKS[0].id, level: null });
  const track = TRACKS.find((t) => t.id === look.id);
  const level = look.level === null ? levels[look.id] : look.level;
  const cost = levelsCost(look.id, bought[look.id], level);
  const all = TRACKS.reduce((sum, t) => sum + levelsCost(t.id, bought[t.id], MAX_LEVEL), 0);
  const flat = TRACKS.every((t) => levels[t.id] === bought[t.id]);
  const unlocks = unlocksBetween(look.id, bought[look.id], level);

  useEffect(() => {
    preloadShipParts(classId);
  }, [classId]);
  useEffect(() => {
    if (look.level === null) {
      previewStages(classId, null);
      return;
    }
    previewStages(classId, capStages(stagesFromLevels({ ...levels, [look.id]: look.level }), shape));
  }, [classId, levels, look, shape]);
  useEffect(() => () => previewStages(classId, null), [classId]);

  const pick = (id, value) => {
    setLook({ id, level: null });
    if (value > bought[id]) buyLevels(classId, id, value);
    else equipLevel(classId, id, value);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <BuildStrip classId={classId} className="mb-1 shrink-0" />
      <ul className="min-h-32 flex-1 overflow-x-hidden overflow-y-auto pr-1 pl-1 [scrollbar-color:var(--ink)_transparent] [scrollbar-width:thin]" onMouseLeave={() => setLook((l) => ({ ...l, level: null }))}>
        {TRACKS.map((item) => {
          const have = bought[item.id];
          const now = levels[item.id];
          const next = have < MAX_LEVEL ? levelsCost(item.id, have, have + 1) : 0;
          const poor = next > coins;
          const hot = item.id === look.id;
          return (
            <li key={item.id} className={`grid grid-cols-[minmax(0,1fr)_6.5rem] items-end gap-x-3 px-2 py-1.5 ${hot ? 'bg-(--ink)/10' : ''}`}>
              <div>
                <p className="flex items-baseline justify-between gap-3 text-lg leading-tight">
                  <span className="font-bold">{item.name}</span>
                  <span className="text-base tabular-nums">level {now}</span>
                </p>
                <LevelPicker
                  name={item.name}
                  level={now}
                  bought={have}
                  max={MAX_LEVEL}
                  onPick={(value) => pick(item.id, value)}
                  onLook={(value) => setLook({ id: item.id, level: value })}
                  onFocus={() => setLook({ id: item.id, level: null })}
                />
              </div>
              <button
                type="button"
                data-nav
                data-track={item.id}
                data-autofocus={(start && start === item.id) || undefined}
                aria-disabled={!next || poor || undefined}
                aria-label={next ? `Buy ${item.name} level ${have + 1} for ${formatMoney(next)} coins` : `${item.name}, top level`}
                onFocus={() => setLook({ id: item.id, level: next ? have + 1 : null })}
                onMouseMove={focusOnHover}
                onMouseEnter={() => setLook({ id: item.id, level: next ? have + 1 : null })}
                onClick={() => {
                  if (next && !poor) pick(item.id, have + 1);
                }}
                className={`flex min-h-10 items-center justify-center px-2 text-base font-bold outline-offset-1 outline-(--mark) focus:outline-3 ${!next || poor ? 'cursor-default bg-(--ink)/5 text-(--ink)/70' : 'cursor-pointer bg-(--ink)/20 hover:bg-(--ink)/35'}`}
              >
                {next ? <Coins amount={next} /> : 'Max'}
              </button>
            </li>
          );
        })}
      </ul>
      <section aria-live="polite" className="mt-2 min-h-[5.4rem] shrink-0 border-l-4 border-(--mark) pl-3">
        <p className="flex items-baseline justify-between gap-3">
          <span className="text-xl leading-tight font-bold">
            {track.name} level {level}
          </span>
          <span className="text-base">{cost ? cost > coins ? `${formatMoney(cost - coins)} coins short` : <Coins amount={cost} /> : level === levels[look.id] ? 'Fitted' : 'Click to fit'}</span>
        </p>
        <p className="flex flex-wrap gap-x-5 text-base tabular-nums">
          {track.effects.map(([label, value]) => (
            <span key={label}>
              {label} <b>{value(level)}</b>
            </span>
          ))}
          <span>
            Shape <b>{STAGE_NAMES[stageOf(level)].toLowerCase()}</b>
          </span>
        </p>
        {unlocks.length > 0 && <p className="text-base">Unlocks {unlocks.join(', ')}.</p>}
      </section>
      {(all > 0 || !flat) && (
        <div className="shrink-0 pl-4">
          <NavItem disabled={all > coins} onClick={() => maxOut(classId)} value={all > 0 ? <Coins amount={all} /> : null}>
            {all > 0 ? 'Upgrade everything' : 'Fit every top level'}
          </NavItem>
        </div>
      )}
    </div>
  );
}
