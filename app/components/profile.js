import { CLASS_ORDER, CORE_ORDER, DEFAULT_CLASS, SHIP_CLASSES } from './classes.js';
import { defaultJet, FALLBACK, isUnlocked, levelsCost, MAX_LEVEL, PARTS, PATTERNS } from './loadout.js';

const KEY = 'storm-wings-profile-1';
export const START_COINS = 1e14;
const GRANT = 2;
const SLOT_IDS = ['gun', 'missile', 'aux', 'plating'];
export const BUILD_NAMES = ['A', 'B', 'C'];
export const TRAIL_IDS = ['off', 'orange', 'blue', 'custom'];
export const TRAIL_COLORS = { orange: '#ff6a00', blue: '#18a4ff' };

function fresh() {
  return {
    coins: START_COINS,
    grant: GRANT,
    selected: DEFAULT_CLASS,
    flown: DEFAULT_CLASS,
    hangar: [...CORE_ORDER],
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
const levelOf = (v) => (isCount(v) ? Math.min(MAX_LEVEL, Math.floor(v)) : 0);

function cleanLevels(from, limit) {
  const out = {};
  for (const key of Object.keys(limit)) out[key] = Math.min(limit[key], levelOf(from?.[key]));
  return out;
}

function cleanBuild(from, jet, owned) {
  if (!from || typeof from !== 'object') return null;
  const build = { levels: cleanLevels(from.levels, jet.bought) };
  for (const slot of SLOT_IDS) {
    const id = from[slot];
    build[slot] = owned[slot].includes(id) && isUnlocked(PARTS[slot][id], jet.bought) ? id : FALLBACK[slot];
  }
  return build;
}

function cleanJet(from, jet, owned) {
  for (const key of Object.keys(jet.bought)) jet.bought[key] = Math.max(levelOf(from.bought?.[key]), from.bought ? 0 : levelOf(from.levels?.[key]));
  Object.assign(jet, cleanBuild(from, jet, owned));
  if (isColor(from.paint?.primary)) jet.paint.primary = from.paint.primary;
  if (isColor(from.paint?.secondary)) jet.paint.secondary = from.paint.secondary;
  if (PATTERNS.some((p) => p.id === from.paint?.pattern)) jet.paint.pattern = from.paint.pattern;
  if (TRAIL_IDS.includes(from.trail?.id)) jet.trail = { id: from.trail.id, color: isColor(from.trail.color) ? from.trail.color : jet.trail.color };
  if (Array.isArray(from.builds)) jet.builds = BUILD_NAMES.map((_, i) => cleanBuild(from.builds[i], jet, owned));
  if (BUILD_NAMES[from.build]) jet.build = from.build;
  if (Number.isInteger(from.look) && from.look >= 0 && from.look <= 3) jet.look = from.look;
}

function clean(saved) {
  const base = fresh();
  if (!saved || typeof saved !== 'object') return base;
  if (isCount(saved.coins)) base.coins = Math.floor(saved.coins);
  if (saved.grant !== GRANT) base.coins = Math.max(base.coins, START_COINS);
  for (const id of Array.isArray(saved.hangar) ? saved.hangar : []) if (SHIP_CLASSES[id] && !base.hangar.includes(id)) base.hangar.push(id);
  if (base.hangar.includes(saved.selected)) base.selected = saved.selected;
  else if (base.hangar.includes(saved.flown)) base.selected = saved.flown;
  base.flown = base.selected;
  for (const slot of SLOT_IDS) {
    const list = Array.isArray(saved.owned?.[slot]) ? saved.owned[slot] : [];
    base.owned[slot] = [...new Set([...base.owned[slot], ...list.filter((id) => typeof id === 'string' && Object.hasOwn(PARTS[slot], id))])];
  }
  for (const id of CLASS_ORDER) if (saved.jets?.[id]) cleanJet(saved.jets[id], base.jets[id], base.owned);
  for (const key of Object.keys(base.totals)) if (isCount(saved.totals?.[key])) base.totals[key] = saved.totals[key];
  return base;
}

function store() {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  } catch {}
}

function commit(next, save = true) {
  state = next;
  if (save) store();
  listeners.forEach((fn) => fn());
}

function withJet(classId, patch) {
  return { ...state, jets: { ...state.jets, [classId]: { ...state.jets[classId], ...patch } } };
}

const owns = (classId) => state.hangar.includes(classId);

export function loadProfile() {
  let saved = null;
  try {
    saved = JSON.parse(window.localStorage.getItem(KEY) || 'null');
  } catch {}
  commit(clean(saved), !!saved && saved.grant !== GRANT);
}

export function getProfile() {
  return state;
}

export function onProfile(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function selectJet(classId) {
  if (!SHIP_CLASSES[classId] || classId === state.selected) return;
  const flown = owns(classId) ? classId : state.flown;
  commit({ ...state, selected: classId, flown }, flown !== state.flown);
}

export function settleJet() {
  if (!owns(state.selected)) commit({ ...state, selected: state.flown }, false);
}

export function buyJet(classId) {
  const cls = SHIP_CLASSES[classId];
  if (!cls || owns(classId) || state.coins < (cls.price || 0)) return false;
  commit({ ...state, coins: state.coins - (cls.price || 0), hangar: [...state.hangar, classId], selected: classId, flown: classId });
  return true;
}

export function setPaint(classId, paint) {
  commit(withJet(classId, { paint: { ...paint } }));
}

export function setLook(classId, look) {
  if (!Number.isInteger(look) || look < 0 || look > 3) return;
  commit(withJet(classId, { look }));
}

export function setTrail(classId, trail) {
  if (!TRAIL_IDS.includes(trail?.id)) return;
  commit(withJet(classId, { trail: { id: trail.id, color: isColor(trail.color) ? trail.color : TRAIL_COLORS.orange } }));
}

export function trailColor(trail) {
  if (!trail || trail.id === 'off') return null;
  return TRAIL_COLORS[trail.id] || trail.color;
}

export function buyPart(slot, partId, classId = state.selected) {
  const part = PARTS[slot]?.[partId];
  if (!part || !isUnlocked(part, state.jets[classId]?.bought) || state.owned[slot].includes(partId) || state.coins < part.price) return false;
  commit({ ...state, coins: state.coins - part.price, owned: { ...state.owned, [slot]: [...state.owned[slot], partId] } });
  return true;
}

export function equipPart(classId, slot, partId) {
  if (!owns(classId) || !state.owned[slot]?.includes(partId) || !isUnlocked(PARTS[slot][partId], state.jets[classId]?.bought)) return false;
  commit(withJet(classId, { [slot]: partId }));
  return true;
}

export function buyLevels(classId, trackId, target) {
  const jet = state.jets[classId];
  const have = jet?.bought[trackId];
  if (have === undefined || !owns(classId) || target <= have || target > MAX_LEVEL) return false;
  const price = levelsCost(trackId, have, target);
  if (state.coins < price) return false;
  const next = withJet(classId, { levels: { ...jet.levels, [trackId]: target }, bought: { ...jet.bought, [trackId]: target } });
  commit({ ...next, coins: state.coins - price });
  return true;
}

export function maxOut(classId) {
  const jet = state.jets[classId];
  if (!jet || !owns(classId)) return false;
  const ids = Object.keys(jet.bought);
  const price = ids.reduce((sum, id) => sum + levelsCost(id, jet.bought[id], MAX_LEVEL), 0);
  if (state.coins < price) return false;
  const top = Object.fromEntries(ids.map((id) => [id, MAX_LEVEL]));
  const next = withJet(classId, { levels: { ...top }, bought: { ...top } });
  commit({ ...next, coins: state.coins - price });
  return true;
}

export function equipLevel(classId, trackId, level) {
  const jet = state.jets[classId];
  if (!jet || jet.bought[trackId] === undefined || !Number.isInteger(level)) return false;
  const next = Math.max(0, Math.min(jet.bought[trackId], level));
  if (next === jet.levels[trackId]) return false;
  commit(withJet(classId, { levels: { ...jet.levels, [trackId]: next } }));
  return true;
}

const snapshot = (jet) => ({ gun: jet.gun, missile: jet.missile, aux: jet.aux, plating: jet.plating, levels: { ...jet.levels } });

export function switchBuild(classId, index) {
  const jet = state.jets[classId];
  if (!jet || !BUILD_NAMES[index] || index === jet.build) return false;
  const builds = jet.builds.map((b, i) => (i === jet.build ? snapshot(jet) : b));
  const target = builds[index] || snapshot(jet);
  commit(withJet(classId, { ...target, levels: { ...target.levels }, builds, build: index }));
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
