import { db } from './db';
import type { Exercise, Measurement, MeasurementField, Routine, RoutineItem, SetRow, Workout, WorkoutItem } from './types';

// ---------------------------------------------------------------------------
// Settings (simple key/value store)
// ---------------------------------------------------------------------------

/** '1' keeps the screen on during a workout. */
export const SETTING_KEEP_AWAKE = 'keep_awake';

export function getSetting(key: string): string | null {
  return db.getFirstSync<{ value: string | null }>('SELECT value FROM settings WHERE key = ?', key)?.value ?? null;
}

export function setSetting(key: string, value: string | null) {
  db.runSync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key,
    value,
  );
}

// ---------------------------------------------------------------------------
// Exercises
// ---------------------------------------------------------------------------

export function listExercises(): Exercise[] {
  return db.getAllSync<Exercise>('SELECT * FROM exercises ORDER BY name COLLATE NOCASE');
}

export function getExercise(id: number): Exercise | null {
  return db.getFirstSync<Exercise>('SELECT * FROM exercises WHERE id = ?', id);
}

/** Returns the id of the exercise with this name, creating it if needed. */
export function ensureExercise(name: string, bodyweight = false, restSec = 120): number {
  const trimmed = name.trim();
  const existing = db.getFirstSync<{ id: number }>('SELECT id FROM exercises WHERE name = ?', trimmed);
  if (existing) return existing.id;
  return db.runSync(
    'INSERT INTO exercises (name, bodyweight, rest_sec) VALUES (?, ?, ?)',
    trimmed,
    bodyweight ? 1 : 0,
    restSec,
  ).lastInsertRowId;
}

/** Thrown by updateExercise when another exercise already has the new name. */
export class DuplicateExerciseError extends Error {
  constructor(name: string) {
    super(`Esiste già un esercizio chiamato «${name}». Scegli un altro nome.`);
    this.name = 'DuplicateExerciseError';
  }
}

/** Changes an exercise. A name already used by another exercise throws DuplicateExerciseError. */
export function updateExercise(id: number, patch: Partial<Pick<Exercise, 'name' | 'bodyweight' | 'rest_sec'>>) {
  const cur = getExercise(id);
  if (!cur) return;
  const next = { ...cur, ...patch };
  // Names are unique regardless of case (the column is COLLATE NOCASE).
  const taken = db.getFirstSync('SELECT 1 FROM exercises WHERE name = ? AND id != ?', next.name.trim(), id);
  if (taken) throw new DuplicateExerciseError(next.name.trim());
  db.runSync(
    'UPDATE exercises SET name = ?, bodyweight = ?, rest_sec = ? WHERE id = ?',
    next.name.trim(),
    next.bodyweight,
    next.rest_sec,
    id,
  );
}

// ---------------------------------------------------------------------------
// Routines
// ---------------------------------------------------------------------------

export function listRoutines(): Routine[] {
  return db.getAllSync<Routine>('SELECT * FROM routines ORDER BY position, id');
}

/** Every routine, in order, with its exercise count and total planned sets (one query). */
export function listRoutinesWithSizes(): (Routine & { exercises: number; sets: number })[] {
  return db.getAllSync<Routine & { exercises: number; sets: number }>(
    `SELECT r.*, COUNT(ri.id) AS exercises, COALESCE(SUM(ri.sets), 0) AS sets
     FROM routines r LEFT JOIN routine_items ri ON ri.routine_id = r.id
     GROUP BY r.id ORDER BY r.position, r.id`,
  );
}

export function getRoutine(id: number): Routine | null {
  return db.getFirstSync<Routine>('SELECT * FROM routines WHERE id = ?', id);
}

export function routineItems(routineId: number): RoutineItem[] {
  return db.getAllSync<RoutineItem>(
    `SELECT ri.*, e.name, e.bodyweight
     FROM routine_items ri JOIN exercises e ON e.id = ri.exercise_id
     WHERE ri.routine_id = ? ORDER BY ri.position, ri.id`,
    routineId,
  );
}

export function createRoutine(name: string): number {
  const pos = db.getFirstSync<{ p: number }>('SELECT COALESCE(MAX(position), -1) + 1 AS p FROM routines')!.p;
  return db.runSync('INSERT INTO routines (name, position) VALUES (?, ?)', name.trim(), pos).lastInsertRowId;
}

export function renameRoutine(id: number, name: string) {
  db.runSync('UPDATE routines SET name = ? WHERE id = ?', name.trim(), id);
}

/** Deletes a routine. Past workouts keep their data but lose the link. */
export function deleteRoutine(id: number) {
  setSetting('muscles.week.' + id, null);
  db.runSync('DELETE FROM routines WHERE id = ?', id);
}

/** Moves a routine up (-1) or down (+1) in the list. */
export function moveRoutine(id: number, dir: -1 | 1) {
  swapPositions(listRoutines(), id, dir, 'routines');
}

export function addRoutineItem(routineId: number, exerciseId: number) {
  const ex = getExercise(exerciseId);
  const pos = db.getFirstSync<{ p: number }>(
    'SELECT COALESCE(MAX(position), -1) + 1 AS p FROM routine_items WHERE routine_id = ?',
    routineId,
  )!.p;
  db.runSync(
    'INSERT INTO routine_items (routine_id, exercise_id, position, sets, target_rir, rest_sec) VALUES (?, ?, ?, 2, NULL, ?)',
    routineId,
    exerciseId,
    pos,
    ex?.rest_sec ?? 120,
  );
}

export function updateRoutineItem(id: number, patch: Partial<Pick<RoutineItem, 'sets' | 'target_rir' | 'rest_sec'>>) {
  const cur = db.getFirstSync<RoutineItem>('SELECT * FROM routine_items WHERE id = ?', id);
  if (!cur) return;
  const next = { ...cur, ...patch };
  db.runSync(
    'UPDATE routine_items SET sets = ?, target_rir = ?, rest_sec = ? WHERE id = ?',
    Math.max(1, next.sets),
    next.target_rir,
    next.rest_sec,
    id,
  );
}

export function deleteRoutineItem(id: number) {
  db.runSync('DELETE FROM routine_items WHERE id = ?', id);
}

/** Swaps an item with its neighbour; dir is -1 (up) or +1 (down). */
export function moveRoutineItem(routineId: number, itemId: number, dir: -1 | 1) {
  swapPositions(routineItems(routineId), itemId, dir, 'routine_items');
}

// ---------------------------------------------------------------------------
// Workouts
// ---------------------------------------------------------------------------

export function getWorkout(id: number): Workout | null {
  return db.getFirstSync<Workout>('SELECT * FROM workouts WHERE id = ?', id);
}

const activeListeners = new Set<() => void>();

/** Calls `listener` when a workout starts, ends or is deleted; returns the unsubscribe function. */
export function onActiveWorkoutChanged(listener: () => void): () => void {
  activeListeners.add(listener);
  return () => {
    activeListeners.delete(listener);
  };
}

function emitActiveWorkoutChanged() {
  activeListeners.forEach((l) => l());
}

/**
 * Rows changed in the database since it was opened (SQLite's total_changes()).
 * Screens compare it on focus to skip re-reading data that did not change.
 */
export function dbChangeCount(): number {
  return db.getFirstSync<{ n: number }>('SELECT total_changes() AS n')!.n;
}

/** The workout currently in progress, if any. */
export function activeWorkout(): Workout | null {
  return db.getFirstSync<Workout>('SELECT * FROM workouts WHERE ended_at IS NULL ORDER BY started_at DESC LIMIT 1');
}

/** Start time of the latest finished workout for each routine id. */
export function lastWorkoutByRoutine(): Map<number, number> {
  const rows = db.getAllSync<{ routine_id: number; last: number }>(
    `SELECT routine_id, MAX(started_at) AS last FROM workouts
     WHERE routine_id IS NOT NULL AND ended_at IS NOT NULL GROUP BY routine_id`,
  );
  return new Map(rows.map((r) => [r.routine_id, r.last]));
}

/**
 * The routine to do next: the one after the routine of the latest finished workout, in
 * routine order, back to the first after the last. Free workouts are skipped; with no
 * routine workout yet it is the first routine. null when there are no routines.
 */
export function nextRoutineId(): number | null {
  const routines = listRoutines();
  if (routines.length === 0) return null;
  const last = db.getFirstSync<{ routine_id: number }>(
    `SELECT routine_id FROM workouts
     WHERE routine_id IS NOT NULL AND ended_at IS NOT NULL ORDER BY started_at DESC LIMIT 1`,
  );
  const i = last ? routines.findIndex((r) => r.id === last.routine_id) : -1;
  return routines[(i + 1) % routines.length].id;
}

/**
 * Starts a workout, copying the routine's exercises and creating empty sets.
 * Pass null for a free workout with no exercises yet.
 */
export function startWorkout(routineId: number | null): number {
  const routine = routineId != null ? getRoutine(routineId) : null;
  let workoutId = 0;
  db.withTransactionSync(() => {
    workoutId = db.runSync(
      'INSERT INTO workouts (routine_id, name, block, started_at) VALUES (?, ?, ?, ?)',
      routine?.id ?? null,
      routine?.name ?? 'Allenamento libero',
      getSetting('block'),
      Date.now(),
    ).lastInsertRowId;
    if (routine) {
      for (const item of routineItems(routine.id)) {
        const itemId = db.runSync(
          'INSERT INTO workout_items (workout_id, exercise_id, position, target_rir, rest_sec) VALUES (?, ?, ?, ?, ?)',
          workoutId,
          item.exercise_id,
          item.position,
          item.target_rir,
          item.rest_sec,
        ).lastInsertRowId;
        insertEmptySets(itemId, item.exercise_id, workoutId, item.sets);
      }
    }
  });
  emitActiveWorkoutChanged();
  return workoutId;
}

export function workoutItems(workoutId: number): WorkoutItem[] {
  return db.getAllSync<WorkoutItem>(
    `SELECT wi.*, e.name, e.bodyweight
     FROM workout_items wi JOIN exercises e ON e.id = wi.exercise_id
     WHERE wi.workout_id = ? ORDER BY wi.position, wi.id`,
    workoutId,
  );
}

/** All sets of a workout, ordered by exercise then set index. */
export function workoutSets(workoutId: number): SetRow[] {
  return db.getAllSync<SetRow>(
    `SELECT s.* FROM sets s JOIN workout_items wi ON wi.id = s.item_id
     WHERE wi.workout_id = ? ORDER BY wi.position, s.idx`,
    workoutId,
  );
}

export function addWorkoutItem(workoutId: number, exerciseId: number, sets = 2) {
  const ex = getExercise(exerciseId);
  const pos = db.getFirstSync<{ p: number }>(
    'SELECT COALESCE(MAX(position), -1) + 1 AS p FROM workout_items WHERE workout_id = ?',
    workoutId,
  )!.p;
  db.withTransactionSync(() => {
    const itemId = db.runSync(
      'INSERT INTO workout_items (workout_id, exercise_id, position, target_rir, rest_sec) VALUES (?, ?, ?, NULL, ?)',
      workoutId,
      exerciseId,
      pos,
      ex?.rest_sec ?? 120,
    ).lastInsertRowId;
    insertEmptySets(itemId, exerciseId, workoutId, sets);
  });
  markUnsynced(workoutId);
}

export function removeWorkoutItem(itemId: number) {
  const wid = workoutIdOfItem(itemId);
  db.runSync('DELETE FROM workout_items WHERE id = ?', itemId);
  if (wid) markUnsynced(wid);
}

export function moveWorkoutItem(workoutId: number, itemId: number, dir: -1 | 1) {
  swapPositions(workoutItems(workoutId), itemId, dir, 'workout_items');
  markUnsynced(workoutId);
}

export function updateWorkoutItem(itemId: number, patch: { target_rir?: string | null; rest_sec?: number }) {
  if (patch.target_rir !== undefined) {
    db.runSync('UPDATE workout_items SET target_rir = ? WHERE id = ?', patch.target_rir, itemId);
  }
  if (patch.rest_sec !== undefined) {
    db.runSync('UPDATE workout_items SET rest_sec = ? WHERE id = ?', patch.rest_sec, itemId);
  }
  // Rest and target RIR are columns of the sheet: resend the workout.
  const wid = workoutIdOfItem(itemId);
  if (wid) markUnsynced(wid);
}

/**
 * Ends a workout: drops sets that were never filled in, drops exercises left
 * without sets, and stores the end time.
 */
export function finishWorkout(workoutId: number, endedAt = Date.now()) {
  db.withTransactionSync(() => {
    db.runSync(
      `DELETE FROM sets WHERE done = 0 AND item_id IN (SELECT id FROM workout_items WHERE workout_id = ?)`,
      workoutId,
    );
    db.runSync(
      `DELETE FROM workout_items WHERE workout_id = ? AND id NOT IN (SELECT item_id FROM sets)`,
      workoutId,
    );
    db.runSync('UPDATE workouts SET ended_at = ?, synced = 0 WHERE id = ?', endedAt, workoutId);
  });
  emitActiveWorkoutChanged();
}

export function deleteWorkout(workoutId: number) {
  const w = getWorkout(workoutId);
  db.runSync('DELETE FROM workouts WHERE id = ?', workoutId);
  // Finished workouts may already be in Google Sheets: remember to remove them.
  if (w?.ended_at != null) queueDeletion('workouts', workoutId);
  else emitActiveWorkoutChanged();
}

export function markUnsynced(workoutId: number) {
  db.runSync('UPDATE workouts SET synced = 0 WHERE id = ?', workoutId);
}

// ---------------------------------------------------------------------------
// Sets
// ---------------------------------------------------------------------------

export function addSet(itemId: number) {
  const idx = db.getFirstSync<{ i: number }>(
    'SELECT COALESCE(MAX(idx), -1) + 1 AS i FROM sets WHERE item_id = ?',
    itemId,
  )!.i;
  db.runSync('INSERT INTO sets (item_id, idx) VALUES (?, ?)', itemId, idx);
  const wid = workoutIdOfItem(itemId);
  if (wid) markUnsynced(wid);
}

/** Adds a warm-up set after the exercise's other warm-ups, before its working sets. */
export function addWarmupSet(itemId: number) {
  db.withTransactionSync(() => {
    const idx = db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM sets WHERE item_id = ? AND warmup = 1', itemId)!.n;
    db.runSync('UPDATE sets SET idx = idx + 1 WHERE item_id = ? AND idx >= ?', itemId, idx);
    db.runSync('INSERT INTO sets (item_id, idx, warmup) VALUES (?, ?, 1)', itemId, idx);
  });
}

/** Deletes a set and renumbers the remaining sets of the same exercise. */
export function removeSet(setId: number) {
  const row = db.getFirstSync<{ item_id: number }>('SELECT item_id FROM sets WHERE id = ?', setId);
  if (!row) return;
  db.withTransactionSync(() => {
    db.runSync('DELETE FROM sets WHERE id = ?', setId);
    const rest = db.getAllSync<{ id: number }>('SELECT id FROM sets WHERE item_id = ? ORDER BY idx', row.item_id);
    rest.forEach((s, i) => db.runSync('UPDATE sets SET idx = ? WHERE id = ?', i, s.id));
  });
  const wid = workoutIdOfItem(row.item_id);
  if (wid) markUnsynced(wid);
}

export function updateSet(setId: number, values: { weight: number | null; reps: number | null; rir: number | null }) {
  db.runSync('UPDATE sets SET weight = ?, reps = ?, rir = ? WHERE id = ?', values.weight, values.reps, values.rir, setId);
  // Also when a past workout is edited and left without "Fatto".
  markSetUnsynced(setId);
}

export function setDone(setId: number, done: boolean) {
  db.runSync('UPDATE sets SET done = ?, done_at = ? WHERE id = ?', done ? 1 : 0, done ? Date.now() : null, setId);
  markSetUnsynced(setId);
}

/**
 * Completed working sets of an exercise from the most recent finished workout
 * other than `excludeWorkoutId`. Used as hints while logging.
 */
export function previousSets(exerciseId: number, excludeWorkoutId: number): SetRow[] {
  return lastCompletedSets(exerciseId, excludeWorkoutId, 0);
}

/**
 * Completed warm-ups of an exercise from the last finished workout (other than
 * `excludeWorkoutId`) in which it had any: a workout where they were skipped
 * does not reset them. A new workout starts with as many warm-ups, and they
 * are the hints shown next to them.
 */
export function previousWarmups(exerciseId: number, excludeWorkoutId: number): SetRow[] {
  return lastCompletedSets(exerciseId, excludeWorkoutId, 1);
}

/** Completed sets of one kind (warm-up 0 or 1) from the latest finished workout that has any. */
function lastCompletedSets(exerciseId: number, excludeWorkoutId: number, warmup: 0 | 1): SetRow[] {
  const last = db.getFirstSync<{ id: number }>(
    `SELECT wi.id FROM workout_items wi JOIN workouts w ON w.id = wi.workout_id
     WHERE wi.exercise_id = ? AND w.id != ? AND w.ended_at IS NOT NULL
       AND EXISTS (SELECT 1 FROM sets s WHERE s.item_id = wi.id AND s.done = 1 AND s.warmup = ?)
     ORDER BY w.started_at DESC LIMIT 1`,
    exerciseId,
    excludeWorkoutId,
    warmup,
  );
  if (!last) return [];
  return db.getAllSync<SetRow>('SELECT * FROM sets WHERE item_id = ? AND done = 1 AND warmup = ? ORDER BY idx', last.id, warmup);
}

/** Creates the empty sets of a new workout item: last time's warm-ups, then `sets` working sets. */
function insertEmptySets(itemId: number, exerciseId: number, workoutId: number, sets: number) {
  const warmups = previousWarmups(exerciseId, workoutId).length;
  for (let i = 0; i < warmups; i++) {
    db.runSync('INSERT INTO sets (item_id, idx, warmup) VALUES (?, ?, 1)', itemId, i);
  }
  for (let i = 0; i < sets; i++) {
    db.runSync('INSERT INTO sets (item_id, idx) VALUES (?, ?)', itemId, warmups + i);
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function workoutIdOfItem(itemId: number): number | null {
  return db.getFirstSync<{ workout_id: number }>('SELECT workout_id FROM workout_items WHERE id = ?', itemId)?.workout_id ?? null;
}

function markSetUnsynced(setId: number) {
  db.runSync(
    'UPDATE workouts SET synced = 0 WHERE id = (SELECT wi.workout_id FROM sets s JOIN workout_items wi ON wi.id = s.item_id WHERE s.id = ?)',
    setId,
  );
}

/** Moves one row of an ordered list up or down by rewriting all positions. */
function swapPositions(
  rows: { id: number }[],
  id: number,
  dir: -1 | 1,
  table: 'routines' | 'routine_items' | 'workout_items',
) {
  const i = rows.findIndex((r) => r.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= rows.length) return;
  const order = rows.map((r) => r.id);
  [order[i], order[j]] = [order[j], order[i]];
  db.withTransactionSync(() => {
    order.forEach((rowId, pos) => db.runSync(`UPDATE ${table} SET position = ? WHERE id = ?`, pos, rowId));
  });
}

// ---------------------------------------------------------------------------
// Body measurements (one entry per day)
// ---------------------------------------------------------------------------

export function listMeasurements(): Measurement[] {
  return db.getAllSync<Measurement>('SELECT * FROM measurements ORDER BY date DESC, id DESC');
}

export function getMeasurementByDate(date: string): Measurement | null {
  return db.getFirstSync<Measurement>('SELECT * FROM measurements WHERE date = ? ORDER BY id DESC LIMIT 1', date);
}

/** Saves the entry for a day, replacing any existing one for the same date. */
export function saveMeasurement(date: string, values: Record<MeasurementField, number | null>, notes: string | null) {
  const existing = getMeasurementByDate(date);
  const fields = MEASUREMENT_FIELDS.map((f) => f.key);
  const params = [...fields.map((k) => values[k]), notes];
  if (existing) {
    db.runSync(
      `UPDATE measurements SET ${fields.map((k) => `${k} = ?`).join(', ')}, notes = ?, synced = 0 WHERE id = ?`,
      ...params,
      existing.id,
    );
  } else {
    db.runSync(
      `INSERT INTO measurements (date, ${fields.join(', ')}, notes) VALUES (?, ${fields.map(() => '?').join(', ')}, ?)`,
      date,
      ...params,
    );
  }
}

export function deleteMeasurement(id: number) {
  const m = db.getFirstSync<{ date: string }>('SELECT date FROM measurements WHERE id = ?', id);
  db.runSync('DELETE FROM measurements WHERE id = ?', id);
  if (m) queueDeletion('measurements', m.date);
}

// ---------------------------------------------------------------------------
// Deletions waiting to be sent to Google Sheets
// ---------------------------------------------------------------------------

/** Workouts by id; measurements by date, since the measurements sheet has one row per day. */
export type PendingDeletions = { workouts: number[]; measurements: string[] };

const PENDING_DELETIONS_KEY = 'pending_deletions';

export function getPendingDeletions(): PendingDeletions {
  try {
    const raw = getSetting(PENDING_DELETIONS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<Record<keyof PendingDeletions, unknown[]>>;
      return {
        workouts: (p.workouts ?? []).filter((v): v is number => typeof v === 'number'),
        // Older versions stored measurement ids, which the measurements sheet does not know.
        measurements: (p.measurements ?? []).filter((v): v is string => typeof v === 'string'),
      };
    }
  } catch {
    // Corrupt value: start over.
  }
  return { workouts: [], measurements: [] };
}

export function setPendingDeletions(p: PendingDeletions) {
  setSetting(PENDING_DELETIONS_KEY, JSON.stringify(p));
}

function queueDeletion<K extends keyof PendingDeletions>(kind: K, key: PendingDeletions[K][number]) {
  const p = getPendingDeletions();
  const list = p[kind] as PendingDeletions[K][number][];
  if (!list.includes(key)) list.push(key);
  setPendingDeletions(p);
}

/** Display order, labels and units of the measurement fields. */
export const MEASUREMENT_FIELDS: { key: MeasurementField; label: string; unit: string }[] = [
  { key: 'weight', label: 'Peso', unit: 'kg' },
  { key: 'waist', label: 'Vita ombelico', unit: 'cm' },
  { key: 'hips', label: 'Fianchi', unit: 'cm' },
  { key: 'waist_narrow', label: 'Vita stretta', unit: 'cm' },
  { key: 'arm', label: 'Braccio DX', unit: 'cm' },
  { key: 'arm_flex', label: 'Braccio DX flex', unit: 'cm' },
  { key: 'arm_left', label: 'Braccio SX', unit: 'cm' },
  { key: 'arm_left_flex', label: 'Braccio SX flex', unit: 'cm' },
  { key: 'chest', label: 'Petto', unit: 'cm' },
  { key: 'thigh', label: 'Coscia', unit: 'cm' },
  { key: 'calf', label: 'Polpaccio', unit: 'cm' },
  { key: 'neck', label: 'Collo', unit: 'cm' },
  { key: 'bodyfat', label: '% grasso', unit: '%' },
];

/** Fields that live in the measurements sheet (everything except body fat). */
export const SHEET_MEASUREMENT_FIELDS = MEASUREMENT_FIELDS.map((f) => f.key).filter((k) => k !== 'bodyfat');
