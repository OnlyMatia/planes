import * as THREE from 'three';

export const MODES = {
  ffa: { id: 'ffa', name: 'Free-for-all', description: 'A huge dogfight: 20 jets above the mountains, everyone for themselves.' },
  assault: { id: 'assault', name: 'Base assault', description: 'Fly the canyons to an enemy air base, knock out its guns, missiles and hangars, then bomb the command bunker.' },
  ground: { id: 'ground', name: 'Ground war', description: 'You are a soldier. Storm the enemy base on foot with your squad, zone by zone, all the way to the command bunker.' },
  race: { id: 'race', name: 'Canyon race', description: 'Fly through 20 gates in the canyons. Fastest time wins.' },
  fleet: { id: 'fleet', name: 'Fleet battle', description: 'Two teams in space. Get your bombers to the enemy ship seven times.' },
};

export const MODE_ORDER = ['ffa', 'assault', 'ground', 'race', 'fleet'];

export const FLEET = {
  capitals: [
    { team: 0, design: 'bastion', position: new THREE.Vector3(0, 0, -8000) },
    { team: 1, design: 'kolos', position: new THREE.Vector3(0, 0, 8000) },
  ],
  bounds: new THREE.Box3(new THREE.Vector3(-15000, -7500, -18000), new THREE.Vector3(15000, 7500, 18000)),
  scale: 1.7,
  turretScale: 1.35,
  bombHitsToWin: 7,
  bomberRearm: 40,
  lineup: ['f22', 'su35', 'f35', 'f35', 'f15e', 'orni', 'f15e', 'su35', 'f22', 'f35', 'su35', 'f22', 'f15e'],
  heavyPerTeam: 3,
};

export const ASSAULT = {
  allies: ['f22', 'f15e', 'f35', 'su35', 'f15e', 'f35', 'f22', 'f15e'],
  defenders: ['su35', 'f22', 'su35', 'f35', 'su35', 'f15e', 'orni', 'su35', 'f22', 'f35', 'su35', 'f15e'],
  airborne: 6,
  tickets: 45,
  bombRadius: 45,
  bombPerfect: 14,
  leash: 13500,
  leashTime: 20,
};

export const FFA_LINEUP = ['f22', 'su35', 'f35', 'f15e', 'orni', 'su35', 'f35', 'f22', 'f15e', 'su35', 'f35', 'orni', 'f22', 'f15e', 'su35', 'f35', 'f22', 'orni', 'su35', 'f35'];

export const RACE_LINEUP = ['f22', 'su35', 'f35', 'f15e', 'orni', 'su35', 'f22', 'f35', 'f15e'];

export const ARENA = { radius: 5200, playerReach: 3800, limit: 10500 };

export const MAX_AI = 32;
export const MAX_TURRETS = 32;

export function hostile(a, b) {
  return a.team !== b.team;
}
