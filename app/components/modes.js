import * as THREE from 'three';

export const MODES = {
  ffa: { id: 'ffa', name: 'Free-for-all', description: 'A huge dogfight: 20 jets above the mountains, everyone for themselves.' },
  assault: { id: 'assault', name: 'Base assault', description: 'Fly the canyons to an enemy air base, knock out its guns, missiles and hangars, then bomb the command bunker.' },
  fleet: { id: 'fleet', name: 'Fleet battle', description: 'Two teams in space. Get your bombers to the enemy ship three times.' },
};

export const MODE_ORDER = ['ffa', 'assault', 'fleet'];

export const FLEET = {
  capitals: [
    { team: 0, design: 'bastion', position: new THREE.Vector3(0, 0, -4500) },
    { team: 1, design: 'kolos', position: new THREE.Vector3(0, 0, 4500) },
  ],
  bounds: new THREE.Box3(new THREE.Vector3(-9000, -4500, -11000), new THREE.Vector3(9000, 4500, 11000)),
  bombHitsToWin: 3,
  bomberRearm: 30,
  lineup: ['f22', 'su35', 'f35', 'f35', 'f15e', 'orni', 'f15e', 'su35', 'f22', 'f35'],
  heavyPerTeam: 2,
};

export const ASSAULT = {
  allies: ['f22', 'f15e', 'f35', 'su35', 'f15e', 'f35'],
  defenders: ['su35', 'f22', 'su35', 'f35', 'su35', 'f15e', 'orni', 'su35', 'f22'],
  airborne: 5,
  tickets: 32,
  bombRadius: 45,
  bombPerfect: 14,
  leash: 13500,
  leashTime: 20,
};

export const FFA_LINEUP = ['f22', 'su35', 'f35', 'f15e', 'orni', 'su35', 'f35', 'f22', 'f15e', 'su35', 'f35', 'orni', 'f22', 'f15e', 'su35', 'f35', 'f22', 'orni', 'su35', 'f35'];

export const ARENA = { radius: 5200, playerReach: 3800, limit: 10500 };

export const MAX_AI = 24;
export const MAX_TURRETS = 20;

export function hostile(a, b) {
  return a.team !== b.team;
}
