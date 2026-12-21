/**
 * Lecture des données sources et conversion vers les types du moteur.
 */
import { and, asc, desc, eq, isNull, lte, or } from 'drizzle-orm';
import type {
  CivilDate,
  ExerciseCatalog,
  ExerciseDef,
  ExerciseId,
  Grams,
  LoggedSet,
  ModePeriod,
  PlanningPeriod,
  ProfileId,
  RestPeriod,
  ScoreInput,
  SessionFacts,
  SessionId,
  SetId,
  StandardId,
  TimeZone,
  UtcMs,
} from '../engine';
import { restDaysFrom } from '../engine';
import {
  bodyweightLog,
  exercise,
  modePeriod,
  planningPeriod,
  profile,
  profileEquipment,
  restPeriod,
  session,
  trackedExercise,
  workoutSet,
} from '../db/schema';
import { assertFound, type Q } from './context';

export type ProfileRow = typeof profile.$inferSelect;
export type SessionRow = typeof session.$inferSelect;
export type SetRow = typeof workoutSet.$inferSelect;
export type ExerciseRow = typeof exercise.$inferSelect;

export function toExerciseDef(row: ExerciseRow): ExerciseDef {
  return {
    id: row.id as ExerciseId,
    name: row.name,
    pattern: row.pattern,
    muscleGroups: row.muscleGroups,
    equipment: row.equipment,
    loadMode: row.loadMode,
    unilateral: row.unilateral,
    standardId: row.rankable && row.standardId !== null ? (row.standardId as StandardId) : null,
    variantOf: row.variantOf as ExerciseId | null,
    custom: row.profileId !== null,
  };
}

export function toLoggedSet(row: SetRow): LoggedSet {
  return {
    id: row.id as SetId,
    exerciseId: row.exerciseId as ExerciseId,
    kind: row.kind,
    loadG: row.loadG as Grams | null,
    reps: row.reps,
    durationSec: row.durationSec,
    rpe: row.rpe,
    loggedAtUtc: row.loggedAtUtc as UtcMs,
  };
}

export function toSessionFacts(row: SessionRow, sets: readonly SetRow[]): SessionFacts {
  return {
    id: row.id as SessionId,
    profileId: row.profileId as ProfileId,
    startedAtUtc: row.startedAtUtc as UtcMs,
    finishedAtUtc: row.finishedAtUtc as UtcMs | null,
    civilDate: row.civilDate as CivilDate,
    timeZone: row.timeZone as TimeZone,
    bodyweightG: row.bodyweightG as Grams | null,
    status: row.status,
    feeling: row.feeling,
    note: row.note,
    sets: [...sets].sort((a, b) => a.position - b.position).map(toLoggedSet),
  };
}

export async function getProfileRow(q: Q, profileId: string): Promise<ProfileRow> {
  const rows = await q.select().from(profile).where(eq(profile.id, profileId));
  return assertFound(rows[0], 'Profil');
}

/** Bibliothèque livrée + exercices personnalisés du profil (archivés compris : le journal les référence). */
export async function exerciseCatalog(q: Q, profileId: string): Promise<ExerciseCatalog> {
  const rows = await q
    .select()
    .from(exercise)
    .where(or(isNull(exercise.profileId), eq(exercise.profileId, profileId)));
  return Object.fromEntries(rows.map((r) => [r.id, toExerciseDef(r)]));
}

export async function loadSessions(q: Q, profileId: string): Promise<SessionFacts[]> {
  const sessions = await q.select().from(session).where(eq(session.profileId, profileId)).orderBy(asc(session.startedAtUtc));
  const sets = await q.select().from(workoutSet).where(eq(workoutSet.profileId, profileId));
  const bySession = new Map<string, SetRow[]>();
  for (const s of sets) {
    const list = bySession.get(s.sessionId) ?? [];
    list.push(s);
    bySession.set(s.sessionId, list);
  }
  return sessions.map((row) => toSessionFacts(row, bySession.get(row.id) ?? []));
}

export interface ProfileFacts {
  readonly profile: ProfileRow;
  readonly sessions: SessionFacts[];
  readonly exercises: ExerciseCatalog;
  readonly modes: ModePeriod[];
  readonly planning: PlanningPeriod[];
  readonly restPeriods: RestPeriod[];
  readonly equipment: string[];
  readonly tracked: string[];
}

export async function loadProfileFacts(q: Q, profileId: string): Promise<ProfileFacts> {
  const row = await getProfileRow(q, profileId);
  const [sessions, exercises, modes, planning, rests, equipment, tracked] = await Promise.all([
    loadSessions(q, profileId),
    exerciseCatalog(q, profileId),
    q.select().from(modePeriod).where(eq(modePeriod.profileId, profileId)),
    q.select().from(planningPeriod).where(eq(planningPeriod.profileId, profileId)),
    q.select().from(restPeriod).where(eq(restPeriod.profileId, profileId)),
    q.select().from(profileEquipment).where(eq(profileEquipment.profileId, profileId)),
    q.select().from(trackedExercise).where(eq(trackedExercise.profileId, profileId)).orderBy(asc(trackedExercise.position)),
  ]);
  return {
    profile: row,
    sessions,
    exercises,
    modes: modes.map((m) => ({ since: m.since as CivilDate, mode: m.mode })),
    planning: planning.map((p) => ({ since: p.since as CivilDate, weekdays: p.weekdays })),
    restPeriods: rests.map((r) => ({ from: r.fromDate as CivilDate, to: r.toDate as CivilDate | null })),
    equipment: equipment.map((e) => e.equipment),
    tracked: tracked.map((t) => t.exerciseId),
  };
}

export function scoreInputOf(facts: ProfileFacts, asOf: CivilDate): ScoreInput {
  return {
    profileId: facts.profile.id as ProfileId,
    asOf,
    sessions: facts.sessions,
    exercises: facts.exercises,
    restDays: restDaysFrom(facts.restPeriods, asOf),
    penaltyModes: facts.modes,
  };
}

/** Dernier poids de corps connu à une date (instantané pris au début d'une séance). */
export async function bodyweightOn(q: Q, profileId: string, date: string): Promise<number | null> {
  const rows = await q
    .select({ weightG: bodyweightLog.weightG })
    .from(bodyweightLog)
    .where(and(eq(bodyweightLog.profileId, profileId), lte(bodyweightLog.measuredOn, date)))
    .orderBy(desc(bodyweightLog.measuredOn))
    .limit(1);
  return rows[0]?.weightG ?? null;
}
