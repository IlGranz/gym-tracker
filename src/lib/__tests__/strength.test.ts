import { freshDb, exerciseId, local, logWorkout, type SetSpec } from '../../../test/helpers';
import { dayOfKey, keyOfDay, monthsBefore } from '../days';
import { bodyweightAt, forgetHistory, loadHistory } from '../muscleHistory';
import { muscles } from '../muscles';
import { ensureExercise, saveMeasurement, updateExercise } from '../repo';
import { workoutRows } from '../sheets';
import { e1rm, exerciseSets } from '../stats';
import raw from '../strength/forza-v3.json';
import { defaultConfig, getConfig, saveConfig, setInclusion, type ExerciseConfig } from '../strength/config';
import { getLinks, setLink, syncLinks } from '../strength/links';
import { addedNeeded, addedPoints, epleyNeeded, epleyPoints, fmtPoints, freeNeeded, freePoints, kgKnots, levelIndex, levelProgress, pointsColor, roundUp } from '../strength/points';
import { FORZA, parseForza, type Spec } from '../strength/rules';
import { assess, combine, createStrength, nextGoal, personalProgress, type Item, type Performance, type Tracked } from '../strength/score';

beforeEach(() => {
  freshDb();
  forgetHistory();
});

const day = dayOfKey;
const spec = (id: string) => FORZA.specs.get(id)!;
const weigh = (date: string, weight: number) => saveMeasurement(date, { weight } as never, null);
const log = (date: string, exercise: string, sets: SetSpec[], bodyweight = false) => {
  const [y, m, d] = date.split('-').map(Number);
  return logWorkout(local(y, m, d), [{ exercise, bodyweight, sets }]);
};
const model = () => {
  syncLinks();
  return createStrength(loadHistory());
};
const configure = (name: string, id: string, patch: Partial<ExerciseConfig>) => {
  ensureExercise(name, false);
  saveConfig(exerciseId(name), { ...getConfig(exerciseId(name), spec(id)), ...patch });
};
const confirm = (name: string, id: string) => configure(name, id, { variantConfirmed: true });
const [CHEST, LATS, UPPER, FRONT, SIDE, ABS, QUADS] = [1, 2, 3, 4, 5, 10, 12];
const set = (weight: number | null, reps: number | null, rir: number | null = 0): SetSpec => ({ weight, reps, rir });

describe('forza-v3.json', () => {
  it.each(raw.tests.map((t, i) => [i, t.id, t] as const))('case %i: %s', (_, id, t) => {
    const link = { spec: id, alias: spec(id).name };
    const p = assess(
      { exercise: 1, workout: 1, day: 100, weight: t.kg, reps: t.reps, rir: t.rir }, spec(id), link, [{ day: 100, kg: t.bw }],
    ) as Performance;
    expect(Math.abs(p.points! - t.expectedPoints)).toBeLessThanOrEqual(0.001);
    if ('expectedMaxKg' in t) expect(p.oneRm).toBeCloseTo(t.expectedMaxKg!, 6);
  });
  it('names the same muscles as the 3D body', () => {
    expect(raw.muscleNames).toEqual([...muscles]);
  });
  it('is refused when something is wrong', () => {
    const broken = (change: (file: typeof raw) => void) => {
      const file = JSON.parse(JSON.stringify(raw)) as typeof raw;
      change(file);
      return () => parseForza(file);
    };
    expect(broken(() => {})).not.toThrow();
    expect(broken((f) => f.exercises[0].thresholds85Kg!.reverse())).toThrow('soglie di bench');
    expect(broken((f) => f.muscleNames.reverse())).toThrow('nomi dei muscoli');
    expect(broken((f) => (f.weighted['12'].leg_press = 0.7))).toThrow('pesi del gruppo 12');
    expect(broken((f) => f.firstEligible['1'].push('military'))).toThrow('military nel gruppo 1');
    expect(broken((f) => (f.exercises[1].name = 'Panca  PIANA'))).toThrow('nome ripetuto');
  });
});

describe('points', () => {
  const lifts = [...FORZA.specs.values()].filter((s) => s.metric === 'epley').map((s) => [s.id, s] as [string, Spec]);
  it.each(lifts)('%s gives 0, 20, 40, 60, 80, 100 at its thresholds, at any body weight', (_, s) => {
    for (const body of [60, 85, 84.4, 120]) {
      const knots = kgKnots(s, body);
      expect(knots.map((kg) => epleyPoints(s, kg, body))).toEqual([0, 20, 40, 60, 80, 100]);
      expect(knots.map((kg) => levelIndex(epleyPoints(s, kg, body)))).toEqual([0, 1, 2, 3, 4, 5]);
      for (const p of [20, 40, 60, 80, 100]) expect(epleyNeeded(s, p, body)).toBe(knots[p / 20]);
    }
    expect(epleyPoints(s, s.thresholds![4] * 2, 85)).toBe(100);
    expect(levelIndex(epleyPoints(s, s.thresholds![0] - 0.001, 85))).toBe(0);
  });
  it('scales the thresholds with body weight to the power of 2/3', () => {
    expect(kgKnots(spec('bench'), 85)[2]).toBe(85);
    expect(kgKnots(spec('bench'), 68)[2]).toBeCloseTo(85 * 0.8 ** (2 / 3), 9);
  });
  it('does not round before giving the level', () => {
    expect(levelIndex(39.999)).toBe(1);
    expect(fmtPoints(39.999)).toBe('39,9');
    expect(levelIndex(40)).toBe(2);
  });
  it('counts pull-ups by completed reps, up to 60', () => {
    expect([0, 3, 7, 12, 13, 30].map(freePoints)).toEqual([0, 20, 40, 60, 60, 60]);
    expect(freePoints(5)).toBe(30);
    expect([20, 40, 60].map(freeNeeded)).toEqual([3, 7, 12]);
    expect(freeNeeded(45)).toBe(9);
    expect(freeNeeded(80)).toBeNull();
  });
  it('counts the added weight really lifted, scaling only that', () => {
    expect([0, 5, 10, 25, 45, 90].map((kg) => addedPoints(kg, 85))).toEqual([40, 50, 60, 80, 100, 100]);
    expect(addedPoints(10 * (100 / 85) ** (2 / 3), 100)).toBe(60);
    expect(addedNeeded(80, 85)).toBe(25);
    expect(addedNeeded(40, 85)).toBeNull();
  });
  it('makes the color brighter inside a level and full at the last', () => {
    expect(pointsColor(null)).toBe('#8293A5');
    expect(pointsColor(100)).toBe('#c5a4ff');
    const channel = (points: number) => parseInt(pointsColor(points).slice(1, 3), 16);
    expect(channel(0)).toBe(Math.round(255 * 0.76));
    expect(channel(10)).toBe(Math.round(255 * 0.88));
    expect(channel(19.999)).toBe(255);
    expect([0, 10, 20, 100].map(levelProgress)).toEqual([0, 0.5, 0, 1]);
  });
  it('uses the Epley of the app', () => {
    expect(e1rm(85, 3, 0)).toBeCloseTo(93.5, 9);
    expect(e1rm(100, 1, 0)).toBe(100);
    expect(e1rm(135, 6, 1)).toBeCloseTo(166.5, 9);
  });
});

describe('links', () => {
  it('needs the same name, not a similar one', () => {
    for (const n of ['panca  PIANA', 'Panca piana stretta', 'Trazioni zavorrate']) ensureExercise(n, false);
    syncLinks();
    const links = getLinks();
    expect(links.get(exerciseId('Trazioni zavorrate'))).toEqual({ spec: 'pullup', alias: 'Trazioni zavorrate' });
    expect(links.has(exerciseId('Panca piana stretta'))).toBe(false);
    expect(links.get(exerciseId('Trazioni'))!.spec).toBe('pullup');
  });
  it('survives a rename and does not pass to a new exercise with the old name', () => {
    syncLinks();
    const id = exerciseId('Panca piana');
    updateExercise(id, { name: 'La mia panca' });
    const other = ensureExercise('Panca piana', false);
    syncLinks();
    expect(getLinks().get(id)!.spec).toBe('bench');
    expect(getLinks().has(other)).toBe(false);
  });
  it('keeps the choice of the user', () => {
    syncLinks();
    const id = exerciseId('Panca piana');
    setLink(id, null);
    syncLinks();
    expect(getLinks().has(id)).toBe(false);
    setLink(id, 'bench_light');
    syncLinks();
    expect(getLinks().get(id)!.spec).toBe('bench_light');
  });
  it('writes nothing when there is nothing new', () => {
    syncLinks();
    const history = loadHistory();
    syncLinks();
    expect(loadHistory()).toBe(history);
  });
});

describe('which sets count', () => {
  const points = (sets: SetSpec[]) => {
    weigh('2026-12-20', 85);
    log('2026-12-20', 'Panca piana', sets);
    return model().at(day('2026-12-20'))[CHEST];
  };
  it('leaves out warm-ups, open sets, high RIR, long sets and broken data', () => {
    const m = points([
      { ...set(150, 3), warmup: true }, { ...set(150, 3), done: false }, set(150, 3, 3), set(150, 11, 2), set(150, 13),
      set(null, 5), set(0, 5), set(150, 0), set(150, null), set(150, 2.5), set(80, 10, 2),
    ]);
    expect(m.items[0].best).toMatchObject({ weight: 80, reps: 10, rir: 2 });
  });
  it('says what is wrong when nothing is valid', () => {
    expect(points([set(null, 5)])).toMatchObject({ points: null, level: null, items: [{ share: 0, problem: 'kg' }] });
  });
  it('counts a missing RIR as 0', () => {
    const m = points([set(85, 3, null)]);
    expect(m.points).toBeCloseTo(48.5, 9);
    expect(m.items[0].best!.rir).toBeNull();
  });
  it('ignores a workout still open', () => {
    weigh('2026-12-20', 85);
    logWorkout(local(2026, 12, 20), [{ exercise: 'Panca piana', sets: [set(85, 3)] }], { ended: null });
    expect(model().tracked).toEqual([]);
  });
  it('prefers the latest set when the points are the same', () => {
    weigh('2026-12-10', 85);
    weigh('2026-12-20', 85);
    log('2026-12-10', 'Panca piana', [set(85, 3)]);
    log('2026-12-20', 'Panca piana', [set(85, 3)]);
    expect(model().at(day('2026-12-24'))[CHEST].items[0].best!.day).toBe(day('2026-12-20'));
  });
});

describe('body weight', () => {
  it('takes the day, then the closest earlier one within 14 days, never a later one', () => {
    weigh('2026-11-01', 90);
    weigh('2026-11-10', 88);
    const { weights } = loadHistory();
    expect(bodyweightAt(weights, day('2026-11-10'))).toEqual({ kg: 88, estimated: false });
    expect(bodyweightAt(weights, day('2026-11-09'))).toEqual({ kg: 90, estimated: true });
    expect(bodyweightAt(weights, day('2026-11-24'))).toEqual({ kg: 88, estimated: true });
    expect(bodyweightAt(weights, day('2026-11-25'))).toBeNull();
    expect(bodyweightAt(weights, day('2026-10-31'))).toBeNull();
  });
  it('gives no points in kg without one, and keeps the set', () => {
    log('2026-12-21', 'Panca piana', [set(85, 3)]);
    weigh('2026-12-22', 84);
    const m = model().at(day('2026-12-24'))[CHEST];
    expect(m).toMatchObject({ points: null, level: null, items: [{ problem: 'bodyweight' }] });
    expect(m.items[0].best!.oneRm).toBeCloseTo(93.5, 9);
  });
});

describe('pull-ups', () => {
  const pull = (sets: SetSpec[], name = 'Trazioni') => {
    log('2026-12-21', name, sets, true);
    return model().at(day('2026-12-21'))[LATS];
  };
  it('need no body weight without added weight, whatever the RIR', () => {
    expect(pull([set(null, 5, 1)]).points).toBe(30);
    expect(pull([set(0, 7, 4)]).points).toBe(40);
  });
  it('need it with added weight, and the better way wins', () => {
    expect(pull([set(10, 1)]).points).toBeNull();
    weigh('2026-12-21', 85);
    expect(pull([set(null, 5)]).points).toBe(60);
    expect(pull([set(null, 14)]).items[0].best).toMatchObject({ path: 'free', points: 60 });
    expect(pull([set(25, 1)]).points).toBe(80);
  });
  it('do not count a forgotten weight, an assisted set or the band', () => {
    expect(pull([set(null, 8)], 'Trazioni zavorrate')).toMatchObject({ points: null, items: [{ problem: 'kg' }] });
    freshDb();
    forgetHistory();
    expect(pull([set(-20, 8)]).points).toBeNull();
    freshDb();
    forgetHistory();
    expect(pull([set(20, 12)], 'Trazioni con elastico')).toMatchObject({ points: null, items: [{ tracked: { block: 'personal' } }] });
  });
  it('show both ways to the next level', () => {
    weigh('2026-12-21', 85);
    expect(nextGoal(pull([set(null, 8)]), 85)!.options[0]).toMatchObject({ freeReps: 12, addedKg: 10 });
    expect(nextGoal(pull([set(null, 12)]), 85)!.options[0]).toMatchObject({ freeReps: null, addedKg: 25 });
    freshDb();
    forgetHistory();
    expect(nextGoal(pull([set(null, 5)]), 85)!.options[0]).toMatchObject({ freeReps: 7, addedKg: null });
  });
});

describe('muscles', () => {
  it('rate the side delts on dumbbells when there are any, also when the cable is better', () => {
    weigh('2026-12-20', 85);
    log('2026-12-20', 'Alzate laterali cavo', [set(15, 10)]);
    expect(model().at(day('2026-12-20'))[SIDE].points).toBe(100); // 15 x 10 is 20 kg
    log('2026-12-20', 'Alzate laterali manubri', [set(12, 12)]);
    const m = model().at(day('2026-12-20'))[SIDE];
    expect(m.points).toBeCloseTo(54, 9);
    expect(m.items.map((i) => [i.tracked.spec.id, i.share])).toEqual([['db_lateral', 1], ['cable_lateral', 0]]);
  });
  it('rate the first exercise of the list that is valid', () => {
    weigh('2026-12-20', 85);
    log('2026-12-20', 'Lat machine', [set(120, 1)]);
    expect(model().at(day('2026-12-20'))[LATS].points).toBe(80);
    log('2026-12-20', 'Trazioni', [set(null, 3)], true);
    const m = model().at(day('2026-12-20'))[LATS];
    expect(m.points).toBe(20);
    expect(m.items.map((i) => [i.tracked.spec.id, i.share])).toEqual([['pullup', 1], ['lat_pulldown', 0]]);
  });
  it('leave out technical variants and never pass points to other muscles', () => {
    weigh('2026-12-20', 85);
    log('2026-12-20', 'Panca leggera', [set(100, 1)]);
    log('2026-12-20', 'Panca 2 fermi', [set(100, 1)]);
    expect(model().at(day('2026-12-20'))[CHEST].points).toBeNull();
    log('2026-12-20', 'Panca piana', [set(85, 1)]);
    const all = model().at(day('2026-12-20'));
    expect(all[CHEST].points).toBe(40);
    expect(all.map((m, i) => (m.points == null ? 0 : i)).filter(Boolean)).toEqual([CHEST]);
  });
  it('wait for the confirmation of a variant', () => {
    weigh('2026-12-20', 85);
    log('2026-12-20', 'Military press', [set(50, 1)]);
    let all = model().at(day('2026-12-20'));
    expect(all[FRONT]).toMatchObject({ points: null, items: [{ tracked: { block: 'variant' } }] });
    confirm('Military press', 'military');
    log('2026-12-20', 'Rematore manubri', [set(38, 1)]);
    all = model().at(day('2026-12-20'));
    expect(all[FRONT].points).toBe(40);
    // For strength the row rates the upper back, whatever the volume map says.
    expect(all[UPPER].points).toBe(40);
    expect(all[LATS].points).toBeNull();
  });
  it('know what the user already said, and let them change it', () => {
    weigh('2026-12-20', 85);
    log('2026-12-20', 'Curl su panca', [set(18, 1)]);
    log('2026-12-20', 'Skullcrusher', [set(32, 1)]);
    log('2026-12-20', 'Rematore macchina', [set(78, 1)]);
    const on = (group: number) => model().at(day('2026-12-20'))[group];
    expect(on(7).points).toBe(40);
    expect(on(8).points).toBe(40);
    expect(on(UPPER)).toMatchObject({ points: null, items: [{ tracked: { block: 'off' } }] });
    configure('Rematore macchina', 'machine_row', { counted: true });
    configure('Curl su panca', 'incline_curl', { variantConfirmed: false });
    expect(on(UPPER).points).toBe(40);
    expect(on(7).points).toBeNull();
    // An older saved setup knows nothing of `counted`: the default stays.
    configure('Rematore macchina', 'machine_row', { counted: undefined });
    expect(on(UPPER).points).toBeNull();
  });
  it('rate the cable crunch only at 1:1, and take it back', () => {
    weigh('2026-12-20', 85);
    log('2026-12-20', 'Crunch al cavo', [set(70, 1)]);
    // Confirmed by the user on their own machine, until they take it back.
    expect(model().at(day('2026-12-20'))[ABS].points).toBe(40);
    configure('Crunch al cavo', 'cable_crunch', { ratioConfirmed: false });
    expect(model().at(day('2026-12-20'))[ABS]).toMatchObject({ points: null, items: [{ tracked: { block: 'ratio' }, best: { oneRm: 70 } }] });
    configure('Crunch al cavo', 'cable_crunch', { ratioConfirmed: true });
    expect(model().at(day('2026-12-20'))[ABS].points).toBe(40);
  });
  it('can leave machines and cables out, each on its own', () => {
    weigh('2026-12-20', 85);
    log('2026-12-20', 'Leg press', [set(155, 1)]);
    log('2026-12-20', 'Alzate laterali cavo', [set(8, 1)]);
    const got = () => [model().at(day('2026-12-20'))[QUADS].points, model().at(day('2026-12-20'))[SIDE].points];
    expect(got()).toEqual([40, 40]);
    setInclusion('machines', false);
    expect(got()).toEqual([null, 40]);
    setInclusion('machines', true);
    setInclusion('cables', false);
    expect(got()).toEqual([40, null]);
  });
});

describe('means', () => {
  const item = (id: string, points: number | null): Omit<Item, 'share'> => ({
    tracked: { id: 1, name: id, spec: spec(id), config: defaultConfig(spec(id)), block: null } as Tracked,
    best: { points, oneRm: epleyNeeded(spec(id), points ?? 0, 85), day: 1, bodyweight: 85, path: 'epley' } as Performance,
    problem: null,
  });
  it('weigh points, not kilograms, and rescale when one is missing', () => {
    expect(combine(12, [item('leg_press', 50), item('leg_extension', 30)]).points).toBeCloseTo(42, 9);
    expect(combine(13, [item('lying_curl', 40), item('seated_curl', 60)]).points).toBe(50);
    expect(combine(12, [item('leg_extension', 30)])).toMatchObject({ points: 30, items: [{ share: 1 }] });
    expect(combine(12, [item('leg_press', null), item('leg_extension', 30)]).points).toBe(30);
    expect(combine(12, [item('leg_press', null)])).toMatchObject({ points: null, level: null });
    expect(combine(12, [item('leg_press', 0)])).toMatchObject({ points: 0, level: 0 });
  });
  it('reach a level exactly when both are on it', () => {
    for (const p of [20, 40, 60, 80, 100]) expect(combine(12, [item('leg_press', p), item('leg_extension', p)]).level).toBe(p / 20);
  });
  it('give a goal for each exercise with the other one fixed', () => {
    const goal = nextGoal(combine(12, [item('leg_press', 50), item('leg_extension', 50)]), 85)!;
    expect(goal.options.map((o) => o.item.tracked.spec.id)).toEqual(['leg_press', 'leg_extension']);
    expect(goal.options[0].epley!.oneRm).toBeCloseTo(epleyNeeded(spec('leg_press'), 50 + 10 / 0.6, 85)!, 6);
    const hard = nextGoal(combine(13, [item('lying_curl', 100), item('seated_curl', 62)]), 85)!;
    expect(hard.options.map((o) => o.item.tracked.spec.id)).toEqual(['seated_curl']);
  });
  it('say when one exercise is not enough', () => {
    const goal = nextGoal(combine(13, [item('lying_curl', 80), item('seated_curl', 80)]), 85)!;
    expect(goal).toMatchObject({ level: 5, options: [], needsMore: true });
    expect(nextGoal(combine(13, [item('lying_curl', 100), item('seated_curl', 100)]), 85)).toBeNull();
  });
  it('round the loads of a goal up to one that exists', () => {
    const goal = nextGoal(combine(1, [item('bench', 48.5)]), 85)!;
    expect(goal.options[0].epley!.oneRm).toBe(105);
    expect(goal.options[0].epley!.missing).toBeCloseTo(11.5, 9);
    expect(goal.options[0].epley!.targets).toEqual([{ reps: 3, weight: 97.5 }, { reps: 5, weight: 90 }, { reps: 8, weight: 85 }]);
    expect([roundUp(90, 2.5), roundUp(90.1, 2.5)]).toEqual([90, 92.5]);
  });
});

describe('time', () => {
  it('counts 90 days with the selected one and never looks ahead', () => {
    weigh('2026-09-01', 85);
    weigh('2026-12-20', 85);
    log('2026-09-01', 'Panca piana', [set(130, 1)]);
    log('2026-12-20', 'Panca piana', [set(85, 1)]);
    const m = model();
    const on = (key: string) => m.at(day(key))[CHEST].points;
    expect(['2026-08-31', '2026-09-01', '2026-11-29', '2026-11-30', '2026-12-19', '2026-12-20'].map(on)).toEqual([null, 80, 80, null, null, 40]);
    // The level went down, the all-time record did not.
    const t = m.tracked[0];
    expect(m.record(t, day('2026-12-24'))).toEqual({ unit: 'kg', value: 130, day: day('2026-09-01') });
    expect(m.record(t, day('2026-08-01'))).toBeNull();
    expect(m.trend(CHEST, day('2026-11-01')).every((p) => p.day <= day('2026-11-01') && p.value === 80)).toBe(true);
  });
  it('compares only sets of the same setup', () => {
    weigh('2026-12-01', 85);
    log('2026-12-01', 'Leg press', [set(205, 1)]);
    log('2026-12-10', 'Leg press', [set(155, 1)]);
    configure('Leg press', 'leg_press', { changes: [day('2026-12-08')] });
    const m = model();
    expect(['2026-12-07', '2026-12-09', '2026-12-10'].map((k) => m.at(day(k))[QUADS].points)).toEqual([60, null, 40]);
  });
  it('keeps days apart across the clock change', () => {
    expect(keyOfDay(day('2026-10-25'))).toBe('2026-10-25');
    expect(day('2026-10-26') - day('2026-10-24')).toBe(2);
    expect(keyOfDay(monthsBefore(day('2026-12-31'), 1))).toBe('2026-11-30');
    expect(keyOfDay(monthsBefore(day('2026-12-28'), 12))).toBe('2025-12-28');
  });
  it('reads the history again only after something changes', () => {
    weigh('2026-12-20', 85);
    const first = loadHistory();
    expect(loadHistory()).toBe(first);
    configure('Panca piana', 'bench', { seat: '3' });
    expect(loadHistory()).not.toBe(first);
  });
});

describe('personal progress', () => {
  it('starts from the median of the first three sessions, without body weight or later days', () => {
    ['2026-10-01', '2026-10-08', '2026-10-15', '2026-11-01'].forEach((d, i) => log(d, 'Tricipiti', [set([20, 30, 25, 30][i], 1), set(10, 1)]));
    const m = model();
    const t = m.tracked[0];
    expect(m.progress(t, day('2026-09-30'))).toBeNull();
    expect(m.progress(t, day('2026-10-08'))).toMatchObject({ base: null, change: null });
    expect(m.progress(t, day('2026-10-31'))).toMatchObject({ base: 25, change: 0 });
    expect(m.progress(t, day('2026-11-01'))!.change).toBeCloseTo(0.2, 9);
  });
  it('compares the band only with the same band, and by reps', () => {
    [[20, 5], [20, 6], [10, 3], [20, 7], [20, 9]].forEach(([kg, reps], i) => log(`2026-10-0${i + 1}`, 'Trazioni con elastico', [set(kg, reps)], true));
    const m = model();
    expect(m.progress(m.tracked[0], day('2026-12-01'))).toMatchObject({ unit: 'reps', base: 6, change: 0.5 });
  });
  it('starts again after a change of setup', () => {
    ['2026-10-01', '2026-10-08', '2026-10-15', '2026-11-01'].forEach((d) => log(d, 'Pec fly', [set(50, 1)]));
    const t = model().tracked[0];
    const changed = { ...t, config: { ...t.config, changes: [day('2026-10-20')] } };
    expect(personalProgress(changed, day('2026-11-01'))).toMatchObject({ base: null, sessions: [{ value: 50 }] });
    expect(personalProgress(changed, day('2026-10-19'))).toMatchObject({ base: 50 });
  });
});

test('settings of strength leave sets, volume and Google Sheets rows alone', () => {
  weigh('2026-11-20', 85);
  log('2026-11-20', 'Leg press', [set(135, 6, 1)]);
  const id = exerciseId('Leg press');
  const before = { sets: exerciseSets(id), rows: workoutRows(null) };
  expect(model().at(day('2026-11-20'))[QUADS].points).toBeCloseTo(44.6, 9);
  configure('Leg press', 'leg_press', { feet: 'alti', changes: [day('2026-12-01')] });
  setLink(id, null);
  model();
  expect({ sets: exerciseSets(id), rows: workoutRows(null) }).toEqual(before);
});
