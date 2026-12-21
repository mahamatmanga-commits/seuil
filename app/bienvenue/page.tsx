'use client';
/**
 * Première ouverture : deux portes. La démo (saison déjà commencée) arrive avec la phase 3.
 */
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ProfileForm } from '@/components/profile-form';
import { Shell } from '@/components/shell';
import { Button, Muted, Panel } from '@/components/ui';
import { useDbQuery, useMutation } from '@/lib/client/hooks';

const RANKED = ['ex.bench.barbell', 'ex.squat.back', 'ex.deadlift', 'ex.ohp.standing'];

export default function Welcome() {
  const router = useRouter();
  const app = useDbQuery((db) => db.call('getAppState'), []);
  const exercises = useDbQuery((db) => db.call('listExercises', ''), []);
  const create = useMutation();
  const [step, setStep] = useState<'doors' | 'form' | 'done'>('doors');

  useEffect(() => {
    if (step !== 'done' && app.data?.profile) router.replace('/');
  }, [app.data, router, step]);

  return (
    <Shell nav={false}>
      <h1 className="mb-1 text-3xl font-bold tracking-widest">{app.data?.appName ?? 'SEUIL'}</h1>
      <p className="mb-6 text-[var(--muted)]">Une nuit, la Vigie s’est allumée. Elle ne promet rien. Elle mesure.</p>

      {step === 'doors' && (
        <div className="flex flex-col gap-3">
          <Button variant="primary" big onClick={() => setStep('form')}>
            Créer mon profil
          </Button>
          <Button big disabled aria-describedby="demo-later">
            Essayer avec une saison déjà commencée
          </Button>
          <Muted>
            <span id="demo-later">La démo arrive avec le panneau de statut (phase 3).</span>
          </Muted>
          <Panel title="Données">
            <Muted>Tes données restent sur cet appareil. Effacer les données du navigateur les supprime : pense à l’export JSON.</Muted>
          </Panel>
        </div>
      )}

      {step === 'form' && exercises.data !== undefined && (
        <ProfileForm
          initial={{ pseudo: '', unit: 'kg', weekdays: [1, 3, 5], equipment: ['barbell', 'rack', 'bench'], tracked: RANKED, bodyweightG: null }}
          exercises={exercises.data}
          submitLabel="Créer mon profil"
          askBodyweight
          pending={create.pending}
          error={create.error}
          onSubmit={async (values) => {
            const id = await create.run((db) => db.call('createProfile', values));
            if (id !== undefined) setStep('done');
          }}
        />
      )}

      {step === 'done' && (
        <div className="flex flex-col gap-3" data-testid="profile-created">
          <Panel title="Profil créé">
            <p>Pour obtenir un premier classement, tu peux saisir quelques séries récentes à la main. Rien d’obligatoire.</p>
          </Panel>
          <Button variant="primary" big onClick={() => router.push('/seance/?passe=1')}>
            Saisir des séries récentes
          </Button>
          <Button big onClick={() => router.push('/')}>
            Commencer sans historique
          </Button>
        </div>
      )}
    </Shell>
  );
}
