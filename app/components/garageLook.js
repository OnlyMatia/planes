import { menuPanel } from './MenuParts.jsx';

const TURN = 0.0062;
const TILT = 0.0046;

export const look = { yaw: 0, tilt: 0, zoom: 1, spin: 0, held: false, idle: 10 };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function onJet(e) {
  const root = e.target.closest?.('[data-menu]');
  if (!root) return e.target.tagName === 'CANVAS';
  if (e.target.closest('[data-panel]')) return false;
  return e.clientX > menuPanel.width;
}

export function watchJet() {
  let id = null;
  let x = 0;
  let y = 0;
  let at = 0;
  const cursor = (name) => {
    document.documentElement.style.cursor = name;
    const root = document.querySelector('[data-menu]');
    if (root) root.style.cursor = name;
  };
  const down = (e) => {
    if (id !== null || (e.pointerType === 'mouse' && e.button !== 0) || !onJet(e)) return;
    id = e.pointerId;
    x = e.clientX;
    y = e.clientY;
    at = e.timeStamp;
    look.held = true;
    look.spin = 0;
    cursor('grabbing');
    e.preventDefault();
  };
  const move = (e) => {
    if (id === null) {
      cursor(onJet(e) ? 'grab' : '');
      return;
    }
    if (e.pointerId !== id) return;
    const dx = e.clientX - x;
    const dt = Math.max(4, e.timeStamp - at) / 1000;
    look.yaw -= dx * TURN;
    look.tilt = clamp(look.tilt + (e.clientY - y) * TILT, -1.1, 0.95);
    look.spin += (clamp((-dx * TURN) / dt, -6, 6) - look.spin) * 0.4;
    look.idle = 0;
    x = e.clientX;
    y = e.clientY;
    at = e.timeStamp;
  };
  const up = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    if (e.timeStamp - at > 90) look.spin = 0;
    look.held = false;
    look.idle = 0;
    cursor(e.type === 'pointerup' && onJet(e) ? 'grab' : '');
  };
  const wheel = (e) => {
    if (!onJet(e)) return;
    look.zoom = clamp(look.zoom * Math.exp(e.deltaY * 0.0011), 0.55, 1.7);
    look.idle = 0;
  };
  window.addEventListener('pointerdown', down);
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
  window.addEventListener('wheel', wheel, { passive: true });
  return () => {
    window.removeEventListener('pointerdown', down);
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
    window.removeEventListener('wheel', wheel);
    look.held = false;
    cursor('');
  };
}
