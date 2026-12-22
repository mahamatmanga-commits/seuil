'use client';
/**
 * Écran 1 — Statut. Le rang en très grand, la jauge vers la suite, le radar des statistiques,
 * le niveau et l'XP, le titre. Score courant, sceau et épreuve sont trois choses distinctes.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { StatRadar } from '@/components/charts/radar';
import { IconSeal, IconTrial } from '@/components/icons';
import { RankEmblem } from '@/components/rank-emblem';
import { Shell } from '@/components/shell';
import { Muted, Panel, Progress, SystemHeading } from '@/components/ui';
import { frDate } from '@/lib/client/format';
import { useDbQuery, useMutation } from '@/lib/client/hooks';
import { useDbStore } from '@/lib/client/store';
import type { StatId } from '@/lib/engine';

export default function StatusPage() {
  const router = useRouter();
  const mode = useDbStore((s) => s.mode);
  const app = useDbQuery((db) => db.call('getAppState'), [mode]);
  const profileId = app.data?.profile?.id ?? null;
  const status = useDbQuery(profileId === null ? null : (db) => db.call('getStatus', profileId), [profileId]);
  const refresh = useMutation();
  const refreshed = useRef<string | null>(null);

  useEffect(() => {
    if (app.data !== undefined && app.data.profile === null) router.replace('/bienvenue/');
  }, [app.data, router]);
  useEffect(() => {
    if (profileId !== null && refreshed.current !== profileId) {
      refreshed.current = profileId;
      void refresh.run((db) => db.call('openApp', profileId));
    }
  }, [profileId, refresh]);

  const s = status.data;
  if (s === undefined) {
    return (
      <Shell>
        <Muted>Chargement du statut…</Muted>
      </Shell>
    );
  }
  const g = s.global;
  const c = s.current;
  const gauge = c === null ? 0 : Math.round(((g.points! - c.range.from) / (c.range.to + 1 - c.range.from)) * 100);
  const level = s.level;

  return (
    <Shell>
      <header className="mb-4 flex items-end justify-between gap-3">
        <div>
          <SystemHeading>{s.pseudo}</SystemHeading>
          <Link href="/titres/" className="inline-flex min-h-11 items-center text-sm text-[var(--seal)] underline-offset-4 hover:underline" data-testid="equipped-title">
            {s.title ?? 'Aucun titre équipé'}
          </Link>
        </div>
        <div className="w-36 text-right" data-testid="level">
          <p className="font-system text-sm tracking-[0.2em] text-[var(--muted)] uppercase">Niveau</p>
          <p className="font-system text-3xl leading-none font-bold">{level.level}</p>
          <Progress value={(level.xpInLevel / level.xpToNext) * 100} className="mt-1 h-2" aria-label="XP dans le niveau" />
          <p className="mt-1 text-xs text-[var(--muted)]">
            {level.xpInLevel} / {level.xpToNext} XP
          </p>
        </div>
      </header>

      <Panel title="Rang actuel" testId="rank-current">
        <div className="flex items-center gap-4">
          <div className={s.emblemPulse.enabled ? 'emblem-pulse' : undefined}>
            <RankEmblem tier={c?.tier ?? null} size={132} muted={g.status === 'provisional'} />
          </div>
          <div className="min-w-0 flex-1">
            {c === null ? (
              <p className="font-system text-2xl tracking-wider uppercase">En attente de mesures</p>
            ) : (
              <>
                <p className="font-system text-6xl leading-none font-bold" data-testid="rank-letter">
                  {c.tier}
                  {c.division !== null && <span className="ml-2 text-3xl text-[var(--muted)]">{c.division}</span>}
                </p>
                <p className="mt-1 text-xl font-semibold" data-testid="global-score">
                  {g.points} pts
                </p>
                {g.status === 'provisional' && (
                  <p className="font-system text-sm tracking-wider text-[var(--seal)] uppercase">
                    provisoire · {g.covered}/{g.total}
                  </p>
                )}
              </>
            )}
          </div>
        </div>
        {c !== null && (
          <div className="mt-4">
            <Progress value={gauge} aria-label="Progression dans la division" />
            <p className="mt-2 text-sm">{c.pointsToNext !== null && c.next !== null ? `${c.pointsToNext} pts jusqu’à ${c.next}` : 'Palier terminal atteint'}</p>
            {c.nextRank !== null && <Muted>{c.nextRank.pointsTo} pts jusqu’au rang {c.nextRank.tier} ({c.nextRank.threshold})</Muted>}
          </div>
        )}
        {s.rust !== null && (
          <p className="mt-3 text-sm text-[var(--danger)]">
            Rouille : −{s.rust.percentOff} % sur le score courant, plancher {s.rust.floor}. Elle disparaît dès la prochaine séance.
          </p>
        )}
        <p className="mt-3 text-xs text-[var(--muted)]">
          {g.detail} · {s.baremeLabel}
        </p>
        <Link
          href="/carte/"
          className="bevel bevel-sm mt-3 flex min-h-11 items-center justify-center bg-[var(--surface)] font-system tracking-wider uppercase shadow-[inset_0_0_0_1px_var(--line)]"
          data-testid="open-card"
        >
          Carte de rang
        </Link>
      </Panel>

      <div className="grid grid-cols-2 gap-3">
        <Panel title="Sceau" tone="seal" testId="seal-tile" className="mb-0">
          {s.seal === null ? (
            <Muted>Aucun sceau confirmé</Muted>
          ) : (
            <div className="flex items-center gap-2">
              <RankEmblem tier={s.seal.tier} size={56} />
              <div>
                <p className="font-system text-2xl font-bold">{s.seal.tier}</p>
                <Muted>{frDate(s.seal.confirmedOn)}</Muted>
              </div>
            </div>
          )}
        </Panel>
        <Panel title="Épreuve" tone={s.trial === null ? 'quiet' : 'accent'} testId="trial-tile" className="mb-0">
          {s.trial === null ? (
            <Muted>Aucune épreuve active</Muted>
          ) : (
            <div>
              <p className="flex items-center gap-2 font-system text-2xl font-bold">
                <IconTrial size={20} /> {s.trial.target}
              </p>
              <p className="text-xs">Une autre séance, un autre jour, sur {s.trial.axes.join(', ')}.</p>
            </div>
          )}
        </Panel>
      </div>

      <div className="my-4">
        <Link
          href="/seance/"
          className="bevel flex min-h-16 w-full items-center justify-center gap-2 bg-[var(--accent)] font-system text-lg font-bold tracking-[0.2em] text-[var(--ink)] uppercase"
          data-testid="go-session"
        >
          <IconSeal size={18} />
          {app.data?.activeSession ? 'Reprendre la séance' : 'Démarrer la séance'}
        </Link>
        <p className="mt-2 text-sm">{s.nextStep}</p>
      </div>

      <Panel title="Assiduité" tone={s.penaltyZone ? 'danger' : s.restMode ? 'quiet' : 'accent'} testId="assiduity">
        {s.restMode ? (
          <p>Veille active : tout est gelé.</p>
        ) : (
          <p>
            Série de directives : {s.streak.current} jour{s.streak.current > 1 ? 's' : ''} (record {s.streak.best})
          </p>
        )}
        {s.penaltyZone && <p className="mt-1 font-semibold text-[var(--danger)]">Zone rouge : une directive supplémentaire aujourd’hui.</p>}
        <Link href="/quetes/" className="mt-2 inline-flex min-h-11 items-center text-[var(--accent)] underline-offset-4 hover:underline">
          Voir les directives du jour
        </Link>
      </Panel>

      <Panel title="Statistiques">
        <StatRadar stats={s.stats} info={s.statInfo} />
        <Muted className="mt-2">Un portrait, pas une note : ces valeurs n’entrent dans aucun calcul de rang ni d’XP.</Muted>
        <details className="mt-2">
          <summary className="min-h-11 cursor-pointer py-2 text-sm text-[var(--accent)]">Détail des statistiques</summary>
          <table className="w-full text-sm">
            <tbody>
              {(Object.keys(s.stats) as StatId[]).map((id) => (
                <tr key={id} className="border-b border-[var(--line)] align-top">
                  <th className="py-2 pr-2 text-left font-system tracking-wider">{s.statInfo[id].label}</th>
                  <td className="py-2 pr-2">{s.stats[id] ?? '—'}</td>
                  <td className="py-2 text-[var(--muted)]">
                    {s.statInfo[id].description}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </Panel>

      <Panel title="Mouvements classés">
        <ul className="flex flex-col">
          {s.movements.map((m) => (
            <li key={m.id} className="flex justify-between gap-2 border-b border-[var(--line)] py-2 last:border-b-0">
              <span>{m.label}</span>
              <span className="text-right">
                {m.status === 'evaluated' ? `${m.points} pts` : m.status === 'bodyweightMissing' ? 'Poids à renseigner' : 'Non évalué'}
                {m.careerBest !== null && (
                  <span className="block text-xs text-[var(--muted)]">
                    record {m.careerBest.points} · {frDate(m.careerBest.civilDate)}
                  </span>
                )}
                {m.lastMeasuredOn !== null && <span className="block text-xs text-[var(--muted)]">mesuré le {frDate(m.lastMeasuredOn)}</span>}
              </span>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="Ce que mesure ce score" tone="quiet">
        <Muted>{s.measures}</Muted>
        <Muted className="mt-1">{s.doesNotMeasure}</Muted>
      </Panel>
    </Shell>
  );
}
