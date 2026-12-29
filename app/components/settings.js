const KEY = 'air-battle-settings';

export const DEFAULTS = { sensitivity: 1, invertY: false, volume: 0.8, music: 0.5, engine: 0.8, effects: 1, alerts: 0.8, quality: 'high', sky: 'dynamic', mode: 'ffa', task: 'random', view: 'chase', name: '', online: false, room: 'bomb', team: 'auto', knife: 'karambit' };

export const SKIES = ['dynamic', 'day', 'sunset', 'night', 'rain', 'storm'];
export const TEAMS = ['auto', '1', '2'];
export const ROOMS = ['bomb', 'ctf', 'attack', 'defend', 'raid', 'hunt'];
export const NAME_LENGTH = 14;

export const QUALITY = {
  low: { dpr: 0.8, clouds: 0.4, motionBlur: false, shadow: 512, trees: 0.3, relief: 0 },
  medium: { dpr: 1, clouds: 0.5, motionBlur: true, shadow: 1024, trees: 0.65, relief: 1 },
  high: { dpr: 1.5, clouds: 0.7, motionBlur: true, shadow: 2048, trees: 1, relief: 1 },
};

export const settings = { ...DEFAULTS };

const listeners = new Set();
let guess = true;

export function filterName(text) {
  const kept = String(text).normalize('NFC').replace(/[^\p{L}\p{M}\p{N} _-]/gu, '').replace(/ {2,}/g, ' ').trimStart();
  return [...kept].slice(0, NAME_LENGTH).join('');
}

export function cleanName(text) {
  return filterName(text).trim();
}

export function playerName() {
  return settings.name || 'Player';
}

export function detectQuality() {
  if (typeof window === 'undefined') return DEFAULTS.quality;
  const nav = window.navigator;
  if (window.matchMedia('(pointer: coarse)').matches || (nav.deviceMemory && nav.deviceMemory <= 4)) return 'low';
  let name = '';
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl && gl.getExtension('WEBGL_debug_renderer_info');
    name = gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : '';
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {}
  if (/swiftshader|llvmpipe|basic render/i.test(name)) return 'low';
  if (/geforce|quadro|rtx|gtx|radeon (rx|pro)|arc\(tm\) [ab]\d|apple m\d/i.test(name)) return 'high';
  if (/intel|uhd|iris|radeon|mali|adreno|vega/i.test(name)) return (nav.hardwareConcurrency || 4) >= 8 ? 'medium' : 'low';
  return 'medium';
}

export function loadSettings() {
  try {
    const text = window.localStorage.getItem(KEY);
    const saved = JSON.parse(text || '{}');
    if (!text && !/^(localhost|127\.|\[::1\])/.test(window.location.hostname)) Object.assign(settings, { mode: 'ground', online: true });
    for (const key of Object.keys(DEFAULTS)) if (typeof saved[key] === typeof DEFAULTS[key]) settings[key] = saved[key];
    guess = !QUALITY[saved.quality];
    if (guess) settings.quality = DEFAULTS.quality;
    if (!SKIES.includes(settings.sky)) settings.sky = DEFAULTS.sky;
    if (!TEAMS.includes(settings.team)) settings.team = DEFAULTS.team;
    if (!ROOMS.includes(settings.room)) settings.room = DEFAULTS.room;
    settings.name = cleanName(settings.name);
  } catch {}
  listeners.forEach((fn) => fn(settings));
  return { ...settings };
}

export function settleQuality() {
  if (!guess) return;
  guess = false;
  settings.quality = detectQuality();
  listeners.forEach((fn) => fn(settings));
}

export function updateSettings(patch) {
  if (patch.quality) guess = false;
  Object.assign(settings, patch);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(guess ? { ...settings, quality: undefined } : settings));
  } catch {}
  listeners.forEach((fn) => fn(settings));
  return { ...settings };
}

export function onSettings(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
