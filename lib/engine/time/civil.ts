/**
 * Dates civiles 'AAAA-MM-JJ'. L'arithmétique se fait en numéros de jour, indépendamment
 * du fuseau ; seule la conversion depuis un instant UTC dépend du fuseau (Intl).
 */
import type { CivilDate, TimeZone, UtcMs } from '../types';

export const DAY_MS = 86_400_000;

const CIVIL_DATE = /^\d{4}-\d{2}-\d{2}$/;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (f === undefined) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' });
    formatters.set(tz, f);
  }
  return f;
}

/** Date civile d'un instant dans un fuseau. */
export function civilDateOf(at: UtcMs, tz: TimeZone): CivilDate {
  const parts = formatter(tz).formatToParts(at);
  const pick = (type: 'year' | 'month' | 'day'): string => parts.find((p) => p.type === type)!.value;
  return `${pick('year')}-${pick('month')}-${pick('day')}` as CivilDate;
}

/** Numéro de jour depuis le 1970-01-01. */
export function dayNumber(d: CivilDate): number {
  return Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) / DAY_MS;
}

export function fromDayNumber(n: number): CivilDate {
  return new Date(n * DAY_MS).toISOString().slice(0, 10) as CivilDate;
}

/** Valide une date civile réelle ('2026-02-30' est refusée). */
export function parseCivilDate(s: string): CivilDate | null {
  if (!CIVIL_DATE.test(s)) return null;
  return fromDayNumber(dayNumber(s as CivilDate)) === s ? (s as CivilDate) : null;
}

export function addDays(d: CivilDate, n: number): CivilDate {
  return fromDayNumber(dayNumber(d) + n);
}

/** Nombre de jours de `from` à `to` (négatif si `to` est avant). */
export function daysBetween(from: CivilDate, to: CivilDate): number {
  return dayNumber(to) - dayNumber(from);
}

/** Jour ISO : 1 = lundi … 7 = dimanche. */
export function isoWeekday(d: CivilDate): number {
  const w = new Date(dayNumber(d) * DAY_MS).getUTCDay();
  return w === 0 ? 7 : w;
}

/** Lundi de la semaine locale. */
export function weekStart(d: CivilDate): CivilDate {
  return addDays(d, 1 - isoWeekday(d));
}

/** Toutes les dates de `from` à `to` inclus. */
export function daysInRange(from: CivilDate, to: CivilDate): CivilDate[] {
  const out: CivilDate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}
