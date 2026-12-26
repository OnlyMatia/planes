import * as THREE from 'three';

export const MODES = {
  ffa: { id: 'ffa', name: 'Otvorena bitka', description: 'Velika zračna bitka: 20 aviona iznad planina, svatko protiv svakoga.' },
  fleet: { id: 'fleet', name: 'Bitka flota', description: 'Dva tima u svemiru. Dovedi bombardere do neprijateljskog broda tri puta.' },
};

export const MODE_ORDER = ['ffa', 'fleet'];

export const FLEET = {
  capitals: [
    { team: 0, design: 'bastion', position: new THREE.Vector3(0, 0, -4500) },
    { team: 1, design: 'kolos', position: new THREE.Vector3(0, 0, 4500) },
  ],
  bounds: new THREE.Box3(new THREE.Vector3(-9000, -4500, -11000), new THREE.Vector3(9000, 4500, 11000)),
  bombHitsToWin: 3,
  bomberRearm: 30,
  lineup: ['interceptor', 'konjic', 'raza', 'fighter', 'fighter', 'jez', 'gunship', 'narval', 'bomber', 'interceptor'],
  heavyPerTeam: 2,
};

export const FFA_LINEUP = ['interceptor', 'fighter', 'raza', 'konjic', 'gunship', 'narval', 'jez', 'bomber', 'fighter', 'konjic', 'raza', 'interceptor', 'jez', 'narval', 'fighter', 'bomber', 'gunship', 'konjic', 'raza', 'interceptor'];

export const ARENA = { radius: 4200, playerReach: 3200, limit: 8000 };

export const MAX_AI = 24;
export const MAX_TURRETS = 16;

export function hostile(a, b) {
  return a.team !== b.team;
}
