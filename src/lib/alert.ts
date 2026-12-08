import { useSyncExternalStore } from 'react';
import type { AlertButton } from 'react-native';

/** One dialog waiting to be shown by <AlertHost />. */
export type PendingAlert = { id: number; title: string; message?: string; buttons: AlertButton[] };

let queue: PendingAlert[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/**
 * Same signature as Alert.alert, but drawn as a Quiete sheet by <AlertHost /> (mounted once
 * in the root layout) instead of the native dialog. Alerts raised while one is open, e.g.
 * from a button's onPress, wait their turn.
 */
export function showAlert(title: string, message?: string, buttons?: AlertButton[]) {
  queue = [...queue, { id: nextId++, title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }] }];
  emit();
}

/** Drops the alert on screen once its sheet has closed. */
export function dismissAlert(id: number) {
  queue = queue.filter((a) => a.id !== id);
  emit();
}

/** The alert to show now, if any. */
export function useCurrentAlert(): PendingAlert | undefined {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => queue[0],
  );
}
