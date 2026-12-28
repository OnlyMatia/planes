'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import BagIcon from './bagIcons.jsx';
import { bag, watchBag } from './footBag.js';
import { startPointer } from './bagPointer.js';
import { field } from './infantry.js';
import { GRENADES, GUNS } from './infantryGuns.js';
import { GOODS, isGun, nameOfItem } from './infantryLoot.js';
import { HEALS } from './infantryMeds.js';
import { kit } from './infantryPlayer.js';

const PANEL = 'rgba(12,17,22,0.88)';
const SLOT = 'rgba(255,255,255,0.07)';

function Cell({ item, where, i, mark, wait = 0 }) {
  const gun = isGun(item);
  return (
    <div
      data-cell={`${where}:${i}`}
      className="relative h-[4.6rem] w-[5.4rem] data-[hot]:outline-2 data-[hot]:outline-amber-200 data-[lifted]:[&>*]:opacity-25"
      style={{ background: mark ? 'rgba(255,211,107,0.2)' : SLOT, boxShadow: mark ? 'inset 0 0 0 2px rgb(255,211,107)' : 'inset 0 0 0 1px rgba(255,255,255,0.12)' }}
    >
      {item && (
        <div key={`${item.id}`} className="absolute inset-0 flex animate-[bagfind_0.22s_ease-out_both] flex-col items-center justify-between px-1 pt-2 pb-1" style={{ animationDelay: `${wait}ms` }}>
          <BagIcon id={item.id} className="h-8 w-[4.6rem]" />
          <div className="flex w-full items-baseline justify-between gap-1 text-[11px] leading-none font-semibold">
            <span className="truncate">{gun ? GUNS[item.id].short : GOODS[item.id].name}</span>
            <span className="text-amber-200 tabular-nums">{gun ? (GUNS[item.id].melee ? '' : item.mag + item.reserve) : item.n > 1 ? `×${item.n}` : ''}</span>
          </div>
        </div>
      )}
    </div>
  );
}

function Grid({ list, where, columns, mark = -1, search = false }) {
  return (
    <div className="grid w-max gap-1.5" style={{ gridTemplateColumns: `repeat(${columns}, 5.4rem)` }}>
      {list.map((item, i) => (
        <Cell key={i} item={item} where={where} i={i} mark={i === mark} wait={search ? i * 45 : 0} />
      ))}
    </div>
  );
}

function Count({ id, name, text }) {
  return (
    <div className="flex items-center gap-1.5">
      <BagIcon id={id} className="h-6 w-12" />
      <span>{name}</span>
      <b className="tabular-nums">{text}</b>
    </div>
  );
}

const itemAt = (cell) => (cell ? { chest: bag.chest?.items, slots: kit.slots, bag: kit.bag }[cell.where]?.[cell.i] : null);

function Panel() {
  const root = useRef(null);
  const pointer = useRef(null);
  const ghost = useRef(null);
  const [hot, setHot] = useState(null);
  const { chest } = bag;

  useEffect(() => {
    bag.pointer = { root: root.current, pointer: pointer.current, ghost: ghost.current, onHot: (cell) => setHot(cell ? { where: cell.where, i: cell.i } : null) };
    startPointer();
    return () => {
      bag.pointer = null;
    };
  }, []);

  const seen = itemAt(hot);
  const info = seen ? (isGun(seen) ? GUNS[seen.id].text : GOODS[seen.id].text) : bag.note;
  return (
    <div ref={root} className="pointer-events-auto absolute inset-0 flex cursor-none flex-col items-center justify-center" style={{ background: 'rgba(4,7,10,0.35)', textShadow: 'none' }}>
      <div className="flex items-stretch gap-3 max-[1180px]:scale-[0.8]">
        <div className="px-5 pt-3 pb-5" style={{ background: PANEL }}>
          <div className="mb-2 flex items-baseline justify-between">
            <b className="text-lg">Your bag</b>
            <span className="opacity-75">Tab</span>
          </div>
          <Grid list={kit.bag} where="bag" columns={6} />
          <div className="mt-4 mb-1.5 font-semibold">In your hands: keys 1 to 6</div>
          <Grid list={kit.slots} where="slots" columns={6} mark={kit.at} />
          <div className="mt-4 flex justify-between text-[13px]">
            <Count id="aid" name="First aid" text={`${kit.heals}/${HEALS}`} />
            <Count id="grenade" name="Grenades" text={`${kit.grenades}/${GRENADES}`} />
            <Count id="armor" name="Armor" text={`${Math.round(field.me.armor || 0)}%`} />
          </div>
        </div>
        {chest && (
          <div className="px-5 pt-3 pb-5" style={{ background: 'rgba(38,28,16,0.9)' }}>
            <div className="mb-2 flex items-baseline justify-between">
              <b className="text-lg">{chest.type === 'body' ? (/^(Friendly|Enemy)$/.test(chest.name) ? `${chest.name} soldier` : chest.name) : 'Chest'}</b>
              <span className="opacity-75">F</span>
            </div>
            <Grid list={chest.items} where="chest" columns={3} search />
          </div>
        )}
      </div>
      <div className="mt-3 flex min-h-14 w-[38rem] flex-col items-center justify-center px-4 py-1.5 text-center" style={{ background: PANEL }}>
        <b className="text-base">{seen ? nameOfItem(seen) : info ? '' : chest ? 'Click a thing to take it, or drag it where you want it' : 'Drag your guns to swap them'}</b>
        {info && <span className={seen ? 'text-sm' : 'text-base font-semibold'}>{info}</span>}
      </div>
      <div ref={ghost} className="pointer-events-none absolute top-0 left-0 h-[4.6rem] w-[5.4rem] opacity-0 drop-shadow-lg" />
      <div ref={pointer} className="pointer-events-none absolute top-0 left-0">
        <svg width="22" height="26" viewBox="0 0 22 26" style={{ filter: 'drop-shadow(0 1px 2px rgba(0,0,0,0.8))' }}>
          <path d="M1 1 L1 20 L6.2 15.4 L9.6 23.6 L13.4 22 L10 14 H17 Z" fill="#ffffff" stroke="#101418" strokeWidth="1.4" />
        </svg>
      </div>
    </div>
  );
}

export default function FootBag() {
  useSyncExternalStore(
    watchBag,
    () => bag.version,
    () => 0,
  );
  return bag.open ? <Panel key={bag.chest ? bag.chest.id : 'own'} /> : null;
}
