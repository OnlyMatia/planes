'use client';

import { useState } from 'react';
import { SHIP_CLASSES } from './classes.js';
import { Coins, formatNumber } from './CoinBalance.jsx';
import { MAX_LEVEL, TRACKS, upgradePrice } from './loadout.js';
import { focusOnHover } from './menuNav.js';
import { BackItem, Notice, Pips } from './MenuParts.jsx';
import { buyUpgrade } from './profile.js';
import { useProfile } from './useProfile.js';

export default function UpgradePanel({ classId, onBack }) {
  const { jets, coins } = useProfile();
  const levels = jets[classId].levels;
  const [message, setMessage] = useState('');

  const buy = (track, level, price) => {
    if (price === null) {
      setMessage(`${track.name} is already at the top level.`);
      return;
    }
    if (price > coins) {
      setMessage(`Not enough coins. ${track.name} level ${level + 1} needs ${formatNumber(price - coins)} more.`);
      return;
    }
    if (buyUpgrade(classId, track.id)) setMessage(`${track.name} is now level ${level + 1}.`);
  };

  return (
    <>
      <p className="mb-2 text-base">Each level adds the effect shown. Upgrades stay on the {SHIP_CLASSES[classId].name}.</p>
      <ul>
        {TRACKS.map((track) => {
          const level = levels[track.id];
          const price = upgradePrice(track.id, level);
          const maxed = price === null;
          const short = !maxed && price > coins;
          return (
            <li
              key={track.id}
              className="-ml-4 grid grid-cols-[minmax(0,1fr)_9rem] items-center gap-x-6 gap-y-1 border-b border-(--ink)/15 py-1 pl-4 focus-within:bg-(--ink)/10 sm:grid-cols-[minmax(0,1fr)_12.5rem_9rem]"
            >
              <div>
                <p className="text-lg leading-tight font-bold">{track.name}</p>
                <p className="text-base leading-tight text-(--ink)/80">{track.effect}</p>
              </div>
              <div className="col-start-1 row-start-2 flex items-center gap-3 sm:col-start-2 sm:row-start-1">
                <span className="flex-1">
                  <Pips value={level} total={MAX_LEVEL} label={`Level ${level} of ${MAX_LEVEL}`} />
                </span>
                <span aria-hidden="true" className="w-11 text-right text-base tabular-nums">
                  {level} / {MAX_LEVEL}
                </span>
              </div>
              <button
                type="button"
                data-nav
                data-track={track.id}
                aria-disabled={maxed || short || undefined}
                aria-label={maxed ? `${track.name}, top level reached` : `Buy ${track.name} level ${level + 1} for ${formatNumber(price)} coins${short ? ', not enough coins' : ''}`}
                onMouseMove={focusOnHover}
                onClick={() => buy(track, level, price)}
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
      <Notice className="mt-1">{message}</Notice>
      <BackItem onBack={onBack} tight />
    </>
  );
}
