/**
 * Géométrie des emblèmes de rang, partagée par l'interface (SVG) et la carte de rang (canvas).
 * Coordonnées dans un carré de 100 × 100 centré en (50, 50). Pur : aucune dépendance au DOM.
 */
import { TIERS, type Tier } from '../engine';

const SIDES: Record<Tier, number> = { E: 3, D: 4, C: 5, B: 6, A: 7, S: 8, SS: 8, SSS: 8 };

export type Point = readonly [number, number];

const round = (n: number) => Math.round(n * 100) / 100;

export function polygon(sides: number, radius: number, rotation = -90): Point[] {
  return Array.from({ length: sides }, (_, i) => {
    const a = ((rotation + (360 / sides) * i) * Math.PI) / 180;
    return [round(50 + radius * Math.cos(a)), round(50 + radius * Math.sin(a))] as const;
  });
}

export function star(points: number, outer: number, inner: number): Point[] {
  return Array.from({ length: points * 2 }, (_, i) => {
    const r = i % 2 === 0 ? outer : inner;
    const a = ((-90 + (180 / points) * i) * Math.PI) / 180;
    return [round(50 + r * Math.cos(a)), round(50 + r * Math.sin(a))] as const;
  });
}

export interface EmblemShape {
  readonly kind: 'outline' | 'ring' | 'star' | 'circle';
  readonly points: readonly Point[];
  /** Rayon, pour le cercle. */
  readonly radius: number;
  readonly strokeWidth: number;
  readonly opacity: number;
}

/** Formes de l'emblème, du contour extérieur au cercle intérieur. Plus le rang est haut, plus il est riche. */
export function emblemShapes(tier: Tier | null): EmblemShape[] {
  const level = tier === null ? 0 : TIERS.indexOf(tier);
  const sides = tier === null ? 6 : SIDES[tier];
  const rings = Math.min(3, 1 + Math.floor(level / 2));
  const shapes: EmblemShape[] = [{ kind: 'outline', points: polygon(sides, 46), radius: 46, strokeWidth: 1.6, opacity: 1 }];
  for (let i = 0; i < rings - 1; i++) {
    shapes.push({ kind: 'ring', points: polygon(sides, 40 - i * 6, -90 + 180 / sides), radius: 40 - i * 6, strokeWidth: 0.8, opacity: 0.7 });
  }
  if (level >= 6) shapes.push({ kind: 'star', points: star(level === 7 ? 8 : 4, 30, 14), radius: 30, strokeWidth: 0.8, opacity: 0.8 });
  if (level >= 1) shapes.push({ kind: 'circle', points: [], radius: 22, strokeWidth: 0.6, opacity: 0.5 });
  return shapes;
}

export const pointsAttr = (points: readonly Point[]) => points.map(([x, y]) => `${x},${y}`).join(' ');
