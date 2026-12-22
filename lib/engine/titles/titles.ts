/**
 * Titres : débloqués par condition, affichés sous le rang, un seul équipé à la fois.
 * Les titres vivent dans config/titles.json ; une nouvelle condition demande une ligne ici.
 */
import type { CivilDate, Tier } from '../types';
import { TIERS } from '../types';
import type { StatId } from '../stats/stats';

export type TitleCondition =
  | { readonly kind: 'streakDays'; readonly min: number }
  | { readonly kind: 'recordsInMonth'; readonly min: number }
  | { readonly kind: 'dungeonCategories' }
  | { readonly kind: 'trialFirstTry' }
  | { readonly kind: 'level'; readonly min: number }
  | { readonly kind: 'seal'; readonly tier: Tier }
  | { readonly kind: 'sessions'; readonly min: number }
  | { readonly kind: 'portals'; readonly min: number }
  | { readonly kind: 'bossDefeated'; readonly min: number }
  | { readonly kind: 'weeksMet'; readonly min: number };

export interface TitleDef {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly condition: TitleCondition;
}

export interface TitleFacts {
  /** Meilleure série de directives principales. */
  readonly bestStreak: number;
  /** Dates des records battus (pas des premières mesures). */
  readonly recordDates: readonly CivilDate[];
  readonly dungeonCategoriesCleared: ReadonlySet<StatId>;
  /** Catégories qui existent dans les failles. */
  readonly dungeonCategories: ReadonlySet<StatId>;
  /** Épreuves du Seuil réussies du premier coup. */
  readonly firstTrySeals: number;
  readonly level: number;
  readonly sealTier: Tier | null;
  readonly finishedSessions: number;
  readonly portalsDone: number;
  readonly bossWins: number;
  readonly weeksMet: number;
}

export interface TitleProgress {
  readonly id: string;
  readonly unlocked: boolean;
  readonly current: number;
  readonly target: number;
}

function bestMonth(dates: readonly CivilDate[]): number {
  const counts = new Map<string, number>();
  for (const d of dates) counts.set(d.slice(0, 7), (counts.get(d.slice(0, 7)) ?? 0) + 1);
  return Math.max(0, ...counts.values());
}

function progressOf(c: TitleCondition, f: TitleFacts): { current: number; target: number } {
  switch (c.kind) {
    case 'streakDays':
      return { current: f.bestStreak, target: c.min };
    case 'recordsInMonth':
      return { current: bestMonth(f.recordDates), target: c.min };
    case 'dungeonCategories':
      return { current: [...f.dungeonCategories].filter((x) => f.dungeonCategoriesCleared.has(x)).length, target: f.dungeonCategories.size };
    case 'trialFirstTry':
      return { current: f.firstTrySeals, target: 1 };
    case 'level':
      return { current: f.level, target: c.min };
    case 'seal':
      return { current: f.sealTier === null ? 0 : TIERS.indexOf(f.sealTier) + 1, target: TIERS.indexOf(c.tier) + 1 };
    case 'sessions':
      return { current: f.finishedSessions, target: c.min };
    case 'portals':
      return { current: f.portalsDone, target: c.min };
    case 'bossDefeated':
      return { current: f.bossWins, target: c.min };
    case 'weeksMet':
      return { current: f.weeksMet, target: c.min };
  }
}

export function evaluateTitles(defs: readonly TitleDef[], facts: TitleFacts): TitleProgress[] {
  return defs.map((def) => {
    const { current, target } = progressOf(def.condition, facts);
    return { id: def.id, unlocked: target > 0 && current >= target, current: Math.min(current, target), target };
  });
}
