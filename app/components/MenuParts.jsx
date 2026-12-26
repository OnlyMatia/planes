'use client';

import { useRef } from 'react';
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
const WING = 'polygon(0 0, 100% 0, calc(100% - 18px) 100%, 0 100%)';
const HINT = 'Arrow keys to move, Enter to choose, Esc to go back';

const shade = (amount) => `color-mix(in srgb, var(--haze) ${amount}%, transparent)`;

export function MenuShell({ view, title, coins = false, width = '30rem', footer = HINT, children }) {
  const root = useRef(null);
  useMenuNav(root, view);
  return (
    <div ref={root} style={{ ...THEME, '--col': `min(100vw, ${width})` }} className="absolute inset-0 z-10 overflow-hidden text-(--ink) select-none [@media(min-width:1600px)_and_(min-height:900px)]:[zoom:1.25]">
      <div
        className="absolute inset-0 transition-opacity duration-700 starting:opacity-0 motion-reduce:transition-none"
        style={{
          background: `linear-gradient(90deg, ${shade(97)} 0, ${shade(95)} calc(var(--col) * 0.6), ${shade(84)} var(--col), ${shade(34)} calc(var(--col) + 7rem), transparent calc(var(--col) + 15rem))`,
        }}
      />
      <div className="absolute inset-y-0 left-0 flex w-(--col) flex-col justify-center px-6 py-6 sm:pl-10 lg:pl-14">
        {(title || coins) && (
          <header className="mb-4 flex shrink-0 items-center justify-between gap-6">
            {title && <h2 className="text-4xl leading-none font-bold">{title}</h2>}
            {coins && <CoinBalance />}
          </header>
        )}
        <div data-scroll className="-mx-4 min-h-0 overflow-x-hidden overflow-y-auto px-4 py-1.5 [scrollbar-color:var(--ink)_transparent] [scrollbar-width:thin]">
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

export function Strip({ label, options, value, onChange, autoFocus = false }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1">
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

export function Pips({ value, total, label }) {
  return (
    <span role="img" aria-label={label} className="flex gap-1">
      {Array.from({ length: total }, (_, i) => (
        <span key={i} className={`h-3 min-w-1.5 flex-1 -skew-x-[24deg] ${i < value ? 'bg-(--mark)' : 'bg-(--ink)/20'}`} />
      ))}
    </span>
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
