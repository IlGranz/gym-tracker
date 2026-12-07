#!/usr/bin/env node
/**
 * Converts the weekly log of the original training spreadsheet (tab "F1 Cut")
 * into the app's import format (see src/lib/importData.ts).
 *
 * Usage: node parse-f1.mjs <out.json> <chunk.json> [<chunk.json> ...]
 *
 * Each chunk is { startRow, values } where `values` are the display values of
 * columns B:T, as returned by the Sheets API. Layout per week:
 *   - a "SETTIMANA n · <dates> · <block>" title row
 *   - four side-by-side sessions (Torso A, Limbs A, Torso B, Limbs B), each
 *     with columns: exercise, "weight * reps", RIR, rest/target
 *   - an exercise name starts an exercise; rows below without a name are more
 *     sets of it; "TOT serie" closes the session.
 *
 * Decisions taken with the user:
 *   - the sheet has no exact days: sessions get Mon/Tue/Thu/Fri of their week
 *   - a session identical, set for set, to the same session of the previous
 *     week is treated as copied ahead (not done) and skipped
 *   - band-assisted pull-ups go to a separate exercise
 */
import fs from 'node:fs';

const SESSIONS = [
  { routine: 'Torso A', col: 0, dayOffset: 0 },
  { routine: 'Limbs A', col: 5, dayOffset: 1 },
  { routine: 'Torso B', col: 10, dayOffset: 3 },
  { routine: 'Limbs B', col: 15, dayOffset: 4 },
];
const START_TIME = '18:00';
const DURATION_MIN = 60;
const YEAR = 2026;
const MONTHS = { gen: 1, feb: 2, mar: 3, apr: 4, mag: 5, giu: 6, lug: 7, ago: 8, set: 9, ott: 10, nov: 11, dic: 12 };

const BAND_EXERCISE = 'Trazioni con elastico';
const BODYWEIGHT = new Set(['Trazioni', BAND_EXERCISE]);

/** Spreadsheet spellings (lower case, rep range removed) -> app exercise names. */
const ALIASES = {
  'panca piana': 'Panca piana',
  'panca piana backoff': 'Panca leggera',
  'panca leggera': 'Panca leggera',
  'panca fermo 2"': 'Panca 2 fermi',
  'panca 2 fermi': 'Panca 2 fermi',
  trazioni: 'Trazioni',
  'trazioni elastico verde': BAND_EXERCISE,
  'pec fly': 'Pec fly',
  'croci ai cavi': 'Croci ai cavi',
  'rematore presa 5': 'Rematore presa 5',
  rematore: 'Rematore manubri',
  'rematore manubri': 'Rematore manubri',
  'rematore macchina': 'Rematore macchina',
  'military press multipower': 'Military press multipower',
  'military press': 'Military press',
  'alzate laterali cavo': 'Alzate laterali cavo',
  'croci alzate laterali': 'Croci alzate laterali',
  'croci inverse cavi': 'Croci inverse cavi',
  'lat machine': 'Lat machine',
  'lat machine singola': 'Lat machine singola',
  'pulley presa neutra media': 'Pulley presa media',
  'pulley presa media': 'Pulley presa media',
  'pulley prona larga': 'Pulley prona larga',
  'shoulder press': 'Shoulder press',
  'leg press': 'Leg press',
  'leg curl sdraiato': 'Leg curl sdraiato',
  'leg curl': 'Leg curl',
  'leg extension': 'Leg extension',
  'curl su panca': 'Curl su panca',
  'curl su panca cavo': 'Curl su panca cavo',
  skullcrusher: 'Skullcrusher',
  'tricipiti cavo panca': 'Tricipiti cavo panca',
  tricipiti: 'Tricipiti',
  'pushdown cavi': 'Pushdown cavi',
  'curl cavo': 'Curl cavo',
  'hammer curl cavo': 'Hammer curl cavo',
  polpacci: 'Polpacci',
  'crunch al cavo': 'Crunch al cavo',
  'palloff press': 'Palloff press',
};

const warnings = [];
const warn = (row, msg) => warnings.push(`row ${row}: ${msg}`);

function cleanName(raw) {
  let s = raw.replace(/\s+/g, ' ').trim();
  s = s.replace(/\s+\d+\s*-\s*\d+\s*$/, '').replace(/\?+$/, '').trim();
  return s;
}

function canonical(raw, row) {
  const key = cleanName(raw).toLowerCase();
  if (ALIASES[key]) return ALIASES[key];
  warn(row, `unknown exercise "${raw.replace(/\n/g, ' ')}", kept as is`);
  const s = cleanName(raw);
  return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
}

const num = (s) => Number(s.replace(',', '.'));

/** Parses a "weight * reps" cell. Returns null for empty or placeholder cells. */
function parseSet(raw, row) {
  const s = raw.trim();
  if (!s || /^\/\/$/.test(s)) return null;
  let m = s.match(/^(\d+(?:[.,]\d+)?)\s*[*x"]\s*(\d+)$/i);
  if (m) return { weight: num(m[1]), reps: Number(m[2]) };
  m = s.match(/^(\d+)\s*(?:el\.?|elastico)\s*(\w+)$/i);
  if (m) return { weight: null, reps: Number(m[1]), band: m[2].toLowerCase() };
  m = s.match(/^(\d+)$/);
  if (m) return { weight: null, reps: Number(m[1]) };
  warn(row, `could not read set "${s}", skipped`);
  return null;
}

function parseRir(raw) {
  const m = (raw || '').trim().match(/^(\d+(?:[.,]\d+)?)\+?$/);
  return m ? num(m[1]) : null;
}

/** "RIR 1-2\n3 min" -> { targetRir: "1-2", rest: 180 } */
function parseRest(raw) {
  const s = (raw || '').replace(/\s+/g, ' ');
  const rir = s.match(/RIR\s*([\d+\-]+)/i);
  const min = s.match(/(\d+)\s*min/i);
  const sec = s.match(/(\d+)\s*s\b/i);
  return {
    targetRir: rir ? rir[1] : null,
    rest: min ? Number(min[1]) * 60 : sec ? Number(sec[1]) : null,
  };
}

/** "SETTIMANA 14 · 30 – 06 dic · F1-B Cut" -> { monday: "2026-11-30", block } */
function parseWeekTitle(raw, row) {
  const parts = raw.split('·').map((p) => p.trim());
  const range = (parts[1] || '').split(/[–-]/).map((p) => p.trim());
  const end = range[1]?.match(/^(\d+)\s+(\w+)$/);
  const start = range[0]?.match(/^(\d+)(?:\s+(\w+))?$/);
  if (!start || !end || !MONTHS[end[2]]) {
    warn(row, `could not read week dates in "${raw}"`);
    return null;
  }
  const endMonth = MONTHS[end[2]];
  const startDay = Number(start[1]);
  const startMonth = start[2] ? MONTHS[start[2]] : startDay > Number(end[1]) ? endMonth - 1 : endMonth;
  const monday = new Date(Date.UTC(YEAR, startMonth - 1, startDay));
  if (monday.getUTCDay() !== 1) warn(row, `week "${raw}" does not start on a Monday`);
  return { monday, block: parts[2] || null, title: raw };
}

const isoDay = (d, offset) => new Date(d.getTime() + offset * 86400000).toISOString().slice(0, 10);

// ---------------------------------------------------------------------------

const [out, ...inputs] = process.argv.slice(2);
if (!out || inputs.length === 0) {
  console.error('Usage: node parse-f1.mjs <out.json> <chunk.json> [...]');
  process.exit(1);
}
const rows = [];
for (const file of inputs) {
  const chunk = JSON.parse(fs.readFileSync(file, 'utf8'));
  chunk.values.forEach((r, i) => rows.push({ n: chunk.startRow + i, cells: r }));
}
rows.sort((a, b) => a.n - b.n);

// Split into weeks.
const weeks = [];
for (const { n, cells } of rows) {
  const first = (cells[0] || '').trim();
  if (/^SETTIMANA\b/i.test(first)) {
    const info = parseWeekTitle(first, n);
    weeks.push({ info, rows: [] });
  } else if (weeks.length) {
    weeks[weeks.length - 1].rows.push({ n, cells });
  }
}

const workouts = [];
const skipped = [];
let previous = null;
for (const week of weeks) {
  if (!week.info) continue;
  const sessions = SESSIONS.map((sess) => {
    const items = [];
    let current = null;
    let closed = false;
    for (const { n, cells } of week.rows) {
      if (closed) break;
      const name = (cells[sess.col] || '').trim();
      const value = cells[sess.col + 1] || '';
      if (/^pattern \/ esercizio$/i.test(name) || /\(pesante\)|\(metabolico\)/i.test(name)) continue;
      if (/^tot serie$/i.test(name)) {
        closed = true;
        continue;
      }
      if (name) {
        const { targetRir, rest } = parseRest(cells[sess.col + 3]);
        current = { exercise: canonical(name, n), target_rir: targetRir, rest_sec: rest, sets: [], row: n };
        items.push(current);
      }
      const set = parseSet(value, n);
      if (!set) continue;
      if (!current) {
        warn(n, `set "${value}" without an exercise, skipped`);
        continue;
      }
      if (set.reps <= 0) {
        warn(n, `set "${value}" has no reps, skipped`);
        continue;
      }
      // Pull-ups: a band note, or any set of the "elastico" exercise, is assisted.
      let exercise = current.exercise;
      if (exercise === 'Trazioni' && set.band) exercise = BAND_EXERCISE;
      const target = exercise === current.exercise ? current : splitItem(items, current, exercise);
      target.sets.push({ weight: set.weight, reps: set.reps, rir: parseRir(cells[sess.col + 2]) });
    }
    return items.filter((it) => it.sets.length > 0);
  });

  sessions.forEach((items, i) => {
    const sess = SESSIONS[i];
    const date = isoDay(week.info.monday, sess.dayOffset);
    if (items.length === 0) return;
    const key = JSON.stringify(items.map((it) => [it.exercise, it.sets]));
    if (previous && previous[i] === key) {
      skipped.push(`${date} ${sess.routine} (${week.info.title.split('·')[1].trim()}): identical to the week before`);
      return;
    }
    workouts.push({
      routine: sess.routine,
      name: sess.routine,
      block: week.info.block,
      date,
      time: START_TIME,
      duration_min: DURATION_MIN,
      notes: 'Importato dal foglio «F1 Cut»: giorno e ora sono indicativi.',
      items: items.map((it) => ({
        exercise: it.exercise,
        bodyweight: BODYWEIGHT.has(it.exercise),
        target_rir: it.target_rir,
        rest_sec: it.rest_sec,
        sets: it.sets,
      })),
    });
  });
  previous = sessions.map((items) => JSON.stringify(items.map((it) => [it.exercise, it.sets])));
}

/** Moves assisted sets of a pull-up item into a sibling item right after it. */
function splitItem(items, from, exercise) {
  const idx = items.indexOf(from);
  const next = items[idx + 1];
  if (next && next.exercise === exercise && next.row === from.row) return next;
  const sibling = { ...from, exercise, sets: [] };
  items.splice(idx + 1, 0, sibling);
  return sibling;
}

const data = { format: 'gym-tracker-import', version: 1, source: 'F1 Cut', workouts };
fs.writeFileSync(out, JSON.stringify(data, null, 1));

// Report.
const exercises = new Map();
let sets = 0;
for (const w of workouts) {
  for (const it of w.items) {
    exercises.set(it.exercise, (exercises.get(it.exercise) || 0) + it.sets.length);
    sets += it.sets.length;
  }
}
console.log(`weeks: ${weeks.length}, workouts: ${workouts.length}, sets: ${sets}`);
console.log(`range: ${workouts[0]?.date} .. ${workouts[workouts.length - 1]?.date}`);
console.log('\nper week:');
for (const week of weeks) {
  if (!week.info) continue;
  const from = isoDay(week.info.monday, 0);
  const to = isoDay(week.info.monday, 6);
  const ws = workouts.filter((w) => w.date >= from && w.date <= to).map((w) => w.routine);
  console.log(`  ${from}  ${ws.join(', ') || '-'}`);
}
console.log('\nexercises (sets):');
for (const [name, count] of [...exercises].sort((a, b) => b[1] - a[1])) console.log(`  ${name}: ${count}`);
console.log(`\nskipped sessions (${skipped.length}):`);
skipped.forEach((s) => console.log('  ' + s));
console.log(`\nwarnings (${warnings.length}):`);
warnings.forEach((w) => console.log('  ' + w));
