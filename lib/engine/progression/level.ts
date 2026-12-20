/**
 * Niveau : la contrepartie du rang. Il mesure l'assiduité, jamais la force.
 * Coût du niveau n au suivant : base + step × (n − 1), reliquat conservé.
 */
import type { LevelCosts, LevelState, Xp } from '../types';

export function levelFromXp(totalXp: number, costs: LevelCosts): LevelState {
  const total = Number.isFinite(totalXp) && totalXp > 0 ? Math.floor(totalXp) : 0;
  let level = 1;
  let rest = total;
  let cost = costs.baseCost;
  while (rest >= cost) {
    rest -= cost;
    level++;
    cost = costs.baseCost + costs.stepCost * (level - 1);
  }
  return { level, totalXp: total as Xp, xpInLevel: rest as Xp, xpToNext: cost as Xp };
}

/** Niveaux atteints en passant de `beforeXp` à `afterXp` (plusieurs d'un coup possible). */
export function levelsGained(beforeXp: number, afterXp: number, costs: LevelCosts): number[] {
  const from = levelFromXp(beforeXp, costs).level;
  const to = levelFromXp(afterXp, costs).level;
  const out: number[] = [];
  for (let l = from + 1; l <= to; l++) out.push(l);
  return out;
}
