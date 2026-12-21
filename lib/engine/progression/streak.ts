/**
 * Série de jours avec directive principale accomplie (statistique VOL).
 * Les jours de Veille non accomplis sont neutres ; aujourd'hui, pas encore accompli, ne casse rien.
 */
import type { CivilDate } from '../types';
import { addDays } from '../time/civil';

export interface StreakInput {
  readonly from: CivilDate;
  readonly asOf: CivilDate;
  readonly completedDays: ReadonlySet<CivilDate>;
  readonly restDays: ReadonlySet<CivilDate>;
}

export interface StreakState {
  readonly current: number;
  readonly best: number;
  readonly lastMissed: CivilDate | null;
  readonly todayDone: boolean;
}

export function dailyStreak(input: StreakInput): StreakState {
  let current = 0;
  let best = 0;
  let lastMissed: CivilDate | null = null;
  for (let d = input.from; d <= input.asOf; d = addDays(d, 1)) {
    // Une directive accomplie compte toujours ; un jour de Veille non accompli est neutre.
    if (input.completedDays.has(d)) {
      current++;
      best = Math.max(best, current);
    } else if (input.restDays.has(d)) {
      continue;
    } else if (d !== input.asOf) {
      current = 0;
      lastMissed = d;
    }
  }
  return { current, best, lastMissed, todayDone: input.completedDays.has(input.asOf) };
}
