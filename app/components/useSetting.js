import { useSyncExternalStore } from 'react';
import { DEFAULTS, onSettings, settings } from './settings.js';

export function useSetting(key) {
  return useSyncExternalStore(
    onSettings,
    () => settings[key],
    () => DEFAULTS[key],
  );
}
