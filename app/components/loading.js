import { useSyncExternalStore } from 'react';

let value = 0;
const watchers = new Set();

export function setProgress(next) {
  value = next;
  watchers.forEach((fn) => fn());
}

export function raiseProgress(next) {
  if (next > value) setProgress(Math.min(1, next));
}

function watch(fn) {
  watchers.add(fn);
  return () => watchers.delete(fn);
}

export function useProgress() {
  return useSyncExternalStore(watch, () => value, () => 0);
}
