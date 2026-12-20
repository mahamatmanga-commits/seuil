/**
 * Parcours du moteur de bout en bout, pour les profils exigés :
 * profil vide, profil sans poids de corps, pratiquant sur machines uniquement.
 */
import { describe, expect, it } from 'vitest';
import {
  civil,
  computeScoreState,
  computeStats,
  dailyStreak,
  exerciseId,
  generateDailyPlan,
  levelFromXp,
  questProgress,
  sessionRecap,
  sessionId,
  formatProgressNote,
  totalXp,
  utcMs,
  weeklyRegularity,
  xpAwardsFrom,
  completeQuest,
  type DailyContext,
  type Equipment,
  type SessionFacts,
  type StatBlock,
} from '@/lib/engine';
import { BENCH, PROFILE, SQUAT, TZ, cfg, d, scoreInput, session, set } from './helpers';

function journey(sessions: SessionFacts[], program: string[], equipment: Equipment[], asOf = '2026-12-21', profileStart = '2026-12-01') {
  const score = computeScoreState(scoreInput(sessions, asOf), cfg.bareme, cfg.rustRules);
  const regularity = weeklyRegularity({
    from: d(profileStart),
    asOf: d(asOf),
    trainingDays: new Set(sessions.filter((s) => s.status === 'finished').map((s) => s.civilDate)),
    planning: [{ since: d('2026-12-01'), weekdays: [1, 3, 5] }],
    restDays: new Set(),
  });
  const stats: StatBlock = computeStats(
    { asOf: d(asOf), sessions, exercises: cfg.exercises, movements: score.movements, regularityWeeks: regularity.weeks, streakDays: 0 },
    cfg.statRules,
  );
  const ctx: DailyContext = {
    profileId: PROFILE,
    date: d(asOf),
    now: utcMs(Date.parse(`${asOf}T07:00:00Z`)),
    timeZone: TZ,
    unit: 'kg',
    level: 1,
    plannedWeekdays: [1, 3, 5],
    todayPlan: null,
    program: program.map(exerciseId),
    equipment: new Set(equipment),
    exercises: cfg.exercises,
    sessions,
    stats,
    recent: [],
    shownToday: {},
    kept: {},
    rerolls: {},
    restMode: false,
    penaltyActive: false,
  };
  return { score, stats, plan: generateDailyPlan(ctx, cfg.questCatalog, cfg.questRules) };
}

describe('profil vide', () => {
  it('« En attente de mesures », statistiques non mesurées, trois directives de découverte', () => {
    // Profil créé aujourd'hui : rien à mesurer, pas même la régularité.
    const { score, stats, plan } = journey([], [], [], '2026-12-21', '2026-12-21');
    expect(score.global.status).toBe('awaiting');
    expect(score.rank.seal).toBeNull();
    expect(stats).toEqual({ FOR: null, END: null, VIT: null, CON: null, VOL: 0 });
    expect(plan.dayType).toBe('discovery');
    expect(plan.quests).toHaveLength(3);
    expect(plan.quests.every((q) => q.type !== 'training')).toBe(true); // aucun exercice au programme
    expect(levelFromXp(0, cfg.levelCosts).level).toBe(1);
  });

  it('créé il y a trois semaines sans aucune séance : CON mesure les semaines manquées', () => {
    expect(journey([], [], []).stats.CON).toBe(0);
  });
});

describe('profil sans poids de corps', () => {
  it('séries au journal, « Poids à renseigner », progression personnelle consultable', () => {
    const sessions = [
      session('2026-12-14', [set(BENCH, 70, 6), set(SQUAT, 100, 5)], { bodyweightKg: null }),
      session('2026-12-16', [set(BENCH, 72.5, 6)], { bodyweightKg: null }),
    ];
    const { score, stats, plan } = journey(sessions, [BENCH, SQUAT], ['barbell', 'rack', 'bench']);
    expect(score.movements['bench.barbell']!.current.status).toBe('bodyweightMissing');
    expect(score.global.status).toBe('awaiting');
    expect(stats.FOR).toBeNull();
    expect(stats.END).not.toBeNull();
    expect(plan.quests).toHaveLength(3);
  });

  it('renseigner le poids sur la séance corrige rétroactivement le classement', () => {
    const before = [session('2026-12-14', [set(BENCH, 70, 6)], { bodyweightKg: null, id: 'x' })];
    const after = [{ ...before[0]!, bodyweightG: 80_000 as never }];
    expect(computeScoreState(scoreInput(before, '2026-12-21'), cfg.bareme, cfg.rustRules).global.status).toBe('awaiting');
    expect(computeScoreState(scoreInput(after, '2026-12-21'), cfg.bareme, cfg.rustRules).global).toMatchObject({
      status: 'provisional',
      points: 540,
    });
  });
});

describe('pratiquant sur machines uniquement', () => {
  it('aucun insigne global possible, tout le reste accessible', () => {
    const sessions = [
      session('2026-12-14', [set('ex.legpress', 160, 10), set('ex.chestpress.machine', 50, 10), set('ex.latpulldown', 55, 10)]),
      session('2026-12-16', [set('ex.legpress', 170, 10), set('ex.row.cable', 50, 12)]),
      session('2026-12-18', [set('ex.chestpress.machine', 55, 8), set('ex.cardio.bike', null, null, { durationSec: 1200 })]),
    ];
    const program = ['ex.legpress', 'ex.chestpress.machine', 'ex.latpulldown', 'ex.row.cable', 'ex.cardio.bike'];
    const { score, stats, plan } = journey(sessions, program, ['machine', 'cable', 'cardioMachine']);
    expect(score.global.status).toBe('awaiting');
    expect(stats.FOR).toBeNull();
    expect(stats.END).toBeGreaterThan(0);
    expect(stats.VIT).toBeGreaterThan(0);
    expect(plan.dayType).toBe('plannedWithHistory');
    expect(plan.quests).toHaveLength(3);
    expect(plan.quests.some((q) => q.type === 'training')).toBe(true);
  });
});

describe('démo : l’exemple du couché, de la séance au bilan', () => {
  it('540 puis 558 points, bilan « +18 pts au couché »', () => {
    const s1 = session('2026-12-14', [set(BENCH, 70, 6)], { id: 'd1' });
    const s2 = session('2026-12-16', [set(BENCH, 70, 7)], { id: 'd2' });
    const recap = sessionRecap(scoreInput([s1, s2], '2026-12-16'), sessionId('d2'), cfg.bareme, cfg.rustRules);
    expect(recap.before.movements['bench.barbell']!.current).toMatchObject({ value: { points: 540 } });
    expect(recap.after.movements['bench.barbell']!.current).toMatchObject({ value: { points: 558 } });
    expect(formatProgressNote(recap.notes[0]!, cfg.recapTexts, 'kg')).toBe('Une répétition de plus à 70 kg · +18 pts au couché');
  });
});

describe('passage de minuit', () => {
  it('une séance commencée à 23 h 30 reste à son jour de départ, séries d’après minuit comprises', () => {
    // 23:30 à Paris = 22:30 UTC ; séries à 23:50 et 00:20 locales.
    const late: SessionFacts = {
      ...session('2026-12-21', [], { startHourUtc: 22.5 }),
      sets: [
        set(BENCH, 70, 6, { at: Date.parse('2026-12-21T22:50:00Z') }),
        set(BENCH, 70, 6, { at: Date.parse('2026-12-21T23:20:00Z') }),
      ],
    };
    const { plan } = journey([late], [BENCH], ['barbell', 'rack', 'bench'], '2026-12-21');
    const facts = { sessions: [late], exercises: cfg.exercises, timeZone: TZ, mainCompletedDays: new Set<never>(), repsDivisor: 30, maxRankedReps: 10 };
    const today = { ...plan.quests[0]!, condition: { kind: 'groupSets' as const, group: 'chest' as const, sets: 2 }, target: 2 };
    expect(questProgress(today, facts)).toMatchObject({ current: 2, done: true });
    const tomorrow = { ...today, civilDate: civil('2026-12-22') };
    expect(questProgress(tomorrow, facts).current).toBe(0);
  });

  it('série et XP d’une journée validée juste avant minuit', () => {
    const { plan } = journey([], [], []);
    const main = plan.quests[0]!;
    const ledger = completeQuest([], main, utcMs(Date.parse('2026-12-21T22:59:00Z')), 'manual').ledger;
    expect(totalXp(xpAwardsFrom(ledger), 70)).toBe(40);
    expect(
      dailyStreak({ from: d('2026-12-21'), asOf: d('2026-12-22'), completedDays: new Set([main.civilDate]), restDays: new Set() }).current,
    ).toBe(1);
  });
});
