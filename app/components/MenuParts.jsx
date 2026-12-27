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

const WING = 'polygon(0 0, 100% 0, calc(100% - 18px) 100%, 0 100%)';
const HINT = 'Everything saves by itself. Esc goes back.';

const shade = (amount) => `color-mix(in srgb, var(--haze) ${amount}%, transparent)`;

export function MenuShell({ view, title, coins = false, width = '30rem', footer = HINT, tall = false, hint = null, children }) {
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
    <div ref={root} data-menu style={{ ...THEME, '--col': `min(100vw, ${width})` }} className="absolute inset-0 z-10 touch-none overflow-hidden text-(--ink) select-none [@media(min-width:1600px)_and_(min-height:900px)]:[zoom:1.25]">
      <div
        className="absolute inset-0 transition-opacity duration-700 starting:opacity-0 motion-reduce:transition-none"
        style={{
          background: `linear-gradient(90deg, ${shade(97)} 0, ${shade(95)} calc(var(--col) * 0.6), ${shade(84)} var(--col), ${shade(34)} calc(var(--col) + 7rem), transparent calc(var(--col) + 15rem))`,
        }}
      />
      {hint && (
        <p className="pointer-events-none absolute right-8 bottom-6 hidden text-lg sm:block" style={{ textShadow: '0 1px 6px rgb(0 0 0 / 0.75)' }}>
          {hint}
        </p>
      )}
      <div ref={column} data-panel className="absolute inset-y-0 left-0 flex touch-auto w-(--col) flex-col justify-center px-6 py-6 sm:pl-10 lg:pl-14">
        {(title || coins) && (
          <header className="mb-4 flex shrink-0 items-center justify-between gap-6">
            {title && <h2 className="text-4xl leading-none font-bold">{title}</h2>}
            {coins && <CoinBalance />}
          </header>
        )}
        <div data-scroll className={`-mx-4 min-h-0 px-4 py-1.5 ${tall ? 'flex-1 overflow-hidden' : 'overflow-x-hidden overflow-y-auto [scrollbar-color:var(--ink)_transparent] [scrollbar-width:thin]'}`}>
          {children}
        </div>
        {footer && <p className="mt-4 shrink-0 text-sm text-(--ink)/80">{footer}</p>}
      </div>
    </div>
  );
}

export function NavItem({ children, value, primary = false, autoFocus = false, disabled = false, onClick, ...rest }) {
  return (
    <button
      type="button"
      data-nav
      data-autofocus={autoFocus || undefined}
      aria-disabled={disabled || undefined}
      onClick={disabled ? undefined : onClick}
      onMouseMove={focusOnHover}
      style={{ clipPath: WING }}
      className={`-ml-4 flex w-[calc(100%+1rem)] cursor-pointer items-baseline justify-between gap-4 py-1.5 pr-9 pl-4 text-left outline-none focus:bg-(--ink) focus:text-(--haze) aria-disabled:cursor-default aria-disabled:opacity-60 ${primary ? 'text-3xl font-bold' : 'text-xl'}`}
      {...rest}
    >
      <span>{children}</span>
      {value && <span className="text-base opacity-80">{value}</span>}
    </button>
  );
}

export function Strip({ label, options, value, onChange, autoFocus = false, columns = 0 }) {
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
            style={{ clipPath: 'polygon(0 0, 100% 0, calc(100% - 10px) 100%, 0 100%)' }}
            className={`min-w-0 flex-1 cursor-pointer py-1.5 pr-4 pl-3 text-left text-lg leading-tight whitespace-nowrap outline-none focus:bg-(--mark) focus:font-bold focus:text-(--haze) ${active ? 'bg-(--ink) text-(--haze)' : 'bg-(--ink)/15 hover:bg-(--ink)/30'}`}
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

export function BackItem({ onBack, tight = false }) {
  return (
    <div className={tight ? 'mt-1' : 'mt-4'}>
      <NavItem onClick={onBack}>Back</NavItem>
    </div>
  );
}

export function Notice({ children, className = '' }) {
  return (
    <p role="status" aria-live="polite" className={`min-h-6 text-base leading-6 ${className}`}>
      {children}
    </p>
  );
}

export function Warning({ children }) {
  if (!children) return null;
  return (
    <p role="alert" className="mb-4 border-l-4 border-(--mark) bg-(--ink)/10 py-2 pr-3 pl-3 text-base">
      {children}
    </p>
  );
}

export function ConfirmPanel({ title, text, confirm, cancel = 'Cancel', focusConfirm = false, onConfirm, onCancel }) {
  return (
    <div role="alertdialog" aria-label={title}>
      <p className="mb-5 max-w-sm text-lg leading-snug">{text}</p>
      <NavItem onClick={onConfirm} autoFocus={focusConfirm}>
        {confirm}
      </NavItem>
      <NavItem onClick={onCancel} autoFocus={!focusConfirm}>
        {cancel}
      </NavItem>
    </div>
  );
}
