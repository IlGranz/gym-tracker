import { freshDb, local, logWorkout } from '../../../test/helpers';
import { dayOfKey } from '../days';
import { forgetHistory, loadHistory } from '../muscleHistory';
import { createVolume, VOLUME_LEVELS, volumeColor, volumeLevel, volumeStarts, weeklySets } from '../muscleVolume';
import { ids, loadWeek, summarize } from '../muscles';

beforeEach(() => {
  freshDb();
  forgetHistory();
});
const set = { weight: 50, reps: 8, rir: 1 };
const at = (key: string, window: number) => createVolume(loadHistory())(dayOfKey(key), window);

test('7 days on 15 December go from 9 to 15 December, both included', () => {
  for (const d of [8, 9, 15, 16]) logWorkout(local(2026, 12, d), [{ exercise: 'Panca piana', sets: [set, set] }]);
  expect(at('2026-12-15', 7)[1]).toMatchObject({ direct: 4, indirect: 0, sessions: 2 });
  expect(at('2026-12-15', 14)[1].direct).toBe(6);
  expect(at('2026-12-07', 7)[1].direct).toBe(0);
});
test('direct and indirect sets follow the exercise map; warm-ups and open sets do not count', () => {
  logWorkout(local(2026, 12, 15, 23, 59), [
    { exercise: 'Trazioni', bodyweight: true, sets: [{ reps: 5 }, { reps: 5, warmup: true }, { reps: 5, done: false }] },
    { exercise: 'Rematore presa 5', sets: [set, set] },
  ]);
  const v = at('2026-12-15', 7);
  expect(v[2]).toMatchObject({ direct: 1, indirect: 2, sessions: 1 });
  expect(v[3]).toMatchObject({ direct: 2, indirect: 1 });
  expect(v[2].exercises.map((e) => [e.name, e.primary])).toEqual([['Trazioni', true], ['Rematore presa 5', false]]);
});
test('levels start exactly at the sets of that muscle, and no sets is not a level', () => {
  const [REAR, QUADS] = [6, 12];
  expect(volumeStarts(QUADS)).toEqual([0, 8, 13, 18]);
  expect(volumeStarts(REAR)).toEqual([0, 6, 12, 18]);
  expect(volumeStarts(11)).toEqual([0, 4, 15, 25]);
  expect(volumeLevel(QUADS, 0)).toBeNull();
  expect([0.5, 7.5, 8, 12.5, 13, 17.5, 18, 40].map((n) => volumeLevel(QUADS, n))).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  expect([volumeLevel(REAR, 7), volumeLevel(QUADS, 7)]).toEqual([1, 0]);
});
test('every muscle has its own growing scale', () => {
  for (const id of ids) {
    const starts = volumeStarts(id);
    expect(starts.every((n, i) => !i || n > starts[i - 1])).toBe(true);
  }
  expect(volumeColor(0, 0, 'bare')).toBe('bare');
  expect(volumeColor(1, 6, 'bare')).toBe(VOLUME_LEVELS[1].color);
});
test('an indirect set is worth half and longer periods use the weekly average', () => {
  expect(weeklySets({ direct: 4, indirect: 10 })).toBe(9);
  expect(weeklySets({ direct: 40, indirect: 0 }, 28)).toBe(10);
  expect(weeklySets({ direct: 0, indirect: 2 }, 14)).toBe(0.5);
});
test('past workouts leave the typical week as it was', () => {
  const before = summarize(loadWeek());
  logWorkout(local(2026, 12, 15), [{ exercise: 'Panca piana', sets: [set] }]);
  expect(summarize(loadWeek())).toEqual(before);
});
