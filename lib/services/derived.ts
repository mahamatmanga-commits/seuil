/**
 * Données dérivées, toujours recalculées depuis les sources : instantanés quotidiens du score
 * et records personnels. Appelé dans la même transaction que la modification qui les rend obsolètes.
 */
import { eq } from 'drizzle-orm';
import { computeRecords, replayScores, type CivilDate } from '../engine';
import { personalRecord, scoreSnapshot } from '../db/schema';
import type { Q, ServiceContext } from './context';
import { today } from './context';
import { loadProfileFacts, scoreInputOf } from './facts';

const CHUNK = 200;

async function insertChunks<T>(rows: readonly T[], insert: (chunk: T[]) => Promise<unknown>): Promise<void> {
  for (let i = 0; i < rows.length; i += CHUNK) await insert(rows.slice(i, i + CHUNK));
}

export function recordRules(ctx: ServiceContext) {
  return { repsDivisor: ctx.config.questRules.repsDivisor, maxReps: ctx.config.questRules.maxRankedReps };
}

export async function recomputeDerived(q: Q, ctx: ServiceContext, profileId: string, asOf?: CivilDate): Promise<void> {
  const facts = await loadProfileFacts(q, profileId);
  const day = asOf ?? today(ctx);
  const { snapshots } = replayScores(scoreInputOf(facts, day), ctx.config.bareme, ctx.config.rustRules);
  await q.delete(scoreSnapshot).where(eq(scoreSnapshot.profileId, profileId));
  await insertChunks(
    snapshots.map((s) => ({
      profileId,
      civilDate: s.civilDate,
      baremeVersion: s.baremeVersion,
      globalStatus: s.globalStatus,
      rawPoints: s.rawPoints,
      currentPoints: s.currentPoints,
      components: { ...s.components },
      movements: { ...s.movements },
      tier: s.tier,
      sealTier: s.sealTier,
      trialTarget: s.trialTarget,
    })),
    (chunk) => q.insert(scoreSnapshot).values(chunk),
  );

  const records = computeRecords(facts.sessions, facts.exercises, recordRules(ctx));
  await q.delete(personalRecord).where(eq(personalRecord.profileId, profileId));
  await insertChunks(
    Object.values(records.primary).map((r) => ({
      profileId,
      exerciseId: r.exerciseId,
      metric: r.metric,
      valueNum: r.value.num.toString(),
      valueDen: r.value.den.toString(),
      setId: r.setId,
      sessionId: r.sessionId,
      civilDate: r.civilDate,
      loadG: r.loadG,
      reps: r.reps,
      bestLoadG: records.bestLoad[r.exerciseId]?.loadG ?? null,
    })),
    (chunk) => q.insert(personalRecord).values(chunk),
  );
}
