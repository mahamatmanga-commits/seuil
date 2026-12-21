'use client';
/**
 * Accueil de la phase 2 : score en texte brut, prochaine étape, accès à la séance.
 * Le panneau de statut complet (rang en grand, radar, animations) arrive en phase 3.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { Shell } from '@/components/shell';
import { Muted, Panel } from '@/components/ui';
import { frDate } from '@/lib/client/format';
import { useDbQuery, useMutation } from '@/lib/client/hooks';

export default function Home() {
  const router = useRouter();
  const app = useDbQuery((db) => db.call('getAppState'), []);
  const profileId = app.data?.profile?.id ?? null;
  const status = useDbQuery(profileId === null ? null : (db) => db.call('getStatus', profileId), [profileId]);
  const refresh = useMutation();
  const refreshed = useRef(false);

  useEffect(() => {
    if (app.data !== undefined && app.data.profile === null) router.replace('/bienvenue/');
  }, [app.data, router]);
  useEffect(() => {
    if (profileId !== null && !refreshed.current) {
      refreshed.current = true;
      void refresh.run((db) => db.call('refreshDaily', profileId));
    }
  }, [profileId, refresh]);

  const s = status.data;
  const g = s?.global;
  return (
    <Shell>
      <h1 className="text-2xl font-bold">Bonjour {app.data?.profile?.pseudo ?? ''}</h1>
      <Muted>{app.data ? frDate(app.data.today) : ''}</Muted>

      <div className="my-4">
        <Link
          href="/seance/"
          className="flex min-h-16 w-full items-center justify-center rounded bg-[var(--accent)] text-lg font-bold text-[#04101f]"
          data-testid="go-session"
        >
          {app.data?.activeSession ? 'Reprendre la séance' : 'Démarrer la séance'}
        </Link>
      </div>

      {s !== undefined && g !== undefined && (
        <>
          <Panel title="Score de force" testId="status-score">
            {g.status === 'awaiting' ? (
              <p className="text-xl font-bold">En attente de mesures</p>
            ) : (
              <p className="text-xl font-bold" data-testid="global-score">
                {g.label} · {g.points} pts
                {g.status === 'provisional' ? ` · provisoire · ${g.covered}/${g.total}` : ''}
              </p>
            )}
            <Muted>{g.detail}</Muted>
            <p className="mt-2">{s.nextStep}</p>
            {s.seal !== null && <p className="mt-2">Sceau confirmé : {s.seal}</p>}
            {s.trial !== null && <p className="mt-1">Épreuve du Seuil en cours : {s.trial.target}</p>}
            {s.rust !== null && <p className="mt-1 text-[var(--danger)]">Rouille : −{s.rust.percentOff} %</p>}
            <p className="mt-2 text-xs text-[var(--muted)]">{s.baremeLabel}</p>
          </Panel>

          <Panel title="Mouvements classés">
            <ul className="flex flex-col gap-2">
              {s.movements.map((m) => (
                <li key={m.id} className="flex justify-between gap-2">
                  <span>{m.label}</span>
                  <span className="text-right">
                    {m.status === 'evaluated' ? `${m.points} pts` : m.status === 'bodyweightMissing' ? 'Poids à renseigner' : 'Non évalué'}
                    {m.careerBest !== null && (
                      <span className="block text-xs text-[var(--muted)]">
                        record {m.careerBest.points} ({frDate(m.careerBest.civilDate)})
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel title="Ce que mesure ce score">
            <Muted>{s.measures}</Muted>
            <Muted>{s.doesNotMeasure}</Muted>
          </Panel>
        </>
      )}
    </Shell>
  );
}
