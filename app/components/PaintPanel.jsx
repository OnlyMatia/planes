'use client';

import { useId } from 'react';
import { defaultJet, PATTERNS } from './loadout.js';
import { focusOnHover } from './menuNav.js';
import { NavItem, Strip } from './MenuParts.jsx';
import { setLook, setPaint, setTrail, TRAIL_COLORS } from './profile.js';
import { stagesFromLevels, topStage } from './stages.js';
import { useProfile } from './useProfile.js';

const PALETTE = [
  ['#e6e8e6', 'Chalk white'],
  ['#8a929b', 'Ghost gray'],
  ['#6d747c', 'Slate gray'],
  ['#474d55', 'Gunmetal'],
  ['#1c2126', 'Night black'],
  ['#5f7f9c', 'Sea blue'],
  ['#2c3d50', 'Navy'],
  ['#1f5fbf', 'Cobalt'],
  ['#2f4a36', 'Forest'],
  ['#666d3f', 'Olive'],
  ['#b89b6c', 'Desert sand'],
  ['#e8b21e', 'Signal yellow'],
  ['#e0641b', 'Rescue orange'],
  ['#c4261d', 'Signal red'],
];

const SHAPES = {
  twotone: <path d="M0 27 L80 17 V44 H0 Z" />,
  splinter: <path d="M0 0 H18 L30 20 L8 30 Z M34 0 H58 L46 16 Z M80 6 V30 L58 22 Z M22 44 L38 24 L56 44 Z M66 44 L80 36 V44 Z" />,
  camo: (
    <path d="M-2 8 C8 2 20 6 20 14 C20 22 8 20 2 24 Z M28 -2 C44 -4 52 6 44 12 C36 18 30 12 28 6 Z M58 14 C68 8 84 12 82 24 C72 32 56 26 58 14 Z M14 34 C24 26 40 26 42 36 C42 46 16 48 14 34 Z M60 40 C66 34 78 36 80 46 H60 Z" />
  ),
  digital: (
    <path d="M0 4h12v4h8v8H8v4H0Z M28 0h16v4h8v8H40v-4H28Z M60 8h12v4h8v12H68v-4h-8Z M12 28h8v-4h16v8h8v8H24v4H12Z M52 32h12v-4h8v8h8v8H56v-4h-4Z M44 20h4v4h-4Z M4 34h4v4H4Z" />
  ),
  stripes: <path d="M6 0h12L4 44H-8Z M32 0h12L30 44H18Z M58 0h12L56 44H44Z M84 0h12L82 44H70Z" />,
  tiger: (
    <path d="M4 0 Q14 14 8 30 Q0 16 -2 0Z M20 0 Q32 18 24 36 Q18 18 13 0Z M40 0 Q50 12 44 27 Q36 14 34 0Z M60 0 Q72 18 63 37 Q58 18 53 0Z M80 0 Q84 14 78 26 Q74 12 73 0Z M14 44 Q14 32 19 25 Q26 34 22 44Z M34 44 Q32 32 38 24 Q44 34 42 44Z M52 44 Q50 34 56 28 Q62 36 60 44Z M72 44 Q68 32 75 24 Q80 34 80 44Z" />
  ),
};

const same = (a, b) => a.primary === b.primary && a.secondary === b.secondary && a.pattern === b.pattern;
const nameOf = (color) => PALETTE.find(([hex]) => hex === color)?.[1] || `Custom ${color}`;

function PatternPreview({ pattern, primary, secondary }) {
  const id = useId();
  return (
    <svg viewBox="0 0 80 44" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className="block h-11 w-full">
      <defs>
        <linearGradient id={id}>
          <stop offset="0.1" stopColor={primary} />
          <stop offset="0.9" stopColor={secondary} />
        </linearGradient>
      </defs>
      <rect width="80" height="44" fill={pattern === 'fade' ? `url(#${id})` : primary} />
      <g fill={secondary}>{SHAPES[pattern]}</g>
    </svg>
  );
}

function ColorRow({ label, value, onChange }) {
  const custom = !PALETTE.some(([hex]) => hex === value);
  const tile = 'h-8 flex-1 basis-4 cursor-pointer -skew-x-[14deg] border-2 outline-offset-2 outline-(--mark) focus:outline-3';
  return (
    <div className="mt-3">
      <p className="mb-1.5 flex items-baseline justify-between text-lg leading-tight">
        <span className="font-bold">{label}</span>
        <span className="text-base">{nameOf(value)}</span>
      </p>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5 px-1">
        {PALETTE.map(([hex, name]) => {
          const active = hex === value;
          return (
            <button
              key={hex}
              type="button"
              role="radio"
              aria-label={name}
              aria-checked={active}
              title={name}
              data-nav
              tabIndex={active ? 0 : -1}
              onMouseMove={focusOnHover}
              onClick={() => onChange(hex)}
              style={{ background: hex }}
              className={`${tile} flex min-w-4 items-end justify-center ${active ? 'border-(--ink)' : 'border-(--ink)/25'}`}
            >
              {active && <span className="h-1.5 w-full bg-(--ink) ring-2 ring-(--haze)" />}
            </button>
          );
        })}
        <span className="relative flex w-16 shrink-0">
          <input
            type="color"
            role="radio"
            aria-label={`${label}, custom color`}
            aria-checked={custom}
            data-nav
            tabIndex={custom ? 0 : -1}
            value={value}
            onMouseMove={focusOnHover}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.code !== 'Enter' && e.code !== 'NumpadEnter') return;
              e.preventDefault();
              e.currentTarget.showPicker?.();
            }}
            className="peer absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
          <span
            className={`flex h-8 w-full -skew-x-[14deg] items-center justify-center border-2 text-base outline-offset-2 outline-(--mark) peer-focus:outline-3 ${custom ? 'border-(--ink) bg-(--ink) text-(--haze)' : 'border-(--ink)/40'}`}
          >
            <span className="skew-x-[14deg]">Custom</span>
          </span>
        </span>
      </div>
    </div>
  );
}

const TRAILS = [
  ['off', 'Off'],
  ['orange', 'Orange'],
  ['blue', 'Blue'],
  ['custom', 'Custom'],
];

function TrailRow({ value, onChange }) {
  const pick = (id) => onChange({ ...value, id });
  return (
    <div className="mt-3">
      <p className="mb-1.5 text-lg leading-tight font-bold">Light trail</p>
      <div role="radiogroup" aria-label="Light trail" className="flex gap-2">
        {TRAILS.map(([id, name]) => {
          const active = id === value.id;
          const color = id === 'custom' ? value.color : TRAIL_COLORS[id];
          return (
            <span key={id} className="relative flex-1">
              <button
                type="button"
                role="radio"
                aria-checked={active}
                data-nav
                data-trail={id}
                tabIndex={active ? 0 : -1}
                onMouseMove={focusOnHover}
                onClick={() => pick(id)}
                className={`flex w-full cursor-pointer items-center gap-2 border-2 px-2 py-1 text-left text-base outline-offset-2 outline-(--mark) focus:outline-3 ${active ? 'border-(--ink) bg-(--ink) text-(--haze)' : 'border-(--ink)/30'}`}
              >
                <span className="h-1.5 w-7 shrink-0 -skew-x-[24deg]" style={color ? { background: color } : { border: '1px solid currentColor' }} />
                {name}
              </button>
              {id === 'custom' && active && (
                <input
                  type="color"
                  aria-label="Light trail, custom color"
                  data-nav
                  value={value.color}
                  onChange={(e) => onChange({ id: 'custom', color: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.code !== 'Enter' && e.code !== 'NumpadEnter') return;
                    e.preventDefault();
                    e.currentTarget.showPicker?.();
                  }}
                  className="absolute top-1/2 right-1 h-6 w-8 -translate-y-1/2 cursor-pointer border-0 bg-transparent p-0 outline-(--mark) focus:outline-3"
                />
              )}
            </span>
          );
        })}
      </div>
    </div>
  );
}

const SHAPES_BY_STAGE = ['Original', 'Prototype', 'Experimental', 'Space-age'];

function ShapeRow({ classId, jet }) {
  const top = topStage(stagesFromLevels(jet.levels));
  if (!top) return null;
  return (
    <div className="mb-3">
      <p className="mb-1.5 flex items-baseline justify-between gap-3 text-lg leading-tight">
        <span className="font-bold">Shape</span>
        <span className="text-base">Looks only, all upgrades stay on</span>
      </p>
      <Strip label="Shape" options={SHAPES_BY_STAGE.slice(0, top + 1).map((name, id) => ({ id, name }))} value={Math.min(jet.look, top)} onChange={(look) => setLook(classId, look === top ? 3 : look)} />
    </div>
  );
}

export default function PaintPanel({ classId }) {
  const jet = useProfile().jets[classId];
  const { paint, trail } = jet;
  const factory = defaultJet(classId).paint;
  const change = (patch) => setPaint(classId, { ...paint, ...patch });

  return (
    <div className="px-1 pt-1">
      <ShapeRow classId={classId} jet={jet} />
      <div role="radiogroup" aria-label="Pattern" className="grid grid-cols-4 gap-2">
        {PATTERNS.map(({ id, name }) => {
          const active = id === paint.pattern;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={active}
              data-nav
              tabIndex={active ? 0 : -1}
              onMouseMove={focusOnHover}
              onClick={() => change({ pattern: id })}
              className={`cursor-pointer overflow-hidden border-2 text-left outline-offset-2 outline-(--mark) focus:outline-3 ${active ? 'border-(--ink) bg-(--ink) text-(--haze)' : 'border-(--ink)/30 bg-(--haze)'}`}
            >
              <PatternPreview pattern={id} primary={paint.primary} secondary={paint.secondary} />
              <span className="block px-2 py-0.5 text-base leading-tight">{name}</span>
            </button>
          );
        })}
      </div>
      <ColorRow label="Main color" value={paint.primary} onChange={(primary) => change({ primary })} />
      <ColorRow label="Second color" value={paint.secondary} onChange={(secondary) => change({ secondary })} />
      <TrailRow value={trail} onChange={(next) => setTrail(classId, next)} />
      <div className="mt-3 pl-4">
        <NavItem disabled={same(paint, factory)} onClick={() => change(factory)}>
          Factory colors
        </NavItem>
      </div>
    </div>
  );
}
