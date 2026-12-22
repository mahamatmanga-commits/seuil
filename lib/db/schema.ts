/**
 * Schéma métier. Aucune colonne propre à SQLite : uniquement les helpers de ./columns.
 * Chaque donnée utilisateur porte un profile_id : multi-profil et synchronisation possibles plus tard.
 *
 * Noms : `profile` plutôt que `user` et `workout_set` plutôt que `set`, car USER et SET sont des mots
 * réservés en SQL (Postgres compris).
 */
import { sql } from 'drizzle-orm';
import { EQUIPMENT, LOAD_MODES, MOVEMENT_PATTERNS, type Equipment, type MuscleGroup } from '../engine';
import {
  bool,
  civilDate,
  enumText,
  grams,
  id,
  index,
  int,
  json,
  primaryKey,
  str,
  table,
  uniqueIndex,
  utcMs,
} from './columns';

export const profile = table('profile', {
  id: id('id').primaryKey(),
  pseudo: str('pseudo').notNull(),
  unit: enumText('unit', ['kg', 'lb']).notNull(),
  timeZone: str('time_zone').notNull(),
  createdOn: civilDate('created_on').notNull(),
  createdAtUtc: utcMs('created_at_utc').notNull(),
  updatedAtUtc: utcMs('updated_at_utc').notNull(),
  sex: enumText('sex', ['female', 'male', 'other']),
  birthDate: civilDate('birth_date'),
  heightMm: int('height_mm'),
  restTimerSec: int('rest_timer_sec').notNull().default(120),
  restTimerEnabled: bool('rest_timer_enabled').notNull().default(true),
  /** Un seul titre équipé à la fois. */
  equippedTitleId: str('equipped_title_id'),
  /** Option d'affichage débloquée par le niveau. */
  emblemPulse: bool('emblem_pulse').notNull().default(false),
});

export const profileEquipment = table(
  'profile_equipment',
  {
    profileId: id('profile_id').notNull().references(() => profile.id, { onDelete: 'cascade' }),
    equipment: enumText('equipment', EQUIPMENT).notNull(),
  },
  (t) => [primaryKey({ columns: [t.profileId, t.equipment] })],
);

export const trackedExercise = table(
  'tracked_exercise',
  {
    profileId: id('profile_id').notNull().references(() => profile.id, { onDelete: 'cascade' }),
    exerciseId: id('exercise_id').notNull(),
    position: int('position').notNull(),
  },
  (t) => [primaryKey({ columns: [t.profileId, t.exerciseId] })],
);

/** Planning daté : changer de planning ne réécrit pas le passé. */
export const planningPeriod = table(
  'planning_period',
  {
    id: id('id').primaryKey(),
    profileId: id('profile_id').notNull().references(() => profile.id, { onDelete: 'cascade' }),
    since: civilDate('since').notNull(),
    weekdays: json<number[]>('weekdays').notNull(),
  },
  (t) => [uniqueIndex('planning_period_profile_since').on(t.profileId, t.since)],
);

/** Mode de pénalité daté (dur ou souple). */
export const modePeriod = table(
  'mode_period',
  {
    id: id('id').primaryKey(),
    profileId: id('profile_id').notNull().references(() => profile.id, { onDelete: 'cascade' }),
    since: civilDate('since').notNull(),
    mode: enumText('mode', ['hard', 'soft']).notNull(),
  },
  (t) => [uniqueIndex('mode_period_profile_since').on(t.profileId, t.since)],
);

/** Périodes de Veille (mode repos). */
export const restPeriod = table('rest_period', {
  id: id('id').primaryKey(),
  profileId: id('profile_id').notNull().references(() => profile.id, { onDelete: 'cascade' }),
  fromDate: civilDate('from_date').notNull(),
  toDate: civilDate('to_date'),
});

export const bodyweightLog = table(
  'bodyweight_log',
  {
    id: id('id').primaryKey(),
    profileId: id('profile_id').notNull().references(() => profile.id, { onDelete: 'cascade' }),
    measuredOn: civilDate('measured_on').notNull(),
    weightG: grams('weight_g').notNull(),
    loggedAtUtc: utcMs('logged_at_utc').notNull(),
  },
  (t) => [uniqueIndex('bodyweight_profile_day').on(t.profileId, t.measuredOn)],
);

/** Exercices : profile_id null pour la bibliothèque livrée, renseigné pour les exercices personnalisés. */
export const exercise = table(
  'exercise',
  {
    id: id('id').primaryKey(),
    profileId: id('profile_id').references(() => profile.id, { onDelete: 'cascade' }),
    name: str('name').notNull(),
    pattern: enumText('pattern', MOVEMENT_PATTERNS).notNull(),
    muscleGroups: json<MuscleGroup[]>('muscle_groups').notNull(),
    equipment: json<Equipment[]>('equipment').notNull(),
    loadMode: enumText('load_mode', LOAD_MODES).notNull(),
    unilateral: bool('unilateral').notNull(),
    rankable: bool('rankable').notNull(),
    standardId: str('standard_id'),
    variantOf: id('variant_of'),
    archived: bool('archived').notNull().default(false),
    createdAtUtc: utcMs('created_at_utc').notNull(),
  },
  (t) => [index('exercise_profile').on(t.profileId)],
);

/** Bornes du barème, recopiées depuis config/bareme pour l'export et un futur serveur. */
export const standard = table('standard', {
  id: str('id').primaryKey(),
  baremeVersion: str('bareme_version').notNull(),
  standardKey: str('standard_key').notNull(),
  sex: enumText('sex', ['female', 'male', 'other']),
  ageBand: str('age_band'),
  tier: str('tier').notNull(),
  boundCenti: int('bound_centi').notNull(),
  points: int('points').notNull(),
});

export const session = table(
  'session',
  {
    id: id('id').primaryKey(),
    profileId: id('profile_id').notNull().references(() => profile.id, { onDelete: 'cascade' }),
    startedAtUtc: utcMs('started_at_utc').notNull(),
    finishedAtUtc: utcMs('finished_at_utc'),
    civilDate: civilDate('civil_date').notNull(),
    timeZone: str('time_zone').notNull(),
    bodyweightG: grams('bodyweight_g'),
    status: enumText('status', ['inProgress', 'finished']).notNull(),
    origin: enumText('origin', ['live', 'backfill']).notNull(),
    feeling: int('feeling'),
    note: str('note'),
    currentExerciseId: id('current_exercise_id'),
    finishKey: str('finish_key'),
    updatedAtUtc: utcMs('updated_at_utc').notNull(),
  },
  (t) => [
    index('session_profile_date').on(t.profileId, t.civilDate),
    uniqueIndex('session_finish_key').on(t.finishKey),
    // Une seule séance en cours par profil.
    uniqueIndex('session_one_in_progress').on(t.profileId).where(sql`status = 'inProgress'`),
  ],
);

export const workoutSet = table(
  'workout_set',
  {
    id: id('id').primaryKey(),
    sessionId: id('session_id').notNull().references(() => session.id, { onDelete: 'cascade' }),
    profileId: id('profile_id').notNull(),
    exerciseId: id('exercise_id').notNull(),
    position: int('position').notNull(),
    kind: enumText('kind', ['working', 'warmup']).notNull(),
    loadG: grams('load_g'),
    reps: int('reps'),
    durationSec: int('duration_sec'),
    rpe: int('rpe'),
    note: str('note'),
    loggedAtUtc: utcMs('logged_at_utc').notNull(),
    updatedAtUtc: utcMs('updated_at_utc').notNull(),
    /** Toute performance est déclarative en solo ; prévu pour un futur « vérifié ». */
    verification: enumText('verification', ['declared', 'verified']).notNull().default('declared'),
  },
  (t) => [index('set_session').on(t.sessionId), index('set_profile_exercise').on(t.profileId, t.exerciseId)],
);

/** Cache des records, recalculé depuis le journal après chaque modification. */
export const personalRecord = table(
  'personal_record',
  {
    profileId: id('profile_id').notNull().references(() => profile.id, { onDelete: 'cascade' }),
    exerciseId: id('exercise_id').notNull(),
    metric: enumText('metric', ['index', 'reps', 'duration']).notNull(),
    valueNum: str('value_num').notNull(),
    valueDen: str('value_den').notNull(),
    setId: id('set_id').notNull(),
    sessionId: id('session_id').notNull(),
    civilDate: civilDate('civil_date').notNull(),
    loadG: grams('load_g'),
    reps: int('reps'),
    bestLoadG: grams('best_load_g'),
  },
  (t) => [primaryKey({ columns: [t.profileId, t.exerciseId] })],
);

/** Score du jour, recalculé et stocké chaque jour : jamais calculé à la volée dans l'interface. */
export const scoreSnapshot = table(
  'score_snapshot',
  {
    profileId: id('profile_id').notNull().references(() => profile.id, { onDelete: 'cascade' }),
    civilDate: civilDate('civil_date').notNull(),
    baremeVersion: str('bareme_version').notNull(),
    globalStatus: enumText('global_status', ['complete', 'provisional', 'awaiting']).notNull(),
    rawPoints: int('raw_points'),
    currentPoints: int('current_points'),
    components: json<Record<string, number | null>>('components').notNull(),
    movements: json<Record<string, number | null>>('movements').notNull(),
    tier: str('tier'),
    sealTier: str('seal_tier'),
    trialTarget: str('trial_target'),
  },
  (t) => [primaryKey({ columns: [t.profileId, t.civilDate] })],
);

export const appMeta = table('app_meta', {
  key: str('key').primaryKey(),
  value: str('value').notNull(),
});

/** Sauvegardes de secours prises avant un import. */
export const backup = table('backup', {
  id: id('id').primaryKey(),
  createdAtUtc: utcMs('created_at_utc').notNull(),
  reason: str('reason').notNull(),
  payload: str('payload').notNull(),
});

/** Événements déjà montrés par la Vigie : une animation vue n'est jamais rejouée. */
export const seenEvent = table(
  'seen_event',
  {
    profileId: id('profile_id').notNull().references(() => profile.id, { onDelete: 'cascade' }),
    eventId: str('event_id').notNull(),
    seenAtUtc: utcMs('seen_at_utc').notNull(),
  },
  (t) => [primaryKey({ columns: [t.profileId, t.eventId] })],
);

/**
 * Directives générées (quotidiennes, hebdomadaires, zone rouge). La quête complète est gardée en JSON ;
 * une seule directive active par profil, période et emplacement.
 */
export const quest = table(
  'quest',
  {
    id: str('id').primaryKey(),
    profileId: id('profile_id').notNull().references(() => profile.id, { onDelete: 'cascade' }),
    questKey: str('quest_key').notNull(),
    periodKey: str('period_key').notNull(),
    civilDate: civilDate('civil_date').notNull(),
    slot: enumText('slot', ['main', 'secondary', 'optional', 'weekly1', 'weekly2', 'penalty', 'portal']).notNull(),
    templateId: str('template_id').notNull(),
    status: enumText('status', ['active', 'replaced']).notNull(),
    generatedAtUtc: utcMs('generated_at_utc').notNull(),
    payload: json<Record<string, unknown>>('payload').notNull(),
  },
  (t) => [
    index('quest_profile_date').on(t.profileId, t.civilDate),
    uniqueIndex('quest_one_active_per_slot').on(t.profileId, t.periodKey, t.slot).where(sql`status = 'active'`),
  ],
);

/**
 * Registre des validations : déclaratives et horodatées, manuelles identifiées comme telles.
 * La clé (profil, période, emplacement) est unique : un seul gain par emplacement, quoi qu'il arrive.
 */
export const questCompletion = table('quest_completion', {
  questKey: str('quest_key').primaryKey(),
  profileId: id('profile_id').notNull().references(() => profile.id, { onDelete: 'cascade' }),
  questId: str('quest_id').notNull(),
  templateId: str('template_id').notNull(),
  slot: enumText('slot', ['main', 'secondary', 'optional', 'weekly1', 'weekly2', 'penalty', 'portal']).notNull(),
  periodKey: str('period_key').notNull(),
  civilDate: civilDate('civil_date').notNull(),
  completedAtUtc: utcMs('completed_at_utc').notNull(),
  validation: enumText('validation', ['log', 'manual']).notNull(),
  rewardXp: int('reward_xp').notNull(),
});

/** Passage dans une faille : une séance dédiée, sa cible figée à l'entrée, son résultat. */
export const dungeonRun = table(
  'dungeon_run',
  {
    id: id('id').primaryKey(),
    profileId: id('profile_id').notNull().references(() => profile.id, { onDelete: 'cascade' }),
    dungeonId: str('dungeon_id').notNull(),
    sessionId: id('session_id').notNull().references(() => session.id, { onDelete: 'cascade' }),
    status: enumText('status', ['inProgress', 'cleared', 'failed']).notNull(),
    target: json<Record<string, unknown>>('target').notNull(),
    measured: int('measured'),
    weekKey: str('week_key').notNull(),
    startedAtUtc: utcMs('started_at_utc').notNull(),
    finishedAtUtc: utcMs('finished_at_utc'),
  },
  (t) => [index('dungeon_run_profile').on(t.profileId), uniqueIndex('dungeon_run_session').on(t.sessionId)],
);

/** Titres, recopiés depuis config/titles.json. */
export const title = table('title', {
  id: str('id').primaryKey(),
  name: str('name').notNull(),
  description: str('description').notNull(),
  condition: json<Record<string, unknown>>('condition').notNull(),
});

export const unlockedTitle = table(
  'unlocked_title',
  {
    profileId: id('profile_id').notNull().references(() => profile.id, { onDelete: 'cascade' }),
    titleId: str('title_id').notNull(),
    unlockedAtUtc: utcMs('unlocked_at_utc').notNull(),
  },
  (t) => [primaryKey({ columns: [t.profileId, t.titleId] })],
);
