import { dateKey } from './format';

/** Calendar days as whole numbers, so a window of days never trips over clock changes. */
export const dayOfKey = (key: string) => Math.round(Date.parse(key + 'T00:00:00Z') / 86400000);
export const dayOf = (ts: number) => dayOfKey(dateKey(ts));
/** Local noon of a day, for the date formatters. */
export function dayToTs(day: number): number {
  const d = new Date(day * 86400000);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12).getTime();
}
export const keyOfDay = (day: number) => dateKey(dayToTs(day));
/** The same day some months earlier (the last day of the month when it is shorter). */
export function monthsBefore(day: number, months: number): number {
  const d = new Date(day * 86400000);
  const first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - months, 1));
  const length = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return Math.round(first.getTime() / 86400000) + Math.min(d.getUTCDate(), length) - 1;
}
