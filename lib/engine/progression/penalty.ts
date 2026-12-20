/**
 * Zone rouge (pénalités dures) : la veille manquée déclenche une directive supplémentaire.
 * Jamais de rattrapage ni d'accumulation : une seule directive, quel que soit le nombre de jours.
 * La Veille gèle tout. En mode souple : rien, seulement la série qui repart.
 */
import type { CivilDate, ModePeriod } from '../types';
import { addDays } from '../time/civil';
import { modeOn } from './periods';

export interface PenaltyInput {
  readonly date: CivilDate;
  readonly profileStart: CivilDate;
  readonly completedDays: ReadonlySet<CivilDate>;
  readonly restDays: ReadonlySet<CivilDate>;
  readonly modes: readonly ModePeriod[];
}

export interface PenaltyState {
  readonly active: boolean;
  readonly missedDay: CivilDate | null;
}

export function penaltyZone(input: PenaltyInput): PenaltyState {
  const yesterday = addDays(input.date, -1);
  const active =
    yesterday >= input.profileStart &&
    !input.restDays.has(yesterday) &&
    !input.restDays.has(input.date) &&
    !input.completedDays.has(yesterday) &&
    modeOn(input.modes, yesterday) === 'hard' &&
    modeOn(input.modes, input.date) === 'hard';
  return { active, missedDay: active ? yesterday : null };
}
