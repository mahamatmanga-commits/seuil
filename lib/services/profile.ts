/**
 * Profil : pseudo, jours d'entraînement, matériel, mouvements suivis, poids de corps facultatif.
 * Tout reste modifiable ; les réglages datés (planning, mode de pénalité) ne réécrivent pas le passé.
 */
import { and, asc, desc, eq } from 'drizzle-orm';
import { EQUIPMENT, validatePlanning, type Equipment, type PenaltyMode } from '../engine';
import {
  appMeta,
  bodyweightLog,
  modePeriod,
  planningPeriod,
  profile,
  profileEquipment,
  session,
  trackedExercise,
} from '../db/schema';
import { ServiceError, today, type Q, type ServiceContext } from './context';
import { exerciseCatalog, getProfileRow } from './facts';
import { recomputeDerived } from './derived';
import { regenerateToday } from './quests';

export const ACTIVE_PROFILE_KEY = 'activeProfileId';
const MAX_PSEUDO = 40;
const MAX_BODYWEIGHT_G = 400_000;

export interface ProfileInput {
  readonly pseudo: string;
  readonly unit: 'kg' | 'lb';
  readonly weekdays: readonly number[];
  readonly equipment: readonly Equipment[];
  readonly tracked: readonly string[];
  /** Facultatif. */
  readonly bodyweightG: number | null;
  /** Par défaut : celui de config/balance.json. */
  readonly penaltyMode?: PenaltyMode;
}

export interface ProfileView {
  readonly id: string;
  readonly pseudo: string;
  readonly unit: 'kg' | 'lb';
  readonly timeZone: string;
  readonly createdOn: string;
  readonly restTimerSec: number;
  readonly restTimerEnabled: boolean;
  readonly weekdays: readonly number[];
  readonly equipment: readonly Equipment[];
  readonly tracked: readonly string[];
  readonly penaltyMode: PenaltyMode;
  readonly bodyweight: { readonly weightG: number; readonly measuredOn: string } | null;
}

function checkPseudo(pseudo: string): string {
  const clean = pseudo.trim();
  if (clean.length === 0 || clean.length > MAX_PSEUDO) {
    throw new ServiceError('invalidInput', `Le pseudo doit faire entre 1 et ${MAX_PSEUDO} caractères.`);
  }
  return clean;
}

function checkWeekdays(ctx: ServiceContext, weekdays: readonly number[]): number[] {
  const issue = validatePlanning(weekdays, ctx.config.balance.guards.maxTrainingDaysPer7);
  if (issue === 'tooManyDays') throw new ServiceError('invalidPlanning', 'Au plus six jours d’entraînement sur sept.');
  if (issue !== null) throw new ServiceError('invalidPlanning', 'Jours d’entraînement invalides.');
  return [...weekdays].sort((a, b) => a - b);
}

function checkEquipment(list: readonly string[]): Equipment[] {
  const known = new Set<string>(EQUIPMENT);
  const unknown = list.filter((e) => !known.has(e));
  if (unknown.length > 0) throw new ServiceError('invalidInput', `Matériel inconnu : ${unknown.join(', ')}`);
  return [...new Set(list)] as Equipment[];
}

function checkBodyweight(weightG: number): number {
  if (!Number.isSafeInteger(weightG) || weightG <= 0 || weightG > MAX_BODYWEIGHT_G) {
    throw new ServiceError('invalidInput', 'Poids de corps invalide.');
  }
  return weightG;
}

async function checkTracked(q: Q, profileId: string | null, tracked: readonly string[]): Promise<string[]> {
  const catalog = await exerciseCatalog(q, profileId ?? '');
  const unknown = tracked.filter((id) => catalog[id] === undefined);
  if (unknown.length > 0) throw new ServiceError('invalidInput', `Exercice inconnu : ${unknown.join(', ')}`);
  return [...new Set(tracked)];
}

/** Planning en vigueur à partir d'aujourd'hui (remplace celui posé le même jour). */
async function setPlanningFromToday(q: Q, ctx: ServiceContext, profileId: string, weekdays: number[]): Promise<void> {
  const since = today(ctx);
  const existing = await q
    .select({ id: planningPeriod.id })
    .from(planningPeriod)
    .where(and(eq(planningPeriod.profileId, profileId), eq(planningPeriod.since, since)));
  if (existing[0] !== undefined) await q.update(planningPeriod).set({ weekdays }).where(eq(planningPeriod.id, existing[0].id));
  else await q.insert(planningPeriod).values({ id: ctx.newId(), profileId, since, weekdays });
}

/** Mode de pénalité en vigueur à partir d'aujourd'hui. */
async function setModeFromToday(q: Q, ctx: ServiceContext, profileId: string, mode: PenaltyMode): Promise<void> {
  const since = today(ctx);
  const existing = await q
    .select({ id: modePeriod.id })
    .from(modePeriod)
    .where(and(eq(modePeriod.profileId, profileId), eq(modePeriod.since, since)));
  if (existing[0] !== undefined) await q.update(modePeriod).set({ mode }).where(eq(modePeriod.id, existing[0].id));
  else await q.insert(modePeriod).values({ id: ctx.newId(), profileId, since, mode });
}

export async function createProfile(ctx: ServiceContext, input: ProfileInput): Promise<string> {
  const pseudo = checkPseudo(input.pseudo);
  const weekdays = checkWeekdays(ctx, input.weekdays);
  const equipment = checkEquipment(input.equipment);
  if (input.bodyweightG !== null) checkBodyweight(input.bodyweightG);
  const now = ctx.clock.now();
  const id = ctx.newId();
  await ctx.db.transaction(async (tx) => {
    const tracked = await checkTracked(tx, null, input.tracked);
    await tx.insert(profile).values({
      id,
      pseudo,
      unit: input.unit,
      timeZone: ctx.clock.timeZone(),
      createdOn: today(ctx),
      createdAtUtc: now,
      updatedAtUtc: now,
      sex: null,
      birthDate: null,
      heightMm: null,
    });
    if (equipment.length > 0) await tx.insert(profileEquipment).values(equipment.map((e) => ({ profileId: id, equipment: e })));
    if (tracked.length > 0) {
      await tx.insert(trackedExercise).values(tracked.map((exerciseId, position) => ({ profileId: id, exerciseId, position })));
    }
    await setPlanningFromToday(tx, ctx, id, weekdays);
    await setModeFromToday(tx, ctx, id, input.penaltyMode ?? ctx.config.balance.penalties.defaultMode);
    if (input.bodyweightG !== null) {
      await tx.insert(bodyweightLog).values({ id: ctx.newId(), profileId: id, measuredOn: today(ctx), weightG: input.bodyweightG, loggedAtUtc: now });
    }
    await tx
      .insert(appMeta)
      .values({ key: ACTIVE_PROFILE_KEY, value: id })
      .onConflictDoUpdate({ target: appMeta.key, set: { value: id } });
  });
  return id;
}

export async function getProfile(ctx: ServiceContext, profileId: string): Promise<ProfileView> {
  const q = ctx.db;
  const row = await getProfileRow(q, profileId);
  const [equipment, tracked, planning, modes, weights] = await Promise.all([
    q.select().from(profileEquipment).where(eq(profileEquipment.profileId, profileId)),
    q.select().from(trackedExercise).where(eq(trackedExercise.profileId, profileId)).orderBy(asc(trackedExercise.position)),
    q.select().from(planningPeriod).where(eq(planningPeriod.profileId, profileId)).orderBy(desc(planningPeriod.since)).limit(1),
    q.select().from(modePeriod).where(eq(modePeriod.profileId, profileId)).orderBy(desc(modePeriod.since)).limit(1),
    q.select().from(bodyweightLog).where(eq(bodyweightLog.profileId, profileId)).orderBy(desc(bodyweightLog.measuredOn)).limit(1),
  ]);
  return {
    id: row.id,
    pseudo: row.pseudo,
    unit: row.unit,
    timeZone: row.timeZone,
    createdOn: row.createdOn,
    restTimerSec: row.restTimerSec,
    restTimerEnabled: row.restTimerEnabled,
    weekdays: planning[0]?.weekdays ?? [],
    equipment: equipment.map((e) => e.equipment),
    tracked: tracked.map((t) => t.exerciseId),
    penaltyMode: modes[0]?.mode ?? 'soft',
    bodyweight: weights[0] === undefined ? null : { weightG: weights[0].weightG, measuredOn: weights[0].measuredOn },
  };
}

export interface ProfilePatch {
  readonly pseudo?: string;
  readonly unit?: 'kg' | 'lb';
  readonly restTimerSec?: number;
  readonly restTimerEnabled?: boolean;
  readonly weekdays?: readonly number[];
  readonly equipment?: readonly Equipment[];
  readonly tracked?: readonly string[];
  readonly penaltyMode?: PenaltyMode;
  readonly emblemPulse?: boolean;
}

export async function updateProfile(ctx: ServiceContext, profileId: string, patch: ProfilePatch): Promise<ProfileView> {
  await ctx.db.transaction(async (tx) => {
    await getProfileRow(tx, profileId);
    const fields: Partial<typeof profile.$inferInsert> = { updatedAtUtc: ctx.clock.now() };
    if (patch.pseudo !== undefined) fields.pseudo = checkPseudo(patch.pseudo);
    if (patch.unit !== undefined) fields.unit = patch.unit;
    if (patch.restTimerSec !== undefined) {
      if (!Number.isInteger(patch.restTimerSec) || patch.restTimerSec < 0 || patch.restTimerSec > 1800) {
        throw new ServiceError('invalidInput', 'Minuteur de repos invalide.');
      }
      fields.restTimerSec = patch.restTimerSec;
    }
    if (patch.restTimerEnabled !== undefined) fields.restTimerEnabled = patch.restTimerEnabled;
    if (patch.emblemPulse !== undefined) fields.emblemPulse = patch.emblemPulse;
    await tx.update(profile).set(fields).where(eq(profile.id, profileId));
    if (patch.weekdays !== undefined) await setPlanningFromToday(tx, ctx, profileId, checkWeekdays(ctx, patch.weekdays));
    if (patch.equipment !== undefined) {
      const equipment = checkEquipment(patch.equipment);
      await tx.delete(profileEquipment).where(eq(profileEquipment.profileId, profileId));
      if (equipment.length > 0) await tx.insert(profileEquipment).values(equipment.map((e) => ({ profileId, equipment: e })));
    }
    if (patch.tracked !== undefined) {
      const tracked = await checkTracked(tx, profileId, patch.tracked);
      await tx.delete(trackedExercise).where(eq(trackedExercise.profileId, profileId));
      if (tracked.length > 0) {
        await tx.insert(trackedExercise).values(tracked.map((exerciseId, position) => ({ profileId, exerciseId, position })));
      }
    }
    if (patch.penaltyMode !== undefined) {
      await setModeFromToday(tx, ctx, profileId, patch.penaltyMode);
      await recomputeDerived(tx, ctx, profileId);
    }
    // Planning, matériel ou programme changés : directives du jour non accomplies régénérées.
    if (patch.weekdays !== undefined || patch.equipment !== undefined || patch.tracked !== undefined) {
      await regenerateToday(tx, ctx, profileId);
    }
  });
  return getProfile(ctx, profileId);
}

/**
 * Enregistre le poids du jour (un par jour, le dernier l'emporte). Il sert aux séances suivantes ;
 * les séances passées gardent leur instantané.
 */
export async function logBodyweight(ctx: ServiceContext, profileId: string, weightG: number): Promise<void> {
  const value = checkBodyweight(weightG);
  const measuredOn = today(ctx);
  await getProfileRow(ctx.db, profileId);
  await ctx.db
    .insert(bodyweightLog)
    .values({ id: ctx.newId(), profileId, measuredOn, weightG: value, loggedAtUtc: ctx.clock.now() })
    .onConflictDoUpdate({
      target: [bodyweightLog.profileId, bodyweightLog.measuredOn],
      set: { weightG: value, loggedAtUtc: ctx.clock.now() },
    });
}

/**
 * Corrige le poids de corps d'une séance précise (« Poids à renseigner »). C'est une correction
 * de données : le classement est rejoué.
 */
export async function setSessionBodyweight(ctx: ServiceContext, sessionId: string, weightG: number | null): Promise<void> {
  if (weightG !== null) checkBodyweight(weightG);
  await ctx.db.transaction(async (tx) => {
    const rows = await tx.select().from(session).where(eq(session.id, sessionId));
    const row = rows[0];
    if (row === undefined) throw new ServiceError('notFound', 'Séance introuvable');
    await tx.update(session).set({ bodyweightG: weightG, updatedAtUtc: ctx.clock.now() }).where(eq(session.id, sessionId));
    await recomputeDerived(tx, ctx, row.profileId);
  });
}
