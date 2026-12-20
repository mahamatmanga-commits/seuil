/**
 * Arithmétique rationnelle exacte en BigInt.
 * Le score n'est jamais calculé en flottants : un demi-point tomberait du mauvais côté.
 */
import type { Fraction } from '../types';

/** PGCD avec b > 0. */
function gcd(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

/** Fraction réduite, dénominateur positif. Lève une erreur sur un dénominateur nul. */
export function frac(num: bigint, den: bigint = 1n): Fraction {
  if (den === 0n) throw new RangeError('Fraction : dénominateur nul');
  const n = den < 0n ? -num : num;
  const d = den < 0n ? -den : den;
  const g = gcd(n, d);
  return { num: n / g, den: d / g };
}

export function mul(a: Fraction, b: Fraction): Fraction {
  return frac(a.num * b.num, a.den * b.den);
}

export function compare(a: Fraction, b: Fraction): -1 | 0 | 1 {
  const left = a.num * b.den;
  const right = b.num * a.den;
  if (left < right) return -1;
  return left > right ? 1 : 0;
}

/** Division entière arrondie vers −∞, diviseur > 0. */
export function floorDiv(a: bigint, b: bigint): bigint {
  const q = a / b;
  return a % b !== 0n && a < 0n ? q - 1n : q;
}

/** Arrondi unique à l'entier, demi vers le haut : 557,5 → 558 ; −2,5 → −2. */
export function roundHalfUp(f: Fraction): bigint {
  return floorDiv(2n * f.num + f.den, 2n * f.den);
}

/** Valeur approchée, pour l'affichage et les graphiques uniquement. */
export function toNumber(f: Fraction): number {
  return Number(f.num) / Number(f.den);
}

/**
 * Écriture décimale française, arrondie demi vers le haut, zéros finaux retirés.
 * formatDecimal(259000/3000, 2) → "86,33".
 */
export function formatDecimal(f: Fraction, decimals: number): string {
  const scale = 10n ** BigInt(decimals);
  const scaled = roundHalfUp(mul(f, frac(scale)));
  const negative = scaled < 0n;
  const abs = negative ? -scaled : scaled;
  const decimalsText = (abs % scale).toString().padStart(decimals, '0').replace(/0+$/, '');
  return `${negative ? '-' : ''}${abs / scale}${decimalsText === '' ? '' : `,${decimalsText}`}`;
}
