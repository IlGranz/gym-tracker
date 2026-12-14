import { db, initDb } from '../src/lib/db';
import { ensureExercise } from '../src/lib/repo';
import { resetTestDb } from './sqlite-node';

/** A fresh in-memory database with the app's schema and seed routines. */
export function freshDb() {
  resetTestDb();
  initDb();
}

/** Local timestamp of a calendar day and time, independent of the machine's time zone. */
export function local(y: number, month: number, d: number, hh = 18, mm = 0): number {
  return new Date(y, month - 1, d, hh, mm).getTime();
}

export type SetSpec = { weight?: number | null; reps?: number | null; rir?: number | null; warmup?: boolean; done?: boolean };

export type ItemSpec = { exercise: string; bodyweight?: boolean; targetRir?: string | null; rest?: number; sets: SetSpec[] };

/**
 * Writes a workout straight into the database, bypassing the logging screens.
 * Sets are numbered in the given order; finished unless `ended` is null.
 */
export function logWorkout(
  startedAt: number,
  items: ItemSpec[],
  opts: { name?: string; routineId?: number | null; ended?: number | null; block?: string | null } = {},
): number {
  const ended = opts.ended === undefined ? startedAt + 60 * 60000 : opts.ended;
  const workoutId = db.runSync(
    'INSERT INTO workouts (routine_id, name, block, started_at, ended_at) VALUES (?, ?, ?, ?, ?)',
    opts.routineId ?? null,
    opts.name ?? 'Allenamento libero',
    opts.block ?? null,
    startedAt,
    ended,
  ).lastInsertRowId;
  items.forEach((it, position) => {
    const exerciseId = ensureExercise(it.exercise, !!it.bodyweight);
    const itemId = db.runSync(
      'INSERT INTO workout_items (workout_id, exercise_id, position, target_rir, rest_sec) VALUES (?, ?, ?, ?, ?)',
      workoutId,
      exerciseId,
      position,
      it.targetRir ?? null,
      it.rest ?? 120,
    ).lastInsertRowId;
    it.sets.forEach((s, idx) => {
      const done = s.done ?? true;
      db.runSync(
        'INSERT INTO sets (item_id, idx, weight, reps, rir, done, done_at, warmup) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        itemId,
        idx,
        s.weight ?? null,
        s.reps ?? null,
        s.rir ?? null,
        done ? 1 : 0,
        done ? startedAt + (idx + 1) * 60000 : null,
        s.warmup ? 1 : 0,
      );
    });
  });
  return workoutId;
}

export function exerciseId(name: string): number {
  return db.getFirstSync<{ id: number }>('SELECT id FROM exercises WHERE name = ?', name)!.id;
}
