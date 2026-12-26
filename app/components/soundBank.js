import { ECHO, RECIPES, renderSound } from './sfxRecipes.js';

const bank = {};
const queue = Object.keys(RECIPES);
const waiting = [];
let ctx = null;
let worker = null;
let started = false;
let pending = 0;
let echoRate = 0;

function store(sound) {
  const { name, rate, channels } = sound;
  let buffer = null;
  if (ctx) buffer = ctx.createBuffer(channels.length, channels[0].length, rate);
  else if (typeof AudioBuffer === 'function') buffer = new AudioBuffer({ numberOfChannels: channels.length, length: channels[0].length, sampleRate: rate });
  if (!buffer) {
    waiting.push(sound);
    return;
  }
  channels.forEach((data, c) => buffer.getChannelData(c).set(data));
  bank[name] = buffer;
}

function slice() {
  if (!queue.length) {
    started = false;
    return;
  }
  store(renderSound(queue.shift(), echoRate));
  setTimeout(slice, 40);
}

function feed() {
  while (worker && pending < 2 && queue.length) {
    pending += 1;
    worker.postMessage({ name: queue.shift(), rate: echoRate });
  }
  if (worker && !pending && !queue.length) {
    worker.terminate();
    worker = null;
    started = false;
  }
}

function fallBack() {
  if (worker) worker.terminate();
  worker = null;
  pending = 0;
  for (const name of Object.keys(RECIPES)) if (!bank[name] && !queue.includes(name) && !waiting.some((s) => s.name === name)) queue.unshift(name);
  if (echoRate && !bank[ECHO] && !queue.includes(ECHO)) queue.push(ECHO);
  setTimeout(slice, 40);
}

export function warmSoundBank() {
  if (started || !queue.length) return;
  started = true;
  if (typeof Worker !== 'function') {
    setTimeout(slice, 40);
    return;
  }
  try {
    worker = new Worker(new URL('./sfxWorker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }) => {
      pending -= 1;
      store(data);
      feed();
    };
    worker.onerror = fallBack;
    feed();
  } catch {
    fallBack();
  }
}

export function createSoundBank(context, { blocking = false } = {}) {
  ctx = context;
  for (const sound of waiting.splice(0)) store(sound);
  if (echoRate !== context.sampleRate) {
    echoRate = context.sampleRate;
    delete bank[ECHO];
    queue.splice(Math.min(queue.length, 6), 0, ECHO);
  }
  if (blocking) while (queue.length) store(renderSound(queue.shift(), echoRate));
  else if (started) feed();
  else warmSoundBank();
  return bank;
}

export function soundBankState() {
  return { ready: Object.keys(bank).length, total: Object.keys(RECIPES).length + 1, bytes: Object.values(bank).reduce((sum, b) => sum + b.length * b.numberOfChannels * 4, 0) };
}
