/**
 * Garde-fou : jamais plus de six jours d'entraînement sur sept.
 */
import type { CivilDate } from '../types';
import { addDays } from '../time/civil';

export type PlanningIssue = 'invalidWeekday' | 'duplicateWeekday' | 'tooManyDays';

/** Un planning valide : jours ISO 1–7 distincts, au plus `maxDays` par semaine. */
export function validatePlanning(weekdays: readonly number[], maxDays: number): PlanningIssue | null {
  if (weekdays.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) return 'invalidWeekday';
  if (new Set(weekdays).size !== weekdays.length) return 'duplicateWeekday';
  return weekdays.length > maxDays ? 'tooManyDays' : null;
}

/** Jours d'entraînement sur les `window` jours qui précèdent `date`. */
export function trainingDaysBefore(date: CivilDate, trainingDays: ReadonlySet<CivilDate>, window: number): number {
  let count = 0;
  for (let k = 1; k <= window; k++) if (trainingDays.has(addDays(date, -k))) count++;
  return count;
}

/** Vrai si s'entraîner aujourd'hui ferait plus de `maxPer7` jours sur sept glissants. */
export function mustRestToday(date: CivilDate, trainingDays: ReadonlySet<CivilDate>, maxPer7: number): boolean {
  return trainingDaysBefore(date, trainingDays, 6) >= maxPer7;
}
