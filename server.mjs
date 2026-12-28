import http from 'node:http';
import os from 'node:os';
import { Worker } from 'node:worker_threads';

const { WebSocketServer } = await import('ws').catch(() => {
  console.log('\n  One package is missing. Run "npm install" once, then start again.\n');
  process.exit(1);
});

const args = new Set(process.argv.slice(2));
const dev = args.has('--dev');
const alone = args.has('--alone');
const port = Number(process.env.PORT) || 3000;
const PATH = '/battle';
const MAX_TEXT = 4096;
const MESSAGES = 90;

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
const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_TEXT, perMessageDeflate: false });
let nextId = 1;
let worker = null;

function startWorker() {
  worker = new Worker(new URL('./server/battle.mjs', import.meta.url));
  worker.on('message', ({ to, text, buffer, ready }) => {
    if (ready) console.log('  Battle server is ready');
    if (!to) return;
    for (const id of to) {
      const socket = sockets.get(id);
      if (!socket || socket.readyState !== 1 || (buffer && socket.bufferedAmount > 65536)) continue;
      socket.send(text ?? buffer);
    }
  });
  worker.on('error', (error) => console.error(error));
  worker.on('exit', () => {
    for (const socket of sockets.values()) socket.close(1012);
    setTimeout(startWorker, 1000);
  });
}

wss.on('connection', (socket) => {
  const id = nextId;
  nextId += 1;
  let count = 0;
  let second = 0;
  socket.alive = true;
  sockets.set(id, socket);
  worker.postMessage({ id, kind: 'open' });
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
    if (binary || count > MESSAGES) return;
    worker.postMessage({ id, kind: 'text', text: data.toString() });
  });
  socket.on('error', () => {});
  socket.on('close', () => {
    sockets.delete(id);
    worker.postMessage({ id, kind: 'close' });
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
}, 15000);

startWorker();
server.listen(port, () => {
  const home = Object.values(os.networkInterfaces()).flat().filter((n) => n && n.family === 'IPv4' && !n.internal).map((n) => n.address);
  console.log(`\n  Storm Wings: http://localhost:${port}`);
  for (const address of home) console.log(`  Same Wi-Fi:  http://${address}:${port}`);
  console.log('');
});
