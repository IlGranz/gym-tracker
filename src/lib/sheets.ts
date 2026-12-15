import { db } from './db';
import { dateKey, fmtTime } from './format';
import {
  getPendingDeletions,
  getSetting,
  MEASUREMENT_FIELDS,
  setPendingDeletions,
  setSetting,
  SHEET_MEASUREMENT_FIELDS,
} from './repo';
import { e1rm } from './stats';
import type { Measurement, MeasurementField } from './types';

/**
 * Google Sheets sync through two small Apps Script web apps.
 *
 * Workouts (google-apps-script/Code.gs): one way, app -> sheet. The app sends
 * "ops"; each op replaces the rows of the given ids, so edits and deletions
 * stay in step. Column 0 of the sheet is the row's id in the app.
 *
 * Measurements (google-apps-script/Misure.gs): both ways, with the user's own
 * weight and measurements spreadsheet. The app sends the days changed on the
 * phone, then replaces its copy with every value in the sheet.
 */

export const SETTING_URL = 'sheets_url';
export const SETTING_MEASURE_URL = 'sheets_measure_url';
export const SETTING_SECRET = 'sheets_secret';
export const SETTING_LAST_SYNC = 'sheets_last_sync';

const REQUEST_TIMEOUT_MS = 30000;

export const WORKOUT_HEADER = [
  'ID allenamento',
  'Data',
  'Ora inizio',
  'Durata (min)',
  'Blocco',
  'Allenamento',
  'N. esercizio',
  'Esercizio',
  'Serie',
  'Peso (kg)',
  'Ripetizioni',
  'RIR',
  '1RM stimato (kg)',
  'RIR obiettivo',
  'Recupero (s)',
];

export const MEASUREMENT_HEADER = ['ID misura', 'Data', ...MEASUREMENT_FIELDS.map((f) => `${f.label} (${f.unit})`), 'Note'];

type Cell = string | number | null;

type SheetOp = {
  sheet: string;
  header: string[];
  /** Rows with these ids (column 0) are removed before `rows` are added. */
  ids: number[];
  rows: Cell[][];
  /** Drop every existing row first (full resend). */
  replace?: boolean;
  /** Column indexes to sort by, in order. */
  sort: number[];
  /** Column indexes stored as plain text, e.g. "1-2" must not become a date. */
  textCols: number[];
};

// ---------------------------------------------------------------------------
// Row builders
// ---------------------------------------------------------------------------

type SetExportRow = {
  workout_id: number;
  started_at: number;
  ended_at: number;
  block: string | null;
  workout_name: string;
  position: number;
  exercise: string;
  idx: number;
  weight: number | null;
  reps: number | null;
  rir: number | null;
  target_rir: string | null;
  rest_sec: number;
};

/** One row per completed set of the given finished workouts (all when ids is null). */
export function workoutRows(ids: number[] | null): Cell[][] {
  if (ids && ids.length === 0) return [];
  const filter = ids ? `AND w.id IN (${ids.map(() => '?').join(',')})` : '';
  const rows = db.getAllSync<SetExportRow>(
    `SELECT w.id AS workout_id, w.started_at, w.ended_at, w.block, w.name AS workout_name,
            wi.position, e.name AS exercise,
            (SELECT COUNT(*) FROM sets s2 WHERE s2.item_id = s.item_id AND s2.warmup = 0 AND s2.idx < s.idx) AS idx,
            s.weight, s.reps, s.rir, wi.target_rir, wi.rest_sec
     FROM sets s
     JOIN workout_items wi ON wi.id = s.item_id
     JOIN workouts w ON w.id = wi.workout_id
     JOIN exercises e ON e.id = wi.exercise_id
     WHERE s.done = 1 AND s.warmup = 0 AND w.ended_at IS NOT NULL ${filter}
     ORDER BY w.started_at, wi.position, s.idx`,
    ...(ids ?? []),
  );
  // Number exercises 1..n per workout (positions may have gaps after edits).
  const exerciseNumber = new Map<string, number>();
  const counters = new Map<number, number>();
  return rows.map((r) => {
    const key = `${r.workout_id}:${r.position}`;
    if (!exerciseNumber.has(key)) {
      const n = (counters.get(r.workout_id) ?? 0) + 1;
      counters.set(r.workout_id, n);
      exerciseNumber.set(key, n);
    }
    const est = e1rm(r.weight, r.reps, r.rir);
    return [
      r.workout_id,
      dateKey(r.started_at),
      fmtTime(r.started_at),
      Math.round((r.ended_at - r.started_at) / 60000),
      r.block ?? '',
      r.workout_name,
      exerciseNumber.get(key)!,
      r.exercise,
      r.idx + 1,
      r.weight,
      r.reps,
      r.rir,
      est != null ? Math.round(est * 10) / 10 : null,
      r.target_rir ?? '',
      r.rest_sec,
    ];
  });
}

export function measurementRows(ids: number[] | null): Cell[][] {
  if (ids && ids.length === 0) return [];
  const filter = ids ? `WHERE id IN (${ids.map(() => '?').join(',')})` : '';
  const rows = db.getAllSync<Measurement>(`SELECT * FROM measurements ${filter} ORDER BY date`, ...(ids ?? []));
  return rows.map((m) => [m.id, m.date, ...MEASUREMENT_FIELDS.map((f) => m[f.key]), m.notes ?? '']);
}

function workoutOp(ids: number[], rows: Cell[][], replace = false): SheetOp {
  return { sheet: 'Allenamenti', header: WORKOUT_HEADER, ids, rows, replace, sort: [1, 2, 0, 6, 8], textCols: [4, 13] };
}

// ---------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------

/** True when at least one of the two scripts is set up. */
export function isConfigured(): boolean {
  return !!getSetting(SETTING_URL) || !!getSetting(SETTING_MEASURE_URL);
}

type Reply = { ok: boolean; error?: string; name?: string };

async function post<T extends Reply>(url: string, body: object): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    // text/plain avoids a CORS preflight, which Apps Script does not answer.
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...body, secret: getSetting(SETTING_SECRET) ?? '' }),
      signal: controller.signal,
    });
    const text = await res.text();
    let json: T;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error('Risposta non valida. Controlla l’indirizzo e che lo script sia distribuito con accesso "Chiunque".');
    }
    if (!json.ok) throw new Error(json.error || 'Errore sconosciuto dallo script.');
    return json;
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') throw new Error('Nessuna risposta da Google Fogli (timeout).');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** Checks both connections; returns the spreadsheet names. */
export async function testConnection(): Promise<string> {
  const workoutsUrl = getSetting(SETTING_URL);
  const measureUrl = getSetting(SETTING_MEASURE_URL);
  if (!workoutsUrl && !measureUrl) throw new Error('Collegamento a Google Fogli non configurato.');
  const names: string[] = [];
  if (workoutsUrl) names.push(`allenamenti: «${(await post(workoutsUrl, { action: 'ping' })).name ?? 'Foglio'}»`);
  if (measureUrl) names.push(`misure: «${(await post(measureUrl, { action: 'ping' })).name ?? 'Foglio'}»`);
  return names.join(', ');
}

// ---------------------------------------------------------------------------
// Sync
// ---------------------------------------------------------------------------

export type PendingCounts = { workouts: number; measurements: number; deletions: number };

export function pendingCounts(): PendingCounts {
  const w = db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM workouts WHERE ended_at IS NOT NULL AND synced = 0')!.n;
  const m = db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM measurements WHERE synced = 0')!.n;
  const d = getPendingDeletions();
  return { workouts: w, measurements: m, deletions: d.workouts.length + d.measurements.length };
}

let running: Promise<void> | null = null;

/** Runs one sync at a time: a new one waits for the one in progress, whatever its outcome. */
function runExclusive(full: boolean): Promise<void> {
  const task = (running ?? Promise.resolve()).catch(() => {}).then(() => doSync(full));
  const tracked: Promise<void> = task.finally(() => {
    if (running === tracked) running = null;
  });
  running = tracked;
  return tracked;
}

/**
 * Sends every unsynced workout and deletion, sends changed measurements and
 * pulls the measurements sheet. Safe to call often: while a sync is running,
 * callers share it.
 */
export function syncPending(): Promise<void> {
  return running ?? runExclusive(false);
}

/** Rewrites the workouts sheet from scratch and sends every measurement, after any sync in progress. */
export function resendAll(): Promise<void> {
  return runExclusive(true);
}

async function doSync(full: boolean) {
  const workoutsUrl = getSetting(SETTING_URL);
  const measureUrl = getSetting(SETTING_MEASURE_URL);
  if (!workoutsUrl && !measureUrl) return;
  // Both run even if one fails; the first error is reported.
  const results = await Promise.allSettled([
    workoutsUrl ? syncWorkouts(workoutsUrl, full) : Promise.resolve(),
    measureUrl ? syncMeasurements(measureUrl, full) : Promise.resolve(),
  ]);
  const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (failed) throw failed.reason;
  setSetting(SETTING_LAST_SYNC, String(Date.now()));
}

async function syncWorkouts(url: string, full: boolean) {
  const deletions = getPendingDeletions().workouts;
  const workoutIds = db
    .getAllSync<{ id: number }>(`SELECT id FROM workouts WHERE ended_at IS NOT NULL ${full ? '' : 'AND synced = 0'}`)
    .map((r) => r.id);
  if (!full && workoutIds.length === 0 && deletions.length === 0) return;

  const op = full
    ? workoutOp([], workoutRows(null), true)
    : workoutOp([...workoutIds, ...deletions], workoutRows(workoutIds));
  const sentRows = rowsByWorkout(workoutIds, op.rows);

  await post(url, { action: 'apply', ops: [op] });

  // Mark only what was sent: a workout changed meanwhile has other rows now and stays unsynced.
  const nowRows = rowsByWorkout(workoutIds, workoutRows(workoutIds));
  for (const id of workoutIds) {
    if (nowRows.get(id) === sentRows.get(id)) db.runSync('UPDATE workouts SET synced = 1 WHERE id = ?', id);
  }
  const left = getPendingDeletions();
  setPendingDeletions({ ...left, workouts: left.workouts.filter((id) => !deletions.includes(id)) });
}

/** The rows of each workout as one comparable string. */
function rowsByWorkout(ids: number[], rows: Cell[][]): Map<number, string> {
  const map = new Map<number, string>(ids.map((id) => [id, '']));
  for (const row of rows) {
    const id = row[0] as number;
    if (map.has(id)) map.set(id, map.get(id) + JSON.stringify(row));
  }
  return map;
}

type SheetEntry = { date: string; values: Partial<Record<MeasurementField, number | null>> };
type MeasureReply = Reply & { entries: SheetEntry[]; skipped?: string[] };

async function syncMeasurements(url: string, full: boolean) {
  const deleted = getPendingDeletions().measurements;
  const changed = db.getAllSync<Measurement>(`SELECT * FROM measurements ${full ? '' : 'WHERE synced = 0'}`);
  const entries: SheetEntry[] = changed.map((m) => ({
    date: m.date,
    values: Object.fromEntries(SHEET_MEASUREMENT_FIELDS.map((k) => [k, m[k]])),
  }));

  const res = await post<MeasureReply>(url, { action: 'sync', entries, deleted });

  db.withTransactionSync(() => {
    // Sent rows are now in the sheet, unless they were edited meanwhile.
    for (const m of changed) {
      db.runSync(
        `UPDATE measurements SET synced = 1 WHERE id = ? AND ${SHEET_MEASUREMENT_FIELDS.map((k) => `${k} IS ?`).join(' AND ')}`,
        m.id,
        ...SHEET_MEASUREMENT_FIELDS.map((k) => m[k]),
      );
    }
    applySheetMeasurements(res.entries ?? []);
  });
  const left = getPendingDeletions();
  setPendingDeletions({ ...left, measurements: left.measurements.filter((d) => !deleted.includes(d)) });
}

/**
 * Makes the app's measurements match the sheet. Rows still waiting to be sent
 * (synced = 0) and days deleted on the phone are left alone; body fat and
 * notes exist only in the app and are kept.
 */
function applySheetMeasurements(entries: SheetEntry[]) {
  const pendingDeleted = new Set(getPendingDeletions().measurements);
  const local = new Map(db.getAllSync<Measurement>('SELECT * FROM measurements').map((m) => [m.date, m]));
  const fields = SHEET_MEASUREMENT_FIELDS;
  const seen = new Set<string>();

  for (const e of entries) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(e.date) || pendingDeleted.has(e.date)) continue;
    seen.add(e.date);
    const values = fields.map((k) => (typeof e.values[k] === 'number' ? (e.values[k] as number) : null));
    const m = local.get(e.date);
    if (!m) {
      db.runSync(
        `INSERT INTO measurements (date, ${fields.join(', ')}, synced) VALUES (?, ${fields.map(() => '?').join(', ')}, 1)`,
        e.date,
        ...values,
      );
    } else if (m.synced === 1) {
      db.runSync(`UPDATE measurements SET ${fields.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`, ...values, m.id);
    }
  }

  // Days emptied in the sheet.
  for (const m of local.values()) {
    if (m.synced !== 1 || seen.has(m.date)) continue;
    if (m.bodyfat != null || m.notes) {
      db.runSync(`UPDATE measurements SET ${fields.map((k) => `${k} = NULL`).join(', ')} WHERE id = ?`, m.id);
    } else {
      db.runSync('DELETE FROM measurements WHERE id = ?', m.id);
    }
  }
}

/** Fire-and-forget sync; failures are kept as pending and retried later. */
export function syncInBackground(): Promise<void> {
  if (!isConfigured()) return Promise.resolve();
  return syncPending().catch((e) => console.warn('Sheets sync failed', e));
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

/** CSV with comma separators and dot decimals (Google Sheets imports it as is). */
export function toCsv(header: string[], rows: Cell[][]): string {
  const cell = (v: Cell) => {
    if (v == null) return '';
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [header, ...rows].map((r) => r.map(cell).join(',')).join('\n');
}
