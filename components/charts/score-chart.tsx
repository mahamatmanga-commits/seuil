'use client';
/**
 * Courbe du score jour par jour (instantanés stockés). Une seule série : pas de légende.
 * Seuils de rang en lignes de référence pointillées, nommées et chiffrées.
 * Survol ou toucher : réticule et infobulle. La vue tableau reste disponible à côté.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { TIERS, type Points, type Tier } from '@/lib/engine';
import { frDate } from '@/lib/client/format';

export interface ScorePoint {
  readonly civilDate: string;
  readonly points: number | null;
  readonly status: string;
}

const HEIGHT = 220;
const PAD = { top: 14, right: 54, bottom: 26, left: 8 };

export function ScoreChart({ data, thresholds }: { readonly data: readonly ScorePoint[]; readonly thresholds: Readonly<Record<Tier, Points>> }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  const [hover, setHover] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (el === null) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(240, Math.floor(entry!.contentRect.width))));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const values = data.flatMap((d) => (d.points === null ? [] : [d.points]));
  const geometry = useMemo(() => {
    if (values.length === 0) return null;
    const lo = Math.max(0, Math.floor((Math.min(...values) - 60) / 50) * 50);
    const hi = Math.min(1000, Math.ceil((Math.max(...values) + 60) / 50) * 50);
    const plotW = width - PAD.left - PAD.right;
    const plotH = HEIGHT - PAD.top - PAD.bottom;
    const x = (i: number) => PAD.left + (data.length === 1 ? plotW / 2 : (plotW * i) / (data.length - 1));
    const y = (v: number) => PAD.top + plotH - ((v - lo) / (hi - lo || 1)) * plotH;
    // Segments continus ; un jour « en attente » coupe la ligne au lieu d'inventer une valeur.
    const segments: string[] = [];
    let current = '';
    data.forEach((d, i) => {
      if (d.points === null) {
        if (current !== '') segments.push(current);
        current = '';
      } else current += `${current === '' ? 'M' : 'L'}${x(i).toFixed(1)},${y(d.points).toFixed(1)}`;
    });
    if (current !== '') segments.push(current);
    const refs = TIERS.filter((t) => thresholds[t] > lo && thresholds[t] < hi).map((t) => ({ tier: t, value: thresholds[t], y: y(thresholds[t]) }));
    return { x, y, segments, refs, plotW, plotH };
  }, [data, values, width, thresholds]);

  if (geometry === null) {
    return <p className="py-8 text-center text-[var(--muted)]">En attente de mesures : la courbe commence avec la première séance classée.</p>;
  }
  const lastIndex = data.findLastIndex((d) => d.points !== null);
  const last = data[lastIndex]!;
  const shown = hover === null ? null : data[hover];

  const onPointer = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left - PAD.left;
    const i = Math.round((px / geometry.plotW) * (data.length - 1));
    setHover(Math.min(data.length - 1, Math.max(0, i)));
  };

  return (
    <div ref={box} className="relative" data-testid="score-chart">
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        aria-label={`Score du ${frDate(data[0]!.civilDate)} au ${frDate(last.civilDate)} : ${last.points} points au dernier jour`}
        onPointerMove={onPointer}
        onPointerDown={onPointer}
        onPointerLeave={() => setHover(null)}
        className="touch-pan-y"
      >
        <line x1={PAD.left} x2={PAD.left + geometry.plotW} y1={PAD.top + geometry.plotH} y2={PAD.top + geometry.plotH} stroke="var(--line)" strokeWidth={1} />
        {geometry.refs.map((r) => (
          <g key={r.tier}>
            <line x1={PAD.left} x2={PAD.left + geometry.plotW} y1={r.y} y2={r.y} stroke="var(--muted)" strokeWidth={1.5} strokeDasharray="6 4" opacity={0.6} />
            <text x={PAD.left + geometry.plotW + 6} y={r.y} dominantBaseline="central" fill="var(--muted)" fontSize={11}>
              {r.tier} {r.value}
            </text>
          </g>
        ))}
        {geometry.segments.map((d) => (
          <path key={d} d={d} fill="none" stroke="var(--series)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        ))}
        <circle cx={geometry.x(lastIndex)} cy={geometry.y(last.points!)} r={4} fill="var(--series)" stroke="var(--surface)" strokeWidth={2} />
        {hover === null && (
          <text x={geometry.x(lastIndex)} y={geometry.y(last.points!) - 12} textAnchor="end" fill="var(--text)" fontSize={12} fontWeight={600}>
            {last.points}
          </text>
        )}
        {shown !== undefined && shown !== null && hover !== null && (
          <g>
            <line x1={geometry.x(hover)} x2={geometry.x(hover)} y1={PAD.top} y2={PAD.top + geometry.plotH} stroke="var(--muted)" strokeWidth={1} />
            {shown.points !== null && <circle cx={geometry.x(hover)} cy={geometry.y(shown.points)} r={5} fill="var(--series)" stroke="var(--surface)" strokeWidth={2} />}
          </g>
        )}
        <text x={PAD.left} y={HEIGHT - 6} fill="var(--muted)" fontSize={11}>
          {frDate(data[0]!.civilDate)}
        </text>
        <text x={PAD.left + geometry.plotW} y={HEIGHT - 6} textAnchor="end" fill="var(--muted)" fontSize={11}>
          {frDate(data[data.length - 1]!.civilDate)}
        </text>
      </svg>
      {shown !== undefined && shown !== null && hover !== null && (
        <div
          role="tooltip"
          className="bevel bevel-xs pointer-events-none absolute top-1 bg-[var(--surface)] px-2 py-1 text-sm shadow-[inset_0_0_0_1px_var(--line)]"
          style={{ left: Math.min(Math.max(0, geometry.x(hover) - 70), width - 150) }}
          data-testid="score-tooltip"
        >
          {frDate(shown.civilDate)} · {shown.points === null ? 'en attente' : `${shown.points} pts`}
          {shown.status === 'provisional' ? ' (provisoire)' : ''}
        </div>
      )}
    </div>
  );
}
