'use client';

import { useEffect, useRef } from 'react';
import BagIcon from './bagIcons.jsx';
import FootBag from './FootBag.jsx';
import KillFeed from './KillFeed.jsx';
import RoundShop from './RoundShop.jsx';
import ScoreTable from './ScoreTable.jsx';
import { START_SLOTS, THROWS } from './infantryGuns.js';
import { HEALS } from './infantryMeds.js';
import { HURTS, LINES, MATES, nodes, resetInfantryHud, STEPS } from './infantryHudSync.js';

const FONT = "Bahnschrift, 'DIN Alternate', 'Roboto Condensed', 'Liberation Sans Narrow', 'Arial Narrow', sans-serif";
const SHADOW = '0 1px 2px rgba(0,0,0,0.75), 0 0 6px rgba(0,0,0,0.45)';
const DROP = 'drop-shadow(0 1px 1.5px rgba(0,0,0,0.7))';
const PLATE = 'rgba(9,13,18,0.6)';
const TRACK = 'rgba(255,255,255,0.16)';
const BIG = '[@media(min-width:1600px)_and_(min-height:900px)]:[zoom:1.25]';
const PLUS = [[-34, 0.1, 1.1], [-20, 0.28, 0.8], [-6, 0, 1.3], [9, 0.36, 0.9], [22, 0.16, 1.2], [35, 0.44, 0.75], [-28, 0.52, 0.7], [29, 0.6, 0.8]];
const SEATS = ['Drive', 'Cannon', 'Machine gun'];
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
      <span className="w-5 text-center text-[11px] font-bold text-amber-200">{hotkey}</span>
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
    for (const list of ['steps', 'mates', 'arms', 'hurts', 'slots', 'bombs', 'lines', 'seats', 'heals', 'flags', 'sites', 'scans', 'supplies', 'tags', 'pluses']) hud[list] = [...hud[list].children];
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
      <div data-foot="glow" className="absolute inset-0 opacity-0" style={{ background: 'radial-gradient(ellipse at center, transparent 38%, rgba(70,214,120,0.42) 100%)' }}>
        <div data-foot="pluses">
          {PLUS.map(([x, , size], i) => (
            <svg key={i} width="34" height="34" viewBox="0 0 12 12" className="absolute bottom-[12%]" style={{ left: `calc(50% + ${x}vw)`, color: 'rgb(150,245,176)', width: 34 * size, filter: DROP }}>
              <path d="M4 0 H8 V4 H12 V8 H8 V12 H4 V8 H0 V4 H4 Z" fill="currentColor" />
            </svg>
          ))}
        </div>
      </div>
      <div data-foot="haze" className="absolute inset-0 opacity-0" style={{ background: '#aeb3b4' }} />
      <div data-foot="flash" className="absolute inset-0 opacity-0" style={{ background: '#f4f1e8' }} />
      <div data-foot="fire" className="absolute inset-0 opacity-0" style={{ background: 'radial-gradient(ellipse at center, transparent 42%, rgba(255,120,24,0.5) 100%)' }} />
      <div data-foot="red" className="absolute inset-0 opacity-0" style={{ background: 'radial-gradient(ellipse at center, transparent 45%, rgba(190,24,10,0.62) 100%)' }} />

      <div data-foot="mates">
        {range(MATES).map((i) => (
          <div key={i} className="absolute top-0 left-0 opacity-0" style={{ filter: DROP }}>
            <div className="absolute h-0 w-0 -translate-x-1/2 -translate-y-full border-x-[5px] border-t-[7px] border-x-transparent border-t-sky-300" />
            <div className="absolute bottom-2 left-0 -translate-x-1/2 text-xs font-semibold whitespace-nowrap" />
          </div>
        ))}
      </div>

      <div data-foot="flags">
        {['rgb(110,200,255)', 'rgb(255,92,74)', 'rgb(110,200,255)'].map((tone, i) => (
          <div key={i} className="absolute top-0 left-0 opacity-0" style={{ filter: DROP, color: tone }}>
            <svg width="34" height="34" viewBox="-17 -17 34 34" className="absolute" style={{ left: -17, top: -17 }}>
              {i < 2 ? <path d="M-8 14 V-13 M-8 -12 H11 L6 -5.5 L11 1 H-8" fill="currentColor" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" /> : <path d="M-11 0 L0 -11 L11 0 M-7.5 -2 V10 H7.5 V-2" fill="rgba(9,13,18,0.45)" stroke="currentColor" strokeWidth="2.6" strokeLinejoin="round" />}
            </svg>
            <div className="absolute top-5 left-0 -translate-x-1/2 px-1 text-xs font-semibold whitespace-nowrap text-white tabular-nums" style={{ background: PLATE }} />
          </div>
        ))}
      </div>

      <div data-foot="scans">
        {range(22).map((i) => (
          <div key={i} className="absolute top-0 left-0 opacity-0" style={{ filter: DROP }}>
            <div className="absolute h-0 w-0 -translate-x-1/2 -translate-y-full border-x-[6px] border-t-[9px] border-x-transparent" style={{ borderTopColor: 'rgb(255,92,74)' }} />
          </div>
        ))}
      </div>

      <div data-foot="supplies">
        {range(3).map((i) => (
          <div key={i} className="absolute top-0 left-0 opacity-0" style={{ filter: DROP, color: '#ffc33a' }}>
            <svg width="34" height="34" viewBox="-17 -17 34 34" className="absolute" style={{ left: -17, top: -17 }}>
              <path d="M-10 -1 H10 V13 H-10 Z M-10 5 H10 M0 -1 V13 M-13 -7 C-9 -16 9 -16 13 -7 L6 -1 M-13 -7 L-6 -1" fill="rgba(9,13,18,0.5)" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
            </svg>
            <div className="absolute top-5 left-0 -translate-x-1/2 px-1 text-xs font-semibold whitespace-nowrap text-white tabular-nums" style={{ background: PLATE }} />
          </div>
        ))}
      </div>

      <div data-foot="sites">
        {['A', 'B', ''].map((letter) => (
          <div key={letter} className="absolute top-0 left-0 text-amber-200 opacity-0" style={{ filter: DROP }}>
            <svg width="38" height="38" viewBox="-19 -19 38 38" className="absolute" style={{ left: -19, top: -19 }}>
              {letter ? (
                <>
                  <circle r="14" fill="rgba(9,13,18,0.55)" stroke="currentColor" strokeWidth="2.4" />
                  <text y="6.5" textAnchor="middle" fontSize="19" fontWeight="700" fill="#ffffff">
                    {letter}
                  </text>
                </>
              ) : (
                <path d="M-12 -4 H12 V10 H-12 Z M-8 -4 V-9 H-3 V-4 M3 -4 V-9 H8 V-4 M-5 3 H5" fill="rgba(9,13,18,0.55)" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
              )}
            </svg>
            <div className="absolute top-5 left-0 -translate-x-1/2 px-1 text-xs font-semibold whitespace-nowrap text-white tabular-nums" style={{ background: PLATE }} />
          </div>
        ))}
      </div>

      <div data-foot="tags">
        {range(6).map((i) => (
          <div key={i} className="absolute top-0 left-0 opacity-0" style={{ filter: DROP, color: 'rgb(96,216,255)' }}>
            <svg width="30" height="36" viewBox="-15 -30 30 36" className="absolute" style={{ left: -15, top: -30 }}>
              <path d="M0 3 L-9.5 -11 A 11.5 11.5 0 1 1 9.5 -11 Z" fill="rgba(9,13,18,0.5)" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
              <circle cy="-17.5" r="4" fill="currentColor" />
            </svg>
            <div className="absolute top-2 left-0 -translate-x-1/2 px-1 text-xs font-semibold whitespace-nowrap text-white tabular-nums" style={{ background: PLATE }} />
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
        <div data-foot="cross" className="absolute text-white">
          <div data-foot="arms0" className="absolute opacity-0">
            <div data-foot="arms">
              {range(4).map((i) => (
                <div key={i} className="absolute h-[3px] w-3.5 bg-current" style={{ left: 0, top: -1.5, transformOrigin: '0 1.5px', boxShadow: '0 0 0 1px rgba(0,0,0,0.75)' }} />
              ))}
            </div>
          </div>
          <div data-foot="dot" className="absolute h-1 w-1 rounded-full bg-current opacity-0" style={{ left: -2, top: -2, boxShadow: '0 0 0 1px rgba(0,0,0,0.75)' }} />
        </div>
        <div data-foot="redDot" className="absolute opacity-0">
          <div className="absolute h-2 w-2 rounded-full" style={{ left: -4, top: -4, background: '#ff2415', boxShadow: '0 0 0 1px rgba(60,0,0,0.65), 0 0 7px 2px rgba(255,50,30,0.6)' }} />
          <div className="absolute h-9 w-9 rounded-full border" style={{ left: -18, top: -18, borderColor: 'rgba(255,60,40,0.55)' }} />
        </div>
        <div data-foot="tankSight" className="absolute opacity-0">
          <svg width="120" height="120" viewBox="-60 -60 120 120" className="absolute text-white" style={{ left: -60, top: -60, filter: DROP }}>
            <path d="M-52 0 H-18 M52 0 H18 M0 52 V18 M0 -52 V-18" fill="none" stroke="currentColor" strokeWidth="2" />
          </svg>
          <svg data-foot="barrel" width="28" height="28" viewBox="-14 -14 28 28" className="absolute text-amber-200 opacity-0" style={{ left: -14, top: -14, filter: DROP }}>
            <circle r="9" fill="none" stroke="currentColor" strokeWidth="2.2" />
          </svg>
          <div className="absolute h-1.5 w-28 overflow-hidden" style={{ left: -56, top: 66, background: TRACK }}>
            <div data-foot="shell" className="h-full w-full origin-left bg-white" />
          </div>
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
        <div data-foot="searchRow" className="absolute top-32 h-2 w-44 -translate-x-1/2 overflow-hidden opacity-0" style={{ background: TRACK }}>
          <div data-foot="search" className="h-full w-full origin-left bg-amber-200" />
        </div>
      </div>

      <div className={`${BIG} absolute top-4 left-4 flex gap-4 px-3 py-1.5`} style={{ background: PLATE }}>
        <span>
          Enemies down <b data-foot="kills" className="ml-1 text-base tabular-nums" />
        </span>
        <span>
          Coins <b data-foot="coins" className="ml-1 text-base text-amber-200 tabular-nums" />
        </span>
      </div>

      <div className="absolute top-3 right-3 flex flex-col items-end gap-2">
        <canvas data-foot="map" className="block aspect-square w-[clamp(7.25rem,13vw,13rem)]" />
        <KillFeed />
      </div>

      <div className={`${BIG} absolute inset-x-0 top-4 flex justify-center max-[900px]:origin-top max-[900px]:scale-[0.8]`}>
        <div className="w-80 px-4 py-2" style={{ background: PLATE }}>
          <div data-foot="mission" className="truncate text-xs font-semibold text-amber-200" />
          <div className="flex items-baseline justify-between gap-3 whitespace-nowrap">
            <b data-foot="sector" className="text-xl leading-tight" />
            <span>
              <span data-foot="countLabel" /> <b data-foot="tickets" className="ml-0.5 text-base tabular-nums" />
            </span>
          </div>
          <Bar name="progress" color="rgb(110,200,255)" className="mt-1 h-2" />
          <div className="mt-1.5 flex items-center justify-between">
            <span data-foot="state" className="text-xs font-semibold" />
            <span data-foot="steps" className="flex gap-1">
              {range(STEPS).map((i) => (
                <span key={i} className="h-2 w-4" />
              ))}
            </span>
          </div>
          <div data-foot="squads" className="mt-1.5 flex justify-between">
            {range(2).map((team) => (
              <span key={team} className={`flex gap-1 ${team ? 'flex-row-reverse' : ''}`}>
                {range(5).map((i) => (
                  <span key={i} className="h-2 w-5" />
                ))}
              </span>
            ))}
          </div>
        </div>
      </div>

      <b data-foot="notice" className="absolute inset-x-0 top-[21%] text-center text-4xl leading-tight opacity-0" />
      <div data-foot="order" className="absolute inset-x-0 top-[29%] text-center text-xl leading-tight font-semibold opacity-0" />

      <div className={`${BIG} absolute bottom-10 left-4 origin-bottom-left max-[900px]:scale-[0.7]`}>
        <div className="w-44 px-3 py-2" style={{ background: PLATE }}>
          <div className="mb-1 flex items-baseline justify-between">
            <span>Health</span>
            <b data-foot="health" className="text-2xl leading-none tabular-nums" />
          </div>
          <Bar name="healthBar" color="rgb(143,211,166)" className="h-2" />
          <div data-foot="armorRow" className="mt-1.5 flex items-center gap-2 text-xs opacity-0">
            <span>Armor</span>
            <Bar name="armorBar" color="rgb(110,200,255)" className="flex-1" />
          </div>
        </div>
      </div>

      <div data-foot="tank" className={`${BIG} absolute right-4 bottom-10 w-64 origin-bottom-right opacity-0 max-[900px]:scale-[0.7]`}>
        <div data-foot="seats" className="mb-1 grid gap-1">
          {SEATS.map((name, i) => (
            <div key={name} className="flex justify-between px-3 py-1 font-semibold" style={{ background: PLATE }}>
              <span>
                {i + 1} {name}
              </span>
              <span />
            </div>
          ))}
        </div>
        <div className="px-3 py-2" style={{ background: PLATE }}>
          <div className="flex items-baseline justify-between">
            <span>Tank</span>
            <b data-foot="tankHp" className="text-xl leading-none tabular-nums" />
          </div>
          <Bar name="tankBar" color="rgb(143,211,166)" className="mt-1 h-2" />
          <div className="mt-1.5 text-xs">1 to 3 change seats, F gets out</div>
        </div>
      </div>

      <div data-foot="kit" className={`${BIG} absolute right-4 bottom-10 origin-bottom-right max-[900px]:scale-[0.7]`}>
        <div data-foot="slots" className="mb-1 flex gap-1">
          {START_SLOTS.map((id, i) => (
            <span key={i} className="min-w-11 flex-auto border-b-[3px] px-1.5 py-0.5 text-center text-xs font-semibold whitespace-nowrap" style={{ background: PLATE }} />
          ))}
        </div>
        <div className="min-w-72 px-3 py-2" style={{ background: PLATE }}>
          <div className="flex items-baseline justify-between gap-2">
            <span data-foot="gun" className="truncate font-semibold" />
            <span className="whitespace-nowrap">
              <b data-foot="mag" className="text-3xl leading-none tabular-nums" /> <span data-foot="reserve" className="text-base tabular-nums" />
            </span>
          </div>
          <Bar name="load" color="#ffffff" className="mt-1 mb-1.5" />
          <div className="flex h-9 items-center gap-2">
            <span className="w-5 text-center text-[11px] font-bold text-amber-200">G</span>
            <span data-foot="bombs" className="flex flex-1 gap-1">
              {THROWS.map((id) => (
                <span key={id} className="flex h-8 flex-1 items-center justify-center gap-0.5 rounded-sm">
                  <BagIcon id={id} view="10 0 44 28" className="h-6 w-9" />
                  <b className="tabular-nums" />
                </span>
              ))}
            </span>
          </div>
          <div data-foot="duelRows">
            <Row hotkey="V" label="Knife trick" />
            <Row hotkey="B" label="Buy">
              <span data-foot="money" className="font-semibold text-amber-200 tabular-nums" />
            </Row>
            <div data-foot="toolRow">
              <Row hotkey="F" label="Defuse kit">
                <span className="font-semibold" style={{ color: '#58c96c' }}>
                  Ready
                </span>
              </Row>
            </div>
          </div>
          <div data-foot="plainRows">
          <Row hotkey="H" label="First aid">
            <span data-foot="heals" className="flex gap-1">
              {range(HEALS).map((i) => (
                <svg key={i} width="12" height="12" viewBox="0 0 12 12">
                  <path d="M4 0 H8 V4 H12 V8 H8 V12 H4 V8 H0 V4 H4 Z" fill="currentColor" />
                </svg>
              ))}
            </span>
          </Row>
          <Row hotkey="E" label="Air strike">
            <span data-foot="strike" className="font-semibold whitespace-nowrap tabular-nums" />
          </Row>
          <div data-foot="revive">
            <Row hotkey="H" label="Self revive">
              <span className="font-semibold" style={{ color: '#b67cff' }}>
                Ready
              </span>
            </Row>
          </div>
          <Row hotkey="Tab" label="Bag">
            <span data-foot="stash" className="font-semibold tabular-nums" />
          </Row>
          </div>
        </div>
      </div>

      <div data-foot="down" className="absolute top-[64%] left-1/2 -translate-x-1/2 px-6 py-2 text-center opacity-0" style={{ background: PLATE }}>
        <div data-foot="downTitle" className="text-2xl font-bold" />
        <div data-foot="downText" className="text-lg tabular-nums" />
        <div data-foot="liftRow" className="mx-auto mt-1.5 h-2 w-64 overflow-hidden opacity-0" style={{ background: TRACK }}>
          <div data-foot="liftBar" className="h-full w-full origin-left" style={{ background: 'rgb(143,232,166)' }} />
        </div>
        <div data-foot="downHelp" className="mt-1 text-sm opacity-0">Hold F to give up</div>
      </div>

      <div data-foot="lines" className="absolute top-[42%] flex flex-col items-start gap-0.5" style={{ left: 'calc(50% + 9rem)' }}>
        {range(LINES).map((i) => (
          <div key={i} className="px-3 text-base font-semibold whitespace-nowrap opacity-0" style={{ background: PLATE }}>
            <span className="mr-2 text-amber-200 tabular-nums" />
            <span />
          </div>
        ))}
      </div>
      <RoundShop />
      <ScoreTable />
      <FootBag />
    </div>
  );
}
