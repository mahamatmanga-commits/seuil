/**
 * Score par mouvement : meilleure série par séance, puis meilleur score des trois
 * dernières séances admissibles distinctes, sans expiration calendaire.
 */
import type {
  BaremeConfig,
  ExerciseCatalog,
  Grams,
  MovementMeasure,
  MovementStanding,
  SessionFacts,
  SessionId,
  SetScore,
  StandardId,
} from '../types';
import { compare } from '../units/fraction';
import { setEligibility } from './eligibility';
import { scorePerformance } from './scale';

export interface SessionStandardResults {
  /** Meilleure série admissible de la séance, par mouvement classé. */
  readonly bests: ReadonlyMap<StandardId, SetScore>;
  /** Mouvements classés dont les séries attendent un poids de corps. */
  readonly bodyweightMissing: ReadonlySet<StandardId>;
}

export function sessionResults(
  session: SessionFacts,
  exercises: ExerciseCatalog,
  bareme: BaremeConfig,
): SessionStandardResults {
  const bests = new Map<StandardId, SetScore>();
  const bodyweightMissing = new Set<StandardId>();
  for (const set of session.sets) {
    const e = setEligibility(set, session, exercises[set.exerciseId], bareme);
    if (e.eligible) {
      const score = scorePerformance(
        {
          setId: set.id,
          sessionId: session.id,
          loadG: set.loadG as Grams,
          reps: set.reps as number,
          bodyweightG: session.bodyweightG as Grams,
        },
        e.standard,
        bareme,
      );
      const current = bests.get(e.standard.id);
      if (current === undefined || compare(score.exactPoints, current.exactPoints) > 0) bests.set(e.standard.id, score);
    } else if (e.reason === 'bodyweightMissing') {
      bodyweightMissing.add(e.standard.id);
    }
  }
  return { bests, bodyweightMissing };
}

const better = (a: MovementMeasure, b: MovementMeasure): boolean => compare(a.best.exactPoints, b.best.exactPoints) > 0;

/**
 * État d'un mouvement à partir de ses mesures chronologiques.
 * Fenêtre : égalité → la plus récente. Record de carrière : égalité → la plus ancienne.
 */
export function movementStanding(
  standardId: StandardId,
  measures: readonly MovementMeasure[],
  sessionsMissingBodyweight: readonly SessionId[],
  windowSize: number,
): MovementStanding {
  if (measures.length === 0) {
    return {
      standardId,
      current: sessionsMissingBodyweight.length > 0 ? { status: 'bodyweightMissing' } : { status: 'notEvaluated' },
      window: [],
      careerBest: null,
      lastMeasuredOn: null,
      sessionsMissingBodyweight,
    };
  }
  const window = measures.slice(-windowSize).reverse();
  const current = window.reduce((best, m) => (better(m, best) ? m : best));
  const careerBest = measures.reduce((best, m) => (better(m, best) ? m : best));
  return {
    standardId,
    current: { status: 'evaluated', value: current },
    window,
    careerBest,
    lastMeasuredOn: measures[measures.length - 1]!.civilDate,
    sessionsMissingBodyweight,
  };
}
