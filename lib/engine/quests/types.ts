/**
 * Quêtes (« Directives ») : générées localement par des règles déterministes,
 * jamais par un modèle de langage.
 */
import type {
  CivilDate,
  Equipment,
  ExerciseCatalog,
  ExerciseId,
  Grams,
  MuscleGroup,
  ProfileId,
  SessionFacts,
  TimeZone,
  UtcMs,
  Xp,
} from '../types';
import type { StatBlock, StatId } from '../stats/stats';
import type { MassUnit } from '../units/mass';

export type QuestType = 'training' | 'habit' | 'comparison' | 'preparation';
export const DAILY_SLOTS = ['main', 'secondary', 'optional'] as const;
export type DailySlot = (typeof DAILY_SLOTS)[number];
/** 'portal' : défi bonus d'une brèche, valable 24 h, XP double hors plafond quotidien. */
export type QuestSlot = DailySlot | 'weekly1' | 'weekly2' | 'penalty' | 'portal';
export type DayType = 'discovery' | 'planned' | 'plannedWithHistory' | 'rest' | 'comeback';
/** 'log' : déduite du journal (lui-même déclaratif). 'declaration' : seule une validation manuelle la clôt. */
export type Verification = 'log' | 'declaration';

/** Condition vérifiable, paramètres résolus. */
export type QuestCondition =
  | { readonly kind: 'finishSessions'; readonly count: number; readonly minSets: number }
  | { readonly kind: 'groupSets'; readonly group: MuscleGroup; readonly sets: number }
  | { readonly kind: 'exerciseReps'; readonly exerciseId: ExerciseId; readonly reps: number }
  | { readonly kind: 'matchPerformance'; readonly exerciseId: ExerciseId; readonly loadG: Grams; readonly reps: number }
  | { readonly kind: 'repsAtLoad'; readonly exerciseId: ExerciseId; readonly loadG: Grams; readonly reps: number }
  | { readonly kind: 'rankedSet'; readonly exerciseId: ExerciseId }
  | { readonly kind: 'sessionDensity'; readonly maxMinutes: number; readonly minSets: number }
  | { readonly kind: 'cardioMinutes'; readonly minutes: number }
  | { readonly kind: 'warmupSets'; readonly count: number }
  | { readonly kind: 'sessionFeeling' }
  | { readonly kind: 'backfillSets'; readonly count: number }
  | { readonly kind: 'declaration' }
  | { readonly kind: 'weekSessions'; readonly count: number }
  | { readonly kind: 'weekGroups'; readonly count: number }
  | { readonly kind: 'weekMainQuests'; readonly count: number }
  | { readonly kind: 'weekFeelings'; readonly count: number }
  | { readonly kind: 'weekRankedMovements'; readonly count: number };

/** Manière de paramétrer un modèle quotidien. */
export type DailyBuild =
  | { readonly kind: 'finishSession'; readonly minSets: number }
  | { readonly kind: 'groupSets'; readonly sets: number }
  | { readonly kind: 'exerciseReps'; readonly sets: number; readonly defaultReps: number }
  | { readonly kind: 'matchPrevious' }
  | { readonly kind: 'oneMoreRep' }
  | { readonly kind: 'rankedSet' }
  | { readonly kind: 'density'; readonly maxMinutes: number; readonly minSets: number }
  | { readonly kind: 'cardio'; readonly minutes: number }
  | { readonly kind: 'warmup'; readonly count: number }
  | { readonly kind: 'feeling' }
  | { readonly kind: 'backfill'; readonly count: number }
  | { readonly kind: 'declaration'; readonly needsHistory: boolean };

export type WeeklyBuild =
  | { readonly kind: 'weekSessions' }
  | { readonly kind: 'weekGroups'; readonly count: number }
  | { readonly kind: 'weekMainQuests'; readonly count: number }
  | { readonly kind: 'weekFeelings' }
  | { readonly kind: 'weekRankedMovements'; readonly count: number };

export interface QuestTexts {
  readonly title: string;
  readonly condition: string;
  /** Pourquoi elle a été choisie, en une phrase. */
  readonly reason: string;
}

export interface DailyTemplate {
  readonly id: string;
  readonly type: QuestType;
  readonly slots: readonly DailySlot[];
  readonly dayTypes: readonly DayType[];
  /** Journées où ce modèle passe avant la priorité des statistiques (la première séance, un jour de découverte). */
  readonly firstOn?: readonly DayType[];
  readonly stats: readonly StatId[];
  /** Le niveau débloque les types de quêtes. */
  readonly minLevel: number;
  /** Temps estimé. Les quêtes liées à la séance partagent son temps. */
  readonly minutes: number;
  readonly sessionBound: boolean;
  /** Peut servir de directive de zone rouge : habitude ou préparation courte, jamais d'effort physique. */
  readonly penaltyEligible: boolean;
  readonly build: DailyBuild;
  readonly text: QuestTexts;
}

export interface WeeklyTemplate {
  readonly id: string;
  readonly type: QuestType;
  readonly stats: readonly StatId[];
  readonly minLevel: number;
  readonly build: WeeklyBuild;
  readonly text: QuestTexts;
}

export interface GroupLabel {
  /** « Dos », « Pectoraux ». */
  readonly label: string;
  /** « le dos », « les pectoraux ». */
  readonly phrase: string;
  /** « du dos », « des pectoraux ». */
  readonly of: string;
}

export interface GeneratorTexts {
  /** « Cible {stat}, ta statistique la plus basse ». */
  readonly weakestStat: string;
  /** « Cible {stat}, pas encore mesurée ». */
  readonly unmeasuredStat: string;
  /** « il y a {days} j ». */
  readonly sinceDays: string;
  /** « jamais ». */
  readonly sinceNever: string;
  readonly separator: string;
  /** Raison affichée sur le défi d'une brèche. */
  readonly portalReason: string;
}

export interface QuestCatalog {
  readonly daily: readonly DailyTemplate[];
  readonly weekly: readonly WeeklyTemplate[];
  readonly groups: Readonly<Record<MuscleGroup, GroupLabel>>;
  readonly statLabels: Readonly<Record<StatId, string>>;
  readonly texts: GeneratorTexts;
}

export interface QuestRules {
  readonly rewards: {
    readonly main: number;
    readonly secondary: number;
    readonly optional: number;
    readonly weekly: number;
    readonly penalty: number;
  };
  readonly maxDailyMinutes: number;
  readonly avoidRepeatDays: number;
  readonly historyMinSessions: number;
  readonly comebackAfterDays: number;
  readonly penaltyMaxMinutes: number;
  readonly recoveryHours: number;
  readonly maxTrainingDaysPer7: number;
  readonly repsDivisor: number;
  readonly maxRankedReps: number;
  /** Ordre de départage des statistiques à égalité (null compris). */
  readonly statTieOrder: readonly StatId[];
}

export interface GeneratedQuest {
  /** Identifiant stable : mêmes entrées, même identifiant. */
  readonly id: string;
  /** Clé de récompense unique (profil, période, emplacement) : un seul gain par emplacement. */
  readonly key: string;
  readonly profileId: ProfileId;
  /** Date civile, ou 'week:AAAA-MM-JJ' (lundi) pour les hebdomadaires. */
  readonly periodKey: string;
  readonly civilDate: CivilDate;
  readonly slot: QuestSlot;
  readonly reroll: number;
  readonly templateId: string;
  readonly type: QuestType;
  readonly verification: Verification;
  readonly condition: QuestCondition;
  readonly target: number;
  readonly rewardXp: Xp;
  readonly deadlineUtc: UtcMs;
  readonly title: string;
  readonly conditionText: string;
  readonly reason: string;
  readonly minutes: number;
  readonly sessionBound: boolean;
  readonly stats: readonly StatId[];
}

export interface DailyContext {
  readonly profileId: ProfileId;
  readonly date: CivilDate;
  /** Instant de génération (premier lancement de la journée) : base de la règle des 48 h. */
  readonly now: UtcMs;
  readonly timeZone: TimeZone;
  readonly unit: MassUnit;
  readonly level: number;
  /** Jours ISO prévus, en vigueur aujourd'hui. */
  readonly plannedWeekdays: readonly number[];
  /** Séance choisie pour aujourd'hui, si l'utilisateur en a choisi une. */
  readonly todayPlan: readonly ExerciseId[] | null;
  /** Exercices suivis : le programme. */
  readonly program: readonly ExerciseId[];
  readonly equipment: ReadonlySet<Equipment>;
  readonly exercises: ExerciseCatalog;
  readonly sessions: readonly SessionFacts[];
  readonly stats: StatBlock;
  /** Quêtes des jours précédents, pour éviter les répétitions. */
  readonly recent: readonly { readonly date: CivilDate; readonly templateId: string }[];
  /** Modèles déjà montrés aujourd'hui par emplacement (avant remplacement). */
  readonly shownToday: Readonly<Partial<Record<DailySlot, readonly string[]>>>;
  /** Quêtes conservées telles quelles (accomplies, ou non remplacées), zone rouge comprise. */
  readonly kept: Readonly<Partial<Record<DailySlot | 'penalty', GeneratedQuest>>>;
  readonly rerolls: Readonly<Partial<Record<DailySlot, number>>>;
  readonly restMode: boolean;
  readonly penaltyActive: boolean;
}

export interface DailyPlan {
  readonly date: CivilDate;
  readonly dayType: DayType;
  /** Veille : tout est gelé, aucune quête. */
  readonly frozen: boolean;
  readonly quests: readonly GeneratedQuest[];
  readonly totalMinutes: number;
}
