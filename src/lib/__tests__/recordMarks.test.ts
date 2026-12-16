import { freshDb, local, logWorkout } from '../../../test/helpers';
import { db } from '../db';
import { clearRecordMarks, getRecordMark, markOf, recheckRecordMark, setRecordMark } from '../recordMarks';
import type { PRHit } from '../stats';

const weight: PRHit = { kind: 'weight', label: 'Peso massimo', value: '80 kg' };
const est: PRHit = { kind: 'e1rm', label: '1RM stimato', value: '90 kg' };

describe('record marks', () => {
  beforeEach(() => {
    freshDb();
    clearRecordMarks();
  });

  it('marks a set only when it beats a record, gold only for a load record', () => {
    expect(markOf([], true)).toBeNull();
    expect(markOf([weight, est], true)).toMatchObject({ weight: true });
    expect(markOf([est], true)).toMatchObject({ weight: false });
  });

  it('gives a bounce only to a medal that comes from ticking the set', () => {
    expect(markOf([weight], true)!.reveal).toBeGreaterThan(0);
    expect(markOf([weight], false)!.reveal).toBe(0);
  });

  it('keeps an earlier medal when a later set of the same exercise is heavier', () => {
    setRecordMark(1, markOf([weight], true));
    setRecordMark(2, markOf([weight], true));
    expect(getRecordMark(1)).toBeTruthy();
    expect(getRecordMark(2)).toBeTruthy();
  });

  it('takes the medal away when the set is unticked, and clears all at the end', () => {
    setRecordMark(1, markOf([weight], true));
    setRecordMark(3, markOf([est], true));
    setRecordMark(1, null);
    expect(getRecordMark(1)).toBeUndefined();
    clearRecordMarks();
    expect(getRecordMark(3)).toBeUndefined();
  });

  it('checks a corrected set again against the other sets', () => {
    logWorkout(local(2026, 12, 1), [{ exercise: 'Panca piana', sets: [{ weight: 80, reps: 5, rir: 0 }] }]);
    logWorkout(local(2026, 12, 4), [{ exercise: 'Panca piana', sets: [{ weight: 85, reps: 5, rir: 0 }] }]);
    const id = db.getFirstSync<{ id: number }>('SELECT MAX(id) AS id FROM sets')!.id;
    setRecordMark(id, markOf([weight], true));
    // Corrected down to less than last time: no record any more.
    db.runSync('UPDATE sets SET weight = 70, reps = 3 WHERE id = ?', id);
    recheckRecordMark(id);
    expect(getRecordMark(id)).toBeUndefined();
    // Corrected up again: the medal comes back, without the bounce.
    db.runSync('UPDATE sets SET weight = 90, reps = 5 WHERE id = ?', id);
    recheckRecordMark(id);
    expect(getRecordMark(id)).toEqual({ weight: true, reveal: 0 });
  });
});
