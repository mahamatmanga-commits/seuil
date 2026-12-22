'use client';
/**
 * Écran 2 — Directives du jour : trois cartes, l'état de la série, le compte à rebours jusqu'à minuit,
 * les objectifs de la semaine, la zone rouge et la Veille.
 */
import { useEffect, useState } from 'react';
import { IconCheck } from '@/components/icons';
import { Shell } from '@/components/shell';
import { Button, ErrorText, Muted, Panel, Progress, SystemHeading } from '@/components/ui';
import { useDbQuery, useMutation } from '@/lib/client/hooks';
import { useDbStore } from '@/lib/client/store';
import type { QuestCard } from '@/lib/services/quests';

function Countdown({ deadline }: { readonly deadline: number }) {
  const [now, setNow] = useState(() => Date.now());
  const bump = useDbStore((s) => s.bump);
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);
  const left = Math.max(0, deadline - now);
  useEffect(() => {
    // Minuit passé : nouvelles directives.
    if (left === 0) bump();
  }, [left === 0, bump]); // eslint-disable-line react-hooks/exhaustive-deps
  const h = Math.floor(left / 3_600_000);
  const m = Math.floor((left % 3_600_000) / 60_000);
  const s = Math.floor((left % 60_000) / 1000);
  return (
    <p className="font-system text-right" data-testid="countdown" aria-label="Temps restant jusqu’à minuit">
      <span className="block text-xs tracking-[0.2em] text-[var(--muted)] uppercase">Jusqu’à minuit</span>
      <span className="text-2xl font-bold">
        {String(h).padStart(2, '0')}:{String(m).padStart(2, '0')}:{String(s).padStart(2, '0')}
      </span>
    </p>
  );
}

function Card({ q, profileId, tone }: { readonly q: QuestCard; readonly profileId: string; readonly tone: 'accent' | 'danger' }) {
  const act = useMutation();
  const done = q.completed !== null;
  const at = done ? new Date(q.completed!.atUtc).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '';
  return (
    <Panel title={`${q.slotLabel} · ${q.rewardXp} XP`} tone={done ? 'seal' : tone} testId={`quest-${q.slot}`}>
      <h3 className="font-system text-xl tracking-wider uppercase">{q.title}</h3>
      <p className="mt-1">{q.conditionText}</p>
      <p className="mt-2 text-sm text-[var(--muted)]">Pourquoi : {q.reason}</p>
      <div className="mt-3">
        <Progress value={(q.current / q.target) * 100} indicatorColor={done ? 'var(--seal)' : 'var(--accent)'} aria-label="Progression" />
        <p className="mt-1 flex justify-between text-sm">
          <span>
            {q.current} / {q.target}
          </span>
          <span className="text-[var(--muted)]">
            {q.verification === 'log' ? 'Selon ton journal' : 'Déclaration'}
            {q.minutes > 0 ? ` · ≈ ${q.minutes} min` : ''}
          </span>
        </p>
      </div>
      {done ? (
        <p className="mt-3 flex items-center gap-2 font-semibold text-[var(--seal)]" data-testid="quest-done">
          <IconCheck size={18} /> Accomplie à {at} · {q.completed!.validation === 'manual' ? 'validée manuellement' : 'selon ton journal'}
        </p>
      ) : (
        <div className="mt-3 flex gap-2">
          {q.canValidate && (
            <Button variant={q.verification === 'declaration' ? 'primary' : 'secondary'} className="flex-1" disabled={act.pending} onClick={() => act.run((db) => db.call('validateQuest', profileId, q.id))}>
              {q.verification === 'declaration' ? 'Valider' : 'Valider manuellement'}
            </Button>
          )}
          {q.canReplace && (
            <Button className="flex-1" disabled={act.pending} onClick={() => act.run((db) => db.call('replaceQuest', profileId, q.id))}>
              Remplacer
            </Button>
          )}
        </div>
      )}
      <ErrorText>{act.error}</ErrorText>
    </Panel>
  );
}

export default function QuestsPage() {
  const mode = useDbStore((s) => s.mode);
  const app = useDbQuery((db) => db.call('getAppState'), [mode]);
  const profileId = app.data?.profile?.id ?? null;
  const today = useDbQuery(profileId === null ? null : (db) => db.call('getToday', profileId), [profileId]);
  const rest = useMutation();
  const t = today.data;

  return (
    <Shell>
      <header className="mb-4 flex items-start justify-between gap-3">
        <div>
          <SystemHeading>Directives</SystemHeading>
          {t !== undefined && (
            <p className="text-sm" data-testid="streak">
              Série : {t.streak.current} jour{t.streak.current > 1 ? 's' : ''} · record {t.streak.best}
            </p>
          )}
          {t !== undefined && (
            <Muted>
              XP du jour : {t.xpToday} / {t.xpCap} · niveau {t.level.level}
            </Muted>
          )}
        </div>
        {t !== undefined && !t.frozen && <Countdown deadline={t.deadlineUtc} />}
      </header>

      {t === undefined && <Muted>Chargement des directives…</Muted>}

      {t !== undefined && t.frozen && (
        <Panel title="Veille active" tone="quiet" testId="rest-active">
          <p>Tout est gelé : directives, série, zone rouge et rouille. Aucune justification n’est demandée.</p>
          <Button className="mt-3 w-full" disabled={rest.pending} onClick={() => rest.run((db) => db.call('setRestMode', profileId!, false))}>
            Sortir de la veille
          </Button>
        </Panel>
      )}

      {t !== undefined && !t.frozen && (
        <>
          {t.portal !== null && (
            <div data-testid="portal">
              <p className="font-system mb-2 text-sm tracking-[0.3em] text-[var(--seal)] uppercase">Brèche · jusqu’au {new Date(t.portal.deadlineUtc).toLocaleString('fr-FR', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</p>
              <Card q={t.portal} profileId={profileId!} tone="accent" />
            </div>
          )}
          {t.penalty !== null && (
            <div data-testid="penalty-zone">
              <p className="font-system mb-2 text-sm tracking-[0.3em] text-[var(--danger)] uppercase">Zone rouge</p>
              <Card q={t.penalty} profileId={profileId!} tone="danger" />
            </div>
          )}
          {t.daily.map((q) => (
            <Card key={q.id} q={q} profileId={profileId!} tone="accent" />
          ))}
          {t.weekly.length > 0 && <p className="font-system mt-6 mb-2 text-sm tracking-[0.3em] text-[var(--muted)] uppercase">Objectifs de la semaine</p>}
          {t.weekly.map((q) => (
            <Card key={q.id} q={q} profileId={profileId!} tone="accent" />
          ))}
          <Panel title="Veille" tone="quiet">
            <Muted>Repos, maladie, voyage : la Veille gèle tout, à tout moment, sans justification.</Muted>
            <Button className="mt-3 w-full" disabled={rest.pending} data-testid="rest-on" onClick={() => rest.run((db) => db.call('setRestMode', profileId!, true))}>
              Activer la veille
            </Button>
            <Muted className="mt-2">
              Pénalités {t.penaltyMode === 'hard' ? 'dures' : 'souples'} (modifiable dans Réglages). Les séries, le tonnage et les records ne rapportent jamais d’XP directe.
            </Muted>
          </Panel>
        </>
      )}
      <ErrorText>{rest.error ?? today.error}</ErrorText>
    </Shell>
  );
}
