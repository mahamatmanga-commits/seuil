'use client';
/**
 * Tracker de séance : exercice en cours, dernière performance, série précédente, cible,
 * champs préremplis, gros bouton « Valider la série ». Une série identique à la précédente
 * se valide en un seul geste. Aucun plein écran entre deux séries.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { parseLoadInput, formatMass, type Grams, type MassUnit, type MuscleGroup } from '@/lib/engine';
import { loadGameConfig } from '@/lib/config';
import type { ExerciseView } from '@/lib/services/exercises';
import type { ProfileView } from '@/lib/services/profile';
import type { RecapView, SessionView, SetView } from '@/lib/services/sessions';
import { durationInput, frDate, parseDuration, setText } from '@/lib/client/format';
import { newKey, useDbQuery, useMutation } from '@/lib/client/hooks';
import { RestTimer, startRestTimer } from './rest-timer';
import { Button, ErrorText, Muted, Panel, Toggle, inputClass } from './ui';

const config = loadGameConfig();
const LOAD_STEP_G = 2500;

type Fields = { load: string; reps: string; duration: string };

const usesLoad = (e: ExerciseView) => e.loadMode !== 'bodyweight' && e.loadMode !== 'duration';
const usesReps = (e: ExerciseView) => e.loadMode !== 'duration';

function fieldsFrom(set: Pick<SetView, 'loadG' | 'reps' | 'durationSec'> | undefined, unit: MassUnit): Fields {
  return {
    load: set?.loadG == null ? '' : formatMass(set.loadG as Grams, unit),
    reps: set?.reps == null ? '' : String(set.reps),
    duration: set?.durationSec == null ? '' : durationInput(set.durationSec),
  };
}

/* ───────────────────────── Choix de l'exercice ───────────────────────── */

function ExercisePicker({
  exercises,
  tracked,
  done,
  current,
  onPick,
}: {
  readonly exercises: readonly ExerciseView[];
  readonly tracked: readonly string[];
  readonly done: readonly string[];
  readonly current: string | null;
  readonly onPick: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const byId = useMemo(() => new Map(exercises.map((e) => [e.id, e])), [exercises]);
  const quick = [...new Set([...tracked, ...done])].filter((id) => byId.has(id));
  const filtered = exercises.filter((e) => e.name.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className="mb-3">
      <div className="flex flex-wrap gap-2" data-testid="exercise-chips">
        {quick.map((id) => (
          <Toggle key={id} pressed={id === current} onChange={() => onPick(id)}>
            {byId.get(id)!.name}
          </Toggle>
        ))}
        <Toggle pressed={open} onChange={setOpen}>
          Autre exercice
        </Toggle>
      </div>
      {open && (
        <div className="mt-2 rounded border border-[var(--line)] p-2">
          <input
            className={inputClass}
            placeholder="Chercher un exercice"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Chercher un exercice"
          />
          <ul className="mt-2 max-h-72 overflow-y-auto">
            {filtered.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  className="min-h-11 w-full border-b border-[var(--line)] px-2 py-2 text-left"
                  onClick={() => {
                    onPick(e.id);
                    setOpen(false);
                    setQuery('');
                  }}
                >
                  {e.name}
                  <span className="block text-xs text-[var(--muted)]">
                    {config.questCatalog.groups[e.muscleGroups[0] as MuscleGroup]?.label ?? 'Cardio'} · {e.loadHint}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/* ───────────────────────── Saisie d'une série ───────────────────────── */

function SetEntry({
  session,
  exercise,
  profile,
  previous,
}: {
  readonly session: SessionView;
  readonly exercise: ExerciseView;
  readonly profile: ProfileView;
  readonly previous: SetView | undefined;
}) {
  const unit = profile.unit;
  const add = useMutation();
  const [fields, setFields] = useState<Fields>(() => fieldsFrom(previous, unit));
  const [warmup, setWarmup] = useState(false);
  const [rpe, setRpe] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Clé d'idempotence : la même tant que la série n'est pas enregistrée (un double appui n'en crée qu'une).
  const pendingId = useRef(newKey());

  // Préremplissage depuis la série précédente comparable, à chaque changement d'exercice ou de série.
  const previousKey = `${exercise.id}:${previous?.id ?? 'none'}`;
  useEffect(() => {
    setFields(fieldsFrom(previous, unit));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previousKey]);

  const stepLoad = (delta: number) => {
    const current = parseLoadInput(fields.load === '' ? '0' : fields.load, unit) ?? 0;
    setFields({ ...fields, load: formatMass(Math.max(0, current + delta) as Grams, unit) });
  };
  const stepReps = (delta: number) => setFields({ ...fields, reps: String(Math.max(0, (Number(fields.reps) || 0) + delta)) });

  const validate = async () => {
    let loadG: number | null = null;
    if (usesLoad(exercise) && fields.load.trim() !== '') {
      loadG = parseLoadInput(fields.load, unit);
      if (loadG === null) return setError('Charge illisible. Exemple : 72,5');
    }
    const reps = usesReps(exercise) && fields.reps.trim() !== '' ? Number(fields.reps) : null;
    if (reps !== null && (!Number.isInteger(reps) || reps < 0)) return setError('Nombre de répétitions invalide.');
    const durationSec = !usesReps(exercise) ? parseDuration(fields.duration) : null;
    if (!usesReps(exercise) && durationSec === null) return setError('Durée illisible. Exemple : 1:30');
    if (usesReps(exercise) && reps === null) return setError('Indique le nombre de répétitions.');
    setError(null);
    const saved = await add.run((db) =>
      db.call('addSet', session.id, {
        id: pendingId.current,
        exerciseId: exercise.id,
        kind: warmup ? 'warmup' : 'working',
        loadG,
        reps,
        durationSec,
        rpe,
        note: note.trim() === '' ? null : note,
      }),
    );
    if (saved !== undefined) {
      pendingId.current = newKey();
      setNote('');
      setRpe(null);
      if (profile.restTimerEnabled) startRestTimer(session.id, profile.restTimerSec);
    }
  };

  const loadLabel = exercise.loadMode === 'addedWeight' ? 'Lest' : exercise.loadMode === 'assisted' ? 'Assistance' : 'Charge';
  return (
    <div data-testid="set-entry">
      <div className="grid grid-cols-2 gap-3">
        {usesLoad(exercise) && (
          <label className="flex flex-col gap-1">
            <span className="text-sm">
              {loadLabel} ({unit}) <span className="text-[var(--muted)]">· {exercise.loadHint}</span>
            </span>
            <input
              className={`${inputClass} text-2xl`}
              inputMode="decimal"
              value={fields.load}
              onChange={(e) => setFields({ ...fields, load: e.target.value })}
              aria-label={`${loadLabel} en ${unit}`}
              data-testid="input-load"
            />
            <span className="flex gap-1">
              <Button className="flex-1" onClick={() => stepLoad(-LOAD_STEP_G)} aria-label="Retirer 2,5">
                −2,5
              </Button>
              <Button className="flex-1" onClick={() => stepLoad(LOAD_STEP_G)} aria-label="Ajouter 2,5">
                +2,5
              </Button>
            </span>
          </label>
        )}
        {usesReps(exercise) ? (
          <label className="flex flex-col gap-1">
            <span className="text-sm">Répétitions</span>
            <input
              className={`${inputClass} text-2xl`}
              inputMode="numeric"
              value={fields.reps}
              onChange={(e) => setFields({ ...fields, reps: e.target.value })}
              aria-label="Répétitions"
              data-testid="input-reps"
            />
            <span className="flex gap-1">
              <Button className="flex-1" onClick={() => stepReps(-1)} aria-label="Une répétition de moins">
                −1
              </Button>
              <Button className="flex-1" onClick={() => stepReps(1)} aria-label="Une répétition de plus">
                +1
              </Button>
            </span>
          </label>
        ) : (
          <label className="col-span-2 flex flex-col gap-1">
            <span className="text-sm">Durée (min:s)</span>
            <input
              className={`${inputClass} text-2xl`}
              inputMode="numeric"
              value={fields.duration}
              placeholder="1:30"
              onChange={(e) => setFields({ ...fields, duration: e.target.value })}
              aria-label="Durée"
              data-testid="input-duration"
            />
          </label>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Toggle pressed={warmup} onChange={setWarmup}>
          Échauffement
        </Toggle>
        <Toggle pressed={more} onChange={setMore}>
          Ressenti et note
        </Toggle>
      </div>
      {more && (
        <div className="mt-2 flex flex-col gap-2">
          <div className="flex flex-wrap gap-1" role="group" aria-label="Ressenti (RPE)">
            {[6, 7, 8, 9, 10].map((v) => (
              <Toggle key={v} pressed={rpe === v} onChange={(on) => setRpe(on ? v : null)}>
                RPE {v}
              </Toggle>
            ))}
          </div>
          <input className={inputClass} placeholder="Note (facultatif)" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Note" />
        </div>
      )}

      <ErrorText>{error ?? add.error}</ErrorText>
      {/* Toujours visible juste au-dessus de la navigation : jamais recouvert, toujours à un geste. */}
      <div className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-[5] -mx-4 mt-3 bg-[var(--panel)] px-4 py-2">
        <Button variant="primary" big onClick={validate} disabled={add.pending} data-testid="validate-set">
          Valider la série
        </Button>
      </div>
    </div>
  );
}

/* ───────────────────────── Séries de l'exercice ───────────────────────── */

export function SetRow({
  set,
  unit,
  index,
  label,
}: {
  readonly set: SetView;
  readonly unit: MassUnit;
  readonly index: number;
  readonly label?: string;
}) {
  const edit = useMutation();
  const [mode, setMode] = useState<'view' | 'edit' | 'delete'>('view');
  const [fields, setFields] = useState<Fields>(() => fieldsFrom(set, unit));
  const preview = useDbQuery(mode === 'delete' ? (db) => db.call('previewSetChange', set.id, { kind: 'delete' }) : null, [mode, set.id]);

  const save = async () => {
    const loadG = fields.load.trim() === '' ? null : parseLoadInput(fields.load, unit);
    const reps = fields.reps.trim() === '' ? null : Number(fields.reps);
    const durationSec = fields.duration.trim() === '' ? null : parseDuration(fields.duration);
    const done = await edit.run((db) => db.call('updateSet', set.id, { loadG, reps, durationSec }));
    if (done !== undefined) setMode('view');
  };

  return (
    <li className="border-b border-[var(--line)] py-2" data-testid="set-row">
      <div className="flex items-center justify-between gap-2">
        <span>
          {index}. {label === undefined ? '' : `${label} · `}
          {setText(set, unit)}
          {set.rpe !== null ? ` · RPE ${set.rpe}` : ''}
        </span>
        {mode === 'view' && (
          <span className="flex gap-1">
            <Button onClick={() => setMode('edit')}>Modifier</Button>
            <Button variant="danger" onClick={() => setMode('delete')}>
              Supprimer
            </Button>
          </span>
        )}
      </div>
      {mode === 'edit' && (
        <div className="mt-2 grid grid-cols-3 gap-2">
          <input className={inputClass} inputMode="decimal" value={fields.load} onChange={(e) => setFields({ ...fields, load: e.target.value })} aria-label="Charge" />
          <input className={inputClass} inputMode="numeric" value={fields.reps} onChange={(e) => setFields({ ...fields, reps: e.target.value })} aria-label="Répétitions" />
          <input className={inputClass} inputMode="numeric" value={fields.duration} onChange={(e) => setFields({ ...fields, duration: e.target.value })} aria-label="Durée" />
          <Button variant="primary" onClick={save} disabled={edit.pending}>
            Enregistrer
          </Button>
          <Button onClick={() => setMode('view')}>Annuler</Button>
        </div>
      )}
      {mode === 'delete' && (
        <div className="mt-2 rounded border border-[var(--danger)] p-2" data-testid="delete-preview">
          <p className="font-semibold">Supprimer cette série ?</p>
          <ul className="my-1 list-disc pl-5 text-sm">
            {(preview.data?.lines ?? ['Calcul des conséquences…']).map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
          <span className="flex gap-2">
            <Button variant="danger" disabled={preview.data === undefined || edit.pending} onClick={() => edit.run((db) => db.call('deleteSet', set.id))}>
              Confirmer la suppression
            </Button>
            <Button onClick={() => setMode('view')}>Annuler</Button>
          </span>
        </div>
      )}
      <ErrorText>{edit.error}</ErrorText>
    </li>
  );
}

/* ───────────────────────── Séance en cours ───────────────────────── */

export function Tracker({
  session,
  exercises,
  profile,
  onFinished,
}: {
  readonly session: SessionView;
  readonly exercises: readonly ExerciseView[];
  readonly profile: ProfileView;
  readonly onFinished: (recap: RecapView) => void;
}) {
  const unit = profile.unit;
  const byId = useMemo(() => new Map(exercises.map((e) => [e.id, e])), [exercises]);
  const available = exercises.filter((e) => e.equipment.every((x) => profile.equipment.includes(x)));
  const firstTracked = profile.tracked.find((id) => byId.has(id)) ?? null;
  const [current, setCurrent] = useState<string | null>(session.currentExerciseId ?? firstTracked);
  const persist = useMutation();
  const finish = useMutation();
  const bodyweight = useMutation();
  const [closing, setClosing] = useState<'none' | 'finish' | 'discard'>('none');
  const [feeling, setFeeling] = useState<number | null>(null);
  const [bwText, setBwText] = useState('');
  const finishKey = useRef(newKey());
  const dungeon = useDbQuery((db) => db.call('sessionDungeon', session.id), [session.id]);

  const exercise = current === null ? undefined : byId.get(current);
  const mine = session.sets.filter((s) => s.exerciseId === current);
  const last = useDbQuery(current === null ? null : (db) => db.call('lastPerformance', profile.id, current, session.id), [current, session.id]);
  const lastWorking = last.data?.sets ?? [];
  const previous = mine.at(-1) ?? lastWorking[0];
  const done = [...new Set(session.sets.map((s) => s.exerciseId))];

  const pick = (id: string) => {
    setCurrent(id);
    void persist.run((db) => db.call('setCurrentExercise', session.id, id));
  };

  return (
    <div data-testid="tracker">
      <div className="mb-2 flex items-baseline justify-between">
        <h1 className="font-system text-2xl tracking-[0.12em] uppercase">Séance {session.origin === 'backfill' ? 'passée' : 'en cours'}</h1>
        <span className="text-sm text-[var(--muted)]">{frDate(session.civilDate)}</span>
      </div>
      {session.bodyweightG === null && (
        <Panel title="Poids à renseigner">
          <Muted>Sans poids de corps pour cette séance, le journal fonctionne mais les mouvements classés attendent.</Muted>
          <div className="mt-2 flex gap-2">
            <input className={inputClass} inputMode="decimal" placeholder={`Poids en ${unit}`} value={bwText} onChange={(e) => setBwText(e.target.value)} aria-label="Poids de corps de la séance" />
            <Button
              onClick={() => {
                const g = parseLoadInput(bwText, unit);
                if (g !== null && g > 0) void bodyweight.run((db) => db.call('setSessionBodyweight', session.id, g));
              }}
            >
              Enregistrer
            </Button>
          </div>
          <ErrorText>{bodyweight.error}</ErrorText>
        </Panel>
      )}

      {dungeon.data != null && (
        <Panel title={dungeon.data.boss ? 'Gardien' : 'Faille'} tone={dungeon.data.boss ? 'seal' : 'accent'} testId="dungeon-banner">
          <p className="font-system text-lg tracking-wider uppercase">{dungeon.data.name}</p>
          <p>{dungeon.data.targetText}</p>
          <Muted>{dungeon.data.lore}</Muted>
        </Panel>
      )}

      <RestTimer sessionId={session.id} />

      <ExercisePicker exercises={available} tracked={profile.tracked} done={done} current={current} onPick={pick} />

      {exercise === undefined ? (
        <Muted>Choisis un exercice pour commencer.</Muted>
      ) : (
        <Panel title={exercise.name} testId="current-exercise">
          <div className="mb-3 text-sm">
            <p data-testid="last-performance">
              Dernière fois{last.data ? ` (${frDate(last.data.civilDate)})` : ''} :{' '}
              {lastWorking.length === 0 ? 'aucune' : lastWorking.map((s) => setText(s, unit)).join(' · ')}
            </p>
            <p data-testid="previous-set">Série précédente : {previous === undefined ? 'aucune' : setText(previous, unit)}</p>
            {lastWorking[0] !== undefined && (
              <p className="text-[var(--muted)]">Cible : égaler {setText(lastWorking[0], unit)}</p>
            )}
          </div>
          <SetEntry key={exercise.id} session={session} exercise={exercise} profile={profile} previous={previous} />
          {mine.length > 0 && (
            <ul className="mt-4" data-testid="set-list">
              {mine.map((s, i) => (
                <SetRow key={s.id} set={s} unit={unit} index={i + 1} />
              ))}
            </ul>
          )}
        </Panel>
      )}

      {done.length > 0 && (
        <Panel title="Cette séance">
          <ul>
            {done.map((id) => (
              <li key={id} className="flex justify-between py-1">
                <span>{byId.get(id)?.name ?? id}</span>
                <span className="text-[var(--muted)]">{session.sets.filter((s) => s.exerciseId === id && s.kind === 'working').length} série(s)</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {closing === 'none' && (
        <div className="flex flex-col gap-2">
          <Button big onClick={() => setClosing('finish')} disabled={session.sets.length === 0} data-testid="finish-session">
            Terminer la séance
          </Button>
          <Button variant="ghost" onClick={() => setClosing('discard')}>
            Abandonner la séance
          </Button>
        </div>
      )}
      {closing === 'finish' && (
        <Panel title="Terminer la séance">
          <p className="mb-2">Ressenti général (facultatif)</p>
          <div className="mb-3 flex gap-2">
            {[1, 2, 3, 4, 5].map((v) => (
              <Toggle key={v} pressed={feeling === v} onChange={(on) => setFeeling(on ? v : null)}>
                {v}
              </Toggle>
            ))}
          </div>
          <ErrorText>{finish.error}</ErrorText>
          <div className="flex flex-col gap-2">
            <Button
              variant="primary"
              big
              disabled={finish.pending}
              data-testid="confirm-finish"
              onClick={async () => {
                const recap = await finish.run(async (db) => {
                  if (feeling !== null) await db.call('updateSessionInfo', session.id, { feeling });
                  return db.call('finishSession', session.id, finishKey.current);
                });
                if (recap !== undefined) onFinished(recap);
              }}
            >
              Confirmer la fin
            </Button>
            <Button onClick={() => setClosing('none')}>Annuler</Button>
          </div>
        </Panel>
      )}
      {closing === 'discard' && (
        <Panel title="Abandonner la séance ?">
          <Muted>
            La séance et ses {session.sets.length} série(s) seront supprimées{dungeon.data != null ? ', ainsi que le passage dans la faille' : ''}. Rien d’autre ne change.
          </Muted>
          <div className="mt-2 flex gap-2">
            <Button variant="danger" onClick={() => finish.run((db) => db.call('discardSession', session.id))}>
              Abandonner
            </Button>
            <Button onClick={() => setClosing('none')}>Continuer la séance</Button>
          </div>
        </Panel>
      )}
      <p className="mt-4 text-xs text-[var(--muted)]">Chaque série est enregistrée immédiatement sur cet appareil.</p>
    </div>
  );
}
