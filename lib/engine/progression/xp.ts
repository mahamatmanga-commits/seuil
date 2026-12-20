/**
 * XP : calculée depuis les récompenses acquises, jamais depuis un compteur incrémenté.
 * Séries, tonnage et records ne rapportent aucune XP directe.
 */
import type { CivilDate, Xp } from '../types';

export type XpSource = 'daily' | 'weekly' | 'penalty' | 'portal' | 'dungeon';

export interface XpAward {
  /** Clé unique (profil, période, emplacement) : un doublon ne compte jamais deux fois. */
  readonly key: string;
  readonly source: XpSource;
  readonly civilDate: CivilDate;
  readonly xp: Xp;
}

/** Total d'XP : doublons ignorés, quêtes quotidiennes plafonnées par jour (hors hebdomadaires et bonus). */
export function totalXp(awards: readonly XpAward[], dailyCap: number): Xp {
  const seen = new Set<string>();
  const dailyByDate = new Map<CivilDate, number>();
  let other = 0;
  for (const award of awards) {
    if (seen.has(award.key)) continue;
    seen.add(award.key);
    if (award.source === 'daily') dailyByDate.set(award.civilDate, (dailyByDate.get(award.civilDate) ?? 0) + award.xp);
    else other += award.xp;
  }
  let daily = 0;
  for (const value of dailyByDate.values()) daily += Math.min(dailyCap, value);
  return (daily + other) as Xp;
}
