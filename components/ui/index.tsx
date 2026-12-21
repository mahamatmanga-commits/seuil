'use client';
/**
 * Primitives d'interface : panneaux translucides à coins biseautés et bordure cyan lumineuse,
 * capitales condensées pour les titres, grosses cibles tactiles (44 px minimum).
 */
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export { Button } from './button';
export { Progress } from './progress';

/** Panneau biseauté : surface translucide, cadre cyan, halo. */
export function Panel({
  title,
  children,
  testId,
  tone = 'accent',
  className,
}: {
  readonly title?: ReactNode;
  readonly children: ReactNode;
  readonly testId?: string;
  readonly tone?: 'accent' | 'danger' | 'seal' | 'quiet';
  readonly className?: string;
}) {
  return (
    <section className={cn('glow relative mb-4', `tone-${tone}`, className)} data-testid={testId}>
      <div className="bevel panel-surface p-4">
        {title !== undefined && <h2 className="font-system mb-3 text-sm tracking-[0.18em] text-[var(--tone-text,var(--tone))] uppercase">{title}</h2>}
        {children}
      </div>
      <div className="bevel-frame" aria-hidden />
    </section>
  );
}

export function Toggle({
  pressed,
  onChange,
  children,
  disabled,
}: {
  readonly pressed: boolean;
  readonly onChange: (next: boolean) => void;
  readonly children: ReactNode;
  readonly disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={() => onChange(!pressed)}
      className={cn(
        'bevel bevel-xs min-h-11 min-w-11 px-3 py-2 text-sm transition-colors disabled:opacity-40',
        pressed
          ? 'bg-[var(--accent)]/15 font-semibold text-[var(--accent)] shadow-[inset_0_0_0_1px_var(--accent)]'
          : 'bg-[var(--surface)]/60 shadow-[inset_0_0_0_1px_var(--line)]',
      )}
    >
      {children}
    </button>
  );
}

export function ErrorText({ children }: { readonly children: ReactNode }) {
  if (children === null || children === undefined || children === '') return null;
  return (
    <p role="alert" className="my-2 text-sm whitespace-pre-wrap text-[var(--danger)]">
      {children}
    </p>
  );
}

export function Muted({ children, className }: { readonly children: ReactNode; readonly className?: string }) {
  return <p className={cn('text-sm text-[var(--muted)]', className)}>{children}</p>;
}

/** Ligne qui s'ouvre pour expliquer son calcul. */
export function Explained({ text, detail, testId }: { readonly text: string; readonly detail: readonly string[]; readonly testId?: string }) {
  return (
    <details className="group border-b border-[var(--line)] py-1 last:border-b-0" data-testid={testId}>
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 py-2 font-semibold">
        <span aria-hidden className="inline-block size-2 rotate-45 border border-[var(--accent)] transition-transform group-open:bg-[var(--accent)]" />
        <span>{text}</span>
      </summary>
      <ul className="mb-2 ml-5 list-[square] text-sm text-[var(--muted)] marker:text-[var(--accent)]">
        {detail.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </details>
  );
}

/** Titre de la Vigie : capitales condensées. */
export function SystemHeading({ children, className }: { readonly children: ReactNode; readonly className?: string }) {
  return <h1 className={cn('font-system text-2xl tracking-[0.12em] uppercase', className)}>{children}</h1>;
}

export const inputClass =
  'bevel bevel-xs min-h-11 w-full bg-[#050c1f] px-3 py-2 text-base shadow-[inset_0_0_0_1px_var(--line)] outline-none focus:shadow-[inset_0_0_0_1px_var(--accent)]';
