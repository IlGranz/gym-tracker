import { AppState } from 'react-native';
import WorkoutNotification, { type WorkoutAction, type WorkoutNotificationState } from '../../modules/workout-notification';
import { fmtNum } from './format';
import { activeWorkout, previousSets, setDone, updateSet, workoutItems, workoutSets } from './repo';
import { adjustRest, getRest, startRest, stopRest, subscribeRest } from './timer';
import type { SetRow, WorkoutItem } from './types';

/**
 * Ongoing Android notification for the workout in progress (Hevy style):
 * the next set with "Completa la serie", or the rest countdown with "Salta",
 * "-15s" and "+15s". JS keeps its state up to date for the whole workout; the
 * native side posts it only while the app is in the background, and the
 * buttons work without opening the app.
 */

// ---------------------------------------------------------------------------
// Workout data changed outside the workout screen (notification buttons)
// ---------------------------------------------------------------------------

const dataListeners = new Set<() => void>();

/** Called after a notification button changed the workout; returns the unsubscribe function. */
export function onWorkoutDataChanged(listener: () => void): () => void {
  dataListeners.add(listener);
  return () => {
    dataListeners.delete(listener);
  };
}

// ---------------------------------------------------------------------------
// Next set
// ---------------------------------------------------------------------------

type NextSet = {
  set: SetRow;
  item: WorkoutItem;
  /** 1-based position of the set within its exercise, and the exercise's set count. */
  number: number;
  count: number;
  /** Values typed in the app, or last session's as a fallback (like a tap on ✓). */
  weight: number | null;
  reps: number | null;
  rir: number | null;
};

/** The next working set to do; warm-ups stay out of the notification. */
function findNextSet(workoutId: number): NextSet | null {
  const items = workoutItems(workoutId);
  const sets = workoutSets(workoutId).filter((s) => !s.warmup);
  const set = sets.find((s) => !s.done);
  if (!set) return null;
  const item = items.find((i) => i.id === set.item_id);
  if (!item) return null;
  const itemSets = sets.filter((s) => s.item_id === item.id);
  const number = itemSets.findIndex((s) => s.id === set.id);
  const prev = previousSets(item.exercise_id, workoutId)[number];
  return {
    set,
    item,
    number: number + 1,
    count: itemSets.length,
    weight: set.weight ?? prev?.weight ?? null,
    reps: set.reps ?? prev?.reps ?? null,
    rir: set.rir ?? prev?.rir ?? null,
  };
}

/** "30 kg × 5 ripetizioni", "corpo libero × 8 ripetizioni", "" when reps are unknown. */
function loadText(n: NextSet): string {
  if (n.reps == null) return '';
  const reps = `${n.reps} ripetizion${n.reps === 1 ? 'e' : 'i'}`;
  if (n.weight != null && n.weight > 0) {
    return n.item.bodyweight ? `corpo libero +${fmtNum(n.weight)} kg × ${reps}` : `${fmtNum(n.weight)} kg × ${reps}`;
  }
  return n.item.bodyweight ? `corpo libero × ${reps}` : reps;
}

function buildState(workoutId: number): WorkoutNotificationState {
  const next = findNextSet(workoutId);
  const load = next ? loadText(next) : '';
  const rest = getRest();
  const resting = rest != null && rest.endAt > Date.now();
  return {
    setTitle: next?.item.name ?? null,
    setText: next ? `Serie ${next.number}/${next.count}${load ? ` · ${load}` : ''}` : null,
    canComplete: next?.reps != null,
    restTitle: resting ? (next?.item.name ?? 'Recupero') : null,
    restText: resting
      ? next
        ? `Avanti: serie ${next.number} di ${next.count}${load ? ` (${load})` : ''}`
        : 'Tutte le serie fatte: puoi terminare l’allenamento'
      : null,
    restEndAt: resting ? rest.endAt : 0,
    restDuration: resting ? rest.duration : 0,
  };
}

// ---------------------------------------------------------------------------
// Notification
// ---------------------------------------------------------------------------

/** Shows the notification for the active workout, or removes it. */
export function refreshWorkoutNotification() {
  if (!WorkoutNotification) return;
  try {
    const workout = activeWorkout();
    if (!workout) WorkoutNotification.hide();
    else WorkoutNotification.show(buildState(workout.id));
  } catch (e) {
    console.warn('Workout notification error', e);
  }
}

/** Marks the next set done with its values and starts its rest, as the ✓ button does. */
function completeNextSet() {
  const workout = activeWorkout();
  if (!workout) return;
  const next = findNextSet(workout.id);
  if (!next || next.reps == null) return;
  updateSet(next.set.id, { weight: next.weight, reps: next.reps, rir: next.rir });
  setDone(next.set.id, true);
  const after = findNextSet(workout.id);
  startRest(next.item.rest_sec, after?.item.name ?? null);
}

function handleAction(action: WorkoutAction) {
  switch (action) {
    case 'complete':
      completeNextSet();
      break;
    case 'skip':
      stopRest();
      break;
    case 'minus':
      adjustRest(-15);
      break;
    case 'plus':
      adjustRest(15);
      break;
  }
  dataListeners.forEach((l) => l());
  refreshWorkoutNotification();
}

let started = false;

/** Called once at startup, after the database and the rest timer are ready. */
export function startWorkoutNotification() {
  if (!WorkoutNotification || started) return;
  started = true;
  WorkoutNotification.addListener('onAction', ({ action }) => handleAction(action));
  // Taps that arrived while the app was not running.
  WorkoutNotification.consumePendingActions().forEach(handleAction);
  subscribeRest(refreshWorkoutNotification);
  AppState.addEventListener('change', refreshWorkoutNotification);
  refreshWorkoutNotification();
}
