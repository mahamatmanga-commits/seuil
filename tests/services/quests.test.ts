import { describe, expect, it } from 'vitest';
import { at, baseProfile, setup, workSet } from './helpers';

/** Lundi 14 décembre, 8 h à Paris ; planning lundi, mercredi, vendredi. */
async function env(penaltyMode: 'hard' | 'soft' = 'soft', start = '2026-12-14T07:00:00Z') {
  const e = await setup(start);
  const p = await e.s.createProfile({ ...baseProfile, penaltyMode });
  return { ...e, p };
}

describe('directives du jour', () => {
  it('générées au premier lancement de la journée, puis stables', async () => {
    const { s, p } = await env();
    const first = await s.getToday(p);
    expect(first.frozen).toBe(false);
    expect(first.daily.map((q) => q.slot)).toEqual(['main', 'secondary', 'optional']);
    expect(first.daily.map((q) => q.rewardXp)).toEqual([40, 20, 10]);
    expect(first.weekly).toHaveLength(2);
    expect(first.weekly.every((q) => q.rewardXp === 50)).toBe(true);
    expect(first.daily.every((q) => q.reason.length > 0 && q.conditionText.length > 0)).toBe(true);
    expect(new Date(first.deadlineUtc).toISOString()).toBe('2026-12-14T23:00:00.000Z');
    const again = await s.getToday(p);
    expect(again.daily.map((q) => q.id)).toEqual(first.daily.map((q) => q.id));
  });

  it('validation automatique par le journal, à la fin de la séance, dans le bilan', async () => {
    const { s, p, clock } = await env();
    const today = await s.getToday(p);
    const finish = today.daily.find((q) => q.verification === 'log' && /séance/i.test(q.conditionText));
    clock.set(at('2026-12-14T17:00:00Z'));
    const { id } = await s.startSession(p);
    for (let i = 0; i < 6; i++) await s.addSet(id, workSet('ex.bench.barbell', 60, 8));
    for (let i = 0; i < 4; i++) await s.addSet(id, workSet('ex.squat.back', 80, 5));
    clock.advance(3_000_000);
    const recap = await s.finishSession(id, 'f');
    expect(recap.xpGained).toBeGreaterThan(0);
    expect(recap.quests.length).toBeGreaterThan(0);
    expect(recap.quests.every((q) => q.validation === 'log')).toBe(true);
    const after = await s.getToday(p);
    if (finish !== undefined) expect(after.daily.find((q) => q.id === finish.id)!.completed).toMatchObject({ validation: 'log' });
    // L'XP de la séance compte aussi les objectifs hebdomadaires ; celle du jour, seulement les directives quotidiennes.
    expect(recap.xpGained).toBeGreaterThanOrEqual(after.xpToday);
  });

  it('validation manuelle identifiée comme telle, idempotente ; XP plafonnée à 70 par jour', async () => {
    const { s, p } = await env();
    const today = await s.getToday(p);
    for (const q of today.daily) {
      expect(await s.validateQuest(p, q.id)).toBe(true);
      expect(await s.validateQuest(p, q.id)).toBe(false); // double clic
    }
    const after = await s.getToday(p);
    expect(after.daily.every((q) => q.completed?.validation === 'manual')).toBe(true);
    expect(after.xpToday).toBe(70);
    expect(after.level).toMatchObject({ level: 1, xpInLevel: 70 });
    await expect(s.validateQuest(p, 'inconnue')).rejects.toMatchObject({ code: 'notFound' });
  });

  it('cumul de deux niveaux d’un coup grâce aux objectifs hebdomadaires', async () => {
    const { s, p } = await env();
    const today = await s.getToday(p);
    for (const q of [...today.daily, ...today.weekly]) await s.validateQuest(p, q.id);
    const status = await s.getStatus(p);
    expect(status.level).toMatchObject({ level: 2, totalXp: 170, xpInLevel: 70 });
    const messages = (await s.pendingMessages(p)).messages;
    expect(messages.map((m) => m.title)).toContain('Niveau 2');
  });

  it('remplacement gratuit d’une directive non accomplie ; jamais d’une directive accomplie', async () => {
    const { s, p } = await env();
    const today = await s.getToday(p);
    const secondary = today.daily.find((q) => q.slot === 'secondary')!;
    await s.replaceQuest(p, secondary.id);
    const after = await s.getToday(p);
    const replaced = after.daily.find((q) => q.slot === 'secondary')!;
    expect(replaced.id).not.toBe(secondary.id);
    expect(after.daily.find((q) => q.slot === 'main')!.id).toBe(today.daily.find((q) => q.slot === 'main')!.id);
    await s.validateQuest(p, replaced.id);
    await expect(s.replaceQuest(p, replaced.id)).rejects.toMatchObject({ code: 'invalidInput', message: 'Directive accomplie : elle reste acquise.' });
  });

  it('une directive accomplie reste acquise si le planning change, sans second gain', async () => {
    const { s, p } = await env();
    const today = await s.getToday(p);
    const main = today.daily.find((q) => q.slot === 'main')!;
    await s.validateQuest(p, main.id);
    await s.updateProfile(p, { weekdays: [2, 4] });
    const after = await s.getToday(p);
    expect(after.daily.find((q) => q.slot === 'main')!.id).toBe(main.id);
    expect(after.daily.find((q) => q.slot === 'main')!.completed).not.toBeNull();
    expect(after.xpToday).toBe(40);
  });

  it('passage de minuit : nouvelles directives, les anciennes closes', async () => {
    const { s, p, clock } = await env();
    const monday = await s.getToday(p);
    clock.set(at('2026-12-14T23:30:00Z')); // 00:30 le 15 à Paris
    const tuesday = await s.getToday(p);
    expect(tuesday.date).toBe('2026-12-15');
    expect(tuesday.daily.map((q) => q.id)).not.toEqual(monday.daily.map((q) => q.id));
    expect(tuesday.weekly.map((q) => q.id)).toEqual(monday.weekly.map((q) => q.id)); // même semaine
    await expect(s.validateQuest(p, monday.daily[0]!.id)).rejects.toMatchObject({ code: 'invalidInput' });
  });
});

describe('série, zone rouge, Veille', () => {
  it('mode dur : la veille manquée ouvre la zone rouge, une directive courte sans XP', async () => {
    const { s, p, clock } = await env('hard');
    const monday = await s.getToday(p);
    await s.validateQuest(p, monday.daily.find((q) => q.slot === 'main')!.id);
    clock.set(at('2026-12-15T07:00:00Z'));
    await s.getToday(p); // mardi : rien d'accompli
    clock.set(at('2026-12-16T07:00:00Z'));
    const wednesday = await s.getToday(p);
    expect(wednesday.penaltyZone).toBe(true);
    expect(wednesday.penalty).toMatchObject({ rewardXp: 0, verification: 'declaration' });
    expect(wednesday.penalty!.minutes).toBeLessThanOrEqual(10);
    expect(wednesday.streak).toEqual({ current: 0, best: 1 });
    const messages = (await s.pendingMessages(p)).messages;
    expect(messages.find((m) => m.kind === 'penalty')).toMatchObject({ fullscreen: true, title: 'Zone rouge' });
  });

  it('mode souple : rien, seulement la série qui repart', async () => {
    const { s, p, clock } = await env('soft');
    const monday = await s.getToday(p);
    await s.validateQuest(p, monday.daily.find((q) => q.slot === 'main')!.id);
    clock.set(at('2026-12-16T07:00:00Z'));
    const wednesday = await s.getToday(p);
    expect(wednesday.penaltyZone).toBe(false);
    expect(wednesday.penalty).toBeNull();
    expect(wednesday.streak).toEqual({ current: 0, best: 1 });
  });

  it('la Veille gèle tout : pas de directives, pas de zone rouge, série intacte', async () => {
    const { s, p, clock } = await env('hard');
    const monday = await s.getToday(p);
    await s.validateQuest(p, monday.daily.find((q) => q.slot === 'main')!.id);
    await s.setRestMode(p, true);
    clock.set(at('2026-12-17T07:00:00Z'));
    const frozen = await s.getToday(p);
    expect(frozen).toMatchObject({ frozen: true, daily: [], weekly: [], penalty: null, penaltyZone: false });
    expect((await s.getStatus(p)).restMode).toBe(true);
    await s.setRestMode(p, false);
    const back = await s.getToday(p);
    expect(back.frozen).toBe(false);
    expect(back.penaltyZone).toBe(false); // la veille (16) était en Veille
    expect(back.streak.current).toBe(1); // lundi accompli, mardi-mercredi neutres
    expect(back.daily).toHaveLength(3);
  });

  it('activer puis couper la Veille le même jour ne laisse aucune trace', async () => {
    const { s, p } = await env();
    await s.setRestMode(p, true);
    await s.setRestMode(p, true); // idempotent
    await s.setRestMode(p, false);
    expect((await s.getToday(p)).frozen).toBe(false);
  });

  it('export puis réimport : directives et validations conservées, aucun second gain', async () => {
    const { s, p } = await env();
    const today = await s.getToday(p);
    await s.validateQuest(p, today.daily[0]!.id);
    await s.importReplace(await s.exportJson());
    const after = await s.getToday(p);
    expect(after.daily.map((q) => q.id)).toEqual(today.daily.map((q) => q.id));
    expect(after.xpToday).toBe(today.daily[0]!.rewardXp);
  });
});
