/**
 * Emblème de rang : polygones imbriqués, de plus en plus riches de E à SSS. SVG pur, original.
 */
import type { Tier } from '@/lib/engine';
import { emblemShapes, pointsAttr } from '@/lib/card/emblem';

export function RankEmblem({
  tier,
  size = 160,
  muted = false,
  label = true,
  title,
}: {
  readonly tier: Tier | null;
  readonly size?: number;
  readonly muted?: boolean;
  readonly label?: boolean;
  readonly title?: string;
}) {
  const color = tier === null ? 'var(--line)' : `var(--tier-${tier})`;
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={title ?? (tier === null ? 'Aucun rang' : `Rang ${tier}`)} style={{ opacity: muted ? 0.45 : 1 }}>
      <defs>
        <filter id={`glow-${tier ?? 'none'}`} x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="1.6" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <g fill="none" stroke={color} filter={`url(#glow-${tier ?? 'none'})`}>
        {emblemShapes(tier).map((shape, i) =>
          shape.kind === 'circle' ? (
            <circle key={i} cx="50" cy="50" r={shape.radius} strokeWidth={shape.strokeWidth} strokeOpacity={shape.opacity} />
          ) : (
            <polygon
              key={i}
              points={pointsAttr(shape.points)}
              strokeWidth={shape.strokeWidth}
              strokeOpacity={shape.opacity}
              {...(shape.kind === 'outline' ? { fill: color, fillOpacity: 0.08 } : {})}
            />
          ),
        )}
      </g>
      {label && (
        <text
          x="50"
          y="51"
          textAnchor="middle"
          dominantBaseline="central"
          fill="var(--text)"
          style={{ fontFamily: 'var(--font-system)', fontWeight: 700, fontSize: tier !== null && tier.length > 1 ? 24 : 34, letterSpacing: '0.04em' }}
        >
          {tier ?? '—'}
        </text>
      )}
    </svg>
  );
}
