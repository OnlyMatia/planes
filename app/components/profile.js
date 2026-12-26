import { CLASS_ORDER, DEFAULT_CLASS, SHIP_CLASSES } from './classes.js';
import { defaultJet, MAX_LEVEL, PARTS, PATTERNS, upgradePrice } from './loadout.js';

const KEY = 'storm-wings-profile-1';
const START_COINS = 1000000;
const SLOT_IDS = ['gun', 'missile', 'aux', 'plating'];

function fresh() {
  return {
    coins: START_COINS,
    selected: DEFAULT_CLASS,
    owned: Object.fromEntries(SLOT_IDS.map((slot) => [slot, Object.values(PARTS[slot]).filter((p) => p.price === 0).map((p) => p.id)])),
    jets: Object.fromEntries(CLASS_ORDER.map((id) => [id, defaultJet(id)])),
    totals: { kills: 0, matches: 0, wins: 0, earned: 0 },
  };
}

export const SERVER_PROFILE = fresh();
let state = SERVER_PROFILE;
const listeners = new Set();

const isColor = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
const isCount = (v) => Number.isFinite(v) && v >= 0;

function clean(saved) {
  const base = fresh();
  if (!saved || typeof saved !== 'object') return base;
  if (isCount(saved.coins)) base.coins = Math.floor(saved.coins);
  if (SHIP_CLASSES[saved.selected]) base.selected = saved.selected;
  for (const slot of SLOT_IDS) {
    const list = Array.isArray(saved.owned?.[slot]) ? saved.owned[slot] : [];
    base.owned[slot] = [...new Set([...base.owned[slot], ...list.filter((id) => PARTS[slot][id])])];
  }
  for (const id of CLASS_ORDER) {
    const from = saved.jets?.[id];
    if (!from) continue;
    const jet = base.jets[id];
    for (const slot of SLOT_IDS) if (base.owned[slot].includes(from[slot])) jet[slot] = from[slot];
    if (isColor(from.paint?.primary)) jet.paint.primary = from.paint.primary;
    if (isColor(from.paint?.secondary)) jet.paint.secondary = from.paint.secondary;
    if (PATTERNS.some((p) => p.id === from.paint?.pattern)) jet.paint.pattern = from.paint.pattern;
    for (const key of Object.keys(jet.levels)) {
      const level = from.levels?.[key];
      if (isCount(level)) jet.levels[key] = Math.min(MAX_LEVEL, Math.floor(level));
    }
  }
  for (const key of Object.keys(base.totals)) if (isCount(saved.totals?.[key])) base.totals[key] = saved.totals[key];
  return base;
}

function commit(next, save = true) {
  state = next;
  if (save) {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(state));
    } catch {}
  }
  listeners.forEach((fn) => fn());
}

function withJet(classId, patch) {
  return { ...state, jets: { ...state.jets, [classId]: { ...state.jets[classId], ...patch } } };
}

export function loadProfile() {
  let saved = null;
  try {
    saved = JSON.parse(window.localStorage.getItem(KEY) || 'null');
  } catch {}
  commit(clean(saved), false);
}

export function getProfile() {
  return state;
}

export function onProfile(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function selectJet(classId) {
  if (SHIP_CLASSES[classId] && classId !== state.selected) commit({ ...state, selected: classId });
}

export function setPaint(classId, paint) {
  commit(withJet(classId, { paint: { ...paint } }));
}

export function buyPart(slot, partId) {
  const part = PARTS[slot]?.[partId];
  if (!part || state.owned[slot].includes(partId) || state.coins < part.price) return false;
  commit({ ...state, coins: state.coins - part.price, owned: { ...state.owned, [slot]: [...state.owned[slot], partId] } });
  return true;
}

export function equipPart(classId, slot, partId) {
  if (!state.owned[slot]?.includes(partId)) return false;
  commit(withJet(classId, { [slot]: partId }));
  return true;
}

export function buyUpgrade(classId, trackId) {
  const level = state.jets[classId]?.levels[trackId];
  const price = level === undefined ? null : upgradePrice(trackId, level);
  if (price === null || state.coins < price) return false;
  const next = withJet(classId, { levels: { ...state.jets[classId].levels, [trackId]: level + 1 } });
  commit({ ...next, coins: state.coins - price });
  return true;
}

export function earn(coins, kills = 0) {
  const t = state.totals;
  commit({ ...state, coins: state.coins + coins, totals: { ...t, kills: t.kills + kills, earned: t.earned + coins } });
}

export function countMatch(result = null) {
  const t = state.totals;
  commit({ ...state, totals: { ...t, matches: t.matches + 1, wins: t.wins + (result === 'win' ? 1 : 0) } });
}

export function resetProfile() {
  commit(fresh());
}
