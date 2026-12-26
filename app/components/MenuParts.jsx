'use client';

import { useRef } from 'react';
import { focusOnHover, useMenuNav } from './menuNav.js';

const DAY = { '--haze': '#e4ebef', '--ink': '#12222e', '--mark': '#b3321d' };
const NIGHT = { '--haze': '#0c1826', '--ink': '#e9f0f4', '--mark': '#ff9478' };
const FONT = "Bahnschrift, 'DIN Alternate', 'Roboto Condensed', 'Liberation Sans Narrow', 'Arial Narrow', sans-serif";
const WING = 'polygon(0 0, 100% 0, calc(100% - 18px) 100%, 0 100%)';

export function themeFor(mode) {
  return { ...(mode === 'fleet' ? NIGHT : DAY), fontFamily: FONT };
}

export function MenuShell({ mode, view, wide = false, footer, children }) {
  const root = useRef(null);
  useMenuNav(root, view);
  return (
    <div ref={root} style={themeFor(mode)} className="absolute inset-0 z-10 overflow-hidden text-(--ink) select-none">
      <div
        className="absolute inset-0 transition-opacity duration-700 starting:opacity-0 motion-reduce:transition-none"
        style={{
          background: `linear-gradient(90deg, var(--haze) 0%, color-mix(in srgb, var(--haze) 92%, transparent) ${wide ? 44 : 24}%, color-mix(in srgb, var(--haze) 55%, transparent) ${wide ? 60 : 42}%, transparent ${wide ? 80 : 66}%)`,
        }}
      />
      <div className="absolute inset-0 overflow-y-auto">
        <div className={`flex min-h-full max-w-full flex-col px-6 py-8 sm:pl-14 ${wide ? 'w-[38rem]' : 'w-[30rem]'}`}>
          <div className="flex flex-1 flex-col justify-center">{children}</div>
          <div className="mt-6 text-sm text-(--ink)/80">{footer || 'Strelice za kretanje, Enter za odabir, Esc za natrag'}</div>
        </div>
      </div>
    </div>
  );
}

export function NavItem({ children, value, primary = false, autoFocus = false, onClick, ...rest }) {
  return (
    <button
      type="button"
      data-nav
      data-autofocus={autoFocus || undefined}
      onClick={onClick}
      onMouseMove={focusOnHover}
      style={{ clipPath: WING }}
      className={`-ml-4 flex w-full cursor-pointer items-baseline justify-between gap-4 py-1.5 pr-9 pl-4 text-left outline-none focus:bg-(--ink) focus:text-(--haze) ${primary ? 'text-3xl font-bold' : 'text-xl'}`}
      {...rest}
    >
      <span>{children}</span>
      {value && <span className="text-base opacity-80">{value}</span>}
    </button>
  );
}

export function PanelTitle({ children }) {
  return <h2 className="mb-4 text-4xl leading-none font-bold">{children}</h2>;
}

export function BackItem({ onBack }) {
  return (
    <div className="mt-5">
      <NavItem onClick={onBack}>Natrag</NavItem>
    </div>
  );
}

export function Warning({ children }) {
  if (!children) return null;
  return (
    <p role="alert" className="mb-4 border-l-4 border-(--mark) bg-(--haze) py-2 pr-3 pl-3 text-base">
      {children}
    </p>
  );
}

export function ConfirmPanel({ title, text, confirm, cancel = 'Odustani', onConfirm, onCancel }) {
  return (
    <div role="alertdialog" aria-label={title}>
      <PanelTitle>{title}</PanelTitle>
      <p className="mb-5 max-w-sm text-lg leading-snug">{text}</p>
      <NavItem onClick={onConfirm}>{confirm}</NavItem>
      <NavItem onClick={onCancel} autoFocus>
        {cancel}
      </NavItem>
    </div>
  );
}
