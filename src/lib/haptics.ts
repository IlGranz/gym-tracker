import { useSyncExternalStore } from 'react';
import { getSetting, setSetting } from './repo';

/**
 * The in-app switch for Quiete's haptics (Altro > Vibrazione). Every Quiete app
 * offers one; the root layout passes it to QuieteProvider, which turns all the
 * components' haptics and useQ().haptic() off at once.
 */
const KEY = 'haptics';
let enabled: boolean | null = null;
const listeners = new Set<() => void>();

// Read lazily: the database is opened by the root layout after its imports.
function read(): boolean {
  if (enabled == null) enabled = getSetting(KEY) !== '0';
  return enabled;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useHapticsEnabled(): boolean {
  return useSyncExternalStore(subscribe, read);
}

export function setHapticsEnabled(value: boolean) {
  enabled = value;
  setSetting(KEY, value ? null : '0');
  listeners.forEach((l) => l());
}
