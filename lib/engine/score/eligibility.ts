/**
 * Une série entre dans le calcul de rang si c'est une série de travail, sur un mouvement
 * doté d'un barème, de 1 à 10 répétitions, avec charge et poids de corps strictement positifs.
 * Les autres restent au journal.
 */
import type { BaremeConfig, ExerciseDef, LoggedSet, SessionFacts, SetEligibility } from '../types';

const isPositiveInteger = (n: number): boolean => Number.isSafeInteger(n) && n > 0;

export function setEligibility(
  set: LoggedSet,
  session: SessionFacts,
  exercise: ExerciseDef | undefined,
  bareme: BaremeConfig,
): SetEligibility {
  if (set.kind === 'warmup') return { eligible: false, reason: 'warmup' };
  const standardId = exercise?.standardId;
  const standard = standardId ? bareme.standards[standardId] : undefined;
  if (standard === undefined) return { eligible: false, reason: 'notRanked' };
  const { reps, loadG } = set;
  if (reps === null) return { eligible: false, reason: 'missingReps' };
  const { min, max } = standard.measure.repsRange;
  if (!Number.isInteger(reps) || reps < min || reps > max) return { eligible: false, reason: 'repsOutOfRange' };
  if (loadG === null) return { eligible: false, reason: 'missingLoad' };
  if (!isPositiveInteger(loadG)) return { eligible: false, reason: 'invalidLoad' };
  const bodyweight = session.bodyweightG;
  if (bodyweight === null || !isPositiveInteger(bodyweight)) {
    return { eligible: false, reason: 'bodyweightMissing', standard };
  }
  return { eligible: true, standard };
}
