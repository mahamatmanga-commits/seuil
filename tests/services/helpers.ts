/**
 * Services sur une vraie base SQLite WebAssembly en mémoire, horloge pilotée.
 */
import { openMemoryRunner } from '@/lib/db/memory';
import { manualClock } from '@/lib/platform/clock';
import { bootServices } from '@/lib/services';
import type { ProfileInput } from '@/lib/services/profile';
import type { SetInput } from '@/lib/services/sessions';

export const at = (iso: string) => Date.parse(iso);

export async function setup(start = '2026-12-14T17:00:00Z') {
  const runner = await openMemoryRunner();
  const clock = manualClock(at(start));
  const { ctx, services } = await bootServices(runner, clock);
  return { runner, clock, ctx, s: services };
}

export const baseProfile: ProfileInput = {
  pseudo: 'Arpenteur',
  unit: 'kg',
  weekdays: [1, 3, 5],
  equipment: ['barbell', 'rack', 'bench', 'dumbbells'],
  tracked: ['ex.bench.barbell', 'ex.squat.back', 'ex.deadlift', 'ex.ohp.standing'],
  bodyweightG: 80_000,
};

export const workSet = (exerciseId: string, loadKg: number | null, reps: number | null, extra: Partial<SetInput> = {}): SetInput => ({
  exerciseId,
  kind: 'working',
  loadG: loadKg === null ? null : Math.round(loadKg * 1000),
  reps,
  durationSec: null,
  rpe: null,
  note: null,
  ...extra,
});
