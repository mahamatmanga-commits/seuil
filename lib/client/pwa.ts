'use client';
/**
 * État de l'application installable : service worker, mise à jour en attente, installation.
 */
import { create } from 'zustand';

export interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ readonly outcome: 'accepted' | 'dismissed' }>;
}

interface PwaState {
  /** Le navigateur gère les service workers (et l'application tourne depuis le build). */
  readonly supported: boolean;
  /** Toute l'application est en cache : elle s'ouvre sans réseau. */
  readonly offlineReady: boolean;
  readonly version: string | null;
  /** Une nouvelle version est prête et attend l'accord de l'utilisateur. */
  readonly updateReady: boolean;
  readonly installEvent: InstallPromptEvent | null;
  readonly standalone: boolean;
  readonly registration: ServiceWorkerRegistration | null;
  readonly updateRequested: boolean;
  readonly set: (patch: Partial<Omit<PwaState, 'set' | 'applyUpdate' | 'install'>>) => void;
  readonly applyUpdate: () => void;
  readonly install: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
}

export const usePwaStore = create<PwaState>((set, get) => ({
  supported: false,
  offlineReady: false,
  version: null,
  updateReady: false,
  installEvent: null,
  standalone: false,
  registration: null,
  updateRequested: false,
  set: (patch) => set(patch),
  applyUpdate: () => {
    const waiting = get().registration?.waiting;
    if (waiting === null || waiting === undefined) return;
    set({ updateRequested: true });
    waiting.postMessage({ type: 'SKIP_WAITING' });
  },
  install: async () => {
    const event = get().installEvent;
    if (event === null) return 'unavailable';
    await event.prompt();
    const { outcome } = await event.userChoice;
    set({ installEvent: null });
    return outcome;
  },
}));

/** Version du service worker actif, demandée par un canal de messages. */
export function askVersion(worker: ServiceWorker): Promise<string | null> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => resolve(null), 2000);
    channel.port1.onmessage = (e: MessageEvent<{ version?: string }>) => {
      clearTimeout(timer);
      resolve(e.data.version ?? null);
    };
    worker.postMessage({ type: 'GET_VERSION' }, [channel.port2]);
  });
}
