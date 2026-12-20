import { describe, expect, it } from 'vitest';
import {
  addDays,
  civil,
  civilDateOf,
  dayNumber,
  daysBetween,
  daysInRange,
  fromDayNumber,
  isoWeekday,
  msUntilNextMidnight,
  nextMidnightUtc,
  parseCivilDate,
  startOfCivilDayUtc,
  timeZone,
  utcMs,
  weekStart,
} from '@/lib/engine';

const PARIS = timeZone('Europe/Paris');
const at = (iso: string) => utcMs(Date.parse(iso));

describe('dates civiles', () => {
  it('valide les dates réelles uniquement', () => {
    expect(parseCivilDate('2026-12-20')).toBe('2026-12-20');
    expect(parseCivilDate('2026-02-30')).toBeNull();
    expect(parseCivilDate('20-12-2026')).toBeNull();
  });

  it('compte les jours et les semaines (lundi local)', () => {
    expect(addDays(civil('2026-12-31'), 1)).toBe('2027-01-01');
    expect(daysBetween(civil('2026-12-20'), civil('2026-12-27'))).toBe(7);
    expect(fromDayNumber(dayNumber(civil('2024-02-29')))).toBe('2024-02-29');
    expect(isoWeekday(civil('2026-12-20'))).toBe(7); // dimanche
    expect(isoWeekday(civil('2026-12-21'))).toBe(1); // lundi
    expect(weekStart(civil('2026-12-20'))).toBe('2026-12-14');
    expect(weekStart(civil('2026-12-21'))).toBe('2026-12-21');
    expect(daysInRange(civil('2026-12-30'), civil('2027-01-01'))).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
    expect(daysInRange(civil('2027-01-02'), civil('2027-01-01'))).toEqual([]);
  });

  it('une séance commencée avant minuit reste liée à son jour de départ', () => {
    // 23:50 à Paris le 20 décembre = 22:50 UTC.
    expect(civilDateOf(at('2026-12-20T22:50:00Z'), PARIS)).toBe('2026-12-20');
    expect(civilDateOf(at('2026-12-20T23:10:00Z'), PARIS)).toBe('2026-12-21');
  });

  it('un déplacement change le fuseau des nouvelles dates, pas des anciennes', () => {
    const instant = at('2026-12-20T05:00:00Z');
    expect(civilDateOf(instant, PARIS)).toBe('2026-12-20');
    expect(civilDateOf(instant, timeZone('America/New_York'))).toBe('2026-12-20');
    expect(civilDateOf(instant, timeZone('America/Los_Angeles'))).toBe('2026-12-19');
  });
});

describe('minuit local et changements d’heure', () => {
  it('journée de 23 h au passage à l’heure d’été', () => {
    const start = startOfCivilDayUtc(civil('2026-03-29'), PARIS);
    const end = startOfCivilDayUtc(civil('2026-03-30'), PARIS);
    expect(new Date(start).toISOString()).toBe('2026-03-28T23:00:00.000Z');
    expect((end - start) / 3_600_000).toBe(23);
    // 00:30 locale : 22 h 30 jusqu'à minuit.
    expect(msUntilNextMidnight(at('2026-03-28T23:30:00Z'), PARIS) / 3_600_000).toBe(22.5);
  });

  it('journée de 25 h au retour à l’heure d’hiver', () => {
    const start = startOfCivilDayUtc(civil('2026-10-25'), PARIS);
    const end = startOfCivilDayUtc(civil('2026-10-26'), PARIS);
    expect((end - start) / 3_600_000).toBe(25);
    expect(new Date(nextMidnightUtc(at('2026-10-25T12:00:00Z'), PARIS)).toISOString()).toBe('2026-10-25T23:00:00.000Z');
  });

  it('fuseau où minuit n’existe pas le jour du changement', () => {
    const start = startOfCivilDayUtc(civil('2026-09-06'), timeZone('America/Santiago'));
    expect(new Date(start).toISOString()).toBe('2026-09-06T04:00:00.000Z');
  });

  it('fuseaux extrêmes', () => {
    expect(new Date(startOfCivilDayUtc(civil('2026-12-20'), timeZone('Pacific/Kiritimati'))).toISOString()).toBe(
      '2026-12-19T10:00:00.000Z',
    );
    expect(new Date(startOfCivilDayUtc(civil('2026-12-20'), timeZone('Pacific/Pago_Pago'))).toISOString()).toBe(
      '2026-12-20T11:00:00.000Z',
    );
  });
});
