import { db } from './db';

/**
 * History, records and personal-record (PR) detection.
 * Only completed working sets (done = 1, warmup = 0) count anywhere in this module.
 */

/** Estimated one-rep max (Epley), adjusted for RIR: reps + RIR = reps to failure. */
export function e1rm(weight: number | null, reps: number | null, rir: number | null): number | null {
  if (!weight || weight <= 0 || !reps || reps <= 0) return null;
  const toFailure = reps + Math.max(0, rir ?? 0);
  if (toFailure <= 1) return weight;
  return weight * (1 + toFailure / 30);
}

/** Volume in kg (weight × reps) of the completed working sets; warm-ups and open sets do not count. */
export function setsVolume(sets: { weight: number | null; reps: number | null; done: number; warmup: number }[]): number {
  return sets.reduce((sum, s) => (s.done && !s.warmup ? sum + (s.weight ?? 0) * (s.reps ?? 0) : sum), 0);
}

// ---------------------------------------------------------------------------
// Workout history
// ---------------------------------------------------------------------------

export type WorkoutSummary = {
  id: number;
  name: string;
  routine_id: number | null;
  /** Position of the routine, used to pick its color; null for free workouts. */
  routine_position: number | null;
  started_at: number;
  ended_at: number;
  exercises: number;
  sets: number;
  /** Sum of weight × reps over completed sets, in kg. */
  volume: number;
};

export function listWorkoutSummaries(): WorkoutSummary[] {
  return db.getAllSync<WorkoutSummary>(
    `SELECT w.id, w.name, w.routine_id, r.position AS routine_position, w.started_at, w.ended_at,
            COUNT(DISTINCT wi.id) AS exercises,
            COUNT(s.id) AS sets,
            COALESCE(SUM(COALESCE(s.weight, 0) * COALESCE(s.reps, 0)), 0) AS volume
     FROM workouts w
     LEFT JOIN routines r ON r.id = w.routine_id
     LEFT JOIN workout_items wi ON wi.workout_id = w.id
     LEFT JOIN sets s ON s.item_id = wi.id AND s.done = 1 AND s.warmup = 0
     WHERE w.ended_at IS NOT NULL
     GROUP BY w.id
     ORDER BY w.started_at DESC`,
  );
}

// ---------------------------------------------------------------------------
// Per-exercise history and records
// ---------------------------------------------------------------------------

export type HistorySet = {
  set_id: number;
  workout_id: number;
  started_at: number;
  idx: number;
  weight: number | null;
  reps: number | null;
  rir: number | null;
};

/** All completed sets of an exercise, oldest first. */
export function exerciseSets(exerciseId: number): HistorySet[] {
  return db.getAllSync<HistorySet>(
    `SELECT s.id AS set_id, w.id AS workout_id, w.started_at, s.idx, s.weight, s.reps, s.rir
     FROM sets s
     JOIN workout_items wi ON wi.id = s.item_id
     JOIN workouts w ON w.id = wi.workout_id
     WHERE wi.exercise_id = ? AND s.done = 1 AND s.warmup = 0
     ORDER BY w.started_at, wi.position, s.idx`,
    exerciseId,
  );
}

export type RecordEntry = { value: number; set: HistorySet };

export type Records = {
  /** Heaviest weight lifted (extra load for body-weight exercises). */
  maxWeight?: RecordEntry;
  /** Best RIR-adjusted estimated 1RM. */
  bestE1rm?: RecordEntry;
  /** Most reps in a single set. */
  maxReps?: RecordEntry;
  /** Best weight × reps in a single set. */
  bestSetVolume?: RecordEntry;
};

export function computeRecords(sets: HistorySet[]): Records {
  const rec: Records = {};
  const better = (key: keyof Records, value: number | null, set: HistorySet) => {
    if (value == null || value <= 0) return;
    const cur = rec[key];
    if (!cur || value > cur.value) rec[key] = { value, set };
  };
  for (const s of sets) {
    better('maxWeight', s.weight, s);
    better('bestE1rm', e1rm(s.weight, s.reps, s.rir), s);
    better('maxReps', s.reps, s);
    better('bestSetVolume', s.weight != null && s.reps != null ? s.weight * s.reps : null, s);
  }
  return rec;
}

export type ExerciseOverview = {
  exercise_id: number;
  name: string;
  bodyweight: number;
  sessions: number;
  last: number;
  records: Records;
};

/** Every exercise with at least one completed set, most recently trained first. */
export function exerciseOverviews(): ExerciseOverview[] {
  const exercises = db.getAllSync<{ id: number; name: string; bodyweight: number }>(
    `SELECT DISTINCT e.id, e.name, e.bodyweight FROM exercises e
     JOIN workout_items wi ON wi.exercise_id = e.id
     JOIN sets s ON s.item_id = wi.id AND s.done = 1 AND s.warmup = 0`,
  );
  return exercises
    .map((e) => {
      const sets = exerciseSets(e.id);
      return {
        exercise_id: e.id,
        name: e.name,
        bodyweight: e.bodyweight,
        sessions: new Set(sets.map((s) => s.workout_id)).size,
        last: sets.length ? sets[sets.length - 1].started_at : 0,
        records: computeRecords(sets),
      };
    })
    .sort((a, b) => b.last - a.last);
}

export type SessionPoint = { workout_id: number; started_at: number; sets: HistorySet[]; bestE1rm: number | null; maxReps: number };

/** History grouped by workout, oldest first, with the best e1RM of each session. */
export function exerciseSessions(exerciseId: number): SessionPoint[] {
  const byWorkout = new Map<number, SessionPoint>();
  for (const s of exerciseSets(exerciseId)) {
    let p = byWorkout.get(s.workout_id);
    if (!p) {
      p = { workout_id: s.workout_id, started_at: s.started_at, sets: [], bestE1rm: null, maxReps: 0 };
      byWorkout.set(s.workout_id, p);
    }
    p.sets.push(s);
    const est = e1rm(s.weight, s.reps, s.rir);
    if (est != null && (p.bestE1rm == null || est > p.bestE1rm)) p.bestE1rm = est;
    p.maxReps = Math.max(p.maxReps, s.reps ?? 0);
  }
  return [...byWorkout.values()];
}

// ---------------------------------------------------------------------------
// PR detection while logging
// ---------------------------------------------------------------------------

/** One record a set beats. `kind` says which: the load (weight, or added weight on body-weight
 *  work), the estimated 1RM, or the reps (body-weight work only). */
export type PRHit = { kind: 'weight' | 'e1rm' | 'reps'; label: string; value: string };

/**
 * Checks whether a just-completed set beats the exercise's previous records.
 * Returns nothing for an exercise's first workout, where every set would
 * trivially be a "record".
 */
export function detectPRs(setId: number): PRHit[] {
  const current = db.getFirstSync<{
    exercise_id: number;
    workout_id: number;
    bodyweight: number;
    weight: number | null;
    reps: number | null;
    rir: number | null;
  }>(
    `SELECT wi.exercise_id, wi.workout_id, e.bodyweight, s.weight, s.reps, s.rir FROM sets s
     JOIN workout_items wi ON wi.id = s.item_id
     JOIN exercises e ON e.id = wi.exercise_id
     WHERE s.id = ? AND s.done = 1 AND s.warmup = 0`,
    setId,
  );
  if (!current) return [];
  // The records of every other completed working set of the exercise, in one query.
  // bestE1rm is e1rm() written in SQL: reps to failure = reps + RIR (never below 0).
  const prev = db.getFirstSync<{ other_workout: number | null; max_weight: number | null; best_e1rm: number | null; max_reps: number | null }>(
    `SELECT MAX(wi.workout_id != ?) AS other_workout,
            MAX(CASE WHEN s.weight > 0 THEN s.weight END) AS max_weight,
            MAX(CASE WHEN s.weight > 0 AND s.reps > 0 THEN
                  CASE WHEN s.reps + MAX(0, COALESCE(s.rir, 0)) <= 1 THEN s.weight
                       ELSE s.weight * (1 + (s.reps + MAX(0, COALESCE(s.rir, 0))) / 30.0) END
                END) AS best_e1rm,
            MAX(CASE WHEN s.reps > 0 THEN s.reps END) AS max_reps
     FROM sets s JOIN workout_items wi ON wi.id = s.item_id
     WHERE wi.exercise_id = ? AND s.done = 1 AND s.warmup = 0 AND s.id != ?`,
    current.workout_id,
    current.exercise_id,
    setId,
  );
  // An exercise's first workout: every set would trivially be a "record".
  if (!prev?.other_workout) return [];

  const hits: PRHit[] = [];
  const beats = (record: number | null, value: number | null) => value != null && value > 0 && (record == null || value > record);

  const est = e1rm(current.weight, current.reps, current.rir);
  if (beats(prev.max_weight, current.weight)) {
    hits.push({ kind: 'weight', label: current.bodyweight ? 'Zavorra massima' : 'Peso massimo', value: `${round(current.weight!)} kg` });
  }
  if (beats(prev.best_e1rm, est)) {
    hits.push({ kind: 'e1rm', label: '1RM stimato', value: `${round(est!)} kg` });
  }
  // Rep records only matter for body-weight work; for loaded lifts they would
  // fire every time the weight drops.
  if (current.bodyweight && beats(prev.max_reps, current.reps)) {
    hits.push({ kind: 'reps', label: 'Ripetizioni massime', value: `${current.reps}` });
  }
  return hits;
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}

// ---------------------------------------------------------------------------
// Records of a whole workout, and the weekly streak
// ---------------------------------------------------------------------------

/**
 * Exercises where this workout beat the earlier ones (same rules as detectPRs,
 * checked over all the workout's completed sets). A first workout of an exercise
 * does not count.
 */
export function workoutRecordExercises(workoutId: number): string[] {
  const rows = db.getAllSync<{ id: number; name: string; bodyweight: number }>(
    `SELECT DISTINCT e.id, e.name, e.bodyweight FROM exercises e
     JOIN workout_items wi ON wi.exercise_id = e.id
     WHERE wi.workout_id = ?`,
    workoutId,
  );
  const names: string[] = [];
  for (const ex of rows) {
    const all = exerciseSets(ex.id);
    const mine = all.filter((s) => s.workout_id === workoutId);
    const others = all.filter((s) => s.workout_id !== workoutId);
    if (mine.length === 0 || others.length === 0) continue;
    const prev = computeRecords(others);
    const now = computeRecords(mine);
    const beats = (key: keyof Records) => {
      const v = now[key]?.value;
      return v != null && (!prev[key] || v > prev[key]!.value);
    };
    if (beats('maxWeight') || beats('bestE1rm') || (ex.bodyweight && beats('maxReps'))) names.push(ex.name);
  }
  return names;
}

/** Monday 00:00 of the week containing the timestamp. */
function weekStart(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d.getTime();
}

/**
 * Consecutive weeks (Monday to Sunday) with at least one finished workout.
 * The current week counts when it already has one; until then the streak is
 * still alive and counts the weeks before it.
 */
export function weeklyStreak(now = Date.now()): number {
  const rows = db.getAllSync<{ started_at: number }>('SELECT started_at FROM workouts WHERE ended_at IS NOT NULL');
  const weeks = new Set(rows.map((r) => weekStart(r.started_at)));
  const cursor = new Date(weekStart(now));
  if (!weeks.has(cursor.getTime())) cursor.setDate(cursor.getDate() - 7);
  let n = 0;
  while (weeks.has(cursor.getTime())) {
    n++;
    cursor.setDate(cursor.getDate() - 7);
  }
  return n;
}
