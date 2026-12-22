'use client';
/**
 * Enregistre le service worker (build seulement), suit les mises à jour et l'installation.
 * Une nouvelle version n'est jamais activée d'office : la bannière propose de recharger.
 */
import { useEffect } from 'react';
import { askVersion, usePwaStore, type InstallPromptEvent } from '@/lib/client/pwa';

export function PwaProvider() {
  useEffect(() => {
    const { set } = usePwaStore.getState();
    const nav = navigator as Navigator & { standalone?: boolean };
    set({ standalone: window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true });

    const onPrompt = (e: Event) => {
      e.preventDefault(); // pas de bandeau du navigateur : l'installation se propose dans Réglages
      set({ installEvent: e as InstallPromptEvent });
    };
    const onInstalled = () => set({ installEvent: null, standalone: true });
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);

    const sw = 'serviceWorker' in navigator ? navigator.serviceWorker : null;
    let reloading = false;
    let registration: ServiceWorkerRegistration | null = null;
    const onControllerChange = () => {
      if (usePwaStore.getState().updateRequested && !reloading) {
        reloading = true;
        window.location.reload();
      }
    };
    // Vérifie s'il existe une nouvelle version chaque fois que l'application revient au premier plan.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void registration?.update().catch(() => undefined);
    };

    if (process.env.NODE_ENV === 'production' && sw !== null) {
      set({ supported: true });
      sw.addEventListener('controllerchange', onControllerChange);
      document.addEventListener('visibilitychange', onVisible);
      void sw.register('/sw.js', { scope: '/', updateViaCache: 'none' }).then((reg) => {
        registration = reg;
        const refresh = async () => {
          const version = reg.active === null ? null : await askVersion(reg.active);
          set({ registration: reg, offlineReady: reg.active !== null, updateReady: reg.waiting !== null && sw.controller !== null, version });
        };
        const watch = (worker: ServiceWorker | null) => worker?.addEventListener('statechange', () => void refresh());
        watch(reg.installing);
        watch(reg.waiting);
        reg.addEventListener('updatefound', () => watch(reg.installing));
        void refresh();
      });
    }
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
      sw?.removeEventListener('controllerchange', onControllerChange);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  return null;
}

/** Bannière discrète : une nouvelle version est prête. Ne recouvre rien, ne recharge que sur demande. */
export function UpdateBanner() {
  const ready = usePwaStore((s) => s.updateReady);
  const apply = usePwaStore((s) => s.applyUpdate);
  if (!ready) return null;
  return (
    <div role="status" className="mx-auto mt-2 flex w-full max-w-xl items-center justify-between gap-3 px-4" data-testid="update-banner">
      <p className="text-sm">Nouvelle version de l’application prête.</p>
      <button
        type="button"
        onClick={apply}
        className="bevel bevel-xs min-h-11 shrink-0 bg-[var(--accent)]/15 px-3 text-sm font-semibold text-[var(--accent)] shadow-[inset_0_0_0_1px_var(--accent)]"
        data-testid="apply-update"
      >
        Mettre à jour
      </button>
    </div>
  );
}
