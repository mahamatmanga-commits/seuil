/**
 * Axes et score global : moyenne arrondie des axes couverts, jamais de zéro pour un axe absent.
 */
import type {
  AxisStanding,
  BaremeConfig,
  Evaluation,
  GlobalScore,
  MovementStanding,
  Points,
  StandardId,
} from '../types';
import { frac, roundHalfUp } from '../units/fraction';

/**
 * Valeur de chaque axe : le meilleur score courant de ses mouvements (égalité → le premier listé).
 * Précondition : `movements` contient une entrée pour chaque mouvement du barème.
 */
export function axisStandings(
  bareme: BaremeConfig,
  movements: Readonly<Record<string, MovementStanding>>,
): AxisStanding[] {
  return bareme.axes.map((axis) => {
    let best: { points: Points; drivenBy: StandardId } | null = null;
    let missingBodyweight = false;
    for (const id of axis.standards) {
      const current = movements[id]!.current;
      if (current.status === 'evaluated') {
        if (best === null || current.value.points > best.points) best = { points: current.value.points, drivenBy: id };
      } else if (current.status === 'bodyweightMissing') {
        missingBodyweight = true;
      }
    }
    let value: Evaluation<{ points: Points; drivenBy: StandardId }>;
    if (best !== null) value = { status: 'evaluated', value: best };
    else value = missingBodyweight ? { status: 'bodyweightMissing' } : { status: 'notEvaluated' };
    return { axis: axis.id, label: axis.label, value };
  });
}

/** Moyenne arrondie (demi vers le haut) d'une liste non vide de points. */
export function meanPoints(values: readonly number[]): Points {
  const sum = values.reduce((s, v) => s + v, 0);
  return Number(roundHalfUp(frac(BigInt(sum), BigInt(values.length)))) as Points;
}

export function globalScore(axes: readonly AxisStanding[]): GlobalScore {
  const values = axes.flatMap((a) => (a.value.status === 'evaluated' ? [a.value.value.points] : []));
  if (values.length === 0) return { status: 'awaiting', axes };
  const exact = frac(BigInt(values.reduce((s, v) => s + v, 0)), BigInt(values.length));
  const points = Number(roundHalfUp(exact)) as Points;
  if (values.length === axes.length) return { status: 'complete', points, exact, axes };
  return { status: 'provisional', covered: values.length, total: axes.length, points, exact, axes };
}
