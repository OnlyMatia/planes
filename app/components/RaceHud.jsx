'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { air } from './airState.js';
import { game } from './game.js';
import { createProjection, fade, metres, move, paint, present, project, show, text } from './mapHud.js';
import { ordinal, race, raceClock } from './race.js';

const FONT = "Bahnschrift, 'DIN Alternate', 'Roboto Condensed', 'Liberation Sans Narrow', 'Arial Narrow', sans-serif";
const SHADOW = '0 1px 2px rgba(0,0,0,0.75), 0 0 6px rgba(0,0,0,0.45)';
const DROP = 'drop-shadow(0 1px 1.5px rgba(0,0,0,0.7))';
const PLATE = 'rgba(9,13,18,0.6)';
const BIG = '[@media(min-width:1600px)_and_(min-height:900px)]:[zoom:1.25]';
const AMBER = 'rgb(255,190,92)';
const WHITE = 'rgb(255,255,255)';
const GREEN = 'rgb(122,232,150)';
const RED = 'rgb(255,112,92)';
const SPLIT_TIME = 2;

const HIDE_CSS = `
[data-hud="goals"], [data-hud="way"], .hud-plate:has([data-hud="kills"]) { display: none !important; }
`;

const view = createProjection();
let nodes = null;

function tenths(el, prefix, seconds) {
  const value = Math.floor(seconds * 10 + 1e-6);
  if (el.raceValue === value) return;
  el.raceValue = value;
  el.textContent = prefix + raceClock(seconds);
}

function syncPlace(hud) {
  if (hud.place.raceValue !== race.place) {
    hud.place.raceValue = race.place;
    hud.place.textContent = ordinal(race.place);
  }
  paint(hud.place, 'color', race.place === 1 ? AMBER : WHITE);
  if (hud.total.raceValue !== race.total) {
    hud.total.raceValue = race.total;
    hud.total.textContent = `/ ${race.total}`;
  }
  const count = race.track.gates.length;
  const now = Math.min(count, race.me.gate + 1);
  if (hud.gate.raceValue !== now) {
    hud.gate.raceValue = now;
    hud.gate.textContent = `Gate ${now} / ${count}`;
  }
}

function syncClock(hud) {
  tenths(hud.time, '', race.clock);
  if (race.best === null) text(hud.best, race.track.name);
  else tenths(hud.best, 'Best ', race.best);
  const age = game.time - race.split.at;
  const on = age >= 0 && age < SPLIT_TIME;
  fade(hud.split, on ? Math.min(1, (SPLIT_TIME - age) * 3) : 0);
  if (!on || hud.split.raceValue === race.split.value) return;
  hud.split.raceValue = race.split.value;
  hud.split.textContent = `${race.split.value <= 0 ? '-' : '+'}${Math.abs(race.split.value).toFixed(2)}`;
  hud.split.style.color = race.split.value <= 0 ? GREEN : RED;
}

function syncCount(hud) {
  const left = race.goAt - game.time;
  const grid = race.phase === 'grid';
  const go = race.phase === 'run' && left > -0.9;
  show(hud.title, grid && left > 3);
  const early = air.on && grid && left > 4.3;
  if (grid) text(hud.title, early ? `Waiting for friends ${Math.ceil(left - 4.2)}` : race.track.name);
  show(hud.hint, early);
  const digit = grid && left <= 3;
  if (digit) text(hud.count, String(Math.ceil(left)));
  else if (go) text(hud.count, 'GO');
  const beat = digit ? 1 - (left - Math.floor(left)) : 0;
  fade(hud.count, digit ? 1 - Math.max(0, beat - 0.7) * 2 : go ? Math.min(1, (0.9 + left) * 2.5) : 0);
  paint(hud.count, 'color', go ? GREEN : WHITE);
}

function syncNotice(hud) {
  const done = race.phase === 'done';
  const on = done || (race.missed && !game.player.dead);
  show(hud.notice, on);
  if (!on) return;
  if (done) {
    if (hud.notice.raceValue !== race.time) {
      hud.notice.raceValue = race.time;
      hud.notice.hudText = null;
      hud.notice.textContent = `${race.record ? 'New best time' : 'Finished'} · ${raceClock(race.time, 2)}`;
    }
    paint(hud.notice, 'color', race.record ? GREEN : WHITE);
    return;
  }
  text(hud.notice, 'Missed gate, turn back');
  paint(hud.notice, 'color', AMBER);
}

function syncMarker(hud, camera, size) {
  const gate = race.track.gates[race.me.gate];
  const on = !!gate && !game.player.dead && race.phase !== 'off';
  if (!on) {
    show(hud.marker, false);
    return;
  }
  const at = project(gate.position, camera, size, view);
  const d = gate.position.distanceTo(game.player.position);
  fade(hud.marker, at.onScreen ? THREE.MathUtils.clamp((d - 110) / 140, 0, 1) : 1);
  move(hud.marker, at.sx, at.sy);
  fade(hud.frame, at.onScreen ? THREE.MathUtils.clamp((d - 750) / 350, 0, 1) : 0);
  show(hud.arrow, !at.onScreen);
  if (!at.onScreen) {
    const a = Math.round(Math.atan2(-at.y * size.height, at.x * size.width) * 50) / 50;
    if (hud.arrow.raceValue !== a) {
      hud.arrow.raceValue = a;
      hud.arrow.style.transform = `rotate(${a}rad)`;
    }
  }
  const ring = at.onScreen ? (gate.radius * 1.32 * size.height) / (2 * Math.tan((camera.fov * Math.PI) / 360) * Math.max(d, 1)) : 0;
  const under = Math.round(Math.max(22, ring + 6));
  const top = at.sy + under > size.height * 0.74 ? -under - 24 : under;
  if (hud.range.raceValue !== top) {
    hud.range.raceValue = top;
    hud.range.style.top = `${top}px`;
  }
  metres(hud.range, gate.last ? 'Finish · ' : '', d);
}

export function syncRaceHud(camera, size) {
  const hud = nodes;
  if (!hud || !race.track) return;
  syncPlace(hud);
  syncClock(hud);
  syncCount(hud);
  syncNotice(hud);
  syncMarker(hud, camera, size);
  present(hud.root, true);
}

export default function RaceHud() {
  const root = useRef(null);

  useEffect(() => {
    const found = { root: root.current };
    for (const el of root.current.querySelectorAll('[data-race]')) found[el.dataset.race] = el;
    nodes = found;
    return () => {
      nodes = null;
    };
  }, []);

  return (
    <div ref={root} className="pointer-events-none absolute inset-0 overflow-hidden text-white select-none" style={{ textShadow: SHADOW, fontFamily: FONT }}>
      <style>{HIDE_CSS}</style>

      <div data-race="marker" className="absolute left-0 top-0 opacity-0" style={{ color: AMBER, filter: DROP }}>
        <svg data-race="frame" width="44" height="44" viewBox="-22 -22 44 44" className="absolute" style={{ left: -22, top: -22 }}>
          <path d="M-7 -17 L0 -10 L7 -17 M-7 17 L0 10 L7 17 M-17 -7 L-10 0 L-17 7 M17 -7 L10 0 L17 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <svg data-race="arrow" width="60" height="60" viewBox="-30 -30 60 60" className="absolute opacity-0" style={{ left: -30, top: -30 }}>
          <path d="M-6 -15 L10 0 L-6 15 M8 -15 L24 0 L8 15" fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <div data-race="range" className="absolute left-0 -translate-x-1/2 px-1.5 text-sm font-semibold whitespace-nowrap tabular-nums" style={{ top: 24, background: PLATE }} />
      </div>

      <div className={`${BIG} absolute left-4 top-4 px-4 py-2 max-[900px]:origin-top-left max-[900px]:scale-[0.8]`} style={{ background: PLATE }}>
        <div className="flex items-baseline gap-2 whitespace-nowrap">
          <b data-race="place" className="text-5xl leading-none tabular-nums" />
          <span data-race="total" className="text-xl leading-none tabular-nums" />
        </div>
        <div data-race="gate" className="mt-1.5 text-base leading-none font-semibold whitespace-nowrap tabular-nums" />
      </div>

      <div className={`${BIG} absolute inset-x-0 top-4 flex flex-col items-center max-[900px]:origin-top max-[900px]:scale-[0.8]`}>
        <div className="min-w-40 px-4 py-2 text-center whitespace-nowrap" style={{ background: PLATE }}>
          <b data-race="time" className="block text-4xl leading-none tabular-nums" />
          <span data-race="best" className="mt-1.5 block text-base leading-none font-semibold tabular-nums" />
        </div>
        <b data-race="split" className="mt-1.5 px-3 py-0.5 text-2xl leading-tight tabular-nums opacity-0" style={{ background: PLATE }} />
      </div>

      <div className="absolute inset-x-0 top-[26%] flex flex-col items-center">
        <b data-race="notice" className="px-5 py-1 text-3xl leading-tight whitespace-nowrap tabular-nums opacity-0" style={{ background: PLATE }} />
      </div>
      <b data-race="title" className="absolute inset-x-0 top-[24%] text-center text-6xl leading-none opacity-0" />
      <b data-race="hint" className="absolute inset-x-0 top-[33%] text-center text-2xl leading-none opacity-0">
        Press Enter to start now
      </b>
      <b data-race="count" className="absolute inset-x-0 top-[22%] text-center text-[9rem] leading-none tabular-nums opacity-0" />
    </div>
  );
}
