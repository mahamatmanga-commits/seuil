/**
 * Réglages qui changent dans le temps (mode de pénalité, planning, Veille).
 * Ce sont des données sources : le rejeu applique à chaque jour la valeur de ce jour-là.
 */
import type { CivilDate, ModePeriod, PenaltyMode, PlanningPeriod, RestPeriod } from '../types';
import { addDays } from '../time/civil';

/** Période en vigueur à une date : la plus récente dont le début est ≤ date. */
export function periodOn<P extends { readonly since: CivilDate }>(periods: readonly P[], date: CivilDate): P | undefined {
  let found: P | undefined;
  for (const p of periods) if (p.since <= date && (found === undefined || p.since >= found.since)) found = p;
  return found;
}

/** Mode de pénalité d'un jour. Sans réglage : souple, le plus sûr. */
export function modeOn(periods: readonly ModePeriod[], date: CivilDate): PenaltyMode {
  return periodOn(periods, date)?.mode ?? 'soft';
}

/** Jours d'entraînement prévus (ISO 1–7) en vigueur à une date. */
export function planningOn(periods: readonly PlanningPeriod[], date: CivilDate): readonly number[] {
  return periodOn(periods, date)?.weekdays ?? [];
}

/** Jours couverts par la Veille, jusqu'à `until` inclus. */
export function restDaysFrom(periods: readonly RestPeriod[], until: CivilDate): Set<CivilDate> {
  const days = new Set<CivilDate>();
  for (const p of periods) {
    const end = p.to !== null && p.to < until ? p.to : until;
    for (let d = p.from; d <= end; d = addDays(d, 1)) days.add(d);
  }
  return days;
}
