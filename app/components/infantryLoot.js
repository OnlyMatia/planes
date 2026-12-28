import { field } from './infantry.js';
import { FINDS, GRENADES, GUNS } from './infantryGuns.js';
import { battle } from './infantryMaps.js';
import { HEALS } from './infantryMeds.js';
import { nav } from './infantryNav.js';
import { ask } from './netState.js';

export const CHEST_SLOTS = 12;
export const BAG_SLOTS = 12;
export const POWER_TIME = 45;

export const GOODS = {
  ammo: { name: 'Ammo box', text: 'Fills up all your guns' },
  aid: { name: 'First aid kit', text: 'Heals you. Press H to use it' },
  grenade: { name: 'Grenade', text: 'Hold G to aim, let go to throw' },
  rockets: { name: 'Rockets', text: 'For the rocket launcher' },
  armor: { name: 'Armor vest', text: 'Stops most of the damage' },
  power: { name: 'Strong bullets', text: `Hit harder for ${POWER_TIME} seconds` },
  radio: { name: 'Air strike radio', text: 'Your air strike is ready again' },
};

export const isGun = (item) => !!item && !!GUNS[item.id];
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

export function stockChests() {
  const r = dice(Math.floor(Math.abs(Number(battle.seed) || 1) * 7919) + 13);
  const whole = (a, b) => a + Math.floor(r() * (b - a + 1));
  const later = FINDS.slice(2);
  for (let i = later.length - 1; i > 0; i--) {
    const k = Math.floor(r() * (i + 1));
    [later[i], later[k]] = [later[k], later[i]];
  }
  const guns = [...FINDS.slice(0, 2), ...later];
  const chests = [...nav.chests];
  const near = (c) => Math.min(Math.hypot(c.u - battle.home.u, c.v - battle.home.v), battle.map.arena ? Math.hypot(c.u - battle.far.u, c.v - battle.far.v) : Infinity);
  chests.sort((a, b) => near(a) - near(b) || a.id - b.id);
  chests.forEach((c, i) => {
    const put = [{ ...newGun(guns[battle.map.arena ? Math.floor(i / 2) % guns.length : i % guns.length]) }];
    if (r() < 0.4) put.push(newGun(guns[whole(0, guns.length - 1)]));
    const goods = [['ammo', 1], ['aid', whole(1, 2)], ['grenade', whole(1, 3)], ['rockets', whole(1, 3)], ['armor', 1], ['power', 1], ['radio', 1]];
    for (let k = whole(2, 4); k > 0; k--) {
      const [[id, n]] = goods.splice(Math.floor(r() * goods.length), 1);
      put.push({ id, n });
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
  if (id === 'grenade') return Math.max(0, Math.min(n, GRENADES - kit.grenades));
  if (id === 'rockets') {
    const launcher = [...kit.slots, ...kit.bag].find((x) => x?.id === 'launcher');
    return launcher ? Math.max(0, Math.min(n, 9 - launcher.reserve)) : 0;
  }
  if (id === 'armor') return me.armor < 99 ? n : 0;
  if (id === 'radio') return field.strike.at < 0 && field.strike.readyAt > field.time ? n : 0;
  return n;
}

export function useGood(id, n, me, kit) {
  if (id === 'aid') kit.heals = Math.min(HEALS, kit.heals + n);
  else if (id === 'grenade') kit.grenades = Math.min(GRENADES, kit.grenades + n);
  else if (id === 'ammo') topUp(kit);
  else if (id === 'rockets') [...kit.slots, ...kit.bag].find((x) => x?.id === 'launcher').reserve += n;
  else if (id === 'armor') {
    me.armor = 100;
    ask('armor');
  } else if (id === 'power') {
    kit.powerUntil = Math.max(field.time, kit.powerUntil) + POWER_TIME;
    field.powerUntil = kit.powerUntil;
  } else field.strike.readyAt = field.time;
}
