'use client';
/**
 * Repère permanent de la démo, sur tous les écrans, avec la sortie.
 */
import { useRouter } from 'next/navigation';
import { loadGameConfig } from '@/lib/config';
import { useDbStore } from '@/lib/client/store';

const texts = loadGameConfig().lore.system;

export function DemoBadge() {
  const mode = useDbStore((s) => s.mode);
  const switchMode = useDbStore((s) => s.switchMode);
  const router = useRouter();
  if (mode !== 'demo') return null;
  return (
    <div
      className="sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-[var(--seal)]/50 bg-[var(--bg)]/95 px-4 py-1 backdrop-blur"
      data-testid="demo-badge"
      role="status"
    >
      <span className="font-system text-sm font-bold tracking-[0.3em] text-[var(--seal)] uppercase">{String(texts.demo)}</span>
      <button
        type="button"
        className="min-h-11 px-2 text-sm text-[var(--seal)] underline-offset-4 hover:underline"
        onClick={async () => {
          await switchMode('real');
          router.push('/');
        }}
      >
        {String(texts.demoExit)}
      </button>
    </div>
  );
}
