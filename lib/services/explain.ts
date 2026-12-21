/**
 * Textes d'explication : chaque ligne du bilan s'ouvre sur le détail de son calcul.
 * Les gabarits vivent dans config/lore.fr.json (section explain).
 */
import {
  fill,
  formatDecimal,
  formatLoad,
  frac,
  type GlobalScore,
  type Grams,
  type MassUnit,
  type ScoreState,
  type SetScore,
  type TierPosition,
} from '../engine';
import type { GameConfig } from '../config';

export function explainText(config: GameConfig, key: string, params: Record<string, string | number> = {}): string {
  return fill(config.lore.explain[key] ?? key, params);
}

const kgFraction = (f: { num: bigint; den: bigint }) => frac(f.num, f.den * 1000n);

export function formatIndex(indexG: { num: bigint; den: bigint }, unit: MassUnit): string {
  if (unit === 'kg') return `${formatDecimal(kgFraction(indexG), 2)} kg`;
  return `${formatDecimal(frac(indexG.num * 100_000_000n, indexG.den * 45_359_237_000n), 1)} lb`;
}

export function formatRatio(ratioCenti: { num: bigint; den: bigint }): string {
  return formatDecimal(frac(ratioCenti.num, ratioCenti.den * 100n), 4);
}

/** Borne du barème telle qu'écrite dans la table : « 0,90 ». */
const centiText = (bound: number) => `${Math.floor(bound / 100)},${String(bound % 100).padStart(2, '0')}`;

/** Détail complet du calcul d'une série classée. */
export function explainSetScore(config: GameConfig, s: SetScore, unit: MassUnit): string[] {
  const divisor = config.bareme.standards[s.standardId]?.measure.repsDivisor ?? 30;
  const index = formatIndex(s.gameIndexG, unit);
  const lines = [explainText(config, 'baremeLabel', { version: s.baremeVersion })];
  lines.push(
    s.reps === 1
      ? explainText(config, 'indexOneRep', { index })
      : explainText(config, 'indexReps', { load: formatLoad(s.loadG, unit), reps: s.reps, divisor, index }),
  );
  lines.push(explainText(config, 'ratio', { index, bodyweight: formatLoad(s.bodyweightG, unit), ratio: formatRatio(s.ratioCenti) }));
  if (s.segment === 'capped') {
    const last = config.bareme.standards[s.standardId]!.anchors.at(-1)!;
    lines.push(explainText(config, 'capped', { bound: centiText(last.bound), points: s.points }));
  } else {
    lines.push(
      explainText(config, 'segment', {
        from: s.segment.from.tier,
        fromBound: centiText(s.segment.from.bound),
        fromPoints: s.segment.from.points,
        to: s.segment.to.tier === 'CAP' ? 'plafond' : s.segment.to.tier,
        toBound: centiText(s.segment.to.bound),
        toPoints: s.segment.to.points,
      }),
    );
  }
  lines.push(explainText(config, 'exact', { exact: formatDecimal(s.exactPoints, 2), points: s.points }));
  return lines;
}

export function positionLabel(p: TierPosition | null): string | null {
  if (p === null) return null;
  return p.division === null ? p.tier : `${p.tier} ${p.division}`;
}

export function explainGlobal(config: GameConfig, global: GlobalScore): string {
  if (global.status === 'awaiting') return explainText(config, 'globalAwaiting');
  const values = global.axes
    .flatMap((a) => (a.value.status === 'evaluated' ? [`${a.label} ${a.value.value.points}`] : []))
    .join(', ');
  if (global.status === 'complete') return explainText(config, 'globalComplete', { values, points: global.points });
  return explainText(config, 'globalProvisional', { values, points: global.points, covered: global.covered, total: global.total });
}

/** Prochaine étape, en une phrase. */
export function nextStep(config: GameConfig, state: ScoreState): string {
  const g = state.global;
  if (g.status === 'awaiting') return explainText(config, 'nextAwaiting');
  if (g.status === 'provisional') {
    const missing = g.axes.filter((a) => a.value.status !== 'evaluated').map((a) => a.label).join(', ');
    return explainText(config, 'nextProvisional', { missing });
  }
  const trial = state.rank.trial;
  if (trial !== null) {
    const labels = trial.triggeringAxes.map((id) => g.axes.find((a) => a.axis === id)?.label ?? id).join(', ');
    return explainText(config, 'nextTrial', { tier: trial.target, axes: labels });
  }
  const p = state.position;
  if (p === null || p.next === null || p.pointsToNext === null) return explainText(config, 'nextTop');
  const target = p.next.division === null ? p.next.tier : `${p.next.tier} ${p.next.division}`;
  return explainText(config, 'nextDivision', { points: p.pointsToNext, target });
}

export function formatGrams(g: number, unit: MassUnit): string {
  return formatLoad(g as Grams, unit);
}
