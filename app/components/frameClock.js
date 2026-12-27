const SIZE = 27;
const LONGEST = 1 / 15;
const history = new Float64Array(SIZE);
let count = 0;
let at = 0;
let last = -1;
let debt = 0;

export function resetFrameClock() {
  count = 0;
  at = 0;
  last = -1;
  debt = 0;
}

function typical() {
  const n = Math.min(count, SIZE);
  let sum = 0;
  let low = Infinity;
  let high = 0;
  for (let i = 0; i < n; i++) {
    const v = history[i];
    sum += v;
    if (v < low) low = v;
    if (v > high) high = v;
  }
  return n > 4 ? (sum - low - high) / (n - 2) : sum / n;
}

export function steadyDelta(now) {
  if (last < 0 || now <= last || now - last > 0.35) {
    const fresh = last < 0 || now <= last ? 1 / 60 : LONGEST;
    last = now;
    debt = 0;
    return fresh;
  }
  const raw = now - last;
  last = now;
  history[at] = raw;
  at = (at + 1) % SIZE;
  count += 1;
  if (count < 5) return Math.min(raw, LONGEST);
  const pace = typical();
  debt += raw - pace;
  const limit = pace * 2.5;
  if (debt > limit) debt = limit;
  else if (debt < -limit) debt = -limit;
  const back = Math.max(-0.08 * pace, Math.min(0.08 * pace, debt * 0.06));
  debt -= back;
  return Math.min(pace + back, LONGEST);
}
