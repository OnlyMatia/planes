'use client';

import { focusOnHover } from './menuNav.js';

export function Row({ label, children }) {
  return (
    <div className="-ml-4 flex min-h-12 items-center gap-4 border-l-4 border-transparent pl-3 focus-within:border-(--mark) focus-within:bg-(--ink)/10">
      <span className="w-44 shrink-0 text-lg">{label}</span>
      <div className="flex flex-1 items-center gap-4 pr-4">{children}</div>
    </div>
  );
}

export function Slider({ label, value, min, max, step, text, autoFocus = false, onChange }) {
  return (
    <Row label={label}>
      <input
        type="range"
        data-nav
        data-autofocus={autoFocus || undefined}
        aria-label={label}
        aria-valuetext={text}
        min={min}
        max={max}
        step={step}
        value={value}
        onMouseMove={focusOnHover}
        onChange={(e) => onChange(Number(e.target.value))}
        className="min-w-0 flex-1 cursor-pointer outline-none"
        style={{ accentColor: 'var(--mark)' }}
      />
      <span className="w-14 text-right text-lg tabular-nums">{text}</span>
    </Row>
  );
}
