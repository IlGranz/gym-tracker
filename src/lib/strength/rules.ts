import { muscles } from '../muscles';
import raw from './forza-v3.json';

/**
 * The only source of the strength thresholds: experimental personal goals, not percentiles.
 * The file is kept as received and checked here, so a wrong edit fails at once and not on the map.
 */
export type Equipment = 'BB' | 'DB' | 'C' | 'M' | 'U' | 'BAND' | 'BW';
export type Mode = 'eligible' | 'detail_only' | 'personal_only' | 'conditional';
export type Metric = 'epley' | 'pullup' | 'personal';
export type Spec = {
  id: string;
  name: string;
  aliases: string[];
  /** Muscle group in `muscles`, only for strength: the volume map is another thing. */
  muscle: number | null;
  equipment: Equipment;
  mode: Mode;
  metric: Metric;
  /** kg at 85 kg of body weight for 20, 40, 60, 80 and 100 points. */
  thresholds: number[] | null;
  /** Gives no points until the user says the exercise is this one. */
  confirmVariant: boolean;
  note: string;
};
type Knots = { x: number[]; y: number[] };

const EQUIPMENT = ['BB', 'DB', 'C', 'M', 'U', 'BAND', 'BW'];
const MODES = ['eligible', 'detail_only', 'personal_only', 'conditional'];
const METRICS = ['epley', 'pullup', 'personal'];
export const cleanName = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');

export function parseForza(file: typeof raw) {
  const check = (ok: unknown, what: string) => {
    if (!ok) throw new Error('forza-v3.json: ' + what);
  };
  const rising = (list: number[]) => list.every((n, i) => Number.isFinite(n) && (!i || n > list[i - 1]));
  const { rules } = file;

  check(file.levels.length === 6 && file.levels[0].minPoints === 0, 'livelli');
  check(rising(file.levels.map((l) => l.minPoints)), 'ordine dei livelli');
  check([...file.levels.map((l) => l.color), file.unrated].every((c) => /^#[0-9a-f]{6}$/i.test(c)), 'colori');
  check(rules.pointsAtKnots.length === 6 && rising(rules.pointsAtKnots), 'punti');
  check(rules.windowDays > 0 && rules.bodyweightRefKg > 0 && rules.exponent[1] > 0 && rules.machineFactor === 1, 'regole');
  // The ids must be the ones of the 3D body, or a score would land on another muscle.
  check(file.muscleNames.length === muscles.length && file.muscleNames.every((n, i) => n === muscles[i]), 'nomi dei muscoli');

  const names = new Set<string>();
  const specs = new Map<string, Spec>();
  for (const e of file.exercises as (Partial<(typeof file.exercises)[number]> & { aliases?: string[] })[]) {
    const id = e.id!;
    check(id && e.name && !specs.has(id), 'esercizio ' + id);
    check(EQUIPMENT.includes(e.equipment!) && MODES.includes(e.mode!) && METRICS.includes(e.metric!), 'tipo di ' + id);
    check(e.muscle == null || (e.muscle > 0 && e.muscle < muscles.length), 'muscolo di ' + id);
    const thresholds = e.thresholds85Kg ?? null;
    check(e.metric !== 'epley' || (thresholds?.length === 5 && thresholds[0] > 0 && rising(thresholds)), 'soglie di ' + id);
    const aliases = e.aliases ?? [];
    for (const name of [e.name!, ...aliases].map(cleanName)) {
      check(!names.has(name), 'nome ripetuto ' + name);
      names.add(name);
    }
    specs.set(id, {
      id, name: e.name!, aliases, muscle: e.muscle ?? null, equipment: e.equipment as Equipment, mode: e.mode as Mode,
      metric: e.metric as Metric, thresholds, confirmVariant: e.confirmVariant ?? false, note: e.note ?? '',
    });
  }
  const scored = (id: string, muscle: string) => {
    const s = specs.get(id);
    check(s && s.muscle === Number(muscle) && (s.mode === 'eligible' || s.mode === 'conditional'), `${id} nel gruppo ${muscle}`);
  };
  const firstEligible = new Map(Object.entries(file.firstEligible).map(([m, list]) => [Number(m), list]));
  const weighted = new Map(Object.entries(file.weighted).map(([m, w]) => [Number(m), new Map(Object.entries(w))]));
  for (const [m, list] of Object.entries(file.firstEligible)) list.forEach((id) => scored(id, m));
  for (const [m, w] of Object.entries(file.weighted)) {
    Object.keys(w).forEach((id) => scored(id, m));
    check(!firstEligible.has(Number(m)), 'gruppo doppio ' + m);
    check(Math.abs(Object.values(w).reduce((a, b) => a + b, 0) - 1) < 1e-9, 'pesi del gruppo ' + m);
  }
  const knots = (list: number[][]): Knots => {
    const k = { x: list.map((p) => p[0]), y: list.map((p) => p[1]) };
    check(rising(k.x) && rising(k.y), 'soglie delle trazioni');
    return k;
  };
  return {
    version: file.version,
    scope: file.scope,
    levels: file.levels.map((l) => ({ name: l.label, from: l.minPoints, color: l.color })),
    unrated: file.unrated,
    brightness: file.brightness,
    rules,
    pullup: { free: knots(file.pullup.free.knots), weighted: knots(file.pullup.weighted.knots85) },
    crunchFlag: file.cableCrunch.flag,
    specs,
    firstEligible,
    weighted,
    tests: file.tests as { id: string; bw: number; kg: number; reps: number; rir: number; expectedPoints: number; expectedMaxKg?: number }[],
  };
}
export const FORZA = parseForza(raw);
export const STRENGTH_WINDOW = FORZA.rules.windowDays;
