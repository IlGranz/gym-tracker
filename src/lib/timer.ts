import * as Notifications from 'expo-notifications';
import { AndroidImportance, AndroidNotificationVisibility } from 'expo-notifications';
import { useEffect, useState, useSyncExternalStore } from 'react';
import RestSound from '../../modules/rest-sound';
import { getSetting, setSetting } from './repo';

/**
 * Rest timer.
 *
 * The countdown itself is just an end timestamp, so it stays correct while the
 * app is in the background or killed. At that timestamp:
 * - a local notification shows and vibrates, scheduled with
 *   `delivery: 'alarmClock'` (AlarmManager.setAlarmClock), which Android
 *   battery savers do not delay;
 * - the RestSound native module (modules/rest-sound) plays the sound on the
 *   media stream. Notification sounds always follow the notification volume
 *   on recent Android, so they are silent when notifications are muted; the
 *   media volume is the one the user keeps up at the gym.
 */

// Android never changes the sound of an existing channel: when it changes,
// use a new id and add the old one to OLD_CHANNEL_IDS.
const CHANNEL_ID = 'rest-timer-silent';
const OLD_CHANNEL_IDS = ['rest-timer', 'rest-timer-pop'];
const STORAGE_KEY = 'rest_timer';

export type RestTimer = {
  endAt: number;
  /** Total length in seconds, used for the progress bar. */
  duration: number;
  /** Name of the exercise to show in the notification. */
  label: string | null;
};

let state: RestTimer | null = null;
let notificationId: string | null = null;
/** Last "rest finished" alarm scheduled, to clear it from the shade later. */
let lastAlarmId: string | null = null;
const listeners = new Set<() => void>();

// Scheduling is async; a promise chain keeps cancel/schedule calls in order
// so quick +15s taps never leave a stale notification behind.
let queue: Promise<void> = Promise.resolve();
function enqueue(task: () => Promise<void>) {
  queue = queue.then(task).catch((e) => console.warn('Rest timer notification error', e));
}

function emit() {
  listeners.forEach((l) => l());
}

function persist() {
  setSetting(STORAGE_KEY, state ? JSON.stringify({ ...state, notificationId }) : null);
}

/** Cancels the pending notification and schedules one for the current state. */
function reschedule() {
  RestSound?.cancel();
  if (state && state.endAt > Date.now()) RestSound?.schedule(state.endAt);
  enqueue(async () => {
    if (notificationId) {
      await Notifications.cancelScheduledNotificationAsync(notificationId);
      notificationId = null;
    }
    if (state && state.endAt > Date.now()) {
      notificationId = await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Recupero finito',
          body: state.label ? `Prossima serie: ${state.label}` : 'Si riparte!',
          // The sound is played by RestSound on the media stream.
          sound: false,
          priority: Notifications.AndroidNotificationPriority.MAX,
          vibrate: [0, 400, 200, 400],
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: state.endAt,
          channelId: CHANNEL_ID,
          delivery: 'alarmClock',
        },
      });
      lastAlarmId = notificationId;
    }
    persist();
  });
}

export function startRest(seconds: number, label: string | null) {
  state = { endAt: Date.now() + seconds * 1000, duration: seconds, label };
  emit();
  // Clear the previous "rest finished" notification from the shade (only that
  // one: the ongoing workout notification must stay).
  if (lastAlarmId) Notifications.dismissNotificationAsync(lastAlarmId).catch(() => {});
  reschedule();
}

/** Adds or removes seconds from the running timer. */
export function adjustRest(deltaSec: number) {
  if (!state) return;
  const endAt = Math.max(Date.now() + 1000, state.endAt + deltaSec * 1000);
  state = { ...state, endAt, duration: Math.max(1, state.duration + deltaSec) };
  emit();
  reschedule();
}

export function stopRest() {
  if (!state) return;
  state = null;
  emit();
  reschedule();
}

export function getRest(): RestTimer | null {
  return state;
}

/** Calls `listener` on every timer change; returns the unsubscribe function. */
export function subscribeRest(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Subscribes a component to the timer state. */
export function useRestTimer(): RestTimer | null {
  return useSyncExternalStore(subscribeRest, () => state);
}

/** Current time, refreshed every `intervalMs` while `active` is true. */
export function useNow(intervalMs = 250, active = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const tick = () => setNow(Date.now());
    // Refresh right away (async) so a newly activated clock is never stale.
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, intervalMs);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [intervalMs, active]);
  return now;
}

/**
 * Called once at startup: notification handler, Android channel, permission
 * request and restore of a timer that was running when the app was closed.
 */
export async function setupNotifications() {
  Notifications.setNotificationHandler({
    // Also ring when the app is in the foreground.
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });

  await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: 'Timer di recupero',
    description: 'Suona quando finisce il recupero tra le serie',
    importance: AndroidImportance.MAX,
    sound: null,
    enableVibrate: true,
    vibrationPattern: [0, 400, 200, 400],
    lockscreenVisibility: AndroidNotificationVisibility.PUBLIC,
  });
  // Drop the channels of earlier sounds, so settings show only the current one.
  for (const id of OLD_CHANNEL_IDS) {
    await Notifications.deleteNotificationChannelAsync(id).catch(() => {});
  }

  const perm = await Notifications.getPermissionsAsync();
  if (!perm.granted && perm.canAskAgain) {
    await Notifications.requestPermissionsAsync();
  }

  const saved = getSetting(STORAGE_KEY);
  if (saved && !state) {
    try {
      const parsed = JSON.parse(saved) as RestTimer & { notificationId: string | null };
      if (parsed.endAt > Date.now()) {
        state = { endAt: parsed.endAt, duration: parsed.duration, label: parsed.label };
        notificationId = parsed.notificationId;
        emit();
      } else {
        setSetting(STORAGE_KEY, null);
      }
    } catch {
      setSetting(STORAGE_KEY, null);
    }
  }
}
