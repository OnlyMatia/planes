import { useEffect } from 'react';

const ITEMS = '[data-nav]:not(:disabled)';
const GROUPS = '[role="radiogroup"]';
const CHOSEN = ['[data-nav][data-current]', '[data-nav][aria-checked="true"]:not(:disabled)'];
const STEPS = { ArrowDown: [0, 1], ArrowUp: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

function gap(aStart, aEnd, bStart, bEnd) {
  return Math.max(0, bStart - aEnd, aStart - bEnd);
}

function overlap(aStart, aEnd, bStart, bEnd) {
  return Math.min(aEnd, bEnd) - Math.max(aStart, bStart);
}

function nearest(items, current, dx, dy) {
  const a = current.getBoundingClientRect();
  const group = current.closest(GROUPS);
  let best = null;
  let bestScore = Infinity;
  for (const el of items) {
    if (el === current) continue;
    const b = el.getBoundingClientRect();
    const sideX = gap(a.left, a.right, b.left, b.right);
    const sideY = gap(a.top, a.bottom, b.top, b.bottom);
    let score;
    if (dy) {
      if (dy * (b.top + b.bottom - a.top - a.bottom) <= 0) continue;
      if (overlap(a.top, a.bottom, b.top, b.bottom) > Math.min(a.height, b.height) * 0.5) continue;
      score = sideY + sideX * 3 + Math.abs(b.left + b.right - a.left - a.right) * 0.01;
    } else {
      if (dx * (b.left + b.right - a.left - a.right) <= 0) continue;
      if (overlap(a.left, a.right, b.left, b.right) > 6) continue;
      if (sideY > 0 && group && group === el.closest(GROUPS)) continue;
      score = sideX + sideY * 3;
    }
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  return best;
}

function enter(el, current) {
  const group = el.closest(GROUPS);
  if (!group || (current && group === current.closest(GROUPS))) return el;
  return group.querySelector(CHOSEN[0]) || group.querySelector(CHOSEN[1]) || el;
}

export function focusStart(root) {
  const items = root?.querySelectorAll(ITEMS);
  if (!items?.length) return false;
  const target = root.querySelector('[data-autofocus]') || items[0];
  target.focus({ preventScroll: true });
  if (items.length > 1) target.scrollIntoView({ block: 'nearest' });
  return true;
}

export function useMenuNav(ref, view) {
  useEffect(() => {
    const root = ref.current;
    if (!root || focusStart(root)) return;
    const watcher = new MutationObserver(() => {
      if (focusStart(root)) watcher.disconnect();
    });
    watcher.observe(root, { childList: true, subtree: true });
    return () => watcher.disconnect();
  }, [ref, view]);

  useEffect(() => {
    let last = null;
    const onFocus = (e) => {
      if (ref.current?.contains(e.target)) last = e.target;
    };
    const onKey = (e) => {
      const root = ref.current;
      if (!root) return;
      if (e.repeat && (e.code === 'Enter' || e.code === 'NumpadEnter')) {
        e.preventDefault();
        return;
      }
      const step = STEPS[e.code];
      if (!step) return;
      const [dx, dy] = step;
      const items = [...root.querySelectorAll(ITEMS)];
      if (!items.length) return;
      const active = items.includes(document.activeElement) ? document.activeElement : null;
      if (dx && (active?.type === 'range' || active?.type === 'text')) return;
      e.preventDefault();
      const current = active || (items.includes(last) ? last : null);
      if (!current) {
        focusStart(root);
        return;
      }
      if (!active) {
        current.focus();
        return;
      }
      if (items.length === 1) {
        root.querySelector('[data-scroll]')?.scrollBy({ top: dy * 90 });
        return;
      }
      const next = nearest(items, current, dx, dy) || (dy ? items[dy > 0 ? 0 : items.length - 1] : null);
      if (next) enter(next, current).focus();
    };
    window.addEventListener('focusin', onFocus);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('focusin', onFocus);
      window.removeEventListener('keydown', onKey);
    };
  }, [ref]);
}

export function useMenuBack(backRef, handler) {
  useEffect(() => {
    if (!backRef) return;
    backRef.current = handler;
    return () => {
      backRef.current = null;
    };
  }, [backRef, handler]);
}

export function focusOnHover(e) {
  if (!e.movementX && !e.movementY) return;
  if (document.activeElement !== e.currentTarget) e.currentTarget.focus({ preventScroll: true });
}
