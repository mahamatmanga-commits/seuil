/**
 * Lettres, divisions III → II → I, points jusqu'à l'étape suivante.
 */
import { DIVISIONS, TIERS } from '../types';
import type { BaremeConfig, Division, Points, Tier, TierPosition } from '../types';

export function tierIndex(tier: Tier): number {
  return TIERS.indexOf(tier);
}

/** Lettre correspondant à un nombre de points. Sous le premier seuil, une valeur valide vaut E. */
export function tierOf(points: number, thresholds: Readonly<Record<Tier, Points>>): Tier {
  let found: Tier = 'E';
  for (const tier of TIERS) if (points >= thresholds[tier]) found = tier;
  return found;
}

export interface DivisionRange {
  readonly division: Division;
  readonly from: Points;
  readonly to: Points;
}

/**
 * Trois divisions de largeur aussi égale que possible, le reste allant aux premières.
 * S (125 points) : 42 / 42 / 41. SS (100 points) : 34 / 33 / 33. SSS n'en a pas.
 */
export function divisionRanges(tier: Tier, bareme: BaremeConfig): readonly DivisionRange[] {
  const i = tierIndex(tier);
  if (tier === 'SSS') return [];
  const start = bareme.rankThresholds[tier];
  const end = bareme.rankThresholds[TIERS[i + 1]!];
  const width = end - start;
  const base = Math.floor(width / 3);
  const rest = width % 3;
  const widths = [base + (rest > 0 ? 1 : 0), base + (rest > 1 ? 1 : 0), base];
  let from: number = start;
  return DIVISIONS.map((division, k) => {
    const range = { division, from: from as Points, to: (from + widths[k]! - 1) as Points };
    from += widths[k]!;
    return range;
  });
}

/** Position d'un score : lettre, division, bornes, points jusqu'à la division suivante. */
export function position(points: Points, bareme: BaremeConfig): TierPosition {
  const tier = tierOf(points, bareme.rankThresholds);
  if (tier === 'SSS') {
    return { tier, division: null, range: { from: bareme.rankThresholds.SSS, to: bareme.cap }, pointsToNext: null, next: null };
  }
  const ranges = divisionRanges(tier, bareme);
  const k = ranges.findIndex((r) => points <= r.to);
  const current = ranges[k]!;
  const nextTier = TIERS[tierIndex(tier) + 1]!;
  const next =
    k < 2
      ? { tier, division: DIVISIONS[k + 1]! }
      : { tier: nextTier, division: nextTier === 'SSS' ? null : DIVISIONS[0] };
  return {
    tier,
    division: current.division,
    range: { from: current.from, to: current.to },
    pointsToNext: (current.to + 1 - points) as Points,
    next,
  };
}
