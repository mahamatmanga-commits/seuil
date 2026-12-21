/**
 * État client (Zustand) : connexion à la base et compteur d'invalidation des requêtes.
 */
import { create } from 'zustand';
import type { DbClient } from './db-client';

export type DbStatus = 'booting' | 'ready' | 'blocked' | 'stolen' | 'error';
export type DataMode = 'real' | 'demo';

const MODE_KEY = 'seuil-mode';

export function storedMode(): DataMode {
  if (typeof localStorage === 'undefined') return 'real';
  return localStorage.getItem(MODE_KEY) === 'demo' ? 'demo' : 'real';
}

export function storeMode(mode: DataMode): void {
  localStorage.setItem(MODE_KEY, mode);
}

interface DbState {
  readonly status: DbStatus;
  readonly client: DbClient | null;
  readonly error: string | null;
  /** Incrémenté après chaque écriture : les requêtes affichées se relancent. */
  readonly version: number;
  /** Démo ou vraies données : deux fichiers de base séparés. */
  readonly mode: DataMode;
  /** Bascule entre vraies données et démo (posé par le fournisseur de base). */
  switchMode: (mode: DataMode) => Promise<void>;
  setMode(mode: DataMode): void;
  setStatus(status: DbStatus, error?: string | null): void;
  setClient(client: DbClient | null): void;
  bump(): void;
}

export const useDbStore = create<DbState>((set) => ({
  status: 'booting',
  client: null,
  error: null,
  version: 0,
  mode: 'real',
  switchMode: async () => undefined,
  setMode: (mode) => set({ mode }),
  setStatus: (status, error = null) => set({ status, error }),
  setClient: (client) => set({ client }),
  bump: () => set((s) => ({ version: s.version + 1 })),
}));
