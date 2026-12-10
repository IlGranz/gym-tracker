import * as SQLite from 'expo-sqlite';

/**
 * Single shared database connection. The synchronous API is used throughout:
 * queries are tiny and running them inline keeps the UI code simple.
 */
export const db = SQLite.openDatabaseSync('gym-tracker.db');

const SCHEMA_V1 = `
CREATE TABLE exercises (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  bodyweight INTEGER NOT NULL DEFAULT 0,
  rest_sec INTEGER NOT NULL DEFAULT 120
);

CREATE TABLE routines (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE routine_items (
  id INTEGER PRIMARY KEY,
  routine_id INTEGER NOT NULL REFERENCES routines(id) ON DELETE CASCADE,
  exercise_id INTEGER NOT NULL REFERENCES exercises(id),
  position INTEGER NOT NULL,
  sets INTEGER NOT NULL DEFAULT 2,
  target_rir TEXT,
  rest_sec INTEGER NOT NULL DEFAULT 120
);

CREATE TABLE workouts (
  id INTEGER PRIMARY KEY,
  routine_id INTEGER REFERENCES routines(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  block TEXT,
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  notes TEXT,
  synced INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX workouts_started ON workouts(started_at);

CREATE TABLE workout_items (
  id INTEGER PRIMARY KEY,
  workout_id INTEGER NOT NULL REFERENCES workouts(id) ON DELETE CASCADE,
  exercise_id INTEGER NOT NULL REFERENCES exercises(id),
  position INTEGER NOT NULL,
  target_rir TEXT,
  rest_sec INTEGER NOT NULL DEFAULT 120
);
CREATE INDEX workout_items_workout ON workout_items(workout_id);
CREATE INDEX workout_items_exercise ON workout_items(exercise_id);

CREATE TABLE sets (
  id INTEGER PRIMARY KEY,
  item_id INTEGER NOT NULL REFERENCES workout_items(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL,
  weight REAL,
  reps INTEGER,
  rir REAL,
  done INTEGER NOT NULL DEFAULT 0,
  done_at INTEGER
);
CREATE INDEX sets_item ON sets(item_id);

CREATE TABLE measurements (
  id INTEGER PRIMARY KEY,
  date TEXT NOT NULL,
  weight REAL,
  waist REAL,
  hips REAL,
  chest REAL,
  arm REAL,
  thigh REAL,
  calf REAL,
  bodyfat REAL,
  notes TEXT,
  synced INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT
);
`;

/** [exercise name, sets, target RIR, rest in seconds] */
type SeedItem = [string, number, string, number];

/** Starting routines, taken from the user's training spreadsheet (week 14). */
const SEED_ROUTINES: { name: string; items: SeedItem[] }[] = [
  {
    name: 'Torso A',
    items: [
      ['Panca piana', 1, '0', 240],
      ['Panca leggera', 2, '2', 180],
      ['Trazioni', 3, '1-2', 120],
      ['Pec fly', 2, '0-1', 120],
      ['Rematore presa 5', 2, '2', 120],
      ['Rematore manubri', 2, '1-2', 120],
      ['Military press multipower', 2, '2', 180],
      ['Alzate laterali cavo', 3, '0-1', 90],
      ['Croci inverse cavi', 2, '0-1', 60],
    ],
  },
  {
    name: 'Limbs A',
    items: [
      ['Leg press', 2, '2', 180],
      ['Leg curl sdraiato', 2, '2', 180],
      ['Leg extension', 2, '2', 180],
      ['Leg curl', 2, '2', 180],
      ['Curl su panca', 2, '0-1', 120],
      ['Skullcrusher', 2, '0-1', 120],
      ['Hammer curl cavo', 2, '0-1', 120],
      ['Pushdown cavi', 2, '0-1', 120],
      ['Polpacci', 2, '0-1', 90],
      ['Crunch al cavo', 3, '1-2', 120],
      ['Palloff press', 2, '3+', 90],
    ],
  },
  {
    name: 'Torso B',
    items: [
      ['Panca piana', 1, '0', 240],
      ['Panca 2 fermi', 2, '2', 180],
      ['Trazioni', 3, '1-2', 180],
      ['Pec fly', 2, '1-2', 120],
      ['Rematore presa 5', 2, '2', 120],
      ['Rematore manubri', 2, '1-2', 120],
      ['Military press multipower', 3, '1-2', 120],
      ['Croci alzate laterali', 3, '0-1', 60],
      ['Croci inverse cavi', 2, '0-1', 60],
    ],
  },
  {
    name: 'Limbs B',
    items: [
      ['Leg press', 2, '2', 180],
      ['Leg curl sdraiato', 2, '2', 180],
      ['Leg extension', 2, '2', 180],
      ['Leg curl', 2, '2', 120],
      ['Curl su panca', 2, '0-1', 120],
      ['Skullcrusher', 2, '0-1', 120],
      ['Hammer curl cavo', 2, '0-1', 120],
      ['Pushdown cavi', 2, '0-1', 120],
      ['Polpacci', 2, '0-1', 90],
      ['Crunch al cavo', 3, '1-2', 90],
      ['Palloff press', 2, '3+', 90],
    ],
  },
];

/** Exercises logged with body weight; any weight entered is extra load. */
const BODYWEIGHT_EXERCISES = new Set(['Trazioni']);

function seed() {
  const exerciseIds = new Map<string, number>();
  const exerciseId = (name: string, rest: number) => {
    const key = name.toLowerCase();
    let id = exerciseIds.get(key);
    if (id === undefined) {
      id = db.runSync(
        'INSERT INTO exercises (name, bodyweight, rest_sec) VALUES (?, ?, ?)',
        name,
        BODYWEIGHT_EXERCISES.has(name) ? 1 : 0,
        rest,
      ).lastInsertRowId;
      exerciseIds.set(key, id);
    }
    return id;
  };

  SEED_ROUTINES.forEach((routine, routinePos) => {
    const routineId = db.runSync(
      'INSERT INTO routines (name, position) VALUES (?, ?)',
      routine.name,
      routinePos,
    ).lastInsertRowId;
    routine.items.forEach(([name, sets, rir, rest], pos) => {
      db.runSync(
        `INSERT INTO routine_items (routine_id, exercise_id, position, sets, target_rir, rest_sec)
         VALUES (?, ?, ?, ?, ?, ?)`,
        routineId,
        exerciseId(name, rest),
        pos,
        sets,
        rir,
        rest,
      );
    });
  });

  db.runSync("INSERT INTO settings (key, value) VALUES ('block', 'F1-B Cut')");
}

/**
 * Creates or upgrades the schema. Each migration runs once, tracked through
 * SQLite's user_version pragma. Add new migrations at the end of the list.
 */
const MIGRATIONS: (() => void)[] = [
  () => {
    db.execSync(SCHEMA_V1);
    seed();
  },
  // Measurement columns of the user's measurements sheet.
  () => {
    for (const col of ['waist_narrow', 'arm_flex', 'arm_left', 'arm_left_flex', 'neck']) {
      db.execSync(`ALTER TABLE measurements ADD COLUMN ${col} REAL`);
    }
    // Measurements now sync with a different spreadsheet: send them all again.
    db.execSync('UPDATE measurements SET synced = 0');
  },
  // Warm-up sets: logged in the app, left out of the sheet, stats and records.
  () => {
    db.execSync('ALTER TABLE sets ADD COLUMN warmup INTEGER NOT NULL DEFAULT 0');
  },
];

export function initDb() {
  db.execSync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const row = db.getFirstSync<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  for (let v = current; v < MIGRATIONS.length; v++) {
    db.withTransactionSync(() => {
      MIGRATIONS[v]();
      db.execSync(`PRAGMA user_version = ${v + 1}`);
    });
  }
}
