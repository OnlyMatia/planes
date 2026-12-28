const CODES = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyR', 'KeyF', 'KeyG', 'KeyH', 'KeyN', 'KeyT', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'KeyI', 'Tab', 'Space', 'ControlLeft', 'ShiftLeft', 'ShiftRight'];
const GAME_KEYS = new Set([...CODES, 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export function isGameKey(code) {
  return GAME_KEYS.has(code);
}

export async function holdKeys() {
  try {
    await Promise.all([navigator.keyboard?.lock?.(CODES), document.fullscreenElement || !document.fullscreenEnabled ? null : document.documentElement.requestFullscreen({ navigationUI: 'hide' })]);
  } catch {}
}
