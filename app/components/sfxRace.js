import { audioBus, playBeep } from './sfx.js';

function bell(ctx, out, frequency, at, length, volume) {
  const level = ctx.createGain();
  level.gain.setValueAtTime(0.0001, at);
  level.gain.exponentialRampToValueAtTime(volume, at + 0.008);
  level.gain.exponentialRampToValueAtTime(0.0001, at + length);
  level.connect(out);
  for (const [ratio, share] of [[1, 1], [2.76, 0.28]]) {
    const osc = ctx.createOscillator();
    const mix = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = frequency * ratio;
    mix.gain.value = share;
    osc.connect(mix).connect(level);
    osc.start(at);
    osc.stop(at + length + 0.02);
    if (ratio === 1) osc.onended = () => level.disconnect();
  }
}

function chime(notes, gap, length, volume) {
  const bus = audioBus();
  if (!bus) return;
  const t = bus.ctx.currentTime + 0.01;
  notes.forEach((f, i) => bell(bus.ctx, bus.master, f, t + i * gap, length, volume));
}

export function playGate() {
  chime([784, 1175], 0.07, 0.5, 0.2);
}

export function playGateMissed() {
  chime([392, 294], 0.16, 0.4, 0.2);
}

export function playCountdown(go) {
  playBeep(go ? 1175 : 587, go ? 0.55 : 0.14, 0.11);
}

export function playFinish(won) {
  chime(won ? [587, 784, 988, 1175, 1568] : [587, 784, 880], 0.12, won ? 1.1 : 0.7, 0.22);
}
