'use client';

import { useEffect, useRef } from 'react';
import CoinBalance from './CoinBalance.jsx';
import { focusOnHover, useMenuNav } from './menuNav.js';

export const THEME = {
  '--haze': '#0a131c',
  '--ink': '#e8eff3',
  '--mark': '#ff9478',
  '--good': '#8fe0ba',
  '--coin': '#f4c552',
  colorScheme: 'dark',
  fontFamily: "Bahnschrift, 'DIN Alternate', 'Roboto Condensed', 'Liberation Sans Narrow', 'Arial Narrow', sans-serif",
};
export const menuPanel = { width: 480 };

const wing = (cut) => `polygon(0 0, 100% 0, calc(100% - ${cut}px) 100%, 0 100%)`;
const shade = (amount) => `color-mix(in srgb, var(--haze) ${amount}%, transparent)`;

export function MenuShell({ view, title, coins = false, width = '30rem', footer = null, top = false, tall = false, hint = null, children }) {
  const root = useRef(null);
  const column = useRef(null);
  useMenuNav(root, view);
  useEffect(() => {
    const el = column.current;
    if (!el) return;
    const measure = () => {
      menuPanel.width = el.getBoundingClientRect().width;
    };
    measure();
    const watcher = new ResizeObserver(measure);
    watcher.observe(el);
    return () => watcher.disconnect();
  }, []);
  return (
    <div ref={root} data-menu style={{ ...THEME, '--col': `min(100%, ${width})` }} className="menu-size absolute inset-0 z-10 touch-none overflow-hidden text-(--ink) select-none">
      <div
        className="absolute inset-0 transition-opacity duration-500 starting:opacity-0 motion-reduce:transition-none"
        style={{
          background: `linear-gradient(90deg, ${shade(97)} 0, ${shade(95)} calc(var(--col) * 0.6), ${shade(86)} var(--col), ${shade(34)} calc(var(--col) + 7rem), transparent calc(var(--col) + 15rem))`,
        }}
      />
      {hint && <p className="pointer-events-none absolute right-10 bottom-8 hidden text-lg sm:block">{hint}</p>}
      <div ref={column} data-panel className={`absolute inset-y-0 left-0 flex w-(--col) touch-auto flex-col px-6 py-9 sm:pl-14 ${top || tall ? '' : 'justify-center'}`}>
        {(title || coins) && (
          <header className="mb-5 flex shrink-0 items-center justify-between gap-6">
            {title && <h2 className="text-5xl leading-none font-bold">{title}</h2>}
            {coins && <CoinBalance />}
          </header>
        )}
        <div data-scroll className={`-mx-4 min-h-0 px-4 py-1.5 ${tall ? 'flex-1 overflow-hidden' : 'overflow-x-hidden overflow-y-auto [scrollbar-color:var(--ink)_transparent] [scrollbar-width:thin]'}`}>
          {children}
        </div>
        {footer && <p className="mt-4 shrink-0 text-base text-(--ink)/80">{footer}</p>}
      </div>
    </div>
  );
}

export function PlayButton({ children, className = '', autoFocus = false, onClick, ...rest }) {
  return (
    <button
      type="button"
      data-nav
      data-autofocus={autoFocus || undefined}
      onClick={onClick}
      onMouseMove={focusOnHover}
      className={`group relative block cursor-pointer text-left font-bold text-(--haze) outline-none ${className}`}
      {...rest}
    >
      <span aria-hidden="true" className="absolute inset-0 bg-(--mark) group-focus:bg-(--ink)" style={{ clipPath: wing(26) }} />
      <span aria-hidden="true" className="absolute inset-1 bg-(--mark)" style={{ clipPath: wing(25) }} />
      <span className="relative block pr-14 pl-6">{children}</span>
    </button>
  );
}

export function NavItem({ children, value, primary = false, inline = false, autoFocus = false, disabled = false, onClick, ...rest }) {
  if (primary && !disabled) {
    return (
      <PlayButton autoFocus={autoFocus} onClick={onClick} className="mb-2 w-full py-2.5 text-3xl leading-tight" {...rest}>
        <span className="flex items-baseline justify-between gap-4">
          {children}
          {value}
        </span>
      </PlayButton>
    );
  }
  return (
    <button
      type="button"
      data-nav
      data-autofocus={autoFocus || undefined}
      aria-disabled={disabled || undefined}
      onClick={disabled ? undefined : onClick}
      onMouseMove={focusOnHover}
      style={{ clipPath: wing(18) }}
      className={`-ml-4 flex cursor-pointer items-baseline gap-4 py-2 pl-4 text-left outline-none focus:bg-(--ink) focus:text-(--haze) aria-disabled:cursor-default aria-disabled:opacity-60 ${inline ? 'pr-8' : 'w-[calc(100%+1rem)] justify-between pr-9'} ${primary ? 'text-2xl font-bold' : 'text-xl'}`}
      {...rest}
    >
      <span>{children}</span>
      {value && <span className="text-lg opacity-80">{value}</span>}
    </button>
  );
}

export function Strip({ label, options, value, onChange, autoFocus = false, columns = 0, big = false }) {
  return (
    <div role="radiogroup" aria-label={label} className={columns ? 'grid gap-1' : 'flex gap-1'} style={columns ? { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` } : undefined}>
      {options.map(({ id, name }) => {
        const active = id === value;
        const choose = () => {
          if (!active) onChange(id);
        };
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            data-nav
            data-autofocus={(autoFocus && active) || undefined}
            tabIndex={active ? 0 : -1}
            onFocus={choose}
            onClick={choose}
            style={{ clipPath: wing(10) }}
            className={`min-w-0 flex-1 cursor-pointer pl-3 text-left leading-tight whitespace-nowrap outline-none focus-visible:bg-(--mark) focus-visible:text-(--haze) ${big ? 'min-h-11 pr-3 text-xl' : 'py-1.5 pr-4 text-lg'} ${active ? 'bg-(--ink) text-(--haze)' : 'bg-(--ink)/15 hover:bg-(--ink)/30'}`}
          >
            {name}
          </button>
        );
      })}
    </div>
  );
}

export function Meter({ value }) {
  return (
    <span aria-hidden="true" className="mt-1 block h-2 -skew-x-[24deg] bg-(--ink)/20">
      <span className="block h-full bg-(--mark)" style={{ width: `${Math.max(3, Math.min(100, value * 100))}%` }} />
    </span>
  );
}

export function LevelPicker({ name, level, bought, max = 15, onPick, onLook, onFocus }) {
  const pip = (value) => {
    const on = value <= level && value > 0;
    const mine = value <= bought;
    const gate = value > 0 && value % 5 === 0;
    const tone = on ? 'bg-(--mark)' : mine ? 'bg-(--ink)/45' : 'bg-(--ink)/15';
    return (
      <button
        key={value}
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        onMouseEnter={() => onLook?.(value)}
        onClick={() => onPick(value)}
        className={`h-7 cursor-pointer py-1.5 hover:opacity-75 ${value ? 'flex-1' : 'mr-1 w-2.5 shrink-0'}`}
      >
        <span className={`block h-4 -skew-x-[24deg] ${tone} ${gate ? 'ring-1 ring-(--ink)/70' : ''}`} />
      </button>
    );
  };
  return (
    <div className="relative">
      <input
        type="range"
        min={0}
        max={max}
        step={1}
        value={level}
        data-nav
        data-level={name}
        aria-label={`${name}, fitted level`}
        aria-valuetext={`Level ${level} fitted, ${bought} of ${max} bought`}
        onFocus={onFocus}
        onChange={(e) => onPick(Math.min(bought, Number(e.target.value)))}
        className="peer pointer-events-none absolute inset-0 h-full w-full opacity-0"
      />
      <div className="flex gap-[3px] outline-offset-1 outline-(--mark) peer-focus:outline-2">
        {pip(0)}
        {[1, 2, 3, 4, 5].map(pip)}
        <span className="w-1.5 shrink-0" />
        {[6, 7, 8, 9, 10].map(pip)}
        <span className="w-1.5 shrink-0" />
        {[11, 12, 13, 14, 15].map(pip)}
      </div>
    </div>
  );
}

export function BackItem({ onBack }) {
  return (
    <div className="mt-4">
      <NavItem onClick={onBack}>Back</NavItem>
    </div>
  );
}

export function Warning({ children }) {
  if (!children) return null;
  return (
    <p role="alert" className="mb-4 max-w-xl border-l-4 border-(--mark) bg-(--haze)/80 py-2 pr-4 pl-3 text-lg leading-snug">
      {children}
    </p>
  );
}
