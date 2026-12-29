export const SEATS = 8;
export const SKY = ['ffa', 'assault', 'race', 'fleet'];
export const SKY_TEAMS = ['fleet'];

export const air = { on: false, host: true, mode: '', seat: 0, side: 0, first: 0, out: [], applying: false, trust: false, body: null, payTo: -1, hitAt: -10, shoot: null, close: null, go: null, track: 0, goPerf: 0 };

export const isSky = (mode) => SKY.includes(mode);
export const myId = () => air.first + air.seat;
export const netId = (id) => (id === -1 ? myId() : (id ?? null));
export const homeId = (id) => (id === myId() ? -1 : id);
export const mine = (id) => id === -1 || (air.host && id !== null && id < air.first);
export const puppet = (body) => air.on && body.kind !== 'player' && (!!body.pilot || !air.host);

export function tellAir(...event) {
  if (air.on && !air.applying) air.out.push(event);
}

export function leaveAir() {
  Object.assign(air, { on: false, host: true, mode: '', seat: 0, side: 0, first: 0, applying: false, trust: false, body: null, payTo: -1, hitAt: -10, shoot: null, close: null, go: null, track: 0, goPerf: 0 });
  air.out.length = 0;
}
