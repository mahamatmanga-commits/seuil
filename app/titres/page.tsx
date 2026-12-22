'use client';
/**
 * Titres : débloqués par condition, un seul équipé, affiché sous le rang.
 */
import { IconCheck, IconLock } from '@/components/icons';
import { Shell } from '@/components/shell';
import { Button, ErrorText, Muted, Panel, Progress, SystemHeading } from '@/components/ui';
import { useDbQuery, useMutation } from '@/lib/client/hooks';
import { useDbStore } from '@/lib/client/store';

export default function TitlesPage() {
  const mode = useDbStore((s) => s.mode);
  const app = useDbQuery((db) => db.call('getAppState'), [mode]);
  const profileId = app.data?.profile?.id ?? null;
  const titles = useDbQuery(profileId === null ? null : (db) => db.call('listTitles', profileId), [profileId]);
  const equip = useMutation();
  return (
    <Shell>
      <SystemHeading className="mb-1">Titres</SystemHeading>
      <Muted className="mb-4">Un seul titre s’affiche sous le rang. Ils se débloquent par l’assiduité, les marques et les failles.</Muted>
      <ErrorText>{equip.error}</ErrorText>
      {(titles.data ?? []).map((t) => (
        <Panel key={t.id} title={t.unlocked ? 'Débloqué' : 'Verrouillé'} tone={t.equipped ? 'seal' : t.unlocked ? 'accent' : 'quiet'} testId={`title-${t.id}`}>
          <h3 className="font-system flex items-center gap-2 text-xl tracking-wider uppercase">
            {t.unlocked ? <IconCheck size={18} /> : <IconLock size={18} />} {t.name}
          </h3>
          <p className="text-sm">{t.description}</p>
          {!t.unlocked && (
            <div className="mt-2">
              <Progress value={(t.current / t.target) * 100} aria-label="Progression du titre" />
              <Muted className="mt-1">
                {t.current} / {t.target}
              </Muted>
            </div>
          )}
          {t.unlocked && profileId !== null && (
            <Button
              className="mt-3 w-full"
              variant={t.equipped ? 'secondary' : 'primary'}
              disabled={equip.pending}
              onClick={() => equip.run((db) => db.call('equipTitle', profileId, t.equipped ? null : t.id))}
            >
              {t.equipped ? 'Retirer' : 'Équiper'}
            </Button>
          )}
        </Panel>
      ))}
    </Shell>
  );
}
