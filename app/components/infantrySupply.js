import { clearSpot, field, notice, rand, sectorNow } from './infantry.js';
import { FINDS } from './infantryGuns.js';
import { newGun } from './infantryLoot.js';
import { battle } from './infantryMaps.js';
import { addExtra, groundAt, openSpot } from './infantryNav.js';
import { cm, follows, tell } from './netState.js';
import { playPop } from './sfxInfantry.js';

export const FALL = { high: 95, sink: 5.6, plane: 46, over: 9 };
const FIRST = 65;
const STAY = 100;
const FROM = 100000;
const HALF = 0.62;
const MODES = new Set(['attack', 'defend', 'raid', 'survive', 'hunt', 'ctf']);
export const supply = { list: [], next: 1, at: 0 };
const spot = { u: 0, v: 0 };

export function resetSupply() {
  supply.list.length = 0;
  supply.next = 1;
  supply.at = FIRST + rand(0, 25);
}

const pick = (list) => list[Math.floor(rand(0, list.length - 0.001))];

export function addSupply(id, u, v, y, at, items) {
  const land = at + FALL.high / FALL.sink;
  if (land + STAY < field.time || supply.list.some((c) => c.id === id)) return;
  supply.list.push({ id, type: 'supply', name: 'Supply crate', u, v, y, at, land, until: land + STAY, way: (id % 7) * 0.9, items, landed: false, looted: false, looted0: 0, solid: null });
}

function send() {
  const goal = battle.map.arena ? { u: 0, v: 0, radius: 26 } : sectorNow();
  const a = rand(0, 6.28);
  const far = goal.radius * rand(0.9, 1.7);
  clearSpot(goal.u + Math.sin(a) * far, goal.v + Math.cos(a) * far, 5, spot);
  openSpot(spot.u, spot.v, spot);
  const id = -(FROM + supply.next++);
  const items = [newGun(pick(FINDS.gold)), newGun(pick(FINDS.purple)), { id: 'armor', n: 1 }, { id: 'radio', n: 1 }, { id: 'revive', n: 1 }, { id: 'ammo', n: 1 }];
  const y = groundAt(spot.u, spot.v);
  addSupply(id, spot.u, spot.v, y, field.time, items);
  tell('supply', id, cm(spot.u), cm(spot.v), cm(y), cm(field.time), items);
  notice('Supply drop! Gold guns are coming down', 'Supply drop! Gold guns are coming down');
}

export const heightNow = (c) => Math.max(0, (c.land - field.time) * FALL.sink);
export const ready = () => supply.list.filter((c) => c.landed && !c.looted);

export function updateSupply() {
  const t = field.time;
  if (!follows() && MODES.has(battle.mission.id) && !field.over && t > supply.at) {
    supply.at = t + rand(105, 150);
    send();
  }
  for (let i = supply.list.length - 1; i >= 0; i--) {
    const c = supply.list[i];
    if (!c.landed && t >= c.land) {
      c.landed = true;
      c.solid = { u: c.u, v: c.v, r: 0, c: 1, s: 0, hw: HALF, hd: HALF, h: 1, type: 'crates', extra: true };
      addExtra(c.solid);
      playPop({ u: c.u, y: c.y, v: c.v });
    }
    if (c.looted && !c.looted0) c.looted0 = t;
    if (t < c.until && !(c.looted0 && t > c.looted0 + 12)) continue;
    if (c.opening) continue;
    if (c.solid) c.solid.gone = true;
    supply.list.splice(i, 1);
  }
}

