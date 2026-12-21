'use client';
/**
 * Séance : démarrer (ou saisir une séance passée), saisir les séries, terminer, lire le bilan.
 * Un rechargement reprend la séance en cours au bon exercice.
 */
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { RecapPanel } from '@/components/recap-panel';
import { Shell } from '@/components/shell';
import { Tracker } from '@/components/tracker';
import { Button, ErrorText, Muted, Panel, inputClass } from '@/components/ui';
import { useDbQuery, useMutation } from '@/lib/client/hooks';
import type { RecapView } from '@/lib/services/sessions';

export default function SessionPage() {
  const app = useDbQuery((db) => db.call('getAppState'), []);
  const profile = app.data?.profile ?? null;
  const profileId = profile?.id ?? null;
  const active = useDbQuery(profileId === null ? null : (db) => db.call('getActiveSession', profileId), [profileId]);
  const exercises = useDbQuery(profileId === null ? null : (db) => db.call('listExercises', profileId), [profileId]);
  const start = useMutation();
  const [recap, setRecap] = useState<RecapView | null>(null);
  const [backfill, setBackfill] = useState(false);
  const [date, setDate] = useState('');

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has('passe')) setBackfill(true);
  }, []);

  if (recap !== null) {
    return (
      <Shell>
        <RecapPanel recap={recap} />
        <div className="flex flex-col gap-2">
          <Link href="/" className="flex min-h-14 items-center justify-center rounded bg-[var(--accent)] font-bold text-[#04101f]">
            Retour à l’accueil
          </Link>
          <Button big onClick={() => setRecap(null)}>
            Nouvelle séance
          </Button>
        </div>
      </Shell>
    );
  }

  if (profile === null || active.data === undefined || exercises.data === undefined) {
    return (
      <Shell>
        <Muted>{app.data !== undefined && profile === null ? 'Crée d’abord ton profil.' : 'Chargement…'}</Muted>
      </Shell>
    );
  }

  if (active.data !== null) {
    return (
      <Shell>
        <Tracker session={active.data} exercises={exercises.data} profile={profile} onFinished={setRecap} />
      </Shell>
    );
  }

  return (
    <Shell>
      <h1 className="font-system mb-4 text-2xl tracking-[0.12em] uppercase">Séance</h1>
      <Button variant="primary" big disabled={start.pending} onClick={() => start.run((db) => db.call('startSession', profile.id))} data-testid="start-session">
        Démarrer la séance
      </Button>
      <div className="mt-4">
        {!backfill ? (
          <Button variant="ghost" onClick={() => setBackfill(true)}>
            Saisir une séance passée
          </Button>
        ) : (
          <Panel title="Séance passée">
            <Muted>Quelques séries récentes suffisent pour un premier classement. Indique la date de la séance.</Muted>
            <input type="date" className={`${inputClass} mt-2`} max={app.data?.today} value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date de la séance" />
            <Button className="mt-2" disabled={date === '' || start.pending} onClick={() => start.run((db) => db.call('startSession', profile.id, { date }))}>
              Saisir cette séance
            </Button>
          </Panel>
        )}
      </div>
      <ErrorText>{start.error}</ErrorText>
      <Link href="/exercices/" className="mt-6 inline-flex min-h-11 items-center text-[var(--accent)] underline-offset-4 hover:underline">
        Bibliothèque d’exercices et exercices personnalisés
      </Link>
    </Shell>
  );
}
