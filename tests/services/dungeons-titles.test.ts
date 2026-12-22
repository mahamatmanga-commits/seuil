import { describe, expect, it } from 'vitest';
import { portalOpens } from '@/lib/engine';
import { openMemoryRunner } from '@/lib/db/memory';
import { manualClock } from '@/lib/platform/clock';
import { bootServices } from '@/lib/services';
import { at, baseProfile, setup, workSet } from './helpers';

async function env(over: Partial<typeof baseProfile> = {}) {
  const e = await setup('2026-12-14T17:00:00Z');
  const p = await e.s.createProfile({
    ...baseProfile,
    penaltyMode: 'soft',
    equipment: ['barbell', 'rack', 'bench', 'pullupBar', 'dipBars'],
    tracked: ['ex.bench.barbell', 'ex.squat.back', 'ex.pushup'],
    ...over,
  });
  return { ...e, p };
}

describe('failles', () => {
  it('liste : verrouillées par niveau, rang, record ou matériel ; la faille E des pompes ouverte', async () => {
    const { s, p } = await env();
    const overview = await s.listDungeons(p);
    const pompes = overview.dungeons.find((d) => d.id === 'faille.pompes')!;
    expect(pompes).toMatchObject({ available: false, locks: ['Rang E requis'] }); // aucun rang tant que rien n'est mesuré
    const squat = overview.dungeons.find((d) => d.id === 'faille.squat-1-5x')!;
    expect(squat.locks).toEqual(['Niveau 12 requis', 'Rang A requis', 'Aucune marque sur ce mouvement : fais-en d’abord une série en séance']);
    expect(overview.bosses.every((b) => b.locks.includes('Niveau 4 requis'))).toBe(true);
    expect(overview.exam).toBeNull();
    expect(overview.dungeons.find((d) => d.id === 'faille.gainage')!.locks).toContain('Niveau 2 requis');
  });

  it('entrer, saisir, terminer : franchie, 30 XP une seule fois dans la semaine', async () => {
    const { s, p, clock } = await env();
    const first = await s.startSession(p);
    await s.addSet(first.id, workSet('ex.bench.barbell', 60, 8));
    await s.finishSession(first.id, 'f0');
    clock.set(at('2026-12-15T17:00:00Z'));
    expect((await s.listDungeons(p)).dungeons.find((d) => d.id === 'faille.pompes')!.available).toBe(true);

    const sessionId = await s.enterDungeon(p, 'faille.pompes');
    await expect(s.enterDungeon(p, 'faille.pompes')).rejects.toMatchObject({ message: 'Termine ou abandonne d’abord la séance en cours.' });
    expect(await s.sessionDungeon(sessionId)).toMatchObject({ name: 'Faille des pompes', status: 'inProgress', targetText: expect.stringContaining('Franchie à 15') });
    expect((await s.getSession(sessionId)).currentExerciseId).toBe('ex.pushup');
    await s.addSet(sessionId, workSet('ex.pushup', null, 18));
    const recap = await s.finishSession(sessionId, 'f1');
    expect(recap.dungeon).toMatchObject({ status: 'cleared', measured: 18, resultText: 'Faille franchie', xp: 30 });
    expect(recap.xpGained).toBeGreaterThanOrEqual(30);

    clock.advance(3_600_000);
    const again = await s.enterDungeon(p, 'faille.pompes');
    await s.addSet(again, workSet('ex.pushup', null, 20));
    const second = await s.finishSession(again, 'f2');
    expect(second.dungeon).toMatchObject({ status: 'cleared', xp: 0 });
    expect((await s.listDungeons(p)).dungeons.find((d) => d.id === 'faille.pompes')).toMatchObject({ clearedThisWeek: true, cleared: true });
    const messages = (await s.pendingMessages(p)).messages;
    expect(messages.some((m) => m.kind === 'dungeon' && m.title === 'Faille des pompes franchie')).toBe(true);
  });

  it('non franchie : elle reste ouverte ; abandonner supprime le passage', async () => {
    const { s, p, clock } = await env();
    const first = await s.startSession(p);
    await s.addSet(first.id, workSet('ex.bench.barbell', 60, 8));
    await s.finishSession(first.id, 'f0');
    clock.set(at('2026-12-15T17:00:00Z'));
    const run = await s.enterDungeon(p, 'faille.pompes');
    await s.addSet(run, workSet('ex.pushup', null, 9));
    const recap = await s.finishSession(run, 'f1');
    expect(recap.dungeon).toMatchObject({ status: 'failed', resultText: 'Faille non franchie : elle reste ouverte', xp: 0 });
    const other = await s.enterDungeon(p, 'faille.pompes');
    await s.discardSession(other);
    expect((await s.listDungeons(p)).activeRun).toBeNull();
    await expect(s.enterDungeon(p, 'inconnue')).rejects.toMatchObject({ code: 'notFound' });
    await expect(s.enterDungeon(p, 'faille.squat-1-5x')).rejects.toMatchObject({ code: 'invalidInput', details: expect.arrayContaining(['Niveau 12 requis']) });
  });

  it('Gardien : battre son record, une seule animation, score en hausse ; examen d’ascension affiché', async () => {
    const { s, p, clock } = await env({ bodyweightG: 100_000 });
    // Monter au niveau 4 : quelques jours de directives validées.
    for (let day = 14; day <= 20; day++) {
      clock.set(at(`2026-12-${day}T07:00:00Z`));
      const today = await s.getToday(p);
      for (const q of [...today.daily, ...today.weekly]) await s.validateQuest(p, q.id);
    }
    clock.set(at('2026-12-21T17:00:00Z'));
    const base = await s.startSession(p);
    for (const [ex, kg] of [['ex.bench.barbell', 90], ['ex.squat.back', 120], ['ex.deadlift', 145]] as const) await s.addSet(base.id, workSet(ex, kg, 1));
    await s.finishSession(base.id, 'base');
    const overview = await s.listDungeons(p);
    expect(overview.exam).toMatchObject({ title: 'Examen d’ascension'.replace('’', "'"), target: 'B' });
    const boss = overview.bosses.find((b) => b.id === 'gardien.couche')!;
    expect(boss).toMatchObject({ available: true, targetText: 'Dépasser ton meilleur indice (indice 90 kg). Suggestion : 90 kg × 2.' });

    clock.set(at('2026-12-22T17:00:00Z'));
    const run = await s.enterDungeon(p, 'gardien.couche');
    await s.addSet(run, workSet('ex.bench.barbell', 90, 2));
    const recap = await s.finishSession(run, 'boss');
    expect(recap.dungeon).toMatchObject({ boss: true, status: 'cleared', resultText: 'Gardien vaincu' });
    expect(recap.global.delta).toBeGreaterThan(0);
    const messages = (await s.pendingMessages(p)).messages;
    expect(messages.filter((m) => m.kind === 'boss')).toHaveLength(1);
    expect(messages.some((m) => m.kind === 'record' && m.body.includes('Développé couché'))).toBe(false);
  });
});

describe('brèches', () => {
  it('une chance sur vingt à l’ouverture, une fois par jour, 24 h, XP double hors plafond', async () => {
    const { s, p, clock } = await env();
    // Trouve un jour où la brèche s'ouvre pour ce profil (tirage déterministe).
    let day = 15;
    while (!portalOpens(p, `2026-12-${String(day).padStart(2, '0')}` as never, 20) && day < 31) day++;
    let date = `2026-12-${String(day).padStart(2, '0')}`;
    if (day === 31) {
      for (let m = 1; m < 400; m++) {
        const candidate = new Date(Date.UTC(2027, 0, m)).toISOString().slice(0, 10);
        if (portalOpens(p, candidate as never, 20)) {
          date = candidate;
          break;
        }
      }
    }
    clock.set(at(`${date}T18:00:00Z`));
    expect(await s.openApp(p)).toEqual({ portal: true });
    expect(await s.openApp(p)).toEqual({ portal: false }); // rouvrir ne relance rien
    const today = await s.getToday(p);
    expect(today.portal).toMatchObject({ slot: 'portal', rewardXp: 40, verification: 'declaration' });
    for (const q of today.daily) await s.validateQuest(p, q.id);
    // Le lendemain matin, la brèche est encore ouverte (24 h).
    clock.advance(14 * 3_600_000);
    const tomorrow = await s.getToday(p);
    expect(tomorrow.portal?.id).toBe(today.portal!.id);
    // Le plafond du jour (70) est déjà atteint : la brèche rapporte quand même ses 40 XP.
    const before = (await s.getStatus(p)).level.totalXp;
    expect(before % 50).toBe(20); // 70 du jour + 0, 1 ou 2 objectifs hebdomadaires à 50
    await s.validateQuest(p, today.portal!.id);
    expect((await s.getStatus(p)).level.totalXp - before).toBe(40);
    clock.advance(11 * 3_600_000);
    expect((await s.getToday(p)).portal).toBeNull();
    expect((await s.pendingMessages(p)).messages.some((m) => m.kind === 'portal')).toBe(true);
  });

  it('jamais le jour de création du profil, même si le tirage tombe ce jour-là', async () => {
    // Un identifiant de profil dont le tirage s'ouvre le jour de sa création.
    let chosen = '';
    for (let i = 0; !chosen; i++) {
      const candidate = `00000000-0000-7000-8000-${String(i).padStart(12, '0')}`;
      if (portalOpens(candidate, '2026-12-14' as never, 20)) chosen = candidate;
    }
    let next: string | null = chosen;
    const runner = await openMemoryRunner();
    const clock = manualClock(at('2026-12-14T17:00:00Z'));
    const { services: s } = await bootServices(runner, clock, undefined, () => {
      const id = next ?? crypto.randomUUID();
      next = null;
      return id;
    });
    const p = await s.createProfile({ ...baseProfile, penaltyMode: 'soft' });
    expect(p).toBe(chosen);
    expect(await s.openApp(p)).toEqual({ portal: false });
    expect((await s.getToday(p)).portal).toBeNull();
  });

  it('jamais pendant la Veille ; pas de brèche les jours sans tirage', async () => {
    const { s, p, clock } = await env();
    let date = '2026-12-15';
    for (let m = 15; m < 400; m++) {
      const candidate = new Date(Date.UTC(2026, 11, m)).toISOString().slice(0, 10);
      if (!portalOpens(p, candidate as never, 20)) {
        date = candidate;
        break;
      }
    }
    clock.set(at(`${date}T18:00:00Z`));
    expect(await s.openApp(p)).toEqual({ portal: false });
    await s.setRestMode(p, true);
    expect(await s.openApp(p)).toEqual({ portal: false });
  });
});

describe('titres', () => {
  it('débloqués par condition, un seul équipé, affiché sous le rang', async () => {
    const { s, p } = await env();
    let titles = await s.listTitles(p);
    expect(titles.every((t) => !t.unlocked)).toBe(true);
    await expect(s.equipTitle(p, 'titre.premiere-trace')).rejects.toMatchObject({ code: 'invalidInput' });
    const { id } = await s.startSession(p);
    await s.addSet(id, workSet('ex.bench.barbell', 60, 8));
    await s.finishSession(id, 'f');
    titles = await s.listTitles(p);
    expect(titles.find((t) => t.id === 'titre.premiere-trace')).toMatchObject({ unlocked: true, current: 1, target: 1 });
    expect(titles.find((t) => t.id === 'titre.veilleur')).toMatchObject({ unlocked: false, target: 30 });
    await s.equipTitle(p, 'titre.premiere-trace');
    expect((await s.getStatus(p)).title).toBe('Première trace');
    expect((await s.listTitles(p)).filter((t) => t.equipped)).toHaveLength(1);
    await s.equipTitle(p, null);
    expect((await s.getStatus(p)).title).toBeNull();
  });

  it('option d’affichage débloquée par le niveau', async () => {
    const { s, p } = await env();
    expect((await s.getStatus(p)).emblemPulse).toEqual({ unlockLevel: 6, unlocked: false, enabled: false });
    await s.updateProfile(p, { emblemPulse: true });
    expect((await s.getStatus(p)).emblemPulse.enabled).toBe(false); // niveau insuffisant
  });

  it('export puis réimport : passages en faille et titres conservés', async () => {
    const { s, p } = await env();
    const { id } = await s.startSession(p);
    await s.addSet(id, workSet('ex.bench.barbell', 60, 8));
    await s.finishSession(id, 'f');
    await s.listTitles(p);
    const json = JSON.parse(await s.exportJson());
    expect(json.data.unlockedTitle).toHaveLength(1);
    await s.importReplace(JSON.stringify(json));
    expect((await s.listTitles(p)).find((t) => t.id === 'titre.premiere-trace')!.unlocked).toBe(true);
  });
});
