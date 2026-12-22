import { describe, expect, it } from 'vitest';
import { at, baseProfile, setup, workSet } from './helpers';

async function populated() {
  const env = await setup();
  const { s, clock } = env;
  const p = await s.createProfile(baseProfile);
  await s.createCustomExercise(p, {
    name: 'Curl marteau',
    pattern: 'isolation',
    muscleGroups: ['biceps'],
    equipment: ['dumbbells'],
    loadMode: 'perDumbbell',
    unilateral: false,
    variantOf: 'ex.curl.dumbbell',
  });
  const one = await s.startSession(p);
  await s.addSet(one.id, workSet('ex.bench.barbell', 70, 6, { rpe: 8, note: 'propre' }));
  await s.addSet(one.id, workSet('ex.plank', null, null, { durationSec: 60 }));
  await s.updateSessionInfo(one.id, { feeling: 4 });
  await s.finishSession(one.id, 'f1');
  clock.set(at('2026-12-16T17:00:00Z'));
  await s.logBodyweight(p, 81_000);
  const two = await s.startSession(p);
  await s.addSet(two.id, workSet('ex.bench.barbell', 70, 7));
  return { ...env, p };
}

const withoutDate = (json: string) => {
  const parsed = JSON.parse(json);
  delete parsed.exportedAtUtc;
  return parsed;
};

describe('export JSON complet et versionné', () => {
  it('contient toutes les données sources, pas les dérivées', async () => {
    const { s } = await populated();
    const file = JSON.parse(await s.exportJson());
    expect(file).toMatchObject({ format: 'seuil-export', version: 1, app: { name: 'SEUIL', baremeVersion: 'v1', schema: '0003_dungeons_titles' } });
    expect(Object.keys(file.data)).toEqual([
      'profile',
      'profileEquipment',
      'trackedExercise',
      'planningPeriod',
      'modePeriod',
      'restPeriod',
      'bodyweightLog',
      'exercise',
      'session',
      'workoutSet',
      'seenEvent',
      'quest',
      'questCompletion',
      'dungeonRun',
      'unlockedTitle',
    ]);
    expect(file.data.session).toHaveLength(2);
    expect(file.data.workoutSet).toHaveLength(3);
    expect(file.data.exercise).toHaveLength(1); // seulement les exercices personnalisés
    expect(file.notice).toContain('recalculés');
  });

  it('export puis réimport : données identiques, état en cours compris', async () => {
    const { s, p } = await populated();
    const first = await s.exportJson();
    await s.refreshDaily(p); // ouverture du jour : instantanés à jour
    const statusBefore = await s.getStatus(p);
    const result = await s.importReplace(first);
    expect(result.activeProfileId).toBe(p);
    expect(result.preview.profiles).toEqual([{ pseudo: 'Arpenteur', sessions: 2, sets: 3, firstDate: '2026-12-14', lastDate: '2026-12-16' }]);
    expect(withoutDate(await s.exportJson())).toEqual(withoutDate(first));
    expect(await s.getStatus(p)).toEqual(statusBefore);
    expect((await s.getActiveSession(p))!.sets).toHaveLength(1);
  });

  it('un export plus ancien, sans la table des événements vus, reste accepté', async () => {
    const { s } = await populated();
    const file = JSON.parse(await s.exportJson());
    delete file.data.seenEvent;
    delete file.data.quest;
    delete file.data.questCompletion;
    delete file.data.dungeonRun;
    delete file.data.unlockedTitle;
    expect((await s.validateImport(JSON.stringify(file))).ok).toBe(true);
  });

  it('vers une base neuve, sur un autre appareil', async () => {
    const { s } = await populated();
    const json = await s.exportJson();
    const other = await setup('2026-12-16T18:00:00Z');
    const check = await other.s.validateImport(json);
    expect(check).toMatchObject({ ok: true, preview: { counts: { session: 2, workoutSet: 3 } } });
    await other.s.importReplace(json);
    expect(withoutDate(await other.s.exportJson())).toEqual(withoutDate(json));
    expect((await other.s.getAppState()).profile!.pseudo).toBe('Arpenteur');
  });
});

describe('import : un fichier invalide laisse les données intactes', () => {
  const corruptions: Array<[string, (f: any) => unknown]> = [
    ['JSON illisible', () => '{ pas du json'],
    ['autre format', (f) => ({ ...f, format: 'autre' })],
    ['version trop récente', (f) => ({ ...f, version: 99 })],
    ['version inconnue', (f) => ({ ...f, version: 0 })],
    ['table absente', (f) => ({ ...f, data: { ...f.data, session: undefined } })],
    ['événement vu d’un profil inconnu', (f) => ({ ...f, data: { ...f.data, seenEvent: [{ profileId: 'autre', eventId: 'x', seenAtUtc: 1 }] } })],
    ['énumération invalide', (f) => ({ ...f, data: { ...f.data, workoutSet: [{ ...f.data.workoutSet[0], kind: 'tricherie' }] } })],
    ['date invalide', (f) => ({ ...f, data: { ...f.data, session: [{ ...f.data.session[0], civilDate: '2026-13-40' }, f.data.session[1]] } })],
    ['série orpheline', (f) => ({ ...f, data: { ...f.data, workoutSet: [...f.data.workoutSet, { ...f.data.workoutSet[0], id: 'x', sessionId: 'absente' }] } })],
    ['exercice inconnu', (f) => ({ ...f, data: { ...f.data, workoutSet: [{ ...f.data.workoutSet[0], exerciseId: 'ex.absent' }] } })],
    ['identifiant en double', (f) => ({ ...f, data: { ...f.data, session: [...f.data.session, f.data.session[0]] } })],
    ['profil inconnu', (f) => ({ ...f, data: { ...f.data, bodyweightLog: [{ ...f.data.bodyweightLog[0], profileId: 'autre' }] } })],
    ['planning de sept jours', (f) => ({ ...f, data: { ...f.data, planningPeriod: [{ ...f.data.planningPeriod[0], weekdays: [1, 2, 3, 4, 5, 6, 7] }] } })],
    ['deux séances en cours', (f) => ({ ...f, data: { ...f.data, session: f.data.session.map((x: any) => ({ ...x, status: 'inProgress' })) } })],
    ['exercice livré écrasé', (f) => ({ ...f, data: { ...f.data, exercise: [{ ...f.data.exercise[0], id: 'ex.bench.barbell' }] } })],
    ['série d’un autre profil', (f) => ({ ...f, data: { ...f.data, workoutSet: [{ ...f.data.workoutSet[0], profileId: 'autre' }] } })],
    ['suivi inconnu', (f) => ({ ...f, data: { ...f.data, trackedExercise: [{ ...f.data.trackedExercise[0], exerciseId: 'ex.absent' }] } })],
  ];

  it.each(corruptions)('%s', async (_label, corrupt) => {
    const { s, p } = await populated();
    const good = JSON.parse(await s.exportJson());
    const mutated = corrupt(good);
    const text = typeof mutated === 'string' ? mutated : JSON.stringify(mutated);
    const before = await s.exportJson();
    const check = await s.validateImport(text);
    expect(check.ok).toBe(false);
    expect((check as unknown as { errors: string[] }).errors.length).toBeGreaterThan(0);
    await expect(s.importReplace(text)).rejects.toMatchObject({ code: 'invalidImport' });
    expect(withoutDate(await s.exportJson())).toEqual(withoutDate(before));
    expect((await s.listBackups()).length).toBe(0);
    expect((await s.getAppState()).profile!.id).toBe(p);
  });
});

describe('sauvegarde de secours', () => {
  it('prise avant chaque remplacement, téléchargeable et restaurable', async () => {
    const { s } = await populated();
    const original = await s.exportJson();
    const empty = await setup();
    await empty.s.createProfile({ ...baseProfile, pseudo: 'Autre' });
    const otherJson = await empty.s.exportJson();

    const result = await s.importReplace(otherJson);
    expect((await s.getAppState()).profile!.pseudo).toBe('Autre');
    const backups = await s.listBackups();
    expect(backups).toHaveLength(1);
    expect(backups[0]).toMatchObject({ id: result.backupId, reason: 'Avant import' });
    const saved = await s.getBackup(result.backupId);
    expect(withoutDate(saved)).toEqual(withoutDate(original));

    await s.importReplace(saved);
    expect((await s.getAppState()).profile!.pseudo).toBe('Arpenteur');
    expect(await s.listBackups()).toHaveLength(2);
    await expect(s.getBackup('absente')).rejects.toMatchObject({ code: 'notFound' });
  });
});
