import { game } from './game.js';
import { MAX_LEVEL } from './loadout.js';
import { getProfile } from './profile.js';

export function threatLevel() {
  const profile = getProfile();
  const jet = profile.jets[game.playerClass] || profile.jets[profile.selected];
  if (!jet || !jet.levels) return 0;
  let sum = 0;
  let count = 0;
  for (const key in jet.levels) {
    sum += jet.levels[key];
    count += 1;
  }
  return count ? Math.min(1, Math.max(0, sum / (count * MAX_LEVEL))) : 0;
}
