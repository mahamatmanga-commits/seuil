/**
 * Journées types : découverte, séance prévue, historique suffisant, repos, reprise après coupure.
 */
import type { CivilDate, ExerciseId, SessionFacts } from '../types';
import { daysBetween, isoWeekday } from '../time/civil';
import { mustRestToday } from '../guards/planning';
import type { DayType, QuestRules } from './types';

export interface DayTypeInput {
  readonly date: CivilDate;
  readonly sessions: readonly SessionFacts[];
  readonly plannedWeekdays: readonly number[];
  readonly todayPlan: readonly ExerciseId[] | null;
}

export function classifyDay(
  input: DayTypeInput,
  rules: Pick<QuestRules, 'maxTrainingDaysPer7' | 'comebackAfterDays' | 'historyMinSessions'>,
): DayType {
  const finished = input.sessions.filter((s) => s.status === 'finished');
  if (finished.length === 0) return 'discovery';
  // Garde-fou : jamais plus de six jours d'entraînement sur sept.
  if (mustRestToday(input.date, new Set(finished.map((s) => s.civilDate)), rules.maxTrainingDaysPer7)) return 'rest';
  const last = finished
    .map((s) => s.civilDate)
    .filter((d) => d < input.date)
    .sort()
    .pop();
  if (last !== undefined && daysBetween(last, input.date) >= rules.comebackAfterDays) return 'comeback';
  const planned = input.todayPlan !== null || input.plannedWeekdays.includes(isoWeekday(input.date));
  if (!planned) return 'rest';
  return finished.length >= rules.historyMinSessions ? 'plannedWithHistory' : 'planned';
}
