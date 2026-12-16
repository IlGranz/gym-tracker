import { exerciseId, freshDb, local, logWorkout } from '../../../test/helpers';
import { db } from '../db';
import { computeRecords, detectPRs, e1rm, exerciseSets, weeklyStreak, workoutRecordExercises, exerciseSessions, listWorkoutSummaries, type HistorySet } from '../stats';

describe('e1rm', () => {
  it('uses the Epley formula on reps to failure (reps + RIR)', () => {
    expect(e1rm(100, 5, 0)).toBeCloseTo(100 * (1 + 5 / 30));
    expect(e1rm(100, 5, 2)).toBeCloseTo(100 * (1 + 7 / 30));
    expect(e1rm(100, 5, null)).toBeCloseTo(e1rm(100, 5, 0)!);
  });

  it('returns the weight itself for a true single', () => {
    expect(e1rm(140, 1, 0)).toBe(140);
  });

  it('ignores a negative RIR', () => {
    expect(e1rm(100, 5, -1)).toBeCloseTo(e1rm(100, 5, 0)!);
  });

  it('returns null without a weight or reps', () => {
    expect(e1rm(null, 5, 0)).toBeNull();
    expect(e1rm(0, 5, 0)).toBeNull();
    expect(e1rm(100, 0, 0)).toBeNull();
    expect(e1rm(100, null, 0)).toBeNull();
  });
});

describe('computeRecords', () => {
  const set = (set_id: number, weight: number | null, reps: number | null, rir: number | null = 0): HistorySet => ({
    set_id,
    workout_id: 1,
    started_at: 0,
    idx: set_id,
    weight,
    reps,
    rir,
  });

  it('finds each record in the set that holds it', () => {
    const rec = computeRecords([set(1, 100, 5), set(2, 110, 1), set(3, 80, 12), set(4, 90, 8, 2)]);
    expect(rec.maxWeight?.set.set_id).toBe(2);
    expect(rec.maxReps?.set.set_id).toBe(3);
    expect(rec.bestSetVolume).toMatchObject({ value: 960, set: { set_id: 3 } });
    // 90 × (1 + 10/30) = 120 beats 80 × (1 + 12/30) = 112 and 100 × (1 + 5/30) ≈ 116.7.
    expect(rec.bestE1rm?.set.set_id).toBe(4);
    expect(rec.bestE1rm?.value).toBeCloseTo(120);
  });

  it('keeps the first set on a tie', () => {
    const rec = computeRecords([set(1, 100, 5), set(2, 100, 5)]);
    expect(rec.maxWeight?.set.set_id).toBe(1);
  });

  it('has no weight records for body-weight sets without extra load', () => {
    const rec = computeRecords([set(1, null, 10), set(2, 0, 12)]);
    expect(rec.maxWeight).toBeUndefined();
    expect(rec.bestE1rm).toBeUndefined();
    expect(rec.maxReps?.value).toBe(12);
  });

  it('is empty with no sets', () => {
    expect(computeRecords([])).toEqual({});
  });
});

describe('with the database', () => {
  beforeEach(freshDb);

  const lastSetId = () => db.getFirstSync<{ id: number }>('SELECT MAX(id) AS id FROM sets')!.id;

  describe('listWorkoutSummaries', () => {
    it('counts only completed working sets and skips unfinished workouts', () => {
      logWorkout(local(2026, 12, 1), [
        {
          exercise: 'Panca piana',
          sets: [{ weight: 40, reps: 10, warmup: true }, { weight: 80, reps: 5 }, { weight: 80, reps: 4 }, { weight: 80, reps: 3, done: false }],
        },
        { exercise: 'Trazioni', bodyweight: true, sets: [{ reps: 8 }] },
      ]);
      logWorkout(local(2026, 12, 3), [{ exercise: 'Panca piana', sets: [{ weight: 80, reps: 5 }] }], { ended: null });

      const summaries = listWorkoutSummaries();
      expect(summaries).toHaveLength(1);
      expect(summaries[0]).toMatchObject({ exercises: 2, sets: 3, volume: 80 * 5 + 80 * 4 });
    });
  });

  describe('exerciseSessions', () => {
    it('groups sets by workout with the best e1RM of each', () => {
      logWorkout(local(2026, 12, 1), [{ exercise: 'Panca piana', sets: [{ weight: 80, reps: 5, rir: 0 }, { weight: 85, reps: 3, rir: 0 }] }]);
      logWorkout(local(2026, 12, 4), [{ exercise: 'Panca piana', sets: [{ weight: 82.5, reps: 5, rir: 1 }] }]);

      const sessions = exerciseSessions(exerciseId('Panca piana'));
      expect(sessions.map((s) => s.sets.length)).toEqual([2, 1]);
      // 85 × 3 (≈ 93.5) beats 80 × 5 (≈ 93.3).
      expect(sessions[0].bestE1rm).toBeCloseTo(85 * (1 + 3 / 30));
      expect(sessions[1].bestE1rm).toBeCloseTo(82.5 * (1 + 6 / 30));
      expect(sessions[0].maxReps).toBe(5);
    });
  });

  describe('detectPRs', () => {
    it('reports nothing in the first workout of an exercise', () => {
      logWorkout(local(2026, 12, 1), [{ exercise: 'Panca piana', sets: [{ weight: 80, reps: 5 }, { weight: 90, reps: 5 }] }]);
      expect(detectPRs(lastSetId())).toEqual([]);
    });

    it('reports a heavier weight and a better estimated 1RM', () => {
      logWorkout(local(2026, 12, 1), [{ exercise: 'Panca piana', sets: [{ weight: 80, reps: 5, rir: 0 }] }]);
      logWorkout(local(2026, 12, 4), [{ exercise: 'Panca piana', sets: [{ weight: 85, reps: 5, rir: 0 }] }]);

      expect(detectPRs(lastSetId())).toEqual([
        { kind: 'weight', label: 'Peso massimo', value: '85 kg' },
        { kind: 'e1rm', label: '1RM stimato', value: '99.2 kg' },
      ]);
    });

    it('ignores warm-ups, both as records and as the set checked', () => {
      logWorkout(local(2026, 12, 1), [{ exercise: 'Panca piana', sets: [{ weight: 80, reps: 5, rir: 0 }] }]);
      logWorkout(local(2026, 12, 4), [{ exercise: 'Panca piana', sets: [{ weight: 100, reps: 5, warmup: true }] }]);
      expect(detectPRs(lastSetId())).toEqual([]);
    });

    it('reports rep records only for body-weight exercises', () => {
      logWorkout(local(2026, 12, 1), [
        { exercise: 'Trazioni', bodyweight: true, sets: [{ reps: 8 }] },
        { exercise: 'Leg extension', sets: [{ weight: 50, reps: 10, rir: 2 }] },
      ]);
      logWorkout(local(2026, 12, 4), [{ exercise: 'Trazioni', bodyweight: true, sets: [{ reps: 10 }] }]);
      expect(detectPRs(lastSetId())).toEqual([{ kind: 'reps', label: 'Ripetizioni massime', value: '10' }]);

      logWorkout(local(2026, 12, 6), [{ exercise: 'Leg extension', sets: [{ weight: 40, reps: 15, rir: 2 }] }]);
      expect(detectPRs(lastSetId()).map((h) => h.label)).not.toContain('Ripetizioni massime');
    });

    it('calls extra load on body-weight exercises "Zavorra massima"', () => {
      logWorkout(local(2026, 12, 1), [{ exercise: 'Trazioni', bodyweight: true, sets: [{ weight: 5, reps: 8 }] }]);
      logWorkout(local(2026, 12, 4), [{ exercise: 'Trazioni', bodyweight: true, sets: [{ weight: 10, reps: 6 }] }]);
      expect(detectPRs(lastSetId())[0]).toEqual({ kind: 'weight', label: 'Zavorra massima', value: '10 kg' });
    });

    it('ignores warm-ups and sets not done, before and now', () => {
      logWorkout(local(2026, 12, 1), [{ exercise: 'Panca piana', sets: [{ weight: 100, reps: 5, warmup: true }, { weight: 80, reps: 5 }] }]);
      logWorkout(local(2026, 12, 3), [{ exercise: 'Panca piana', sets: [{ weight: 85, reps: 5, done: false }] }]);
      expect(detectPRs(lastSetId())).toEqual([]);
      logWorkout(local(2026, 12, 5), [{ exercise: 'Panca piana', sets: [{ weight: 90, reps: 5, warmup: true }] }]);
      expect(detectPRs(lastSetId())).toEqual([]);
      logWorkout(local(2026, 12, 7), [{ exercise: 'Panca piana', sets: [{ weight: 82.5, reps: 5 }] }]);
      expect(detectPRs(lastSetId()).map((h) => h.label)).toEqual(['Peso massimo', '1RM stimato']);
    });

    it('agrees with computeRecords on the estimated 1RM, set after set', () => {
      // Deterministic pseudo-random sets, including RIR 0, negative RIR and single reps.
      let seed = 7;
      const rand = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
      for (let w = 0; w < 25; w++) {
        logWorkout(local(2026, 10, 1 + w), [
          { exercise: 'Panca piana', sets: [{ weight: 60 + rand(40) + rand(2) * 0.5, reps: 1 + rand(10), rir: rand(5) - 1 }] },
        ]);
        const id = lastSetId();
        const all = exerciseSets(exerciseId('Panca piana'));
        const before = computeRecords(all.filter((x) => x.set_id !== id)).bestE1rm?.value ?? null;
        const set = all.find((x) => x.set_id === id)!;
        const est = e1rm(set.weight, set.reps, set.rir)!;
        const expected = w > 0 && before != null && est > before;
        expect(detectPRs(id).some((h) => h.label === '1RM stimato')).toBe(expected);
      }
    });
  });
});

describe('weekly streak and workout records', () => {
  beforeEach(() => freshDb());
  const bench = (w: number) => [{ exercise: 'Panca', sets: [{ weight: w, reps: 5, rir: 0 }] }];

  it('counts consecutive weeks, and keeps the streak alive until the week ends', () => {
    logWorkout(local(2026, 12, 1), bench(60)); // Tuesday, week of Nov 30
    logWorkout(local(2026, 12, 9), bench(60)); // week of Dec 7
    logWorkout(local(2026, 11, 20), bench(60)); // earlier, gap before
    expect(weeklyStreak(local(2026, 12, 10))).toBe(2);
    expect(weeklyStreak(local(2026, 12, 15))).toBe(2); // this week is still empty
    expect(weeklyStreak(local(2026, 12, 22))).toBe(0);
  });

  it('lists exercises with a new record, ignoring first workouts', () => {
    const first = logWorkout(local(2026, 12, 1), bench(60));
    expect(workoutRecordExercises(first)).toEqual([]);
    const second = logWorkout(local(2026, 12, 8), bench(65));
    expect(workoutRecordExercises(second)).toEqual(['Panca']);
    const third = logWorkout(local(2026, 12, 15), bench(60));
    expect(workoutRecordExercises(third)).toEqual([]);
  });
});
