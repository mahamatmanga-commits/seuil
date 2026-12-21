'use client';
/**
 * Bibliothèque d'exercices, filtrable par matériel et par zone, et exercices personnalisés.
 * Chaque exercice dit comment saisir sa charge.
 */
import { useMemo, useState } from 'react';
import { Shell } from '@/components/shell';
import { Button, ErrorText, Muted, Panel, Toggle, inputClass } from '@/components/ui';
import { loadGameConfig } from '@/lib/config';
import { useDbQuery, useMutation } from '@/lib/client/hooks';
import { EQUIPMENT, LOAD_MODES, MOVEMENT_PATTERNS, MUSCLE_GROUPS, type Equipment, type LoadMode, type MovementPattern, type MuscleGroup } from '@/lib/engine';

const config = loadGameConfig();
const groups = config.questCatalog.groups;

const PATTERNS: Record<MovementPattern, string> = {
  horizontalPush: 'Poussée horizontale',
  verticalPush: 'Poussée verticale',
  horizontalPull: 'Tirage horizontal',
  verticalPull: 'Tirage vertical',
  squat: 'Squat',
  hinge: 'Charnière de hanche',
  lunge: 'Fente',
  isolation: 'Isolation',
  core: 'Gainage',
  cardio: 'Cardio',
};

function CustomForm({ profileId }: { readonly profileId: string }) {
  const create = useMutation();
  const [name, setName] = useState('');
  const [pattern, setPattern] = useState<MovementPattern>('isolation');
  const [muscles, setMuscles] = useState<MuscleGroup[]>([]);
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [loadMode, setLoadMode] = useState<LoadMode>('perDumbbell');
  const [unilateral, setUnilateral] = useState(false);
  return (
    <Panel title="Nouvel exercice personnalisé">
      <div className="flex flex-col gap-3">
        <input className={inputClass} placeholder="Nom" value={name} onChange={(e) => setName(e.target.value)} aria-label="Nom de l’exercice" />
        <label className="flex flex-col gap-1">
          <span className="text-sm">Mouvement</span>
          <select className={inputClass} value={pattern} onChange={(e) => setPattern(e.target.value as MovementPattern)}>
            {MOVEMENT_PATTERNS.map((p) => (
              <option key={p} value={p}>
                {PATTERNS[p]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm">Saisie de la charge</span>
          <select className={inputClass} value={loadMode} onChange={(e) => setLoadMode(e.target.value as LoadMode)}>
            {LOAD_MODES.map((m) => (
              <option key={m} value={m}>
                {config.lore.loadModes[m]}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Groupes musculaires">
          {MUSCLE_GROUPS.map((g) => (
            <Toggle key={g} pressed={muscles.includes(g)} onChange={(on) => setMuscles(on ? [...muscles, g] : muscles.filter((x) => x !== g))}>
              {groups[g].label}
            </Toggle>
          ))}
        </div>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Matériel nécessaire">
          {EQUIPMENT.map((e) => (
            <Toggle key={e} pressed={equipment.includes(e)} onChange={(on) => setEquipment(on ? [...equipment, e] : equipment.filter((x) => x !== e))}>
              {config.equipmentLabels[e]}
            </Toggle>
          ))}
        </div>
        <Toggle pressed={unilateral} onChange={setUnilateral}>
          Unilatéral
        </Toggle>
        <Muted>Un exercice personnalisé garde ses records et ses courbes, sans score de rang.</Muted>
        <ErrorText>{create.error}</ErrorText>
        <Button
          variant="primary"
          disabled={create.pending}
          onClick={async () => {
            const done = await create.run((db) =>
              db.call('createCustomExercise', profileId, { name, pattern, muscleGroups: muscles, equipment, loadMode, unilateral, variantOf: null }),
            );
            if (done !== undefined) setName('');
          }}
        >
          Ajouter l’exercice
        </Button>
      </div>
    </Panel>
  );
}

export default function ExercisesPage() {
  const app = useDbQuery((db) => db.call('getAppState'), []);
  const profile = app.data?.profile ?? null;
  const profileId = profile?.id ?? null;
  const list = useDbQuery(profileId === null ? null : (db) => db.call('listExercises', profileId, true), [profileId]);
  const archive = useMutation();
  const [onlyMine, setOnlyMine] = useState(true);
  const [zone, setZone] = useState<MuscleGroup | 'cardio' | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const filtered = useMemo(
    () =>
      (list.data ?? []).filter(
        (e) =>
          (showArchived || !e.archived) &&
          (!onlyMine || profile === null || e.equipment.every((x) => profile.equipment.includes(x))) &&
          (zone === null || (zone === 'cardio' ? e.pattern === 'cardio' : e.muscleGroups.includes(zone))),
      ),
    [list.data, onlyMine, zone, profile, showArchived],
  );

  return (
    <Shell>
      <h1 className="font-system mb-4 text-2xl tracking-[0.12em] uppercase">Exercices</h1>
      <div className="mb-3 flex flex-wrap gap-2">
        <Toggle pressed={onlyMine} onChange={setOnlyMine}>
          Mon matériel
        </Toggle>
        <Toggle pressed={showArchived} onChange={setShowArchived}>
          Archivés
        </Toggle>
      </div>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Zone">
        <Toggle pressed={zone === null} onChange={() => setZone(null)}>
          Toutes zones
        </Toggle>
        {MUSCLE_GROUPS.map((g) => (
          <Toggle key={g} pressed={zone === g} onChange={() => setZone(g)}>
            {groups[g].label}
          </Toggle>
        ))}
        <Toggle pressed={zone === 'cardio'} onChange={() => setZone('cardio')}>
          Cardio
        </Toggle>
      </div>

      <Panel title={`${filtered.length} exercice(s)`} testId="exercise-list">
        <ul>
          {filtered.map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-2 border-b border-[var(--line)] py-2">
              <span>
                {e.name}
                {e.rankable && <span className="ml-2 text-xs text-[var(--accent)]">barème v1</span>}
                {e.custom && <span className="ml-2 text-xs text-[var(--muted)]">personnel</span>}
                <span className="block text-xs text-[var(--muted)]">
                  {PATTERNS[e.pattern]} · {e.loadHint}
                  {e.unilateral ? ' · unilatéral' : ''}
                  {e.equipment.length > 0 ? ` · ${e.equipment.map((x) => config.equipmentLabels[x]).join(', ')}` : ' · sans matériel'}
                </span>
              </span>
              {e.custom && profileId !== null && (
                <Button onClick={() => archive.run((db) => db.call('archiveExercise', profileId, e.id, !e.archived))}>
                  {e.archived ? 'Restaurer' : 'Archiver'}
                </Button>
              )}
            </li>
          ))}
        </ul>
      </Panel>
      {profileId !== null && <CustomForm profileId={profileId} />}
    </Shell>
  );
}
