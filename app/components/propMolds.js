import { PROPS } from './infantryLayout.js';
import { stuffOf } from './infantryNature.js';
import { Carving } from './propCarve.js';

const CARVED = {
  house: [2.4, 1.6], tallhouse: [2.4, 1.6], flats: [2.75, 1.6], shop: [2.4, 1.6], barn: [2.25, 1.6], cabin: [1.7, 1.3], ruin: [2.3, 1.2], halfruin: [2.4, 1.6], warehouse: [2.5, 1.7], tower: [2.6, 1.9],
  hangar: [2.6, 1.7], tunnel: [2.1, 1.6], brokenwall: [1, 0.7], pillbox: [1.6, 1.25], dugout: [2.2, 1.3], watchtower: [2.5, 1.5], antenna: [1.4, 2.6], sandbags: [0.85, 0.56], crates: [0.9, 0.7], barricade: [1.1, 0.75], abatis: [1.2, 1.2], kiosk: [1.4, 1.3], fence: [1, 1.2], container: [1.6, 1.35],
};

export function createMolds(shapes) {
  const molds = {};
  for (const [type, geometry] of Object.entries(shapes)) {
    const plan = CARVED[type];
    if (!plan) continue;
    const { panes = [], storeys = null } = PROPS[type];
    let made = null;
    molds[type] = {
      panes: panes.length > 0,
      ready: () => !!made,
      get() {
        made ??= new Carving(geometry, { stuff: stuffOf(type), panes, storeys, cell: plan[0], tall: plan[1] });
        return made;
      },
      dispose: () => made?.geometry.dispose(),
    };
  }
  return molds;
}

export function giveMold(p, mold) {
  p.mold = mold;
  Object.defineProperty(p, 'carving', { configurable: true, get: () => mold.get() });
}
