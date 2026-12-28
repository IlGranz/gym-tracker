// Formatting and parsing helpers. Output strings are Italian (user-facing).

const DAYS = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
export const MONTHS = [
  'gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno',
  'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre',
];

/** Formats a number without trailing zeros: 82.5 -> "82.5", 80 -> "80". */
export function fmtNum(n: number | null | undefined): string {
  if (n == null) return '';
  return String(Math.round(n * 100) / 100);
}

/** "9 dic": day and month only. */
export function fmtDayMonth(ts: number): string {
  return new Date(ts).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
}

/** Italian decimals, at most `digits` of them: 93.5 -> "93,5". */
export function fmtDecimal(n: number, digits = 1): string {
  return String(Number(n.toFixed(digits))).replace('.', ',');
}

/** Parses user input, accepting both "82.5" and "82,5". Empty -> null. */
export function parseNum(s: string): number | null {
  const t = s.trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** "lun 7 dic" */
export function fmtShortDate(ts: number): string {
  const d = new Date(ts);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()].slice(0, 3)}`;
}

/** "lunedì 7 dicembre 2026" style, kept short: "lun 7 dicembre 2026" */
export function fmtLongDate(ts: number): string {
  const d = new Date(ts);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** "18:42" */
export function fmtTime(ts: number): string {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Local date key "YYYY-MM-DD". */
export function dateKey(ts: number | Date): string {
  const d = typeof ts === 'number' ? new Date(ts) : ts;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Countdown / stopwatch style: "1:05", "12:30", "1:02:03". */
export function fmtClock(totalSec: number): string {
  const s = Math.max(0, Math.round(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

/** Workout duration: "52 min", "1 h 05 min". */
export function fmtDuration(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60000));
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${pad(min % 60)} min`;
}

/** Rest time label: "45 s", "2 min", "1 min 45 s". */
export function fmtRest(sec: number): string {
  if (sec < 60) return `${sec} s`;
  const min = Math.floor(sec / 60);
  const rest = sec % 60;
  return rest === 0 ? `${min} min` : `${min} min ${rest} s`;
}

/** Training volume: "850 kg", "4.2 t". */
export function fmtVolume(kg: number): string {
  if (kg >= 1000) return `${fmtNum(Math.round(kg / 100) / 10)} t`;
  return `${Math.round(kg)} kg`;
}

/** A set as "82.5 × 3 @0" (weight optional, RIR optional). */
export function fmtSet(weight: number | null, reps: number | null, rir: number | null): string {
  const w = weight != null && weight > 0 ? `${fmtNum(weight)} × ` : '';
  const r = rir != null ? ` @${fmtNum(rir)}` : '';
  return `${w}${reps ?? '—'}${r}`;
}

/** "oggi", "ieri", "3 giorni fa". */
export function fmtAgo(ts: number): string {
  const days = Math.round((startOfDay(Date.now()) - startOfDay(ts)) / 86400000);
  if (days <= 0) return 'oggi';
  if (days === 1) return 'ieri';
  return `${days} giorni fa`;
}

function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function pad(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}
