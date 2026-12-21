'use client';
/**
 * Radar des cinq statistiques (0 à 100). Une seule série : pas de légende, chaque axe porte
 * son nom et sa valeur. Une statistique non mesurée n'a pas de point et affiche « — ».
 */
import type { StatId } from '@/lib/engine';

const SIZE = 260;
const C = SIZE / 2;
const R = 82;

const point = (i: number, n: number, r: number) => {
  const a = ((-90 + (360 / n) * i) * Math.PI) / 180;
  return [C + r * Math.cos(a), C + r * Math.sin(a)] as const;
};

export function StatRadar({
  stats,
  info,
}: {
  readonly stats: Readonly<Record<StatId, number | null>>;
  readonly info: Readonly<Record<StatId, { readonly label: string; readonly name: string }>>;
}) {
  const ids = Object.keys(stats) as StatId[];
  const n = ids.length;
  const ring = (pct: number) => ids.map((_, i) => point(i, n, (R * pct) / 100).join(',')).join(' ');
  const values = ids.map((id, i) => point(i, n, (R * (stats[id] ?? 0)) / 100));
  const summary = ids.map((id) => `${info[id].name} ${stats[id] ?? 'non mesurée'}`).join(', ');
  return (
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="mx-auto block w-full max-w-[300px]" role="img" aria-label={`Statistiques : ${summary}`} data-testid="stat-radar">
      {[25, 50, 75, 100].map((pct) => (
        <polygon key={pct} points={ring(pct)} fill="none" stroke="var(--line)" strokeWidth={1} />
      ))}
      {ids.map((id, i) => {
        const [x, y] = point(i, n, R);
        return <line key={id} x1={C} y1={C} x2={x} y2={y} stroke="var(--line)" strokeWidth={1} />;
      })}
      <polygon points={values.map((p) => p.join(',')).join(' ')} fill="var(--series)" fillOpacity={0.12} stroke="var(--series)" strokeWidth={2} strokeLinejoin="round" />
      {ids.map((id, i) =>
        stats[id] === null ? null : (
          <circle key={id} cx={values[i]![0]} cy={values[i]![1]} r={4} fill="var(--series)" stroke="var(--surface)" strokeWidth={2}>
            <title>{`${info[id].name} : ${stats[id]} / 100`}</title>
          </circle>
        ),
      )}
      {ids.map((id, i) => {
        const [x, y] = point(i, n, R + 26);
        return (
          <text key={id} x={x} y={y} textAnchor="middle" dominantBaseline="central" fill="var(--text)" style={{ fontFamily: 'var(--font-system)', fontSize: 13, letterSpacing: '0.12em' }}>
            <tspan x={x} dy="-0.5em" fontWeight={600}>
              {info[id].label}
            </tspan>
            <tspan x={x} dy="1.2em" fill="var(--muted)">
              {stats[id] ?? '—'}
            </tspan>
          </text>
        );
      })}
    </svg>
  );
}
