/**
 * Failles, Gardiens et examen d'ascension, branchés sur la base.
 * Une faille est une séance dédiée : on y entre, on saisit ses séries avec le tracker, la fin de séance
 * l'évalue dans la même transaction. 30 XP la première fois qu'une faille est franchie dans la semaine.
 */
import { and, desc, eq } from 'drizzle-orm';
import {
  computeRecords,
  computeScoreState,
  dungeonAvailability,
  evaluateDungeon,
  fill,
  formatDecimal,
  formatLoad,
  frac,
  weekStart,
  type CivilDate,
  type DungeonDef,
  type DungeonTarget,
  type Equipment,
  type Grams,
  type MassUnit,
  type StatId,
  type Tier,
} from '../engine';
import { dungeonRun, session } from '../db/schema';
import { ServiceError, today, type Q, type ServiceContext } from './context';
import { recordRules } from './derived';
import { formatIndex } from './explain';
import { bodyweightOn, loadProfileFacts, scoreInputOf, type ProfileFacts } from './facts';
import { loadProgression } from './progression';

type RunRow = typeof dungeonRun.$inferSelect;

export interface DungeonView {
  readonly id: string;
  readonly name: string;
  readonly lore: string;
  readonly category: StatId;
  readonly categoryLabel: string;
  readonly tier: Tier;
  readonly minLevel: number;
  readonly boss: boolean;
  readonly available: boolean;
  readonly locks: readonly string[];
  readonly targetText: string | null;
  readonly clearedThisWeek: boolean;
  readonly cleared: boolean;
  readonly lastRun: { readonly status: RunRow['status']; readonly civilDate: string; readonly measured: number | null } | null;
}

export interface ExamView {
  readonly title: string;
  readonly body: string;
  readonly target: Tier;
  readonly threshold: number;
  readonly failedAttempts: number;
  readonly openedOn: string;
}

export interface DungeonsOverview {
  readonly exam: ExamView | null;
  readonly bosses: readonly DungeonView[];
  readonly dungeons: readonly DungeonView[];
  readonly activeRun: { readonly dungeonId: string; readonly sessionId: string } | null;
}

const weekKeyOf = (day: CivilDate) => `week:${weekStart(day)}`;

function targetText(ctx: ServiceContext, def: DungeonDef, target: DungeonTarget, unit: MassUnit): string {
  const t = ctx.config.dungeonTexts.target;
  const load = target.loadG === null ? '' : formatLoad(target.loadG, unit);
  switch (def.test.kind) {
    case 'maxReps':
      return fill(t.maxReps, { reps: target.reps ?? 0 });
    case 'hold':
      return fill(t.hold, { seconds: target.seconds ?? 0 });
    case 'density':
      return fill(t.density, { sets: target.sets ?? 0, minutes: target.maxMinutes ?? 0 });
    case 'loadSet':
      return fill(t.loadSet, { load, reps: target.reps ?? 0, multiple: formatDecimal(frac(BigInt(def.test.bodyweightMultipleCenti), 100n), 2) });
    case 'boss': {
      const record = formatIndex({ num: BigInt(target.recordIndexG!.num), den: BigInt(target.recordIndexG!.den) }, unit);
      return fill(t.boss, { record: `indice ${record}`, load, reps: target.reps ?? 0 });
    }
  }
}

interface Context {
  readonly facts: ProfileFacts;
  readonly day: CivilDate;
  readonly level: number;
  readonly tier: Tier | null;
  readonly bodyweightG: number | null;
}

async function dungeonContext(q: Q, ctx: ServiceContext, profileId: string): Promise<Context & { trial: ReturnType<typeof computeScoreState>['rank']['trial'] }> {
  const facts = await loadProfileFacts(q, profileId);
  const day = today(ctx);
  const state = computeScoreState(scoreInputOf(facts, day), ctx.config.bareme, ctx.config.rustRules);
  const progression = await loadProgression(q, ctx, facts, day);
  return {
    facts,
    day,
    level: progression.level.level,
    tier: state.position?.tier ?? null,
    bodyweightG: await bodyweightOn(q, profileId, day),
    trial: state.rank.trial,
  };
}

function availability(ctx: ServiceContext, c: Context, def: DungeonDef) {
  const records = computeRecords(c.facts.sessions.filter((s) => s.status === 'finished'), c.facts.exercises, recordRules(ctx));
  const bestIndexG = Object.fromEntries(
    Object.values(records.primary)
      .filter((r) => r.metric === 'index')
      .map((r) => [r.exerciseId, { num: r.value.num, den: r.value.den, loadG: r.loadG, reps: r.reps }]),
  );
  const bestLoadG = Object.fromEntries(Object.entries(records.bestLoad).map(([id, r]) => [id, r.loadG]));
  return dungeonAvailability(
    def,
    {
      level: c.level,
      tier: c.tier,
      equipment: new Set(c.facts.equipment as Equipment[]),
      bodyweightG: c.bodyweightG as Grams | null,
      bestLoadG,
      bestIndexG,
    },
    c.facts.exercises,
    { ...ctx.config.loadCapRules, maxRankedReps: ctx.config.questRules.maxRankedReps },
  );
}

function lockTexts(ctx: ServiceContext, def: DungeonDef, reasons: readonly string[]): string[] {
  const t = ctx.config.dungeonTexts.lock;
  return reasons.map((r) => fill(t[r as keyof typeof t], { level: def.minLevel, tier: def.tier }));
}

export async function listDungeons(ctx: ServiceContext, profileId: string): Promise<DungeonsOverview> {
  const c = await dungeonContext(ctx.db, ctx, profileId);
  const runs = await ctx.db.select().from(dungeonRun).where(eq(dungeonRun.profileId, profileId)).orderBy(desc(dungeonRun.startedAtUtc));
  const sessions = new Map(c.facts.sessions.map((s) => [s.id as string, s.civilDate as string]));
  const unit = c.facts.profile.unit;
  const views = ctx.config.dungeons.map((def): DungeonView => {
    const a = availability(ctx, c, def);
    const mine = runs.filter((r) => r.dungeonId === def.id);
    const last = mine[0];
    return {
      id: def.id,
      name: def.name,
      lore: def.lore,
      category: def.category,
      categoryLabel: ctx.config.lore.stats[def.category].name,
      tier: def.tier,
      minLevel: def.minLevel,
      boss: def.test.kind === 'boss',
      available: a.status === 'available',
      locks: lockTexts(ctx, def, a.reasons),
      targetText: a.target === null ? null : targetText(ctx, def, a.target, unit),
      clearedThisWeek: mine.some((r) => r.status === 'cleared' && r.weekKey === weekKeyOf(c.day)),
      cleared: mine.some((r) => r.status === 'cleared'),
      lastRun: last === undefined ? null : { status: last.status, civilDate: sessions.get(last.sessionId) ?? c.day, measured: last.measured },
    };
  });
  const active = runs.find((r) => r.status === 'inProgress');
  const trial = c.trial;
  const axisLabel = (id: string) => ctx.config.bareme.axes.find((a) => a.id === id)?.label ?? id;
  return {
    exam:
      trial === null
        ? null
        : {
            title: ctx.config.dungeonTexts.exam,
            body: fill(ctx.config.dungeonTexts.examBody, { tier: trial.target, axes: trial.triggeringAxes.map(axisLabel).join(', ') }),
            target: trial.target,
            threshold: trial.threshold,
            failedAttempts: trial.failedAttempts,
            openedOn: trial.openedOn,
          },
    bosses: views.filter((v) => v.boss),
    dungeons: views.filter((v) => !v.boss),
    activeRun: active === undefined ? null : { dungeonId: active.dungeonId, sessionId: active.sessionId },
  };
}

/** Entre dans une faille : une séance dédiée démarre, la cible est figée. */
export async function enterDungeon(ctx: ServiceContext, profileId: string, dungeonId: string): Promise<string> {
  const def = ctx.config.dungeons.find((d) => d.id === dungeonId);
  if (def === undefined) throw new ServiceError('notFound', 'Faille introuvable');
  return ctx.db.transaction(async (tx) => {
    const active = await tx.select({ id: session.id }).from(session).where(and(eq(session.profileId, profileId), eq(session.status, 'inProgress')));
    if (active[0] !== undefined) throw new ServiceError('invalidInput', 'Termine ou abandonne d’abord la séance en cours.');
    const c = await dungeonContext(tx, ctx, profileId);
    const a = availability(ctx, c, def);
    if (a.status === 'locked') throw new ServiceError('invalidInput', 'Faille verrouillée.', lockTexts(ctx, def, a.reasons));
    const now = ctx.clock.now();
    const sessionId = ctx.newId();
    await tx.insert(session).values({
      id: sessionId,
      profileId,
      startedAtUtc: now,
      finishedAtUtc: null,
      civilDate: c.day,
      timeZone: ctx.clock.timeZone(),
      bodyweightG: c.bodyweightG,
      status: 'inProgress',
      origin: 'live',
      feeling: null,
      note: null,
      currentExerciseId: a.target!.exerciseId,
      finishKey: null,
      updatedAtUtc: now,
    });
    await tx.insert(dungeonRun).values({
      id: ctx.newId(),
      profileId,
      dungeonId,
      sessionId,
      status: 'inProgress',
      target: a.target as unknown as Record<string, unknown>,
      measured: null,
      weekKey: weekKeyOf(c.day),
      startedAtUtc: now,
      finishedAtUtc: null,
    });
    return sessionId;
  });
}

export interface SessionDungeon {
  readonly dungeonId: string;
  readonly name: string;
  readonly lore: string;
  readonly boss: boolean;
  readonly targetText: string;
  readonly status: RunRow['status'];
  readonly measured: number | null;
  readonly resultText: string | null;
  readonly xp: number;
}

/** La faille liée à une séance, pour le tracker et le bilan. */
export async function sessionDungeon(ctx: ServiceContext, sessionId: string, q: Q = ctx.db): Promise<SessionDungeon | null> {
  const rows = await q.select().from(dungeonRun).where(eq(dungeonRun.sessionId, sessionId));
  const run = rows[0];
  if (run === undefined) return null;
  const def = ctx.config.dungeons.find((d) => d.id === run.dungeonId)!;
  const facts = await loadProfileFacts(q, run.profileId);
  const target = run.target as unknown as DungeonTarget;
  const boss = def.test.kind === 'boss';
  const r = ctx.config.dungeonTexts.result;
  let resultText: string | null = null;
  if (run.status === 'cleared') resultText = boss ? r.bossCleared : r.cleared;
  if (run.status === 'failed') {
    resultText = boss
      ? fill(r.bossFailed, { record: `indice ${formatIndex({ num: BigInt(target.recordIndexG!.num), den: BigInt(target.recordIndexG!.den) }, facts.profile.unit)}` })
      : r.failed;
  }
  // XP : la première fois que cette faille est franchie dans la semaine.
  const firstThisWeek = await q
    .select({ id: dungeonRun.id })
    .from(dungeonRun)
    .where(and(eq(dungeonRun.profileId, run.profileId), eq(dungeonRun.dungeonId, run.dungeonId), eq(dungeonRun.weekKey, run.weekKey), eq(dungeonRun.status, 'cleared')))
    .orderBy(dungeonRun.finishedAtUtc)
    .limit(1);
  return {
    dungeonId: def.id,
    name: def.name,
    lore: def.lore,
    boss,
    targetText: targetText(ctx, def, target, facts.profile.unit),
    status: run.status,
    measured: run.measured,
    resultText,
    xp: run.status === 'cleared' && firstThisWeek[0]?.id === run.id ? ctx.config.balance.dungeons.xpPerClear : 0,
  };
}

/** Évalue la faille d'une séance qui se termine (dans la transaction de fin de séance). */
export async function finalizeDungeonRun(q: Q, ctx: ServiceContext, sessionId: string): Promise<void> {
  const rows = await q.select().from(dungeonRun).where(and(eq(dungeonRun.sessionId, sessionId), eq(dungeonRun.status, 'inProgress')));
  const run = rows[0];
  if (run === undefined) return;
  const def = ctx.config.dungeons.find((d) => d.id === run.dungeonId)!;
  const facts = await loadProfileFacts(q, run.profileId);
  const s = facts.sessions.find((x) => x.id === sessionId)!;
  const result = evaluateDungeon(def, run.target as unknown as DungeonTarget, s, {
    repsDivisor: ctx.config.questRules.repsDivisor,
    maxRankedReps: ctx.config.questRules.maxRankedReps,
  });
  await q
    .update(dungeonRun)
    .set({ status: result.cleared ? 'cleared' : 'failed', measured: result.measured, finishedAtUtc: s.finishedAtUtc ?? ctx.clock.now() })
    .where(eq(dungeonRun.id, run.id));
}
