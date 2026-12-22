import { describe, expect, it } from 'vitest';
import { openMemoryRunner } from '@/lib/db/memory';
import { manualClock } from '@/lib/platform/clock';
import { bootServices } from '@/lib/services';
import { demoSchedule } from '@/lib/services/demo';
import { at, baseProfile, setup, workSet } from './helpers';

async function demoServices(start = '2026-12-21T09:00:00Z') {
  const runner = await openMemoryRunner();
  const clock = manualClock(at(start));
  return (await bootServices(runner, clock, undefined, undefined, { isDemo: true })).services;
}

describe('démo : saison déjà commencée, isolée', () => {
  it('refuse de se générer dans la vraie base', async () => {
    const { s } = await setup();
    await s.createProfile(baseProfile);
    await expect(s.resetDemo()).rejects.toMatchObject({ code: 'invalidInput' });
    expect((await s.getAppState()).profile!.pseudo).toBe('Arpenteur');
    expect(await s.isDemo()).toBe(false);
  });

  it('calendrier : lundi, mercredi, vendredi, neuf semaines, une semaine manquée, jusqu’à hier', () => {
    const days = demoSchedule('2026-12-21' as never);
    expect(days).toHaveLength(24);
    expect(days[0]).toBe('2026-10-19');
    expect(days.at(-1)).toBe('2026-12-18');
    expect(days.some((d) => d >= '2026-11-16' && d <= '2026-11-22')).toBe(false);
  });

  it('reproduit l’exemple du couché et aboutit à un sceau, une seule animation en attente', async () => {
    const s = await demoServices();
    expect(await s.isDemo()).toBe(true);
    const profileId = await s.resetDemo();
    const state = await s.getAppState();
    expect(state.profile).toMatchObject({ id: profileId, pseudo: 'Démo', penaltyMode: 'soft' });
    const history = await s.listSessions(profileId);
    expect(history).toHaveLength(24);
    const lastBench = history.find((h) => h.exerciseIds.includes('ex.bench.barbell'))!;
    const recap = await s.getRecap(lastBench.id);
    expect(recap.movements.find((m) => m.text.includes('couché'))!.text).toBe('Une répétition de plus à 70 kg · +18 pts au couché');

    const status = await s.getStatus(profileId);
    expect(status.global.status).toBe('complete');
    expect(status.seal).not.toBeNull();
    expect(status.stats.FOR).toBeGreaterThan(0);
    expect(status.stats.CON).toBeLessThan(100); // une semaine manquée
    expect(status.history.length).toBeGreaterThan(50);
    expect(status.level.level).toBeGreaterThan(10);
    expect(status.streak.current).toBeGreaterThan(20);
    expect(status.stats.VOL).toBeGreaterThan(80);

    const pending = await s.pendingMessages(profileId);
    expect(pending.messages).toHaveLength(1);
    expect(pending.skippedIds).toEqual([]);
  });

  it('se régénère à l’identique à chaque entrée', async () => {
    const s = await demoServices();
    const first = await s.resetDemo();
    const a = await s.getStatus(first);
    const second = await s.resetDemo();
    const b = await s.getStatus(second);
    expect(b.global).toEqual(a.global);
    expect(b.seal).toEqual(a.seal);
    expect((await s.listSessions(second)).length).toBe(24);
  });
});

describe('messages de la Vigie', () => {
  async function towardsSeal() {
    const env = await setup();
    const { s, clock } = env;
    // Mode souple : ces tests portent sur le rang, pas sur la zone rouge.
    const p = await s.createProfile({ ...baseProfile, bodyweightG: 100_000, penaltyMode: 'soft' });
    const sessionWith = async (date: string, sets: Parameters<typeof workSet>[]) => {
      clock.set(at(`${date}T17:00:00Z`));
      const { id } = await s.startSession(p);
      for (const args of sets) await s.addSet(id, workSet(...args));
      return s.finishSession(id, `f-${date}`);
    };
    return { ...env, p, sessionWith };
  }

  it('épreuve ouverte puis sceau : chaque événement une seule fois', async () => {
    const { s, p, sessionWith } = await towardsSeal();
    await sessionWith('2026-12-14', [
      ['ex.bench.barbell', 90, 1],
      ['ex.squat.back', 120, 1],
      ['ex.deadlift', 145, 1],
    ]);
    const rankOnly = (list: readonly { kind: string }[]) => list.filter((m) => ['trial', 'seal', 'record'].includes(m.kind));
    let pending = await s.pendingMessages(p);
    expect(rankOnly(pending.messages).map((m: any) => [m.kind, m.fullscreen, m.title])).toEqual([['trial', false, 'Épreuve du Seuil']]);
    expect(pending.messages.find((m) => m.kind === 'title')!.title).toBe('Titre obtenu');
    expect(pending.messages[0]!.body).toContain('Rang B atteint');
    await s.markSeen(p, pending.messages.map((m) => m.id));
    await s.markSeen(p, pending.messages.map((m) => m.id)); // idempotent
    expect((await s.pendingMessages(p)).messages).toEqual([]);

    await sessionWith('2026-12-16', [['ex.bench.barbell', 92.5, 1]]);
    pending = await s.pendingMessages(p);
    expect(rankOnly(pending.messages).map((m: any) => [m.kind, m.fullscreen, m.title])).toEqual([
      ['record', true, 'Nouvelle marque'],
      ['seal', true, 'Sceau B confirmé'],
    ]);
    expect(pending.messages[0]!.body).toBe('Développé couché barre : 92,5 kg × 1 (indice 92,5 kg)');
  });

  it('rien pendant une séance en cours : les marques n’apparaissent qu’à la fin', async () => {
    const { s, p, clock, sessionWith } = await towardsSeal();
    await sessionWith('2026-12-14', [['ex.bench.barbell', 90, 1]]);
    await s.markSeen(p, (await s.pendingMessages(p)).messages.map((m) => m.id));
    clock.set(at('2026-12-16T17:00:00Z'));
    const { id } = await s.startSession(p);
    await s.addSet(id, workSet('ex.bench.barbell', 100, 1));
    expect((await s.pendingMessages(p)).messages).toEqual([]);
    await s.finishSession(id, 'fin');
    expect((await s.pendingMessages(p)).messages.map((m) => m.kind).filter((k) => k !== 'title')).toEqual(['record']);
  });

  it('au-delà de trois événements en attente, les plus anciens sont consignés sans être rejoués', async () => {
    const { s, p, sessionWith } = await towardsSeal();
    for (const [i, date] of ['2026-12-01', '2026-12-03', '2026-12-05', '2026-12-07', '2026-12-09'].entries()) {
      await sessionWith(date, [['ex.bench.barbell', 60 + i * 5, 1]]);
    }
    const pending = await s.pendingMessages(p);
    expect(pending.messages).toHaveLength(3);
    expect(pending.skippedIds.length).toBeGreaterThan(0);
    expect(pending.skippedText).toBe(`${pending.skippedIds.length} événements antérieurs ont été consignés sans être rejoués.`);
  });

  it('les animations vues ne sont pas rejouées après export puis réimport', async () => {
    const { s, p, sessionWith } = await towardsSeal();
    await sessionWith('2026-12-14', [
      ['ex.bench.barbell', 90, 1],
      ['ex.squat.back', 120, 1],
      ['ex.deadlift', 145, 1],
    ]);
    await s.markSeen(p, (await s.pendingMessages(p)).messages.map((m) => m.id));
    await s.importReplace(await s.exportJson());
    expect((await s.pendingMessages(p)).messages).toEqual([]);
  });

  it('panneau de statut : score courant, sceau et épreuve distincts ; niveau ; statistiques', async () => {
    const { s, p, sessionWith } = await towardsSeal();
    await sessionWith('2026-12-14', [
      ['ex.bench.barbell', 90, 1],
      ['ex.squat.back', 120, 1],
      ['ex.deadlift', 145, 1],
    ]);
    const status = await s.getStatus(p);
    expect(status.current).toMatchObject({ tier: 'B', division: 'III', pointsToNext: 50, next: 'B II', nextRank: { tier: 'A', threshold: 600, pointsTo: 150 } });
    expect(status.seal).toBeNull();
    expect(status.trial).toMatchObject({ target: 'B', threshold: 450, axes: ['Poussée', 'Squat', 'Charnière de hanche'] });
    expect(status.level).toEqual({ level: 1, totalXp: 0, xpInLevel: 0, xpToNext: 100 });
    expect(Object.keys(status.stats)).toEqual(['FOR', 'END', 'VIT', 'CON', 'VOL']);
    expect(status.stats.FOR).toBe(45);
    expect(status.stats.VOL).toBe(0); // aucune directive principale accomplie pour l'instant
    expect(status).toMatchObject({ streak: { current: 0, best: 0 }, penaltyZone: false, restMode: false });
    expect(status.statInfo.FOR.name).toBe('Force');
  });
});
