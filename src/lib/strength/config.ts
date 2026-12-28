import { getSetting, setSetting } from '../repo';
import type { Equipment, Spec } from './rules';

/**
 * What the user says about an exercise and its machine. Local settings only: they are not part of the
 * workouts, change no weight and never reach Google Sheets.
 */
export type ExerciseConfig = {
  tool: string;
  brand: string;
  model: string;
  seat: string;
  feet: string;
  notes: string;
  /** Smallest weight step, to round goals up to a load that exists. */
  step: number;
  /** False when the user leaves this exercise out of the points. */
  counted: boolean;
  /** "This is the variant of the thresholds." */
  variantConfirmed: boolean;
  /** Cable crunch only: the stack is 1:1 and the setup stays the same. */
  ratioConfirmed: boolean;
  /** Days on which the machine or its setup changed: sets across one are not compared. */
  changes: number[];
};
const TEXT = ['tool', 'brand', 'model', 'seat', 'feet', 'notes'] as const;
const STEP: Record<Equipment, number> = { BB: 2.5, DB: 2, C: 2.5, M: 2.5, U: 2.5, BAND: 1, BW: 1.25 };
// What the user has already said about their own exercises and machines.
const DEFAULTS: Record<string, Partial<ExerciseConfig>> = {
  leg_press: { brand: 'Lacertosus', model: 'Club Line', notes: 'Solo dischi, slitta esclusa.', step: 5 },
  leg_extension: { brand: 'Technogym' },
  seated_curl: { brand: 'Technogym', notes: 'Seduto.' },
  lying_curl: { brand: 'Panatta', model: 'Monolith', notes: 'Sdraiato.' },
  seated_calf: { tool: 'Calf seduto' },
  db_lateral: { step: 1 },
  incline_curl: { variantConfirmed: true, seat: 'Panca a 71°', notes: 'Seduto, con manubri, senza appoggi né slanci.' },
  db_row: {
    variantConfirmed: true,
    notes: 'Un manubrio con straps, schiena parallela al suolo, un ginocchio e la mano libera sulla panca. Movimento completo.',
  },
  smith_press: { seat: 'Panca a 71°' },
  skullcrusher: { variantConfirmed: true, notes: 'Peso con il bilanciere compreso, braccia inclinate verso la testa.' },
  // The stack rises as much as the rope is pulled: 1:1.
  cable_crunch: { ratioConfirmed: true, notes: 'In ginocchio, corda dalla carrucola alta, cavo 1:1.' },
  machine_row: { counted: false, notes: 'Non lo faccio più.' },
};
export const defaultConfig = (spec: Spec): ExerciseConfig => ({
  tool: '', brand: '', model: '', seat: '', feet: '', notes: '', step: STEP[spec.equipment],
  counted: true, variantConfirmed: false, ratioConfirmed: false, changes: [], ...DEFAULTS[spec.id],
});
const key = (id: number) => 'strength.exercise.' + id;

export function getConfig(id: number, spec: Spec): ExerciseConfig {
  const config = defaultConfig(spec);
  const raw = getSetting(key(id));
  if (!raw) return config;
  try {
    const saved = JSON.parse(raw) as Record<string, unknown>;
    for (const k of TEXT) if (typeof saved[k] === 'string') config[k] = saved[k];
    if (typeof saved.step === 'number' && saved.step >= 0.25 && saved.step <= 50) config.step = saved.step;
    if (typeof saved.counted === 'boolean') config.counted = saved.counted;
    config.variantConfirmed = saved.variantConfirmed === true;
    config.ratioConfirmed = saved.ratioConfirmed === true;
    if (Array.isArray(saved.changes)) config.changes = saved.changes.filter((d) => Number.isInteger(d)).sort((a, b) => a - b);
  } catch {
    // damaged local setting: the defaults are safe, they confirm nothing
  }
  return config;
}
export const saveConfig = (id: number, config: ExerciseConfig) => setSetting(key(id), JSON.stringify(config));
/** First day comparable with `day`: the last change of setup up to then. */
export const setupStart = (config: ExerciseConfig, day: number) => config.changes.findLast((d) => d <= day) ?? -Infinity;

/** Machines and cables can be left out of the score, each on its own. */
export type Inclusion = { machines: boolean; cables: boolean };
export const getInclusion = (): Inclusion => ({
  machines: getSetting('strength.machines') !== '0',
  cables: getSetting('strength.cables') !== '0',
});
export const setInclusion = (kind: keyof Inclusion, on: boolean) => setSetting('strength.' + kind, on ? '1' : '0');
