import { describe, expect, it } from 'vitest';
import { bootServices } from '@/lib/services';
import { migrate } from '@/lib/db/migrate';
import { ServiceError } from '@/lib/services/context';
import { at, baseProfile, setup, workSet } from './helpers';

const BENCH = 'ex.bench.barbell';
const SQUAT = 'ex.squat.back';

describe('démarrage de la base', () => {
  it('migrations appliquées une fois, données de référence idempotentes', async () => {
    const { runner, clock, ctx } = await setup();
    expect(migrate(runner).applied).toEqual([]);
    const again = await bootServices(runner, clock);
    const count = (sql: string) => (runner.query(sql, [], 'get').rows as [number])[0];
    expect(count('SELECT count(*) FROM exercise')).toBe(ctx.config.exerciseList.length);
    expect(count('SELECT count(*) FROM standard')).toBe(4 * 9);
    expect((await again.services.getAppState()).profile).toBeNull();
  });

  it('refuse une migration modifiée après application', async () => {
    const { runner } = await setup();
    expect(() => migrate(runner, [{ tag: '0000_initial', hash: 'autre', statements: [] }])).toThrow('modifiée');
  });
});

describe('profil', () => {
  it('création : planning, matériel, mouvements suivis, pénalités dures par défaut', async () => {
    const { s } = await setup();
    const id = await s.createProfile(baseProfile);
    const state = await s.getAppState();
    expect(state.profile).toMatchObject({
      id,
      pseudo: 'Arpenteur',
      weekdays: [1, 3, 5],
      penaltyMode: 'hard',
      bodyweight: { weightG: 80_000, measuredOn: '2026-12-14' },
      tracked: baseProfile.tracked,
    });
    expect(state.activeSession).toBeNull();
    expect(state.appName).toBe('SEUIL');
  });

  it('refuse les saisies invalides, dont plus de six jours sur sept', async () => {
    const { s } = await setup();
    const reject = async (patch: Partial<typeof baseProfile>, code: string) => {
      await expect(s.createProfile({ ...baseProfile, ...patch })).rejects.toMatchObject({ code });
    };
    await reject({ pseudo: '  ' }, 'invalidInput');
    await reject({ weekdays: [1, 2, 3, 4, 5, 6, 7] }, 'invalidPlanning');
    await reject({ weekdays: [0] }, 'invalidPlanning');
    await reject({ equipment: ['laser' as never] }, 'invalidInput');
    await reject({ tracked: ['ex.inconnu'] }, 'invalidInput');
    await reject({ bodyweightG: -1 }, 'invalidInput');
    expect((await s.getAppState()).profile).toBeNull();
  });

  it('tout reste modifiable ; le planning et le mode sont datés', async () => {
    const { s, clock } = await setup();
    const id = await s.createProfile(baseProfile);
    clock.set(at('2026-12-20T10:00:00Z'));
    const updated = await s.updateProfile(id, {
      pseudo: 'Veilleur',
      unit: 'lb',
      weekdays: [2, 4],
      equipment: ['machine'],
      tracked: ['ex.legpress'],
      penaltyMode: 'soft',
      restTimerSec: 90,
      restTimerEnabled: false,
    });
    expect(updated).toMatchObject({ pseudo: 'Veilleur', unit: 'lb', weekdays: [2, 4], equipment: ['machine'], penaltyMode: 'soft', restTimerSec: 90, restTimerEnabled: false });
    await expect(s.updateProfile(id, { restTimerSec: -5 })).rejects.toBeInstanceOf(ServiceError);
  });
});

describe('séance', () => {
  it('une seule séance en cours : démarrer deux fois reprend la même', async () => {
    const { s } = await setup();
    const p = await s.createProfile(baseProfile);
    const a = await s.startSession(p);
    const b = await s.startSession(p);
    expect(b.id).toBe(a.id);
    expect(a).toMatchObject({ civilDate: '2026-12-14', status: 'inProgress', origin: 'live', bodyweightG: 80_000 });
  });

  it('chaque série est sauvegardée immédiatement ; le même identifiant envoyé deux fois ne duplique rien', async () => {
    const { s } = await setup();
    const p = await s.createProfile(baseProfile);
    const session = await s.startSession(p);
    await s.addSet(session.id, workSet(BENCH, 70, 6, { id: 'tap-1' }));
    await s.addSet(session.id, workSet(BENCH, 70, 6, { id: 'tap-1' })); // double clic
    await s.addSet(session.id, workSet(BENCH, 70, 6));
    const view = await s.getSession(session.id);
    expect(view.sets.map((x) => x.position)).toEqual([1, 2]);
    expect(view.currentExerciseId).toBe(BENCH);
  });

  it('refuse une série incohérente', async () => {
    const { s } = await setup();
    const p = await s.createProfile(baseProfile);
    const { id } = await s.startSession(p);
    for (const bad of [
      workSet(BENCH, 70, null),
      workSet(BENCH, -1, 5),
      workSet(BENCH, 70, 5, { rpe: 11 }),
      workSet(BENCH, 70, 2.5),
      workSet('ex.inconnu', 70, 5),
      { ...workSet(BENCH, 70, 5), kind: 'autre' as never },
    ]) {
      await expect(s.addSet(id, bad)).rejects.toMatchObject({ code: 'invalidInput' });
    }
    expect((await s.getSession(id)).sets).toHaveLength(0);
    await expect(s.addSet('absente', workSet(BENCH, 70, 5))).rejects.toMatchObject({ code: 'notFound' });
  });

  it('fermeture au milieu d’une séance : on reprend au bon exercice, rien n’est perdu', async () => {
    const { s, runner, clock } = await setup();
    const p = await s.createProfile(baseProfile);
    const { id } = await s.startSession(p);
    await s.addSet(id, workSet(BENCH, 70, 6));
    await s.addSet(id, workSet(SQUAT, 100, 5));
    // « Rechargement » : nouveaux services sur la même base.
    const reopened = (await bootServices(runner, clock)).services;
    const state = await reopened.getAppState();
    expect(state.activeSession).toEqual({ id, civilDate: '2026-12-14' });
    const active = await reopened.getActiveSession(p);
    expect(active).toMatchObject({ id, currentExerciseId: SQUAT });
    expect(active!.sets.map((x) => x.exerciseId)).toEqual([BENCH, SQUAT]);
  });

  it('une séance commencée avant minuit reste à son jour de départ', async () => {
    const { s, clock } = await setup('2026-12-14T22:50:00Z'); // 23:50 à Paris
    const p = await s.createProfile(baseProfile);
    const { id } = await s.startSession(p);
    clock.set(at('2026-12-14T23:20:00Z')); // 00:20 le 15
    await s.addSet(id, workSet(BENCH, 70, 6));
    await s.finishSession(id, 'fin-1');
    expect((await s.getSession(id)).civilDate).toBe('2026-12-14');
  });

  it('le poids de corps est figé au début de la séance', async () => {
    const { s, clock } = await setup();
    const p = await s.createProfile(baseProfile);
    const first = await s.startSession(p);
    await s.addSet(first.id, workSet(BENCH, 70, 6));
    await s.finishSession(first.id, 'f1');
    clock.set(at('2026-12-16T17:00:00Z'));
    await s.logBodyweight(p, 85_000);
    expect((await s.getSession(first.id)).bodyweightG).toBe(80_000);
    const second = await s.startSession(p);
    expect(second.bodyweightG).toBe(85_000);
    await expect(s.logBodyweight(p, 0)).rejects.toMatchObject({ code: 'invalidInput' });
  });

  it('dernière performance sur le même exercice, toujours visible', async () => {
    const { s, clock } = await setup();
    const p = await s.createProfile(baseProfile);
    const one = await s.startSession(p);
    await s.addSet(one.id, workSet(BENCH, 60, 8, { kind: 'warmup' }));
    await s.addSet(one.id, workSet(BENCH, 70, 6));
    await s.addSet(one.id, workSet(BENCH, 70, 5));
    await s.finishSession(one.id, 'f1');
    clock.set(at('2026-12-16T17:00:00Z'));
    const two = await s.startSession(p);
    await s.addSet(two.id, workSet(BENCH, 72.5, 6));
    const last = await s.lastPerformance(p, BENCH, two.id);
    expect(last).toMatchObject({ sessionId: one.id, civilDate: '2026-12-14' });
    expect(last!.sets.map((x) => [x.loadG, x.reps])).toEqual([
      [70_000, 6],
      [70_000, 5],
    ]);
    expect(await s.lastPerformance(p, SQUAT, two.id)).toBeNull();
    expect((await s.lastPerformance(p, BENCH))!.sessionId).toBe(two.id);
  });

  it('séance passée saisie à la main, jamais dans le futur', async () => {
    const { s } = await setup();
    const p = await s.createProfile(baseProfile);
    await expect(s.startSession(p, { date: '2026-12-20' })).rejects.toMatchObject({ code: 'invalidInput' });
    await expect(s.startSession(p, { date: '2026-02-30' })).rejects.toMatchObject({ code: 'invalidInput' });
    const past = await s.startSession(p, { date: '2026-12-01' });
    expect(past).toMatchObject({ civilDate: '2026-12-01', origin: 'backfill', bodyweightG: null });
  });

  it('abandonner une séance en cours ; une séance vide ne se termine pas', async () => {
    const { s } = await setup();
    const p = await s.createProfile(baseProfile);
    const { id } = await s.startSession(p);
    await expect(s.finishSession(id, 'k')).rejects.toMatchObject({ code: 'emptySession' });
    await s.discardSession(id);
    expect(await s.getActiveSession(p)).toBeNull();
    await expect(s.getSession(id)).rejects.toMatchObject({ code: 'notFound' });
  });

  it('ressenti et note de séance', async () => {
    const { s } = await setup();
    const p = await s.createProfile(baseProfile);
    const { id } = await s.startSession(p);
    expect(await s.updateSessionInfo(id, { feeling: 4, note: '  Bonne séance  ' })).toMatchObject({ feeling: 4, note: 'Bonne séance' });
    await expect(s.updateSessionInfo(id, { feeling: 9 })).rejects.toMatchObject({ code: 'invalidInput' });
    expect(await s.updateSessionInfo(id, { note: ' ' })).toMatchObject({ note: null });
  });
});

describe('fin de séance et bilan', () => {
  it('l’exemple du couché : 540 puis 558, « +18 pts au couché », chaque ligne expliquée', async () => {
    const { s, clock } = await setup();
    const p = await s.createProfile(baseProfile);
    const one = await s.startSession(p);
    await s.addSet(one.id, workSet(BENCH, 70, 6));
    const first = await s.finishSession(one.id, 'f1');
    expect(first.movements[0]!.text).toBe('Première mesure · 540 pts au couché');
    expect(first.global).toMatchObject({ before: null, after: 540, status: 'provisional' });

    clock.set(at('2026-12-16T17:00:00Z'));
    const two = await s.startSession(p);
    await s.addSet(two.id, workSet(BENCH, 70, 7));
    const recap = await s.finishSession(two.id, 'f2');
    expect(recap.movements[0]!.text).toBe('Une répétition de plus à 70 kg · +18 pts au couché');
    expect(recap.movements[0]!.detail).toEqual([
      'Barème de jeu v1',
      'Indice de jeu : 70 kg × (30 + 7) / 30 = 86,33 kg',
      'Ratio : 86,33 kg / 80 kg de poids de corps = 1,0792',
      'Entre B (0,90 → 450 pts) et A (1,15 → 600 pts)',
      'Score exact 557,5, arrondi une seule fois : 558 pts',
      'Score retenu pour le mouvement : meilleur des 3 dernières séances, soit 558 pts',
    ]);
    expect(recap.global).toMatchObject({ before: 540, after: 558, delta: 18, label: 'B I' });
    expect(recap.records.map((r) => r.text)).toEqual(['Nouvelle marque : Développé couché barre']);
    expect(recap.records[0]!.detail[1]).toBe('Précédente : 70 kg × 6 (indice 84 kg)');
    expect(recap.nextStep).toContain('il manque Squat, Charnière de hanche');
    expect(recap.xpGained).toBe(0);
  });

  it('terminer deux fois ne duplique rien : même bilan, même heure de fin', async () => {
    const { s, clock, runner } = await setup();
    const p = await s.createProfile(baseProfile);
    const { id } = await s.startSession(p);
    await s.addSet(id, workSet(BENCH, 70, 6));
    const a = await s.finishSession(id, 'cle');
    const finishedAt = (await s.getSession(id)).finishedAtUtc;
    clock.advance(60_000);
    const b = await s.finishSession(id, 'cle');
    expect(b).toEqual(a);
    expect((await s.getSession(id)).finishedAtUtc).toBe(finishedAt);
    const snapshots = (runner.query('SELECT count(*) FROM score_snapshot', [], 'get').rows as [number])[0];
    expect(snapshots).toBe(1);
  });

  it('transaction : un échec en cours de route ne laisse rien à moitié fait', async () => {
    const { s, clock } = await setup();
    const p = await s.createProfile(baseProfile);
    const one = await s.startSession(p);
    await s.addSet(one.id, workSet(BENCH, 70, 6));
    await s.finishSession(one.id, 'meme-cle');
    clock.advance(3_600_000);
    const two = await s.startSession(p);
    await s.addSet(two.id, workSet(BENCH, 70, 6));
    // Clé de fin déjà utilisée : la contrainte d'unicité échoue, la transaction est annulée.
    await expect(s.finishSession(two.id, 'meme-cle')).rejects.toThrow();
    expect((await s.getSession(two.id)).status).toBe('inProgress');
  });

  it('séance sans poids de corps : signalée, puis classée une fois le poids renseigné', async () => {
    const { s } = await setup();
    const p = await s.createProfile({ ...baseProfile, bodyweightG: null });
    const { id } = await s.startSession(p);
    await s.addSet(id, workSet(BENCH, 70, 6));
    const recap = await s.finishSession(id, 'f');
    expect(recap.movements).toEqual([]);
    expect(recap.notices).toEqual(['Développé couché barre : poids à renseigner pour cette séance']);
    expect((await s.getStatus(p)).movements.find((m) => m.id === 'bench.barbell')!.status).toBe('bodyweightMissing');
    await s.setSessionBodyweight(id, 80_000);
    expect((await s.getStatus(p)).global).toMatchObject({ status: 'provisional', points: 540 });
    await expect(s.setSessionBodyweight('absente', 80_000)).rejects.toMatchObject({ code: 'notFound' });
  });
});

describe('corrections rétroactives', () => {
  async function twoSessions() {
    const env = await setup();
    const { s, clock } = env;
    const p = await s.createProfile(baseProfile);
    const one = await s.startSession(p);
    await s.addSet(one.id, workSet(BENCH, 70, 6));
    await s.finishSession(one.id, 'f1');
    clock.set(at('2026-12-16T17:00:00Z'));
    const two = await s.startSession(p);
    const set = await s.addSet(two.id, workSet(BENCH, 70, 7));
    await s.finishSession(two.id, 'f2');
    return { ...env, p, one, two, set };
  }

  it('annonce les conséquences avant de supprimer, puis rejoue tout', async () => {
    const { s, p, set } = await twoSessions();
    const preview = await s.previewSetChange(set.id, { kind: 'delete' });
    expect(preview.affectsRank).toBe(true);
    expect(preview.lines).toEqual([
      'La série sera retirée du journal.',
      'Score au couché : 558 → 540',
      'Record de carrière au couché : 558 → 540',
      'Score global : 558 → 540',
      'Marque Développé couché barre : 70 kg × 7 (indice 86,33 kg) → 70 kg × 6 (indice 84 kg)',
    ]);
    await s.deleteSet(set.id);
    const status = await s.getStatus(p);
    expect(status.global.points).toBe(540);
    expect(status.history.at(-1)).toMatchObject({ points: 540 });
    expect((await s.listRecords(p))[0]!.text).toBe('70 kg × 6 (indice 84 kg)');
  });

  it('modifier une série validée rejoue records et instantanés', async () => {
    const { s, p, set } = await twoSessions();
    const preview = await s.previewSetChange(set.id, { kind: 'update', patch: { loadG: 75_000 } });
    expect(preview.lines[0]).toMatch(/^Score au couché : 558 → \d+$/);
    await s.updateSet(set.id, { loadG: 75_000 });
    expect((await s.getStatus(p)).global.points).toBeGreaterThan(558);
    await expect(s.updateSet(set.id, { reps: -1 })).rejects.toMatchObject({ code: 'invalidInput' });
    await expect(s.updateSet(set.id, { exerciseId: 'ex.inconnu' })).rejects.toMatchObject({ code: 'invalidInput' });
  });

  it('séance en cours : aucun effet sur le rang', async () => {
    const { s, p, clock } = await twoSessions();
    clock.set(at('2026-12-18T17:00:00Z'));
    const three = await s.startSession(p);
    const set = await s.addSet(three.id, workSet('ex.row.barbell', 60, 8));
    const preview = await s.previewSetChange(set.id, { kind: 'delete' });
    expect(preview.affectsRank).toBe(false);
    expect(preview.lines.at(-1)).toBe('Aucun effet sur le score ni sur le rang.');
    await s.setCurrentExercise(three.id, SQUAT);
    expect((await s.getSession(three.id)).currentExerciseId).toBe(SQUAT);
  });

  it('supprimer une séance terminée rejoue le classement', async () => {
    const { s, p, two } = await twoSessions();
    await s.deleteSession(two.id);
    expect((await s.getStatus(p)).global.points).toBe(540);
    expect((await s.listSessions(p)).map((h) => h.civilDate)).toEqual(['2026-12-14']);
  });
});

describe('historique, exercices, multi-profil', () => {
  it('journal brut des séances', async () => {
    const { s } = await setup();
    const p = await s.createProfile(baseProfile);
    const { id } = await s.startSession(p);
    await s.addSet(id, workSet(BENCH, 40, 10, { kind: 'warmup' }));
    await s.addSet(id, workSet(BENCH, 70, 6));
    await s.addSet(id, workSet(SQUAT, 100, 5));
    await s.finishSession(id, 'f');
    expect(await s.listSessions(p)).toEqual([
      { id, civilDate: '2026-12-14', status: 'finished', origin: 'live', durationMin: 0, workingSets: 2, exerciseIds: [BENCH, SQUAT], bodyweightG: 80_000 },
    ]);
  });

  it('au moins vingt exercices, filtrables ; exercices personnalisés sans barème', async () => {
    const { s } = await setup();
    const p = await s.createProfile(baseProfile);
    const all = await s.listExercises(p);
    expect(all.length).toBeGreaterThanOrEqual(20);
    expect(all.find((e) => e.id === BENCH)).toMatchObject({ loadHint: 'Barre comprise', rankable: true, custom: false });
    expect(all.find((e) => e.id === 'ex.pullup.assisted')!.loadHint).toBe('Assistance (kg retirés)');
    const mine = await s.createCustomExercise(p, {
      name: 'Presse inclinée maison',
      pattern: 'squat',
      muscleGroups: ['quads', 'glutes'],
      equipment: ['machine'],
      loadMode: 'machineStack',
      unilateral: false,
      variantOf: 'ex.legpress',
    });
    expect(mine).toMatchObject({ custom: true, rankable: false, standardId: null, loadHint: 'Charge affichée par la machine' });
    const { id } = await s.startSession(p);
    await s.addSet(id, workSet(mine.id, 120, 10));
    await s.archiveExercise(p, mine.id, true);
    expect((await s.listExercises(p)).some((e) => e.id === mine.id)).toBe(false);
    expect((await s.listExercises(p, true)).some((e) => e.id === mine.id)).toBe(true);
    await expect(s.archiveExercise(p, BENCH, true)).rejects.toMatchObject({ code: 'notFound' });
    for (const bad of [
      { name: '' },
      { muscleGroups: [] },
      { pattern: 'vol' as never },
      { variantOf: 'ex.inconnu' },
      { equipment: ['laser' as never] },
    ]) {
      await expect(
        s.createCustomExercise(p, { name: 'X', pattern: 'isolation', muscleGroups: ['biceps'], equipment: [], loadMode: 'perDumbbell', unilateral: false, variantOf: null, ...bad }),
      ).rejects.toMatchObject({ code: 'invalidInput' });
    }
  });

  it('pratiquant sur machines uniquement : journal, records et historique, sans rang', async () => {
    const { s } = await setup();
    const p = await s.createProfile({ ...baseProfile, equipment: ['machine', 'cable'], tracked: ['ex.legpress', 'ex.latpulldown'] });
    const { id } = await s.startSession(p);
    await s.addSet(id, workSet('ex.legpress', 160, 10));
    await s.addSet(id, workSet('ex.latpulldown', 55, 10));
    const recap = await s.finishSession(id, 'f');
    expect(recap.global.status).toBe('awaiting');
    expect(recap.records.map((r) => r.text)).toEqual(['Première marque : Presse à cuisses', 'Première marque : Tirage vertical poulie']);
    expect(recap.nextStep).toContain('au couché ou au militaire');
    expect((await s.listRecords(p)).map((r) => r.exerciseName)).toEqual(['Presse à cuisses', 'Tirage vertical poulie']);
  });

  it('deux profils restent étanches', async () => {
    const { s } = await setup();
    const a = await s.createProfile(baseProfile);
    const b = await s.createProfile({ ...baseProfile, pseudo: 'Seconde' });
    const sa = await s.startSession(a);
    await s.addSet(sa.id, workSet(BENCH, 70, 6));
    expect(await s.getActiveSession(b)).toBeNull();
    expect((await s.startSession(b)).id).not.toBe(sa.id);
    expect((await s.getAppState()).profile!.id).toBe(b);
  });

  it('instantané du jour recalculé à l’ouverture, une seule fois', async () => {
    const { s, clock } = await setup();
    const p = await s.createProfile(baseProfile);
    expect(await s.refreshDaily(p)).toBe(false);
    const { id } = await s.startSession(p);
    await s.addSet(id, workSet(BENCH, 70, 6));
    await s.finishSession(id, 'f');
    expect(await s.refreshDaily(p)).toBe(false);
    clock.set(at('2026-12-20T08:00:00Z'));
    expect(await s.refreshDaily(p)).toBe(true);
    expect(await s.refreshDaily(p)).toBe(false);
    const status = await s.getStatus(p);
    expect(status.history.map((h) => h.civilDate).at(-1)).toBe('2026-12-20');
    expect(status.history).toHaveLength(7);
  });
});
