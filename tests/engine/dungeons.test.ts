import { describe, expect, it } from 'vitest';
import {
  civil,
  dungeonAvailability,
  evaluateDungeon,
  evaluateTitles,
  exerciseId,
  generatePortalQuest,
  grams,
  kg,
  portalOpens,
  sourceOf,
  standardId,
  utcMs,
  type DailyContext,
  type DungeonDef,
  type DungeonProfile,
  type Equipment,
  type TitleFacts,
} from '@/lib/engine';
import { PROFILE, TZ, cfg, d, session, set } from './helpers';

const rules = { ...cfg.loadCapRules, maxRankedReps: 10, repsDivisor: 30 };
const byId = (id: string) => cfg.dungeons.find((x) => x.id === id)!;
const GYM = new Set<Equipment>(['barbell', 'rack', 'bench', 'pullupBar', 'dipBars']);

const profile = (over: Partial<DungeonProfile> = {}): DungeonProfile => ({
  level: 20,
  tier: 'SSS',
  equipment: GYM,
  bodyweightG: kg(80),
  bestLoadG: { 'ex.squat.back': kg(125) },
  bestIndexG: { 'ex.bench.barbell': { num: 84_000n, den: 1n, loadG: kg(70), reps: 6 } },
  ...over,
});

describe('failles : disponibilité et calibrage', () => {
  it('niveau, rang et matériel requis', () => {
    const squat = byId('faille.squat-1-5x');
    expect(dungeonAvailability(squat, profile({ level: 1, tier: 'B', equipment: new Set() }), cfg.exercises, rules)).toEqual({
      status: 'locked',
      reasons: ['level', 'rank', 'equipment'],
      target: null,
    });
    expect(dungeonAvailability(byId('faille.pompes'), profile({ tier: null }), cfg.exercises, rules).reasons).toEqual(['rank']);
  });

  it('squat à 1,5 × le poids de corps : jamais plus de +5 % au-delà du record', () => {
    const squat = byId('faille.squat-1-5x');
    // 80 kg × 1,5 = 120 kg ≤ 125 × 1,05 : disponible.
    expect(dungeonAvailability(squat, profile(), cfg.exercises, rules)).toMatchObject({
      status: 'available',
      target: { exerciseId: 'ex.squat.back', loadG: 120_000, reps: 3 },
    });
    // Record de 110 kg : 120 kg > 115,5 kg → marque insuffisante.
    expect(dungeonAvailability(squat, profile({ bestLoadG: { 'ex.squat.back': kg(110) } }), cfg.exercises, rules).reasons).toEqual(['record']);
    expect(dungeonAvailability(squat, profile({ bestLoadG: {} }), cfg.exercises, rules).reasons).toEqual(['noRecord']);
    expect(dungeonAvailability(squat, profile({ bodyweightG: null }), cfg.exercises, rules).reasons).toEqual(['bodyweight']);
  });

  it('cibles des autres failles', () => {
    expect(dungeonAvailability(byId('faille.pompes'), profile(), cfg.exercises, rules).target).toMatchObject({ exerciseId: 'ex.pushup', reps: 15 });
    expect(dungeonAvailability(byId('faille.gainage'), profile(), cfg.exercises, rules).target).toMatchObject({ seconds: 60 });
    expect(dungeonAvailability(byId('faille.cadence'), profile(), cfg.exercises, rules).target).toMatchObject({ sets: 12, maxMinutes: 35 });
  });

  it('Gardien : sans record, pas de gardien ; avec record, une répétition de plus à la même charge', () => {
    const boss = byId('gardien.couche');
    expect(dungeonAvailability(boss, profile(), cfg.exercises, rules).target).toMatchObject({
      loadG: 70_000,
      reps: 7,
      recordIndexG: { num: '84000', den: '1' },
    });
    expect(dungeonAvailability(boss, profile({ bestIndexG: {} }), cfg.exercises, rules).reasons).toEqual(['noRecord']);
    // Déjà 10 répétitions (plafond classé) : un pas de charge en plus, sous le record + 5 %.
    const ten = profile({ bestIndexG: { 'ex.bench.barbell': { num: 1n, den: 1n, loadG: kg(50), reps: 10 } } });
    expect(dungeonAvailability(boss, ten, cfg.exercises, rules).target).toMatchObject({ loadG: 50_000 + rules.incrementG, reps: 10 });
    // Charge très légère (4 kg) : +0,5 kg dépasserait +5 % (4,2 kg), la suggestion reste à 4 kg.
    const light = (bestLoad: number) =>
      profile({
        bestLoadG: { 'ex.bench.barbell': grams(bestLoad) },
        bestIndexG: { 'ex.bench.barbell': { num: 1n, den: 1n, loadG: grams(4_000), reps: 10 } },
      });
    expect(dungeonAvailability(boss, light(4_000), cfg.exercises, rules).target).toMatchObject({ loadG: 4_000, reps: 10 });
    // Meilleure charge connue plus lourde que celle du meilleur indice : le plafond suit la charge la plus lourde.
    expect(dungeonAvailability(boss, light(20_000), cfg.exercises, rules).target).toMatchObject({ loadG: 4_500 });
    // Aucune charge positive au journal : pas de pas supplémentaire.
    expect(dungeonAvailability(boss, light(0), cfg.exercises, rules).target).toMatchObject({ loadG: 4_000 });
    const unknown = profile({ bestIndexG: { 'ex.bench.barbell': { num: 1n, den: 1n, loadG: null, reps: null } } });
    expect(dungeonAvailability(boss, unknown, cfg.exercises, rules).reasons).toEqual(['noRecord']);
  });
});

describe('failles : résultat lu dans la séance', () => {
  const evaluate = (id: string, sets: Parameters<typeof session>[1], options: Parameters<typeof session>[2] = {}) => {
    const def = byId(id);
    const target = dungeonAvailability(def, profile(), cfg.exercises, rules).target!;
    return evaluateDungeon(def, target, session('2026-12-21', sets, options), rules);
  };

  it('le plus de répétitions en une série', () => {
    expect(evaluate('faille.pompes', [set('ex.pushup', null, 12), set('ex.pushup', null, 16), set('ex.pushup', null, 30, { kind: 'warmup' })])).toEqual({ cleared: true, measured: 16 });
    expect(evaluate('faille.pompes', [set('ex.pushup', null, 12), set('ex.pushup', null, null)])).toEqual({ cleared: false, measured: 12 });
    expect(evaluate('faille.pompes', [])).toEqual({ cleared: false, measured: 0 });
  });

  it('tenue, densité, série chargée', () => {
    expect(evaluate('faille.gainage', [set('ex.plank', null, null, { durationSec: 65 }), set('ex.plank', null, null)])).toEqual({ cleared: true, measured: 65 });
    const twelve = Array.from({ length: 12 }, () => set('ex.bench.barbell', 50, 8));
    expect(evaluate('faille.cadence', twelve, { durationMin: 30 })).toEqual({ cleared: true, measured: 12 });
    expect(evaluate('faille.cadence', twelve, { durationMin: 40 }).cleared).toBe(false);
    expect(evaluate('faille.cadence', twelve, { status: 'inProgress' }).cleared).toBe(false);
    expect(evaluate('faille.squat-1-5x', [set('ex.squat.back', 120, 3), set('ex.squat.back', null, null)])).toEqual({ cleared: true, measured: 120_000 });
    expect(evaluate('faille.squat-1-5x', [set('ex.squat.back', 120, 2)]).cleared).toBe(false);
    expect(evaluate('faille.squat-1-5x', [set('ex.squat.back', null, 5)]).cleared).toBe(false);
    expect(evaluate('faille.squat-1-5x', [set('ex.squat.back', 125, null)]).cleared).toBe(false);
  });

  it('Gardien vaincu seulement si l’indice dépasse strictement le record', () => {
    expect(evaluate('gardien.couche', [set('ex.bench.barbell', 70, 7)])).toEqual({ cleared: true, measured: 86_333 });
    expect(evaluate('gardien.couche', [set('ex.bench.barbell', 70, 6), set('ex.bench.barbell', 60, 6)])).toEqual({ cleared: false, measured: 84_000 });
    expect(
      evaluate('gardien.couche', [set('ex.bench.barbell', 70, 12), set('ex.bench.barbell', null, 5), set('ex.bench.barbell', 0, 5), set('ex.bench.barbell', 70, null), set('ex.bench.barbell', 70, 0)]),
    ).toEqual({ cleared: false, measured: 0 });
  });

  it('défi inconnu au barème : aucun', () => {
    const custom: DungeonDef = { ...byId('gardien.couche'), test: { kind: 'boss', exerciseId: exerciseId('ex.squat.back'), standardId: standardId('squat.back') } };
    expect(dungeonAvailability(custom, profile(), cfg.exercises, rules).reasons).toEqual(['noRecord']);
    expect(grams(1)).toBe(1);
  });
});

describe('brèches', () => {
  it('tirage déterministe, environ une chance sur vingt', () => {
    const days = Array.from({ length: 2000 }, (_, i) => new Date(Date.UTC(2026, 0, 1) + i * 86_400_000).toISOString().slice(0, 10));
    const opened = days.filter((day) => portalOpens('profil', civil(day), 20));
    expect(opened.length).toBeGreaterThan(60);
    expect(opened.length).toBeLessThan(150);
    expect(portalOpens('profil', civil(opened[0]!), 20)).toBe(true);
  });

  const ctx = (over: Partial<DailyContext> = {}): DailyContext => ({
    profileId: PROFILE,
    date: d('2026-12-22'),
    now: utcMs(Date.parse('2026-12-22T07:00:00Z')),
    timeZone: TZ,
    unit: 'kg',
    level: 5,
    plannedWeekdays: [1, 3, 5],
    todayPlan: null,
    program: [exerciseId('ex.bench.barbell')],
    equipment: GYM,
    exercises: cfg.exercises,
    sessions: [session('2026-12-21', [set('ex.bench.barbell', 70, 6)])],
    stats: { FOR: 50, END: 50, VIT: 50, CON: 50, VOL: 50 },
    recent: [],
    shownToday: {},
    kept: {},
    rerolls: {},
    restMode: false,
    penaltyActive: false,
    ...over,
  });

  it('défi bonus déclaratif, faisable un jour sans entraînement, 24 h, XP double', () => {
    const opened = utcMs(Date.parse('2026-12-22T19:00:00Z'));
    const q = generatePortalQuest(ctx(), cfg.questCatalog, cfg.questRules, cfg.portalRules, opened, new Set())!;
    expect(q).toMatchObject({ slot: 'portal', verification: 'declaration', sessionBound: false, rewardXp: 40, reason: 'Brèche ouverte : défi bonus, XP doublée, valable 24 h' });
    expect(q.deadlineUtc - opened).toBe(24 * 3_600_000);
    expect(q.key).toBe(`${PROFILE}|2026-12-22|portal`);
    expect(sourceOf('portal')).toBe('portal');
    const all = new Set(cfg.questCatalog.daily.map((t) => t.id));
    expect(generatePortalQuest(ctx(), cfg.questCatalog, cfg.questRules, cfg.portalRules, opened, all)).toBeNull();
  });
});

describe('titres', () => {
  const facts = (over: Partial<TitleFacts> = {}): TitleFacts => ({
    bestStreak: 0,
    recordDates: [],
    dungeonCategoriesCleared: new Set(),
    dungeonCategories: new Set(['FOR', 'END', 'VIT', 'CON']),
    firstTrySeals: 0,
    level: 1,
    sealTier: null,
    finishedSessions: 0,
    portalsDone: 0,
    bossWins: 0,
    weeksMet: 0,
    ...over,
  });
  const unlocked = (f: TitleFacts) => evaluateTitles(cfg.titles, f).filter((t) => t.unlocked).map((t) => t.id);

  it('profil vide : aucun titre, progression visible', () => {
    expect(unlocked(facts())).toEqual([]);
    expect(evaluateTitles(cfg.titles, facts()).find((t) => t.id === 'titre.arpenteur')).toEqual({ id: 'titre.arpenteur', unlocked: false, current: 0, target: 4 });
  });

  it('chaque condition', () => {
    const all = facts({
      bestStreak: 31,
      recordDates: ['2026-11-30', '2026-12-01', '2026-12-05', '2026-12-20'].map(civil),
      dungeonCategoriesCleared: new Set(['FOR', 'END', 'VIT', 'CON']),
      firstTrySeals: 1,
      level: 10,
      sealTier: 'A',
      finishedSessions: 12,
      portalsDone: 3,
      bossWins: 1,
      weeksMet: 8,
    });
    expect(unlocked(all)).toEqual(cfg.titles.map((t) => t.id));
    const progress = evaluateTitles(cfg.titles, all);
    expect(progress.find((t) => t.id === 'titre.veilleur')).toMatchObject({ current: 30, target: 30 });
    expect(unlocked(facts({ recordDates: ['2026-11-30', '2026-12-01', '2026-12-05'].map(civil) }))).not.toContain('titre.trois-marques');
    expect(unlocked(facts({ sealTier: 'C' }))).not.toContain('titre.porteur');
  });
});
