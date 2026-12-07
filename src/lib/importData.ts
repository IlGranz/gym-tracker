import { db } from './db';
import { ensureExercise, listRoutines } from './repo';

/**
 * Import of past workouts from a JSON file (format "gym-tracker-import",
 * version 1), e.g. produced by tools/sheet-import/parse-f1.mjs.
 *
 * Dates are local calendar days ("YYYY-MM-DD") plus a "HH:mm" start time, so
 * the file does not depend on the time zone of whoever generated it.
 * Imported workouts are left unsynced, so the next sync sends them to Sheets.
 */

export type ImportSet = { weight: number | null; reps: number | null; rir: number | null };

export type ImportItem = {
  exercise: string;
  bodyweight?: boolean;
  target_rir?: string | null;
  rest_sec?: number | null;
  sets: ImportSet[];
};

export type ImportWorkout = {
  /** Routine name to link the workout to, matched case-insensitively. */
  routine?: string | null;
  name: string;
  block?: string | null;
  date: string;
  time?: string;
  duration_min?: number;
  notes?: string | null;
  items: ImportItem[];
};

export type ImportFile = {
  format: 'gym-tracker-import';
  version: 1;
  workouts: ImportWorkout[];
};

export type ImportSummary = {
  workouts: number;
  sets: number;
  /** Workouts already present (same name and start time), not imported again. */
  duplicates: number;
  /** Exercises created because the app did not have them yet. */
  newExercises: string[];
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;

/** Parses and checks a file's text; throws an Italian message for the user. */
export function parseImportFile(text: string): ImportFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Il file non è un JSON valido.');
  }
  const file = data as Partial<ImportFile>;
  if (file?.format !== 'gym-tracker-import' || file.version !== 1 || !Array.isArray(file.workouts)) {
    throw new Error('Formato del file non riconosciuto.');
  }
  file.workouts.forEach((w, i) => {
    const where = `Allenamento ${i + 1}`;
    if (!w || typeof w.name !== 'string' || !w.name.trim()) throw new Error(`${where}: manca il nome.`);
    if (typeof w.date !== 'string' || !DATE_RE.test(w.date)) throw new Error(`${where}: data non valida.`);
    if (w.time != null && (typeof w.time !== 'string' || !TIME_RE.test(w.time))) throw new Error(`${where}: ora non valida.`);
    if (!Array.isArray(w.items)) throw new Error(`${where}: mancano gli esercizi.`);
    for (const it of w.items) {
      if (!it || typeof it.exercise !== 'string' || !it.exercise.trim() || !Array.isArray(it.sets)) {
        throw new Error(`${where}: esercizio non valido.`);
      }
    }
  });
  return file as ImportFile;
}

/** Local timestamp (ms) of a calendar day and "HH:mm" time. */
function localTime(date: string, time: string): number {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm).getTime();
}

const numOrNull = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** How many workouts and sets a file would add, before importing. */
export function previewImport(file: ImportFile): { workouts: number; sets: number; duplicates: number } {
  let workouts = 0;
  let sets = 0;
  let duplicates = 0;
  for (const w of file.workouts) {
    if (isDuplicate(w)) {
      duplicates++;
      continue;
    }
    workouts++;
    sets += w.items.reduce((n, it) => n + it.sets.length, 0);
  }
  return { workouts, sets, duplicates };
}

function isDuplicate(w: ImportWorkout): boolean {
  const start = localTime(w.date, w.time ?? '18:00');
  return !!db.getFirstSync('SELECT 1 FROM workouts WHERE started_at = ? AND name = ?', start, w.name.trim());
}

/** Imports every workout of the file in one transaction. */
export function importWorkouts(file: ImportFile): ImportSummary {
  const summary: ImportSummary = { workouts: 0, sets: 0, duplicates: 0, newExercises: [] };
  const routines = new Map(listRoutines().map((r) => [r.name.trim().toLowerCase(), r.id]));

  db.withTransactionSync(() => {
    for (const w of file.workouts) {
      if (isDuplicate(w)) {
        summary.duplicates++;
        continue;
      }
      const start = localTime(w.date, w.time ?? '18:00');
      const end = start + Math.max(1, w.duration_min ?? 60) * 60000;
      const routineId = (w.routine && routines.get(w.routine.trim().toLowerCase())) || null;
      const workoutId = db.runSync(
        'INSERT INTO workouts (routine_id, name, block, started_at, ended_at, notes, synced) VALUES (?, ?, ?, ?, ?, ?, 0)',
        routineId,
        w.name.trim(),
        w.block ?? null,
        start,
        end,
        w.notes ?? null,
      ).lastInsertRowId;

      const items = w.items.filter((it) => it.sets.length > 0);
      const totalSets = items.reduce((n, it) => n + it.sets.length, 0);
      let setNo = 0;
      items.forEach((it, position) => {
        const name = it.exercise.trim();
        const known = db.getFirstSync('SELECT 1 FROM exercises WHERE name = ?', name);
        const rest = numOrNull(it.rest_sec) ?? 120;
        const exerciseId = ensureExercise(name, !!it.bodyweight, rest);
        if (!known && !summary.newExercises.includes(name)) summary.newExercises.push(name);
        const itemId = db.runSync(
          'INSERT INTO workout_items (workout_id, exercise_id, position, target_rir, rest_sec) VALUES (?, ?, ?, ?, ?)',
          workoutId,
          exerciseId,
          position,
          it.target_rir ?? null,
          rest,
        ).lastInsertRowId;
        it.sets.forEach((s, idx) => {
          // Spread completion times over the workout so the order is kept.
          const doneAt = start + Math.round(((setNo + 1) / (totalSets + 1)) * (end - start));
          setNo++;
          db.runSync(
            'INSERT INTO sets (item_id, idx, weight, reps, rir, done, done_at) VALUES (?, ?, ?, ?, ?, 1, ?)',
            itemId,
            idx,
            numOrNull(s.weight),
            numOrNull(s.reps),
            numOrNull(s.rir),
            doneAt,
          );
          summary.sets++;
        });
      });
      summary.workouts++;
    }
  });
  return summary;
}
