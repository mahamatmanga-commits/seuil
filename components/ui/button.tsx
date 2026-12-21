'use client';
/**
 * Bouton shadcn/ui (registre new-york-v4), restylé selon la direction artistique :
 * coins biseautés, cyan lumineux, capitales condensées. Cibles tactiles de 44 px minimum.
 */
import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'bevel bevel-sm inline-flex min-h-11 min-w-11 items-center justify-center gap-2 text-center font-system text-sm font-semibold tracking-wider uppercase transition-colors outline-none focus-visible:shadow-[inset_0_0_0_2px_var(--text)] disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-[var(--accent)] text-[var(--ink)] hover:brightness-110',
        destructive: 'bg-[var(--danger)]/15 text-[var(--danger)] shadow-[inset_0_0_0_1px_var(--danger)] hover:bg-[var(--danger)]/25',
        outline: 'bg-[var(--surface)]/70 text-[var(--text)] shadow-[inset_0_0_0_1px_var(--line)] hover:shadow-[inset_0_0_0_1px_var(--accent)]',
        ghost: 'text-[var(--accent)] hover:bg-[var(--accent)]/10',
      },
      size: {
        default: 'px-4 py-2',
        lg: 'min-h-16 w-full px-6 text-lg',
        icon: 'size-11',
      },
    },
    defaultVariants: { variant: 'outline', size: 'default' },
  },
);

type Legacy = 'primary' | 'secondary' | 'danger' | 'ghost';
const LEGACY: Record<Legacy, NonNullable<VariantProps<typeof buttonVariants>['variant']>> = {
  primary: 'default',
  secondary: 'outline',
  danger: 'destructive',
  ghost: 'ghost',
};

function Button({
  className,
  variant = 'secondary',
  big = false,
  asChild = false,
  type = 'button',
  ...props
}: React.ComponentProps<'button'> & { readonly variant?: Legacy; readonly big?: boolean; readonly asChild?: boolean }) {
  const Comp = asChild ? Slot : 'button';
  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      type={type}
      className={cn(buttonVariants({ variant: LEGACY[variant], size: big ? 'lg' : 'default' }), className)}
      {...props}
    />
  );
}

export { Button, buttonVariants };
