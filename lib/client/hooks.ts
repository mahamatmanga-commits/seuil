'use client';
/**
 * Accès aux services depuis React : requêtes relancées après chaque écriture, mutations sérialisées.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { DbCallError, type DbClient } from './db-client';
import { useDbStore } from './store';

export interface QueryState<T> {
  readonly data: T | undefined;
  readonly error: string | null;
  readonly loading: boolean;
}

export function useDbQuery<T>(fn: ((db: DbClient) => Promise<T>) | null, deps: readonly unknown[]): QueryState<T> {
  const client = useDbStore((s) => s.client);
  const status = useDbStore((s) => s.status);
  const version = useDbStore((s) => s.version);
  const [state, setState] = useState<QueryState<T>>({ data: undefined, error: null, loading: true });
  const fnRef = useRef(fn);
  fnRef.current = fn;
  useEffect(() => {
    const current = fnRef.current;
    if (status !== 'ready' || client === null || current === null) return;
    let cancelled = false;
    setState((s) => ({ ...s, loading: true }));
    current(client).then(
      (data) => !cancelled && setState({ data, error: null, loading: false }),
      (error: unknown) => !cancelled && setState({ data: undefined, error: errorMessage(error), loading: false }),
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, status, version, ...deps]);
  return state;
}

export function errorMessage(error: unknown): string {
  if (error instanceof DbCallError) return error.details.length > 0 ? `${error.message}\n${error.details.join('\n')}` : error.message;
  return error instanceof Error ? error.message : String(error);
}

/** Mutation : une seule à la fois par composant (un double clic n'envoie rien de plus), puis invalidation. */
export function useMutation() {
  const client = useDbStore((s) => s.client);
  const bump = useDbStore((s) => s.bump);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const run = useCallback(
    async <T,>(fn: (db: DbClient) => Promise<T>): Promise<T | undefined> => {
      if (client === null || busy.current) return undefined;
      busy.current = true;
      setPending(true);
      setError(null);
      try {
        return await fn(client);
      } catch (e) {
        setError(errorMessage(e));
        return undefined;
      } finally {
        busy.current = false;
        setPending(false);
        bump();
      }
    },
    [client, bump],
  );
  return { run, pending, error, clearError: () => setError(null) };
}

/** Identifiant aléatoire pour les clés d'idempotence (série, fin de séance). */
export function newKey(): string {
  return crypto.randomUUID();
}
