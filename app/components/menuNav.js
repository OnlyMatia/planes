import { useEffect } from 'react';

const ITEMS = '[data-nav]:not(:disabled)';

export function useMenuNav(ref, view) {
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const target = root.querySelector('[data-autofocus]') || root.querySelector(ITEMS);
    target?.focus({ preventScroll: true });
  }, [ref, view]);

  useEffect(() => {
    const onKey = (e) => {
      const step = e.code === 'ArrowDown' ? 1 : e.code === 'ArrowUp' ? -1 : 0;
      if (!step || !ref.current) return;
      const items = [...ref.current.querySelectorAll(ITEMS)];
      if (!items.length) return;
      e.preventDefault();
      const at = items.indexOf(document.activeElement);
      const next = at < 0 ? (step > 0 ? 0 : items.length - 1) : (at + step + items.length) % items.length;
      items[next].focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ref]);
}

export function useMenuBack(backRef, handler) {
  useEffect(() => {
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
