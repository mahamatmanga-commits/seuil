'use client';
/**
 * Historique brut : journal des séances (corrigeable), records, score jour par jour.
 * La courbe de progression arrive en phase 3 ; les instantanés quotidiens sont déjà stockés.
 */
import { useState } from 'react';
import { RecapPanel } from '@/components/recap-panel';
import { Shell } from '@/components/shell';
import { Button, ErrorText, Muted, Panel } from '@/components/ui';
import { ScoreChart } from '@/components/charts/score-chart';
import { SetRow } from '@/components/tracker';
import { loadGameConfig } from '@/lib/config';
import { frDate } from '@/lib/client/format';
import { useDbQuery, useMutation } from '@/lib/client/hooks';
import type { ExerciseView } from '@/lib/services/exercises';
import type { HistoryEntry } from '@/lib/services/sessions';

function SessionDetail({ entry, names, unit }: { readonly entry: HistoryEntry; readonly names: ReadonlyMap<string, string>; readonly unit: 'kg' | 'lb' }) {
  const detail = useDbQuery((db) => db.call('getSession', entry.id), [entry.id]);
  const recap = useDbQuery(entry.status === 'finished' ? (db) => db.call('getRecap', entry.id) : null, [entry.id]);
  const remove = useMutation();
  const [showRecap, setShowRecap] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const sets = detail.data?.sets ?? [];
  return (
    <div className="mt-2">
      <ul className="text-sm">
        {sets.map((s, i) => (
          <SetRow key={s.id} set={s} unit={unit} index={i + 1} label={names.get(s.exerciseId) ?? s.exerciseId} />
        ))}
      </ul>
      {entry.status === 'finished' && (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button onClick={() => setShowRecap(!showRecap)}>{showRecap ? 'Masquer le bilan' : 'Voir le bilan'}</Button>
          <Button variant="danger" onClick={() => setConfirm(true)}>
            Supprimer la séance
          </Button>
        </div>
      )}
      {showRecap && recap.data !== undefined && <RecapPanel recap={recap.data} />}
      {confirm && (
        <div className="mt-2 rounded border border-[var(--danger)] p-2">
          <p>Supprimer cette séance et ses {sets.length} série(s) ? Les scores, records et rangs seront recalculés.</p>
          <div className="mt-2 flex gap-2">
            <Button variant="danger" onClick={() => remove.run((db) => db.call('deleteSession', entry.id))}>
              Confirmer
            </Button>
            <Button onClick={() => setConfirm(false)}>Annuler</Button>
          </div>
        </div>
      )}
      <ErrorText>{remove.error}</ErrorText>
      <Muted>Corriger ou supprimer une série rejoue tous les calculs : records, scores et rangs.</Muted>
    </div>
  );
}

const thresholds = loadGameConfig().bareme.rankThresholds;

export default function HistoryPage() {
  const app = useDbQuery((db) => db.call('getAppState'), []);
  const profileId = app.data?.profile?.id ?? null;
  const unit = app.data?.profile?.unit ?? 'kg';
  const sessions = useDbQuery(profileId === null ? null : (db) => db.call('listSessions', profileId), [profileId]);
  const records = useDbQuery(profileId === null ? null : (db) => db.call('listRecords', profileId), [profileId]);
  const status = useDbQuery(profileId === null ? null : (db) => db.call('getStatus', profileId), [profileId]);
  const exercises = useDbQuery(profileId === null ? null : (db) => db.call('listExercises', profileId, true), [profileId]);
  const names = new Map((exercises.data ?? []).map((e: ExerciseView) => [e.id, e.name]));
  const [open, setOpen] = useState<string | null>(null);

  return (
    <Shell>
      <h1 className="font-system mb-4 text-2xl tracking-[0.12em] uppercase">Historique</h1>

      <Panel title="Courbe du score" testId="history-curve">
        <ScoreChart data={status.data?.history ?? []} thresholds={thresholds} />
        <Muted className="mt-1">Score courant de chaque jour, recalculé et stocké quotidiennement. Lignes pointillées : seuils de rang. {status.data?.baremeLabel}</Muted>
      </Panel>

      <Panel title="Journal des séances" testId="history-sessions">
        {sessions.data?.length === 0 && <Muted>Aucune séance pour l’instant.</Muted>}
        <ul>
          {(sessions.data ?? []).map((h) => (
            <li key={h.id} className="border-b border-[var(--line)] py-2" data-testid="history-entry">
              <button type="button" className="min-h-11 w-full text-left" onClick={() => setOpen(open === h.id ? null : h.id)} aria-expanded={open === h.id}>
                <span className="font-semibold">{frDate(h.civilDate)}</span>
                {h.status === 'inProgress' && <span className="ml-2 text-[var(--accent)]">en cours</span>}
                {h.origin === 'backfill' && <span className="ml-2 text-[var(--muted)]">saisie après coup</span>}
                <span className="block text-sm text-[var(--muted)]">
                  {h.workingSets} série(s) de travail · {h.exerciseIds.map((id) => names.get(id) ?? id).join(', ')}
                  {h.durationMin !== null ? ` · ${h.durationMin} min` : ''}
                </span>
              </button>
              {open === h.id && <SessionDetail entry={h} names={names} unit={unit} />}
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="Marques" testId="history-records">
        {records.data?.length === 0 && <Muted>Aucune marque pour l’instant.</Muted>}
        <ul>
          {(records.data ?? []).map((r) => (
            <li key={r.exerciseId} className="flex justify-between gap-2 border-b border-[var(--line)] py-2">
              <span>{r.exerciseName}</span>
              <span className="text-right">
                {r.text}
                <span className="block text-xs text-[var(--muted)]">{frDate(r.civilDate)}</span>
              </span>
            </li>
          ))}
        </ul>
      </Panel>

      <Panel title="Score jour par jour" testId="history-scores">
        <Muted>Vue tableau des 14 derniers jours.</Muted>
        <ul className="mt-2 text-sm">
          {(status.data?.history ?? [])
            .slice(-14)
            .reverse()
            .map((h) => (
              <li key={h.civilDate} className="flex justify-between py-1">
                <span>{frDate(h.civilDate)}</span>
                <span>{h.points === null ? 'en attente' : `${h.points} pts${h.status === 'provisional' ? ' (provisoire)' : ''}`}</span>
              </li>
            ))}
        </ul>
      </Panel>
    </Shell>
  );
}
