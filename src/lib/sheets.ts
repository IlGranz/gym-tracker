import { db } from './db';
import { dateKey, fmtTime } from './format';
import { getPendingDeletions, getSetting, MEASUREMENT_FIELDS, setPendingDeletions, setSetting } from './repo';
import { e1rm } from './stats';
import type { Measurement } from './types';

/**
 * Google Sheets sync through a small Apps Script web app (see
 * google-apps-script/Code.gs). The app sends "ops"; each op replaces the rows
 * of the given ids in one sheet, so edits and deletions stay in step.
 *
 * Column 0 of every sheet is the row's id in the app.
 */

export const SETTING_URL = 'sheets_url';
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
            wi.position, e.name AS exercise, s.idx, s.weight, s.reps, s.rir, wi.target_rir, wi.rest_sec
     FROM sets s
     JOIN workout_items wi ON wi.id = s.item_id
     JOIN workouts w ON w.id = wi.workout_id
     JOIN exercises e ON e.id = wi.exercise_id
     WHERE s.done = 1 AND w.ended_at IS NOT NULL ${filter}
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

function measurementOp(ids: number[], rows: Cell[][], replace = false): SheetOp {
  return { sheet: 'Misure', header: MEASUREMENT_HEADER, ids, rows, replace, sort: [1, 0], textCols: [MEASUREMENT_HEADER.length - 1] };
}

// ---------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------

export function isConfigured(): boolean {
  return !!getSetting(SETTING_URL);
}

async function post(body: object): Promise<{ ok: boolean; error?: string; name?: string }> {
  const url = getSetting(SETTING_URL);
  if (!url) throw new Error('Collegamento a Google Fogli non configurato.');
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
    let json: { ok: boolean; error?: string; name?: string };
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

/** Checks the connection; returns the spreadsheet name. */
export async function testConnection(): Promise<string> {
  const res = await post({ action: 'ping' });
  return res.name ?? 'Foglio';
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

/** Sends every unsynced workout, measurement and deletion. Safe to call often. */
export function syncPending(): Promise<void> {
  if (!running) {
    running = doSync(false).finally(() => {
      running = null;
    });
  }
  return running;
}

/** Rewrites both sheets from scratch with everything in the app. */
export function resendAll(): Promise<void> {
  return doSync(true);
}

async function doSync(full: boolean) {
  if (!isConfigured()) return;
  const deletions = getPendingDeletions();
  const workoutIds = full
    ? []
    : db.getAllSync<{ id: number }>('SELECT id FROM workouts WHERE ended_at IS NOT NULL AND synced = 0').map((r) => r.id);
  const measurementIds = full ? [] : db.getAllSync<{ id: number }>('SELECT id FROM measurements WHERE synced = 0').map((r) => r.id);

  const ops: SheetOp[] = [];
  if (full) {
    ops.push(workoutOp([], workoutRows(null), true), measurementOp([], measurementRows(null), true));
  } else {
    if (workoutIds.length || deletions.workouts.length) {
      ops.push(workoutOp([...workoutIds, ...deletions.workouts], workoutRows(workoutIds)));
    }
    if (measurementIds.length || deletions.measurements.length) {
      ops.push(measurementOp([...measurementIds, ...deletions.measurements], measurementRows(measurementIds)));
    }
  }
  if (ops.length === 0) return;

  await post({ action: 'apply', ops });

  // Mark only what was sent: rows edited meanwhile stay unsynced.
  if (full) {
    db.runSync('UPDATE workouts SET synced = 1 WHERE ended_at IS NOT NULL');
    db.runSync('UPDATE measurements SET synced = 1');
  } else {
    workoutIds.forEach((id) => db.runSync('UPDATE workouts SET synced = 1 WHERE id = ?', id));
    measurementIds.forEach((id) => db.runSync('UPDATE measurements SET synced = 1 WHERE id = ?', id));
  }
  const left = getPendingDeletions();
  setPendingDeletions({
    workouts: left.workouts.filter((id) => !deletions.workouts.includes(id)),
    measurements: left.measurements.filter((id) => !deletions.measurements.includes(id)),
  });
  setSetting(SETTING_LAST_SYNC, String(Date.now()));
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
