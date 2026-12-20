/**
 * PROPOSITION — types du moteur de score (lib/engine/types.ts après validation).
 *
 * Règles :
 *  - aucun import (ni React, ni Next, ni base de données, ni bibliothèque) ;
 *  - toutes les quantités sont des entiers marqués : grammes, centièmes, points, ms UTC ;
 *  - les calculs passent par des fractions exactes en BigInt, un seul arrondi à la fin ;
 *  - le moteur ne lit jamais l'heure : la date, le fuseau et la configuration lui sont fournis.
 */

/* ════════════════════════════ Unités marquées ════════════════════════════ */

declare const brand: unique symbol;
export type Brand<T, B extends string> = T & { readonly [brand]: B };

/** Entier ≥ 0. Toute charge et tout poids de corps sont convertis en grammes à la saisie. */
export type Grams = Brand<number, 'Grams'>;
/** Ratio × 100, entier : la borne 0,40 du barème s'écrit 40. */
export type Centi = Brand<number, 'Centi'>;
/** Entier de 0 à 1 000 (score de mouvement, d'axe ou global). */
export type Points = Brand<number, 'Points'>;
/** Points d'expérience. N'est jamais converti en score ni l'inverse. */
export type Xp = Brand<number, 'Xp'>;
/** Instant absolu, epoch en millisecondes UTC. */
export type UtcMs = Brand<number, 'UtcMs'>;
/** Date civile 'AAAA-MM-JJ' dans le fuseau utilisé pour l'attribution. */
export type CivilDate = Brand<string, 'CivilDate'>;
/** Fuseau IANA, ex. 'Europe/Paris'. */
export type TimeZone = Brand<string, 'TimeZone'>;

/** Identifiants UUID v7 générés côté client : aucun identifiant codé en dur, multi-profil possible. */
export type ProfileId = Brand<string, 'ProfileId'>;
export type SessionId = Brand<string, 'SessionId'>;
export type SetId = Brand<string, 'SetId'>;
export type ExerciseId = Brand<string, 'ExerciseId'>;
/** Clé d'un barème dans config/bareme/*.json, ex. 'bench.barbell'. */
export type StandardId = Brand<string, 'StandardId'>;

/** Rationnel exact (den > 0). Exemple : 557,5 points = { num: 1115n, den: 2n }. */
export interface Fraction {
  readonly num: bigint;
  readonly den: bigint;
}

/* ════════════════════════════ Barème (config) ════════════════════════════ */

export const TIERS = ['E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS'] as const;
export type Tier = (typeof TIERS)[number];
/** III → II → I dans le sens de la progression. SSS n'a pas de division. */
export type Division = 'III' | 'II' | 'I';

/**
 * Manière de transformer une série en grandeur comparable aux bornes.
 * v1 : uniquement 'loadRatio'. Ajouter un barème à une variante qui se mesure
 * pareil (ex. développé haltères) = une entrée de config, zéro code.
 * Ajouter une nouvelle mesure (ex. répétitions au poids du corps) = un membre
 * de cette union + une fonction, sans toucher au reste du moteur.
 */
export type ScoreMeasure = {
  readonly kind: 'loadRatio';
  /** Indice de jeu : charge × (diviseur + reps) / diviseur. 30 en v1. */
  readonly repsDivisor: number;
  readonly repsRange: { readonly min: number; readonly max: number }; // 1..10 en v1
};

/** Point d'ancrage de l'interpolation linéaire. */
export interface ScaleAnchor {
  readonly tier: Tier | 'CAP';
  readonly points: Points; // E 0, D 150, C 300, B 450, A 600, S 750, SS 875, SSS 975, CAP 1000
  readonly bound: Centi; //   E 0 pour les quatre mouvements ; ensuite les bornes de la table
}

export interface StandardDefinition {
  readonly id: StandardId;
  readonly label: string;
  readonly measure: ScoreMeasure;
  /** Strictement croissants en points et en bornes, du E au CAP. Validé au chargement. */
  readonly anchors: readonly ScaleAnchor[];
}

export type AxisId = 'push' | 'squat' | 'hinge';

export interface AxisDefinition {
  readonly id: AxisId;
  readonly label: string; // « Poussée », « Squat », « Charnière de hanche »
  /** v1 : push = [couché, militaire] (meilleur des deux) ; squat = [squat arrière] ; hinge = [soulevé]. */
  readonly standards: readonly StandardId[];
}

export interface BaremeConfig {
  /** Affiché partout où un score est détaillé : « Barème de jeu v1 ». */
  readonly version: string;
  readonly standards: Readonly<Record<string, StandardDefinition>>;
  readonly axes: readonly AxisDefinition[];
  /** Seuils de rang global, mêmes valeurs que les paliers de points. */
  readonly rankThresholds: Readonly<Record<Tier, Points>>;
  /** Nombre de séances admissibles distinctes retenues par mouvement (3). */
  readonly movementWindow: number;
  readonly cap: Points; // 1000
}

/* ═════════════════════════════ Faits d'entrée ═════════════════════════════ */

/** Comment lire la charge saisie : sans ça, le journal ne veut plus rien dire au bout de trois mois. */
export type LoadMode =
  | 'barbellTotal' //   barre comprise
  | 'perDumbbell' //    par haltère
  | 'addedWeight' //    lest ajouté au poids du corps
  | 'machineStack' //   valeur affichée par la machine (aucune équivalence entre machines)
  | 'assisted' //       assistance soustraite au poids du corps
  | 'bodyweight'; //    pas de charge

export interface ExerciseFacts {
  readonly id: ExerciseId;
  readonly loadMode: LoadMode;
  /** null = pas de barème : records, courbes et quêtes, mais pas de score de rang. */
  readonly standardId: StandardId | null;
}

export interface LoggedSet {
  readonly id: SetId;
  readonly exerciseId: ExerciseId;
  readonly kind: 'working' | 'warmup';
  readonly loadG: Grams | null; // null = non renseignée
  readonly reps: number | null;
  readonly rpe: number | null;
  readonly loggedAtUtc: UtcMs;
}

export interface SessionFacts {
  readonly id: SessionId;
  readonly profileId: ProfileId;
  readonly startedAtUtc: UtcMs;
  /** Date civile du début de séance : une séance commencée avant minuit reste à son jour de départ. */
  readonly civilDate: CivilDate;
  readonly timeZone: TimeZone;
  /** Instantané figé au début de la séance ; modifier le profil ne le réécrit jamais. */
  readonly bodyweightG: Grams | null;
  /** Seules les séances terminées entrent dans le calcul du rang. */
  readonly status: 'inProgress' | 'finished';
  readonly sets: readonly LoggedSet[];
}

/* ═════════════════════════ Score d'une série / mouvement ═════════════════════════ */

export type IneligibleReason =
  | 'warmup'
  | 'notRanked' //          exercice sans barème
  | 'missingLoad'
  | 'nonPositiveLoad'
  | 'missingReps'
  | 'repsOutOfRange' //     0, ou plus de 10
  | 'bodyweightMissing' // « Poids à renseigner »
  | 'sessionNotFinished';

export type SetEligibility =
  | { readonly eligible: true }
  | { readonly eligible: false; readonly reason: IneligibleReason };

/** Détail complet, affiché ligne par ligne sous « Barème de jeu v1 ». */
export interface SetScore {
  readonly setId: SetId;
  readonly sessionId: SessionId;
  readonly standardId: StandardId;
  readonly baremeVersion: string;
  readonly loadG: Grams;
  readonly reps: number;
  readonly bodyweightG: Grams;
  /** En grammes. 70 kg × 6 → 84 000 g ; 70 kg × 7 → 259 000 000 / 3 000 = 86 333,3 g. */
  readonly gameIndexG: Fraction;
  /** Ratio × 100. 84 / 80 → 105 ; 86,33 / 80 → 107,9166… */
  readonly ratioCenti: Fraction;
  /** Segment d'interpolation ; 'capped' au-delà de la borne CAP. */
  readonly segment: { readonly from: ScaleAnchor; readonly to: ScaleAnchor } | 'capped';
  /** Score avant arrondi : 557,5 pour 70 × 7. */
  readonly exactPoints: Fraction;
  /** Un seul arrondi, demi vers le haut, plafond 1 000 : 558. */
  readonly points: Points;
}

/** « Non évalué » et « Poids à renseigner » ne valent jamais zéro. */
export type Evaluation<T> =
  | { readonly status: 'evaluated'; readonly value: T }
  | { readonly status: 'notEvaluated' }
  | { readonly status: 'bodyweightMissing' };

export interface MovementMeasure {
  readonly points: Points;
  readonly civilDate: CivilDate;
  readonly best: SetScore; // meilleure série de la séance pour ce mouvement
}

export interface MovementStanding {
  readonly standardId: StandardId;
  /** Meilleur score parmi les trois dernières séances admissibles distinctes, sans expiration calendaire. */
  readonly current: Evaluation<MovementMeasure>;
  /** Séances retenues, de la plus récente à la plus ancienne (≤ movementWindow). */
  readonly window: readonly MovementMeasure[];
  /** Affiché à part : ne bouge jamais à la baisse, sauf correction des données. */
  readonly careerBest: MovementMeasure | null;
  readonly lastMeasuredOn: CivilDate | null;
}

/* ═══════════════════════════ Axes et score global ═══════════════════════════ */

export interface AxisStanding {
  readonly axis: AxisId;
  /** Pour la poussée : le mouvement qui donne la valeur (couché ou militaire). */
  readonly value: Evaluation<{ readonly points: Points; readonly drivenBy: StandardId }>;
}

export type GlobalScore =
  /** 3/3 axes : moyenne arrondie (demi vers le haut). */
  | { readonly status: 'complete'; readonly points: Points; readonly exact: Fraction; readonly axes: readonly AxisStanding[] }
  /** « provisoire · 2/3 » : moyenne des axes couverts, pas d'insigne possible. */
  | { readonly status: 'provisional'; readonly covered: 1 | 2; readonly points: Points; readonly exact: Fraction; readonly axes: readonly AxisStanding[] }
  /** « En attente de mesures ». */
  | { readonly status: 'awaiting'; readonly axes: readonly AxisStanding[] };

export interface TierPosition {
  readonly tier: Tier;
  readonly division: Division | null; // null pour SSS (terminal)
  /** Bornes de la division courante, en points. */
  readonly divisionRange: { readonly from: Points; readonly to: Points };
  /** null au plafond. Toujours affiché sinon. */
  readonly pointsToNextDivision: Points | null;
  readonly next: { readonly tier: Tier; readonly division: Division | null } | null;
}

/* ═══════════════════ Rang : score courant ≠ insigne ≠ épreuve ═══════════════════ */

/** Insigne confirmé (le « sceau ») : le plus haut est conservé à vie, sauf correction des données. */
export interface Seal {
  readonly tier: Tier;
  readonly confirmedOn: CivilDate;
  readonly confirmedBySessionId: SessionId;
}

/**
 * Épreuve de confirmation, ouverte quand le score global (3/3) franchit un seuil de lettre
 * au-dessus de l'insigne. Confirmée par une autre séance admissible, un autre jour civil,
 * sur un des axes déclencheurs, si la moyenne recalculée — nouvelle performance de l'axe
 * substituée à l'ancienne, autres axes inchangés — atteint à nouveau le seuil.
 * Un saut de plusieurs rangs se confirme en une fois.
 */
export interface AscensionTrial {
  readonly target: Tier;
  readonly threshold: Points;
  readonly openedOn: CivilDate;
  readonly openedBySessionId: SessionId;
  /** Axes dont la hausse a provoqué le franchissement. */
  readonly triggeringAxes: readonly AxisId[];
  /** Séances candidates déjà passées sans atteindre le seuil (sert au titre « du premier coup »). */
  readonly failedAttempts: number;
}

export interface TrialCheck {
  readonly sessionId: SessionId;
  readonly axis: AxisId;
  /** Moyenne avec substitution, exacte puis arrondie. */
  readonly substitutedGlobal: Points;
  readonly reached: boolean;
}

export type RankEvent =
  | { readonly type: 'trialOpened'; readonly on: CivilDate; readonly trial: AscensionTrial }
  | { readonly type: 'trialRetargeted'; readonly on: CivilDate; readonly from: Tier; readonly to: Tier }
  | { readonly type: 'trialAttempt'; readonly on: CivilDate; readonly check: TrialCheck }
  | { readonly type: 'sealGranted'; readonly on: CivilDate; readonly seal: Seal; readonly tiersCrossed: readonly Tier[]; readonly firstTry: boolean }
  | { readonly type: 'trialClosed'; readonly on: CivilDate; readonly reason: 'currentScoreBelowThreshold' };

export interface RankState {
  readonly seal: Seal | null;
  readonly trial: AscensionTrial | null;
}

/* ══════════════════════ Rouille (pénalités dures uniquement) ══════════════════════ */

export type PenaltyMode = 'hard' | 'soft';

export interface RustInput {
  readonly mode: PenaltyMode;
  readonly today: CivilDate;
  readonly lastFinishedSessionOn: CivilDate | null;
  /** Jours en mode repos : ils gèlent tout et ne comptent pas. */
  readonly restDays: ReadonlySet<CivilDate>;
}

export interface Rust {
  /** Jours sans séance au-delà du délai de grâce (7), hors jours de repos. */
  readonly daysBeyondGrace: number;
  /** 1 % du score par jour, en pourcentage entier. */
  readonly percentOff: number;
  /** Plancher : seuil du rang immédiatement inférieur → jamais plus d'un rang perdu. */
  readonly floor: Points;
  readonly displayedPoints: Points;
}

/* ════════════════════════ Entrée / sortie du calcul complet ════════════════════════ */

export interface ScoreInput {
  readonly profileId: ProfileId;
  readonly asOf: CivilDate;
  /** Toutes les séances du profil ; le moteur trie et rejoue chronologiquement. */
  readonly sessions: readonly SessionFacts[];
  readonly exercises: Readonly<Record<string, ExerciseFacts>>;
  readonly rust: RustInput;
}

export interface ScoreState {
  readonly asOf: CivilDate;
  readonly baremeVersion: string;
  readonly movements: Readonly<Record<string, MovementStanding>>;
  readonly global: GlobalScore;
  /** Score courant après rouille (égal au brut en mode souple). */
  readonly currentPoints: Points | null;
  readonly position: TierPosition | null;
  readonly rust: Rust | null;
  readonly rank: RankState;
  /** Journal complet issu du rejeu : l'interface ne rejoue que les événements jamais vus. */
  readonly events: readonly RankEvent[];
}

/** Ligne du bilan de fin de séance, dépliable. */
export type ProgressNote =
  | { readonly kind: 'moreReps'; readonly standardId: StandardId; readonly loadG: Grams; readonly extraReps: number; readonly deltaPoints: number }
  //   → « Une répétition de plus à 70 kg · +18 pts au couché »
  | { readonly kind: 'moreLoad'; readonly standardId: StandardId; readonly reps: number; readonly extraLoadG: Grams; readonly deltaPoints: number }
  | { readonly kind: 'firstMeasure'; readonly standardId: StandardId; readonly points: Points }
  | { readonly kind: 'unchanged'; readonly standardId: StandardId };

/** Ligne de score_snapshot : recalculée et stockée chaque jour, jamais calculée à la volée dans l'UI. */
export interface ScoreSnapshot {
  readonly profileId: ProfileId;
  readonly civilDate: CivilDate;
  readonly baremeVersion: string;
  readonly globalStatus: GlobalScore['status'];
  readonly totalPoints: Points | null;
  readonly components: Readonly<Record<AxisId, Points | null>>;
  readonly movements: Readonly<Record<string, Points | null>>;
  readonly tier: Tier | null;
  readonly sealTier: Tier | null;
}

/* ═══════════════════════ Niveau : l'assiduité, pas la force ═══════════════════════ */

export interface LevelState {
  readonly level: number; //          1 au départ
  readonly totalXp: Xp; //            somme des récompenses acquises (données sources)
  readonly xpInLevel: Xp; //          reliquat conservé
  readonly xpToNext: Xp; //           100 + 25 × (n − 1)
}

/* ══════════════════════ Signatures (implémentées en phase 1) ══════════════════════ */

export interface ScoreEngine {
  eligibility(set: LoggedSet, session: SessionFacts, exercise: ExerciseFacts, bareme: BaremeConfig): SetEligibility;
  scoreSet(set: LoggedSet, session: SessionFacts, standard: StandardDefinition, bareme: BaremeConfig): SetScore;
  position(points: Points, bareme: BaremeConfig): TierPosition;
  computeScoreState(input: ScoreInput, bareme: BaremeConfig): ScoreState;
  progressNotes(before: ScoreState, after: ScoreState, session: SessionFacts): readonly ProgressNote[];
  snapshot(state: ScoreState, profileId: ProfileId): ScoreSnapshot;
  level(totalXp: Xp, costs: { readonly base: number; readonly step: number }): LevelState;
}
