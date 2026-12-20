/**
 * Constructeurs des types marqués. Ce sont de simples conversions de type :
 * la validation des données a lieu aux frontières (config, base, saisie).
 */
import type {
  AxisId,
  Centi,
  CivilDate,
  ExerciseId,
  Grams,
  Points,
  ProfileId,
  SessionId,
  SetId,
  StandardId,
  TimeZone,
  UtcMs,
  Xp,
} from '../types';

export const grams = (n: number): Grams => n as Grams;
/** Kilogrammes vers grammes, arrondi au gramme. */
export const kg = (n: number): Grams => Math.round(n * 1000) as Grams;
export const centi = (n: number): Centi => n as Centi;
export const points = (n: number): Points => n as Points;
export const xp = (n: number): Xp => n as Xp;
export const utcMs = (n: number): UtcMs => n as UtcMs;
export const civil = (s: string): CivilDate => s as CivilDate;
export const timeZone = (s: string): TimeZone => s as TimeZone;
export const profileId = (s: string): ProfileId => s as ProfileId;
export const sessionId = (s: string): SessionId => s as SessionId;
export const setId = (s: string): SetId => s as SetId;
export const exerciseId = (s: string): ExerciseId => s as ExerciseId;
export const standardId = (s: string): StandardId => s as StandardId;
export const axisId = (s: string): AxisId => s as AxisId;
