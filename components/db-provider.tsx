'use client';
/**
 * Ouvre la base dans un Web Worker. Un verrou (Web Locks) garantit qu'un seul onglet la possède :
 * deux onglets ne peuvent rien dupliquer. Un second onglet peut reprendre la main explicitement.
 * La démo vit dans un autre fichier de base : y entrer ou en sortir ne touche pas aux vraies données.
 */
import { useCallback, useEffect, useRef, type ReactNode } from 'react';
import { DbClient } from '@/lib/client/db-client';
import { errorMessage } from '@/lib/client/hooks';
import { storeMode, storedMode, useDbStore, type DataMode } from '@/lib/client/store';
import { DEMO_DATABASE, REAL_DATABASE } from '@/lib/worker/protocol';

const LOCK = 'seuil-db';

export function DbProvider({ children }: { readonly children: ReactNode }) {
  const status = useDbStore((s) => s.status);
  const error = useDbStore((s) => s.error);
  const release = useRef<(() => void) | null>(null);
  const clientRef = useRef<DbClient | null>(null);

  /** Ouvre le fichier du mode demandé ; la démo est régénérée à chaque entrée. */
  const openMode = useCallback(async (client: DbClient, mode: DataMode, fresh: boolean) => {
    const { setMode } = useDbStore.getState();
    await client.open(mode === 'demo' ? DEMO_DATABASE : REAL_DATABASE);
    if (mode === 'demo') {
      const state = await client.call('getAppState');
      if (fresh || state.profile === null) await client.call('resetDemo');
    }
    setMode(mode);
  }, []);

  const boot = useCallback(async () => {
    const { setClient, setStatus, bump } = useDbStore.getState();
    const client = new DbClient();
    clientRef.current = client;
    try {
      await openMode(client, storedMode(), false);
      setClient(client);
      setStatus('ready');
      bump();
    } catch (e) {
      client.terminate();
      setStatus('error', errorMessage(e));
    }
    return client;
  }, [openMode]);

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
    useDbStore.setState({
      switchMode: async (mode) => {
        const client = clientRef.current;
        if (client === null) return;
        const { setStatus, bump } = useDbStore.getState();
        setStatus('booting');
        storeMode(mode);
        try {
          await openMode(client, mode, mode === 'demo');
          setStatus('ready');
        } catch (e) {
          setStatus('error', errorMessage(e));
        }
        bump();
      },
    });
    acquire(false);
    return () => release.current?.();
  }, [acquire, openMode]);

  if (status === 'ready') return <>{children}</>;
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6" data-testid="db-gate">
      {status === 'booting' && <p className="font-system tracking-[0.2em] text-[var(--accent)] uppercase">Ouverture des données locales…</p>}
      {(status === 'blocked' || status === 'stolen') && (
        <>
          <p className="text-lg font-semibold">
            {status === 'blocked' ? 'SEUIL est déjà ouvert dans un autre onglet.' : 'SEUIL a été ouvert dans un autre onglet.'}
          </p>
          <p className="text-[var(--muted)]">Un seul onglet à la fois peut écrire dans les données de cet appareil.</p>
          <button
            className="bevel bevel-sm min-h-11 bg-[var(--accent)] px-4 py-3 font-system font-semibold tracking-wider text-[var(--ink)] uppercase"
            onClick={() => acquire(true)}
          >
            Utiliser ici
          </button>
        </>
      )}
      {status === 'error' && (
        <>
          <p className="text-lg font-semibold">Impossible d’ouvrir les données locales.</p>
          <pre className="text-sm whitespace-pre-wrap text-[var(--danger)]">{error}</pre>
          <p className="text-[var(--muted)]">Ce navigateur doit permettre le stockage local (OPFS). La navigation privée peut le bloquer.</p>
        </>
      )}
    </main>
  );
}
