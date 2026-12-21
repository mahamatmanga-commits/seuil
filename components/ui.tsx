'use client';
/**
 * Primitives d'interface de la phase 2 : grosses cibles tactiles (44 px minimum), pas de décor.
 */
import type { ButtonHTMLAttributes, ReactNode } from 'react';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-[var(--accent)] text-[#04101f] font-bold',
  secondary: 'border border-[var(--line)] bg-[var(--panel)]',
  danger: 'border border-[var(--danger)] text-[var(--danger)]',
  ghost: 'text-[var(--accent)] underline-offset-4 hover:underline',
};

export function Button({
  variant = 'secondary',
  big = false,
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { readonly variant?: Variant; readonly big?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      className={`min-h-11 min-w-11 rounded px-4 py-2 disabled:opacity-50 ${big ? 'min-h-16 w-full text-lg' : ''} ${VARIANTS[variant]} ${className}`}
    />
  );
}

export function Panel({ title, children, testId }: { readonly title?: ReactNode; readonly children: ReactNode; readonly testId?: string }) {
  return (
    <section className="mb-4 rounded border border-[var(--line)] bg-[var(--panel)] p-4" data-testid={testId}>
      {title !== undefined && <h2 className="mb-3 text-sm font-bold tracking-wide uppercase text-[var(--muted)]">{title}</h2>}
      {children}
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
      className={`min-h-11 min-w-11 rounded border px-3 py-2 text-sm disabled:opacity-40 ${pressed ? 'border-[var(--accent)] bg-[var(--accent)]/15 font-semibold text-[var(--accent)]' : 'border-[var(--line)]'}`}
    >
      {children}
    </button>
  );
}

export function ErrorText({ children }: { readonly children: ReactNode }) {
  if (children === null || children === undefined || children === '') return null;
  return (
    <p role="alert" className="my-2 whitespace-pre-wrap text-sm text-[var(--danger)]">
      {children}
    </p>
  );
}

export function Muted({ children }: { readonly children: ReactNode }) {
  return <p className="text-sm text-[var(--muted)]">{children}</p>;
}

/** Ligne qui s'ouvre pour expliquer son calcul. */
export function Explained({ text, detail, testId }: { readonly text: string; readonly detail: readonly string[]; readonly testId?: string }) {
  return (
    <details className="border-b border-[var(--line)] py-2 last:border-b-0" data-testid={testId}>
      <summary className="min-h-11 cursor-pointer py-2 font-semibold">{text}</summary>
      <ul className="ml-4 list-disc text-sm text-[var(--muted)]">
        {detail.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </details>
  );
}

export const inputClass = 'min-h-11 w-full rounded border border-[var(--line)] bg-[#081022] px-3 py-2 text-base';
