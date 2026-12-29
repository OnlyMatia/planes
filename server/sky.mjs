const SEATS = 8;
const SILENT = 1600;
const JET_TEXT = 1200;
const SETUP_TEXT = 400;
export const SKY = ['ffa', 'assault', 'race', 'fleet'];

const clean = (text) => [...String(text ?? '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N} _-]/gu, '').replace(/ {2,}/g, ' ').trim()].slice(0, 14).join('') || 'Player';

export function createSky(announce) {
  const watching = new Map();
  const battles = [];
  let nextKey = 1;

  const say = (socket, message) => {
    if (socket.readyState === 1) socket.send(JSON.stringify(message));
  };
  const flyers = (battle) => battle.seats.filter(Boolean);
  const others = (battle, socket, send) => {
    for (const p of flyers(battle)) if (p.socket !== socket) send(p.socket);
  };
  const playing = (mode) => battles.reduce((n, b) => n + (b.mode === mode ? flyers(b).length : 0), 0);
  const counts = () => Object.fromEntries(SKY.map((mode) => [mode, playing(mode)]));
  const card = (p) => ({ seat: p.seat, name: p.name, cls: p.cls, jet: p.jet, side: p.side, resting: p.resting });

  function news(mode) {
    for (const [socket, wanted] of watching) if (wanted === mode) say(socket, ['lobby', { mapName: '', mission: '', players: playing(mode) }]);
    announce();
  }

  function pickHost(battle) {
    const awake = flyers(battle).filter((p) => !p.resting);
    const next = awake.find((p) => p.ready) || awake[0] || flyers(battle)[0];
    if (!next || battle.host === next) return;
    battle.host = next;
    next.heard = Date.now();
    for (const p of flyers(battle)) say(p.socket, ['host', next.seat]);
  }

  function leave(socket) {
    const { flyer } = socket;
    if (!flyer) return;
    const { battle } = flyer;
    socket.flyer = null;
    battle.seats[flyer.seat] = null;
    others(battle, socket, (to) => say(to, ['unseat', flyer.seat]));
    if (!flyers(battle).length) battles.splice(battles.indexOf(battle), 1);
    else if (battle.host === flyer) pickHost(battle);
    news(battle.mode);
  }

  function join(socket, wish) {
    leave(socket);
    const mode = SKY.includes(wish?.mode) ? wish.mode : 'ffa';
    const jet = JSON.stringify(wish.jet ?? {});
    if (jet.length > JET_TEXT) return;
    let battle = battles.findLast((b) => b.mode === mode && b.open && b.seats.includes(null));
    const fresh = !battle;
    if (fresh) {
      battle = { mode, key: nextKey, open: true, seats: Array(SEATS).fill(null), host: null, setup: null, bornAt: Date.now() };
      nextKey += 1;
      battles.push(battle);
    }
    const flyer = { socket, battle, seat: battle.seats.indexOf(null), name: clean(wish.name), cls: String(wish.cls ?? '').slice(0, 12), jet: JSON.parse(jet), side: wish.side === 1 ? 1 : 0, resting: false, ready: false, heard: Date.now() };
    battle.seats[flyer.seat] = flyer;
    battle.host ??= flyer;
    socket.flyer = flyer;
    say(socket, ['sky', { tag: wish.tag, mode, key: battle.key, seat: flyer.seat, side: flyer.side, host: battle.host === flyer, setup: battle.setup, age: (Date.now() - battle.bornAt) / 1000, seats: flyers(battle).filter((p) => p !== flyer).map(card) }]);
    others(battle, socket, (to) => say(to, ['seat', card(flyer)]));
    news(mode);
  }

  function text(socket, message, raw) {
    const { flyer } = socket;
    const [what, value] = message;
    if (what === 'fly') {
      join(socket, value);
      return true;
    }
    if (!flyer) return false;
    const { battle } = flyer;
    flyer.heard = Date.now();
    if (what === 'air') others(battle, socket, (to) => to.readyState === 1 && to.send(`["air",${flyer.seat},${raw.slice(7)}`));
    else if (what === 'land') leave(socket);
    else if (what === 'setup' && battle.host === flyer && raw.length < SETUP_TEXT) {
      battle.setup = value;
      others(battle, socket, (to) => say(to, ['setup', value, (Date.now() - battle.bornAt) / 1000]));
    } else if (what === 'ready') {
      flyer.ready = true;
      if (battle.host.resting) pickHost(battle);
    } else if (what === 'over') battle.open = false;
    else if (what === 'rest' || what === 'wake') {
      flyer.resting = what === 'rest';
      others(battle, socket, (to) => say(to, ['resting', flyer.seat, flyer.resting]));
      if (battle.host.resting) pickHost(battle);
    } else return false;
    return true;
  }

  function frame(socket, data) {
    const { flyer } = socket;
    if (!flyer) return;
    const { battle } = flyer;
    flyer.heard = Date.now();
    if (data[0] === 42 && battle.host !== flyer) return;
    others(battle, socket, (to) => {
      if (to.readyState === 1 && to.bufferedAmount < 65536) to.send(data);
    });
  }

  function watch(socket, mode) {
    if (!SKY.includes(mode)) {
      watching.delete(socket);
      return false;
    }
    watching.set(socket, mode);
    say(socket, ['lobby', { mapName: '', mission: '', players: playing(mode) }]);
    return true;
  }

  function close(socket) {
    watching.delete(socket);
    leave(socket);
  }

  setInterval(() => {
    const now = Date.now();
    for (const battle of battles) {
      const { host } = battle;
      if (!host || now - host.heard < SILENT) continue;
      const other = flyers(battle).find((p) => p !== host && p.ready && !p.resting && now - p.heard < SILENT);
      if (!other) continue;
      battle.host = other;
      for (const p of flyers(battle)) say(p.socket, ['host', other.seat]);
    }
  }, 400).unref?.();

  return { text, frame, watch, close, counts };
}
