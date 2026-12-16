import { useSyncExternalStore } from 'react';
import { detectPRs, type PRHit } from './stats';

/**
 * The record medals of the workout in progress: which completed sets beat a record when they
 * were ticked, kept only for this session (in memory, cleared when the workout ends). A medal is
 * the record of that moment: a later, heavier set does not take it away from an earlier one.
 * A set loses its medal when it is unticked, and is checked again when its values are corrected.
 */
export type RecordMark = {
  /** The load itself is the record: the weight is shown in gold. */
  weight: boolean;
  /** Set when the medal came from ticking the set (it lands with a small bounce); 0 after a correction. */
  reveal: number;
};

const marks = new Map<number, RecordMark>();
const listeners = new Set<() => void>();
let reveals = 0;

const emit = () => listeners.forEach((l) => l());

/** The medal for these record hits, or null when there are none. */
export function markOf(hits: PRHit[], reveal: boolean): RecordMark | null {
  if (hits.length === 0) return null;
  return { weight: hits.some((h) => h.kind === 'weight'), reveal: reveal ? ++reveals : 0 };
}

/** Sets (or clears, with null) the medal of a set. */
export function setRecordMark(setId: number, mark: RecordMark | null) {
  const had = marks.get(setId);
  if (!mark && !had) return;
  if (mark && had && !mark.reveal && had.weight === mark.weight) return;
  if (mark) marks.set(setId, mark);
  else marks.delete(setId);
  emit();
}

/** After a correction of a completed set: its medal follows the corrected values, without a bounce. */
export function recheckRecordMark(setId: number) {
  setRecordMark(setId, markOf(detectPRs(setId), false));
}

/** The workout ended (saved or discarded): no medal survives it. */
export function clearRecordMarks() {
  if (marks.size === 0) return;
  marks.clear();
  emit();
}

export function getRecordMark(setId: number): RecordMark | undefined {
  return marks.get(setId);
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** The medal of one set, rendering again when it changes. */
export function useRecordMark(setId: number): RecordMark | undefined {
  return useSyncExternalStore(subscribe, () => marks.get(setId));
}
