import { BOMB, CASH } from './bombTask.js';
import { game } from './game.js';
import { field } from './infantry.js';
import { GUNS, MOST, START_SLOTS } from './infantryGuns.js';
import { newGun } from './infantryLoot.js';
import { ask, net } from './netState.js';
import { playEmpty, playPickup } from './sfxInfantry.js';

export const SHOP = [
  { id: 'smg', price: 1200 },
  { id: 'shotgun', price: 1400 },
  { id: 'scout', price: 2000 },
  { id: 'silent', price: 2600 },
  { id: 'lmg', price: 3000 },
  { id: 'sniper', price: 4300 },
  { id: 'armor', price: 700, name: 'Armor', tier: 'blue' },
  { id: 'grenade', price: 500, name: 'Grenades', tier: 'gray' },
];
export const nameOfGood = (x) => x.name || GUNS[x.id].short;
export const tierOfGood = (x) => x.tier || GUNS[x.id].tier;

export const wallet = { cash: CASH.start, kills: 0, round: -1, fell: false, set: false };

const earn = (n) => {
  wallet.cash = Math.min(CASH.most, wallet.cash + n);
};

export function emptyWallet() {
  Object.assign(wallet, { cash: CASH.start, kills: 0, round: -1, fell: false, set: false });
}

export function countCash(me) {
  if (game.kills > wallet.kills) earn((game.kills - wallet.kills) * CASH.down);
  wallet.kills = game.kills;
  if (!me.alive) wallet.fell = true;
}

export function newRound(kit) {
  const { task } = field;
  const first = wallet.round < 0;
  if (!first && task.last >= 0) earn(task.last === 0 ? CASH.win : CASH.lose);
  wallet.round = task.round;
  if (first || wallet.fell || task.round === BOMB.half + 1) {
    if (task.round === BOMB.half + 1) wallet.cash = Math.max(CASH.start, Math.round(wallet.cash * 0.5));
    kit.slots = START_SLOTS.map((id) => (id ? newGun(id) : null));
    kit.bag.fill(null);
    Object.assign(kit.throws, { grenade: 1, smoke: 0, flash: 0, mine: 0 });
    Object.assign(kit, { at: 0, last: 1, heals: 0, radios: 0, revives: 0 });
  }
  wallet.fell = false;
}

export function reasonNot(kit, x) {
  if (x.id === 'armor') return field.me.armor >= 100 ? 'You have it' : '';
  if (x.id === 'grenade') return Math.min(kit.throws.grenade, kit.throws.smoke, kit.throws.flash) >= MOST ? 'Full' : '';
  if (kit.slots.some((s) => s?.id === x.id)) return 'You have it';
  return kit.slots.indexOf(null) < 0 ? 'No room' : '';
}

export function buy(kit, i) {
  const x = SHOP[i];
  if (!x || !field.me.alive) return -1;
  if (wallet.cash < x.price || reasonNot(kit, x)) {
    playEmpty();
    return -1;
  }
  wallet.cash -= x.price;
  playPickup();
  if (x.id === 'armor') {
    field.me.armor = 100;
    if (net.role === 'client') ask('armor');
    return -1;
  }
  if (x.id === 'grenade') {
    for (const id of ['grenade', 'smoke', 'flash']) kit.throws[id] = Math.min(MOST, kit.throws[id] + 1);
    return -1;
  }
  const at = kit.slots.indexOf(null);
  kit.slots[at] = newGun(x.id);
  return at;
}
