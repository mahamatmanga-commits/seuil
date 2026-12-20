/**
 * Interpolation linéaire entre les bornes du barème, en entiers exacts.
 */
import type {
  BaremeConfig,
  Fraction,
  Grams,
  Points,
  ScaleAnchor,
  ScaleSegment,
  SessionId,
  SetId,
  SetScore,
  StandardDefinition,
} from '../types';
import { compare, frac, roundHalfUp } from '../units/fraction';
import { gameIndex, ratioCenti } from './game-index';

/**
 * Score exact pour un ratio × 100. Au-delà de la dernière borne : le plafond.
 * Sur [lo, hi] de points [p, q] : p + (q − p) × (r − lo) / (hi − lo), avec r = N / D.
 */
export function interpolate(
  ratio: Fraction,
  anchors: readonly ScaleAnchor[],
): { readonly segment: ScaleSegment; readonly exact: Fraction } {
  for (let i = 0; i + 1 < anchors.length; i++) {
    const from = anchors[i]!;
    const to = anchors[i + 1]!;
    if (compare(ratio, frac(BigInt(to.bound))) < 0) {
      const n = ratio.num;
      const d = ratio.den;
      const span = BigInt(to.bound - from.bound);
      const gain = BigInt(to.points - from.points);
      const num = BigInt(from.points) * d * span + gain * (n - BigInt(from.bound) * d);
      return { segment: { from, to }, exact: frac(num, d * span) };
    }
  }
  const last = anchors[anchors.length - 1]!;
  return { segment: 'capped', exact: frac(BigInt(last.points)) };
}

export interface Performance {
  readonly setId: SetId;
  readonly sessionId: SessionId;
  readonly loadG: Grams;
  readonly reps: number;
  readonly bodyweightG: Grams;
}

/** Score d'une performance déjà jugée admissible. */
export function scorePerformance(p: Performance, standard: StandardDefinition, bareme: BaremeConfig): SetScore {
  const gameIndexG = gameIndex(p.loadG, p.reps, standard.measure.repsDivisor);
  const ratio = ratioCenti(gameIndexG, p.bodyweightG);
  const { segment, exact } = interpolate(ratio, standard.anchors);
  return {
    setId: p.setId,
    sessionId: p.sessionId,
    standardId: standard.id,
    baremeVersion: bareme.version,
    loadG: p.loadG,
    reps: p.reps,
    bodyweightG: p.bodyweightG,
    gameIndexG,
    ratioCenti: ratio,
    segment,
    exactPoints: exact,
    points: Math.min(bareme.cap, Number(roundHalfUp(exact))) as Points,
  };
}
