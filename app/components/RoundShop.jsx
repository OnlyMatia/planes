'use client';

import { useSyncExternalStore } from 'react';
import BagIcon from './bagIcons.jsx';
import { TIERS } from './infantryGuns.js';
import { readShop, watchShop } from './infantryHudSync.js';
import { nameOfGood, SHOP, tierOfGood } from './roundShop.js';

const CLOSED = { open: false };

export default function RoundShop() {
  const shop = useSyncExternalStore(watchShop, readShop, () => CLOSED);
  if (!shop.open) return null;
  return (
    <div className="absolute inset-x-0 bottom-[21%] flex animate-[bagfind_0.22s_ease-out_both] justify-center max-[900px]:origin-bottom max-[900px]:scale-[0.72]">
      <div className="px-4 pt-2 pb-3" style={{ background: 'rgba(9,13,18,0.78)' }}>
        <div className="mb-2 flex items-baseline justify-between gap-6">
          <b className="text-xl leading-none">Press a number to buy</b>
          <b className="text-xl leading-none text-amber-200 tabular-nums">${shop.cash.toLocaleString('en-US')}</b>
        </div>
        <div className="flex gap-1.5">
          {SHOP.map((x, i) => {
            const why = shop.why[i];
            const off = !!why || shop.cash < x.price;
            return (
              <div key={x.id} className="w-24 border-b-[3px] px-2 pt-1 pb-1.5 text-center" style={{ background: 'rgba(255,255,255,0.09)', borderColor: TIERS[tierOfGood(x)].tone, opacity: off ? 0.42 : 1 }}>
                <div className="flex items-center justify-between">
                  <b className="text-lg leading-none text-amber-200">{i + 1}</b>
                  <span className="text-xs font-semibold tabular-nums">{why || `$${x.price.toLocaleString('en-US')}`}</span>
                </div>
                <BagIcon id={x.id} className="mx-auto h-9 w-20" />
                <div className="truncate text-sm font-semibold">{nameOfGood(x)}</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
