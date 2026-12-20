/**
 * Garde-fou : aucune charge suggérée ne dépasse de plus de 5 % le dernier record constaté.
 */
import type { Grams } from '../types';

export interface LoadCapRules {
  readonly maxIncreasePercent: number;
  /** Pas des disques disponibles : la suggestion est arrondie vers le bas à ce pas. */
  readonly incrementG: number;
}

/** Plus grande charge autorisée pour une suggestion ; null sans record (aucune suggestion possible). */
export function maxSuggestedLoad(recordG: Grams | null, rules: LoadCapRules): Grams | null {
  if (recordG === null || recordG <= 0) return null;
  const cap = Math.floor((recordG * (100 + rules.maxIncreasePercent)) / 100);
  const stepped = Math.floor(cap / rules.incrementG) * rules.incrementG;
  return stepped > 0 ? (stepped as Grams) : null;
}

/** Ramène une suggestion sous le plafond. null si aucune suggestion n'est permise. */
export function capSuggestedLoad(suggestedG: Grams, recordG: Grams | null, rules: LoadCapRules): Grams | null {
  const max = maxSuggestedLoad(recordG, rules);
  if (max === null) return null;
  return (suggestedG < max ? suggestedG : max) as Grams;
}
