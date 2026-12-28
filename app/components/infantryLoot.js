import { field } from './infantry.js';
import { FINDS, GUNS, MOST, RADIOS, THROWS } from './infantryGuns.js';
import { battle } from './infantryMaps.js';
import { HEALS } from './infantryMeds.js';
import { nav } from './infantryNav.js';
import { ask } from './netState.js';

export const CHEST_SLOTS = 12;
export const BAG_SLOTS = 12;
export const POWER_TIME = 45;
export const isGun = (item) => !!item && !!GUNS[item.id];

export const GOODS = {
  ammo: { tier: 'gray', name: 'Ammo box', text: 'Fills up all your guns' },
  aid: { tier: 'gray', name: 'First aid kit', text: 'Heals you. Press H to use it' },
  grenade: { tier: 'gray', name: 'Grenade', text: 'Hold G to aim, let go to throw' },
  smoke: { tier: 'gray', name: 'Smoke grenade', text: 'Nobody can see through the smoke' },
  flash: { tier: 'gray', name: 'Flash grenade', text: 'Blinds everyone who looks at it. Look away!' },
  mine: { tier: 'green', name: 'Claymore mine', text: 'Blows up when an enemy walks in front of it. Works for one minute' },
  rockets: { tier: 'green', name: 'Rockets', text: 'For the rocket launcher' },
  armor: { tier: 'blue', name: 'Chestplate', text: '100 more health on top of yours' },
  power: { tier: 'purple', name: 'Strong bullets', text: `Hit harder for ${POWER_TIME} seconds` },
  revive: { tier: 'purple', name: 'Self revive', text: 'Get up by yourself when you are knocked down' },
  radio: { tier: 'gold', name: 'Air strike radio', text: 'Press E to call an air strike where you look' },
};

export const tierOf = (item) => (isGun(item) ? GUNS[item.id] : GOODS[item.id]).tier;

export const newGun = (id) => ({ id, mag: GUNS[id].mag, reserve: GUNS[id].reserve });
export const keyOf = (item) => (item ? `${item.id}${isGun(item) ? '' : item.n}` : '');
export const nameOfItem = (item) => (isGun(item) ? GUNS[item.id].name : GOODS[item.id].name);

export function cleanItem(item) {
  if (!item || typeof item !== 'object') return null;
  const whole = (x, top) => Math.max(0, Math.min(top, Math.round(Number(x)) || 0));
  if (Object.hasOwn(GUNS, item.id)) return item.id === 'pick' ? null : { id: item.id, mag: whole(item.mag, GUNS[item.id].mag), reserve: whole(item.reserve, GUNS[item.id].reserve * 2) };
  return Object.hasOwn(GOODS, item.id) && whole(item.n, 9) > 0 ? { id: item.id, n: whole(item.n, 9) } : null;
}

function dice(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ODDS = [
  { green: 50, blue: 32, purple: 14, gold: 4 },
  { green: 34, blue: 36, purple: 22, gold: 8 },
  { green: 18, blue: 36, purple: 32, gold: 14 },
];
const STOCK = { ammo: 10, aid: 11, grenade: 9, smoke: 9, flash: 9, mine: 8, rockets: 4, armor: 8, power: 3, revive: 5, radio: 3 };
const PILES = { aid: 2, grenade: 3, smoke: 2, flash: 2, mine: 2, rockets: 3 };

export function stockChests() {
  const r = dice(Math.floor(Math.abs(Number(battle.seed) || 1) * 7919) + 13);
  const whole = (a, b) => a + Math.floor(r() * (b - a + 1));
  const draw = (odds) => {
    const list = Object.entries(odds);
    let n = r() * list.reduce((sum, [, w]) => sum + w, 0);
    for (const [id, w] of list) {
      n -= w;
      if (n <= 0) return id;
    }
    return list[0][0];
  };
  const decks = {};
  const gunFor = (tier) => {
    if (!decks[tier]?.length) {
      decks[tier] = [...FINDS[tier]];
      for (let i = decks[tier].length - 1; i > 0; i--) {
        const k = whole(0, i);
        [decks[tier][i], decks[tier][k]] = [decks[tier][k], decks[tier][i]];
      }
    }
    return decks[tier].pop();
  };
  const { arena } = battle.map;
  const chests = [...nav.chests];
  const near = (c) => Math.min(Math.hypot(c.u - battle.home.u, c.v - battle.home.v), arena ? Math.hypot(c.u - battle.far.u, c.v - battle.far.v) : Infinity);
  chests.sort((a, b) => near(a) - near(b) || a.id - b.id);
  let pair = [];
  chests.forEach((c, i) => {
    let put = pair;
    if (!arena || i % 2 === 0) {
      const share = i / Math.max(1, chests.length - 1);
      const odds = ODDS[share < 0.34 ? 0 : share < 0.67 ? 1 : 2];
      put = [newGun(gunFor(i === 0 ? 'green' : draw(odds)))];
      if (r() < 0.4) put.push(newGun(gunFor(draw(ODDS[0]))));
      const stock = { ...STOCK };
      for (let k = whole(3, 5); k > 0; k--) {
        const id = draw(stock);
        delete stock[id];
        put.push({ id, n: whole(1, PILES[id] || 1) });
      }
      pair = put.map((x) => ({ ...x }));
    }
    c.items = Array(CHEST_SLOTS).fill(null);
    for (const item of put) {
      let at = whole(0, CHEST_SLOTS - 1);
      while (c.items[at]) at = (at + 1) % CHEST_SLOTS;
      c.items[at] = item;
    }
    c.seen = false;
    c.looted = false;
  });
}

export function emptied(chest) {
  chest.looted = chest.items.every((x) => !x);
}

export function topUp(kit, share = 1) {
  for (const item of [...kit.slots, ...kit.bag]) {
    if (!isGun(item) || GUNS[item.id].melee) continue;
    const gun = GUNS[item.id];
    item.reserve = Math.max(item.reserve, Math.min(Math.round(gun.reserve * 1.6), Math.round(item.reserve + gun.reserve * share)));
  }
}

export function roomFor(item, me, kit) {
  const { id, n } = item;
  if (id === 'aid') return Math.max(0, Math.min(n, HEALS - kit.heals));
  if (THROWS.includes(id)) return Math.max(0, Math.min(n, MOST - kit.throws[id]));
  if (id === 'rockets') {
    const launcher = [...kit.slots, ...kit.bag].find((x) => x?.id === 'launcher');
    return launcher ? Math.max(0, Math.min(n, 9 - launcher.reserve)) : 0;
  }
  if (id === 'armor') return me.armor < 99 ? n : 0;
  if (id === 'revive') return kit.revives ? 0 : 1;
  if (id === 'radio') return Math.max(0, Math.min(n, RADIOS - kit.radios));
  return n;
}

export function useGood(id, n, me, kit) {
  if (id === 'aid') kit.heals = Math.min(HEALS, kit.heals + n);
  else if (THROWS.includes(id)) kit.throws[id] = Math.min(MOST, kit.throws[id] + n);
  else if (id === 'ammo') topUp(kit);
  else if (id === 'rockets') [...kit.slots, ...kit.bag].find((x) => x?.id === 'launcher').reserve += n;
  else if (id === 'revive') kit.revives = 1;
  else if (id === 'armor') {
    me.armor = 100;
    ask('armor');
  } else if (id === 'power') {
    kit.powerUntil = Math.max(field.time, kit.powerUntil) + POWER_TIME;
    field.powerUntil = kit.powerUntil;
  } else kit.radios = Math.min(RADIOS, kit.radios + n);
}
