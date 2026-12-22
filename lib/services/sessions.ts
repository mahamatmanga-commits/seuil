/**
 * Séances et séries : le tracker.
 *
 * - Sauvegarde immédiate de chaque série ; une seule séance en cours par profil, reprise au bon exercice.
 * - Une série porte un identifiant fourni par l'interface : un double clic ne la duplique pas.
 * - Terminer une séance est idempotent et transactionnel : statut, records et instantanés ensemble.
 * - Corriger ou supprimer une série rejoue tous les calculs concernés.
 */
import { and, asc, desc, eq, max, ne } from 'drizzle-orm';
import {
  civilDateOf,
  compareSessions,
  computeRecords,
  computeScoreState,
  formatDecimal,
  formatLoad,
  formatProgressNote,
  frac,
  levelsGained,
  totalXp,
  xpAwardsFrom,
  parseCivilDate,
  sessionRecap,
  type CivilDate,
  type Grams,
  type MassUnit,
  type RankEvent,
  type RecordEvent,
  type ScoreState,
  type SessionFacts,
  type SessionId,
} from '../engine';
import { session, workoutSet } from '../db/schema';
import { ServiceError, today, type Q, type ServiceContext } from './context';
import { recomputeDerived, recordRules } from './derived';
import { loadLedger } from './progression';
import { questTitles, sessionGains, syncQuests } from './quests';
import { finalizeDungeonRun, sessionDungeon, type SessionDungeon } from './dungeons';
import { syncTitles } from './titles';
import { explainGlobal, explainSetScore, explainText, formatIndex, nextStep, positionLabel } from './explain';
import {
  bodyweightOn,
  exerciseCatalog,
  getProfileRow,
  loadProfileFacts,
  scoreInputOf,
  type SessionRow,
  type SetRow,
} from './facts';

/* ───────────────────────────── Vues ───────────────────────────── */

export interface SetView {
  readonly id: string;
  readonly exerciseId: string;
  readonly position: number;
  readonly kind: 'working' | 'warmup';
  readonly loadG: number | null;
  readonly reps: number | null;
  readonly durationSec: number | null;
  readonly rpe: number | null;
  readonly note: string | null;
  readonly loggedAtUtc: number;
}

export interface SessionView {
  readonly id: string;
  readonly profileId: string;
  readonly civilDate: string;
  readonly status: 'inProgress' | 'finished';
  readonly origin: 'live' | 'backfill';
  readonly startedAtUtc: number;
  readonly finishedAtUtc: number | null;
  readonly bodyweightG: number | null;
  readonly feeling: number | null;
  readonly note: string | null;
  readonly currentExerciseId: string | null;
  readonly sets: readonly SetView[];
}

const toSetView = (r: SetRow): SetView => ({
  id: r.id,
  exerciseId: r.exerciseId,
  position: r.position,
  kind: r.kind,
  loadG: r.loadG,
  reps: r.reps,
  durationSec: r.durationSec,
  rpe: r.rpe,
  note: r.note,
  loggedAtUtc: r.loggedAtUtc,
});

const toSessionView = (r: SessionRow, sets: readonly SetRow[]): SessionView => ({
  id: r.id,
  profileId: r.profileId,
  civilDate: r.civilDate,
  status: r.status,
  origin: r.origin,
  startedAtUtc: r.startedAtUtc,
  finishedAtUtc: r.finishedAtUtc,
  bodyweightG: r.bodyweightG,
  feeling: r.feeling,
  note: r.note,
  currentExerciseId: r.currentExerciseId,
  sets: [...sets].sort((a, b) => a.position - b.position).map(toSetView),
});

async function sessionRow(q: Q, sessionId: string): Promise<SessionRow> {
  const rows = await q.select().from(session).where(eq(session.id, sessionId));
  if (rows[0] === undefined) throw new ServiceError('notFound', 'Séance introuvable');
  return rows[0];
}

async function setRow(q: Q, setId: string): Promise<SetRow> {
  const rows = await q.select().from(workoutSet).where(eq(workoutSet.id, setId));
  if (rows[0] === undefined) throw new ServiceError('notFound', 'Série introuvable');
  return rows[0];
}

async function setsOf(q: Q, sessionId: string): Promise<SetRow[]> {
  return q.select().from(workoutSet).where(eq(workoutSet.sessionId, sessionId)).orderBy(asc(workoutSet.position));
}

export async function getSession(ctx: ServiceContext, sessionId: string): Promise<SessionView> {
  const row = await sessionRow(ctx.db, sessionId);
  return toSessionView(row, await setsOf(ctx.db, sessionId));
}

export async function getActiveSession(ctx: ServiceContext, profileId: string): Promise<SessionView | null> {
  const rows = await ctx.db
    .select()
    .from(session)
    .where(and(eq(session.profileId, profileId), eq(session.status, 'inProgress')));
  const row = rows[0];
  return row === undefined ? null : toSessionView(row, await setsOf(ctx.db, row.id));
}

/* ───────────────────────────── Démarrer ───────────────────────────── */

export interface StartOptions {
  /** Séance passée saisie à la main (premier classement) : date civile, au plus aujourd'hui. */
  readonly date?: string;
}

/**
 * Démarre une séance, ou reprend celle qui est en cours. Le poids de corps connu à la date
 * de la séance est figé dans la séance.
 */
export async function startSession(ctx: ServiceContext, profileId: string, options: StartOptions = {}): Promise<SessionView> {
  const existing = await getActiveSession(ctx, profileId);
  if (existing !== null) return existing;
  await getProfileRow(ctx.db, profileId);
  const now = ctx.clock.now();
  const timeZone = ctx.clock.timeZone();
  const day = today(ctx);
  let civilDate: CivilDate = civilDateOf(now, timeZone);
  let origin: 'live' | 'backfill' = 'live';
  if (options.date !== undefined && options.date !== day) {
    const parsed = parseCivilDate(options.date);
    if (parsed === null || parsed > day) throw new ServiceError('invalidInput', 'Date de séance invalide (jamais dans le futur).');
    civilDate = parsed;
    origin = 'backfill';
  }
  const id = ctx.newId();
  await ctx.db.insert(session).values({
    id,
    profileId,
    startedAtUtc: now,
    finishedAtUtc: null,
    civilDate,
    timeZone,
    bodyweightG: await bodyweightOn(ctx.db, profileId, civilDate),
    status: 'inProgress',
    origin,
    feeling: null,
    note: null,
    currentExerciseId: null,
    finishKey: null,
    updatedAtUtc: now,
  });
  return getSession(ctx, id);
}

/* ───────────────────────────── Séries ───────────────────────────── */

export interface SetInput {
  /** Identifiant fourni par l'interface : la même série envoyée deux fois n'est enregistrée qu'une fois. */
  readonly id?: string;
  readonly exerciseId: string;
  readonly kind: 'working' | 'warmup';
  readonly loadG: number | null;
  readonly reps: number | null;
  readonly durationSec: number | null;
  readonly rpe: number | null;
  readonly note: string | null;
}

export type SetPatch = Partial<Omit<SetInput, 'id'>>;

function intOrNull(value: number | null, min: number, max: number, what: string): number | null {
  if (value === null) return null;
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new ServiceError('invalidInput', `${what} invalide.`);
  return value;
}

function checkSetValues(v: Omit<SetInput, 'id'>): Omit<SetInput, 'id'> {
  const loadG = intOrNull(v.loadG, 0, 1_000_000, 'Charge');
  const reps = intOrNull(v.reps, 0, 1000, 'Nombre de répétitions');
  const durationSec = intOrNull(v.durationSec, 0, 86_400, 'Durée');
  const rpe = intOrNull(v.rpe, 1, 10, 'Ressenti');
  if (reps === null && durationSec === null) throw new ServiceError('invalidInput', 'Indique des répétitions ou une durée.');
  const note = v.note === null || v.note.trim() === '' ? null : v.note.trim().slice(0, 500);
  if (v.kind !== 'working' && v.kind !== 'warmup') throw new ServiceError('invalidInput', 'Type de série invalide.');
  return { exerciseId: v.exerciseId, kind: v.kind, loadG, reps, durationSec, rpe, note };
}

async function checkExercise(q: Q, profileId: string, exerciseId: string): Promise<void> {
  const catalog = await exerciseCatalog(q, profileId);
  if (catalog[exerciseId] === undefined) throw new ServiceError('invalidInput', 'Exercice inconnu.');
}

/** Ajoute une série, sauvegardée immédiatement. Idempotent sur l'identifiant. */
export async function addSet(ctx: ServiceContext, sessionId: string, input: SetInput): Promise<SetView> {
  const values = checkSetValues(input);
  const now = ctx.clock.now();
  const id = input.id ?? ctx.newId();
  await ctx.db.transaction(async (tx) => {
    const s = await sessionRow(tx, sessionId);
    const already = await tx.select({ id: workoutSet.id }).from(workoutSet).where(eq(workoutSet.id, id));
    if (already[0] !== undefined) return;
    await checkExercise(tx, s.profileId, values.exerciseId);
    const last = await tx
      .select({ position: max(workoutSet.position) })
      .from(workoutSet)
      .where(eq(workoutSet.sessionId, sessionId));
    await tx.insert(workoutSet).values({
      id,
      sessionId,
      profileId: s.profileId,
      ...values,
      position: (last[0]?.position ?? 0) + 1,
      loggedAtUtc: now,
      updatedAtUtc: now,
    });
    await tx.update(session).set({ currentExerciseId: values.exerciseId, updatedAtUtc: now }).where(eq(session.id, sessionId));
    if (s.status === 'finished') await recomputeDerived(tx, ctx, s.profileId);
  });
  return toSetView(await setRow(ctx.db, id));
}

/** Corrige une série, y compris après validation ; rejoue les calculs si la séance est terminée. */
export async function updateSet(ctx: ServiceContext, setId: string, patch: SetPatch): Promise<SetView> {
  await ctx.db.transaction(async (tx) => {
    const current = await setRow(tx, setId);
    const values = checkSetValues({ ...toSetView(current), ...patch });
    if (values.exerciseId !== current.exerciseId) await checkExercise(tx, current.profileId, values.exerciseId);
    await tx.update(workoutSet).set({ ...values, updatedAtUtc: ctx.clock.now() }).where(eq(workoutSet.id, setId));
    const s = await sessionRow(tx, current.sessionId);
    if (s.status === 'finished') await recomputeDerived(tx, ctx, s.profileId);
  });
  return toSetView(await setRow(ctx.db, setId));
}

/** Supprime une série ; rejoue les calculs si la séance est terminée. */
export async function deleteSet(ctx: ServiceContext, setId: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const current = await setRow(tx, setId);
    await tx.delete(workoutSet).where(eq(workoutSet.id, setId));
    const s = await sessionRow(tx, current.sessionId);
    if (s.status === 'finished') await recomputeDerived(tx, ctx, s.profileId);
  });
}

export async function setCurrentExercise(ctx: ServiceContext, sessionId: string, exerciseId: string | null): Promise<void> {
  const s = await sessionRow(ctx.db, sessionId);
  if (exerciseId !== null) await checkExercise(ctx.db, s.profileId, exerciseId);
  await ctx.db.update(session).set({ currentExerciseId: exerciseId, updatedAtUtc: ctx.clock.now() }).where(eq(session.id, sessionId));
}

export async function updateSessionInfo(
  ctx: ServiceContext,
  sessionId: string,
  info: { readonly feeling?: number | null; readonly note?: string | null },
): Promise<SessionView> {
  await sessionRow(ctx.db, sessionId);
  const fields: Partial<typeof session.$inferInsert> = { updatedAtUtc: ctx.clock.now() };
  if (info.feeling !== undefined) fields.feeling = intOrNull(info.feeling, 1, 5, 'Ressenti');
  if (info.note !== undefined) fields.note = info.note === null || info.note.trim() === '' ? null : info.note.trim().slice(0, 1000);
  await ctx.db.update(session).set(fields).where(eq(session.id, sessionId));
  return getSession(ctx, sessionId);
}

/** Abandonne une séance en cours : elle et ses séries disparaissent. */
export async function discardSession(ctx: ServiceContext, sessionId: string): Promise<void> {
  const s = await sessionRow(ctx.db, sessionId);
  if (s.status !== 'inProgress') throw new ServiceError('sessionNotInProgress', 'Seule une séance en cours peut être abandonnée.');
  await ctx.db.delete(session).where(eq(session.id, sessionId));
}

/** Supprime une séance terminée ; rejoue les calculs. */
export async function deleteSession(ctx: ServiceContext, sessionId: string): Promise<void> {
  await ctx.db.transaction(async (tx) => {
    const s = await sessionRow(tx, sessionId);
    await tx.delete(session).where(eq(session.id, sessionId));
    await recomputeDerived(tx, ctx, s.profileId);
  });
}

/* ───────────────────────────── Dernière performance ───────────────────────────── */

export interface LastPerformance {
  readonly sessionId: string;
  readonly civilDate: string;
  readonly sets: readonly SetView[];
}

/** Séries de travail de la dernière autre séance contenant l'exercice. Toujours visible pendant la saisie. */
export async function lastPerformance(
  ctx: ServiceContext,
  profileId: string,
  exerciseId: string,
  excludeSessionId: string | null = null,
): Promise<LastPerformance | null> {
  const rows = await ctx.db
    .select({ set: workoutSet, session })
    .from(workoutSet)
    .innerJoin(session, eq(session.id, workoutSet.sessionId))
    .where(
      and(
        eq(workoutSet.profileId, profileId),
        eq(workoutSet.exerciseId, exerciseId),
        eq(workoutSet.kind, 'working'),
        excludeSessionId === null ? undefined : ne(workoutSet.sessionId, excludeSessionId),
      ),
    )
    .orderBy(desc(session.civilDate), desc(session.startedAtUtc), asc(workoutSet.position));
  const first = rows[0];
  if (first === undefined) return null;
  const sets = rows.filter((r) => r.session.id === first.session.id).map((r) => toSetView(r.set));
  return { sessionId: first.session.id, civilDate: first.session.civilDate, sets };
}

/* ───────────────────────────── Historique ───────────────────────────── */

export interface HistoryEntry {
  readonly id: string;
  readonly civilDate: string;
  readonly status: 'inProgress' | 'finished';
  readonly origin: 'live' | 'backfill';
  readonly durationMin: number | null;
  readonly workingSets: number;
  readonly exerciseIds: readonly string[];
  readonly bodyweightG: number | null;
}

export async function listSessions(ctx: ServiceContext, profileId: string): Promise<HistoryEntry[]> {
  const sessions = await ctx.db
    .select()
    .from(session)
    .where(eq(session.profileId, profileId))
    .orderBy(desc(session.civilDate), desc(session.startedAtUtc));
  const sets = await ctx.db.select().from(workoutSet).where(eq(workoutSet.profileId, profileId));
  return sessions.map((s) => {
    const mine = sets.filter((x) => x.sessionId === s.id).sort((a, b) => a.position - b.position);
    return {
      id: s.id,
      civilDate: s.civilDate,
      status: s.status,
      origin: s.origin,
      durationMin:
        s.finishedAtUtc === null || s.origin === 'backfill' ? null : Math.round((s.finishedAtUtc - s.startedAtUtc) / 60_000),
      workingSets: mine.filter((x) => x.kind === 'working').length,
      exerciseIds: [...new Set(mine.map((x) => x.exerciseId))],
      bodyweightG: s.bodyweightG,
    };
  });
}

/* ───────────────────────────── Bilan ───────────────────────────── */

export interface ExplainedLine {
  readonly text: string;
  readonly detail: readonly string[];
}

export interface RecapView {
  readonly sessionId: string;
  readonly civilDate: string;
  readonly baremeLabel: string;
  readonly global: {
    readonly before: number | null;
    readonly after: number | null;
    readonly delta: number | null;
    readonly status: 'complete' | 'provisional' | 'awaiting';
    readonly label: string | null;
    readonly detail: readonly string[];
  };
  readonly movements: readonly ExplainedLine[];
  readonly records: readonly ExplainedLine[];
  readonly rank: readonly string[];
  readonly notices: readonly string[];
  /** Directives remplies pendant la séance (validation et XP). */
  readonly quests: readonly { readonly title: string; readonly xp: number; readonly validation: 'log' | 'manual' }[];
  /** XP gagnée pendant la séance, plafond quotidien appliqué. Les séries n'en rapportent jamais directement. */
  readonly xpGained: number;
  /** Niveaux atteints pendant la séance. */
  readonly levelsReached: readonly number[];
  /** Faille de la séance, s'il y en a une. */
  readonly dungeon: SessionDungeon | null;
  readonly nextStep: string;
}

interface RecordValue {
  readonly metric: RecordEvent['metric'];
  readonly value: RecordEvent['value'];
  readonly loadG: number | null;
  readonly reps: number | null;
}

function recordValueText(ctx: ServiceContext, r: RecordValue, unit: MassUnit): string {
  if (r.metric === 'index') {
    return explainText(ctx.config, 'recordIndex', {
      load: r.loadG === null ? '?' : formatLoad(r.loadG as Grams, unit),
      reps: r.reps ?? '?',
      index: formatIndex(r.value, unit),
    });
  }
  const value = formatDecimal(frac(r.value.num, r.value.den), 0);
  return explainText(ctx.config, r.metric === 'reps' ? 'recordReps' : 'recordDuration', { reps: value, seconds: value });
}

function rankEventText(ctx: ServiceContext, e: RankEvent): string | null {
  if (e.type === 'sealGranted') return explainText(ctx.config, e.partial ? 'sealPartial' : 'sealGranted', { tier: e.seal.tier });
  if (e.type === 'trialOpened') return explainText(ctx.config, 'trialOpened', { tier: e.target });
  if (e.type === 'trialAttempt') return explainText(ctx.config, 'trialAttempt', { points: e.substitutedGlobal, threshold: e.threshold });
  return null;
}

/** Bilan d'une séance, recalculé depuis les sources (l'afficher deux fois donne le même résultat). */
export async function getRecap(ctx: ServiceContext, sessionId: string): Promise<RecapView> {
  const s = await sessionRow(ctx.db, sessionId);
  const facts = await loadProfileFacts(ctx.db, s.profileId);
  const unit = facts.profile.unit;
  const { config } = ctx;
  const input = scoreInputOf(facts, s.civilDate as CivilDate);
  const recap = sessionRecap(input, sessionId as SessionId, config.bareme, config.rustRules);

  const movements: ExplainedLine[] = recap.notes.map((note) => ({
    text: formatProgressNote(note, config.recapTexts, unit),
    detail: [
      ...explainSetScore(config, note.best, unit),
      explainText(config, 'window', { window: config.bareme.movementWindow, points: note.points }),
    ],
  }));

  const notices: string[] = [];
  const thisSession = facts.sessions.find((x) => x.id === sessionId)!;
  const bodyweightMissing = new Set<string>();
  for (const set of thisSession.sets) {
    const ex = facts.exercises[set.exerciseId];
    if (ex?.standardId != null && thisSession.bodyweightG === null && set.kind === 'working') bodyweightMissing.add(ex.standardId);
  }
  for (const id of bodyweightMissing) {
    notices.push(explainText(config, 'bodyweightMissing', { movement: config.bareme.standards[id]?.label ?? id }));
  }

  // Records établis pendant cette séance, comparés à ceux d'avant la séance.
  const earlier = facts.sessions.filter((x) => x.id !== sessionId && compareSessions(x, thisSession) < 0);
  const before = computeRecords(earlier, facts.exercises, recordRules(ctx)).primary;
  const after = computeRecords([...earlier, thisSession], facts.exercises, recordRules(ctx)).primary;
  const recordLines: ExplainedLine[] = Object.values(after)
    .filter((r) => r.sessionId === sessionId)
    .map((r) => {
      const name = facts.exercises[r.exerciseId]?.name ?? r.exerciseId;
      const previous = before[r.exerciseId];
      const detail = [recordValueText(ctx, r, unit)];
      if (previous !== undefined) {
        detail.push(explainText(config, 'recordPrevious', { previous: recordValueText(ctx, previous, unit) }));
      }
      return { text: explainText(config, previous === undefined ? 'recordFirst' : 'recordBeaten', { exercise: name }), detail };
    })
    .sort((a, b) => a.text.localeCompare(b.text, 'fr'));

  // Directives remplies entre le début de la séance et sa fin (validation comprise).
  const ledger = await loadLedger(ctx.db, s.profileId);
  const end = (s.finishedAtUtc ?? ctx.clock.now()) + 120_000;
  const window = sessionGains(ctx, ledger, s.startedAtUtc, end);
  const xpBefore = totalXp(xpAwardsFrom(ledger.filter((c) => !window.completions.includes(c))), config.balance.quests.dailyXpCap);
  const gains = { ...window, before: xpBefore };
  const titles = await questTitles(ctx.db, s.profileId, window.completions.map((c) => c.questId));
  const dungeon = await sessionDungeon(ctx, sessionId);

  return {
    sessionId,
    civilDate: s.civilDate,
    baremeLabel: explainText(config, 'baremeLabel', { version: config.bareme.version }),
    global: {
      before: recap.before.currentPoints,
      after: recap.after.currentPoints,
      delta: recap.globalDelta,
      status: recap.after.global.status,
      label: positionLabel(recap.after.position),
      detail: [explainGlobal(config, recap.after.global)],
    },
    movements,
    records: recordLines,
    rank: recap.newEvents.map((e) => rankEventText(ctx, e)).filter((t): t is string => t !== null),
    notices,
    quests: gains.completions.map((c) => ({ title: titles.get(c.questId) ?? c.templateId, xp: c.rewardXp, validation: c.validation })),
    xpGained: gains.xp + (dungeon?.xp ?? 0),
    levelsReached: levelsGained(gains.before, gains.before + gains.xp + (dungeon?.xp ?? 0), config.levelCosts),
    dungeon,
    nextStep: nextStep(config, recap.after),
  };
}

/**
 * Termine la séance : statut, records et instantanés dans une seule transaction.
 * Idempotent : un double clic, une reconnexion ou deux onglets renvoient le même bilan sans rien dupliquer.
 */
export async function finishSession(ctx: ServiceContext, sessionId: string, finishKey: string): Promise<RecapView> {
  await ctx.db.transaction(async (tx) => {
    const s = await sessionRow(tx, sessionId);
    if (s.status === 'finished') return;
    const sets = await setsOf(tx, sessionId);
    if (sets.length === 0) throw new ServiceError('emptySession', 'Aucune série dans cette séance : abandonne-la plutôt.');
    const now = ctx.clock.now();
    await tx
      .update(session)
      .set({ status: 'finished', finishedAtUtc: Math.max(now, s.startedAtUtc), finishKey, currentExerciseId: null, updatedAtUtc: now })
      .where(eq(session.id, sessionId));
    await recomputeDerived(tx, ctx, s.profileId);
    // Même transaction : faille évaluée, directives remplies validées, titres consignés.
    await finalizeDungeonRun(tx, ctx, sessionId);
    await syncQuests(tx, ctx, s.profileId);
    await syncTitles(tx, ctx, s.profileId);
  });
  return getRecap(ctx, sessionId);
}

/* ───────────────────────────── Conséquences d'une correction ───────────────────────────── */

export type SetChange = { readonly kind: 'delete' } | { readonly kind: 'update'; readonly patch: SetPatch };

export interface ChangePreview {
  readonly lines: readonly string[];
  readonly affectsRank: boolean;
}

function pointsText(ctx: ServiceContext, value: number | null): string {
  return value === null ? explainText(ctx.config, 'notEvaluated') : String(value);
}

/** Annonce, avant de la faire, les conséquences d'une suppression ou d'une correction. */
export async function previewSetChange(ctx: ServiceContext, setId: string, change: SetChange): Promise<ChangePreview> {
  const current = await setRow(ctx.db, setId);
  const facts = await loadProfileFacts(ctx.db, current.profileId);
  const day = today(ctx);
  const modified: SessionFacts[] = facts.sessions.map((s) => {
    if (s.id !== current.sessionId) return s;
    if (change.kind === 'delete') return { ...s, sets: s.sets.filter((x) => x.id !== setId) };
    const values = checkSetValues({ ...toSetView(current), ...change.patch });
    return {
      ...s,
      sets: s.sets.map((x) =>
        x.id === setId
          ? { ...x, exerciseId: values.exerciseId as never, kind: values.kind, loadG: values.loadG as never, reps: values.reps, durationSec: values.durationSec, rpe: values.rpe }
          : x,
      ),
    };
  });
  const { config } = ctx;
  const before = computeScoreState(scoreInputOf(facts, day), config.bareme, config.rustRules);
  const after = computeScoreState({ ...scoreInputOf(facts, day), sessions: modified }, config.bareme, config.rustRules);
  const lines: string[] = change.kind === 'delete' ? [explainText(config, 'deleteSet')] : [];
  const rankLines = compareStates(ctx, before, after);
  lines.push(...rankLines);

  const recBefore = computeRecords(facts.sessions, facts.exercises, recordRules(ctx)).primary;
  const recAfter = computeRecords(modified, facts.exercises, recordRules(ctx)).primary;
  for (const id of new Set([...Object.keys(recBefore), ...Object.keys(recAfter)])) {
    const a = recBefore[id];
    const b = recAfter[id];
    if (a?.setId === b?.setId && a?.value.num === b?.value.num && a?.value.den === b?.value.den) continue;
    const show = (r: typeof a) => (r === undefined ? explainText(config, 'none') : recordValueText(ctx, r, facts.profile.unit));
    lines.push(explainText(config, 'recordChange', { exercise: facts.exercises[id]?.name ?? id, before: show(a), after: show(b) }));
  }
  if (rankLines.length === 0) lines.push(explainText(config, 'noRankEffect'));
  return { lines, affectsRank: rankLines.length > 0 };
}

function compareStates(ctx: ServiceContext, before: ScoreState, after: ScoreState): string[] {
  const { config } = ctx;
  const lines: string[] = [];
  for (const [id, m] of Object.entries(before.movements)) {
    const n = after.movements[id]!;
    const label = config.lore.recap.movements[id] ?? id;
    const pb = m.current.status === 'evaluated' ? m.current.value.points : null;
    const pa = n.current.status === 'evaluated' ? n.current.value.points : null;
    if (pb !== pa) lines.push(explainText(config, 'movementChange', { movement: label, before: pointsText(ctx, pb), after: pointsText(ctx, pa) }));
    const cb = m.careerBest?.points ?? null;
    const ca = n.careerBest?.points ?? null;
    if (cb !== ca) lines.push(explainText(config, 'careerChange', { movement: label, before: pointsText(ctx, cb), after: pointsText(ctx, ca) }));
  }
  if (before.currentPoints !== after.currentPoints) {
    lines.push(explainText(config, 'globalChange', { before: pointsText(ctx, before.currentPoints), after: pointsText(ctx, after.currentPoints) }));
  }
  const sb = before.rank.seal?.tier ?? explainText(config, 'none');
  const sa = after.rank.seal?.tier ?? explainText(config, 'none');
  if (sb !== sa) lines.push(explainText(config, 'sealChange', { before: sb, after: sa }));
  return lines;
}
