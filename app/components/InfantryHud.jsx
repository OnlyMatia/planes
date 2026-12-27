'use client';

import { useEffect, useRef } from 'react';
import { GRENADES, GUN_ORDER, GUNS } from './infantryGuns.js';
import { FOE_MARKS, HURTS, LINES, MATES, nodes, resetInfantryHud } from './infantryHudSync.js';
import { SECTORS } from './infantryLayout.js';

const FONT = "Bahnschrift, 'DIN Alternate', 'Roboto Condensed', 'Liberation Sans Narrow', 'Arial Narrow', sans-serif";
const SHADOW = '0 1px 2px rgba(0,0,0,0.75), 0 0 6px rgba(0,0,0,0.45)';
const DROP = 'drop-shadow(0 1px 1.5px rgba(0,0,0,0.7))';
const PLATE = 'rgba(9,13,18,0.6)';
const TRACK = 'rgba(255,255,255,0.16)';
const BIG = '[@media(min-width:1600px)_and_(min-height:900px)]:[zoom:1.25]';
const SHORT = { rifle: 'Rifle', lmg: 'MG', sniper: 'Sniper', launcher: 'Rocket' };
const range = (n) => Array.from({ length: n }, (_, i) => i);

function Bar({ name, color, className = '' }) {
  return (
    <div className={`h-1.5 overflow-hidden ${className}`} style={{ background: TRACK }}>
      <div data-foot={name} className="h-full w-full origin-left" style={{ background: color }} />
    </div>
  );
}

function Row({ hotkey, label, children }) {
  return (
    <div className="flex h-6 items-center gap-2">
      <span className="w-4 text-center text-[11px] font-bold text-amber-200">{hotkey}</span>
      <span className="flex-1">{label}</span>
      {children}
    </div>
  );
}

export default function InfantryHud() {
  const root = useRef(null);

  useEffect(() => {
    const hud = { root: root.current };
    for (const el of root.current.querySelectorAll('[data-foot]')) hud[el.dataset.foot] = el;
    for (const list of ['steps', 'mates', 'foes', 'arms', 'hurts', 'slots', 'bombs', 'lines']) hud[list] = [...hud[list].children];
    resetInfantryHud();
    nodes.hud = hud;
    const canvas = hud.map;
    const fit = () => {
      const size = Math.round(canvas.clientWidth);
      if (!size) return;
      const wanted = Math.round(size * Math.min(2, window.devicePixelRatio || 1));
      if (canvas.width !== wanted) {
        canvas.width = wanted;
        canvas.height = wanted;
      }
      canvas.mapSize = size;
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(canvas);
    return () => {
      watch.disconnect();
      if (nodes.hud === hud) nodes.hud = null;
    };
  }, []);

  return (
    <div ref={root} className="pointer-events-none absolute inset-0 overflow-hidden text-sm text-white select-none" style={{ textShadow: SHADOW, fontFamily: FONT }}>
      <div data-foot="scope" className="absolute inset-0 opacity-0" style={{ background: 'radial-gradient(circle at center, transparent 0, transparent calc(43vh - 3px), #05070a 43vh)' }}>
        <svg className="absolute top-1/2 left-1/2 h-[86vh] w-[86vh] -translate-x-1/2 -translate-y-1/2" viewBox="-100 -100 200 200">
          <circle r="99" fill="none" stroke="#05070a" strokeWidth="2.4" />
          <path d="M-100 0 H-34 M100 0 H34 M0 100 V34" stroke="#0a0d10" strokeWidth="1.5" />
          <path d="M-34 0 H-1.6 M34 0 H1.6 M0 34 V1.6 M0 -100 V-1.6" stroke="#0a0d10" strokeWidth="0.4" />
          <path d="M-24 -1.3 V1.3 M-16 -1.3 V1.3 M-8 -1.3 V1.3 M8 -1.3 V1.3 M16 -1.3 V1.3 M24 -1.3 V1.3 M-1.3 8 H1.3 M-1.3 16 H1.3 M-1.3 24 H1.3" stroke="#0a0d10" strokeWidth="0.4" />
          <circle r="0.7" fill="#ff4a30" />
        </svg>
      </div>
      <div data-foot="red" className="absolute inset-0 opacity-0" style={{ background: 'radial-gradient(ellipse at center, transparent 45%, rgba(190,24,10,0.62) 100%)' }} />

      <div data-foot="mates">
        {range(MATES).map((i) => (
          <div key={i} className="absolute top-0 left-0 opacity-0" style={{ filter: DROP }}>
            <div className="absolute h-0 w-0 -translate-x-1/2 -translate-y-full border-x-[5px] border-t-[7px] border-x-transparent border-t-sky-300" />
          </div>
        ))}
      </div>

      <div data-foot="foes">
        {range(FOE_MARKS).map((i) => (
          <div key={i} className="absolute top-0 left-0 opacity-0" style={{ filter: DROP }}>
            <div className="absolute h-2 w-2 -translate-x-1/2 -translate-y-full rotate-45 bg-red-500" />
          </div>
        ))}
      </div>

      <div data-foot="goal" className="absolute top-0 left-0 text-amber-200 opacity-0" style={{ filter: DROP }}>
        <svg width="30" height="30" viewBox="-15 -15 30 30" className="absolute" style={{ left: -15, top: -15 }}>
          <path d="M0 -11 L11 0 L0 11 L-11 0 Z" fill="rgba(9,13,18,0.4)" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
          <circle r="2.6" fill="currentColor" />
        </svg>
        <div data-foot="goalText" className="absolute top-4 left-0 -translate-x-1/2 px-1 text-xs font-semibold whitespace-nowrap tabular-nums" style={{ background: PLATE }} />
      </div>

      <div className="absolute top-1/2 left-1/2">
        <div data-foot="cross" className="absolute opacity-0" style={{ filter: DROP }}>
          <div data-foot="arms">
            {range(4).map((i) => (
              <div key={i} className="absolute h-0.5 w-2.5 bg-current" style={{ left: 0, top: -1, transformOrigin: '0 1px' }} />
            ))}
          </div>
          <div className="absolute h-0.5 w-0.5 bg-current" style={{ left: -1, top: -1 }} />
        </div>
        <svg data-foot="mark" width="44" height="44" viewBox="-22 -22 44 44" className="absolute opacity-0" style={{ left: -22, top: -22, filter: DROP }}>
          <path d="M-16 -16 L-7 -7 M16 -16 L7 -7 M-16 16 L-7 7 M16 16 L7 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
        <div data-foot="friend" className="absolute top-7 -translate-x-1/2 px-1.5 text-xs font-semibold text-sky-200 opacity-0" style={{ background: PLATE }}>
          Friend
        </div>
        <div data-foot="hurts">
          {range(HURTS).map((i) => (
            <svg key={i} width="320" height="320" viewBox="-160 -160 320 320" className="absolute opacity-0" style={{ left: -160, top: -160 }}>
              <path d="M-46 -131 A 139 139 0 0 1 46 -131 L0 -146 Z" fill="rgb(255,60,38)" fillOpacity="0.88" />
            </svg>
          ))}
        </div>
        <div data-foot="hint" className="absolute top-24 -translate-x-1/2 px-3 py-0.5 text-base font-semibold whitespace-nowrap opacity-0" style={{ background: PLATE }} />
      </div>

      <div className={`${BIG} absolute top-4 left-4 flex gap-4 px-3 py-1.5`} style={{ background: PLATE }}>
        <span>
          Enemies down <b data-foot="kills" className="ml-1 text-base tabular-nums" />
        </span>
        <span>
          Coins <b data-foot="coins" className="ml-1 text-base text-amber-200 tabular-nums" />
        </span>
      </div>

      <div className="absolute top-3 right-3">
        <canvas data-foot="map" className="block aspect-square w-[clamp(7.25rem,13vw,13rem)]" />
      </div>

      <div className={`${BIG} absolute inset-x-0 top-4 flex justify-center max-[900px]:origin-top max-[900px]:scale-[0.8]`}>
        <div className="w-72 px-4 py-2" style={{ background: PLATE }}>
          <div className="flex items-baseline justify-between gap-3 whitespace-nowrap">
            <b data-foot="sector" className="text-xl leading-tight" />
            <span>
              Troops left <b data-foot="tickets" className="ml-0.5 text-base tabular-nums" />
            </span>
          </div>
          <Bar name="progress" color="rgb(110,200,255)" className="mt-1 h-2" />
          <div className="mt-1.5 flex items-center justify-between">
            <span data-foot="state" className="text-xs font-semibold" />
            <span data-foot="steps" className="flex gap-1">
              {SECTORS.map((s) => (
                <span key={s.id} className="h-2 w-4" />
              ))}
            </span>
          </div>
        </div>
      </div>

      <b data-foot="notice" className="absolute inset-x-0 top-[21%] text-center text-4xl leading-tight opacity-0" />

      <div className={`${BIG} absolute bottom-10 left-4 origin-bottom-left max-[900px]:scale-[0.7]`}>
        <div className="w-44 px-3 py-2" style={{ background: PLATE }}>
          <div className="mb-1 flex items-baseline justify-between">
            <span>Health</span>
            <b data-foot="health" className="text-2xl leading-none tabular-nums" />
          </div>
          <Bar name="healthBar" color="rgb(143,211,166)" className="h-2" />
        </div>
      </div>

      <div className={`${BIG} absolute right-4 bottom-10 origin-bottom-right max-[900px]:scale-[0.7]`}>
        <div data-foot="slots" className="mb-1 flex gap-1">
          {GUN_ORDER.map((id, i) => (
            <span key={id} className="flex-1 px-1.5 py-0.5 text-center text-xs font-semibold whitespace-nowrap" style={{ background: PLATE }}>
              {i + 1} {SHORT[id] || GUNS[id].name}
            </span>
          ))}
        </div>
        <div className="w-60 px-3 py-2" style={{ background: PLATE }}>
          <div className="flex items-baseline justify-between gap-2">
            <span data-foot="gun" className="truncate font-semibold" />
            <span className="whitespace-nowrap">
              <b data-foot="mag" className="text-3xl leading-none tabular-nums" /> / <span data-foot="reserve" className="text-base tabular-nums" />
            </span>
          </div>
          <Bar name="load" color="#ffffff" className="mt-1 mb-1.5" />
          <Row hotkey="G" label="Grenades">
            <span data-foot="bombs" className="flex gap-1">
              {range(GRENADES).map((i) => (
                <span key={i} className="h-2.5 w-2.5 rounded-full" />
              ))}
            </span>
          </Row>
          <Row hotkey="E" label="Air strike">
            <span data-foot="strike" className="font-semibold whitespace-nowrap tabular-nums" />
          </Row>
          <Bar name="strikeBar" color="rgb(140,232,166)" className="h-1" />
        </div>
      </div>

      <div data-foot="down" className="absolute top-[64%] left-1/2 -translate-x-1/2 px-6 py-2 text-center opacity-0" style={{ background: PLATE }}>
        <div className="text-2xl font-bold">You are out</div>
        <div data-foot="downText" className="text-lg tabular-nums" />
      </div>

      <div data-foot="lines" className="absolute top-[42%] flex flex-col items-start gap-0.5" style={{ left: 'calc(50% + 9rem)' }}>
        {range(LINES).map((i) => (
          <div key={i} className="px-3 text-base font-semibold whitespace-nowrap opacity-0" style={{ background: PLATE }}>
            <span className="mr-2 text-amber-200 tabular-nums" />
            <span />
          </div>
        ))}
      </div>
    </div>
  );
}
