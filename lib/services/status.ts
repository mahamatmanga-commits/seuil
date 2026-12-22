/**
 * État de l'application et du profil, pour l'écran d'accueil et l'historique.
 * Le score affiché vient des instantanés quotidiens stockés ; le détail, du moteur.
 */
import { and, asc, eq, isNotNull } from 'drizzle-orm';
import {
  TIERS,
  computeScoreState,
  formatDecimal,
  frac,
  type CivilDate,
  type LevelState,
  type StatId,
  type Tier,
} from '../engine';
import { appMeta, personalRecord, profile, scoreSnapshot, session } from '../db/schema';
import { today, type ServiceContext } from './context';
import { recomputeDerived } from './derived';
import { explainGlobal, explainText, formatIndex, nextStep, positionLabel } from './explain';
import { exerciseCatalog, loadProfileFacts, scoreInputOf } from './facts';
import { loadProgression, statsOf } from './progression';
import { titleName } from './titles';
import { ACTIVE_PROFILE_KEY, getProfile, type ProfileView } from './profile';

export interface AppState {
  readonly today: string;
  readonly profile: ProfileView | null;
  readonly activeSession: { readonly id: string; readonly civilDate: string } | null;
  readonly appName: string;
  readonly entityName: string;
}

export async function getAppState(ctx: ServiceContext): Promise<AppState> {
  const meta = await ctx.db.select().from(appMeta).where(eq(appMeta.key, ACTIVE_PROFILE_KEY));
  let profileId = meta[0]?.value ?? null;
  if (profileId !== null) {
    const exists = await ctx.db.select({ id: profile.id }).from(profile).where(eq(profile.id, profileId));
    if (exists[0] === undefined) profileId = null;
  }
  const view = profileId === null ? null : await getProfile(ctx, profileId);
  const active =
    profileId === null
      ? []
      : await ctx.db
          .select({ id: session.id, civilDate: session.civilDate })
          .from(session)
          .where(and(eq(session.profileId, profileId), eq(session.status, 'inProgress')));
  return {
    today: today(ctx),
    profile: view,
    activeSession: active[0] ?? null,
    appName: ctx.config.lore.app.name,
    entityName: ctx.config.lore.entity.name,
  };
}

/**
 * À l'ouverture : s'assure que l'instantané du jour existe (rouille, nouveau jour).
 * Renvoie vrai si un recalcul a eu lieu.
 */
export async function refreshDaily(ctx: ServiceContext, profileId: string): Promise<boolean> {
  const day = today(ctx);
  const done = await ctx.db
    .select({ d: scoreSnapshot.civilDate })
    .from(scoreSnapshot)
    .where(and(eq(scoreSnapshot.profileId, profileId), eq(scoreSnapshot.civilDate, day)));
  if (done[0] !== undefined) return false;
  const finished = await ctx.db
    .select({ id: session.id })
    .from(session)
    .where(and(eq(session.profileId, profileId), eq(session.status, 'finished')))
    .limit(1);
  if (finished[0] === undefined) return false;
  await ctx.db.transaction((tx) => recomputeDerived(tx, ctx, profileId, day));
  return true;
}

export interface StatusView {
  readonly today: string;
  readonly pseudo: string;
  /** Titre équipé (phase 5). */
  readonly title: string | null;
  readonly baremeLabel: string;
  readonly global: {
    readonly status: 'complete' | 'provisional' | 'awaiting';
    readonly points: number | null;
    readonly label: string | null;
    readonly detail: string;
    readonly covered: number;
    readonly total: number;
  };
  /** Score courant : lettre et division tout de suite, même sans insigne. */
  readonly current: {
    readonly tier: Tier;
    readonly division: string | null;
    readonly range: { readonly from: number; readonly to: number };
    readonly pointsToNext: number | null;
    readonly next: string | null;
    readonly nextRank: { readonly tier: Tier; readonly threshold: number; readonly pointsTo: number } | null;
  } | null;
  /** Insigne confirmé : conservé à vie. */
  readonly seal: { readonly tier: Tier; readonly confirmedOn: string } | null;
  /** Épreuve active : ce qu'il reste à faire pour sceller le rang. */
  readonly trial: {
    readonly target: Tier;
    readonly threshold: number;
    readonly openedOn: string;
    readonly axes: readonly string[];
    readonly failedAttempts: number;
  } | null;
  readonly rust: { readonly percentOff: number; readonly floor: number } | null;
  readonly axes: readonly { readonly label: string; readonly status: string; readonly points: number | null }[];
  readonly movements: readonly {
    readonly id: string;
    readonly label: string;
    readonly status: 'evaluated' | 'notEvaluated' | 'bodyweightMissing';
    readonly points: number | null;
    readonly careerBest: { readonly points: number; readonly civilDate: string } | null;
    readonly lastMeasuredOn: string | null;
  }[];
  /** Portrait de 0 à 100 ; n'entre dans aucun calcul de rang ni d'XP. null = non mesurée. */
  readonly stats: Readonly<Record<StatId, number | null>>;
  readonly statInfo: Readonly<Record<StatId, { readonly label: string; readonly name: string; readonly description: string }>>;
  readonly level: LevelState;
  readonly streak: { readonly current: number; readonly best: number };
  readonly penaltyZone: boolean;
  readonly restMode: boolean;
  /** Option d'affichage débloquée par le niveau : emblème animé. */
  readonly emblemPulse: { readonly unlockLevel: number; readonly unlocked: boolean; readonly enabled: boolean };
  readonly nextStep: string;
  readonly measures: string;
  readonly doesNotMeasure: string;
  readonly history: readonly { readonly civilDate: string; readonly points: number | null; readonly status: string }[];
}

export async function getStatus(ctx: ServiceContext, profileId: string): Promise<StatusView> {
  const facts = await loadProfileFacts(ctx.db, profileId);
  const day = today(ctx) as CivilDate;
  const { config } = ctx;
  const input = scoreInputOf(facts, day);
  const state = computeScoreState(input, config.bareme, config.rustRules);
  const history = await ctx.db
    .select({ civilDate: scoreSnapshot.civilDate, points: scoreSnapshot.currentPoints, status: scoreSnapshot.globalStatus })
    .from(scoreSnapshot)
    .where(eq(scoreSnapshot.profileId, profileId))
    .orderBy(asc(scoreSnapshot.civilDate));
  const g = state.global;
  const evaluatedCount = g.axes.filter((a) => a.value.status === 'evaluated').length;
  const axisLabel = (id: string) => config.bareme.axes.find((a) => a.id === id)?.label ?? id;

  const progression = await loadProgression(ctx.db, ctx, facts, day);
  const stats = statsOf(ctx, facts, state, day, progression);

  const p = state.position;
  let current: StatusView['current'] = null;
  if (p !== null && state.currentPoints !== null) {
    const nextIndex = TIERS.indexOf(p.tier) + 1;
    const nextTier = TIERS[nextIndex];
    current = {
      tier: p.tier,
      division: p.division,
      range: p.range,
      pointsToNext: p.pointsToNext,
      next: p.next === null ? null : p.next.division === null ? p.next.tier : `${p.next.tier} ${p.next.division}`,
      nextRank:
        nextTier === undefined
          ? null
          : { tier: nextTier, threshold: config.bareme.rankThresholds[nextTier], pointsTo: config.bareme.rankThresholds[nextTier] - state.currentPoints },
    };
  }
  const trial = state.rank.trial;
  return {
    today: day,
    pseudo: facts.profile.pseudo,
    title: titleName(ctx, facts.profile.equippedTitleId),
    baremeLabel: explainText(config, 'baremeLabel', { version: config.bareme.version }),
    global: {
      status: g.status,
      points: state.currentPoints,
      label: positionLabel(state.position),
      detail: explainGlobal(config, g),
      covered: evaluatedCount,
      total: g.axes.length,
    },
    current,
    seal: state.rank.seal === null ? null : { tier: state.rank.seal.tier, confirmedOn: state.rank.seal.confirmedOn },
    trial:
      trial === null
        ? null
        : { target: trial.target, threshold: trial.threshold, openedOn: trial.openedOn, axes: trial.triggeringAxes.map(axisLabel), failedAttempts: trial.failedAttempts },
    rust: state.rust === null || state.rust.percentOff === 0 ? null : { percentOff: state.rust.percentOff, floor: state.rust.floor },
    axes: g.axes.map((a) => ({
      label: a.label,
      status: a.value.status,
      points: a.value.status === 'evaluated' ? a.value.value.points : null,
    })),
    movements: Object.values(state.movements).map((m) => ({
      id: m.standardId,
      label: config.bareme.standards[m.standardId]?.label ?? m.standardId,
      status: m.current.status,
      points: m.current.status === 'evaluated' ? m.current.value.points : null,
      careerBest: m.careerBest === null ? null : { points: m.careerBest.points, civilDate: m.careerBest.civilDate },
      lastMeasuredOn: m.lastMeasuredOn,
    })),
    stats,
    statInfo: config.lore.stats,
    level: progression.level,
    streak: { current: progression.streak.current, best: progression.streak.best },
    penaltyZone: progression.penalty.active,
    restMode: progression.restToday,
    emblemPulse: {
      unlockLevel: config.balance.unlocks.emblemPulse,
      unlocked: progression.level.level >= config.balance.unlocks.emblemPulse,
      enabled: facts.profile.emblemPulse && progression.level.level >= config.balance.unlocks.emblemPulse,
    },
    nextStep: nextStep(config, state),
    measures: config.lore.scoring.measures,
    doesNotMeasure: config.lore.scoring.doesNotMeasure,
    history,
  };
}

export interface RecordView {
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly text: string;
  readonly civilDate: string;
  readonly bestLoadG: number | null;
}

export async function listRecords(ctx: ServiceContext, profileId: string): Promise<RecordView[]> {
  const [rows, catalog, prof] = await Promise.all([
    ctx.db.select().from(personalRecord).where(and(eq(personalRecord.profileId, profileId), isNotNull(personalRecord.setId))),
    exerciseCatalog(ctx.db, profileId),
    getProfile(ctx, profileId),
  ]);
  return rows
    .map((r) => {
      const value = frac(BigInt(r.valueNum), BigInt(r.valueDen));
      const text =
        r.metric === 'index'
          ? explainText(ctx.config, 'recordIndex', {
              load: r.loadG === null ? '?' : `${formatDecimal(frac(BigInt(r.loadG), 1000n), 2)} kg`,
              reps: r.reps ?? '?',
              index: formatIndex(value, prof.unit),
            })
          : explainText(ctx.config, r.metric === 'reps' ? 'recordReps' : 'recordDuration', {
              reps: formatDecimal(value, 0),
              seconds: formatDecimal(value, 0),
            });
      return { exerciseId: r.exerciseId, exerciseName: catalog[r.exerciseId]?.name ?? r.exerciseId, text, civilDate: r.civilDate, bestLoadG: r.bestLoadG };
    })
    .sort((a, b) => a.exerciseName.localeCompare(b.exerciseName, 'fr'));
}
