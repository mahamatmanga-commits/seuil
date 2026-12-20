/**
 * Rouille (pénalités dures) : 1 % du score par jour au-delà du délai de grâce.
 * Jamais plus d'un rang perdu ; ne touche ni les records de carrière ni l'insigne.
 * Calculée depuis les sources : elle disparaît dès la séance suivante.
 */
import { TIERS } from '../types';
import type { Points, Rust, RustRules, Tier } from '../types';
import { frac, roundHalfUp } from '../units/fraction';
import { tierIndex, tierOf } from '../score/tiers';

/** Seuil de la lettre immédiatement inférieure ; 0 pour E. */
export function rustFloor(raw: Points, thresholds: Readonly<Record<Tier, Points>>): Points {
  const i = tierIndex(tierOf(raw, thresholds));
  return (i === 0 ? 0 : thresholds[TIERS[i - 1]!]) as Points;
}

export function applyRust(
  raw: Points,
  idleDays: number,
  rules: RustRules,
  thresholds: Readonly<Record<Tier, Points>>,
): Rust {
  const daysBeyondGrace = Math.max(0, idleDays - rules.graceDays);
  const percentOff = Math.min(100, daysBeyondGrace * rules.percentPerDay);
  const decayed = Number(roundHalfUp(frac(BigInt(raw) * BigInt(100 - percentOff), 100n)));
  const floor = rustFloor(raw, thresholds);
  return { daysBeyondGrace, percentOff, floor, displayedPoints: Math.max(floor, decayed) as Points };
}
