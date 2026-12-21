/**
 * Bibliothèque d'exercices : livrée (config/exercises.json) et personnalisée par profil.
 * Un exercice personnalisé n'a pas de barème : records, courbes et quêtes, sans score de rang.
 */
import { and, eq, isNull, or } from 'drizzle-orm';
import {
  EQUIPMENT,
  LOAD_MODES,
  MOVEMENT_PATTERNS,
  MUSCLE_GROUPS,
  type Equipment,
  type LoadMode,
  type MovementPattern,
  type MuscleGroup,
} from '../engine';
import { exercise } from '../db/schema';
import { ServiceError, type ServiceContext } from './context';
import { getProfileRow } from './facts';

export interface ExerciseView {
  readonly id: string;
  readonly name: string;
  readonly pattern: MovementPattern;
  readonly muscleGroups: readonly MuscleGroup[];
  readonly equipment: readonly Equipment[];
  readonly loadMode: LoadMode;
  /** Comment saisir la charge : « Barre comprise », « Par haltère »… */
  readonly loadHint: string;
  readonly unilateral: boolean;
  readonly rankable: boolean;
  readonly standardId: string | null;
  readonly variantOf: string | null;
  readonly custom: boolean;
  readonly archived: boolean;
}

export function toExerciseView(ctx: ServiceContext, row: typeof exercise.$inferSelect): ExerciseView {
  return {
    id: row.id,
    name: row.name,
    pattern: row.pattern,
    muscleGroups: row.muscleGroups,
    equipment: row.equipment,
    loadMode: row.loadMode,
    loadHint: ctx.config.lore.loadModes[row.loadMode],
    unilateral: row.unilateral,
    rankable: row.rankable,
    standardId: row.standardId,
    variantOf: row.variantOf,
    custom: row.profileId !== null,
    archived: row.archived,
  };
}

export async function listExercises(ctx: ServiceContext, profileId: string, includeArchived = false): Promise<ExerciseView[]> {
  const rows = await ctx.db
    .select()
    .from(exercise)
    .where(or(isNull(exercise.profileId), eq(exercise.profileId, profileId)));
  return rows
    .filter((r) => includeArchived || !r.archived)
    .map((r) => toExerciseView(ctx, r))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

export interface CustomExerciseInput {
  readonly name: string;
  readonly pattern: MovementPattern;
  readonly muscleGroups: readonly MuscleGroup[];
  readonly equipment: readonly Equipment[];
  readonly loadMode: LoadMode;
  readonly unilateral: boolean;
  readonly variantOf: string | null;
}

function oneOf<T extends string>(values: readonly T[], value: string, what: string): T {
  if (!(values as readonly string[]).includes(value)) throw new ServiceError('invalidInput', `${what} invalide : ${value}`);
  return value as T;
}

export async function createCustomExercise(ctx: ServiceContext, profileId: string, input: CustomExerciseInput): Promise<ExerciseView> {
  await getProfileRow(ctx.db, profileId);
  const name = input.name.trim();
  if (name.length === 0 || name.length > 60) throw new ServiceError('invalidInput', 'Le nom doit faire entre 1 et 60 caractères.');
  const pattern = oneOf(MOVEMENT_PATTERNS, input.pattern, 'Mouvement');
  const loadMode = oneOf(LOAD_MODES, input.loadMode, 'Mode de charge');
  const muscleGroups = [...new Set(input.muscleGroups.map((g) => oneOf(MUSCLE_GROUPS, g, 'Groupe musculaire')))];
  const equipment = [...new Set(input.equipment.map((e) => oneOf(EQUIPMENT, e, 'Matériel')))];
  if (pattern !== 'cardio' && muscleGroups.length === 0) throw new ServiceError('invalidInput', 'Choisis au moins un groupe musculaire.');
  if (input.variantOf !== null) {
    const parent = await ctx.db
      .select({ id: exercise.id })
      .from(exercise)
      .where(and(eq(exercise.id, input.variantOf), or(isNull(exercise.profileId), eq(exercise.profileId, profileId))));
    if (parent[0] === undefined) throw new ServiceError('invalidInput', 'Exercice de référence inconnu.');
  }
  const row = {
    id: ctx.newId(),
    profileId,
    name,
    pattern,
    muscleGroups,
    equipment,
    loadMode,
    unilateral: input.unilateral,
    rankable: false,
    standardId: null,
    variantOf: input.variantOf,
    archived: false,
    createdAtUtc: ctx.clock.now(),
  };
  await ctx.db.insert(exercise).values(row);
  return toExerciseView(ctx, row);
}

/** Archive un exercice personnalisé : il disparaît des listes mais le journal le garde. */
export async function archiveExercise(ctx: ServiceContext, profileId: string, exerciseId: string, archived: boolean): Promise<void> {
  const rows = await ctx.db
    .select()
    .from(exercise)
    .where(and(eq(exercise.id, exerciseId), eq(exercise.profileId, profileId)));
  if (rows[0] === undefined) throw new ServiceError('notFound', 'Exercice personnalisé introuvable');
  await ctx.db.update(exercise).set({ archived }).where(eq(exercise.id, exerciseId));
}
