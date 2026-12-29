import http from 'node:http';
import os from 'node:os';
import { Worker } from 'node:worker_threads';
import { createSky } from './server/sky.mjs';

const { WebSocketServer } = await import('ws').catch(() => {
  console.log('\n  One package is missing. Run "npm install" once, then start again.\n');
  process.exit(1);
});

const args = new Set(process.argv.slice(2));
const dev = args.has('--dev');
const alone = args.has('--alone');
const port = Number(process.env.PORT) || 3000;
const PATH = '/battle';
const MAX_TEXT = 16384;
const GROUND_TEXT = 4096;
const MESSAGES = 90;
const ONLINE = ['bomb', 'ctf', 'attack', 'defend', 'raid', 'survive', 'hunt'];
const FIRST = 'bomb';
const REST = 180000;

let handler = (request, response) => {
  response.writeHead(200, { 'Content-Type': 'text/plain' });
  response.end('Storm Wings battle server is running.\n');
};
let upgrade = null;
if (!alone) {
  const { default: next } = await import('next');
  const app = next({ dev, port, turbopack: true });
  await app.prepare();
  handler = app.getRequestHandler();
  upgrade = app.getUpgradeHandler();
}

const server = http.createServer((request, response) => handler(request, response));
const sockets = new Map();
const rooms = new Map();
const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_TEXT, perMessageDeflate: false });
let nextId = 1;
let greeted = false;

const counts = () => ({ ...sky.counts(), ...Object.fromEntries([...rooms].map(([task, room]) => [task, room.playing])) });

function announce() {
  const text = JSON.stringify(['rooms', counts()]);
  for (const socket of sockets.values()) if (socket.readyState === 1) socket.send(text);
}

const sky = createSky(announce);

function openRoom(task) {
  const room = { task, worker: null, people: new Set(), playing: 0, emptyAt: Date.now() };
  const start = () => {
    room.worker = new Worker(new URL('./server/battle.mjs', import.meta.url), { workerData: { task } });
    room.worker.on('message', ({ to, text, buffer, ready, playing }) => {
      if (ready && !greeted) {
        greeted = true;
        console.log('  Battle server is ready');
      }
      if (playing !== undefined && playing !== room.playing) {
        room.playing = playing;
        announce();
      }
      if (!to) return;
      for (const id of to) {
        const socket = sockets.get(id);
        if (!socket || socket.room !== room || socket.readyState !== 1 || (buffer && socket.bufferedAmount > 65536)) continue;
        socket.send(text ?? buffer);
      }
    });
    room.worker.on('error', (error) => console.error(error));
    room.worker.on('exit', () => {
      if (rooms.get(task) !== room) return;
      for (const socket of sockets.values()) if (socket.room === room) socket.close(1012);
      room.playing = 0;
      setTimeout(() => {
        if (rooms.get(task) === room) start();
      }, 1000);
    });
  };
  rooms.set(task, room);
  start();
  return room;
}

function leaveRoom(socket) {
  const { room, id } = socket;
  if (!room) return;
  socket.room = null;
  room.people.delete(id);
  room.emptyAt = Date.now();
  room.worker.postMessage({ id, kind: 'close' });
}

function enterRoom(socket, task) {
  if (sky.watch(socket, task)) {
    leaveRoom(socket);
    return;
  }
  if (!ONLINE.includes(task) || socket.room?.task === task) return;
  leaveRoom(socket);
  const room = rooms.get(task) || openRoom(task);
  socket.room = room;
  room.people.add(socket.id);
  room.worker.postMessage({ id: socket.id, kind: 'open' });
}

wss.on('connection', (socket) => {
  let count = 0;
  let second = 0;
  socket.id = nextId;
  nextId += 1;
  socket.alive = true;
  socket.room = null;
  sockets.set(socket.id, socket);
  socket.send(JSON.stringify(['rooms', counts()]));
  socket.on('pong', () => {
    socket.alive = true;
  });
  socket.on('message', (data, binary) => {
    const now = Math.floor(Date.now() / 1000);
    if (now !== second) {
      second = now;
      count = 0;
    }
    count += 1;
    if (count > MESSAGES) return;
    if (binary) {
      sky.frame(socket, data);
      return;
    }
    const text = data.toString();
    if (text.startsWith('["room"')) {
      try {
        enterRoom(socket, JSON.parse(text)[1]);
      } catch {
        socket.close(1003);
      }
      return;
    }
    if (socket.room) {
      if (text.length < GROUND_TEXT) socket.room.worker.postMessage({ id: socket.id, kind: 'text', text });
      return;
    }
    try {
      sky.text(socket, JSON.parse(text), text);
    } catch {
      socket.close(1003);
    }
  });
  socket.on('error', () => {});
  socket.on('close', () => {
    sockets.delete(socket.id);
    sky.close(socket);
    leaveRoom(socket);
  });
});

server.on('upgrade', (request, socket, head) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  if (pathname === PATH) wss.handleUpgrade(request, socket, head, (ws) => wss.emit('connection', ws, request));
  else if (upgrade) upgrade(request, socket, head);
  else socket.destroy();
});

setInterval(() => {
  for (const socket of sockets.values()) {
    if (!socket.alive) {
      socket.terminate();
      continue;
    }
    socket.alive = false;
    socket.ping();
  }
  for (const [task, room] of rooms) {
    if (task === FIRST || room.people.size || Date.now() - room.emptyAt < REST) continue;
    rooms.delete(task);
    room.worker.terminate();
  }
}, 15000);

openRoom(FIRST);
server.listen(port, () => {
  const home = Object.values(os.networkInterfaces()).flat().filter((n) => n && n.family === 'IPv4' && !n.internal).map((n) => n.address);
  console.log(`\n  Storm Wings: http://localhost:${port}`);
  for (const address of home) console.log(`  Same Wi-Fi:  http://${address}:${port}`);
  console.log('');
});
