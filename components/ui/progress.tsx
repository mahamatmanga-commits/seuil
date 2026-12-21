'use client';
/**
 * Jauge shadcn/ui (Radix Progress), restylée : barre fine, segment lumineux, coins biseautés.
 */
import * as React from 'react';
import * as ProgressPrimitive from '@radix-ui/react-progress';
import { cn } from '@/lib/utils';

function Progress({
  className,
  value,
  indicatorColor = 'var(--accent)',
  ...props
}: React.ComponentProps<typeof ProgressPrimitive.Root> & { readonly indicatorColor?: string }) {
  return (
    <ProgressPrimitive.Root
      data-slot="progress"
      className={cn('bevel bevel-xs relative h-3 w-full overflow-hidden bg-[var(--line)]/60', className)}
      value={value}
      {...props}
    >
      <ProgressPrimitive.Indicator
        data-slot="progress-indicator"
        className="h-full w-full flex-1 transition-transform duration-700"
        style={{ transform: `translateX(-${100 - (value ?? 0)}%)`, background: indicatorColor, boxShadow: `0 0 12px ${indicatorColor}` }}
      />
    </ProgressPrimitive.Root>
  );
}

export { Progress };
