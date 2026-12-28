import { firstFrom, type History } from './muscleHistory';
import { muscles, targetsFor, type Targets } from './muscles';

/** Sets really done per muscle, with the same direct and indirect rules as the typical week. */
export type MuscleVolume = {
  direct: number;
  indirect: number;
  sessions: number;
  exercises: { id: number; name: string; sets: number; primary: boolean }[];
};
export const VOLUME_WINDOWS = [7, 14, 28] as const;

export function createVolume(history: History) {
  const targets = new Map<number, Targets>();
  for (const e of history.exercises.values()) targets.set(e.id, targetsFor(e.id, e.name));
  const memo = new Map<string, MuscleVolume[]>();
  /** The `window` days that end on `day`, included. */
  return (day: number, window: number): MuscleVolume[] => {
    const id = day + ':' + window;
    const known = memo.get(id);
    if (known) return known;
    const counts = new Map<number, { sets: number; workouts: Set<number> }>();
    for (let i = firstFrom(history.sets, day - window + 1); i < history.sets.length && history.sets[i].day <= day; i++) {
      const s = history.sets[i];
      let c = counts.get(s.exercise);
      if (!c) counts.set(s.exercise, (c = { sets: 0, workouts: new Set() }));
      c.sets++;
      c.workouts.add(s.workout);
    }
    const result = muscles.map((): MuscleVolume => ({ direct: 0, indirect: 0, sessions: 0, exercises: [] }));
    const sessions = muscles.map(() => new Set<number>());
    for (const [exercise, c] of counts) {
      const { direct, indirect } = targets.get(exercise)!;
      for (const [list, primary] of [[direct, true], [indirect, false]] as const)
        for (const group of list) {
          result[group][primary ? 'direct' : 'indirect'] += c.sets;
          result[group].exercises.push({ id: exercise, name: history.exercises.get(exercise)!.name, sets: c.sets, primary });
          c.workouts.forEach((w) => sessions[group].add(w));
        }
    }
    result.forEach((r, group) => {
      r.sessions = sessions[group].size;
      r.exercises.sort((a, b) => Number(b.primary) - Number(a.primary) || b.sets - a.sets);
    });
    memo.set(id, result);
    return result;
  };
}

export const VOLUME_LEVELS = [
  { name: 'Insufficiente', color: '#c8665b' },
  { name: 'Sufficiente', color: '#a9d68c' },
  { name: 'Buono', color: '#35854a' },
  { name: 'Alto', color: '#6a9dcb' },
] as const;
/**
 * Weekly sets of each muscle: the fewest that make an intermediate lifter grow, and the most they usually
 * recover from with two sessions. From the muscle guides of RP Strength (help.rpstrength.com, read on
 * 2026-12-28), which count direct sets only; here an indirect set is worth half, so where that changes
 * the number the comment says how. They are guidelines, not limits.
 */
const WEEK: Record<number, readonly [enough: number, high: number]> = {
  1: [6, 20],
  // The guide gives 10 and 20 to the whole back: half to each part, plus half of the other's sets.
  2: [8, 15],
  3: [8, 15],
  // 0 and 12 direct sets on top of the chest: plus half of the chest's sets.
  4: [3, 18],
  5: [8, 25],
  6: [6, 18],
  7: [8, 20],
  8: [6, 16],
  9: [2, 15],
  10: [6, 25],
  // No figure in the guides: 4 is the user's choice, the high one is the abs'.
  11: [4, 25],
  12: [8, 18],
  13: [4, 12],
  // 0 and 12 direct sets on top of the legs: plus half of the quads' sets.
  14: [4, 18],
  15: [8, 16],
  // No figure in the guides: as the glutes, the other muscle that works with the legs.
  16: [4, 18],
};
/** Sets at which each level of a muscle starts. Buono is the upper half of the way from enough to high. */
export function volumeStarts(group: number): [number, number, number, number] {
  const [enough, high] = WEEK[group];
  return [0, enough, Math.ceil((enough + high) / 2), high];
}
/** Weekly average, with an indirect set worth half: the count that best predicts growth in Pelland et al. */
export const weeklySets = (v: { direct: number; indirect: number }, window = 7) => ((v.direct + v.indirect / 2) * 7) / window;
/** Index in VOLUME_LEVELS; null when the muscle is not trained at all. */
export const volumeLevel = (group: number, sets: number) => (sets > 0 ? volumeStarts(group).findLastIndex((from) => sets >= from) : null);
/** `fallback` is the bare body, for a muscle without sets. */
export function volumeColor(group: number, sets: number, fallback: string): string {
  const level = group ? volumeLevel(group, sets) : null;
  return level == null ? fallback : VOLUME_LEVELS[level].color;
}
