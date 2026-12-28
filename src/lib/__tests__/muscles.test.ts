import { freshDb } from '../../../test/helpers';
import { loadWeek, saveTargets, summarize, targetsFor } from '../muscles';
import { deleteRoutine, setSetting, updateRoutineItem } from '../repo';
beforeEach(freshDb);
test('all seed exercises are mapped and compound lifts count each session once', () => {
  const week = loadWeek();
  expect(week.flatMap((p) => p.items).filter((e) => !e.direct.length)).toEqual([]);
  week[3].count = 0;
  const v = summarize(week);
  expect(v[1]).toMatchObject({ direct: 10, sessions: 2 });
  expect(v[7]).toMatchObject({ direct: 4, indirect: 14, sessions: 3 });
  expect(v[14].direct).toBe(2);
});
test('real sets and persisted frequencies are used; deleting a routine clears its frequency', () => {
  const p = loadWeek()[0];
  updateRoutineItem(p.items[0].id, { sets: 5 });
  setSetting('muscles.week.' + p.id, '2');
  expect(summarize(loadWeek())[1].direct).toBe(23);
  deleteRoutine(p.id);
  expect(summarize(loadWeek())[1].direct).toBe(5);
});
test('custom mappings are exclusive, can be reset and unknown lifts do not count', () => {
  expect(targetsFor(99, 'custom').direct).toEqual([]);
  saveTargets(99, { direct: [1, 1], indirect: [1, 4, 91] });
  expect(targetsFor(99, 'custom')).toEqual({ direct: [1], indirect: [4] });
  saveTargets(99, null);
  expect(targetsFor(99, 'custom').direct).toEqual([]);
  expect(summarize(loadWeek().map((p) => ({ ...p, count: 0 }))).every((v) => !v.sessions)).toBe(true);
});
