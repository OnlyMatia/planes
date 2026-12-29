import { kit, takeSlot } from './infantryPlayer.js';
import { buy, setKnife } from './roundShop.js';

const at = { x: 0, y: 0, el: null };
let hot = null;

function draw() {
  if (at.el) at.el.style.transform = `translate(${at.x}px, ${at.y}px)`;
  const el = document.elementFromPoint(at.x, at.y)?.closest?.('[data-buy],[data-knife]') || null;
  if (el === hot) return;
  hot?.removeAttribute('data-hot');
  el?.setAttribute('data-hot', '');
  hot = el;
}

export function attachPointer(el) {
  at.el = el;
  hot = null;
  if (!el) return;
  at.x = window.innerWidth / 2;
  at.y = window.innerHeight * 0.56;
  draw();
}

export function shopMove(e) {
  if (document.pointerLockElement) {
    at.x = Math.min(window.innerWidth - 1, Math.max(0, at.x + e.movementX));
    at.y = Math.min(window.innerHeight - 1, Math.max(0, at.y + e.movementY));
  } else {
    at.x = e.clientX;
    at.y = e.clientY;
  }
  draw();
}

export function shopBuy(i) {
  const slot = buy(kit, i);
  if (slot >= 0) takeSlot(slot);
}

export function shopClick(e) {
  if (e.button !== 0) return;
  const el = document.elementFromPoint(at.x, at.y)?.closest?.('[data-buy],[data-knife]');
  if (!el) return;
  if (el.dataset.knife) {
    const slot = setKnife(kit, el.dataset.knife);
    if (slot >= 0) takeSlot(slot);
  } else shopBuy(Number(el.dataset.buy));
}
