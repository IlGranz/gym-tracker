import { freshDb, local, logWorkout } from '../../../test/helpers';
import { db } from '../db';
import { toCsv, WORKOUT_HEADER, workoutRows } from '../sheets';

describe('workoutRows', () => {
  beforeEach(freshDb);

  it('writes one row per completed working set, in sheet column order', () => {
    const wid = logWorkout(
      local(2026, 12, 7, 18, 5),
      [
        {
          exercise: 'Panca piana',
          targetRir: '0-1',
          rest: 240,
          sets: [{ weight: 40, reps: 8, warmup: true }, { weight: 80, reps: 5, rir: 1 }, { weight: 80, reps: 4, rir: 0 }],
        },
      ],
      { name: 'Torso A', block: 'F1-B Cut', ended: local(2026, 12, 7, 19, 17) },
    );

    const rows = workoutRows([wid]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveLength(WORKOUT_HEADER.length);
    expect(rows[0]).toEqual([wid, '2026-12-07', '18:05', 72, 'F1-B Cut', 'Torso A', 1, 'Panca piana', 1, 80, 5, 1, 96, '0-1', 240]);
    // Set numbers skip the warm-up before them.
    expect(rows.map((r) => r[8])).toEqual([1, 2]);
  });

  it('leaves out unfinished sets and workouts still in progress', () => {
    logWorkout(local(2026, 12, 7), [{ exercise: 'Panca piana', sets: [{ weight: 80, reps: 5 }, { weight: 80, reps: 5, done: false }] }]);
    logWorkout(local(2026, 12, 9), [{ exercise: 'Panca piana', sets: [{ weight: 80, reps: 5 }] }], { ended: null });
    expect(workoutRows(null)).toHaveLength(1);
  });

  it('numbers exercises 1..n even with gaps in their positions', () => {
    const wid = logWorkout(local(2026, 12, 7), [
      { exercise: 'Panca piana', sets: [{ weight: 80, reps: 5 }] },
      { exercise: 'Trazioni', sets: [{ reps: 8 }] },
      { exercise: 'Pec fly', sets: [{ weight: 30, reps: 12 }] },
    ]);
    // Removing the middle exercise leaves positions 0 and 2.
    db.runSync("DELETE FROM workout_items WHERE workout_id = ? AND position = 1", wid);

    expect(workoutRows([wid]).map((r) => [r[6], r[7]])).toEqual([
      [1, 'Panca piana'],
      [2, 'Pec fly'],
    ]);
  });

  it('returns nothing for an empty id list', () => {
    logWorkout(local(2026, 12, 7), [{ exercise: 'Panca piana', sets: [{ weight: 80, reps: 5 }] }]);
    expect(workoutRows([])).toEqual([]);
  });
});

describe('toCsv', () => {
  it('quotes cells with commas, quotes or new lines', () => {
    const csv = toCsv(['a', 'b', 'c'], [
      ['semplice', 'con, virgola', 'con "virgolette"'],
      [1.5, null, 'riga\nnuova'],
    ]);
    expect(csv).toBe('a,b,c\nsemplice,"con, virgola","con ""virgolette"""\n1.5,,"riga\nnuova"');
  });
});
