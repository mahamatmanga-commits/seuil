/**
 * Fabriques de données pour les tests du moteur. Profils, séances et séries fictifs.
 */
import { loadGameConfig } from '@/lib/config';
import {
  civil,
  exerciseId,
  kg,
  profileId,
  sessionId,
  setId,
  timeZone,
  utcMs,
  type CivilDate,
  type LoggedSet,
  type ModePeriod,
  type ScoreInput,
  type SessionFacts,
  type SetKind,
} from '@/lib/engine';

export const cfg = loadGameConfig();
export const TZ = timeZone('Europe/Paris');
export const PROFILE = profileId('profil-test');

export const BENCH = exerciseId('ex.bench.barbell');
export const SQUAT = exerciseId('ex.squat.back');
export const DEADLIFT = exerciseId('ex.deadlift');
export const OHP = exerciseId('ex.ohp.standing');

let counter = 0;
export const nextId = (prefix: string): string => `${prefix}-${++counter}`;

export interface SetOptions {
  readonly kind?: SetKind;
  readonly durationSec?: number | null;
  readonly rpe?: number | null;
  readonly at?: number;
  readonly id?: string;
}

/** Série : charge en kg (null = non renseignée), répétitions. */
export function set(exercise: string, loadKg: number | null, reps: number | null, options: SetOptions = {}): LoggedSet {
  return {
    id: setId(options.id ?? nextId('set')),
    exerciseId: exerciseId(exercise),
    kind: options.kind ?? 'working',
    loadG: loadKg === null ? null : kg(loadKg),
    reps,
    durationSec: options.durationSec ?? null,
    rpe: options.rpe ?? null,
    loggedAtUtc: utcMs(options.at ?? 0),
  };
}

export interface SessionOptions {
  readonly id?: string;
  /** null = poids non renseigné. Défaut : 80 kg. */
  readonly bodyweightKg?: number | null;
  readonly status?: SessionFacts['status'];
  /** Heure UTC de début (défaut 17 h). */
  readonly startHourUtc?: number;
  readonly durationMin?: number | null;
  readonly feeling?: number | null;
  readonly note?: string | null;
}

/** Séance d'une date civile ; les séries sont horodatées toutes les 3 minutes après le début. */
export function session(date: string, sets: readonly LoggedSet[], options: SessionOptions = {}): SessionFacts {
  const start = Date.parse(`${date}T00:00:00Z`) + (options.startHourUtc ?? 17) * 3_600_000;
  const duration = options.durationMin === undefined ? 60 : options.durationMin;
  const status = options.status ?? 'finished';
  return {
    id: sessionId(options.id ?? nextId('session')),
    profileId: PROFILE,
    startedAtUtc: utcMs(start),
    finishedAtUtc: status === 'finished' && duration !== null ? utcMs(start + duration * 60_000) : null,
    civilDate: civil(date),
    timeZone: TZ,
    bodyweightG: options.bodyweightKg === null ? null : kg(options.bodyweightKg ?? 80),
    status,
    feeling: options.feeling ?? null,
    note: options.note ?? null,
    sets: sets.map((s, i) => (s.loggedAtUtc === 0 ? { ...s, loggedAtUtc: utcMs(start + (i + 1) * 180_000) } : s)),
  };
}

export function scoreInput(
  sessions: readonly SessionFacts[],
  asOf: string,
  options: { readonly restDays?: readonly string[]; readonly modes?: readonly ModePeriod[] } = {},
): ScoreInput {
  return {
    profileId: PROFILE,
    asOf: civil(asOf),
    sessions,
    exercises: cfg.exercises,
    restDays: new Set((options.restDays ?? []).map(civil)),
    penaltyModes: options.modes ?? [],
  };
}

export const hard = (since = '2026-01-01'): ModePeriod[] => [{ since: civil(since), mode: 'hard' }];

/** Les trois axes à un niveau donné, en une séance : couché, squat et soulevé. */
export function fullSession(date: string, benchKg: number, squatKg: number, deadliftKg: number, reps = 5, options: SessionOptions = {}): SessionFacts {
  return session(date, [set(BENCH, benchKg, reps), set(SQUAT, squatKg, reps), set(DEADLIFT, deadliftKg, reps)], options);
}

export const d = (s: string): CivilDate => civil(s);
