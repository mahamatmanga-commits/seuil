/**
 * Minuit local et compte à rebours, changements d'heure compris.
 */
import type { CivilDate, TimeZone, UtcMs } from '../types';
import { DAY_MS, addDays, civilDateOf, dayNumber } from './civil';

const MINUTE = 60_000;
const HOUR = 3_600_000;

/**
 * Premier instant (à la minute) où la date civile locale vaut `d`.
 * Recherche dichotomique entre UTC−15 h et UTC+15 h : robuste aux journées de 23 h ou 25 h
 * et aux fuseaux dont le changement d'heure tombe à minuit.
 */
export function startOfCivilDayUtc(d: CivilDate, tz: TimeZone): UtcMs {
  let lo = dayNumber(d) * DAY_MS - 15 * HOUR;
  let hi = dayNumber(d) * DAY_MS + 15 * HOUR;
  while (hi - lo > MINUTE) {
    const mid = lo + Math.floor((hi - lo) / (2 * MINUTE)) * MINUTE;
    if (civilDateOf(mid as UtcMs, tz) < d) lo = mid;
    else hi = mid;
  }
  return hi as UtcMs;
}

/** Prochain minuit local après `at`. */
export function nextMidnightUtc(at: UtcMs, tz: TimeZone): UtcMs {
  return startOfCivilDayUtc(addDays(civilDateOf(at, tz), 1), tz);
}

/** Millisecondes jusqu'au prochain minuit local. */
export function msUntilNextMidnight(at: UtcMs, tz: TimeZone): number {
  return nextMidnightUtc(at, tz) - at;
}
