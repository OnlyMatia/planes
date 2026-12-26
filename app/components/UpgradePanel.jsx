'use client';

import { useEffect, useState } from 'react';
import BuildStrip from './BuildStrip.jsx';
import { SHIP_CLASSES } from './classes.js';
import { Coins, formatMoney } from './CoinBalance.jsx';
import { MAX_LEVEL, PARTS, TRACKS, upgradePrice } from './loadout.js';
import { focusOnHover } from './menuNav.js';
import { BackItem, LevelPicker, Notice } from './MenuParts.jsx';
import { buyUpgrade, equipLevel } from './profile.js';
import { STAGE_NAMES, STAGE_STARTS, stageOf, stagesFromLevels } from './stages.js';
import { preloadShipParts, previewStages } from './useShip.js';
import { useProfile } from './useProfile.js';

const ALL_PARTS = Object.values(PARTS).flatMap((slot) => Object.values(slot));

function unlocksAt(trackId, level) {
  return ALL_PARTS.filter((p) => p.needs && p.needs.track === trackId && p.needs.level === level).map((p) => p.name);
}

function Effects({ track, level, bought }) {
  const maxed = level >= MAX_LEVEL || level < bought;
  return (
    <span className="flex flex-wrap gap-x-4 text-base leading-tight tabular-nums">
      {track.effects.map(([label, value]) => {
        const now = value(level);
        const next = maxed ? now : value(level + 1);
        return (
          <span key={label} className="whitespace-nowrap">
            <span className="text-(--ink)/80">{label}</span> {now}
            {next !== now && (
              <>
                <span aria-hidden="true"> → </span>
                <span className="sr-only"> then </span>
                <span className="font-bold text-(--good)">{next}</span>
              </>
            )}
          </span>
        );
      })}
    </span>
  );
}

function NextStage({ track, level }) {
  const stage = stageOf(level);
  if (stage === 3) {
    return (
      <>
        <p className="text-lg leading-tight font-bold">{track.name}: space-age</p>
        <p className="mt-0.5 text-base leading-snug">{track.looks[2]}. This is the last stage.</p>
      </>
    );
  }
  const target = STAGE_STARTS[stage + 1];
  const unlocks = unlocksAt(track.id, target);
  return (
    <>
      <p className="text-lg leading-tight font-bold">
        {STAGE_NAMES[stage + 1]} {track.name.toLowerCase()} at level {target}
      </p>
      <p className="mt-0.5 text-base leading-snug">
        New shape: {track.looks[stage].toLowerCase()}. {unlocks.length > 0 && `Unlocks ${unlocks.join(' and ')}.`}
      </p>
    </>
  );
}

export default function UpgradePanel({ classId, onBack }) {
  const { jets, coins } = useProfile();
  const { levels, bought } = jets[classId];
  const [message, setMessage] = useState('');
  const [active, setActive] = useState(TRACKS[0].id);
  const [shopping, setShopping] = useState(true);
  const track = TRACKS.find((t) => t.id === active);
  const stage = stageOf(bought[active]);

  useEffect(() => {
    preloadShipParts(classId);
  }, [classId]);
  useEffect(() => {
    if (!shopping) {
      previewStages(classId, null);
      return;
    }
    const shown = stagesFromLevels(levels);
    const part = TRACKS.find((t) => t.id === active).part;
    previewStages(classId, { ...shown, [part]: Math.max(shown[part], Math.min(3, stage + 1)) });
  }, [classId, levels, active, stage, shopping]);
  useEffect(() => () => previewStages(classId, null), [classId]);

  const buy = (item, level, price) => {
    if (price === null) {
      setMessage(`${item.name} is already at the top level.`);
      return;
    }
    if (price > coins) {
      setMessage(`Not enough coins. ${item.name} level ${level + 1} needs ${formatMoney(price - coins)} more.`);
      return;
    }
    if (!buyUpgrade(classId, item.id)) return;
    const reached = STAGE_STARTS.indexOf(level + 1);
    setMessage(reached > 0 ? `${item.name} is now level ${level + 1}. New stage: ${STAGE_NAMES[reached].toLowerCase()}.` : `${item.name} is now level ${level + 1}.`);
  };

  const equip = (item, level) => {
    setActive(item.id);
    setShopping(false);
    if (equipLevel(classId, item.id, level)) setMessage(`${item.name} level ${level} equipped.`);
  };
  const focusBuy = (id) => {
    setActive(id);
    setShopping(true);
  };

  return (
    <>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <p className="text-base">The {SHIP_CLASSES[classId].name} changes shape at levels 5, 10 and 15. Pick any bought level to equip it.</p>
        <BuildStrip classId={classId} className="w-72" />
      </div>
      <ul>
        {TRACKS.map((item) => {
          const level = bought[item.id];
          const equipped = levels[item.id];
          const price = upgradePrice(item.id, level);
          const maxed = price === null;
          const short = !maxed && price > coins;
          const chosen = item.id === active;
          return (
            <li
              key={item.id}
              className={`-ml-4 grid grid-cols-[minmax(0,1fr)_9rem] items-center gap-x-5 gap-y-1 border-b border-(--ink)/15 py-1 pl-4 sm:grid-cols-[minmax(0,1fr)_16rem_8rem] ${chosen ? 'bg-(--ink)/10' : ''}`}
            >
              <div>
                <p className="text-lg leading-tight font-bold">{item.name}</p>
                <Effects track={item} level={equipped} bought={level} />
              </div>
              <div className="col-start-1 row-start-2 sm:col-start-2 sm:row-start-1">
                <LevelPicker
                  name={item.name}
                  level={equipped}
                  bought={level}
                  max={MAX_LEVEL}
                  onPick={(value) => equip(item, value)}
                  onFocus={() => {
                    setActive(item.id);
                    setShopping(false);
                  }}
                />
                <p aria-hidden="true" className="mt-1 flex justify-between text-sm leading-none tabular-nums">
                  <span>{STAGE_NAMES[stageOf(equipped)]}</span>
                  <span>{equipped < level ? `level ${equipped}, bought ${level}` : `level ${level} of ${MAX_LEVEL}`}</span>
                </p>
              </div>
              <button
                type="button"
                data-nav
                data-track={item.id}
                aria-disabled={maxed || short || undefined}
                aria-label={maxed ? `${item.name}, top level reached` : `Buy ${item.name} level ${level + 1} for ${formatMoney(price)} coins${short ? ', not enough coins' : ''}`}
                data-autofocus={item.id === TRACKS[0].id || undefined}
                onFocus={() => focusBuy(item.id)}
                onMouseMove={focusOnHover}
                onClick={() => buy(item, level, price)}
                className={`col-start-2 row-span-2 row-start-1 flex min-h-10 flex-col items-center justify-center border-2 px-2 text-base leading-[1.15] outline-none focus:border-(--ink) focus:bg-(--ink) focus:text-(--haze) sm:col-start-3 sm:row-span-1 ${maxed || short ? 'cursor-default border-dashed border-(--ink)/30' : 'cursor-pointer border-(--ink)/60'}`}
              >
                {maxed ? (
                  'Maxed'
                ) : (
                  <>
                    <span>{short ? 'Not enough' : 'Buy'}</span>
                    <Coins amount={price} className="font-bold" />
                  </>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <section aria-label="Next stage" className="mt-2 min-h-[4.5rem] border-l-4 border-(--mark) pl-3">
        <NextStage track={track} level={bought[active]} />
      </section>
      <Notice className="mt-1">{message}</Notice>
      <BackItem onBack={onBack} tight />
    </>
  );
}
