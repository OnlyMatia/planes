import { field } from './infantry.js';
import { GUNS } from './infantryGuns.js';
import { containerOf } from './infantryBodies.js';
import { emptied, isGun, keyOf, nameOfItem, roomFor, useGood } from './infantryLoot.js';
import { fixHands, kit } from './infantryPlayer.js';
import { ask, net } from './netState.js';
import { playChest, playEmpty, playPickup } from './sfxInfantry.js';

export const bag = { open: false, chest: null, version: 0, note: '', pending: null, pointer: null };
const watchers = new Set();

export function watchBag(fn) {
  watchers.add(fn);
  return () => watchers.delete(fn);
}

export function touchBag() {
  bag.version += 1;
  for (const fn of watchers) fn();
}

export function openBag(chest = null) {
  bag.open = true;
  bag.chest = chest;
  bag.pending = null;
  bag.note = '';
  kit.reload = 0;
  if (chest) {
    chest.opening = true;
    chest.seen = true;
    playChest();
  }
  touchBag();
}

export function closeBag() {
  if (!bag.open) return;
  if (bag.chest) bag.chest.opening = false;
  bag.open = false;
  bag.chest = null;
  bag.pending = null;
  touchBag();
}

function say(text) {
  bag.note = text;
  playEmpty();
  touchBag();
}

function trade(slot, give, done) {
  const { chest } = bag;
  if (net.role === 'client') {
    if (bag.pending && performance.now() - bag.pending.at < 1500) return;
    bag.pending = { chest, slot, done, at: performance.now() };
    ask('trade', chest.id, slot, keyOf(chest.items[slot]), give);
    return;
  }
  const took = chest.items[slot];
  chest.items[slot] = give;
  emptied(chest);
  done(took);
  playPickup();
  touchBag();
}

export function swapWith(chest, give, done) {
  if (net.role === 'client') {
    if (bag.pending && performance.now() - bag.pending.at < 1500) return;
    bag.pending = { chest, slot: 0, done, at: performance.now() };
    ask('trade', chest.id, 0, keyOf(chest.items[0]), give);
    return;
  }
  const took = chest.items[0];
  chest.items[0] = give;
  emptied(chest);
  done(took);
  playPickup();
}

export function chestChanged(id, slot, item, by) {
  const chest = containerOf(id);
  if (!chest) return;
  const took = chest.items[slot];
  chest.items[slot] = item;
  chest.seen = true;
  emptied(chest);
  const { pending } = bag;
  if (pending?.chest === chest && pending.slot === slot) {
    bag.pending = null;
    if (by === field.me.id) {
      pending.done(took);
      playPickup();
    } else bag.note = 'Someone was faster';
  }
  touchBag();
}

const own = { slots: () => kit.slots, bag: () => kit.bag };
const free = (list) => list.findIndex((x) => !x);

function takeOut(i, to) {
  const item = bag.chest.items[i];
  if (!isGun(item)) {
    const n = roomFor(item, field.me, kit);
    if (n <= 0) {
      say(item.id === 'rockets' && !kit.slots.concat(kit.bag).some((x) => x?.id === 'launcher') ? 'You need the rocket launcher' : `You have enough: ${nameOfItem(item).toLowerCase()}`);
      return;
    }
    trade(i, item.n > n ? { id: item.id, n: item.n - n } : null, () => {
      useGood(item.id, n, field.me, kit);
      bag.note = `${nameOfItem(item)}${n > 1 ? ` ×${n}` : ''}`;
    });
    return;
  }
  const twin = to ? null : kit.slots.concat(kit.bag).find((x) => x?.id === item.id);
  if (twin) {
    trade(i, null, (took) => {
      twin.reserve = Math.min(GUNS[twin.id].reserve * 2, twin.reserve + took.mag + took.reserve);
      bag.note = `More ammo for the ${GUNS[twin.id].name.toLowerCase()}`;
    });
    return;
  }
  let list = to ? own[to.where]() : kit.slots;
  let at = to && list[to.i]?.id !== 'pick' ? to.i : free(list);
  if (at < 0) {
    list = kit.bag;
    at = free(list);
  }
  if (at < 0) {
    say('Your bag is full. Drag a gun into the chest first');
    return;
  }
  trade(i, list[at], (took) => {
    list[at] = took;
    bag.note = GUNS[took.id].text || GUNS[took.id].name;
    fixHands();
  });
}

function putIn(from, to) {
  const list = own[from.where]();
  const { items } = bag.chest;
  if (list[from.i].id === 'pick') {
    say('You always keep the pickaxe');
    return;
  }
  const at = to && (!items[to.i] || isGun(items[to.i])) ? to.i : free(items);
  if (at < 0) {
    say('The chest is full');
    return;
  }
  trade(at, list[from.i], (took) => {
    list[from.i] = took;
    bag.note = '';
    fixHands();
  });
}

export function moveItem(from, to = null) {
  const item = from.where === 'chest' ? bag.chest?.items[from.i] : own[from.where]()[from.i];
  if (!item || (to && to.where === from.where && to.i === from.i)) return;
  if (from.where === 'chest') {
    if (to?.where !== 'chest') takeOut(from.i, to);
    return;
  }
  if (to?.where === 'chest' || (!to && bag.chest)) {
    putIn(from, to);
    return;
  }
  const list = own[from.where]();
  const other = to ? own[to.where]() : from.where === 'slots' ? kit.bag : kit.slots;
  const at = to ? to.i : free(other);
  if (at < 0) {
    say('There is no free place');
    return;
  }
  [list[from.i], other[at]] = [other[at], list[from.i]];
  bag.note = '';
  fixHands();
  playPickup();
  touchBag();
}
