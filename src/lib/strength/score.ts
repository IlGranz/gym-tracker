import { bodyweightAt, firstFrom, type History, type LoggedSet } from '../muscleHistory';
import { muscles } from '../muscles';
import { e1rm } from '../stats';
import { getConfig, getInclusion, setupStart, type ExerciseConfig, type Inclusion } from './config';
import { getLinks, type Link } from './links';
import { addedNeeded, addedPoints, epleyNeeded, epleyPoints, freeNeeded, freePoints, levelIndex, roundUp } from './points';
import { cleanName, FORZA, STRENGTH_WINDOW, type Spec } from './rules';

const { rules, levels } = FORZA;

/** A working set that says something about strength. */
export type Performance = {
  day: number;
  workout: number;
  weight: number | null;
  reps: number;
  rir: number | null;
  /** Body weight of the day; null when unknown. */
  bodyweight: number | null;
  bodyweightEstimated: boolean;
  /** epley: estimated 1RM. free: pull-ups done with the body only. added: pull-ups with weight. */
  path: 'epley' | 'free' | 'added';
  oneRm: number | null;
  /** null when the body weight is needed and unknown. */
  points: number | null;
};
/** Why a set gives nothing. */
export type SetProblem = 'reps' | 'kg' | 'rir' | 'long' | 'bodyweight';
/** Why an exercise that is done does not enter the score. */
export type Block = 'personal' | 'detail' | 'off' | 'variant' | 'ratio' | 'machines' | 'cables';

export type Tracked = {
  id: number;
  name: string;
  spec: Spec;
  link: Link;
  config: ExerciseConfig;
  block: Block | null;
  sets: LoggedSet[];
  performances: Performance[];
  problems: { day: number; problem: SetProblem }[];
};
export type Item = {
  tracked: Tracked;
  best: Performance | null;
  /** Part of the muscle's points, 0 to 1. */
  share: number;
  /** When there is no valid set: what was wrong with the latest one. */
  problem: SetProblem | null;
};
export type MuscleStrength = { points: number | null; level: number | null; items: Item[] };

const validReps = (n: number | null): n is number => n != null && Number.isInteger(n) && n >= rules.minReps;

export function assess(s: LoggedSet, spec: Spec, link: Link, weights: History['weights']): Performance | SetProblem {
  const { reps, rir, weight } = s;
  if (!validReps(reps)) return 'reps';
  const body = bodyweightAt(weights, s.day, rules.bodyweightLookbackDays);
  const base = {
    day: s.day, workout: s.workout, weight, reps, rir, bodyweight: body?.kg ?? null, bodyweightEstimated: body?.estimated ?? false,
  };
  if (spec.metric === 'pullup') {
    // In the weighted variant an empty weight is a forgotten one, not the body alone.
    if (weight == null && /zavorr/.test(cleanName(link.alias))) return 'kg';
    if (weight != null && (!Number.isFinite(weight) || weight < 0)) return 'kg';
    // The reps are the ones really done: no RIR, no Epley, no limit of length.
    if (!weight) return { ...base, path: 'free', oneRm: null, points: freePoints(reps) };
    return { ...base, path: 'added', oneRm: null, points: body ? addedPoints(weight, body.kg) : null };
  }
  if (weight == null || !Number.isFinite(weight) || weight <= 0) return 'kg';
  if (rir != null && (rir < 0 || rir > rules.maxRir)) return 'rir';
  if (reps + (rir ?? rules.missingRir) > rules.maxEquivalentReps) return 'long';
  const oneRm = e1rm(weight, reps, rir)!;
  return { ...base, path: 'epley', oneRm, points: spec.thresholds && body ? epleyPoints(spec, oneRm, body.kg) : null };
}

/** More points win; without points the heavier lift; the later one on a tie. */
function wins(a: Performance, b: Performance): boolean {
  if (a.points !== b.points) return (a.points ?? -1) > (b.points ?? -1);
  const size = (p: Performance) => (p.points == null ? (p.oneRm ?? p.weight ?? p.reps) : 0);
  return size(a) === size(b) ? a.day >= b.day : size(a) > size(b);
}

export function blockOf(spec: Spec, config: ExerciseConfig, on: Inclusion): Block | null {
  if (spec.mode === 'personal_only') return 'personal';
  if (spec.mode === 'detail_only') return 'detail';
  if (!config.counted) return 'off';
  if (spec.mode === 'conditional' && !config.ratioConfirmed) return 'ratio';
  if (spec.confirmVariant && !config.variantConfirmed) return 'variant';
  if (spec.equipment === 'M' && !on.machines) return 'machines';
  if (spec.equipment === 'C' && !on.cables) return 'cables';
  return null;
}

/** Points of a muscle from the best set of each exercise done in the window. */
export function combine(group: number, found: Omit<Item, 'share'>[]): MuscleStrength {
  const order = FORZA.firstEligible.get(group) ?? [...(FORZA.weighted.get(group)?.keys() ?? [])];
  const rank = (i: Omit<Item, 'share'>) => (order.indexOf(i.tracked.spec.id) + 1 || 99) + (i.tracked.block ? 100 : 0);
  // One entry for each exercise of the file, also when two of the database are linked to it.
  const usable = new Map<string, Omit<Item, 'share'> & { best: Performance }>();
  for (const i of found) {
    const { best } = i;
    if (best?.points == null || i.tracked.block || !order.includes(i.tracked.spec.id)) continue;
    const other = usable.get(i.tracked.spec.id);
    if (!other || wins(best, other.best)) usable.set(i.tracked.spec.id, { ...i, best });
  }
  const weights = new Map<string, number>();
  const table = FORZA.weighted.get(group);
  if (table) for (const id of usable.keys()) weights.set(id, table.get(id)!);
  else {
    const first = order.find((id) => usable.has(id));
    if (first) weights.set(first, 1);
  }
  const total = [...weights.values()].reduce((a, b) => a + b, 0);
  const items = found
    .map((i) => {
      const id = i.tracked.spec.id;
      return { ...i, share: usable.get(id)?.tracked === i.tracked && weights.has(id) ? weights.get(id)! / total : 0 };
    })
    .sort((a, b) => b.share - a.share || rank(a) - rank(b));
  if (!total) return { points: null, level: null, items };
  const points = [...weights].reduce((sum, [id, w]) => sum + w * usable.get(id)!.best.points!, 0) / total;
  return { points, level: levelIndex(points), items };
}

export type Progress = {
  unit: 'kg' | 'reps' | 'added';
  sessions: { day: number; value: number }[];
  /** Median of the first three sessions; null while there are fewer. */
  base: number | null;
  /** Latest session against the base, as a fraction. */
  change: number | null;
};
const median = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

/** The user against themselves: same exercise and setup, nothing after `day`. No points and no body weight. */
export function personalProgress(t: Pick<Tracked, 'spec' | 'link' | 'config' | 'sets'>, day: number): Progress | null {
  const from = setupStart(t.config, day);
  const sets = t.sets.filter((s) => s.day >= from && s.day <= day && validReps(s.reps));
  if (!sets.length) return null;
  const band = t.spec.equipment === 'BAND';
  let unit: Progress['unit'] = 'kg';
  let value = (s: LoggedSet): number | null => {
    const p = assess(s, t.spec, t.link, []);
    return typeof p === 'string' ? null : p.oneRm;
  };
  if (band) {
    // The same band as the latest time: its number, when written, is in the weight.
    const last = sets[sets.length - 1].weight;
    unit = 'reps';
    value = (s) => (s.weight === last ? s.reps : null);
  } else if (t.spec.metric === 'pullup') {
    const valid = sets.map((s) => assess(s, t.spec, t.link, [])).filter((p) => typeof p !== 'string');
    const last = valid.filter((p) => p.workout === valid[valid.length - 1].workout);
    unit = last.some((p) => p.path === 'added') ? 'added' : 'reps';
    value = (s) => {
      const p = assess(s, t.spec, t.link, []);
      return typeof p === 'string' ? null : unit === 'added' ? (p.path === 'added' ? p.weight : null) : p.path === 'free' ? p.reps : null;
    };
  }
  const sessions = new Map<number, { day: number; value: number }>();
  for (const s of sets) {
    const v = value(s);
    if (v == null) continue;
    const seen = sessions.get(s.workout);
    if (!seen || v > seen.value) sessions.set(s.workout, { day: s.day, value: v });
  }
  const list = [...sessions.values()];
  if (!list.length) return null;
  const base = list.length < 3 ? null : median(list.slice(0, 3).map((s) => s.value));
  return { unit, sessions: list, base, change: base ? list[list.length - 1].value / base - 1 : null };
}

export type StrengthModel = ReturnType<typeof createStrength>;
export function createStrength(history: History) {
  const inclusion = getInclusion();
  const links = getLinks();
  const sets = new Map<number, LoggedSet[]>();
  for (const s of history.sets) {
    const list = sets.get(s.exercise);
    if (list) list.push(s);
    else sets.set(s.exercise, [s]);
  }
  const tracked: Tracked[] = [];
  const unlinked: { id: number; name: string }[] = [];
  for (const [id, list] of sets) {
    const name = history.exercises.get(id)!.name;
    const link = links.get(id);
    if (!link) {
      unlinked.push({ id, name });
      continue;
    }
    const spec = FORZA.specs.get(link.spec)!;
    const config = getConfig(id, spec);
    const t: Tracked = { id, name, spec, link, config, block: blockOf(spec, config, inclusion), sets: list, performances: [], problems: [] };
    for (const s of list) {
      const p = assess(s, spec, link, history.weights);
      if (typeof p === 'string') t.problems.push({ day: s.day, problem: p });
      else {
        t.performances.push(p);
        if (p.points == null && spec.metric !== 'personal') t.problems.push({ day: s.day, problem: 'bodyweight' });
      }
    }
    tracked.push(t);
  }
  const lastIn = <T extends { day: number }>(list: T[], from: number, to: number) => {
    const last = list[firstFrom(list, to + 1) - 1];
    return last && last.day >= from ? last : null;
  };
  const memo = new Map<number, MuscleStrength[]>();
  /** Every muscle as of `day`: the 90 calendar days that end there, nothing later. */
  const at = (day: number): MuscleStrength[] => {
    const known = memo.get(day);
    if (known) return known;
    const groups = muscles.map((): Omit<Item, 'share'>[] => []);
    for (const t of tracked) {
      if (t.spec.muscle == null) continue;
      const from = Math.max(day - STRENGTH_WINDOW + 1, setupStart(t.config, day));
      if (!lastIn(t.sets, from, day)) continue;
      let best: Performance | null = null;
      const list = t.performances;
      for (let i = firstFrom(list, from); i < list.length && list[i].day <= day; i++) if (!best || wins(list[i], best)) best = list[i];
      groups[t.spec.muscle].push({ tracked: t, best, problem: best?.points == null ? (lastIn(t.problems, from, day)?.problem ?? null) : null });
    }
    const result = groups.map((found, group) => combine(group, found));
    memo.set(day, result);
    return result;
  };
  return {
    at,
    tracked,
    unlinked,
    inclusion,
    bodyweight: (day: number) => bodyweightAt(history.weights, day, rules.bodyweightLookbackDays),
    /** All-time best up to `day`, outside the window: 1RM, or added weight and reps for pull-ups. */
    record(t: Tracked, day: number): { unit: 'kg' | 'reps' | 'added'; value: number; day: number } | null {
      const best = { kg: null, added: null, reps: null } as Record<'kg' | 'added' | 'reps', { value: number; day: number } | null>;
      const offer = (unit: 'kg' | 'added' | 'reps', value: number | null, d: number) => {
        if (value && value > (best[unit]?.value ?? 0)) best[unit] = { value, day: d };
      };
      for (const s of t.sets) {
        if (s.day > day) break;
        if (t.spec.metric === 'pullup') {
          if (s.weight && s.weight > 0) offer('added', s.reps ? s.weight : null, s.day);
          else if (!s.weight) offer('reps', s.reps, s.day);
        } else offer('kg', e1rm(s.weight, s.reps, s.rir), s.day);
      }
      for (const unit of ['kg', 'added', 'reps'] as const) if (best[unit]) return { unit, ...best[unit] };
      return null;
    },
    progress: (t: Tracked, day: number) => personalProgress(t, day),
    /** One value a week up to `day`; holes stay out. */
    trend(group: number, day: number): { day: number; value: number }[] {
      const first = Math.min(...tracked.filter((t) => t.spec.muscle === group).map((t) => t.sets[0].day));
      const points: { day: number; value: number }[] = [];
      if (!Number.isFinite(first)) return points;
      const step = Math.max(7, Math.ceil((day - first) / 52));
      for (let d = day; d >= first; d -= step) {
        const value = at(d)[group].points;
        if (value != null) points.unshift({ day: d, value });
      }
      return points;
    },
  };
}

export type Goal = {
  level: number;
  /** Body weight the goal is for; null when it does not matter or is unknown. */
  bodyweight: number | null;
  options: {
    item: Item;
    /** Epley: the 1RM and what is missing. Zero missing means the best set is enough at this body weight. */
    epley?: { oneRm: number; missing: number; targets: { reps: number; weight: number }[] };
    /** Pull-ups: the two ways there, when they exist. */
    freeReps?: number | null;
    addedKg?: number | null;
  }[];
  /** With a mean: no exercise can do it alone, the others staying as they are. */
  needsMore: boolean;
};
/** What it takes to reach the next level, one exercise at a time. Null at the top or without points. */
export function nextGoal(m: MuscleStrength, bodyweight: number | null): Goal | null {
  if (m.points == null || m.level == null || m.level === levels.length - 1) return null;
  const counted = m.items.filter((i) => i.share > 0);
  const body = bodyweight ?? counted.find((i) => i.best!.bodyweight != null)?.best!.bodyweight ?? null;
  const options: Goal['options'] = [];
  for (const item of counted) {
    const { spec, config } = item.tracked;
    // Cleaned of binary dust, so a goal that is exactly a threshold finds it.
    const points = Number((item.best!.points! + (levels[m.level + 1].from - m.points) / item.share).toFixed(9));
    if (points > 100) continue;
    if (spec.metric === 'pullup') {
      const kg = body == null ? null : addedNeeded(points, body);
      options.push({ item, freeReps: freeNeeded(points), addedKg: kg == null ? null : roundUp(kg, config.step) });
    } else if (body != null) {
      const oneRm = epleyNeeded(spec, points, body)!;
      options.push({
        item,
        epley: {
          oneRm,
          missing: Math.max(0, oneRm - item.best!.oneRm!),
          // e1rm(1, reps) is what Epley multiplies the weight by.
          targets: [3, 5, 8].map((reps) => ({ reps, weight: roundUp(oneRm / e1rm(1, reps, 0)!, config.step) })),
        },
      });
    }
  }
  return { level: m.level + 1, bodyweight: body, options, needsMore: !options.length && counted.length > 1 };
}

/** What makes the estimate less sure. */
export function doubts({ tracked, best }: Item): string[] {
  const list: string[] = [];
  const { spec } = tracked;
  if (spec.mode === 'conditional') list.push(FORZA.crunchFlag.toLowerCase());
  else if (spec.equipment === 'M') list.push('dipende dalla macchina');
  else if (spec.equipment === 'C') list.push('dipende dal cavo e dalle carrucole');
  if (best?.path === 'epley' && best.rir == null) list.push('RIR non registrato, contato come 0');
  if (best?.bodyweightEstimated && best.path !== 'free') list.push('peso corporeo di qualche giorno prima');
  return list;
}
