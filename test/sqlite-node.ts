/**
 * Test stand-in for expo-sqlite (mapped in the "jest" section of package.json).
 *
 * It implements the synchronous API the app uses on top of Node's built-in
 * SQLite, with an in-memory database, so tests run the app's real SQL,
 * migrations and seed data. Call resetTestDb() and then initDb() before each
 * test to start from a fresh database.
 */
/// <reference types="node" />
import { DatabaseSync } from 'node:sqlite';

type Param = string | number | boolean | null | undefined | Uint8Array;
type Params = Param[] | [Param[]] | [Record<string, Param>];

let current = new DatabaseSync(':memory:');

/** Replaces the database behind every connection with a new, empty one. */
export function resetTestDb() {
  current.close();
  current = new DatabaseSync(':memory:');
}

function toSql(v: Param): string | number | null | Uint8Array {
  if (v === undefined || v === null) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  return v;
}

/** expo-sqlite accepts params as separate arguments, as one array or as one object. */
function bind(params: Params): (string | number | null | Uint8Array)[] | [Record<string, unknown>] {
  if (params.length === 1 && Array.isArray(params[0])) return params[0].map(toSql);
  if (params.length === 1 && params[0] !== null && typeof params[0] === 'object' && !(params[0] instanceof Uint8Array)) {
    const named = params[0] as Record<string, Param>;
    return [Object.fromEntries(Object.entries(named).map(([k, v]) => [k, toSql(v)]))];
  }
  return (params as Param[]).map(toSql);
}

function plain<T>(row: unknown): T {
  return { ...(row as object) } as T;
}

const connection = {
  execSync(source: string) {
    current.exec(source);
  },
  runSync(source: string, ...params: Params) {
    const r = current.prepare(source).run(...(bind(params) as never[]));
    return { changes: Number(r.changes), lastInsertRowId: Number(r.lastInsertRowid) };
  },
  getFirstSync<T>(source: string, ...params: Params): T | null {
    const row = current.prepare(source).get(...(bind(params) as never[]));
    return row === undefined ? null : plain<T>(row);
  },
  getAllSync<T>(source: string, ...params: Params): T[] {
    return current.prepare(source).all(...(bind(params) as never[])).map((r) => plain<T>(r));
  },
  withTransactionSync(task: () => void) {
    current.exec('BEGIN');
    try {
      task();
      current.exec('COMMIT');
    } catch (e) {
      current.exec('ROLLBACK');
      throw e;
    }
  },
};

export function openDatabaseSync(_name: string) {
  return connection;
}
