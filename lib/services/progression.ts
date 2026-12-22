/**
 * Progression d'assiduité, calculée depuis le registre des validations : XP, niveau, série,
 * zone rouge, Veille. Aucun compteur stocké.
 */
import { and, asc, eq } from 'drizzle-orm';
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
  type XpAward,
} from '../engine';
import { dungeonRun, questCompletion } from '../db/schema';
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

/** XP des failles franchies : une fois par faille et par semaine. */
export async function loadDungeonAwards(q: Q, ctx: ServiceContext, profileId: string): Promise<XpAward[]> {
  const rows = await q
    .select()
    .from(dungeonRun)
    .where(and(eq(dungeonRun.profileId, profileId), eq(dungeonRun.status, 'cleared')))
    .orderBy(asc(dungeonRun.finishedAtUtc));
  return rows.map((r) => ({
    key: `${profileId}|dungeon:${r.dungeonId}|${r.weekKey}`,
    source: 'dungeon' as const,
    civilDate: r.weekKey.slice(5) as CivilDate,
    xp: ctx.config.balance.dungeons.xpPerClear as Xp,
  }));
}

export function progressionOf(
  ctx: ServiceContext,
  facts: ProfileFacts,
  ledger: readonly QuestCompletion[],
  day: CivilDate,
  extraAwards: readonly XpAward[] = [],
): Progression {
  const cap = ctx.config.balance.quests.dailyXpCap;
  const awards = [...xpAwardsFrom(ledger), ...extraAwards];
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

/** Progression complète : registre des directives et XP des failles. */
export async function loadProgression(q: Q, ctx: ServiceContext, facts: ProfileFacts, day: CivilDate): Promise<Progression> {
  const [ledger, dungeons] = await Promise.all([loadLedger(q, facts.profile.id), loadDungeonAwards(q, ctx, facts.profile.id)]);
  return progressionOf(ctx, facts, ledger, day, dungeons);
}
