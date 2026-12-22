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

      {recap.dungeon !== null && (
        <Panel title={recap.dungeon.boss ? 'Gardien' : 'Faille'} tone={recap.dungeon.status === 'cleared' ? 'seal' : 'quiet'} testId="recap-dungeon">
          <p className="font-system text-lg tracking-wider uppercase">{recap.dungeon.name}</p>
          <p className="font-semibold">{recap.dungeon.resultText}</p>
          <Muted>
            Objectif : {recap.dungeon.targetText}
            {recap.dungeon.xp > 0 ? ` · +${recap.dungeon.xp} XP` : recap.dungeon.status === 'cleared' ? ' · déjà franchie cette semaine' : ''}
          </Muted>
        </Panel>
      )}

      <Panel title="Directives et XP" testId="recap-quests">
        {recap.quests.length === 0 ? (
          <Muted>Aucune directive remplie pendant cette séance.</Muted>
        ) : (
          <ul>
            {recap.quests.map((q) => (
              <li key={q.title} className="flex justify-between gap-2 border-b border-[var(--line)] py-2 last:border-b-0">
                <span>{q.title}</span>
                <span className="text-[var(--muted)]">
                  +{q.xp} XP · {q.validation === 'manual' ? 'manuelle' : 'journal'}
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 font-semibold" data-testid="recap-xp">
          XP gagnée : {recap.xpGained}
        </p>
        {recap.levelsReached.map((l) => (
          <p key={l} className="font-system tracking-wider text-[var(--seal)] uppercase">
            Niveau {l} atteint
          </p>
        ))}
        <Muted>Les séries, le tonnage et les records ne rapportent jamais d’XP directe : seules les directives en donnent.</Muted>
      </Panel>

      <Panel>
        <p data-testid="next-step">{recap.nextStep}</p>
      </Panel>
    </div>
  );
}
