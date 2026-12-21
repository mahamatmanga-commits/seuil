/**
 * Emblème de rang : polygones imbriqués, de plus en plus riches de E à SSS. SVG pur, original.
 */
import { TIERS, type Tier } from '@/lib/engine';

const SIDES: Record<Tier, number> = { E: 3, D: 4, C: 5, B: 6, A: 7, S: 8, SS: 8, SSS: 8 };

function polygon(sides: number, radius: number, rotation = -90): string {
  return Array.from({ length: sides }, (_, i) => {
    const a = ((rotation + (360 / sides) * i) * Math.PI) / 180;
    return `${(50 + radius * Math.cos(a)).toFixed(2)},${(50 + radius * Math.sin(a)).toFixed(2)}`;
  }).join(' ');
}

function star(points: number, outer: number, inner: number): string {
  return Array.from({ length: points * 2 }, (_, i) => {
    const r = i % 2 === 0 ? outer : inner;
    const a = ((-90 + (180 / points) * i) * Math.PI) / 180;
    return `${(50 + r * Math.cos(a)).toFixed(2)},${(50 + r * Math.sin(a)).toFixed(2)}`;
  }).join(' ');
}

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
  const level = tier === null ? 0 : TIERS.indexOf(tier);
  const sides = tier === null ? 6 : SIDES[tier];
  const rings = Math.min(3, 1 + Math.floor(level / 2));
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
        <polygon points={polygon(sides, 46)} strokeWidth="1.6" fill={color} fillOpacity="0.08" />
        {Array.from({ length: rings - 1 }, (_, i) => (
          <polygon key={i} points={polygon(sides, 40 - i * 6, -90 + 180 / sides)} strokeWidth="0.8" strokeOpacity="0.7" />
        ))}
        {level >= 6 && <polygon points={star(level === 7 ? 8 : 4, 30, 14)} strokeWidth="0.8" strokeOpacity="0.8" />}
        {level >= 1 && <circle cx="50" cy="50" r="22" strokeWidth="0.6" strokeOpacity="0.5" />}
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
