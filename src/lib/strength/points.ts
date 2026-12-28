import { FORZA, type Spec } from './rules';

/** Pure arithmetic of the points: kilograms in, 0 to 100 out, and back. Nothing here rounds. */
const { rules, pullup, levels, brightness } = FORZA;

export function interpolate(x: number[], y: number[], at: number): number {
  if (at <= x[0]) return y[0];
  for (let i = 1; i < x.length; i++) {
    if (at === x[i]) return y[i];
    if (at < x[i]) return y[i - 1] + ((at - x[i - 1]) / (x[i] - x[i - 1])) * (y[i] - y[i - 1]);
  }
  return y[y.length - 1];
}
/** The smallest x that gives `points`, null above the last one. */
export function invert(x: number[], y: number[], points: number): number | null {
  if (points <= y[0]) return x[0];
  for (let i = 1; i < x.length; i++) {
    if (points === y[i]) return x[i];
    if (points < y[i]) return x[i - 1] + ((points - y[i - 1]) / (y[i] - y[i - 1])) * (x[i] - x[i - 1]);
  }
  return null;
}
/** Thresholds grow with body weight to the power of two thirds; the lifted weight is never touched. */
export const scale = (bodyweight: number) => (bodyweight / rules.bodyweightRefKg) ** (rules.exponent[0] / rules.exponent[1]);
/** The six kg knots of an exercise at a body weight, starting from 0 kg. */
export const kgKnots = (spec: Spec, bodyweight: number) => [0, ...spec.thresholds!.map((kg) => kg * scale(bodyweight))];
export const epleyPoints = (spec: Spec, oneRm: number, bodyweight: number) =>
  interpolate(kgKnots(spec, bodyweight), rules.pointsAtKnots, oneRm);
export const epleyNeeded = (spec: Spec, points: number, bodyweight: number) =>
  invert(kgKnots(spec, bodyweight), rules.pointsAtKnots, points);

export const freePoints = (reps: number) => interpolate(pullup.free.x, pullup.free.y, reps);
export const freeNeeded = (points: number) => {
  const reps = invert(pullup.free.x, pullup.free.y, points);
  return reps == null ? null : Math.ceil(reps - 1e-9);
};
const addedKnots = (bodyweight: number) => pullup.weighted.x.map((kg) => kg * scale(bodyweight));
export const addedPoints = (kg: number, bodyweight: number) => interpolate(addedKnots(bodyweight), pullup.weighted.y, kg);
/** Added kg for `points`; null when added weight is not the way there, below or above the scale. */
export const addedNeeded = (points: number, bodyweight: number) =>
  points > pullup.weighted.y[0] ? invert(addedKnots(bodyweight), pullup.weighted.y, points) : null;

/** The highest level whose minimum is reached. The tiny margin only absorbs binary fractions in the means. */
export function levelIndex(points: number): number {
  let index = 0;
  levels.forEach((level, i) => {
    if (points >= level.from - 1e-9) index = i;
  });
  return index;
}
/** Position inside the level, 0 to 1; the last level is always full. */
export function levelProgress(points: number): number {
  const i = levelIndex(points);
  if (i === levels.length - 1) return 1;
  return Math.min(1, Math.max(0, (points - levels[i].from) / (levels[i + 1].from - levels[i].from)));
}
/** Color of the muscle: the level's own, brighter towards the next one. */
export function pointsColor(points: number | null): string {
  if (points == null) return FORZA.unrated;
  const i = levelIndex(points);
  const light = i === levels.length - 1 ? brightness.elite : brightness.base + brightness.span * levelProgress(points);
  const n = parseInt(levels[i].color.slice(1), 16);
  return '#' + [n >> 16, (n >> 8) & 255, n & 255].map((c) => Math.round(c * light).toString(16).padStart(2, '0')).join('');
}
/** One decimal, rounded down: 39.96 stays below 40, like its level. */
export const floorPoints = (points: number) => Math.floor(points * 10 + 1e-6) / 10;
export const fmtPoints = (points: number) => floorPoints(points).toFixed(1).replace('.', ',');
export const roundUp = (kg: number, step: number) => Math.ceil(kg / step - 1e-9) * step;
