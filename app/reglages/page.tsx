'use client';
/**
 * Réglages : profil, poids de corps, pénalités, minuteur, export et import, données locales.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { ProfileForm } from '@/components/profile-form';
import { Shell } from '@/components/shell';
import { Button, ErrorText, Muted, Panel, Toggle, inputClass } from '@/components/ui';
import { parseLoadInput } from '@/lib/engine';
import { frDate, loadText } from '@/lib/client/format';
import { useDbQuery, useMutation } from '@/lib/client/hooks';
import { usePwaStore } from '@/lib/client/pwa';
import { useDbStore } from '@/lib/client/store';
import type { ImportPreview } from '@/lib/services/transfer';

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function TransferPanel() {
  const exporter = useMutation();
  const importer = useMutation();
  const backups = useDbQuery((db) => db.call('listBackups'), []);
  const [text, setText] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [errors, setErrors] = useState<readonly string[]>([]);
  const [done, setDone] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const check = async (content: string) => {
    setDone(null);
    setText(content);
    const result = await importer.run((db) => db.call('validateImport', content));
    if (result === undefined) return;
    if (result.ok) {
      setPreview(result.preview);
      setErrors([]);
    } else {
      setPreview(null);
      setErrors(result.errors);
    }
  };

  return (
    <Panel title="Export et import" testId="transfer">
      <Muted>Les données sont stockées uniquement sur cet appareil. Effacer les données du navigateur les supprime : exporte-les régulièrement.</Muted>
      <Button
        className="mt-3 w-full"
        disabled={exporter.pending}
        data-testid="export"
        onClick={async () => {
          const json = await exporter.run((db) => db.call('exportJson'));
          if (json !== undefined) download(`seuil-export-${new Date().toISOString().slice(0, 10)}.json`, json);
        }}
      >
        Exporter toutes mes données (JSON)
      </Button>

      <label className="mt-4 flex flex-col gap-1">
        <span className="font-semibold">Importer un export</span>
        <input
          ref={file}
          type="file"
          accept="application/json,.json"
          className={inputClass}
          data-testid="import-file"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f !== undefined) await check(await f.text());
          }}
        />
      </label>
      {errors.length > 0 && (
        <div className="mt-2" data-testid="import-errors">
          <p className="font-semibold text-[var(--danger)]">Fichier refusé, tes données sont intactes :</p>
          <ul className="list-disc pl-5 text-sm text-[var(--danger)]">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      {preview !== null && text !== null && (
        <div className="mt-2 rounded border border-[var(--accent)] p-2" data-testid="import-preview">
          <p className="font-semibold">Aperçu</p>
          <ul className="text-sm">
            {preview.profiles.map((p) => (
              <li key={p.pseudo}>
                {p.pseudo} : {p.sessions} séance(s), {p.sets} série(s)
                {p.firstDate !== null && p.lastDate !== null ? `, du ${frDate(p.firstDate)} au ${frDate(p.lastDate)}` : ''}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm">Tes données actuelles seront remplacées. Une sauvegarde de secours est prise avant.</p>
          <div className="mt-2 flex gap-2">
            <Button
              variant="danger"
              disabled={importer.pending}
              data-testid="confirm-import"
              onClick={async () => {
                const result = await importer.run((db) => db.call('importReplace', text));
                if (result !== undefined) {
                  setPreview(null);
                  setText(null);
                  setDone('Import terminé. Sauvegarde de secours disponible ci-dessous.');
                  if (file.current) file.current.value = '';
                }
              }}
            >
              Remplacer mes données
            </Button>
            <Button onClick={() => setPreview(null)}>Annuler</Button>
          </div>
        </div>
      )}
      <ErrorText>{importer.error ?? exporter.error}</ErrorText>
      {done !== null && <p className="mt-2 text-[var(--accent)]">{done}</p>}

      {(backups.data?.length ?? 0) > 0 && (
        <div className="mt-4">
          <p className="font-semibold">Sauvegardes de secours</p>
          <ul>
            {backups.data!.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-2 py-1 text-sm">
                <span>
                  {new Date(b.createdAtUtc).toLocaleString('fr-FR')} · {b.reason}
                </span>
                <Button onClick={async () => download(`seuil-sauvegarde-${b.id}.json`, (await exporter.run((db) => db.call('getBackup', b.id))) ?? '')}>
                  Télécharger
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}

function DisplayPanel({ profileId }: { readonly profileId: string }) {
  const status = useDbQuery((db) => db.call('getStatus', profileId), [profileId]);
  const save = useMutation();
  const pulse = status.data?.emblemPulse;
  if (pulse === undefined) return null;
  return (
    <Panel title="Affichage">
      <div className="flex items-center justify-between gap-2">
        <span>Emblème de rang animé</span>
        <Toggle pressed={pulse.enabled} disabled={!pulse.unlocked || save.pending} onChange={(on) => save.run((db) => db.call('updateProfile', profileId, { emblemPulse: on }))}>
          {pulse.unlocked ? (pulse.enabled ? 'Activé' : 'Désactivé') : `Niveau ${pulse.unlockLevel}`}
        </Toggle>
      </div>
      <Muted className="mt-1">Débloqué au niveau {pulse.unlockLevel}. Respecte la préférence de réduction des animations.</Muted>
    </Panel>
  );
}

function megabytes(bytes: number): string {
  return `${(bytes / 1_000_000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`;
}

/** Application installable : hors ligne, installation, protection du stockage local. */
function AppPanel() {
  const supported = usePwaStore((s) => s.supported);
  const offlineReady = usePwaStore((s) => s.offlineReady);
  const version = usePwaStore((s) => s.version);
  const installEvent = usePwaStore((s) => s.installEvent);
  const standalone = usePwaStore((s) => s.standalone);
  const install = usePwaStore((s) => s.install);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [usage, setUsage] = useState<string | null>(null);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    setIos(/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
    void navigator.storage?.persisted?.().then(setPersisted, () => setPersisted(null));
    void navigator.storage?.estimate?.().then((e) => setUsage(e.usage === undefined ? null : megabytes(e.usage)), () => undefined);
  }, []);

  return (
    <Panel title="Application">
      <p data-testid="pwa-offline">
        Hors ligne :{' '}
        {!supported ? 'indisponible ici (version de développement ou navigateur sans service worker)' : offlineReady ? 'prête, tout fonctionne sans réseau' : 'préparation…'}
        {version !== null && <span className="text-xs text-[var(--muted)]"> · version {version}</span>}
      </p>
      <div className="mt-3">
        {standalone ? (
          <Muted>Installée sur cet appareil.</Muted>
        ) : installEvent !== null ? (
          <Button variant="primary" className="w-full" onClick={() => void install()} data-testid="install-app">
            Installer l’application
          </Button>
        ) : ios ? (
          <Muted>Sur iPhone ou iPad, dans Safari : bouton Partager, puis « Sur l’écran d’accueil ».</Muted>
        ) : (
          <Muted>Pour l’installer : menu du navigateur, puis « Installer l’application » ou « Ajouter à l’écran d’accueil ».</Muted>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm" data-testid="storage-state">
          Stockage protégé : {persisted === null ? 'inconnu' : persisted ? 'oui' : 'non'}
          {usage !== null && <span className="text-[var(--muted)]"> · {usage} utilisés</span>}
        </span>
        {persisted === false && (
          <Button onClick={async () => setPersisted(await navigator.storage.persist())} data-testid="persist-storage">
            Protéger
          </Button>
        )}
      </div>
      <Muted className="mt-1">Protégé, le stockage n’est pas effacé automatiquement quand l’appareil manque de place. L’export reste la seule sauvegarde.</Muted>
    </Panel>
  );
}

function DemoPanel() {
  const mode = useDbStore((s) => s.mode);
  const switchMode = useDbStore((s) => s.switchMode);
  const router = useRouter();
  return (
    <Panel title="Démo" tone="seal">
      <Muted>
        {mode === 'demo'
          ? 'Tu es dans la démo : une saison fictive, dans une base séparée. En sortir ne touche à rien.'
          : 'Une saison fictive déjà commencée, dans une base séparée : tes données ne sont ni lues ni modifiées.'}
      </Muted>
      <Button
        className="mt-3 w-full"
        data-testid="toggle-demo"
        onClick={async () => {
          await switchMode(mode === 'demo' ? 'real' : 'demo');
          router.push('/');
        }}
      >
        {mode === 'demo' ? 'Quitter la démo' : 'Essayer la démo'}
      </Button>
    </Panel>
  );
}

export default function SettingsPage() {
  const app = useDbQuery((db) => db.call('getAppState'), []);
  const profile = app.data?.profile ?? null;
  const exercises = useDbQuery(profile === null ? null : (db) => db.call('listExercises', profile.id), [profile?.id]);
  const save = useMutation();
  const [weight, setWeight] = useState('');
  const [saved, setSaved] = useState(false);

  return (
    <Shell>
      <h1 className="font-system mb-4 text-2xl tracking-[0.12em] uppercase">Réglages</h1>
      <Link href="/exercices/" className="bevel bevel-sm mb-4 flex min-h-11 items-center justify-center bg-[var(--surface)] font-system tracking-wider uppercase shadow-[inset_0_0_0_1px_var(--line)]">
        Bibliothèque d’exercices
      </Link>
      {profile !== null && (
        <>
          <Panel title="Poids de corps">
            <Muted>
              Dernier : {profile.bodyweight === null ? 'non renseigné' : `${loadText(profile.bodyweight.weightG, profile.unit)} (${frDate(profile.bodyweight.measuredOn)})`}. Il sert
              uniquement à normaliser la force ; les séances passées gardent leur valeur.
            </Muted>
            <div className="mt-2 flex gap-2">
              <input className={inputClass} inputMode="decimal" placeholder={`Poids en ${profile.unit}`} value={weight} onChange={(e) => setWeight(e.target.value)} aria-label="Poids de corps du jour" />
              <Button
                onClick={async () => {
                  const g = parseLoadInput(weight, profile.unit);
                  if (g !== null && g > 0 && (await save.run((db) => db.call('logBodyweight', profile.id, g))) !== undefined) setWeight('');
                }}
              >
                Enregistrer
              </Button>
            </div>
          </Panel>

          <Panel title="Pénalités">
            <div className="flex gap-2">
              <Toggle pressed={profile.penaltyMode === 'hard'} onChange={() => save.run((db) => db.call('updateProfile', profile.id, { penaltyMode: 'hard' }))}>
                Dures
              </Toggle>
              <Toggle pressed={profile.penaltyMode === 'soft'} onChange={() => save.run((db) => db.call('updateProfile', profile.id, { penaltyMode: 'soft' }))}>
                Souples
              </Toggle>
            </div>
            <Muted>
              Dures : directive supplémentaire après un jour manqué, rouille au-delà de 7 jours sans séance, jamais plus d’un rang perdu. Souples : seule la série repart. Effet à partir
              d’aujourd’hui.
            </Muted>
          </Panel>

          <DisplayPanel profileId={profile.id} />

          <AppPanel />

          <Panel title="Minuteur de repos">
            <div className="flex flex-wrap items-center gap-2">
              <Toggle pressed={profile.restTimerEnabled} onChange={(on) => save.run((db) => db.call('updateProfile', profile.id, { restTimerEnabled: on }))}>
                {profile.restTimerEnabled ? 'Activé' : 'Désactivé'}
              </Toggle>
              {[60, 90, 120, 180].map((sec) => (
                <Toggle key={sec} pressed={profile.restTimerSec === sec} onChange={() => save.run((db) => db.call('updateProfile', profile.id, { restTimerSec: sec }))}>
                  {sec / 60} min{sec % 60 ? ' 30' : ''}
                </Toggle>
              ))}
            </div>
          </Panel>

          {exercises.data !== undefined && (
            <Panel title="Profil">
              <ProfileForm
                key={`${profile.pseudo}-${profile.unit}-${profile.weekdays.join()}-${profile.tracked.join()}`}
                initial={{ ...profile, bodyweightG: null }}
                exercises={exercises.data}
                submitLabel="Enregistrer le profil"
                askBodyweight={false}
                pending={save.pending}
                error={save.error}
                onSubmit={async (values) => {
                  setSaved(false);
                  const done = await save.run((db) =>
                    db.call('updateProfile', profile.id, {
                      pseudo: values.pseudo,
                      unit: values.unit,
                      weekdays: values.weekdays,
                      equipment: values.equipment,
                      tracked: values.tracked,
                    }),
                  );
                  if (done !== undefined) setSaved(true);
                }}
              />
              {saved && <p className="mt-2 text-[var(--accent)]">Profil enregistré.</p>}
            </Panel>
          )}
        </>
      )}
      <ErrorText>{save.error}</ErrorText>
      <TransferPanel />
      <DemoPanel />
    </Shell>
  );
}
