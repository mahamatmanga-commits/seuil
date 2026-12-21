'use client';
/**
 * Ouvre la base dans un Web Worker. Un verrou (Web Locks) garantit qu'un seul onglet la possède :
 * deux onglets ne peuvent rien dupliquer. Un second onglet peut reprendre la main explicitement.
 */
import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { DbClient } from '@/lib/client/db-client';
import { errorMessage } from '@/lib/client/hooks';
import { useDbStore } from '@/lib/client/store';

const LOCK = 'seuil-db';
const DATABASE = 'seuil.sqlite3';

export function DbProvider({ children }: { readonly children: ReactNode }) {
  const status = useDbStore((s) => s.status);
  const error = useDbStore((s) => s.error);
  const release = useRef<(() => void) | null>(null);

  const boot = useCallback(async () => {
    const { setClient, setStatus, bump } = useDbStore.getState();
    const client = new DbClient();
    try {
      await client.open(DATABASE);
      setClient(client);
      setStatus('ready');
      bump();
    } catch (e) {
      client.terminate();
      setStatus('error', errorMessage(e));
    }
    return client;
  }, []);

  const acquire = useCallback(
    (steal: boolean) => {
      const { setStatus, setClient } = useDbStore.getState();
      setStatus('booting');
      if (typeof navigator === 'undefined' || navigator.locks === undefined) {
        void boot();
        return;
      }
      let client: DbClient | null = null;
      navigator.locks
        .request(LOCK, steal ? { steal: true } : { ifAvailable: true }, async (lock) => {
          if (lock === null) {
            setStatus('blocked');
            return;
          }
          client = await boot();
          await new Promise<void>((resolve) => {
            release.current = resolve;
          });
          client.terminate();
        })
        .catch(() => {
          // Un autre onglet a repris la base : on la libère aussitôt.
          client?.terminate();
          setClient(null);
          setStatus('stolen');
        });
    },
    [boot],
  );

  useEffect(() => {
    acquire(false);
    return () => release.current?.();
  }, [acquire]);

  if (status === 'ready') return <>{children}</>;
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6" data-testid="db-gate">
      {status === 'booting' && <p>Ouverture des données locales…</p>}
      {(status === 'blocked' || status === 'stolen') && (
        <>
          <p className="text-lg font-semibold">
            {status === 'blocked' ? 'SEUIL est déjà ouvert dans un autre onglet.' : 'SEUIL a été ouvert dans un autre onglet.'}
          </p>
          <p className="text-[var(--muted)]">Un seul onglet à la fois peut écrire dans les données de cet appareil.</p>
          <button className="min-h-11 rounded border border-[var(--accent)] px-4 py-3 font-semibold" onClick={() => acquire(true)}>
            Utiliser ici
          </button>
        </>
      )}
      {status === 'error' && (
        <>
          <p className="text-lg font-semibold">Impossible d’ouvrir les données locales.</p>
          <pre className="whitespace-pre-wrap text-sm text-[var(--danger)]">{error}</pre>
          <p className="text-[var(--muted)]">Ce navigateur doit permettre le stockage local (OPFS). La navigation privée peut le bloquer.</p>
        </>
      )}
    </main>
  );
}
