/**
 * Types du moteur de jeu.
 *
 * Règles de lib/engine :
 *  - aucun import hors de lib/engine (ni React, ni Next, ni base de données, ni bibliothèque) ;
 *  - aucune lecture de l'heure : la date, l'instant et le fuseau sont toujours fournis ;
 *  - quantités entières marquées (grammes, centièmes, points, ms UTC) ;
 *  - calcul du score en fractions BigInt exactes, un seul arrondi à la fin.
 */

/* ═══════════════════════════════ Unités marquées ═══════════════════════════════ */

declare const brand: unique symbol;
export type Brand<T, B extends string> = T & { readonly [brand]: B };

/** Entier ≥ 0. Toute charge et tout poids de corps sont stockés en grammes. */
export type Grams = Brand<number, 'Grams'>;
/** Ratio × 100, entier : la borne 0,40 du barème s'écrit 40. */
export type Centi = Brand<number, 'Centi'>;
/** Entier de 0 à 1 000. */
export type Points = Brand<number, 'Points'>;
/** Points d'expérience : jamais convertis en score, ni l'inverse. */
export type Xp = Brand<number, 'Xp'>;
/** Instant absolu, epoch en millisecondes UTC. */
export type UtcMs = Brand<number, 'UtcMs'>;
/** Date civile 'AAAA-MM-JJ' dans le fuseau utilisé pour l'attribution. */
export type CivilDate = Brand<string, 'CivilDate'>;
/** Fuseau IANA, ex. 'Europe/Paris'. */
export type TimeZone = Brand<string, 'TimeZone'>;

export type ProfileId = Brand<string, 'ProfileId'>;
export type SessionId = Brand<string, 'SessionId'>;
export type SetId = Brand<string, 'SetId'>;
export type ExerciseId = Brand<string, 'ExerciseId'>;
/** Clé d'un barème, ex. 'bench.barbell'. */
export type StandardId = Brand<string, 'StandardId'>;
/** Clé d'un axe du score global, ex. 'push'. */
export type AxisId = Brand<string, 'AxisId'>;

/** Rationnel exact, dénominateur > 0, toujours réduit. 557,5 = { num: 1115n, den: 2n }. */
export interface Fraction {
  readonly num: bigint;
  readonly den: bigint;
}

/* ═══════════════════════════════ Rangs ═══════════════════════════════ */

export const TIERS = ['E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS'] as const;
export type Tier = (typeof TIERS)[number];
/** III → II → I dans le sens de la progression. SSS n'a pas de division. */
export const DIVISIONS = ['III', 'II', 'I'] as const;
export type Division = (typeof DIVISIONS)[number];

/* ═══════════════════════════════ Barème (config) ═══════════════════════════════ */

/**
 * Mesure d'une série. v1 : 'loadRatio' uniquement (indice de jeu / poids de corps).
 * Un barème pour une variante qui se mesure pareil = une entrée de config, zéro code.
 * Une nouvelle mesure = un membre de cette union et une fonction, sans réécriture.
 */
export interface ScoreMeasure {
  readonly kind: 'loadRatio';
  /** Indice de jeu : charge × (diviseur + reps) / diviseur au-delà d'une répétition. */
  readonly repsDivisor: number;
  readonly repsRange: { readonly min: number; readonly max: number };
}

export interface ScaleAnchor {
  readonly tier: Tier | 'CAP';
  readonly points: Points;
  readonly bound: Centi;
}

export interface StandardDefinition {
  readonly id: StandardId;
  readonly label: string;
  readonly measure: ScoreMeasure;
  /** Strictement croissants en points et en bornes, de E (0, 0) à CAP. */
  readonly anchors: readonly ScaleAnchor[];
}

export interface AxisDefinition {
  readonly id: AxisId;
  readonly label: string;
  /** Meilleur score parmi ces mouvements (Poussée = couché ou militaire). */
  readonly standards: readonly StandardId[];
}

export interface BaremeConfig {
  /** Affiché partout où un score est détaillé : « Barème de jeu v1 ». */
  readonly version: string;
  readonly standards: Readonly<Record<string, StandardDefinition>>;
  readonly axes: readonly AxisDefinition[];
  readonly rankThresholds: Readonly<Record<Tier, Points>>;
  /** Nombre de séances admissibles distinctes retenues par mouvement. */
  readonly movementWindow: number;
  readonly cap: Points;
}

/* ═══════════════════════════════ Exercices ═══════════════════════════════ */

export const MUSCLE_GROUPS = [
  'chest',
  'back',
  'shoulders',
  'biceps',
  'triceps',
  'quads',
  'hamstrings',
  'glutes',
  'calves',
  'core',
] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

export const EQUIPMENT = [
  'barbell',
  'rack',
  'bench',
  'dumbbells',
  'kettlebell',
  'machine',
  'cable',
  'pullupBar',
  'dipBars',
  'cardioMachine',
] as const;
export type Equipment = (typeof EQUIPMENT)[number];

export const MOVEMENT_PATTERNS = [
  'horizontalPush',
  'verticalPush',
  'horizontalPull',
  'verticalPull',
  'squat',
  'hinge',
  'lunge',
  'isolation',
  'core',
  'cardio',
] as const;
export type MovementPattern = (typeof MOVEMENT_PATTERNS)[number];

/** Comment lire la charge saisie. Sans ça, le journal ne veut plus rien dire au bout de trois mois. */
export const LOAD_MODES = [
  'barbellTotal', // barre comprise
  'perDumbbell', // par haltère
  'addedWeight', // lest ajouté au poids du corps
  'machineStack', // valeur affichée par la machine, sans équivalence entre machines
  'assisted', // assistance retirée au poids du corps
  'bodyweight', // pas de charge : on compte les répétitions
  'duration', // pas de charge : on compte la durée
] as const;
export type LoadMode = (typeof LOAD_MODES)[number];

export interface ExerciseDef {
  readonly id: ExerciseId;
  readonly name: string;
  readonly pattern: MovementPattern;
  /** Groupes sollicités : servent à la rotation et à la règle des 48 h. */
  readonly muscleGroups: readonly MuscleGroup[];
  /** Matériel nécessaire, tout entier disponible pour que l'exercice soit proposé. */
  readonly equipment: readonly Equipment[];
  readonly loadMode: LoadMode;
  readonly unilateral: boolean;
  /** null : records, courbes et quêtes, mais pas de score de rang. */
  readonly standardId: StandardId | null;
  readonly variantOf: ExerciseId | null;
  readonly custom: boolean;
}

export type ExerciseCatalog = Readonly<Record<string, ExerciseDef>>;

/* ═══════════════════════════════ Faits saisis ═══════════════════════════════ */

export type SetKind = 'working' | 'warmup';

export interface LoggedSet {
  readonly id: SetId;
  readonly exerciseId: ExerciseId;
  readonly kind: SetKind;
  /** null = non renseignée. */
  readonly loadG: Grams | null;
  readonly reps: number | null;
  readonly durationSec: number | null;
  readonly rpe: number | null;
  readonly loggedAtUtc: UtcMs;
}

export type SessionStatus = 'inProgress' | 'finished';

export interface SessionFacts {
  readonly id: SessionId;
  readonly profileId: ProfileId;
  readonly startedAtUtc: UtcMs;
  readonly finishedAtUtc: UtcMs | null;
  /** Date civile du début : une séance commencée avant minuit reste à son jour de départ. */
  readonly civilDate: CivilDate;
  readonly timeZone: TimeZone;
  /** Instantané figé au début de la séance ; modifier le profil ne le réécrit jamais. */
  readonly bodyweightG: Grams | null;
  readonly status: SessionStatus;
  readonly feeling: number | null;
  readonly note: string | null;
  readonly sets: readonly LoggedSet[];
}

/* ═══════════════════════════════ Périodes et réglages ═══════════════════════════════ */

export type PenaltyMode = 'hard' | 'soft';

export interface ModePeriod {
  readonly since: CivilDate;
  readonly mode: PenaltyMode;
}

export interface PlanningPeriod {
  readonly since: CivilDate;
  /** Jours ISO : 1 = lundi … 7 = dimanche. */
  readonly weekdays: readonly number[];
}

/** Période de repos (mode Veille). `to` null = toujours en cours. */
export interface RestPeriod {
  readonly from: CivilDate;
  readonly to: CivilDate | null;
}

/* ═══════════════════════════════ Score d'une série ═══════════════════════════════ */

export type IneligibleReason =
  | 'warmup'
  | 'notRanked'
  | 'missingReps'
  | 'repsOutOfRange'
  | 'missingLoad'
  | 'invalidLoad'
  | 'bodyweightMissing';

export type SetEligibility =
  | { readonly eligible: true; readonly standard: StandardDefinition }
  | { readonly eligible: false; readonly reason: 'bodyweightMissing'; readonly standard: StandardDefinition }
  | { readonly eligible: false; readonly reason: Exclude<IneligibleReason, 'bodyweightMissing'> };

export type ScaleSegment = { readonly from: ScaleAnchor; readonly to: ScaleAnchor } | 'capped';

/** Détail complet d'une série classée, affiché sous « Barème de jeu v1 ». */
export interface SetScore {
  readonly setId: SetId;
  readonly sessionId: SessionId;
  readonly standardId: StandardId;
  readonly baremeVersion: string;
  readonly loadG: Grams;
  readonly reps: number;
  readonly bodyweightG: Grams;
  /** En grammes : 70 kg × 6 → 84 000 g. */
  readonly gameIndexG: Fraction;
  /** Ratio × 100 : 84 / 80 → 105. */
  readonly ratioCenti: Fraction;
  readonly segment: ScaleSegment;
  /** Score avant arrondi : 557,5 pour 70 × 7 à 80 kg. */
  readonly exactPoints: Fraction;
  /** Un seul arrondi, demi vers le haut, plafond 1 000. */
  readonly points: Points;
}

/** « Non évalué » et « Poids à renseigner » ne valent jamais zéro. */
export type Evaluation<T> =
  | { readonly status: 'evaluated'; readonly value: T }
  | { readonly status: 'notEvaluated' }
  | { readonly status: 'bodyweightMissing' };

export interface MovementMeasure {
  readonly sessionId: SessionId;
  readonly civilDate: CivilDate;
  readonly points: Points;
  /** Meilleure série de la séance pour ce mouvement. */
  readonly best: SetScore;
}

export interface MovementStanding {
  readonly standardId: StandardId;
  /** Meilleur score des trois dernières séances admissibles distinctes, sans expiration calendaire. */
  readonly current: Evaluation<MovementMeasure>;
  /** Séances retenues, de la plus récente à la plus ancienne. */
  readonly window: readonly MovementMeasure[];
  /** Record de carrière : ne baisse jamais, sauf correction des données. */
  readonly careerBest: MovementMeasure | null;
  readonly lastMeasuredOn: CivilDate | null;
  /** Séances dont les séries classables attendent un poids de corps. */
  readonly sessionsMissingBodyweight: readonly SessionId[];
}

export interface AxisStanding {
  readonly axis: AxisId;
  readonly label: string;
  readonly value: Evaluation<{ readonly points: Points; readonly drivenBy: StandardId }>;
}

export type GlobalScore =
  | {
      readonly status: 'complete';
      readonly points: Points;
      readonly exact: Fraction;
      readonly axes: readonly AxisStanding[];
    }
  | {
      readonly status: 'provisional';
      readonly covered: number;
      readonly total: number;
      readonly points: Points;
      readonly exact: Fraction;
      readonly axes: readonly AxisStanding[];
    }
  | { readonly status: 'awaiting'; readonly axes: readonly AxisStanding[] };

export interface TierPosition {
  readonly tier: Tier;
  /** null pour SSS, palier terminal. */
  readonly division: Division | null;
  readonly range: { readonly from: Points; readonly to: Points };
  /** null au palier terminal. */
  readonly pointsToNext: Points | null;
  readonly next: { readonly tier: Tier; readonly division: Division | null } | null;
}

/* ═══════════════════════ Rang : score courant ≠ insigne ≠ épreuve ═══════════════════════ */

/** Insigne confirmé : le plus haut est conservé à vie, sauf correction des données. */
export interface Seal {
  readonly tier: Tier;
  readonly confirmedOn: CivilDate;
  readonly confirmedBySessionId: SessionId;
}

/**
 * Épreuve de confirmation, ouverte quand le score global (3/3) franchit un seuil de lettre
 * au-dessus de l'insigne. Confirmée par une autre séance admissible, un autre jour civil,
 * sur un des axes déclencheurs, si la moyenne recalculée — performance de la séance substituée
 * à l'axe, autres axes inchangés — atteint à nouveau le seuil.
 */
export interface AscensionTrial {
  readonly target: Tier;
  readonly threshold: Points;
  readonly openedOn: CivilDate;
  readonly openedBySessionId: SessionId;
  readonly triggeringAxes: readonly AxisId[];
  /** Tentatives qui n'ont pas atteint la cible (sert au titre « du premier coup »). */
  readonly failedAttempts: number;
}

export type TrialCause = 'score' | 'rust';

export type RankEvent =
  | {
      readonly type: 'trialOpened';
      readonly id: string;
      readonly on: CivilDate;
      readonly sessionId: SessionId;
      readonly target: Tier;
      readonly triggeringAxes: readonly AxisId[];
    }
  | {
      readonly type: 'trialRetargeted';
      readonly id: string;
      readonly on: CivilDate;
      readonly from: Tier;
      readonly to: Tier;
      readonly cause: TrialCause;
    }
  | {
      readonly type: 'trialAttempt';
      readonly id: string;
      readonly on: CivilDate;
      readonly sessionId: SessionId;
      readonly substitutedGlobal: Points;
      readonly threshold: Points;
    }
  | {
      readonly type: 'sealGranted';
      readonly id: string;
      readonly on: CivilDate;
      readonly sessionId: SessionId;
      readonly seal: Seal;
      readonly tiersCrossed: readonly Tier[];
      readonly firstTry: boolean;
      readonly partial: boolean;
    }
  | { readonly type: 'trialClosed'; readonly id: string; readonly on: CivilDate; readonly cause: TrialCause };

export interface RankState {
  readonly seal: Seal | null;
  readonly trial: AscensionTrial | null;
}

/* ═══════════════════════════ Rouille (pénalités dures) ═══════════════════════════ */

export interface RustRules {
  readonly graceDays: number;
  readonly percentPerDay: number;
}

export interface Rust {
  /** Jours sans séance en mode dur, hors Veille, au-delà du délai de grâce. */
  readonly daysBeyondGrace: number;
  readonly percentOff: number;
  /** Seuil du rang immédiatement inférieur : jamais plus d'un rang perdu. */
  readonly floor: Points;
  readonly displayedPoints: Points;
}

/* ═══════════════════════════════ Calcul complet ═══════════════════════════════ */

export interface ScoreInput {
  readonly profileId: ProfileId;
  readonly asOf: CivilDate;
  /** Toutes les séances du profil ; le moteur filtre les terminées et rejoue dans l'ordre. */
  readonly sessions: readonly SessionFacts[];
  readonly exercises: ExerciseCatalog;
  readonly restDays: ReadonlySet<CivilDate>;
  readonly penaltyModes: readonly ModePeriod[];
}

export interface ScoreState {
  readonly asOf: CivilDate;
  readonly baremeVersion: string;
  readonly movements: Readonly<Record<string, MovementStanding>>;
  readonly axes: readonly AxisStanding[];
  readonly global: GlobalScore;
  /** Score courant après rouille (égal au score brut en mode souple). */
  readonly currentPoints: Points | null;
  readonly position: TierPosition | null;
  readonly rust: Rust | null;
  readonly rank: RankState;
  /** Journal complet du rejeu : l'interface ne joue que les événements jamais vus. */
  readonly events: readonly RankEvent[];
}

/** Ligne de score_snapshot : recalculée et stockée chaque jour. */
export interface ScoreSnapshot {
  readonly profileId: ProfileId;
  readonly civilDate: CivilDate;
  readonly baremeVersion: string;
  readonly globalStatus: GlobalScore['status'];
  readonly rawPoints: Points | null;
  readonly currentPoints: Points | null;
  readonly components: Readonly<Record<string, Points | null>>;
  readonly movements: Readonly<Record<string, Points | null>>;
  readonly tier: Tier | null;
  readonly sealTier: Tier | null;
  readonly trialTarget: Tier | null;
}

/* ═══════════════════════════════ Niveau ═══════════════════════════════ */

export interface LevelCosts {
  /** Coût du niveau 1 → 2. */
  readonly baseCost: number;
  /** Ajouté à chaque niveau : n → n+1 coûte base + step × (n − 1). */
  readonly stepCost: number;
}

export interface LevelState {
  readonly level: number;
  readonly totalXp: Xp;
  readonly xpInLevel: Xp;
  readonly xpToNext: Xp;
}
