import { freshDb } from '../../../test/helpers';
import { loadWeek, saveTargets } from '../muscles';
import { addRoutineItem, setSetting, updateRoutineItem } from '../repo';
import { leadChange, muscleChanges, routineWeek } from '../routineVolume';
beforeEach(freshDb);

const torso = () => loadWeek()[0];
const item = (name: string) => torso().items.find((e) => e.name === name)!;

test('one more set moves its direct muscles by one and the indirect ones by half', () => {
  const { id } = torso();
  const before = routineWeek(id).sets;
  updateRoutineItem(item('Rematore manubri').id, { sets: 3 });
  const changes = muscleChanges(before, routineWeek(id).sets);
  expect(changes[0]).toEqual({ id: 2, from: 12, to: 13 });
  expect(changes.slice(1).map((c) => [c.id, c.to - c.from])).toEqual([[3, 0.5], [6, 0.5], [7, 0.5], [9, 0.5]]);
  expect(leadChange(changes)?.id).toBe(2);
});

test('the muscle that reaches another level is the one named', () => {
  expect(leadChange([{ id: 1, from: 11, to: 12 }, { id: 4, from: 10.5, to: 11 }])?.id).toBe(4);
  expect(leadChange([])).toBeNull();
});

test('a routine left out of the week still counts once while it is edited', () => {
  const { id } = torso();
  const once = routineWeek(id).sets;
  setSetting('muscles.week.' + id, '0');
  expect(routineWeek(id).sets).toEqual(once);
  setSetting('muscles.week.' + id, '2');
  expect(routineWeek(id).sets[1]).toBe(once[1] + 5);
});

test('exercises without muscles are listed and change nothing', () => {
  const { id } = torso();
  const pec = item('Pec fly');
  const before = routineWeek(id);
  expect(before.unmapped).toEqual([]);
  saveTargets(pec.exercise_id, { direct: [], indirect: [] });
  addRoutineItem(id, pec.exercise_id);
  expect(routineWeek(id).unmapped).toEqual(['Pec fly']);
});
