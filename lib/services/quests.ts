/**
 * Directives du jour et objectifs de la semaine, branchés sur la base.
 *
 * - Générées au premier lancement de la journée (et de la semaine), par le moteur, sans modèle de langage.
 * - Validées automatiquement quand le journal les remplit, ou manuellement (identifié comme tel).
 * - Une clé (profil, période, emplacement) : un seul gain par emplacement, remplacement compris.
 * - Veille : tout est gelé. Zone rouge (mode dur) : une directive de plus, sans XP.
 */
import { and, eq, gte, inArray, isNull } from 'drizzle-orm';
import {
  addDays,
  completeQuest,
  computeScoreState,
  generateDailyPlan,
  generatePortalQuest,
  generateWeeklyQuests,
  portalOpens,
  isCompleted,
  nextMidnightUtc,
  planningOn,
  questProgress,
  replaceDailyQuest,
  totalXp,
  weekStart,
  xpAwardsFrom,
  type CivilDate,
  type DailyContext,
  type DailySlot,
  type Equipment,
  type ExerciseId,
  type GeneratedQuest,
  type ProfileId,
  type QuestCompletion,
  type QuestSlot,
  type TimeZone,
} from '../engine';
import { quest, questCompletion, restPeriod } from '../db/schema';
import { recomputeDerived } from './derived';
import { syncTitles } from './titles';
import { ServiceError, today, type Q, type ServiceContext } from './context';
import { loadProfileFacts, scoreInputOf, type ProfileFacts } from './facts';
import { loadDungeonAwards, loadLedger, progressionOf, statsOf, type Progression } from './progression';

type QuestRow = typeof quest.$inferSelect;

const SLOT_LABELS: Record<QuestSlot, string> = {
  main: 'Principale',
  secondary: 'Secondaire',
  optional: 'Optionnelle',
  weekly1: 'Semaine',
  weekly2: 'Semaine',
  penalty: 'Zone rouge',
  portal: 'Brèche',
};

const weekKey = (day: CivilDate) => `week:${weekStart(day)}`;
const asQuest = (row: QuestRow) => row.payload as unknown as GeneratedQuest;

function toRow(q: GeneratedQuest, now: number): typeof quest.$inferInsert {
  return {
    id: q.id,
    profileId: q.profileId,
    questKey: q.key,
    periodKey: q.periodKey,
    civilDate: q.civilDate,
    slot: q.slot,
    templateId: q.templateId,
    status: 'active',
    generatedAtUtc: now,
    payload: q as unknown as Record<string, unknown>,
  };
}

async function activeRows(q: Q, profileId: string, periodKeys: readonly string[]): Promise<QuestRow[]> {
  return q
    .select()
    .from(quest)
    .where(and(eq(quest.profileId, profileId), eq(quest.status, 'active'), inArray(quest.periodKey, [...periodKeys])));
}

/** Directives du jour proprement dites : la brèche vit à part (24 h, hors génération quotidienne). */
async function dayRows(q: Q, profileId: string, day: CivilDate): Promise<QuestRow[]> {
  return (await activeRows(q, profileId, [day])).filter((r) => r.slot !== 'portal');
}

interface Snapshot {
  readonly day: CivilDate;
  readonly facts: ProfileFacts;
  readonly ledger: readonly QuestCompletion[];
  readonly progression: Progression;
}

async function snapshot(q: Q, ctx: ServiceContext, profileId: string): Promise<Snapshot> {
  const day = today(ctx);
  const facts = await loadProfileFacts(q, profileId);
  const ledger = await loadLedger(q, profileId);
  return { day, facts, ledger, progression: progressionOf(ctx, facts, ledger, day, await loadDungeonAwards(q, ctx, profileId)) };
}

/** Contexte du générateur, construit depuis les données sources. */
async function dailyContext(q: Q, ctx: ServiceContext, snap: Snapshot): Promise<DailyContext> {
  const { day, facts, progression } = snap;
  const state = computeScoreState(scoreInputOf(facts, day), ctx.config.bareme, ctx.config.rustRules);
  const recentRows = await q
    .select({ date: quest.civilDate, templateId: quest.templateId })
    .from(quest)
    .where(and(eq(quest.profileId, facts.profile.id), gte(quest.civilDate, addDays(day, -ctx.config.questRules.avoidRepeatDays))));
  return {
    profileId: facts.profile.id as ProfileId,
    date: day,
    now: ctx.clock.now(),
    timeZone: ctx.clock.timeZone(),
    unit: facts.profile.unit,
    level: progression.level.level,
    plannedWeekdays: planningOn(facts.planning, day),
    todayPlan: null,
    program: facts.tracked as ExerciseId[],
    equipment: new Set(facts.equipment as Equipment[]),
    exercises: facts.exercises,
    sessions: facts.sessions,
    stats: statsOf(ctx, facts, state, day, progression),
    recent: recentRows.map((r) => ({ date: r.date as CivilDate, templateId: r.templateId })),
    shownToday: {},
    kept: {},
    rerolls: {},
    restMode: progression.restToday,
    penaltyActive: progression.penalty.active,
  };
}

/** Génère les directives du jour et de la semaine si elles n'existent pas encore. */
async function ensureGenerated(q: Q, ctx: ServiceContext, snap: Snapshot): Promise<void> {
  const { day, facts, progression } = snap;
  if (progression.restToday) return;
  const profileId = facts.profile.id;
  const now = ctx.clock.now();
  const [daily, weekly] = await Promise.all([dayRows(q, profileId, day), activeRows(q, profileId, [weekKey(day)])]);
  if (daily.length === 0) {
    const plan = generateDailyPlan(await dailyContext(q, ctx, snap), ctx.config.questCatalog, ctx.config.questRules);
    for (const g of plan.quests) await q.insert(quest).values(toRow(g, now));
  }
  if (weekly.length === 0) {
    const previous = await q
      .select({ templateId: quest.templateId })
      .from(quest)
      .where(and(eq(quest.profileId, profileId), eq(quest.periodKey, weekKey(addDays(day, -7)))));
    const quests = generateWeeklyQuests(
      {
        profileId: profileId as ProfileId,
        date: day,
        timeZone: ctx.clock.timeZone(),
        level: progression.level.level,
        plannedWeekdays: planningOn(facts.planning, day),
        restDays: progression.restDays,
        program: facts.tracked as ExerciseId[],
        equipment: new Set(facts.equipment as Equipment[]),
        exercises: facts.exercises,
        recentTemplateIds: previous.map((p) => p.templateId),
      },
      ctx.config.questCatalog,
      ctx.config.questRules,
    );
    for (const g of quests) await q.insert(quest).values(toRow(g, now));
  }
}

async function insertCompletion(q: Q, c: QuestCompletion, profileId: string): Promise<void> {
  await q
    .insert(questCompletion)
    .values({
      questKey: c.key,
      profileId,
      questId: c.questId,
      templateId: c.templateId,
      slot: c.slot,
      periodKey: c.periodKey,
      civilDate: c.civilDate,
      completedAtUtc: c.completedAtUtc,
      validation: c.validation,
      rewardXp: c.rewardXp,
    })
    .onConflictDoNothing();
}

function progressFacts(ctx: ServiceContext, snap: Snapshot) {
  return {
    sessions: snap.facts.sessions,
    exercises: snap.facts.exercises,
    timeZone: ctx.clock.timeZone(),
    mainCompletedDays: snap.progression.mainDays,
    repsDivisor: ctx.config.questRules.repsDivisor,
    maxRankedReps: ctx.config.questRules.maxRankedReps,
  };
}

/**
 * Valide les directives que le journal remplit (aujourd'hui et cette semaine).
 * Renvoie les validations créées. Idempotent.
 */
export async function syncQuests(q: Q, ctx: ServiceContext, profileId: string): Promise<QuestCompletion[]> {
  let snap = await snapshot(q, ctx, profileId);
  const created: QuestCompletion[] = [];
  // Deux passes : une directive principale validée peut remplir l'objectif hebdomadaire « Constance ».
  for (let pass = 0; pass < 2; pass++) {
    const rows = await activeRows(q, profileId, [snap.day, weekKey(snap.day)]);
    let ledger = [...snap.ledger];
    let changed = false;
    for (const row of rows) {
      const g = asQuest(row);
      if (g.verification !== 'log' || isCompleted(ledger, g)) continue;
      if (!questProgress(g, progressFacts(ctx, snap)).done) continue;
      const result = completeQuest(ledger, g, ctx.clock.now(), 'log');
      if (!result.created) continue;
      await insertCompletion(q, result.completion, profileId);
      ledger = [...result.ledger];
      created.push(result.completion);
      changed = true;
    }
    if (!changed) break;
    snap = await snapshot(q, ctx, profileId);
  }
  return created;
}

/* ───────────────────────────── Brèches ───────────────────────────── */

/**
 * À l'ouverture de l'application : une chance sur vingt qu'une brèche s'ouvre (un tirage par jour).
 * Défi bonus déclaratif, valable 24 h, XP double hors plafond quotidien. Rien pendant la Veille.
 */
export async function openPortal(q: Q, ctx: ServiceContext, profileId: string): Promise<boolean> {
  const snap = await snapshot(q, ctx, profileId);
  if (snap.progression.restToday) return false;
  // Pas de brèche le jour de création du profil : la première journée reste calme.
  if (snap.facts.profile.createdOn === snap.day) return false;
  const existing = await q
    .select({ id: quest.id })
    .from(quest)
    .where(and(eq(quest.profileId, profileId), eq(quest.periodKey, snap.day), eq(quest.slot, 'portal')));
  if (existing[0] !== undefined) return false;
  if (!portalOpens(profileId, snap.day, ctx.config.portalRules.chanceOneIn)) return false;
  const todayTemplates = (await dayRows(q, profileId, snap.day)).map((r) => r.templateId);
  const portal = generatePortalQuest(
    await dailyContext(q, ctx, snap),
    ctx.config.questCatalog,
    ctx.config.questRules,
    ctx.config.portalRules,
    ctx.clock.now(),
    new Set(todayTemplates),
  );
  if (portal === null) return false;
  await q.insert(quest).values(toRow(portal, ctx.clock.now()));
  return true;
}

/** Brèches encore ouvertes (24 h, même si minuit est passé). */
async function openPortals(q: Q, ctx: ServiceContext, profileId: string, day: CivilDate): Promise<QuestRow[]> {
  const rows = await activeRows(q, profileId, [day, addDays(day, -1)]);
  return rows.filter((r) => r.slot === 'portal' && asQuest(r).deadlineUtc > ctx.clock.now());
}

/* ───────────────────────────── Vue « Directives du jour » ───────────────────────────── */

export interface QuestCard {
  readonly id: string;
  readonly slot: QuestSlot;
  readonly slotLabel: string;
  readonly title: string;
  readonly conditionText: string;
  readonly reason: string;
  readonly type: GeneratedQuest['type'];
  readonly verification: GeneratedQuest['verification'];
  readonly current: number;
  readonly target: number;
  readonly rewardXp: number;
  readonly deadlineUtc: number;
  readonly minutes: number;
  readonly completed: { readonly atUtc: number; readonly validation: 'log' | 'manual' } | null;
  readonly canReplace: boolean;
  readonly canValidate: boolean;
}

export interface TodayView {
  readonly date: string;
  readonly frozen: boolean;
  readonly deadlineUtc: number;
  readonly daily: readonly QuestCard[];
  readonly penalty: QuestCard | null;
  readonly portal: QuestCard | null;
  readonly weekly: readonly QuestCard[];
  readonly xpToday: number;
  readonly xpCap: number;
  readonly level: Progression['level'];
  readonly streak: { readonly current: number; readonly best: number };
  readonly penaltyZone: boolean;
  readonly penaltyMode: 'hard' | 'soft';
}

function card(ctx: ServiceContext, snap: Snapshot, row: QuestRow, ledger: readonly QuestCompletion[]): QuestCard {
  const g = asQuest(row);
  const done = ledger.find((c) => c.key === g.key);
  const progress = questProgress(g, progressFacts(ctx, snap));
  const open = done === undefined && ctx.clock.now() < g.deadlineUtc;
  return {
    id: g.id,
    slot: g.slot,
    slotLabel: SLOT_LABELS[g.slot],
    title: g.title,
    conditionText: g.conditionText,
    reason: g.reason,
    type: g.type,
    verification: g.verification,
    current: done === undefined ? progress.current : progress.target,
    target: progress.target,
    rewardXp: g.rewardXp,
    deadlineUtc: g.deadlineUtc,
    minutes: g.minutes,
    completed: done === undefined ? null : { atUtc: done.completedAtUtc, validation: done.validation },
    canReplace: open && (g.slot === 'main' || g.slot === 'secondary' || g.slot === 'optional'),
    canValidate: open,
  };
}

const ORDER: readonly QuestSlot[] = ['portal', 'main', 'secondary', 'optional', 'penalty', 'weekly1', 'weekly2'];

/** Directives du jour : générées au premier lancement, puis synchronisées avec le journal. */
export async function getToday(ctx: ServiceContext, profileId: string): Promise<TodayView> {
  await ctx.db.transaction(async (tx) => {
    await ensureGenerated(tx, ctx, await snapshot(tx, ctx, profileId));
    await syncQuests(tx, ctx, profileId);
  });
  const snap = await snapshot(ctx.db, ctx, profileId);
  const rows = snap.progression.restToday
    ? []
    : [
        ...(await activeRows(ctx.db, profileId, [snap.day, weekKey(snap.day)])).filter((r) => r.slot !== 'portal'),
        ...(await openPortals(ctx.db, ctx, profileId, snap.day)),
      ];
  const cards = rows.map((r) => card(ctx, snap, r, snap.ledger)).sort((a, b) => ORDER.indexOf(a.slot) - ORDER.indexOf(b.slot));
  const latestMode = [...snap.facts.modes].sort((a, b) => (a.since < b.since ? -1 : 1)).at(-1)?.mode ?? 'soft';
  return {
    date: snap.day,
    frozen: snap.progression.restToday,
    deadlineUtc: nextMidnightUtc(ctx.clock.now(), ctx.clock.timeZone() as TimeZone),
    daily: cards.filter((c) => c.slot === 'main' || c.slot === 'secondary' || c.slot === 'optional'),
    penalty: cards.find((c) => c.slot === 'penalty') ?? null,
    portal: cards.find((c) => c.slot === 'portal') ?? null,
    weekly: cards.filter((c) => c.slot === 'weekly1' || c.slot === 'weekly2'),
    xpToday: snap.progression.xpToday,
    xpCap: ctx.config.balance.quests.dailyXpCap,
    level: snap.progression.level,
    streak: { current: snap.progression.streak.current, best: snap.progression.streak.best },
    penaltyZone: snap.progression.penalty.active,
    penaltyMode: latestMode,
  };
}

async function activeById(q: Q, profileId: string, questId: string): Promise<QuestRow> {
  const rows = await q.select().from(quest).where(and(eq(quest.id, questId), eq(quest.profileId, profileId), eq(quest.status, 'active')));
  if (rows[0] === undefined) throw new ServiceError('notFound', 'Directive introuvable');
  return rows[0];
}

/** Validation manuelle, horodatée et identifiée comme telle. Idempotente. */
export async function validateQuest(ctx: ServiceContext, profileId: string, questId: string): Promise<boolean> {
  return ctx.db.transaction(async (tx) => {
    const row = await activeById(tx, profileId, questId);
    const g = asQuest(row);
    const ledger = await loadLedger(tx, profileId);
    if (isCompleted(ledger, g)) return false;
    if (ctx.clock.now() >= g.deadlineUtc) throw new ServiceError('invalidInput', 'Échéance dépassée : cette directive est close.');
    const result = completeQuest(ledger, g, ctx.clock.now(), 'manual');
    await insertCompletion(tx, result.completion, profileId);
    await syncQuests(tx, ctx, profileId);
    await syncTitles(tx, ctx, profileId);
    return true;
  });
}

/** Remplacement gratuit d'une directive non accomplie, par une autre du même emplacement. */
export async function replaceQuest(ctx: ServiceContext, profileId: string, questId: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const row = await activeById(tx, profileId, questId);
    const current = asQuest(row);
    const snap = await snapshot(tx, ctx, profileId);
    const slot = current.slot as DailySlot;
    if (!['main', 'secondary', 'optional'].includes(current.slot) || current.civilDate !== snap.day) {
      throw new ServiceError('invalidInput', 'Seule une directive du jour peut être remplacée.');
    }
    if (isCompleted(snap.ledger, current)) throw new ServiceError('invalidInput', 'Directive accomplie : elle reste acquise.');
    const todayRows = await dayRows(tx, profileId, snap.day);
    const replaced = await tx
      .select({ templateId: quest.templateId })
      .from(quest)
      .where(and(eq(quest.profileId, profileId), eq(quest.periodKey, snap.day), eq(quest.slot, current.slot), eq(quest.status, 'replaced')));
    const base = await dailyContext(tx, ctx, snap);
    const plan = { date: snap.day, dayType: 'planned' as const, frozen: false, quests: todayRows.map(asQuest), totalMinutes: 0 };
    const next = replaceDailyQuest(
      { ...base, shownToday: { [slot]: replaced.map((r) => r.templateId) } },
      plan,
      slot,
      new Set(snap.ledger.map((c) => c.key)),
      ctx.config.questCatalog,
      ctx.config.questRules,
    )!;
    const fresh = next.quests.find((q) => q.slot === slot);
    if (fresh === undefined) throw new ServiceError('invalidInput', 'Aucune autre directive possible aujourd’hui.');
    await tx.update(quest).set({ status: 'replaced' }).where(eq(quest.id, row.id));
    await tx.insert(quest).values(toRow(fresh, ctx.clock.now()));
  });
}

/**
 * Après un changement de planning, de matériel ou de programme : les directives du jour non accomplies
 * sont régénérées ; celles déjà accomplies restent acquises, sans second gain.
 */
export async function regenerateToday(q: Q, ctx: ServiceContext, profileId: string): Promise<void> {
  const snap = await snapshot(q, ctx, profileId);
  const rows = await dayRows(q, profileId, snap.day);
  if (rows.length === 0 || snap.progression.restToday) return;
  const kept: Partial<Record<DailySlot | 'penalty', GeneratedQuest>> = {};
  for (const row of rows) {
    const g = asQuest(row);
    if (isCompleted(snap.ledger, g) || g.slot === 'penalty') kept[g.slot as DailySlot | 'penalty'] = g;
    else await q.update(quest).set({ status: 'replaced' }).where(eq(quest.id, row.id));
  }
  const base = await dailyContext(q, ctx, snap);
  const plan = generateDailyPlan({ ...base, kept }, ctx.config.questCatalog, ctx.config.questRules);
  const now = ctx.clock.now();
  for (const g of plan.quests) {
    if (Object.values(kept).some((k) => k?.id === g.id)) continue;
    // Nouvel identifiant : la directive précédente de cet emplacement est conservée dans l'historique.
    const fresh = { ...g, id: `${g.id}:${now}` };
    await q.insert(quest).values(toRow(fresh, now));
  }
}

/** XP et validations apportées pendant une séance (pour le bilan). */
export function sessionGains(
  ctx: ServiceContext,
  ledger: readonly QuestCompletion[],
  from: number,
  to: number,
): { readonly completions: readonly QuestCompletion[]; readonly xp: number } {
  const inside = ledger.filter((c) => c.completedAtUtc >= from && c.completedAtUtc <= to);
  const cap = ctx.config.balance.quests.dailyXpCap;
  const all = totalXp(xpAwardsFrom(ledger), cap);
  const without = totalXp(xpAwardsFrom(ledger.filter((c) => !inside.includes(c))), cap);
  return { completions: inside, xp: all - without };
}

/** Titre d'une directive validée, retrouvé dans l'historique des directives. */
export async function questTitles(q: Q, profileId: string, ids: readonly string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const rows = await q.select({ id: quest.id, payload: quest.payload }).from(quest).where(and(eq(quest.profileId, profileId), inArray(quest.id, [...ids])));
  return new Map(rows.map((r) => [r.id, String((r.payload as { title?: string }).title ?? r.id)]));
}

/**
 * Mode Veille : gèle tout (directives, série, zone rouge, rouille), sans justification.
 * L'activer ouvre une période dès aujourd'hui ; la désactiver la ferme hier (ou l'annule si elle date du jour).
 */
export async function setRestMode(ctx: ServiceContext, profileId: string, on: boolean): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const day = today(ctx);
    const open = await tx.select().from(restPeriod).where(and(eq(restPeriod.profileId, profileId), isNull(restPeriod.toDate)));
    if (on) {
      if (open.length === 0) await tx.insert(restPeriod).values({ id: ctx.newId(), profileId, fromDate: day, toDate: null });
    } else {
      for (const p of open) {
        if (p.fromDate >= day) await tx.delete(restPeriod).where(eq(restPeriod.id, p.id));
        else await tx.update(restPeriod).set({ toDate: addDays(day, -1) }).where(eq(restPeriod.id, p.id));
      }
    }
    await recomputeDerived(tx, ctx, profileId);
  });
}
