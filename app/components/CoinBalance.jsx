'use client';

import { useProfile } from './useProfile.js';

export function formatNumber(value) {
  return Math.round(value).toLocaleString('en-US');
}

const UNITS = [
  [1e12, 'T'],
  [1e9, 'B'],
  [1e6, 'M'],
  [1e3, 'K'],
];

export function formatMoney(value) {
  const n = Math.round(value);
  if (n < 100000) return formatNumber(n);
  let [size, unit] = UNITS.find(([s]) => n >= s);
  if (n / size >= 999.5 && unit !== 'T') [size, unit] = UNITS[UNITS.findIndex(([s]) => s === size) - 1];
  const scaled = n / size;
  const digits = scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2;
  const text = scaled.toFixed(digits);
  return `${digits ? text.replace(/\.?0+$/, '') : Number(text).toLocaleString('en-US')}${unit}`;
}

export function CoinIcon({ className = 'size-[0.95em]' }) {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true" className={`shrink-0 self-center ${className}`}>
      <circle cx="10" cy="10" r="9.5" fill="#f4c552" />
      <circle cx="10" cy="10" r="7.2" fill="none" stroke="#8a5b10" strokeWidth="1.3" />
      <path d="M5 8.2 L10 12.8 L15 8.2 L13.4 7.6 L10 10.2 L6.6 7.6 Z" fill="#8a5b10" />
    </svg>
  );
}

export function Coins({ amount, className = '' }) {
  return (
    <span className={`inline-flex items-baseline gap-1.5 whitespace-nowrap tabular-nums ${className}`}>
      <CoinIcon />
      {formatMoney(amount)}
      <span className="sr-only"> coins</span>
    </span>
  );
}

export default function CoinBalance() {
  const { coins } = useProfile();
  return (
    <p data-balance={coins} className="text-2xl leading-none font-bold">
      <span className="sr-only">Balance: </span>
      <span key={coins} className="transition-colors duration-700 motion-reduce:transition-none starting:text-(--coin)">
        <Coins amount={coins} />
      </span>
    </p>
  );
}
