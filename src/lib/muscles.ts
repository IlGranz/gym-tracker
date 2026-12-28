import { getSetting, listRoutines, routineItems, setSetting } from './repo';

// Each region of the 3D body (assets/muscles/body.json) names one of these. Index zero is untracked anatomy.
export const muscles = [
  '',
  'Pettorali',
  'Dorsali',
  'Dorso alto',
  'Deltoidi anteriori',
  'Deltoidi laterali',
  'Deltoidi posteriori',
  'Bicipiti',
  'Tricipiti',
  'Avambracci',
  'Addominali',
  'Obliqui',
  'Quadricipiti',
  'Femorali',
  'Glutei',
  'Polpacci',
  'Adduttori',
];
export const ids = muscles.map((_, i) => i).slice(1);
export type Targets = { direct: number[]; indirect: number[] };
const presets = new Map<string, Targets>();
function register(names: string[], direct: number[], indirect: number[] = []) {
  for (const name of names) presets.set(name, { direct, indirect });
}
register(['panca piana', 'panca leggera', 'panca 2 fermi'], [1], [4, 8]);
register(['pec fly'], [1], [4]);
register(['trazioni'], [2], [7, 9, 3]);
register(['rematore presa 5'], [3], [2, 6, 7, 9]);
register(['rematore manubri'], [2], [3, 6, 7, 9]);
register(['military press multipower'], [4], [5, 8]);
register(['alzate laterali cavo', 'croci alzate laterali'], [5]);
register(['croci inverse cavi'], [6], [3]);
register(['leg press'], [12, 14], [16]);
register(['leg curl sdraiato', 'leg curl'], [13]);
register(['leg extension'], [12]);
register(['curl su panca'], [7], [9]);
register(['skullcrusher', 'pushdown cavi'], [8]);
register(['hammer curl cavo'], [7, 9]);
register(['polpacci'], [15]);
register(['crunch al cavo'], [10]);
register(['palloff press', 'pallof press'], [11], [10]);
export const emptyTargets: Targets = { direct: [], indirect: [] };
export function targetsFor(id: number, name: string) {
  const raw = getSetting('muscles.target.' + id);
  if (raw)
    try {
      const data = JSON.parse(raw);
      if (Array.isArray(data?.direct) && Array.isArray(data?.indirect)) {
        const direct = ids.filter((i) => data.direct.includes(i));
        return { direct, indirect: ids.filter((i) => !direct.includes(i) && data.indirect.includes(i)) };
      }
    } catch {
      /* Fall back to the preset on damaged local settings. */
    }
  return presets.get(name.trim().toLowerCase().replace(/\s+/g, ' ')) ?? emptyTargets;
}
export function saveTargets(id: number, value: Targets | null) {
  setSetting('muscles.target.' + id, value ? JSON.stringify(value) : null);
}
export function loadWeek() {
  return listRoutines().map((r) => {
    const count = Number(getSetting('muscles.week.' + r.id) ?? 1);
    return {
      ...r,
      count: Number.isInteger(count) && count >= 0 && count <= 7 ? count : 1,
      items: routineItems(r.id).map((item) => ({ ...item, ...targetsFor(item.exercise_id, item.name) })),
    };
  });
}
export type Week = ReturnType<typeof loadWeek>;
export function summarize(week: Week) {
  return muscles.map((name, id) => {
    const plans = week
      .filter((p) => p.count > 0)
      .map((p) => {
        const rows = p.items
          .filter((e) => e.direct.includes(id) || e.indirect.includes(id))
          .map((e) => ({ id: e.id, name: e.name, sets: e.sets * p.count, primary: e.direct.includes(id) }));
        return {
          id: p.id,
          name: p.name,
          count: p.count,
          rows,
          direct: rows.reduce((s, r) => s + (r.primary ? r.sets : 0), 0),
          indirect: rows.reduce((s, r) => s + (r.primary ? 0 : r.sets), 0),
        };
      })
      .filter((p) => p.rows.length);
    return {
      id,
      name,
      plans,
      direct: plans.reduce((s, p) => s + p.direct, 0),
      indirect: plans.reduce((s, p) => s + p.indirect, 0),
      sessions: plans.reduce((s, p) => s + p.count, 0),
    };
  });
}
export type Summary = ReturnType<typeof summarize>;
export const palette = ['#f8e5cd', '#d1d4b0', '#a3b589', '#7d956a', '#556a48'];
export const tint = (sets: number) => palette[sets === 0 ? 0 : sets <= 3 ? 1 : sets <= 6 ? 2 : sets <= 9 ? 3 : 4];
