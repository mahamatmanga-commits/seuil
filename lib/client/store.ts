/**
 * État client (Zustand) : connexion à la base et compteur d'invalidation des requêtes.
 */
import { create } from 'zustand';
import type { DbClient } from './db-client';

export type DbStatus = 'booting' | 'ready' | 'blocked' | 'stolen' | 'error';

interface DbState {
  readonly status: DbStatus;
  readonly client: DbClient | null;
  readonly error: string | null;
  /** Incrémenté après chaque écriture : les requêtes affichées se relancent. */
  readonly version: number;
  setStatus(status: DbStatus, error?: string | null): void;
  setClient(client: DbClient | null): void;
  bump(): void;
}

export const useDbStore = create<DbState>((set) => ({
  status: 'booting',
  client: null,
  error: null,
  version: 0,
  setStatus: (status, error = null) => set({ status, error }),
  setClient: (client) => set({ client }),
  bump: () => set((s) => ({ version: s.version + 1 })),
}));
