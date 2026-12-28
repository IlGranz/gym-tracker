import { loadWeek, muscles, summarize } from './muscles';
import { volumeLevel, weeklySets } from './muscleVolume';

/**
 * What the body in the routine editor shows: the weekly sets of each muscle in the typical week, counted as
 * in Muscoli > Dalle schede. The routine being edited always counts, once when the week leaves it out, or
 * its changes would not be seen. `unmapped`: its exercises without muscles, which change nothing.
 */
export function routineWeek(routineId: number) {
  const week = loadWeek().map((p) => (p.id === routineId && !p.count ? { ...p, count: 1 } : p));
  const items = week.find((p) => p.id === routineId)?.items ?? [];
  return {
    sets: summarize(week).map((r) => weeklySets(r)),
    unmapped: [...new Set(items.filter((e) => !e.direct.length && !e.indirect.length).map((e) => e.name))],
  };
}

export type MuscleChange = { id: number; from: number; to: number };

/** The muscles whose weekly sets differ, the largest change first. */
export function muscleChanges(before: number[], after: number[]): MuscleChange[] {
  return muscles
    .map((_, id) => ({ id, from: before[id], to: after[id] }))
    .filter((c) => c.from !== c.to)
    .sort((a, b) => Math.abs(b.to - b.from) - Math.abs(a.to - a.from));
}

/** The one change worth naming: a muscle that reaches another level, otherwise the largest one. */
export function leadChange(changes: MuscleChange[]): MuscleChange | null {
  return changes.find((c) => volumeLevel(c.id, c.from) !== volumeLevel(c.id, c.to)) ?? changes[0] ?? null;
}
