import { exerciseId, freshDb, local, logWorkout } from '../../../test/helpers';
import { db } from '../db';
import {
  addWarmupSet,
  createRoutine,
  dbChangeCount,
  deleteWorkout,
  DuplicateExerciseError,
  finishWorkout,
  getExercise,
  getPendingDeletions,
  listRoutines,
  listRoutinesWithSizes,
  nextRoutineId,
  onActiveWorkoutChanged,
  previousSets,
  removeSet,
  routineItems,
  setDone,
  startWorkout,
  updateExercise,
  updateSet,
  workoutItems,
  workoutSets,
} from '../repo';

beforeEach(() => {
  freshDb();
  jest.useFakeTimers({ now: local(2026, 12, 14, 18, 0) });
});

afterEach(() => {
  jest.useRealTimers();
});

describe('database setup', () => {
  it('creates the four seed routines in order', () => {
    expect(listRoutines().map((r) => r.name)).toEqual(['Torso A', 'Limbs A', 'Torso B', 'Limbs B']);
  });

  it('runs every migration once', () => {
    expect(db.getFirstSync<{ user_version: number }>('PRAGMA user_version')!.user_version).toBe(3);
  });
});

describe('startWorkout', () => {
  it('copies the routine exercises with their empty working sets', () => {
    const routine = listRoutines()[0];
    const wid = startWorkout(routine.id);

    const items = workoutItems(wid);
    const planned = routineItems(routine.id);
    expect(items.map((i) => i.name)).toEqual(planned.map((p) => p.name));

    const sets = workoutSets(wid);
    expect(sets).toHaveLength(planned.reduce((n, p) => n + p.sets, 0));
    expect(sets.every((s) => s.done === 0 && s.warmup === 0)).toBe(true);
  });

  it('starts a free workout with no exercises', () => {
    const wid = startWorkout(null);
    expect(workoutItems(wid)).toEqual([]);
  });

  it('repeats the warm-ups of the last workout that had them', () => {
    const routine = listRoutines()[0];
    const first = routineItems(routine.id)[0];
    logWorkout(local(2026, 12, 1), [
      { exercise: first.name, sets: [{ weight: 40, reps: 8, warmup: true }, { weight: 60, reps: 5, warmup: true }, { weight: 80, reps: 5 }] },
    ]);
    // A later workout without warm-ups does not reset them.
    logWorkout(local(2026, 12, 5), [{ exercise: first.name, sets: [{ weight: 82.5, reps: 5 }] }]);

    const wid = startWorkout(routine.id);
    const item = workoutItems(wid).find((i) => i.exercise_id === first.exercise_id)!;
    const sets = workoutSets(wid).filter((s) => s.item_id === item.id);

    expect(sets.map((s) => s.warmup)).toEqual([1, 1, ...Array(first.sets).fill(0)]);
    expect(sets.map((s) => s.idx)).toEqual(sets.map((_, i) => i));
  });
});

describe('sets', () => {
  it('puts a new warm-up after the other warm-ups and before the working sets', () => {
    logWorkout(local(2026, 12, 1), [{ exercise: 'Panca piana', sets: [{ weight: 40, reps: 8, warmup: true }, { weight: 80, reps: 5 }] }]);
    const wid = startWorkout(null);
    db.runSync('INSERT INTO workout_items (workout_id, exercise_id, position, rest_sec) VALUES (?, ?, 0, 120)', wid, exerciseId('Panca piana'));
    const itemId = workoutItems(wid)[0].id;
    db.runSync('INSERT INTO sets (item_id, idx, warmup) VALUES (?, 0, 1)', itemId);
    db.runSync('INSERT INTO sets (item_id, idx) VALUES (?, 1)', itemId);
    db.runSync('INSERT INTO sets (item_id, idx) VALUES (?, 2)', itemId);

    addWarmupSet(itemId);

    const sets = workoutSets(wid);
    expect(sets.map((s) => [s.idx, s.warmup])).toEqual([
      [0, 1],
      [1, 1],
      [2, 0],
      [3, 0],
    ]);
  });

  it('renumbers the remaining sets after a deletion', () => {
    const wid = startWorkout(listRoutines()[0].id);
    const setsOf = (itemId: number) => workoutSets(wid).filter((s) => s.item_id === itemId);
    const item = workoutItems(wid).find((i) => setsOf(i.id).length >= 3)!;
    const before = setsOf(item.id);

    removeSet(before[1].id);

    const after = setsOf(item.id);
    expect(after.map((s) => s.idx)).toEqual(after.map((_, i) => i));
    expect(after.map((s) => s.id)).toEqual([before[0].id, ...before.slice(2).map((s) => s.id)]);
  });
});

describe('finishWorkout', () => {
  it('drops sets never completed and exercises left without sets', () => {
    const wid = startWorkout(listRoutines()[0].id);
    const [a, b] = workoutItems(wid);
    const aSet = workoutSets(wid).find((s) => s.item_id === a.id)!;
    updateSet(aSet.id, { weight: 80, reps: 5, rir: 1 });
    setDone(aSet.id, true);

    finishWorkout(wid, local(2026, 12, 14, 19, 0));

    const items = workoutItems(wid);
    expect(items.map((i) => i.id)).toEqual([a.id]);
    expect(items.map((i) => i.id)).not.toContain(b.id);
    const sets = workoutSets(wid);
    expect(sets).toHaveLength(1);
    expect(sets[0]).toMatchObject({ weight: 80, reps: 5, rir: 1, done: 1 });
  });
});

describe('nextRoutineId', () => {
  it('starts from the first routine and follows the routine order, wrapping around', () => {
    const [r1, r2, , r4] = listRoutines();
    expect(nextRoutineId()).toBe(r1.id);

    logWorkout(local(2026, 12, 1), [{ exercise: 'Panca piana', sets: [{ weight: 80, reps: 5 }] }], { routineId: r1.id });
    expect(nextRoutineId()).toBe(r2.id);

    logWorkout(local(2026, 12, 3), [{ exercise: 'Leg press', sets: [{ weight: 150, reps: 10 }] }], { routineId: r4.id });
    expect(nextRoutineId()).toBe(r1.id);
  });

  it('ignores free workouts and workouts still in progress', () => {
    const [r1, r2] = listRoutines();
    logWorkout(local(2026, 12, 1), [{ exercise: 'Panca piana', sets: [{ weight: 80, reps: 5 }] }], { routineId: r1.id });
    logWorkout(local(2026, 12, 2), [{ exercise: 'Trazioni', sets: [{ reps: 8 }] }]);
    logWorkout(local(2026, 12, 3), [{ exercise: 'Leg press', sets: [] }], { routineId: r2.id, ended: null });
    expect(nextRoutineId()).toBe(r2.id);
  });
});

describe('previousSets', () => {
  it('returns the working sets of the latest other finished workout', () => {
    logWorkout(local(2026, 12, 1), [{ exercise: 'Panca piana', sets: [{ weight: 80, reps: 5 }] }]);
    logWorkout(local(2026, 12, 5), [
      { exercise: 'Panca piana', sets: [{ weight: 40, reps: 8, warmup: true }, { weight: 82.5, reps: 4 }, { weight: 82.5, reps: 3 }] },
    ]);
    const current = startWorkout(null);

    const prev = previousSets(exerciseId('Panca piana'), current);
    expect(prev.map((s) => [s.weight, s.reps])).toEqual([
      [82.5, 4],
      [82.5, 3],
    ]);
  });
});

describe('deleteWorkout', () => {
  it('queues finished workouts for removal from the sheet', () => {
    const done = logWorkout(local(2026, 12, 1), [{ exercise: 'Panca piana', sets: [{ weight: 80, reps: 5 }] }]);
    const running = startWorkout(null);

    deleteWorkout(done);
    deleteWorkout(running);
    deleteWorkout(done);

    expect(getPendingDeletions().workouts).toEqual([done]);
  });
});

describe('changes to a finished workout', () => {
  const synced = (wid: number) => db.getFirstSync<{ synced: number }>('SELECT synced FROM workouts WHERE id = ?', wid)!.synced;

  it('marks it to be sent again when a set value changes', () => {
    const wid = logWorkout(local(2026, 12, 7), [{ exercise: 'Panca piana', sets: [{ weight: 80, reps: 5 }] }]);
    db.runSync('UPDATE workouts SET synced = 1');
    updateSet(workoutSets(wid)[0].id, { weight: 82.5, reps: 5, rir: null });
    expect(synced(wid)).toBe(0);
  });

  it('marks it to be sent again when a set is ticked or unticked', () => {
    const wid = logWorkout(local(2026, 12, 7), [{ exercise: 'Panca piana', sets: [{ weight: 80, reps: 5 }] }]);
    db.runSync('UPDATE workouts SET synced = 1');
    setDone(workoutSets(wid)[0].id, false);
    expect(synced(wid)).toBe(0);
  });
});

describe('updateExercise', () => {
  it('refuses a name another exercise already has, whatever the case', () => {
    const id = exerciseId('Pec fly');
    expect(() => updateExercise(id, { name: ' panca PIANA ' })).toThrow(DuplicateExerciseError);
    expect(getExercise(id)!.name).toBe('Pec fly');
  });

  it('allows a new name, and a new case of its own name', () => {
    const id = exerciseId('Pec fly');
    updateExercise(id, { name: 'Pec Fly' });
    expect(getExercise(id)!.name).toBe('Pec Fly');
    updateExercise(id, { name: 'Croci ai cavi' });
    expect(getExercise(id)!.name).toBe('Croci ai cavi');
  });
});

describe('listRoutinesWithSizes', () => {
  it('matches the routines with their items, in order', () => {
    createRoutine('Vuota');
    const expected = listRoutines().map((r) => {
      const items = routineItems(r.id);
      return { ...r, exercises: items.length, sets: items.reduce((n, i) => n + i.sets, 0) };
    });
    expect(listRoutinesWithSizes()).toEqual(expected);
    expect(listRoutinesWithSizes().at(-1)).toMatchObject({ name: 'Vuota', exercises: 0, sets: 0 });
  });
});

describe('onActiveWorkoutChanged', () => {
  it('fires when a workout starts, ends or is discarded', () => {
    const calls = jest.fn();
    const off = onActiveWorkoutChanged(calls);
    const a = startWorkout(null);
    finishWorkout(a);
    const b = startWorkout(null);
    deleteWorkout(b);
    expect(calls).toHaveBeenCalledTimes(4);
    off();
    startWorkout(null);
    expect(calls).toHaveBeenCalledTimes(4);
  });
});

describe('dbChangeCount', () => {
  it('moves on every write and stays put on reads', () => {
    const before = dbChangeCount();
    listRoutines();
    expect(dbChangeCount()).toBe(before);
    createRoutine('Nuova');
    expect(dbChangeCount()).toBeGreaterThan(before);
  });
});
