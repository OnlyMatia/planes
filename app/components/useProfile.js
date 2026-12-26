import { useSyncExternalStore } from 'react';
import { getProfile, onProfile, SERVER_PROFILE } from './profile.js';

export function useProfile() {
  return useSyncExternalStore(onProfile, getProfile, () => SERVER_PROFILE);
}
