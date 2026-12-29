import { tuneGuns } from './infantryGuns.js';
import { setSite } from './infantrySite.js';
import { ROOMS } from './settings.js';
import { setYard, YARD_IDS, YARDS } from './yardPlan.js';

export const FIELD = { u0: -170, u1: 170, v0: -330, v1: 330 };
export const WOODS = { u: 214, v: 374 };

const forest = (id, name, site, zones, bend) => ({ id, name, type: 'forest', site, home: { u: 4, v: 292 }, far: { u: -20, v: -308 }, bend, zones });

export const MAPS = {
  ridge: forest(
    'ridge',
    'Green ridge',
    { x: 35000, z: 1600, heading: 0.495, y: 450 },
    [
      { id: 'lookout', name: 'Lookout post', u: -38, v: 172, radius: 25, kit: 'lookout' },
      { id: 'logging', name: 'Logging camp', u: 56, v: 62, radius: 28, kit: 'logging' },
      { id: 'supply', name: 'Supply camp', u: -58, v: -36, radius: 28, kit: 'supply' },
      { id: 'radio', name: 'Radio station', u: 52, v: -142, radius: 28, kit: 'radio' },
      { id: 'bunker', name: 'Forest bunker', u: -20, v: -252, radius: 29, kit: 'bunker' },
    ],
    [18, -20, 22, -18, 16, 8],
  ),
  pines: forest(
    'pines',
    'Pine slope',
    { x: 39200, z: 40600, heading: 0.524, y: 430 },
    [
      { id: 'cabins', name: 'Hunter cabins', u: 46, v: 178, radius: 26, kit: 'logging' },
      { id: 'pit', name: 'Rifle pit', u: -52, v: 78, radius: 27, kit: 'pit' },
      { id: 'relay', name: 'Relay station', u: 34, v: -20, radius: 28, kit: 'radio' },
      { id: 'depot', name: 'Fuel depot', u: -46, v: -130, radius: 28, kit: 'supply' },
      { id: 'summit', name: 'Summit bunker', u: 24, v: -248, radius: 29, kit: 'bunker' },
    ],
    [-16, 20, -18, 20, -14, 6],
  ),
  trenches: {
    id: 'trenches',
    name: 'Trench line',
    type: 'trench',
    site: { x: 38800, z: 2800, heading: 2.094, y: 331 },
    home: { u: 0, v: 296 },
    far: { u: 0, v: -308 },
    bend: [8, -10, 10, -10, 8, 4],
    zones: [
      { id: 'first', name: 'First trench', u: -14, v: 178, radius: 30, kit: 'line' },
      { id: 'farm', name: 'Old farm', u: 38, v: 66, radius: 30, kit: 'farm' },
      { id: 'second', name: 'Second trench', u: -34, v: -40, radius: 30, kit: 'line' },
      { id: 'pillboxes', name: 'Concrete bunkers', u: 30, v: -146, radius: 30, kit: 'pillboxes' },
      { id: 'command', name: 'Command post', u: -8, v: -252, radius: 31, kit: 'command' },
    ],
  },
  meadow: {
    id: 'meadow',
    name: 'Broken meadow',
    type: 'trench',
    site: { x: 8800, z: 35600, heading: 1.571, y: 470 },
    home: { u: 6, v: 296 },
    far: { u: 0, v: -308 },
    bend: [-10, 12, -8, 10, -8, 4],
    zones: [
      { id: 'outpost', name: 'Outpost trench', u: 24, v: 176, radius: 30, kit: 'line' },
      { id: 'bunkers', name: 'Twin bunkers', u: -36, v: 70, radius: 30, kit: 'pillboxes' },
      { id: 'middle', name: 'Main trench', u: 20, v: -36, radius: 30, kit: 'line' },
      { id: 'barn', name: 'Red barn', u: -30, v: -148, radius: 30, kit: 'farm' },
      { id: 'headquarters', name: 'Headquarters', u: 10, v: -252, radius: 31, kit: 'command' },
    ],
  },
  town: {
    id: 'town',
    name: 'Old town',
    type: 'town',
    site: { x: 10000, z: 37200, heading: 0, y: 475 },
    home: { u: 0, v: 300 },
    far: { u: 0, v: -314 },
    bend: [0, 0, 0, 0, 0, 0],
    zones: [
      { id: 'gate', name: 'Town gate', u: 0, v: 190, radius: 26, kit: 'gate' },
      { id: 'market', name: 'Market square', u: 33, v: 94, radius: 29, kit: 'market' },
      { id: 'depot', name: 'Bus depot', u: -33, v: -32, radius: 29, kit: 'depot' },
      { id: 'church', name: 'Clock tower', u: 33, v: -158, radius: 29, kit: 'clock' },
      { id: 'hall', name: 'Town hall', u: 0, v: -254, radius: 29, kit: 'hall' },
    ],
  },
  quarter: {
    id: 'quarter',
    name: 'Clock town',
    type: 'town',
    arena: true,
    edge: { u: 83, v: 134 },
    site: { x: 9000, z: 36000, heading: 0, y: 470 },
    home: { u: 0, v: 112 },
    far: { u: 0, v: -112 },
    bend: [0, 0],
    zones: [{ id: 'clock', name: 'Clock square', u: 0, v: 0, radius: 24 }],
  },
};
for (const y of Object.values(YARDS)) {
  MAPS[y.id] = {
    id: y.id, name: y.name, type: 'town', arena: true, yard: true, fixed: true, edge: y.edge, site: y.place, home: { u: y.attack.u, v: y.attack.v }, far: { u: y.defend.u, v: y.defend.v }, bend: [0, 0, 0],
    zones: y.sites.map((s) => ({ id: s.id, name: s.name, u: s.u, v: s.v, radius: 12 })),
  };
}

export const MISSIONS = {
  attack: { id: 'attack', name: 'Attack', order: 'Take every zone. Stand in a zone to capture it.', win: 'You took every zone with your squad.', lose: 'Your army ran out of soldiers.' },
  defend: { id: 'defend', name: 'Defend', order: 'Hold your zones until the enemy runs out of soldiers.', win: 'You held the line. The enemy gave up.', lose: 'The enemy broke through all of your zones.' },
  raid: { id: 'raid', name: 'Sabotage', order: 'Blow up the fuel in every camp. Press F next to it to set a charge.', win: 'All the fuel is gone.', lose: 'Your army ran out of soldiers.' },
  survive: { id: 'survive', name: 'Last stand', order: 'Hold one post with a small squad against eight waves.', win: 'You beat all eight waves.', lose: 'The post is lost.' },
  hunt: { id: 'hunt', name: 'Squad battle', order: 'First side with 100 enemies down wins. The fight moves from place to place.', win: 'Your squad was the best.', lose: 'The enemy squad was faster.' },
  bomb: { id: 'bomb', name: '2SC', pool: YARD_IDS, order: 'Five against five. One team plants the bomb at A or B, the other team stops them. Buy guns before every round. First to 7 rounds wins.', win: 'Your team won seven rounds.', lose: 'The enemy team won seven rounds.' },
  ctf: { id: 'ctf', name: 'Capture the flag', map: 'quarter', order: 'Grab the red flag and bring it home to your blue one. First to 3 flags wins.', win: 'Your team brought home more flags.', lose: 'The enemy team brought home more flags.' },
};

const OTHER = {
  attack: () => MISSIONS.defend,
  defend: () => MISSIONS.attack,
  raid: () => ({ ...MISSIONS.raid, name: 'Guard the fuel', order: 'Protect the fuel in every camp.', win: 'The fuel is safe.', lose: 'The enemy blew up all the fuel.' }),
};

export function otherSide() {
  const { mission, chain, home, far, route } = battle;
  Object.assign(battle, { mission: OTHER[mission.id]?.() || mission, chain: [...chain].reverse(), home: far, far: home, route: [...route].reverse() });
}

export const ONLINE = ROOMS;

export const MISSION_ORDER = ['bomb', 'ctf', 'attack', 'defend', 'raid', 'survive', 'hunt'];

const MAP_ODDS = { ridge: 3, pines: 3, trenches: 3, meadow: 2, town: 3 };
const TASK_ODDS = { bomb: 4, ctf: 4, attack: 4, defend: 3, raid: 3, survive: 2, hunt: 2 };

export const battle = { id: 0, seed: 1, map: MAPS.ridge, mission: MISSIONS.attack, zones: MAPS.ridge.zones, home: MAPS.ridge.home, far: MAPS.ridge.far, route: [], chain: [], mirror: 1, edge: null, parking: { u: 0, v: 0, yaw: 0 } };

function draw(odds, last) {
  const list = Object.entries(odds).filter(([id]) => id !== last);
  let r = Math.random() * list.reduce((sum, [, n]) => sum + n, 0);
  for (const [id, n] of list) {
    r -= n;
    if (r <= 0) return id;
  }
  return list[0][0];
}

let lastYard = '';

function pickMap(pool) {
  const fresh = pool.filter((id) => id !== lastYard);
  return fresh[Math.floor(Math.random() * fresh.length)];
}

export function setBattle(mapId, taskId, { mirror = Math.random() < 0.5 ? -1 : 1, seed = 1 + Math.floor(Math.random() * 1e6) } = {}) {
  const mission = MISSIONS[taskId];
  if (mission.pool && !mission.pool.includes(mapId)) mapId = pickMap(mission.pool);
  const map = MAPS[mission.map || mapId];
  if (map.yard) {
    setYard(map.id);
    lastYard = map.id;
  }
  tuneGuns(!!mission.pool);
  if (map.fixed) mirror = 1;
  const flip = (p) => ({ ...p, u: p.u * mirror });
  const zones = map.zones.map(flip);
  const home = flip(map.home);
  const far = flip(map.far);
  const last = zones.length - 1;
  let a = 0;
  let b = last;
  if (map.arena) {
    b = last;
  } else if (taskId === 'survive') {
    a = 1 + (seed % last);
    b = a;
  } else if (taskId === 'hunt') {
    a = seed % 3;
    b = a + 2;
  } else if (taskId === 'raid') {
    a = seed % 2;
    b = a + 2;
  } else if (taskId === 'attack') {
    a = seed % 2;
    b = seed % 3 === 0 ? last : Math.max(a + 2, last - 1 + a);
  } else if (taskId === 'defend') {
    a = 1 + (seed % 2);
    b = a + 2;
  } else {
    a = seed % 2;
    b = a + 3;
  }
  const near = a === 0 ? { ...home, name: 'Base' } : { ...zones[a - 1], name: 'Base' };
  const end = b === last ? { ...far, name: 'Base' } : { ...zones[b + 1], name: 'Base' };
  const chain = [near, ...zones.slice(a, b + 1), end];
  if (taskId === 'defend' || taskId === 'survive') chain.reverse();
  Object.assign(battle, { id: battle.id + 1, seed, map, mission, zones, home, far, mirror, chain, edge: map.edge || null, route: [home, ...zones, far] });
  setSite(map.site);
  return battle;
}

export function rollBattle(wanted) {
  const task = MISSIONS[wanted] ? wanted : draw(TASK_ODDS, battle.id ? battle.mission.id : null);
  return setBattle(draw(MAP_ODDS, battle.id ? battle.map.id : null), task);
}

setSite(battle.map.site);
battle.route = [battle.home, ...battle.zones, battle.far];
battle.chain = battle.route;
