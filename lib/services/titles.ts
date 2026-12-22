/**
 * Titres : débloqués par condition (config/titles.json), affichés sous le rang, un seul équipé.
 * Une fois débloqué, un titre est consigné avec sa date ; il reste acquis.
 */
import { and, eq } from 'drizzle-orm';
import {
  computeRecords,
  computeScoreState,
  evaluateTitles,
  weeklyRegularity,
  type CivilDate,
  type StatId,
  type TitleFacts,
} from '../engine';
import { dungeonRun, profile, unlockedTitle } from '../db/schema';
import { ServiceError, today, type Q, type ServiceContext } from './context';
import { recordRules } from './derived';
import { loadProfileFacts, scoreInputOf } from './facts';
import { loadProgression } from './progression';

export async function titleFacts(q: Q, ctx: ServiceContext, profileId: string): Promise<TitleFacts> {
  const facts = await loadProfileFacts(q, profileId);
  const day = today(ctx);
  const finished = facts.sessions.filter((s) => s.status === 'finished');
  const state = computeScoreState(scoreInputOf(facts, day), ctx.config.bareme, ctx.config.rustRules);
  const progression = await loadProgression(q, ctx, facts, day);
  const records = computeRecords(finished, facts.exercises, recordRules(ctx));
  const runs = await q.select().from(dungeonRun).where(and(eq(dungeonRun.profileId, profileId), eq(dungeonRun.status, 'cleared')));
  const defs = new Map(ctx.config.dungeons.map((d) => [d.id, d]));
  const regularity = weeklyRegularity({
    from: facts.profile.createdOn as CivilDate,
    asOf: day,
    trainingDays: new Set(finished.map((s) => s.civilDate)),
    planning: facts.planning,
    restDays: progression.restDays,
  });
  return {
    bestStreak: progression.streak.best,
    recordDates: records.events.filter((e) => e.previous !== null).map((e) => e.civilDate),
    dungeonCategoriesCleared: new Set(runs.map((r) => defs.get(r.dungeonId)?.category).filter((c): c is StatId => c !== undefined)),
    dungeonCategories: new Set(ctx.config.dungeons.map((d) => d.category)),
    firstTrySeals: state.events.filter((e) => e.type === 'sealGranted' && e.firstTry && !e.partial).length,
    level: progression.level.level,
    sealTier: state.rank.seal?.tier ?? null,
    finishedSessions: finished.length,
    portalsDone: progression.ledger.filter((c) => c.slot === 'portal').length,
    bossWins: runs.filter((r) => defs.get(r.dungeonId)?.test.kind === 'boss').length,
    weeksMet: regularity.metWeeks,
  };
}

/** Consigne les titres nouvellement débloqués. Renvoie leurs identifiants. */
export async function syncTitles(q: Q, ctx: ServiceContext, profileId: string): Promise<string[]> {
  const progress = evaluateTitles(ctx.config.titles, await titleFacts(q, ctx, profileId));
  const known = new Set((await q.select({ id: unlockedTitle.titleId }).from(unlockedTitle).where(eq(unlockedTitle.profileId, profileId))).map((r) => r.id));
  const fresh = progress.filter((p) => p.unlocked && !known.has(p.id)).map((p) => p.id);
  for (const titleId of fresh) await q.insert(unlockedTitle).values({ profileId, titleId, unlockedAtUtc: ctx.clock.now() }).onConflictDoNothing();
  return fresh;
}

export interface TitleView {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly unlocked: boolean;
  readonly unlockedAtUtc: number | null;
  readonly current: number;
  readonly target: number;
  readonly equipped: boolean;
}

export async function listTitles(ctx: ServiceContext, profileId: string): Promise<TitleView[]> {
  await ctx.db.transaction((tx) => syncTitles(tx, ctx, profileId));
  const progress = evaluateTitles(ctx.config.titles, await titleFacts(ctx.db, ctx, profileId));
  const rows = await ctx.db.select().from(unlockedTitle).where(eq(unlockedTitle.profileId, profileId));
  const prof = await ctx.db.select({ equipped: profile.equippedTitleId }).from(profile).where(eq(profile.id, profileId));
  const unlocked = new Map(rows.map((r) => [r.titleId, r.unlockedAtUtc]));
  return ctx.config.titles.map((t) => {
    const p = progress.find((x) => x.id === t.id)!;
    const at = unlocked.get(t.id) ?? null;
    return {
      id: t.id,
      name: t.name,
      description: t.description,
      unlocked: at !== null,
      unlockedAtUtc: at,
      current: at !== null ? p.target : p.current,
      target: p.target,
      equipped: prof[0]?.equipped === t.id,
    };
  });
}

/** Équipe un titre débloqué (un seul à la fois), ou aucun. */
export async function equipTitle(ctx: ServiceContext, profileId: string, titleId: string | null): Promise<void> {
  if (titleId !== null) {
    const rows = await ctx.db.select().from(unlockedTitle).where(and(eq(unlockedTitle.profileId, profileId), eq(unlockedTitle.titleId, titleId)));
    if (rows[0] === undefined) throw new ServiceError('invalidInput', 'Ce titre n’est pas encore débloqué.');
  }
  await ctx.db.update(profile).set({ equippedTitleId: titleId, updatedAtUtc: ctx.clock.now() }).where(eq(profile.id, profileId));
}

export function titleName(ctx: ServiceContext, titleId: string | null): string | null {
  return titleId === null ? null : (ctx.config.titles.find((t) => t.id === titleId)?.name ?? null);
}
