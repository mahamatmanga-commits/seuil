/**
 * Records personnels, pour tous les exercices (classés ou non), recalculés depuis le journal.
 * Ils ne rapportent aucune XP : ils alimentent les animations, les titres et les quêtes.
 */
import type {
  CivilDate,
  ExerciseCatalog,
  ExerciseDef,
  ExerciseId,
  Fraction,
  Grams,
  LoggedSet,
  SessionFacts,
  SessionId,
  SetId,
} from '../types';
import { compare, frac } from '../units/fraction';
import { gameIndex } from '../score/game-index';
import { compareSessions } from '../rank/replay';

/** Mesure principale d'un exercice : indice de jeu si chargé, sinon répétitions ou durée. */
export type RecordMetric = 'index' | 'reps' | 'duration';

export interface PersonalRecord {
  readonly exerciseId: ExerciseId;
  readonly metric: RecordMetric;
  /** Indice en grammes, répétitions ou secondes. */
  readonly value: Fraction;
  readonly setId: SetId;
  readonly sessionId: SessionId;
  readonly civilDate: CivilDate;
  readonly loadG: Grams | null;
  readonly reps: number | null;
}

export interface LoadRecord {
  readonly loadG: Grams;
  readonly setId: SetId;
  readonly civilDate: CivilDate;
}

export interface RecordEvent {
  readonly id: string;
  readonly exerciseId: ExerciseId;
  readonly metric: RecordMetric;
  readonly civilDate: CivilDate;
  readonly sessionId: SessionId;
  readonly setId: SetId;
  readonly value: Fraction;
  /** null : première mesure, pas un record battu. */
  readonly previous: Fraction | null;
}

export interface RecordRules {
  readonly repsDivisor: number;
  readonly maxReps: number;
}

export interface RecordsResult {
  readonly primary: Readonly<Record<string, PersonalRecord>>;
  /** Charge la plus lourde constatée (sert au garde-fou des +5 %). */
  readonly bestLoad: Readonly<Record<string, LoadRecord>>;
  readonly events: readonly RecordEvent[];
}

const INDEXED_LOAD_MODES = new Set<ExerciseDef['loadMode']>(['barbellTotal', 'perDumbbell', 'addedWeight', 'machineStack']);

/**
 * Vrai si « plus de charge » veut dire « plus dur » : barre, haltère, lest, machine.
 * Faux pour l'assistance (plus d'assistance = plus facile), le poids du corps et la durée.
 */
export function isIndexedLoadMode(mode: ExerciseDef['loadMode']): boolean {
  return INDEXED_LOAD_MODES.has(mode);
}

export function primaryMetric(exercise: ExerciseDef): RecordMetric {
  if (exercise.loadMode === 'duration') return 'duration';
  return isIndexedLoadMode(exercise.loadMode) ? 'index' : 'reps';
}

const isPositiveInteger = (n: number | null): n is number => n !== null && Number.isSafeInteger(n) && n > 0;

function metricValue(set: LoggedSet, metric: RecordMetric, rules: RecordRules): Fraction | null {
  if (metric === 'duration') return isPositiveInteger(set.durationSec) ? frac(BigInt(set.durationSec)) : null;
  if (!isPositiveInteger(set.reps)) return null;
  if (metric === 'reps') return frac(BigInt(set.reps));
  if (!isPositiveInteger(set.loadG) || set.reps > rules.maxReps) return null;
  return gameIndex(set.loadG as Grams, set.reps, rules.repsDivisor);
}

/** Rejoue toutes les séries de travail, dans l'ordre des séances, pour établir les records. */
export function computeRecords(
  sessions: readonly SessionFacts[],
  exercises: ExerciseCatalog,
  rules: RecordRules,
): RecordsResult {
  const ordered = sessions.slice().sort(compareSessions);
  const primary: Record<string, PersonalRecord> = {};
  const bestLoad: Record<string, LoadRecord> = {};
  const events: RecordEvent[] = [];
  for (const session of ordered) {
    for (const set of session.sets) {
      const exercise = exercises[set.exerciseId];
      if (exercise === undefined || set.kind !== 'working') continue;
      const metric = primaryMetric(exercise);
      const value = metricValue(set, metric, rules);
      if (value !== null) {
        const previous = primary[exercise.id];
        if (previous === undefined || compare(value, previous.value) > 0) {
          primary[exercise.id] = {
            exerciseId: exercise.id,
            metric,
            value,
            setId: set.id,
            sessionId: session.id,
            civilDate: session.civilDate,
            loadG: set.loadG,
            reps: set.reps,
          };
          events.push({
            id: `record:${exercise.id}:${set.id}`,
            exerciseId: exercise.id,
            metric,
            civilDate: session.civilDate,
            sessionId: session.id,
            setId: set.id,
            value,
            previous: previous === undefined ? null : previous.value,
          });
        }
      }
      if (metric === 'index' && isPositiveInteger(set.loadG)) {
        const load = bestLoad[exercise.id];
        if (load === undefined || set.loadG > load.loadG) {
          bestLoad[exercise.id] = { loadG: set.loadG as Grams, setId: set.id, civilDate: session.civilDate };
        }
      }
    }
  }
  return { primary, bestLoad, events };
}
