'use client';

import { useEffect, useRef } from 'react';
import { game } from './game.js';
import { MAX_AI, MAX_TURRETS } from './modes.js';

function collect(ref) {
  return (el, i) => {
    ref.current[i] = el;
  };
}

const SHADOW = '0 1px 2px rgba(0,0,0,0.75), 0 0 6px rgba(0,0,0,0.45)';
const DROP = 'drop-shadow(0 1px 1.5px rgba(0,0,0,0.7))';

export default function Hud({ mode }) {
  const crosshair = useRef(null);
  const pointer = useRef(null);
  const flash = useRef(null);
  const kills = useRef(null);
  const shield = useRef(null);
  const missile = useRef(null);
  const flare = useRef(null);
  const threat = useRef(null);
  const threatMark = useRef(null);
  const hitMark = useRef(null);
  const speed = useRef(null);
  const throttle = useRef(null);
  const lockEl = useRef(null);
  const respawn = useRef(null);
  const status = useRef(null);
  const slots = useRef([]);
  const leads = useRef([]);
  const turretBars = useRef([]);
  const weak = useRef([]);

  useEffect(() => {
    game.hud = {
      crosshair: crosshair.current,
      pointer: pointer.current,
      flash: flash.current,
      kills: kills.current,
      shield: shield.current,
      missile: missile.current,
      flare: flare.current,
      threat: threat.current,
      threatMark: threatMark.current,
      hitMark: hitMark.current,
      speed: speed.current,
      throttle: throttle.current,
      lock: lockEl.current,
      respawn: respawn.current,
      status: status.current,
      slots: slots.current,
      leads: leads.current,
      turretBars: turretBars.current,
      weak: weak.current,
    };
    return () => {
      game.hud = {};
    };
  }, [mode]);

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden select-none" style={{ textShadow: SHADOW }}>
      <div ref={flash} className="absolute inset-0 opacity-0" style={{ background: 'radial-gradient(circle, transparent 40%, rgba(255,30,10,0.55) 100%)' }} />

      <div ref={crosshair} className="absolute left-0 top-0" style={{ filter: DROP }}>
        <div className="h-7 w-7 rounded-full border border-red-400/80" />
        <div className="absolute left-1/2 top-1/2 h-1 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-red-400" />
        <svg ref={hitMark} width="44" height="44" viewBox="0 0 44 44" className="absolute left-1/2 top-1/2 opacity-0" style={{ transform: 'translate(-50%, -50%)' }}>
          <path d="M6 6 L15 15 M38 6 L29 15 M6 38 L15 29 M38 38 L29 29" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      </div>
      <div ref={pointer} className="absolute left-0 top-0" style={{ filter: DROP }}>
        <div className="h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/70" />
      </div>

      {Array.from({ length: MAX_AI }, (_, i) => (
        <div key={`lead-${i}`} ref={(el) => collect(leads)(el, i)} className="absolute left-0 top-0 h-3 w-3 border border-amber-300/90 opacity-0" />
      ))}

      {Array.from({ length: MAX_AI }, (_, i) => (
        <div key={`slot-${i}`} ref={(el) => collect(slots)(el, i)} className="absolute left-0 top-0">
          <div className="absolute left-0 top-0 h-0 w-0 -translate-x-1/2 -translate-y-1/2 border-y-[7px] border-l-[12px] border-y-transparent border-l-red-500 opacity-0" />
          <div className="absolute left-0 top-0 h-1 w-12 -translate-x-1/2 overflow-hidden rounded-full bg-black/35 opacity-0">
            <div className="h-full w-full bg-red-500/90" />
          </div>
          <div className="absolute left-0 top-2 -translate-x-1/2 whitespace-nowrap text-[10px] font-semibold text-red-300" />
          <div className="absolute left-0 top-0 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 border-sky-400/90 opacity-0" />
        </div>
      ))}

      {Array.from({ length: MAX_TURRETS }, (_, i) => (
        <div key={`tb-${i}`} ref={(el) => collect(turretBars)(el, i)} className="absolute left-0 top-0 h-1 w-10 overflow-hidden rounded-full bg-black/35 opacity-0">
          <div className="h-full w-full bg-orange-400/90" />
        </div>
      ))}

      {[0, 1].map((i) => (
        <div key={`weak-${i}`} ref={(el) => collect(weak)(el, i)} className="absolute left-0 top-0 opacity-0">
          <div className="h-4 w-4 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2" />
          <div className="absolute left-0 top-3 -translate-x-1/2 whitespace-nowrap text-[10px] font-semibold" />
        </div>
      ))}

      <div ref={lockEl} className="absolute left-0 top-0 opacity-0">
        <svg width="56" height="56" viewBox="0 0 56 56" className="-translate-x-1/2 -translate-y-1/2">
          <circle cx="28" cy="28" r="22" fill="none" stroke="rgba(255,80,60,0.25)" strokeWidth="2" />
          <circle cx="28" cy="28" r="22" fill="none" stroke="rgb(255,80,60)" strokeWidth="2.5" strokeDasharray="138.2" strokeDashoffset="138.2" transform="rotate(-90 28 28)" />
          <rect x="19" y="19" width="18" height="18" fill="none" stroke="rgb(255,60,40)" strokeWidth="2.5" transform="rotate(45 28 28)" opacity="0" />
        </svg>
        <div className="absolute left-0 top-7 -translate-x-1/2 whitespace-nowrap text-[10px] font-semibold text-red-300" />
      </div>

      <div ref={status} className="absolute left-1/2 top-4 flex -translate-x-1/2 items-center gap-6 text-xs text-white/90" />

      <div ref={threat} className="absolute left-1/2 top-[22%] -translate-x-1/2 whitespace-nowrap rounded-md border border-red-400/70 bg-red-950/55 px-4 py-1.5 text-sm font-bold text-red-100 opacity-0" />

      <div ref={threatMark} className="absolute left-0 top-0 opacity-0" style={{ filter: DROP }}>
        <svg width="46" height="46" viewBox="0 0 46 46" className="absolute" style={{ left: -23, top: -23 }}>
          <path d="M42 23 L24 10 L29 23 L24 36 Z" fill="rgb(255,70,45)" />
          <path d="M18 8 A 17 17 0 0 0 18 38" fill="none" stroke="rgb(255,150,120)" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
        <svg width="40" height="40" viewBox="0 0 40 40" className="absolute" style={{ left: -20, top: -20 }}>
          <path d="M20 4 L36 32 L4 32 Z" fill="none" stroke="rgb(255,70,45)" strokeWidth="2.8" strokeLinejoin="round" />
        </svg>
      </div>

      <div className="absolute bottom-10 left-1/2 flex -translate-x-1/2 items-center gap-3 text-xs text-white/90">
        <span>Gas</span>
        <div ref={throttle} className="relative h-2 w-44 rounded-full bg-black/40" style={{ boxShadow: '0 0 4px rgba(0,0,0,0.5)' }}>
          <div className="absolute inset-y-0 left-0 rounded-full bg-white/85" />
          <div className="absolute -bottom-1 -top-1 rounded-sm border border-emerald-300" style={{ left: '40%', width: '20%' }} />
        </div>
        <span ref={speed} className="w-20 text-right text-sm font-semibold tabular-nums" />
      </div>

      <div ref={respawn} className="absolute left-1/2 top-1/3 -translate-x-1/2 text-center text-lg font-semibold text-white opacity-0" />

      <div className="absolute left-4 top-4 flex flex-col gap-2 text-sm text-white/90">
        <div>
          Oboreno: <span ref={kills}>0</span>
        </div>
        <div className="h-1.5 w-40 overflow-hidden rounded-full bg-black/35">
          <div ref={shield} className="h-full w-full bg-sky-400/80" />
        </div>
        <div ref={missile} className="text-xs text-white/85" />
        <div ref={flare} className="text-xs text-white/85" />
      </div>
    </div>
  );
}
