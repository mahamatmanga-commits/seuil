'use client';
/**
 * Récapitulatif unique de fin de séance : variation du score, records, rang, XP, prochaine étape.
 * Chaque ligne s'ouvre pour expliquer son calcul.
 */
import type { RecapView } from '@/lib/services/sessions';
import { Explained, Muted, Panel } from './ui';

function deltaText(delta: number | null): string {
  if (delta === null) return '';
  if (delta > 0) return ` (+${delta})`;
  if (delta < 0) return ` (−${-delta})`;
  return ' (inchangé)';
}

export function RecapPanel({ recap }: { readonly recap: RecapView }) {
  const g = recap.global;
  const before = g.before === null ? '—' : String(g.before);
  const after = g.after === null ? 'En attente de mesures' : `${g.after} pts`;
  return (
    <div data-testid="recap">
      <Panel title="Bilan de séance">
        <Explained
          testId="recap-global"
          text={g.after === null ? 'Score : en attente de mesures' : `Score : ${before} → ${after}${deltaText(g.delta)}${g.label ? ` · ${g.label}` : ''}${g.status === 'provisional' ? ' · provisoire' : ''}`}
          detail={g.detail}
        />
        {recap.movements.map((line) => (
          <Explained key={line.text} text={line.text} detail={line.detail} testId="recap-movement" />
        ))}
        {recap.notices.map((n) => (
          <p key={n} className="py-2 text-[var(--danger)]">
            {n}
          </p>
        ))}
        <p className="mt-2 text-xs text-[var(--muted)]">{recap.baremeLabel}</p>
      </Panel>

      {recap.records.length > 0 && (
        <Panel title="Marques">
          {recap.records.map((line) => (
            <Explained key={line.text} text={line.text} detail={line.detail} testId="recap-record" />
          ))}
        </Panel>
      )}

      {recap.rank.length > 0 && (
        <Panel title="Rang">
          <ul>
            {recap.rank.map((r) => (
              <li key={r} className="py-1 font-semibold">
                {r}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel title="Directives et XP">
        <p>XP gagnée : {recap.xpGained}</p>
        <Muted>Les directives quotidiennes, l’XP et les niveaux arrivent en phase 4. Les séries ne rapportent jamais d’XP directe.</Muted>
      </Panel>

      <Panel>
        <p data-testid="next-step">{recap.nextStep}</p>
      </Panel>
    </div>
  );
}
