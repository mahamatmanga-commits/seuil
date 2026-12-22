import { describe, expect, it } from 'vitest';
import { DEFAULT_CARD_OPTIONS, buildRankCard } from '@/lib/card/rank-card';
import { at, baseProfile, setup, workSet } from './helpers';

describe('carte de rang : données lues sur l’appareil', () => {
  it('rang, sceau, mouvements, meilleure série, poids et note disponibles ; masqués par défaut', async () => {
    const { s, clock, ctx } = await setup();
    const p = await s.createProfile(baseProfile);
    let source = await s.rankCardSource(p);
    expect(source).toMatchObject({ tier: null, points: null, seal: null, lastNote: null, bodyweight: '80 kg', isDemo: false, today: '2026-12-14' });

    const first = await s.startSession(p);
    await s.addSet(first.id, workSet('ex.bench.barbell', 60, 8));
    await s.addSet(first.id, workSet('ex.bench.barbell', 70, 7));
    await s.updateSessionInfo(first.id, { note: 'Bonne séance, épaule raide.' });
    await s.finishSession(first.id, 'f1');
    clock.set(at('2026-12-16T17:00:00Z'));
    const second = await s.startSession(p);
    await s.addSet(second.id, workSet('ex.squat.back', 100, 5, { note: 'Genou droit à surveiller' }));
    await s.finishSession(second.id, 'f2');

    source = await s.rankCardSource(p);
    expect(source.tier).not.toBeNull();
    expect(source.points).toBeGreaterThan(0);
    expect(source.movements.find((m) => m.best === '70 kg × 7')).toBeDefined();
    expect(source.movements.find((m) => m.best === '100 kg × 5')).toBeDefined();
    // La note de série, plus récente que la note de séance, l'emporte.
    expect(source.lastNote).toBe('Genou droit à surveiller');
    expect(source.stats.map((x) => x.id)).toEqual(['FOR', 'END', 'VIT', 'CON', 'VOL']);

    const card = buildRankCard(source, DEFAULT_CARD_OPTIONS, ctx.config.lore.card);
    expect(card.alt).not.toMatch(/80 kg|70 kg|100 kg|[Gg]enou|épaule|16 décembre/);
  });
});
