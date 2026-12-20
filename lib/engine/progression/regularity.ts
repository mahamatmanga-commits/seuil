/**
 * Régularité en semaines (lundi local) respectant le planning, pas en jours consécutifs.
 * Trois séances par semaine comme prévu : régularité parfaite.
 */
import type { CivilDate, PlanningPeriod } from '../types';
import { addDays, isoWeekday, weekStart } from '../time/civil';
import { planningOn } from './periods';

export type WeekStatus = 'met' | 'missed' | 'inProgress' | 'rest' | 'unplanned';

export interface WeekRecord {
  readonly weekStart: CivilDate;
  /** Jours prévus dans la semaine, hors Veille et avant la création du profil. */
  readonly planned: number;
  /** Jours distincts avec une séance terminée. */
  readonly done: number;
  readonly status: WeekStatus;
}

export interface RegularityInput {
  readonly from: CivilDate;
  readonly asOf: CivilDate;
  readonly trainingDays: ReadonlySet<CivilDate>;
  readonly planning: readonly PlanningPeriod[];
  readonly restDays: ReadonlySet<CivilDate>;
}

export interface Regularity {
  readonly weeks: readonly WeekRecord[];
  /** Semaines respectées d'affilée, la semaine en cours ne cassant rien. */
  readonly metStreak: number;
  readonly metWeeks: number;
  /** Semaines terminées qui comptent (respectées + manquées). */
  readonly countedWeeks: number;
}

export function weeklyRegularity(input: RegularityInput): Regularity {
  const weeks: WeekRecord[] = [];
  for (let start = weekStart(input.from); start <= input.asOf; start = addDays(start, 7)) {
    let planned = 0;
    let done = 0;
    let rest = 0;
    for (let k = 0; k < 7; k++) {
      const d = addDays(start, k);
      if (d < input.from) continue;
      if (d <= input.asOf && input.trainingDays.has(d)) done++;
      if (input.restDays.has(d)) rest++;
      else if (planningOn(input.planning, d).includes(isoWeekday(d))) planned++;
    }
    let status: WeekStatus;
    if (planned === 0) status = rest > 0 ? 'rest' : 'unplanned';
    else if (done >= planned) status = 'met';
    else status = addDays(start, 6) >= input.asOf ? 'inProgress' : 'missed';
    weeks.push({ weekStart: start, planned, done, status });
  }
  let metStreak = 0;
  for (let i = weeks.length - 1; i >= 0; i--) {
    const status = weeks[i]!.status;
    if (status === 'missed') break;
    if (status === 'met') metStreak++;
  }
  const metWeeks = weeks.filter((w) => w.status === 'met').length;
  return { weeks, metStreak, metWeeks, countedWeeks: metWeeks + weeks.filter((w) => w.status === 'missed').length };
}
