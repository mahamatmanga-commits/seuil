/**
 * Progression d'assiduité, calculée depuis le registre des validations : XP, niveau, série,
 * zone rouge, Veille. Aucun compteur stocké.
 */
import { asc, eq } from 'drizzle-orm';
import {
  addDays,
  computeStats,
  dailyStreak,
  levelFromXp,
  mainCompletedDays,
  penaltyZone,
  restDaysFrom,
  statVOL,
  totalXp,
  weeklyRegularity,
  xpAwardsFrom,
  type CivilDate,
  type LevelState,
  type PenaltyState,
  type QuestCompletion,
  type QuestSlot,
  type ScoreState,
  type StatBlock,
  type StreakState,
  type UtcMs,
  type Xp,
} from '../engine';
import { questCompletion } from '../db/schema';
import type { Q, ServiceContext } from './context';
import type { ProfileFacts } from './facts';

export async function loadLedger(q: Q, profileId: string): Promise<QuestCompletion[]> {
  const rows = await q.select().from(questCompletion).where(eq(questCompletion.profileId, profileId)).orderBy(asc(questCompletion.completedAtUtc));
  return rows.map((r) => ({
    key: r.questKey,
    questId: r.questId,
    templateId: r.templateId,
    slot: r.slot as QuestSlot,
    periodKey: r.periodKey,
    civilDate: r.civilDate as CivilDate,
    completedAtUtc: r.completedAtUtc as UtcMs,
    validation: r.validation,
    rewardXp: r.rewardXp as Xp,
  }));
}

export interface Progression {
  readonly ledger: readonly QuestCompletion[];
  readonly totalXp: Xp;
  readonly level: LevelState;
  readonly xpToday: number;
  readonly mainDays: ReadonlySet<CivilDate>;
  readonly streak: StreakState;
  readonly restDays: ReadonlySet<CivilDate>;
  readonly restToday: boolean;
  readonly penalty: PenaltyState;
}

export function progressionOf(ctx: ServiceContext, facts: ProfileFacts, ledger: readonly QuestCompletion[], day: CivilDate): Progression {
  const cap = ctx.config.balance.quests.dailyXpCap;
  const awards = xpAwardsFrom(ledger);
  const xp = totalXp(awards, cap);
  const mainDays = mainCompletedDays(ledger);
  const restDays = restDaysFrom(facts.restPeriods, day);
  const start = facts.profile.createdOn as CivilDate;
  return {
    ledger,
    totalXp: xp,
    level: levelFromXp(xp, ctx.config.levelCosts),
    xpToday: totalXp(
      awards.filter((a) => a.source === 'daily' && a.civilDate === day),
      cap,
    ),
    mainDays,
    streak: dailyStreak({ from: start, asOf: day, completedDays: mainDays, restDays }),
    restDays,
    restToday: restDays.has(day),
    // Le jour de création du profil ne compte pas : on ne punit pas une journée à peine commencée.
    penalty: penaltyZone({ date: day, profileStart: addDays(start, 1), completedDays: mainDays, restDays, modes: facts.modes }),
  };
}

/** Statistiques du portrait, VOL compris (série de directives principales). */
export function statsOf(ctx: ServiceContext, facts: ProfileFacts, state: ScoreState, day: CivilDate, progression: Progression): StatBlock {
  const regularity = weeklyRegularity({
    from: facts.profile.createdOn as CivilDate,
    asOf: day,
    trainingDays: new Set(facts.sessions.filter((s) => s.status === 'finished').map((s) => s.civilDate)),
    planning: facts.planning,
    restDays: progression.restDays,
  });
  const stats = computeStats(
    {
      asOf: day,
      sessions: facts.sessions,
      exercises: facts.exercises,
      movements: state.movements,
      regularityWeeks: regularity.weeks,
      streakDays: progression.streak.current,
    },
    ctx.config.statRules,
  );
  return { ...stats, VOL: statVOL(progression.streak.current, ctx.config.statRules) };
}
