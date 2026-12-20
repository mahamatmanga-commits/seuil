import { describe, expect, it } from 'vitest';
import {
  axisId,
  centi,
  civil,
  compare,
  exerciseId,
  fill,
  floorDiv,
  formatDecimal,
  formatLoad,
  formatMass,
  frac,
  grams,
  kg,
  mul,
  parseLoadInput,
  points,
  profileId,
  roundHalfUp,
  sessionId,
  setId,
  standardId,
  timeZone,
  toNumber,
  utcMs,
  xp,
} from '@/lib/engine';

describe('fractions exactes', () => {
  it('réduit et normalise le signe', () => {
    expect(frac(6n, 4n)).toEqual({ num: 3n, den: 2n });
    expect(frac(3n, -6n)).toEqual({ num: -1n, den: 2n });
    expect(frac(0n, 7n)).toEqual({ num: 0n, den: 1n });
    expect(frac(5n)).toEqual({ num: 5n, den: 1n });
  });

  it('refuse un dénominateur nul plutôt que de produire un score artificiel', () => {
    expect(() => frac(1n, 0n)).toThrow(RangeError);
  });

  it('multiplie et compare', () => {
    expect(mul(frac(1n, 2n), frac(2n, 3n))).toEqual({ num: 1n, den: 3n });
    expect(compare(frac(1n, 3n), frac(1n, 2n))).toBe(-1);
    expect(compare(frac(2n, 4n), frac(1n, 2n))).toBe(0);
    expect(compare(frac(3n, 4n), frac(1n, 2n))).toBe(1);
  });

  it('arrondit une seule fois, demi vers le haut', () => {
    expect(roundHalfUp(frac(1115n, 2n))).toBe(558n); // 557,5
    expect(roundHalfUp(frac(5574n, 10n))).toBe(557n);
    expect(roundHalfUp(frac(5576n, 10n))).toBe(558n);
    expect(roundHalfUp(frac(-5n, 2n))).toBe(-2n);
    expect(roundHalfUp(frac(-7n, 2n))).toBe(-3n);
  });

  it('division entière vers −∞', () => {
    expect(floorDiv(7n, 2n)).toBe(3n);
    expect(floorDiv(-7n, 2n)).toBe(-4n);
    expect(floorDiv(-6n, 2n)).toBe(-3n);
  });

  it('écrit les décimales à la française', () => {
    expect(formatDecimal(frac(259_000n, 3_000n), 2)).toBe('86,33');
    expect(formatDecimal(frac(84n), 2)).toBe('84');
    expect(formatDecimal(frac(1295n, 12n), 0)).toBe('108');
    expect(formatDecimal(frac(-3n, 2n), 1)).toBe('-1,5');
    expect(toNumber(frac(1n, 4n))).toBe(0.25);
  });
});

describe('saisie des charges', () => {
  it('accepte la virgule et le point décimal', () => {
    expect(parseLoadInput('72,5', 'kg')).toBe(72_500);
    expect(parseLoadInput(' 70 ', 'kg')).toBe(70_000);
    expect(parseLoadInput('72.25', 'kg')).toBe(72_250);
    expect(parseLoadInput('0', 'kg')).toBe(0);
  });

  it('refuse ce qui n’est pas une charge lisible', () => {
    for (const bad of ['', 'abc', '-5', '72,5555', '1,2,3', '12345']) expect(parseLoadInput(bad, 'kg')).toBeNull();
  });

  it('convertit les livres au gramme près', () => {
    expect(parseLoadInput('100', 'lb')).toBe(45_359);
    expect(parseLoadInput('1', 'lb')).toBe(454);
  });

  it('affiche en kg ou en livres', () => {
    expect(formatMass(grams(72_500), 'kg')).toBe('72,5');
    expect(formatLoad(kg(70), 'kg')).toBe('70 kg');
    expect(formatLoad(grams(45_359), 'lb')).toBe('100 lb');
    expect(formatMass(grams(70_000), 'lb')).toBe('154,3');
  });
});

describe('constructeurs et textes', () => {
  it('convertissent sans transformer', () => {
    expect(kg(72.5)).toBe(72_500);
    expect([centi(40), points(540), xp(70), utcMs(1)]).toEqual([40, 540, 70, 1]);
    expect([civil('2026-12-20'), timeZone('UTC'), profileId('p'), sessionId('s'), setId('x')]).toEqual([
      '2026-12-20',
      'UTC',
      'p',
      's',
      'x',
    ]);
    expect([exerciseId('e'), standardId('b'), axisId('a')]).toEqual(['e', 'b', 'a']);
  });

  it('remplit les variables et laisse visible une variable absente', () => {
    expect(fill('{n} séries pour {group}', { n: 4, group: 'le dos' })).toBe('4 séries pour le dos');
    expect(fill('{inconnue} reste', {})).toBe('{inconnue} reste');
  });
});
