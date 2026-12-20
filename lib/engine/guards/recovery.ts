/**
 * Garde-fou : aucune quête sur un groupe musculaire travaillé il y a moins de 48 h.
 */
import { MUSCLE_GROUPS } from '../types';
import type { ExerciseCatalog, MuscleGroup, SessionFacts, UtcMs } from '../types';

const HOUR_MS = 3_600_000;

/** Dernière série de travail par groupe musculaire, toutes séances confondues. */
export function lastTrainedByGroup(sessions: readonly SessionFacts[], exercises: ExerciseCatalog): Map<MuscleGroup, UtcMs> {
  const last = new Map<MuscleGroup, UtcMs>();
  for (const session of sessions) {
    for (const set of session.sets) {
      const exercise = exercises[set.exerciseId];
      if (exercise === undefined || set.kind !== 'working') continue;
      for (const group of exercise.muscleGroups) {
        const previous = last.get(group);
        if (previous === undefined || set.loggedAtUtc > previous) last.set(group, set.loggedAtUtc);
      }
    }
  }
  return last;
}

/** Groupes récupérés à l'instant `now` : jamais travaillés, ou il y a au moins `hours` heures. */
export function recoveredGroups(now: UtcMs, lastTrained: ReadonlyMap<MuscleGroup, UtcMs>, hours: number): Set<MuscleGroup> {
  const out = new Set<MuscleGroup>();
  for (const group of MUSCLE_GROUPS) {
    const last = lastTrained.get(group);
    if (last === undefined || now - last >= hours * HOUR_MS) out.add(group);
  }
  return out;
}
