/**
 * Indice de jeu et ratio. Convention de jeu assumée, pas une mesure scientifique.
 */
import type { Fraction, Grams } from '../types';
import { frac } from '../units/fraction';

/**
 * Indice de jeu, en grammes.
 * 1 répétition : la charge réelle. 2 à 10 : charge × (diviseur + reps) / diviseur.
 */
export function gameIndex(loadG: Grams, reps: number, repsDivisor: number): Fraction {
  if (reps === 1) return frac(BigInt(loadG));
  return frac(BigInt(loadG) * BigInt(repsDivisor + reps), BigInt(repsDivisor));
}

/** Ratio × 100 : indice / poids de corps × 100. */
export function ratioCenti(indexG: Fraction, bodyweightG: Grams): Fraction {
  return frac(indexG.num * 100n, indexG.den * BigInt(bodyweightG));
}
