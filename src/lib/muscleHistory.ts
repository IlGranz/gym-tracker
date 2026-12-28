import { db } from './db';
import { dayOf, dayOfKey } from './days';
import { dbChangeCount } from './repo';

/** Everything the muscle map needs from the past, read once: moving through time only computes. */
export type LoggedSet = {
  exercise: number;
  workout: number;
  day: number;
  weight: number | null;
  reps: number | null;
  rir: number | null;
};
export type History = {
  /** Completed working sets of finished workouts, oldest first. */
  sets: LoggedSet[];
  exercises: Map<number, { id: number; name: string; bodyweight: boolean }>;
  /** Body weight by day, oldest first. */
  weights: { day: number; kg: number }[];
  /** Days with a workout, oldest first. */
  days: number[];
};
let cached: { changes: number; history: History } | null = null;
/** Needed only when the database itself is replaced, as the tests do. */
export const forgetHistory = () => {
  cached = null;
};

/** The same object until something is written in the database (workouts, measurements or settings). */
export function loadHistory(): History {
  const changes = dbChangeCount();
  if (cached?.changes === changes) return cached.history;
  const sets = db
    .getAllSync<Omit<LoggedSet, 'day'> & { started_at: number }>(
      `SELECT wi.exercise_id AS exercise, w.id AS workout, w.started_at, s.weight, s.reps, s.rir
       FROM sets s JOIN workout_items wi ON wi.id = s.item_id JOIN workouts w ON w.id = wi.workout_id
       WHERE s.done = 1 AND s.warmup = 0 AND w.ended_at IS NOT NULL
       ORDER BY w.started_at, wi.position, s.idx`,
    )
    .map(({ started_at, ...s }) => ({ ...s, day: dayOf(started_at) }));
  const exercises = new Map(
    db
      .getAllSync<{ id: number; name: string; bodyweight: number }>('SELECT id, name, bodyweight FROM exercises')
      .map((e) => [e.id, { ...e, bodyweight: !!e.bodyweight }]),
  );
  // One value per day: the last one saved.
  const weights = new Map(
    db
      .getAllSync<{ date: string; weight: number }>('SELECT date, weight FROM measurements WHERE weight IS NOT NULL ORDER BY date, id')
      .map((m) => [dayOfKey(m.date), m.weight]),
  );
  const history: History = {
    sets,
    exercises,
    weights: [...weights].map(([day, kg]) => ({ day, kg })),
    days: [...new Set(sets.map((s) => s.day))],
  };
  cached = { changes, history };
  return history;
}

/** Index of the first item on `day` or later, in a list sorted by day. */
export function firstFrom(list: { day: number }[], day: number): number {
  let from = 0,
    to = list.length;
  while (from < to) {
    const middle = (from + to) >> 1;
    if (list[middle].day < day) from = middle + 1;
    else to = middle;
  }
  return from;
}

/** Body weight of a day, or the closest earlier one within `lookback` days (`estimated`). Never a later one. */
export function bodyweightAt(weights: History['weights'], day: number, lookback = 14): { kg: number; estimated: boolean } | null {
  const found = weights[firstFrom(weights, day + 1) - 1];
  return found && day - found.day <= lookback ? { kg: found.kg, estimated: found.day !== day } : null;
}
