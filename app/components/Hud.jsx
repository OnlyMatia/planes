'use client';

import { useEffect, useRef } from 'react';
import { game } from './game.js';
import { FLEET, MAX_AI, MAX_TURRETS } from './modes.js';
import Radar from './Radar.jsx';

const FONT = "Bahnschrift, 'DIN Alternate', 'Roboto Condensed', 'Liberation Sans Narrow', 'Arial Narrow', sans-serif";
const SHADOW = '0 1px 2px rgba(0,0,0,0.75), 0 0 6px rgba(0,0,0,0.45)';
const DROP = 'drop-shadow(0 1px 1.5px rgba(0,0,0,0.7))';
const PLATE = 'rgba(9,13,18,0.6)';
const TRACK = 'rgba(255,255,255,0.16)';
export const PIP_SLOTS = 8;
export const AWARD_LINES = 4;
export const GOAL_SLOTS = 28;
const GOAL_PIPS = 24;
const BIG = '[@media(min-width:1600px)_and_(min-height:900px)]:[zoom:1.25]';

const POWER_CSS = `
[data-power="off"] .hud-plate { opacity: 0.55; animation: hud-tear 1.1s steps(1, end) var(--lag, 0s) infinite; }
[data-power="boot"] .hud-plate { animation: hud-boot 0.7s steps(1, end) 1; }
@keyframes hud-tear {
  0% { opacity: 0.55; translate: 0 0; }
  12% { opacity: 0.12; translate: 5px 0; }
  18% { opacity: 0.6; translate: -3px 1px; }
  24% { opacity: 0.4; translate: 0 0; }
  58% { opacity: 0.2; translate: -6px 0; }
  63% { opacity: 0.6; translate: 2px -1px; }
  70% { opacity: 0.5; translate: 0 0; }
}
@keyframes hud-boot {
  0% { opacity: 0; }
  18% { opacity: 0.8; }
  30% { opacity: 0.1; }
  48% { opacity: 1; }
  60% { opacity: 0.4; }
  72% { opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  [data-power] .hud-plate { animation: none !important; }
}
`;

const range = (n) => Array.from({ length: n }, (_, i) => i);

function Bar({ name, color, className = '' }) {
  return (
    <div className={`h-1.5 overflow-hidden ${className}`} style={{ background: TRACK }}>
      <div data-hud={name} className="h-full w-full origin-left" style={{ background: color }} />
    </div>
  );
}

function StoreRow({ id, hotkey }) {
  return (
    <div data-hud={`${id}Row`} className="flex items-center gap-2 py-0.5">
      <span className="w-4 text-center text-[11px] font-bold text-amber-200">{hotkey}</span>
      <span data-hud={`${id}Name`} className="flex-1 truncate" />
      <span data-hud={`${id}Pips`} className="flex gap-1">
        {range(PIP_SLOTS).map((i) => (
          <span key={i} className="hidden h-2.5 w-2 overflow-hidden" style={{ background: TRACK }}>
            <span className="block h-full w-full origin-bottom bg-white" />
          </span>
        ))}
      </span>
      <span data-hud={`${id}Count`} className="text-right font-semibold tabular-nums" />
    </div>
  );
}

function Shield({ side, label, tone }) {
  return (
    <span className={`flex items-center gap-2 ${tone}`}>
      {label}
      <span data-hud={`${side}Ship`} className="flex gap-1">
        {range(FLEET.bombHitsToWin).map((i) => (
          <span key={i} className="h-2.5 w-3 border border-current" style={{ background: 'currentColor' }} />
        ))}
      </span>
    </span>
  );
}

function Gauge({ label, children }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-12">{label}</span>
      {children}
    </div>
  );
}

function EdgeArrow() {
  return (
    <svg width="14" height="16" viewBox="-7 -8 14 16" className="absolute opacity-0" style={{ left: -7, top: -8 }}>
      <path d="M-4 -6 L6 0 L-4 6 Z" fill="currentColor" />
    </svg>
  );
}

function Guide({ name, color, children }) {
  return (
    <div data-hud={name} className="absolute left-0 top-0 opacity-0" style={{ color, filter: DROP }}>
      <svg width="40" height="40" viewBox="-20 -20 40 40" className="absolute" style={{ left: -20, top: -20 }}>
        {children}
      </svg>
      <div className="absolute left-0 top-0 px-1 text-[11px] font-semibold whitespace-nowrap tabular-nums" style={{ background: PLATE }} />
      <EdgeArrow />
    </div>
  );
}

export default function Hud({ mode }) {
  const root = useRef(null);

  useEffect(() => {
    const hud = {};
    for (const el of root.current.querySelectorAll('[data-hud]')) hud[el.dataset.hud] = el;
    for (const list of ['slots', 'leads', 'turretBars', 'weak', 'awards', 'goals']) hud[list] = [...hud[list].children];
    game.hud = hud;
    return () => {
      game.hud = {};
    };
  }, [mode]);

  return (
    <div ref={root} className="pointer-events-none absolute inset-0 overflow-hidden text-sm text-white select-none" style={{ textShadow: SHADOW, fontFamily: FONT }}>
      <div data-hud="flash" className="absolute inset-0 opacity-0" style={{ background: 'radial-gradient(circle, transparent 40%, rgba(255,30,10,0.55) 100%)' }} />
      <style>{POWER_CSS}</style>

      <div data-hud="contacts" className="absolute inset-0">
        <div data-hud="leads">
          {range(MAX_AI).map((i) => (
            <div key={i} className="absolute left-0 top-0 opacity-0">
              <div className="h-4 w-4 -translate-x-1/2 -translate-y-1/2 rotate-45 border-[2.5px] border-amber-300" />
              <div className="absolute left-0 top-0 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-300" />
            </div>
          ))}
        </div>

        <div data-hud="slots">
          {range(MAX_AI).map((i) => (
            <div key={i} className="absolute left-0 top-0">
              <div className="absolute left-0 top-0 h-0 w-0 border-y-[7px] border-l-[12px] border-y-transparent opacity-0" />
              <div className="absolute left-0 top-0 h-1 w-12 -translate-x-1/2 overflow-hidden bg-black/50 opacity-0">
                <div className="h-full w-full origin-left" />
              </div>
              <div className="absolute left-0 top-2.5 -translate-x-1/2 px-1 text-[11px] font-semibold whitespace-nowrap opacity-0" style={{ background: PLATE }} />
              <div className="absolute left-0 top-0 opacity-0">
                <div className="h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-sky-400" />
              </div>
            </div>
          ))}
        </div>

        <div data-hud="turretBars">
          {range(MAX_TURRETS).map((i) => (
            <div key={i} className="absolute left-0 top-0 opacity-0">
              <div className="h-1 w-10 -translate-x-1/2 overflow-hidden bg-black/50">
                <div className="h-full w-full origin-left" />
              </div>
            </div>
          ))}
        </div>

        <div data-hud="weak">
          {range(2).map((i) => (
            <div key={i} className="absolute left-0 top-0 opacity-0">
              <div className="h-4 w-4 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 border-current" />
              <div className="absolute left-0 top-3.5 -translate-x-1/2 px-1 text-[11px] font-semibold whitespace-nowrap" style={{ background: PLATE }} />
            </div>
          ))}
        </div>

        <div data-hud="goals">
          {range(GOAL_SLOTS).map((i) => (
            <div key={i} className="absolute left-0 top-0 opacity-0" style={{ filter: DROP }}>
              <svg width="20" height="20" viewBox="-10 -10 20 20" className="absolute" style={{ left: -10, top: -10 }}>
                <path fill="rgba(9,13,18,0.45)" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
              </svg>
              <div className="absolute left-0 h-1 w-9 -translate-x-1/2 overflow-hidden bg-black/50 opacity-0" style={{ top: -17 }}>
                <div className="h-full w-full origin-left bg-current" />
              </div>
              <div className="absolute left-0 top-3 -translate-x-1/2 px-1 text-[11px] font-semibold whitespace-nowrap opacity-0" style={{ background: PLATE }} />
              <EdgeArrow />
            </div>
          ))}
        </div>

        <Guide name="way" color="rgb(143,224,186)">
          <path d="M0 -9 L9 0 L0 9 L-9 0 Z" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
          <circle r="1.8" fill="currentColor" />
        </Guide>
        <Guide name="tracked" color="rgb(255,211,107)">
          <path d="M-15 -8 V-15 H-8 M8 -15 H15 V-8 M15 8 V15 H8 M-8 15 H-15 V8" fill="none" stroke="currentColor" strokeWidth="2.2" />
        </Guide>

        <div data-hud="bombSight" className="absolute left-0 top-0 opacity-0" style={{ filter: DROP }}>
          <svg width="64" height="64" viewBox="-32 -32 64 64" className="absolute" style={{ left: -32, top: -32 }}>
            <circle data-hud="bombRing" r="22" fill="none" stroke="currentColor" strokeWidth="2" />
            <path d="M-30 0 H-15 M15 0 H30 M0 -30 V-15 M0 15 V30" stroke="currentColor" strokeWidth="2" />
            <circle r="2.2" fill="currentColor" />
          </svg>
        </div>

        <div data-hud="pipper" className="absolute left-0 top-0 text-amber-300 opacity-0" style={{ filter: DROP }}>
          <svg width="46" height="46" viewBox="-18 -18 36 36" className="absolute" style={{ left: -23, top: -23 }}>
            <circle r="13" fill="none" stroke="currentColor" strokeWidth="2.2" />
            <circle r="2.2" fill="currentColor" />
          </svg>
        </div>

        <div data-hud="lock" className="absolute left-0 top-0 opacity-0">
          <svg width="64" height="64" viewBox="-32 -32 64 64" className="absolute" style={{ left: -32, top: -32, filter: DROP }}>
            <path data-hud="lockFrame" d="M-22 -12 V-22 H-12 M12 -22 H22 V-12 M22 12 V22 H12 M-12 22 H-22 V12" fill="none" stroke="currentColor" strokeWidth="2.4" />
            <circle data-hud="lockRing" r="19" fill="none" stroke="currentColor" strokeWidth="2.4" pathLength="1" strokeDasharray="1" strokeDashoffset="1" transform="rotate(-90)" />
          </svg>
          <div data-hud="lockText" className="absolute left-0 top-9 -translate-x-1/2 px-1.5 text-xs font-semibold whitespace-nowrap tabular-nums" style={{ background: PLATE }} />
        </div>
      </div>

      {mode !== 'fleet' && (
        <div data-hud="horizon" className="absolute left-1/2 top-1/2 opacity-0" style={{ filter: DROP, color: 'rgb(214,240,226)' }}>
          <svg width="360" height="300" viewBox="-180 -150 360 300" className="absolute" style={{ left: -180, top: -150, maskImage: 'radial-gradient(ellipse 50% 50% at center, #000 58%, transparent 100%)' }}>
            <g data-hud="ladderGroup">
              <g data-hud="ladder" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M-175 0 H-50 M50 0 H175" strokeWidth="2.2" />
                <path data-hud="ladderUp" strokeOpacity="0.8" />
                <path data-hud="ladderDown" strokeOpacity="0.8" strokeDasharray="9 5" />
                <g data-hud="ladderLabels" fill="currentColor" stroke="none" fontSize="11" fontWeight="600" textAnchor="middle">
                  {range(17)
                    .map((i) => (i - 8) * 10)
                    .filter(Boolean)
                    .map((a) => (
                      <text key={a} data-angle={a} x="106">
                        {Math.abs(a)}
                      </text>
                    ))}
                </g>
              </g>
            </g>
          </svg>
          <svg width="120" height="60" viewBox="-60 -30 120 60" className="absolute" style={{ left: -60, top: -30 }}>
            <path data-hud="wings" d="M-48 0 H-25 V7 M48 0 H25 V7 M0 -20 V-27" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <div data-hud="levelText" className="absolute left-0 top-9 -translate-x-1/2 px-1.5 text-[11px] font-semibold opacity-0" style={{ background: PLATE }}>
            Level
          </div>
        </div>
      )}

      <div data-hud="pointer" className="absolute left-0 top-0" style={{ filter: DROP }}>
        <div className="h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/80" />
      </div>

      <div data-hud="crosshair" className="absolute left-0 top-0" style={{ filter: DROP }}>
        <svg data-hud="reticle" width="40" height="40" viewBox="-20 -20 40 40" className="absolute" style={{ left: -20, top: -20 }}>
          <path d="M-15 0 H-7 M15 0 H7 M0 15 V7" stroke="#ffd98a" strokeWidth="2" />
          <circle r="1.7" fill="#ffd98a" />
        </svg>
        <svg data-hud="gunsight" width="240" height="240" viewBox="-120 -120 240 240" className="absolute opacity-0" style={{ left: -120, top: -120 }}>
          <circle r="74" fill="none" stroke="#ffd98a" strokeOpacity="0.75" strokeWidth="1.4" strokeDasharray="77.5 38.7" strokeDashoffset="-19.4" />
          <path d="M-100 0 H-74 M100 0 H74 M0 100 V74 M0 -84 V-74" stroke="#ffd98a" strokeWidth="1.8" />
          <path d="M-5 26 H5 M-4 44 H4 M-3 60 H3" stroke="#ffd98a" strokeOpacity="0.8" strokeWidth="1.4" />
          <circle r="1.6" fill="#ffd98a" />
        </svg>
        <div data-hud="sightRange" className="absolute px-1.5 text-xs font-semibold whitespace-nowrap tabular-nums opacity-0" style={{ left: 84, top: 12, background: PLATE }} />
        <svg data-hud="hitMark" width="44" height="44" viewBox="-22 -22 44 44" className="absolute opacity-0" style={{ left: -22, top: -22 }}>
          <path d="M-16 -16 L-7 -7 M16 -16 L7 -7 M-16 16 L-7 7 M16 16 L7 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      </div>

      <div data-hud="threatMark" className="absolute left-0 top-0 opacity-0" style={{ filter: DROP }}>
        <svg data-hud="threatArrow" width="46" height="46" viewBox="-23 -23 46 46" className="absolute" style={{ left: -23, top: -23 }}>
          <path d="M19 0 L1 -13 L6 0 L1 13 Z" fill="rgb(255,70,45)" />
          <path d="M-5 -15 A 17 17 0 0 0 -5 15" fill="none" stroke="rgb(255,150,120)" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
        <svg data-hud="threatRing" width="40" height="40" viewBox="-20 -20 40 40" className="absolute" style={{ left: -20, top: -20 }}>
          <path d="M0 -16 L16 12 L-16 12 Z" fill="none" stroke="rgb(255,70,45)" strokeWidth="2.8" strokeLinejoin="round" />
        </svg>
      </div>

      <div data-hud="panels" className="absolute inset-0">
        <div className={`${BIG} hud-plate absolute left-4 top-4 flex gap-4 px-3 py-1.5`} style={{ background: PLATE }}>
          <span>
            Kills <b data-hud="kills" className="ml-1 text-base tabular-nums" />
          </span>
          <span>
            Coins <b data-hud="coins" className="ml-1 text-base text-amber-200 tabular-nums" />
          </span>
        </div>

        <Radar mode={mode} />

        <div className={`${BIG} absolute inset-x-0 top-4 flex justify-center`}>
          {mode === 'fleet' && (
            <div className="hud-plate flex flex-col items-center gap-0.5 px-4 py-1.5 whitespace-nowrap" style={{ background: PLATE }}>
              <div className="flex items-center gap-6">
                <Shield side="own" label="Your ship" tone="text-sky-300" />
                <Shield side="foe" label="Enemy ship" tone="text-red-400" />
              </div>
              <div data-hud="posture" className="text-xs" />
            </div>
          )}
          <div data-hud="mission" className="hud-plate flex max-w-[24rem] flex-col items-center gap-1 px-4 py-1.5 max-[900px]:max-w-[17rem]" style={{ background: PLATE, display: 'none' }}>
            <div className="flex items-center gap-3 whitespace-nowrap">
              <b data-hud="missionTitle" className="text-base leading-tight" />
              <span data-hud="missionPips" className="flex gap-0.5 text-orange-300">
                {range(GOAL_PIPS).map((i) => (
                  <span key={i} className="h-2.5 w-1.5 bg-current" style={{ display: 'none' }} />
                ))}
              </span>
              <span data-hud="missionLeft" className="tabular-nums" />
            </div>
            <div data-hud="missionText" className="text-center text-xs leading-snug text-balance tabular-nums" />
          </div>
        </div>

        <div className={`${BIG} absolute bottom-10 left-4 origin-bottom-left max-[900px]:scale-[0.7]`} style={{ '--lag': '-0.35s' }}>
          <div className="hud-plate w-44 px-3 py-2" style={{ background: PLATE }}>
            <div data-hud="barrierRow" className="mb-1.5" style={{ display: 'none' }}>
              <div className="mb-1 flex items-baseline justify-between text-xs">
                <span>Barrier</span>
                <span data-hud="barrierText" className="font-semibold tabular-nums" />
              </div>
              <Bar name="barrier" color="rgb(127,231,255)" />
            </div>
            <div className="mb-1 flex items-baseline justify-between">
              <span>Hull</span>
              <b data-hud="hull" className="text-lg leading-none tabular-nums" />
            </div>
            <Bar name="hullBar" color="#8fd3a6" className="h-2" />
            <div className="mt-1.5 flex justify-between text-xs text-white/85">
              <span>Armor</span>
              <span data-hud="armor" className="tabular-nums" />
            </div>
          </div>
        </div>

        <div className={`${BIG} absolute bottom-10 left-1/2 w-[24rem] origin-bottom -translate-x-1/2 max-[900px]:scale-[0.7]`} style={{ '--lag': '-0.8s' }}>
          <div className="mb-1.5 flex h-6 justify-center">
            <span data-hud="state" className="px-3 text-base font-bold text-amber-200 opacity-0" style={{ background: PLATE }} />
          </div>
          <div className="hud-plate flex gap-4 px-4 py-2" style={{ background: PLATE }}>
            <div className="w-[5.25rem] whitespace-nowrap">
              <div>
                <b data-hud="speed" className="text-2xl leading-none tabular-nums" /> <span className="text-xs text-white/80">km/h</span>
              </div>
              <div className="mt-1 text-xs text-white/80">
                <b data-hud="gLoad" className="text-sm leading-none tabular-nums" /> g
              </div>
            </div>
            <div className="flex flex-1 flex-col justify-center gap-1.5 text-xs leading-none text-white/85">
              <Gauge label="Throttle">
                <div className="relative h-2 flex-1" style={{ background: TRACK }}>
                  <div data-hud="throttle" className="absolute inset-0 origin-left bg-white" />
                  <div data-hud="throttleZone" className="absolute -inset-y-0.5 border-x-2 border-emerald-300" style={{ left: '40%', width: '20%' }} />
                </div>
              </Gauge>
              <Gauge label="Burner">
                <Bar name="fuel" color="#ffab5e" className="flex-1" />
              </Gauge>
              <Gauge label="Energy">
                <Bar name="energy" color="#8cc8f5" className="flex-1" />
              </Gauge>
            </div>
            {mode !== 'fleet' && (
              <div className="w-[5.25rem] text-right whitespace-nowrap">
                <div>
                  <b data-hud="altitude" className="text-2xl leading-none tabular-nums" /> <span className="text-xs text-white/80">m</span>
                </div>
                <div className="mt-1 text-xs text-white/80">
                  Ground <b data-hud="ground" className="ml-0.5 text-sm leading-none tabular-nums" />
                </div>
              </div>
            )}
          </div>
        </div>

        <div className={`${BIG} absolute right-4 bottom-10 origin-bottom-right max-[900px]:scale-[0.7]`} style={{ '--lag': '-0.6s' }}>
          <div className="hud-plate w-60 px-3 py-2" style={{ background: PLATE }}>
            <div data-hud="gunRow" className="flex items-baseline justify-between gap-2">
              <span data-hud="gunName" className="truncate font-semibold" />
              <b data-hud="rounds" className="text-2xl leading-none tabular-nums" />
            </div>
            <div className="mt-1 mb-1.5 flex items-center gap-2 text-xs">
              <span data-hud="heatText" className="w-20" />
              <Bar name="heat" color="#ffffff" className="flex-1" />
            </div>
            <StoreRow id="missile" hotkey="Q" />
            <StoreRow id="aux" hotkey="E" />
            <StoreRow id="flare" hotkey="F" />
            <div data-hud="bombRow" className="mt-1 flex items-center gap-2 text-xs whitespace-nowrap" style={{ display: 'none' }}>
              <b className="w-3 text-amber-200">B</b>
              <span data-hud="bombText" className="flex-1" />
              <Bar name="bombBar" color="#8fe0ba" className="w-16" />
            </div>
          </div>
        </div>
      </div>

      <div data-hud="offline" className="absolute left-1/2 top-[56%] w-60 -translate-x-1/2 px-4 py-2 text-center opacity-0" style={{ background: 'rgba(16,30,52,0.86)' }}>
        <div className="text-xl font-bold text-sky-100">Systems offline</div>
        <div data-hud="offlineTime" className="mb-1.5 text-sm tabular-nums" />
        <Bar name="offlineBar" color="#8cc8f5" />
      </div>

      <div data-hud="threat" className="absolute left-1/2 top-[20%] -translate-x-1/2 border-l-4 border-red-500 bg-red-950/80 px-4 py-1.5 text-base font-bold whitespace-nowrap text-red-100 tabular-nums opacity-0" />

      <div data-hud="alert" className="absolute left-1/2 top-[30%] -translate-x-1/2 text-center whitespace-nowrap opacity-0">
        <div data-hud="alertTitle" className="px-5 text-4xl font-bold text-red-100" style={{ background: 'rgba(120,16,8,0.82)' }} />
        <div data-hud="alertHint" className="mt-1 px-3 py-0.5 text-base font-semibold" style={{ background: PLATE }} />
      </div>

      <div data-hud="respawn" className="absolute left-1/2 top-1/3 -translate-x-1/2 px-5 py-2 text-xl font-semibold whitespace-nowrap opacity-0" style={{ background: PLATE }} />

      <div data-hud="awards" className="absolute top-[36%] flex flex-col items-start gap-0.5" style={{ left: 'calc(50% + 9rem)' }}>
        {range(AWARD_LINES).map((i) => (
          <div key={i} className="px-3 text-base font-semibold whitespace-nowrap opacity-0" style={{ background: PLATE }}>
            <span className="mr-2 text-amber-200 tabular-nums" />
            <span />
          </div>
        ))}
      </div>
    </div>
  );
}
