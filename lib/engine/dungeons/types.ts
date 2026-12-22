/**
 * Failles (donjons) : séances de référence standardisées qui mesurent une statistique,
 * débloquées par le niveau et calibrées par le rang. Le Gardien est une tentative de record
 * sur un mouvement principal — jamais un maximum imposé : n'importe quel nombre de répétitions de 1 à 10.
 */
import type { Equipment, ExerciseId, Grams, StandardId, Tier } from '../types';
import type { StatId } from '../stats/stats';

export type DungeonTest =
  /** Le plus de répétitions possible en une série (au poids du corps). */
  | { readonly kind: 'maxReps'; readonly exerciseId: ExerciseId; readonly clearReps: number }
  /** Tenir une position (gainage). */
  | { readonly kind: 'hold'; readonly exerciseId: ExerciseId; readonly clearSeconds: number }
  /** Densité : un nombre de séries de travail dans un temps limité. */
  | { readonly kind: 'density'; readonly sets: number; readonly maxMinutes: number }
  /** Une série à un multiple du poids de corps (ex. squat à 1,5 × PdC × 3). */
  | { readonly kind: 'loadSet'; readonly exerciseId: ExerciseId; readonly bodyweightMultipleCenti: number; readonly reps: number }
  /** Gardien : dépasser son meilleur indice de jeu sur un mouvement classé. */
  | { readonly kind: 'boss'; readonly exerciseId: ExerciseId; readonly standardId: StandardId };

export interface DungeonDef {
  readonly id: string;
  readonly name: string;
  readonly category: StatId;
  /** Palier de rang requis (calibrage). */
  readonly tier: Tier;
  readonly minLevel: number;
  readonly test: DungeonTest;
  readonly lore: string;
}

/** noRecord : aucune marque sur l'exercice ; record : la charge dépasserait la marque de plus de 5 %. */
export type LockReason = 'level' | 'rank' | 'equipment' | 'bodyweight' | 'noRecord' | 'record';

/** Cible résolue pour ce profil, au moment d'entrer. */
export interface DungeonTarget {
  readonly exerciseId: ExerciseId | null;
  readonly loadG: Grams | null;
  readonly reps: number | null;
  readonly seconds: number | null;
  readonly sets: number | null;
  readonly maxMinutes: number | null;
  /** Gardien : indice à dépasser, en grammes (fraction réduite sérialisée). */
  readonly recordIndexG: { readonly num: string; readonly den: string } | null;
}

export interface DungeonAvailability {
  readonly status: 'available' | 'locked';
  readonly reasons: readonly LockReason[];
  readonly target: DungeonTarget | null;
}

export interface DungeonResult {
  readonly cleared: boolean;
  /** Mesure principale : répétitions, secondes, séries ou indice (en grammes, arrondi). */
  readonly measured: number;
}

export interface DungeonProfile {
  readonly level: number;
  /** Rang courant (lettre du score) ; null tant que rien n'est mesuré. */
  readonly tier: Tier | null;
  readonly equipment: ReadonlySet<Equipment>;
  readonly bodyweightG: Grams | null;
  /** Charge la plus lourde constatée par exercice (garde-fou des +5 %). */
  readonly bestLoadG: Readonly<Record<string, Grams>>;
  /** Meilleur indice de jeu par exercice (Gardiens). */
  readonly bestIndexG: Readonly<Record<string, { readonly num: bigint; readonly den: bigint; readonly loadG: Grams | null; readonly reps: number | null }>>;
}
