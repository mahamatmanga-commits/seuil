/**
 * État de l'application et du profil, pour l'écran d'accueil et l'historique.
 * Le score affiché vient des instantanés quotidiens stockés ; le détail, du moteur.
 */
import { and, asc, eq, isNotNull } from 'drizzle-orm';
import { computeScoreState, formatDecimal, frac, type CivilDate } from '../engine';
import { appMeta, personalRecord, profile, scoreSnapshot, session } from '../db/schema';
import { today, type ServiceContext } from './context';
import { recomputeDerived } from './derived';
import { explainGlobal, explainText, formatIndex, nextStep, positionLabel } from './explain';
import { exerciseCatalog, loadProfileFacts, scoreInputOf } from './facts';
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
  readonly baremeLabel: string;
  readonly global: {
    readonly status: 'complete' | 'provisional' | 'awaiting';
    readonly points: number | null;
    readonly label: string | null;
    readonly detail: string;
    readonly covered: number;
    readonly total: number;
  };
  readonly pointsToNext: number | null;
  readonly seal: string | null;
  readonly trial: { readonly target: string; readonly openedOn: string } | null;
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
  readonly nextStep: string;
  readonly measures: string;
  readonly doesNotMeasure: string;
  readonly history: readonly { readonly civilDate: string; readonly points: number | null; readonly status: string }[];
}

export async function getStatus(ctx: ServiceContext, profileId: string): Promise<StatusView> {
  const facts = await loadProfileFacts(ctx.db, profileId);
  const day = today(ctx);
  const { config } = ctx;
  const state = computeScoreState(scoreInputOf(facts, day as CivilDate), config.bareme, config.rustRules);
  const history = await ctx.db
    .select({ civilDate: scoreSnapshot.civilDate, points: scoreSnapshot.currentPoints, status: scoreSnapshot.globalStatus })
    .from(scoreSnapshot)
    .where(eq(scoreSnapshot.profileId, profileId))
    .orderBy(asc(scoreSnapshot.civilDate));
  const g = state.global;
  const evaluatedCount = g.axes.filter((a) => a.value.status === 'evaluated').length;
  return {
    today: day,
    baremeLabel: explainText(config, 'baremeLabel', { version: config.bareme.version }),
    global: {
      status: g.status,
      points: state.currentPoints,
      label: positionLabel(state.position),
      detail: explainGlobal(config, g),
      covered: evaluatedCount,
      total: g.axes.length,
    },
    pointsToNext: state.position?.pointsToNext ?? null,
    seal: state.rank.seal?.tier ?? null,
    trial: state.rank.trial === null ? null : { target: state.rank.trial.target, openedOn: state.rank.trial.openedOn },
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
