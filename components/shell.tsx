'use client';
/**
 * Cadre de l'application : barre de navigation basse, jamais au-dessus des boutons de contenu.
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { IconHistory, IconQuest, IconRift, IconSession, IconSettings, IconStatus } from './icons';
import { DemoBadge } from './demo-badge';
import { UpdateBanner } from './pwa-provider';
import { SystemOverlay } from './system-overlay';

const NAV = [
  { href: '/', label: 'Statut', Icon: IconStatus },
  { href: '/quetes/', label: 'Directives', Icon: IconQuest },
  { href: '/seance/', label: 'Séance', Icon: IconSession },
  { href: '/donjons/', label: 'Failles', Icon: IconRift },
  { href: '/historique/', label: 'Historique', Icon: IconHistory },
  { href: '/reglages/', label: 'Réglages', Icon: IconSettings },
] as const;

export function Shell({ children, nav = true }: { readonly children: ReactNode; readonly nav?: boolean }) {
  const path = usePathname();
  return (
    <>
      <DemoBadge />
      <UpdateBanner />
      <SystemOverlay />
      <main className={`mx-auto w-full max-w-xl px-4 pt-4 ${nav ? 'pb-28' : 'pb-8'}`}>{children}</main>
      {nav && (
        <nav
          aria-label="Navigation principale"
          className="fixed inset-x-0 bottom-0 z-10 border-t border-[var(--accent)]/30 bg-[var(--bg)]/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_rgba(0,0,0,0.5)] backdrop-blur"
        >
          <ul className="mx-auto grid max-w-xl grid-cols-6">
            {NAV.map((item) => {
              const active = item.href === '/' ? path === '/' : path?.startsWith(item.href.slice(0, -1));
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={`font-system flex min-h-14 flex-col items-center justify-center gap-0.5 px-0.5 text-center text-[10px] tracking-wide uppercase ${active ? 'text-[var(--accent)] drop-shadow-[0_0_6px_var(--accent)]' : 'text-[var(--muted)]'}`}
                  >
                    <item.Icon size={20} />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </>
  );
}
