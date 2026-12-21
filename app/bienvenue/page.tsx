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
import { useDbStore } from '@/lib/client/store';

const RANKED = ['ex.bench.barbell', 'ex.squat.back', 'ex.deadlift', 'ex.ohp.standing'];

export default function Welcome() {
  const router = useRouter();
  const app = useDbQuery((db) => db.call('getAppState'), []);
  const exercises = useDbQuery((db) => db.call('listExercises', ''), []);
  const create = useMutation();
  const switchMode = useDbStore((s) => s.switchMode);
  const mode = useDbStore((s) => s.mode);
  const [step, setStep] = useState<'doors' | 'form' | 'done'>('doors');

  useEffect(() => {
    if (step !== 'done' && app.data?.profile && mode === 'real') router.replace('/');
  }, [app.data, router, step, mode]);

  return (
    <Shell nav={false}>
      <div className="mt-6 mb-8 text-center">
        <p className="font-system text-xs tracking-[0.5em] text-[var(--muted)] uppercase">{app.data?.entityName ?? 'La Vigie'}</p>
        <h1 className="font-system mt-2 text-6xl font-bold tracking-[0.3em] text-[var(--accent)] drop-shadow-[0_0_12px_var(--accent)]">{app.data?.appName ?? 'SEUIL'}</h1>
        <p className="mt-4 text-[var(--muted)]">Une nuit, la Vigie s’est allumée. Elle ne promet rien. Elle mesure.</p>
      </div>

      {step === 'doors' && (
        <div className="flex flex-col gap-3">
          <Button variant="primary" big onClick={() => setStep('form')}>
            Créer mon profil
          </Button>
          <Button
            big
            data-testid="enter-demo"
            onClick={async () => {
              await switchMode('demo');
              router.push('/');
            }}
          >
            Essayer avec une saison déjà commencée
          </Button>
          <Muted>La démo utilise des données fictives, dans un espace séparé. En sortir ne touche pas à tes données.</Muted>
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
