/**
 * Messages de la Vigie : événements de rang et marques battues, recalculés depuis les sources.
 * Seuls les événements jamais vus sont proposés ; une animation vue n'est jamais rejouée.
 * Pendant une séance en cours, rien ne s'affiche : les marques n'apparaissent qu'à la fin de la séance.
 */
import { and, eq, inArray } from 'drizzle-orm';
import {
  civilDateOf,
  computeRecords,
  computeScoreState,
  fill,
  levelFromXp,
  totalXp,
  xpAwardsFrom,
  formatDecimal,
  formatLoad,
  frac,
  type CivilDate,
  type Grams,
  type RankEvent,
  type Tier,
  type UtcMs,
} from '../engine';
import { dungeonRun, quest, seenEvent, unlockedTitle } from '../db/schema';
import { today, type Q, type ServiceContext } from './context';
import { recordRules } from './derived';
import { formatIndex } from './explain';
import { loadProfileFacts, scoreInputOf } from './facts';
import { loadDungeonAwards, loadLedger, progressionOf } from './progression';

export type MessageKind = 'seal' | 'trial' | 'record' | 'info' | 'level' | 'penalty' | 'boss' | 'dungeon' | 'title' | 'portal';

export interface SystemMessage {
  readonly id: string;
  readonly kind: MessageKind;
  /** Passage de rang, marque battue : animation plein écran. Le reste : panneau central. */
  readonly fullscreen: boolean;
  readonly title: string;
  readonly body: string;
  readonly tier: Tier | null;
  readonly on: string;
}

export interface PendingMessages {
  readonly messages: readonly SystemMessage[];
  /** Événements trop anciens ou trop nombreux : consignés sans être rejoués. */
  readonly skippedIds: readonly string[];
  readonly skippedText: string | null;
}

/** Au plus ce nombre de messages d'affilée ; au-delà, les plus anciens sont consignés sans animation. */
const MAX_REPLAY = 3;

function systemText(ctx: ServiceContext, key: string): { title: string; body: string } {
  const entry = ctx.config.lore.system[key];
  return typeof entry === 'object' ? entry : { title: key, body: '' };
}

function rankMessage(ctx: ServiceContext, e: RankEvent, axisLabels: ReadonlyMap<string, string>): SystemMessage | null {
  const t = (key: string, params: Record<string, string | number>) => {
    const s = systemText(ctx, key);
    return { title: fill(s.title, params), body: fill(s.body, params) };
  };
  switch (e.type) {
    case 'sealGranted': {
      const text = t(e.partial ? 'sealPartial' : 'sealGranted', { tier: e.seal.tier });
      return { id: e.id, kind: 'seal', fullscreen: true, tier: e.seal.tier, on: e.on, ...text };
    }
    case 'trialOpened':
      return {
        id: e.id,
        kind: 'trial',
        fullscreen: false,
        tier: e.target,
        on: e.on,
        ...t('trialOpened', { tier: e.target, axes: e.triggeringAxes.map((a) => axisLabels.get(a) ?? a).join(', ') }),
      };
    case 'trialAttempt':
      return { id: e.id, kind: 'trial', fullscreen: false, tier: null, on: e.on, ...t('trialAttempt', { points: e.substitutedGlobal, threshold: e.threshold }) };
    case 'trialRetargeted':
      return { id: e.id, kind: 'trial', fullscreen: false, tier: e.to, on: e.on, ...t('trialRetargeted', { from: e.from, to: e.to }) };
    case 'trialClosed':
      return { id: e.id, kind: 'info', fullscreen: false, tier: null, on: e.on, ...t('trialClosed', {}) };
  }
}

async function seenIds(q: Q, profileId: string): Promise<Set<string>> {
  const rows = await q.select({ id: seenEvent.eventId }).from(seenEvent).where(eq(seenEvent.profileId, profileId));
  return new Set(rows.map((r) => r.id));
}

/** Tous les messages possibles, dans l'ordre chronologique (vus ou non). */
export async function allMessages(ctx: ServiceContext, profileId: string, q: Q = ctx.db): Promise<SystemMessage[]> {
  const facts = await loadProfileFacts(q, profileId);
  const day = today(ctx) as CivilDate;
  const finished = facts.sessions.filter((s) => s.status === 'finished');
  const state = computeScoreState(scoreInputOf(facts, day), ctx.config.bareme, ctx.config.rustRules);
  const axisLabels = new Map(ctx.config.bareme.axes.map((a) => [a.id as string, a.label]));
  const rank = state.events.map((e) => rankMessage(ctx, e, axisLabels)).filter((m): m is SystemMessage => m !== null);

  const records = computeRecords(finished, facts.exercises, recordRules(ctx));
  const unit = facts.profile.unit;
  const sets = new Map(finished.flatMap((s) => s.sets).map((x) => [x.id as string, x]));
  const recordMessages: SystemMessage[] = records.events
    .filter((e) => e.previous !== null)
    .map((e) => {
      const set = sets.get(e.setId)!;
      const value =
        e.metric === 'index'
          ? `${formatLoad(set.loadG as Grams, unit)} × ${set.reps} (indice ${formatIndex(e.value, unit)})`
          : e.metric === 'reps'
            ? `${formatDecimal(frac(e.value.num, e.value.den), 0)} répétitions`
            : `${formatDecimal(frac(e.value.num, e.value.den), 0)} s`;
      const s = systemText(ctx, 'record');
      return {
        id: e.id,
        kind: 'record' as const,
        fullscreen: true,
        tier: null,
        on: e.civilDate,
        title: s.title,
        body: fill(s.body, { exercise: facts.exercises[e.exerciseId]?.name ?? e.exerciseId, value }),
      };
    });
  // Niveaux atteints, dans l'ordre des validations.
  const ledger = await loadLedger(q, profileId);
  const cap = ctx.config.balance.quests.dailyXpCap;
  const levelMessages: SystemMessage[] = [];
  let reached = 1;
  for (let i = 0; i < ledger.length; i++) {
    const level = levelFromXp(totalXp(xpAwardsFrom(ledger.slice(0, i + 1)), cap), ctx.config.levelCosts).level;
    for (let l = reached + 1; l <= level; l++) {
      const s = systemText(ctx, 'levelUp');
      levelMessages.push({ id: `level:${l}`, kind: 'level', fullscreen: false, tier: null, on: ledger[i]!.civilDate, title: fill(s.title, { level: l }), body: fill(s.body, { level: l }) });
    }
    reached = Math.max(reached, level);
  }
  // Failles et Gardiens franchis : le Gardien vaincu remplace l'annonce de la marque (une seule animation).
  const runs = await q.select().from(dungeonRun).where(and(eq(dungeonRun.profileId, profileId), eq(dungeonRun.status, 'cleared')));
  const dungeonMessages: SystemMessage[] = [];
  const bossSessions = new Set<string>();
  for (const run of runs) {
    const def = ctx.config.dungeons.find((d) => d.id === run.dungeonId);
    if (def === undefined) continue;
    const on = finished.find((s) => s.id === run.sessionId)?.civilDate ?? day;
    if (def.test.kind === 'boss') {
      bossSessions.add(run.sessionId);
      const s = systemText(ctx, 'boss');
      dungeonMessages.push({ id: `boss:${run.id}`, kind: 'boss', fullscreen: true, tier: null, on, title: s.title, body: fill(s.body, { name: def.name }) });
    } else {
      const s = systemText(ctx, 'dungeon');
      dungeonMessages.push({ id: `dungeon:${run.id}`, kind: 'dungeon', fullscreen: false, tier: null, on, title: fill(s.title, { name: def.name }), body: fill(s.body, { name: def.name }) });
    }
  }
  const recordsOutsideBoss = recordMessages.filter((m) => {
    const e = records.events.find((x) => x.id === m.id)!;
    return !bossSessions.has(e.sessionId);
  });

  // Titres débloqués et brèches ouvertes.
  const titles = await q.select().from(unlockedTitle).where(eq(unlockedTitle.profileId, profileId));
  const titleMessages: SystemMessage[] = titles.map((t) => {
    const s = systemText(ctx, 'titleUnlocked');
    const name = ctx.config.titles.find((x) => x.id === t.titleId)?.name ?? t.titleId;
    return { id: `title:${t.titleId}`, kind: 'title', fullscreen: false, tier: null, on: civilDateOf(t.unlockedAtUtc as UtcMs, ctx.clock.timeZone()), title: fill(s.title, { name }), body: fill(s.body, { name }) };
  });
  const portals = await q.select().from(quest).where(and(eq(quest.profileId, profileId), eq(quest.slot, 'portal')));
  const portalMessages: SystemMessage[] = portals.map((p) => {
    const s = systemText(ctx, 'portal');
    const payload = p.payload as { title?: string };
    return { id: `portal:${p.periodKey}`, kind: 'portal', fullscreen: false, tier: null, on: p.civilDate, title: s.title, body: fill(s.body, { challenge: payload.title ?? '' }) };
  });

  // Entrée en zone rouge : plein écran, constat sans morale.
  const progression = progressionOf(ctx, facts, ledger, day, await loadDungeonAwards(q, ctx, profileId));
  const penalty: SystemMessage[] = progression.penalty.active
    ? [{ id: `penalty:${day}`, kind: 'penalty', fullscreen: true, tier: null, on: day, ...systemText(ctx, 'penalty') }]
    : [];
  return [...recordsOutsideBoss, ...rank, ...levelMessages, ...dungeonMessages, ...titleMessages, ...portalMessages, ...penalty].sort((a, b) =>
    a.on < b.on ? -1 : a.on > b.on ? 1 : 0,
  );
}

export async function pendingMessages(ctx: ServiceContext, profileId: string): Promise<PendingMessages> {
  const [all, seen] = await Promise.all([allMessages(ctx, profileId), seenIds(ctx.db, profileId)]);
  const pending = all.filter((m) => !seen.has(m.id));
  // Trop de messages : on garde d'abord les pleins écrans (rang, Gardien, marque, zone rouge), puis les plus récents.
  const ranked = pending
    .map((m, i) => ({ m, i }))
    .sort((a, b) => Number(b.m.fullscreen) - Number(a.m.fullscreen) || b.i - a.i);
  const keep = new Set(ranked.slice(0, MAX_REPLAY).map((x) => x.m.id));
  const skipped = pending.filter((m) => !keep.has(m.id));
  return {
    messages: pending.filter((m) => keep.has(m.id)),
    skippedIds: skipped.map((m) => m.id),
    skippedText: skipped.length === 0 ? null : fill(String(ctx.config.lore.system.skipped ?? ''), { count: skipped.length }),
  };
}

/** Marque des événements comme vus (idempotent). */
export async function markSeen(ctx: ServiceContext, profileId: string, ids: readonly string[], q: Q = ctx.db): Promise<void> {
  if (ids.length === 0) return;
  const now = ctx.clock.now();
  const existing = await q
    .select({ id: seenEvent.eventId })
    .from(seenEvent)
    .where(and(eq(seenEvent.profileId, profileId), inArray(seenEvent.eventId, [...ids])));
  const known = new Set(existing.map((r) => r.id));
  const fresh = [...new Set(ids)].filter((id) => !known.has(id));
  for (let i = 0; i < fresh.length; i += 200) {
    await q.insert(seenEvent).values(fresh.slice(i, i + 200).map((eventId) => ({ profileId, eventId, seenAtUtc: now })));
  }
}
