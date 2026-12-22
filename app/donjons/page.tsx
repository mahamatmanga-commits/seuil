'use client';
/**
 * Écran 4 — Failles : l'examen d'ascension en cours, les Gardiens, les failles verrouillées et
 * débloquées avec le palier de rang et le niveau requis.
 */
import { useRouter } from 'next/navigation';
import { IconLock, IconRift, IconTrial } from '@/components/icons';
import { RankEmblem } from '@/components/rank-emblem';
import { Shell } from '@/components/shell';
import { Button, ErrorText, Muted, Panel, SystemHeading } from '@/components/ui';
import { frDate } from '@/lib/client/format';
import { useDbQuery, useMutation } from '@/lib/client/hooks';
import { useDbStore } from '@/lib/client/store';
import type { DungeonView } from '@/lib/services/dungeons';

function DungeonCard({ d, profileId, busy }: { readonly d: DungeonView; readonly profileId: string; readonly busy: boolean }) {
  const enter = useMutation();
  const router = useRouter();
  return (
    <Panel title={`${d.categoryLabel} · rang ${d.tier} · niveau ${d.minLevel}`} tone={d.available ? (d.boss ? 'seal' : 'accent') : 'quiet'} testId={`dungeon-${d.id}`}>
      <div className="flex items-start gap-3">
        <RankEmblem tier={d.tier} size={48} muted={!d.available} />
        <div className="min-w-0 flex-1">
          <h3 className="font-system flex items-center gap-2 text-lg tracking-wider uppercase">
            {d.available ? <IconRift size={18} /> : <IconLock size={18} />} {d.name}
          </h3>
          <p className="text-sm text-[var(--muted)]">{d.lore}</p>
          {d.targetText !== null && <p className="mt-2">{d.targetText}</p>}
          {d.locks.length > 0 && (
            <ul className="mt-2 text-sm text-[var(--muted)]" data-testid="dungeon-locks">
              {d.locks.map((l) => (
                <li key={l}>· {l}</li>
              ))}
            </ul>
          )}
          {d.lastRun !== null && (
            <p className="mt-2 text-xs text-[var(--muted)]">
              Dernier passage : {frDate(d.lastRun.civilDate)} · {d.lastRun.status === 'cleared' ? 'franchie' : d.lastRun.status === 'failed' ? 'non franchie' : 'en cours'}
              {d.clearedThisWeek ? ' · franchie cette semaine (XP déjà acquise)' : ''}
            </p>
          )}
        </div>
      </div>
      {d.available && (
        <Button
          variant={d.boss ? 'primary' : 'secondary'}
          className="mt-3 w-full"
          disabled={busy || enter.pending}
          data-testid="enter-dungeon"
          onClick={async () => {
            const sessionId = await enter.run((db) => db.call('enterDungeon', profileId, d.id));
            if (sessionId !== undefined) router.push('/seance/');
          }}
        >
          {d.boss ? 'Affronter le Gardien' : 'Entrer dans la faille'}
        </Button>
      )}
      <ErrorText>{enter.error}</ErrorText>
    </Panel>
  );
}

export default function DungeonsPage() {
  const mode = useDbStore((s) => s.mode);
  const app = useDbQuery((db) => db.call('getAppState'), [mode]);
  const profileId = app.data?.profile?.id ?? null;
  const overview = useDbQuery(profileId === null ? null : (db) => db.call('listDungeons', profileId), [profileId]);
  const o = overview.data;
  const busy = app.data?.activeSession != null;
  return (
    <Shell>
      <SystemHeading className="mb-1">Failles</SystemHeading>
      <Muted className="mb-4">Séances de référence : chacune mesure une statistique. Le niveau les débloque, le rang les calibre. 30 XP la première fois par semaine.</Muted>
      {busy && (
        <Panel tone="quiet">
          <p>Une séance est en cours : termine-la ou abandonne-la pour entrer dans une faille.</p>
        </Panel>
      )}
      {o?.exam != null && (
        <Panel title={o.exam.title} tone="accent" testId="exam">
          <div className="flex items-center gap-3">
            <IconTrial size={32} />
            <div>
              <p className="font-system text-2xl font-bold">Rang {o.exam.target}</p>
              <p>{o.exam.body}</p>
              <Muted>
                Seuil {o.exam.threshold} pts · ouvert le {frDate(o.exam.openedOn)}
                {o.exam.failedAttempts > 0 ? ` · ${o.exam.failedAttempts} tentative(s) sans réussite` : ' · aucune tentative pour l’instant'}
              </Muted>
            </div>
          </div>
        </Panel>
      )}
      {o !== undefined && profileId !== null && (
        <>
          <p className="font-system mt-2 mb-2 text-sm tracking-[0.3em] text-[var(--seal)] uppercase">Gardiens</p>
          {o.bosses.map((d) => (
            <DungeonCard key={d.id} d={d} profileId={profileId} busy={busy} />
          ))}
          <p className="font-system mt-6 mb-2 text-sm tracking-[0.3em] text-[var(--muted)] uppercase">Failles</p>
          {o.dungeons.map((d) => (
            <DungeonCard key={d.id} d={d} profileId={profileId} busy={busy} />
          ))}
        </>
      )}
    </Shell>
  );
}
