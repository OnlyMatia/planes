export const BOMB = { wins: 7, half: 6, buy: 12, long: 20, shop: 12, time: 105, fuse: 40, plant: 3.2, defuse: 10, quick: 5, after: 6, reach: 17, squad: 5 };
export const CASH = { start: 800, late: 2400, most: 16000, out: 3250, bomb: 3500, planted: 800, act: 300, grenade: 300, knife: 1500 };
export const lossPay = (row) => 1400 + 500 * Math.min(4, Math.max(0, row));

export const SHOP = [
  { id: 'magnum', price: 700, group: 'Short range', slot: 1 },
  { id: 'smg', price: 1250, group: 'Short range', slot: 0 },
  { id: 'shotgun', price: 1050, group: 'Short range', slot: 0 },
  { id: 'rifle', price: 2700, group: 'Rifles', slot: 0 },
  { id: 'silent', price: 2900, group: 'Rifles', slot: 0 },
  { id: 'lmg', price: 3900, group: 'Rifles', slot: 0 },
  { id: 'hush', price: 1700, group: 'Snipers', slot: 0 },
  { id: 'sniper', price: 4750, group: 'Snipers', slot: 0 },
  { id: 'armor', price: 1000, name: 'Armor', tier: 'blue', group: 'Gear' },
  { id: 'defuser', price: 400, name: 'Defuse kit', tier: 'green', group: 'Gear', guard: true },
  { id: 'grenade', price: 300, name: 'Grenade', tier: 'gray', group: 'Gear' },
  { id: 'smoke', price: 300, name: 'Smoke', tier: 'gray', group: 'Gear' },
  { id: 'flash', price: 200, name: 'Flash', tier: 'gray', group: 'Gear' },
];
export const GROUPS = ['Short range', 'Rifles', 'Snipers', 'Gear'];
export const POCKET = { grenade: 1, smoke: 1, flash: 2 };
export const priceOf = (id) => SHOP.find((x) => x.id === id)?.price || 0;
export const isMain = (id) => SHOP.some((x) => x.id === id && x.slot === 0);

export function roundPay(task, team) {
  if (task.last < 0) return 0;
  if (task.last === team) return task.how === 'bomb' ? CASH.bomb : CASH.out;
  return lossPay(task.lost[team] - 1) + (task.set && team === task.side ? CASH.planted : 0);
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];

export function shopForBot(s, mates, guards, tight) {
  const take = (id) => {
    const price = priceOf(id);
    if (s.cash < price) return false;
    s.cash -= price;
    return true;
  };
  const armed = isMain(s.arm);
  if (!armed) {
    const scoped = mates.some((o) => o !== s && (o.arm === 'sniper' || o.arm === 'hush'));
    if (!scoped && s.cash >= 5900 && Math.random() < 0.45 && take('sniper')) s.arm = 'sniper';
    else if (s.cash >= 3700 && take(guards ? 'silent' : 'rifle')) s.arm = guards ? 'silent' : 'rifle';
    else if (tight && s.cash >= 2700 && take('rifle')) s.arm = 'rifle';
    else if (s.cash >= 2400 || (tight && s.cash >= 1050)) {
      const id = pick(['smg', 'smg', 'shotgun', ...(scoped ? [] : ['hush'])]);
      if (take(id)) s.arm = id;
    } else if (s.arm !== 'magnum' && s.cash >= 1700 && s.cash < 2400 && Math.random() < 0.35 && take('magnum')) s.arm = 'magnum';
  }
  const spare = isMain(s.arm) || tight;
  if (s.armor < 60 && (spare || s.cash === CASH.start) && s.cash >= 1000 && take('armor')) s.armor = 100;
  if (guards && !s.tool && s.cash >= (spare ? 400 : 1200) && Math.random() < 0.7 && take('defuser')) s.tool = true;
  if (spare || s.cash <= CASH.start) {
    for (const id of ['flash', 'smoke', 'grenade']) if (!s.pocket[id] && Math.random() < 0.55 && s.cash > (spare ? 0 : 500) && take(id)) s.pocket[id] = 1;
  }
}
