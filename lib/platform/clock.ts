/**
 * Horloge injectable : le moteur ne lit jamais l'heure, les services la reçoivent d'ici.
 */
import type { TimeZone, UtcMs } from '../engine';

export interface Clock {
  now(): UtcMs;
  timeZone(): TimeZone;
}

export const systemClock: Clock = {
  now: () => Date.now() as UtcMs,
  timeZone: () => Intl.DateTimeFormat().resolvedOptions().timeZone as TimeZone,
};

/** Horloge fixe ou pilotée, pour les tests. */
export function manualClock(start: number, tz = 'Europe/Paris'): Clock & { set(ms: number): void; advance(ms: number): void } {
  let current = start;
  return {
    now: () => current as UtcMs,
    timeZone: () => tz as TimeZone,
    set(ms) {
      current = ms;
    },
    advance(ms) {
      current += ms;
    },
  };
}
