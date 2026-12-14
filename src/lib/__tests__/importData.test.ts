import { exerciseId, freshDb, local } from '../../../test/helpers';
import { db } from '../db';
import { importWorkouts, parseImportFile, previewImport, type ImportFile, type ImportWorkout } from '../importData';
import { listRoutines, workoutItems, workoutSets } from '../repo';
import type { Workout } from '../types';

const file = (workouts: ImportWorkout[]): ImportFile => ({ format: 'gym-tracker-import', version: 1, workouts });

const torsoA: ImportWorkout = {
  routine: 'torso a',
  name: 'Torso A',
  block: 'F1-B Cut',
  date: '2026-11-02',
  time: '18:30',
  duration_min: 75,
  items: [
    { exercise: 'Panca piana', target_rir: '0', sets: [{ weight: 80, reps: 5, rir: 0 }, { weight: 80, reps: 4, rir: 0 }] },
    { exercise: 'Dip zavorrati', bodyweight: true, rest_sec: 150, sets: [{ weight: 10, reps: 8, rir: 1 }] },
    { exercise: 'Esercizio saltato', sets: [] },
  ],
};

describe('parseImportFile', () => {
  it('accepts a valid file', () => {
    expect(parseImportFile(JSON.stringify(file([torsoA]))).workouts).toHaveLength(1);
  });

  it.each([
    ['not JSON', '{oops', 'Il file non è un JSON valido.'],
    ['another format', JSON.stringify({ format: 'x', version: 1, workouts: [] }), 'Formato del file non riconosciuto.'],
    ['a newer version', JSON.stringify({ format: 'gym-tracker-import', version: 2, workouts: [] }), 'Formato del file non riconosciuto.'],
  ])('rejects %s', (_case, text, message) => {
    expect(() => parseImportFile(text)).toThrow(message);
  });

  it.each([
    ['a missing name', { ...torsoA, name: '  ' }, 'Allenamento 2: manca il nome.'],
    ['a bad date', { ...torsoA, date: '2/11/2026' }, 'Allenamento 2: data non valida.'],
    ['a bad time', { ...torsoA, time: '6:30' }, 'Allenamento 2: ora non valida.'],
    ['an exercise without a name', { ...torsoA, items: [{ exercise: '', sets: [] }] }, 'Allenamento 2: esercizio non valido.'],
  ])('names the workout with %s', (_case, bad, message) => {
    expect(() => parseImportFile(JSON.stringify(file([torsoA, bad as ImportWorkout])))).toThrow(message);
  });
});

describe('importWorkouts', () => {
  beforeEach(freshDb);

  it('imports workouts, links the routine and creates missing exercises', () => {
    const summary = importWorkouts(file([torsoA]));
    // An exercise with no sets is not created.
    expect(summary).toEqual({ workouts: 1, sets: 3, duplicates: 0, newExercises: ['Dip zavorrati'] });

    const w = db.getFirstSync<Workout>('SELECT * FROM workouts')!;
    expect(w).toMatchObject({
      name: 'Torso A',
      routine_id: listRoutines().find((r) => r.name === 'Torso A')!.id,
      block: 'F1-B Cut',
      started_at: local(2026, 11, 2, 18, 30),
      ended_at: local(2026, 11, 2, 18, 30) + 75 * 60000,
      synced: 0,
    });

    // The exercise without sets is left out of the workout.
    expect(workoutItems(w.id).map((i) => [i.name, i.rest_sec])).toEqual([
      ['Panca piana', 120],
      ['Dip zavorrati', 150],
    ]);
    expect(db.getFirstSync<{ bodyweight: number }>('SELECT bodyweight FROM exercises WHERE id = ?', exerciseId('Dip zavorrati'))!.bodyweight).toBe(1);
  });

  it('spreads completion times over the workout in set order', () => {
    importWorkouts(file([torsoA]));
    const w = db.getFirstSync<Workout>('SELECT * FROM workouts')!;
    const times = workoutSets(w.id).map((s) => s.done_at!);
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(times[0]).toBeGreaterThan(w.started_at);
    expect(times[times.length - 1]).toBeLessThan(w.ended_at!);
  });

  it('skips workouts already present', () => {
    expect(previewImport(file([torsoA]))).toEqual({ workouts: 1, sets: 3, duplicates: 0 });
    importWorkouts(file([torsoA]));

    expect(previewImport(file([torsoA]))).toEqual({ workouts: 0, sets: 0, duplicates: 1 });
    expect(importWorkouts(file([torsoA]))).toMatchObject({ workouts: 0, duplicates: 1 });
    expect(db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM workouts')!.n).toBe(1);
  });

  it('defaults to 18:00 and 60 minutes, with no routine for an unknown name', () => {
    importWorkouts(file([{ routine: 'Non esiste', name: 'Extra', date: '2026-11-03', items: [{ exercise: 'Panca piana', sets: [{ weight: 60, reps: 10, rir: 3 }] }] }]));
    const w = db.getFirstSync<Workout>('SELECT * FROM workouts')!;
    expect(w.routine_id).toBeNull();
    expect(w.started_at).toBe(local(2026, 11, 3, 18, 0));
    expect(w.ended_at! - w.started_at).toBe(60 * 60000);
  });

  it('stores non-numeric values as empty', () => {
    const bad = { exercise: 'Panca piana', sets: [{ weight: '80' as unknown as number, reps: 5, rir: null }] };
    importWorkouts(file([{ name: 'X', date: '2026-11-04', items: [bad] }]));
    expect(db.getFirstSync('SELECT weight, reps, rir FROM sets')).toEqual({ weight: null, reps: 5, rir: null });
  });

  it('rolls back the whole file when one workout fails', () => {
    const broken = { ...torsoA, name: 'Rotto', date: '2026-11-05', items: [{ exercise: 'Panca piana', sets: null as unknown as [] }] };
    expect(() => importWorkouts(file([torsoA, broken]))).toThrow();
    expect(db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM workouts')!.n).toBe(0);
  });
});
