import { field } from './infantry.js';
import { resetBodies } from './infantryBodies.js';
import { resetFire } from './infantryFire.js';
import { resetGear } from './infantryGear.js';
import { nav, resetNav } from './infantryNav.js';
import { resetNature } from './infantryNature.js';
import { resetTags } from './infantryTags.js';
import { tell } from './netState.js';
import { resetDoors } from './yardDoors.js';

export function renewField() {
  resetNav();
  resetNature();
  resetFire();
  resetBodies();
  resetGear();
  resetTags();
  resetDoors();
  field.drops.length = 0;
  field.shells.length = 0;
  field.rockets.length = 0;
  nav.renewed = (nav.renewed || 0) + 1;
  tell('renew');
}
