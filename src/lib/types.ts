// Row types mirroring the SQLite schema in db.ts.

export type Exercise = {
  id: number;
  name: string;
  /** 1 when the exercise is done with body weight (weight is optional extra load). */
  bodyweight: number;
  rest_sec: number;
};

export type Routine = {
  id: number;
  name: string;
  position: number;
};

/** A planned exercise inside a routine, joined with its exercise data. */
export type RoutineItem = {
  id: number;
  routine_id: number;
  exercise_id: number;
  position: number;
  sets: number;
  /** Free text target such as "0", "1-2" or "3+". */
  target_rir: string | null;
  rest_sec: number;
  name: string;
  bodyweight: number;
};

export type Workout = {
  id: number;
  routine_id: number | null;
  name: string;
  /** Training block label, e.g. "F1-B Cut". */
  block: string | null;
  started_at: number;
  /** null while the workout is in progress. */
  ended_at: number | null;
  notes: string | null;
  /** 1 once the workout has been sent to Google Sheets. */
  synced: number;
};

/** An exercise performed in a workout, joined with its exercise data. */
export type WorkoutItem = {
  id: number;
  workout_id: number;
  exercise_id: number;
  position: number;
  target_rir: string | null;
  rest_sec: number;
  name: string;
  bodyweight: number;
};

export type SetRow = {
  id: number;
  item_id: number;
  idx: number;
  weight: number | null;
  reps: number | null;
  rir: number | null;
  done: number;
  done_at: number | null;
  /** 1 for a warm-up set: shown in the workout, left out of the sheet, stats, records and hints. */
  warmup: number;
};

export type Measurement = {
  id: number;
  /** Local date as YYYY-MM-DD. */
  date: string;
  weight: number | null;
  /** Waist at the navel. */
  waist: number | null;
  hips: number | null;
  /** Narrowest point of the waist. */
  waist_narrow: number | null;
  chest: number | null;
  /** Right arm, relaxed and flexed. */
  arm: number | null;
  arm_flex: number | null;
  arm_left: number | null;
  arm_left_flex: number | null;
  thigh: number | null;
  calf: number | null;
  neck: number | null;
  /** Kept in the app only: the measurements sheet has no column for it. */
  bodyfat: number | null;
  notes: string | null;
  synced: number;
};

export type MeasurementField = Exclude<keyof Measurement, 'id' | 'date' | 'notes' | 'synced'>;
