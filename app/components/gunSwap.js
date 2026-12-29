import { isMain } from './bombRules.js';
import { swapWith } from './footBag.js';
import { kit, takeSlot } from './infantryPlayer.js';
import { wallet } from './roundShop.js';

export function grabGun(chest) {
  const item = chest.items[0];
  if (!item) return;
  const at = isMain(item.id) ? 0 : 1;
  const mine = kit.slots[at];
  swapWith(chest, at === 0 || mine?.id === 'magnum' ? mine : null, (took) => {
    kit.slots[at] = took;
    if (at === 0) wallet.main = null;
    else wallet.side = null;
    if (kit.at === at) kit.at = 2;
    takeSlot(at);
  });
}
