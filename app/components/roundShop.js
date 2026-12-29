import { BOMB, CASH, isMain, POCKET, roundPay, SHOP } from './bombRules.js';
import { field } from './infantry.js';
import { GUNS, KNIVES } from './infantryGuns.js';
import { newGun } from './infantryLoot.js';
import { ask, net } from './netState.js';
import { settings, updateSettings } from './settings.js';
import { playEmpty, playPickup } from './sfxInfantry.js';

export { SHOP };
const key = (code) => ({ code, name: code.at(-1) });
export const KEYS = [...'1234567890'].map((n) => key(`Digit${n}`)).concat(['KeyG', 'KeyH', 'KeyJ'].map(key));
export const nameOfGood = (x) => x.name || GUNS[x.id].name;
export const tierOfGood = (x) => x.tier || GUNS[x.id].tier;
export const wallet = { cash: CASH.start, round: -1, fell: false, tool: false, main: null, side: null, closed: false };

const earn = (n) => {
  wallet.cash = Math.min(CASH.most, wallet.cash + n);
};
export const knifeNow = () => (KNIVES.includes(settings.knife) ? settings.knife : KNIVES[0]);

export function emptyWallet() {
  Object.assign(wallet, { cash: CASH.start, round: -1, fell: false, tool: false, main: null, side: null, closed: false });
}

export function payFor(how) {
  const gun = GUNS[how];
  const n = gun?.knife ? CASH.knife : gun?.pay || CASH.grenade;
  earn(n);
  return n;
}

export const payAct = () => earn(CASH.act);

const bare = () => [null, newGun('pistol'), newGun(knifeNow())];

export function newRound(kit) {
  const { task } = field;
  const first = wallet.round < 0;
  const swap = task.round === BOMB.half + 1;
  if (!first && !swap) earn(roundPay(task, 0));
  if (swap) wallet.cash = CASH.start;
  else if (first) wallet.cash = task.round > 2 ? CASH.late : CASH.start;
  wallet.round = task.round;
  if (first || swap || wallet.fell) {
    kit.slots = bare();
    kit.bag.fill(null);
    Object.assign(kit.throws, { grenade: 0, smoke: 0, flash: 0, mine: 0 });
    Object.assign(kit, { at: 1, last: 2, heals: 0, radios: 0, revives: 0 });
    wallet.tool = false;
    field.me.armor = 0;
  }
  Object.assign(wallet, { fell: false, main: null, side: null, closed: false });
}

export function setKnife(kit, id) {
  updateSettings({ knife: id });
  const at = kit.slots.findIndex((x) => GUNS[x?.id]?.knife);
  if (at >= 0) kit.slots[at] = newGun(id);
  playPickup();
  return at;
}

export const canShop = () => {
  const { task, me } = field;
  if (!task?.squads || task.round <= 0 || !me.alive || field.over) return false;
  if (task.phase === 'buy') return true;
  const home = task.homeOf(me);
  return task.phase === 'live' && field.time < task.shopEnds && Math.hypot(me.u - home.u, me.v - home.v) < 16;
};

export function reasonNot(kit, x) {
  if (x.guard && field.attacker === 0) return 'Defenders';
  if (x.id === 'armor') return field.me.armor >= 100 ? 'You have it' : '';
  if (x.id === 'defuser') return wallet.tool ? 'You have it' : '';
  if (POCKET[x.id]) return kit.throws[x.id] >= POCKET[x.id] ? 'Full' : '';
  return kit.slots[x.slot]?.id === x.id ? 'You have it' : '';
}

const back = (x) => {
  const had = x.slot === 0 ? wallet.main : wallet.side;
  return had ? had.price : 0;
};

export const costOf = (x) => (x.slot === undefined ? x.price : Math.max(0, x.price - back(x)));

export function buy(kit, i) {
  const x = SHOP[i];
  if (!x || !canShop()) return -1;
  if (wallet.cash + (x.slot === undefined ? 0 : back(x)) < x.price || reasonNot(kit, x)) {
    playEmpty();
    return -1;
  }
  if (x.slot !== undefined) wallet.cash += back(x);
  wallet.cash -= x.price;
  playPickup();
  if (x.id === 'armor') {
    field.me.armor = 100;
    if (net.role === 'client') ask('armor');
    return -1;
  }
  if (x.id === 'defuser') {
    wallet.tool = true;
    if (net.role === 'client') ask('tool');
    return -1;
  }
  if (POCKET[x.id]) {
    kit.throws[x.id] += 1;
    return -1;
  }
  kit.slots[x.slot] = newGun(x.id);
  if (x.slot === 0) wallet.main = x;
  else wallet.side = x;
  return x.slot;
}

export const mainOf = (kit) => (isMain(kit.slots[0]?.id) ? kit.slots[0] : null);
