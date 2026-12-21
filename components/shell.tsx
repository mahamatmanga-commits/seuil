'use client';
/**
 * Cadre de l'application : barre de navigation basse, jamais au-dessus des boutons de contenu.
 */
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

const NAV = [
  { href: '/', label: 'Accueil' },
  { href: '/seance/', label: 'Séance' },
  { href: '/historique/', label: 'Historique' },
  { href: '/exercices/', label: 'Exercices' },
  { href: '/reglages/', label: 'Réglages' },
] as const;

export function Shell({ children, nav = true }: { readonly children: ReactNode; readonly nav?: boolean }) {
  const path = usePathname();
  return (
    <>
      <main className={`mx-auto w-full max-w-xl px-4 pt-4 ${nav ? 'pb-28' : 'pb-8'}`}>{children}</main>
      {nav && (
        <nav
          aria-label="Navigation principale"
          className="fixed inset-x-0 bottom-0 z-10 border-t border-[var(--line)] bg-[var(--bg)] pb-[env(safe-area-inset-bottom)]"
        >
          <ul className="mx-auto grid max-w-xl grid-cols-5">
            {NAV.map((item) => {
              const active = item.href === '/' ? path === '/' : path?.startsWith(item.href.slice(0, -1));
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={`flex min-h-14 items-center justify-center px-1 text-center text-xs ${active ? 'font-bold text-[var(--accent)]' : 'text-[var(--muted)]'}`}
                  >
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
