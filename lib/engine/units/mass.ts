/**
 * Saisie et affichage des charges. Le stockage est toujours en grammes entiers.
 */
import type { Grams } from '../types';
import { formatDecimal, frac, roundHalfUp } from './fraction';

export type MassUnit = 'kg' | 'lb';

/** 1 lb = 0,45359237 kg exactement. */
const GRAMS_PER_MILLI_LB = frac(45_359_237n, 100_000_000n);

const LOAD_INPUT = /^\s*(\d{1,4})(?:[.,](\d{1,3}))?\s*$/;

/**
 * Lit une charge saisie à la main : virgule ou point décimal, au plus trois décimales.
 * Renvoie null si la saisie n'est pas un nombre positif lisible.
 */
export function parseLoadInput(text: string, unit: MassUnit): Grams | null {
  const match = LOAD_INPUT.exec(text);
  if (!match) return null;
  const milli = BigInt(match[1]!) * 1000n + BigInt((match[2] ?? '').padEnd(3, '0'));
  if (unit === 'kg') return Number(milli) as Grams;
  return Number(roundHalfUp(frac(milli * GRAMS_PER_MILLI_LB.num, GRAMS_PER_MILLI_LB.den))) as Grams;
}

/** "70", "72,5", "72,25" (kg) ou "154,3" (lb). */
export function formatMass(g: Grams, unit: MassUnit): string {
  if (unit === 'kg') return formatDecimal(frac(BigInt(g), 1000n), 2);
  return formatDecimal(frac(BigInt(g) * GRAMS_PER_MILLI_LB.den, GRAMS_PER_MILLI_LB.num * 1000n), 1);
}

/** "70 kg", "154,3 lb". */
export function formatLoad(g: Grams, unit: MassUnit): string {
  return `${formatMass(g, unit)} ${unit}`;
}
