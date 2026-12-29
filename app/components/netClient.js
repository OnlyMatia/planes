import { useSyncExternalStore } from 'react';
import { isSky } from './airState.js';
import { settings } from './settings.js';

const EMPTY = { status: 'off', players: 0, map: '', mission: '', rooms: {} };
const RETRY = 3000;
const PATIENCE = 20000;
const LINGER = 4000;
const LOST = 'The connection to the server was lost.';
const DOWN = 'The server is not running.';

let lobby = EMPTY;
let socket = null;
let info = null;
let lobbyOpen = false;
let held = false;
let room = '';
let battle = null;
let sky = null;
let skyWait = null;
let retryId = 0;
let lingerId = 0;
const watchers = new Set();
const waiting = new Set();

const roomNow = () => (isSky(settings.mode) ? settings.mode : settings.room);
const SKY_NEWS = new Set(['air', 'seat', 'unseat', 'host', 'resting', 'setup']);

function setLobby(patch) {
  lobby = { ...lobby, ...patch };
  for (const fn of watchers) fn();
}

function watch(fn) {
  watchers.add(fn);
  return () => watchers.delete(fn);
}

export function useLobby() {
  return useSyncExternalStore(watch, () => lobby, () => EMPTY);
}

function address() {
  const own = process.env.NEXT_PUBLIC_GAME_SERVER;
  const home = own ? own.replace(/^http/, 'ws').replace(/\/+$/, '') : `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}`;
  return `${home}/battle`;
}

function answer() {
  for (const wait of [...waiting]) if (info && info.key !== wait.not) wait.done(info);
}

function receive({ data }) {
  if (typeof data !== 'string') {
    if (sky) sky.queue.push(['frame', data, performance.now()]);
    else battle?.queue.push(['snap', data, performance.now()]);
    return;
  }
  const message = JSON.parse(data);
  if (message[0] === 'sky') {
    if (!skyWait || message[1].tag !== skyWait.wish.tag) return;
    sky = { queue: [], onLost: null };
    skyWait.done(message[1]);
  } else if (SKY_NEWS.has(message[0])) sky?.queue.push(message);
  else if (message[0] === 'lobby') {
    const { mapName, mission, players } = message[1];
    setLobby({ status: 'ready', map: mapName, mission, players });
  } else if (message[0] === 'rooms') setLobby({ rooms: message[1] });
  else if (message[0] === 'battle') {
    info = message[1];
    answer();
  } else battle?.queue.push(message);
}

function connect() {
  clearTimeout(retryId);
  if (socket && socket.readyState <= 1) return;
  if (lobby.status !== 'ready') setLobby({ status: 'connecting' });
  const own = new WebSocket(address());
  own.binaryType = 'arraybuffer';
  own.onmessage = receive;
  own.onopen = () => {
    room = roomNow();
    own.send(JSON.stringify(['room', room]));
    if (skyWait) own.send(JSON.stringify(['fly', skyWait.wish]));
  };
  own.onclose = () => {
    if (socket !== own) return;
    socket = null;
    info = null;
    if (battle) {
      const { onLost } = battle;
      battle = null;
      onLost(LOST);
    }
    const flight = sky;
    sky = null;
    flight?.onLost?.(LOST);
    skyWait?.fail(new Error(DOWN));
    held = false;
    for (const wait of [...waiting]) wait.fail(new Error(DOWN));
    if (!lobbyOpen) return;
    setLobby({ status: 'failed', players: 0 });
    retryId = setTimeout(connect, RETRY);
  };
  socket = own;
}

function rest() {
  clearTimeout(lingerId);
  lingerId = setTimeout(() => {
    if (lobbyOpen || held || battle || sky || skyWait || waiting.size) return;
    const own = socket;
    socket = null;
    info = null;
    own?.close();
    setLobby(EMPTY);
  }, LINGER);
}

export function enterRoom() {
  if (socket?.readyState !== 1 || battle || room === roomNow()) return;
  room = roomNow();
  info = null;
  setLobby({ status: 'connecting', players: 0, map: '', mission: '' });
  say(['room', room]);
}

export function openLobby() {
  lobbyOpen = true;
  connect();
  enterRoom();
}

export function closeLobby() {
  lobbyOpen = false;
  clearTimeout(retryId);
  rest();
}

export function findBattle(not = -1) {
  let finish = null;
  const promise = new Promise((resolve, reject) => {
    const wait = { not };
    const end = (fn) => (value) => {
      waiting.delete(wait);
      clearTimeout(wait.timer);
      fn(value);
    };
    wait.done = end((value) => {
      held = true;
      resolve(value);
    });
    wait.fail = end(reject);
    wait.timer = setTimeout(() => wait.fail(new Error(DOWN)), PATIENCE);
    waiting.add(wait);
    finish = () => wait.fail(new Error('cancelled'));
    connect();
    enterRoom();
    answer();
  });
  return { promise, cancel: finish };
}

export function findSky(wish) {
  let finish = null;
  sky = null;
  const promise = new Promise((resolve, reject) => {
    const wait = { wish };
    const end = (fn) => (value) => {
      if (skyWait === wait) skyWait = null;
      clearTimeout(wait.timer);
      fn(value);
    };
    wait.done = end(resolve);
    wait.fail = end(reject);
    wait.timer = setTimeout(() => wait.fail(new Error(DOWN)), PATIENCE);
    finish = () => wait.fail(new Error('cancelled'));
    skyWait = wait;
    if (socket?.readyState === 1) say(['fly', wish]);
    else connect();
  });
  return { promise, cancel: finish };
}

export function openSky(onLost) {
  if (sky) sky.onLost = onLost;
  return sky;
}

export function closeSky() {
  if (sky) say(['land']);
  sky = null;
  rest();
}

export function sayRaw(data) {
  if (socket?.readyState === 1) socket.send(data);
}

export function openBattle(onLost) {
  battle = { queue: [], key: info?.key, onLost };
  return battle;
}

export function closeBattle() {
  if (battle) say(['leave']);
  battle = null;
}

export function releaseBattle() {
  held = false;
  rest();
}

export function battleKey() {
  return info?.key ?? -1;
}

export function say(message) {
  if (socket?.readyState === 1) socket.send(JSON.stringify(message));
}
