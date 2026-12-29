'use client';

import { useCallback, useSyncExternalStore } from 'react';
import BagIcon from './bagIcons.jsx';
import { GROUPS } from './bombRules.js';
import { GUNS, KNIVES, TIERS } from './infantryGuns.js';
import { readShop, watchShop } from './infantryHudSync.js';
import { nameOfGood, SHOP, tierOfGood } from './roundShop.js';
import { attachPointer } from './shopPointer.js';

const CLOSED = { open: false };
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
const CARD = 'flex items-center gap-2 border-l-[3px] px-2 data-hot:bg-white/30';

function Good({ x, i, why, poor }) {
  return (
    <div data-buy={i} className={`${CARD} h-12 w-52`} style={{ background: 'rgba(255,255,255,0.09)', borderColor: TIERS[tierOfGood(x)].tone, opacity: why || poor ? 0.42 : 1 }}>
      <b className="w-3 text-base leading-none text-amber-200">{KEYS[i] || ''}</b>
      <BagIcon id={x.id} className="h-8 w-16 shrink-0" />
      <div className="min-w-0 leading-tight">
        <div className="truncate text-sm font-semibold">{nameOfGood(x)}</div>
        <div className="text-sm tabular-nums">{why || `$${x.price.toLocaleString('en-US')}`}</div>
      </div>
    </div>
  );
}

export default function RoundShop() {
  const shop = useSyncExternalStore(watchShop, readShop, () => CLOSED);
  const pointer = useCallback((el) => attachPointer(el), []);
  if (!shop.open) return null;
  return (
    <>
      <div className="absolute inset-x-0 top-[19%] flex animate-[bagfind_0.22s_ease-out_both] justify-center max-[1000px]:origin-top max-[1000px]:scale-[0.74]">
        <div className="px-5 pt-3 pb-4" style={{ background: 'rgba(9,13,18,0.86)' }}>
          <div className="mb-3 flex items-baseline gap-6">
            <b className="text-2xl leading-none">Buy</b>
            <span className="flex-1 text-base">Click or press a number. B closes</span>
            <b className="text-2xl leading-none text-amber-200 tabular-nums">${shop.cash.toLocaleString('en-US')}</b>
          </div>
          <div className="flex gap-3">
            {GROUPS.map((group) => (
              <div key={group}>
                <div className="mb-1.5 text-base font-semibold">{group}</div>
                <div className="grid gap-1.5">
                  {SHOP.map((x, i) => x.group === group && <Good key={x.id} x={x} i={i} why={shop.why[i]} poor={shop.cash < shop.cost[i]} />)}
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 mb-1.5 text-base font-semibold">Your knife</div>
          <div className="flex gap-3">
            {KNIVES.map((id) => (
              <div key={id} data-knife={id} className={`${CARD} h-14 w-52`} style={{ background: shop.knife === id ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.09)', color: shop.knife === id ? '#0b131a' : undefined, textShadow: shop.knife === id ? 'none' : undefined, borderColor: TIERS.gold.tone }}>
                <BagIcon id={id} className="h-10 w-20 shrink-0" />
                <span className="text-sm leading-tight font-semibold">{GUNS[id].name}</span>
              </div>
            ))}
          </div>
          <div className="mt-2 text-sm">Press 3 to hold it and V to play with it</div>
        </div>
      </div>
      <div ref={pointer} className="absolute top-0 left-0 z-10">
        <svg width="22" height="26" viewBox="0 0 22 26" style={{ filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.8))' }}>
          <path d="M1 1 L1 20 L6.2 15.4 L9.6 23.6 L13.4 22 L10 14 H17 Z" fill="#ffffff" stroke="#101418" strokeWidth="1.4" />
        </svg>
      </div>
    </>
  );
}
