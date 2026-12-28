import { bag, closeBag, moveItem } from './footBag.js';

const DRAG = 7;
const at = { x: 0, y: 0, ready: false };
let held = null;
let hot = null;

function cellAt(x, y) {
  const el = document.elementFromPoint(x, y)?.closest?.('[data-cell]');
  if (!el) return null;
  const [where, i] = el.dataset.cell.split(':');
  return { el, where, i: Number(i) };
}

function draw() {
  const { root, pointer, ghost } = bag.pointer || {};
  if (!root) return;
  pointer.style.transform = `translate(${at.x}px, ${at.y}px)`;
  const cell = cellAt(at.x, at.y);
  if (hot !== cell?.el) {
    hot?.removeAttribute('data-hot');
    cell?.el.setAttribute('data-hot', '');
    hot = cell?.el || null;
    bag.pointer.onHot(cell);
  }
  if (!held) return;
  if (!held.dragging && Math.hypot(at.x - held.x, at.y - held.y) > DRAG) {
    held.dragging = true;
    ghost.replaceChildren(...[...held.el.children].map((c) => c.cloneNode(true)));
    held.el.setAttribute('data-lifted', '');
  }
  ghost.style.opacity = held.dragging ? '1' : '0';
  ghost.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -50%)`;
}

function letGo() {
  if (bag.pointer?.ghost) {
    bag.pointer.ghost.style.opacity = '0';
    bag.pointer.ghost.replaceChildren();
  }
  held?.el.removeAttribute('data-lifted');
  held = null;
}

export function startPointer() {
  at.x = window.innerWidth / 2;
  at.y = window.innerHeight / 2;
  hot = null;
  letGo();
  draw();
}

export function pointerMove(e) {
  if (document.pointerLockElement) {
    at.x = Math.min(window.innerWidth - 1, Math.max(0, at.x + e.movementX));
    at.y = Math.min(window.innerHeight - 1, Math.max(0, at.y + e.movementY));
  } else {
    at.x = e.clientX;
    at.y = e.clientY;
  }
  draw();
}

export function pointerDown(e) {
  if (e.button !== 0) {
    letGo();
    return;
  }
  const el = document.elementFromPoint(at.x, at.y);
  if (el?.closest?.('[data-bag-close]')) {
    closeBag();
    return;
  }
  const cell = cellAt(at.x, at.y);
  letGo();
  if (cell && cell.el.children.length) held = { ...cell, x: at.x, y: at.y, dragging: false };
}

export function pointerUp(e) {
  if (e.button !== 0 || !held) return;
  const from = held;
  const to = from.dragging ? cellAt(at.x, at.y) : null;
  letGo();
  if (from.dragging && !to) return;
  moveItem({ where: from.where, i: from.i }, to && { where: to.where, i: to.i });
}
