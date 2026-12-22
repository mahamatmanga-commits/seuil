/**
 * Export JSON complet et versionné ; import avec validation, aperçu, sauvegarde de secours
 * et confirmation avant remplacement. Un fichier invalide laisse les données intactes.
 */
import { asc, desc, eq, isNotNull } from 'drizzle-orm';
import { createInsertSchema } from 'drizzle-zod';
import { z } from 'zod';
import { parseCivilDate, validatePlanning } from '../engine';
import {
  appMeta,
  backup,
  bodyweightLog,
  exercise,
  modePeriod,
  personalRecord,
  planningPeriod,
  profile,
  profileEquipment,
  restPeriod,
  dungeonRun,
  quest,
  questCompletion,
  scoreSnapshot,
  unlockedTitle,
  seenEvent,
  session,
  trackedExercise,
  workoutSet,
} from '../db/schema';
import { MIGRATIONS } from '../db/migrations.generated';
import { ServiceError, type Q, type ServiceContext } from './context';
import { recomputeDerived } from './derived';
import { ACTIVE_PROFILE_KEY } from './profile';

export const EXPORT_FORMAT = 'seuil-export';
export const EXPORT_VERSION = 1;

/** Tables exportées, dans l'ordre d'insertion (parents d'abord). Les données dérivées sont recalculées. */
const TABLES = {
  profile,
  profileEquipment,
  trackedExercise,
  planningPeriod,
  modePeriod,
  restPeriod,
  bodyweightLog,
  exercise,
  session,
  workoutSet,
  seenEvent,
  quest,
  questCompletion,
  dungeonRun,
  unlockedTitle,
} as const;
type TableName = keyof typeof TABLES;
const TABLE_NAMES = Object.keys(TABLES) as TableName[];

type Rows = { [K in TableName]: (typeof TABLES)[K]['$inferSelect'][] };

export interface ExportFile {
  readonly format: typeof EXPORT_FORMAT;
  readonly version: number;
  readonly exportedAtUtc: number;
  readonly app: { readonly name: string; readonly baremeVersion: string; readonly schema: string };
  readonly notice: string;
  readonly data: Rows;
}

const civil = z.string().refine((s) => parseCivilDate(s) !== null, 'date civile invalide');
const weekdays = z.array(z.number().int().min(1).max(7));

interface RowSchema {
  safeParse(
    value: unknown,
  ): { success: true; data: unknown } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } };
}

/** Schémas de lignes générés depuis le schéma Drizzle, complétés des contrôles métier. */
const rowSchemas: Record<TableName, RowSchema> = {
  profile: createInsertSchema(profile, { createdOn: civil, birthDate: civil.nullable() }),
  profileEquipment: createInsertSchema(profileEquipment),
  trackedExercise: createInsertSchema(trackedExercise),
  planningPeriod: createInsertSchema(planningPeriod, { since: civil, weekdays }),
  modePeriod: createInsertSchema(modePeriod, { since: civil }),
  restPeriod: createInsertSchema(restPeriod, { fromDate: civil, toDate: civil.nullable() }),
  bodyweightLog: createInsertSchema(bodyweightLog, { measuredOn: civil, weightG: z.number().int().min(1).max(400_000) }),
  exercise: createInsertSchema(exercise, {
    profileId: z.string().min(1),
    muscleGroups: z.array(z.string()),
    equipment: z.array(z.string()),
  }),
  session: createInsertSchema(session, { civilDate: civil }),
  workoutSet: createInsertSchema(workoutSet),
  seenEvent: createInsertSchema(seenEvent),
  quest: createInsertSchema(quest, { civilDate: civil, payload: z.record(z.string(), z.unknown()) }),
  questCompletion: createInsertSchema(questCompletion, { civilDate: civil, rewardXp: z.number().int().min(0).max(1000) }),
  dungeonRun: createInsertSchema(dungeonRun, { target: z.record(z.string(), z.unknown()) }),
  unlockedTitle: createInsertSchema(unlockedTitle),
} as unknown as Record<TableName, RowSchema>;

/** Tables apparues après la version 1 du format : absentes d'un ancien export, elles valent []. */
const OPTIONAL_TABLES = new Set<TableName>(['seenEvent', 'quest', 'questCompletion', 'dungeonRun', 'unlockedTitle']);

const envelope = z.object({
  format: z.literal(EXPORT_FORMAT),
  version: z.number().int(),
  exportedAtUtc: z.number(),
  data: z.record(z.string(), z.array(z.unknown())),
});

/* ───────────────────────────── Export ───────────────────────────── */

function sortRows<T>(rows: T[]): T[] {
  return rows.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
}

export async function exportData(ctx: ServiceContext, q: Q = ctx.db): Promise<ExportFile> {
  const data = {} as Rows;
  for (const name of TABLE_NAMES) {
    const t = TABLES[name];
    const rows: unknown[] =
      name === 'exercise'
        ? await q.select().from(exercise).where(isNotNull(exercise.profileId))
        : await q.select().from(t as typeof profile);
    (data as Record<string, unknown[]>)[name] = sortRows(rows);
  }
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAtUtc: ctx.clock.now(),
    app: {
      name: ctx.config.lore.app.name,
      baremeVersion: ctx.config.bareme.version,
      schema: MIGRATIONS[MIGRATIONS.length - 1]!.tag,
    },
    notice: 'Données locales à l’appareil qui les a exportées. Les scores, records et instantanés sont recalculés à l’import.',
    data,
  };
}

export async function exportJson(ctx: ServiceContext): Promise<string> {
  return JSON.stringify(await exportData(ctx), null, 2);
}

/* ───────────────────────────── Validation ───────────────────────────── */

export interface ImportPreview {
  readonly exportedAtUtc: number;
  readonly profiles: readonly {
    readonly pseudo: string;
    readonly sessions: number;
    readonly sets: number;
    readonly firstDate: string | null;
    readonly lastDate: string | null;
  }[];
  readonly counts: Readonly<Record<string, number>>;
}

export type ImportCheck =
  | { readonly ok: true; readonly preview: ImportPreview; readonly rows: Rows }
  | { readonly ok: false; readonly errors: readonly string[] };

const MAX_ERRORS = 20;

export async function validateImport(ctx: ServiceContext, text: string): Promise<ImportCheck> {
  const errors: string[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, errors: ['Le fichier n’est pas un JSON lisible.'] };
  }
  const head = envelope.safeParse(parsed);
  if (!head.success) return { ok: false, errors: ['Ce fichier n’est pas un export SEUIL.'] };
  if (head.data.version > EXPORT_VERSION) {
    return { ok: false, errors: [`Export en version ${head.data.version}, trop récente pour cette application.`] };
  }
  if (head.data.version < 1) return { ok: false, errors: ['Version d’export inconnue.'] };

  const rows = {} as Rows;
  for (const name of TABLE_NAMES) {
    const raw = head.data.data[name] ?? (OPTIONAL_TABLES.has(name) ? [] : undefined);
    if (raw === undefined) {
      errors.push(`Table ${name} absente.`);
      continue;
    }
    const list: unknown[] = [];
    raw.forEach((value, i) => {
      const r = rowSchemas[name].safeParse(value);
      if (r.success) list.push(r.data);
      else if (errors.length < MAX_ERRORS) {
        errors.push(`${name}[${i}] › ${r.error.issues.map((x) => `${x.path.map(String).join('.')} : ${x.message}`).join(' ; ')}`);
      }
    });
    (rows as Record<string, unknown[]>)[name] = list;
  }
  if (errors.length > 0) return { ok: false, errors };

  // Cohérence : identifiants uniques, références existantes, une seule séance en cours par profil.
  const unique = (name: string, keys: string[]) => {
    const seen = new Set<string>();
    for (const k of keys) {
      if (seen.has(k)) errors.push(`${name} : identifiant en double ${k}`);
      seen.add(k);
    }
  };
  unique('profile', rows.profile.map((r) => r.id));
  unique('session', rows.session.map((r) => r.id));
  unique('workoutSet', rows.workoutSet.map((r) => r.id));
  unique('exercise', rows.exercise.map((r) => r.id));
  const profiles = new Set(rows.profile.map((r) => r.id));
  const owned = (name: string, list: readonly { profileId: string | null }[]) => {
    for (const r of list) if (r.profileId === null || !profiles.has(r.profileId)) errors.push(`${name} : profil inconnu ${r.profileId}`);
  };
  owned('profileEquipment', rows.profileEquipment);
  owned('trackedExercise', rows.trackedExercise);
  owned('planningPeriod', rows.planningPeriod);
  owned('modePeriod', rows.modePeriod);
  owned('restPeriod', rows.restPeriod);
  owned('bodyweightLog', rows.bodyweightLog);
  owned('exercise', rows.exercise);
  owned('session', rows.session);
  owned('workoutSet', rows.workoutSet);
  owned('seenEvent', rows.seenEvent);
  owned('quest', rows.quest);
  owned('questCompletion', rows.questCompletion);
  unique('quest', rows.quest.map((r) => r.id));
  unique('questCompletion', rows.questCompletion.map((r) => r.questKey));
  owned('dungeonRun', rows.dungeonRun);
  owned('unlockedTitle', rows.unlockedTitle);
  const builtIn = new Set(ctx.config.exerciseList.map((e) => e.id as string));
  const exercises = new Set([...builtIn, ...rows.exercise.map((r) => r.id)]);
  for (const r of rows.exercise) if (builtIn.has(r.id)) errors.push(`exercise : ${r.id} remplace un exercice livré`);
  for (const r of rows.trackedExercise) if (!exercises.has(r.exerciseId)) errors.push(`trackedExercise : exercice inconnu ${r.exerciseId}`);
  const sessionsById = new Map(rows.session.map((r) => [r.id, r]));
  for (const r of rows.dungeonRun) if (!sessionsById.has(r.sessionId)) errors.push(`dungeonRun : séance inconnue ${r.sessionId}`);
  for (const r of rows.workoutSet) {
    const s = sessionsById.get(r.sessionId);
    if (s === undefined) errors.push(`workoutSet : séance inconnue ${r.sessionId}`);
    else if (s.profileId !== r.profileId) errors.push(`workoutSet : profil incohérent pour ${r.id}`);
    if (!exercises.has(r.exerciseId)) errors.push(`workoutSet : exercice inconnu ${r.exerciseId}`);
  }
  for (const p of profiles) {
    if (rows.session.filter((s) => s.profileId === p && s.status === 'inProgress').length > 1) {
      errors.push('session : plusieurs séances en cours pour un même profil');
    }
  }
  for (const r of rows.planningPeriod) {
    if (validatePlanning(r.weekdays, ctx.config.balance.guards.maxTrainingDaysPer7) !== null) errors.push(`planningPeriod : planning invalide ${r.id}`);
  }
  if (errors.length > 0) return { ok: false, errors: errors.slice(0, MAX_ERRORS) };

  const counts = Object.fromEntries(TABLE_NAMES.map((n) => [n, rows[n].length]));
  const preview: ImportPreview = {
    exportedAtUtc: head.data.exportedAtUtc,
    counts,
    profiles: rows.profile.map((p) => {
      const mine = rows.session.filter((s) => s.profileId === p.id);
      const dates = mine.map((s) => s.civilDate).sort();
      return {
        pseudo: p.pseudo,
        sessions: mine.length,
        sets: rows.workoutSet.filter((s) => s.profileId === p.id).length,
        firstDate: dates[0] ?? null,
        lastDate: dates.at(-1) ?? null,
      };
    }),
  };
  return { ok: true, preview, rows };
}

/* ───────────────────────────── Remplacement ───────────────────────────── */

export async function clearUserData(q: Q): Promise<void> {
  await q.delete(unlockedTitle);
  await q.delete(dungeonRun);
  await q.delete(questCompletion);
  await q.delete(quest);
  await q.delete(seenEvent);
  await q.delete(workoutSet);
  await q.delete(session);
  await q.delete(personalRecord);
  await q.delete(scoreSnapshot);
  await q.delete(bodyweightLog);
  await q.delete(restPeriod);
  await q.delete(modePeriod);
  await q.delete(planningPeriod);
  await q.delete(trackedExercise);
  await q.delete(profileEquipment);
  await q.delete(exercise).where(isNotNull(exercise.profileId));
  await q.delete(profile);
  await q.delete(appMeta).where(eq(appMeta.key, ACTIVE_PROFILE_KEY));
}

export interface ImportResult {
  readonly backupId: string;
  readonly preview: ImportPreview;
  readonly activeProfileId: string | null;
}

/**
 * Remplace toutes les données par celles du fichier, après sauvegarde de secours des données actuelles.
 * Tout se fait dans une transaction : en cas d'échec, rien n'a changé.
 */
export async function importReplace(ctx: ServiceContext, text: string, reason = 'Avant import'): Promise<ImportResult> {
  const check = await validateImport(ctx, text);
  if (!check.ok) throw new ServiceError('invalidImport', 'Import refusé : le fichier est invalide.', check.errors);
  const backupId = ctx.newId();
  let activeProfileId: string | null = null;
  await ctx.db.transaction(async (tx) => {
    const current = await exportData(ctx, tx);
    await tx.insert(backup).values({ id: backupId, createdAtUtc: ctx.clock.now(), reason, payload: JSON.stringify(current) });
    await clearUserData(tx);
    for (const name of TABLE_NAMES) {
      const list = check.rows[name];
      for (let i = 0; i < list.length; i += 200) {
        await tx.insert(TABLES[name] as typeof profile).values(list.slice(i, i + 200) as never);
      }
    }
    activeProfileId = check.rows.profile[0]?.id ?? null;
    if (activeProfileId !== null) {
      await tx.insert(appMeta).values({ key: ACTIVE_PROFILE_KEY, value: activeProfileId });
      for (const p of check.rows.profile) await recomputeDerived(tx, ctx, p.id);
    }
  });
  return { backupId, preview: check.preview, activeProfileId };
}

export interface BackupInfo {
  readonly id: string;
  readonly createdAtUtc: number;
  readonly reason: string;
  readonly sizeBytes: number;
}

export async function listBackups(ctx: ServiceContext): Promise<BackupInfo[]> {
  const rows = await ctx.db.select().from(backup).orderBy(desc(backup.createdAtUtc), asc(backup.id));
  return rows.map((r) => ({ id: r.id, createdAtUtc: r.createdAtUtc, reason: r.reason, sizeBytes: r.payload.length }));
}

export async function getBackup(ctx: ServiceContext, backupId: string): Promise<string> {
  const rows = await ctx.db.select().from(backup).where(eq(backup.id, backupId));
  if (rows[0] === undefined) throw new ServiceError('notFound', 'Sauvegarde introuvable');
  return rows[0].payload;
}
