import { describe, expect, it } from 'vitest';
import {
  capSuggestedLoad,
  civil,
  computeRecords,
  dailyStreak,
  exerciseId,
  grams,
  isIndexedLoadMode,
  kg,
  lastTrainedByGroup,
  levelFromXp,
  levelsGained,
  maxSuggestedLoad,
  modeOn,
  mustRestToday,
  penaltyZone,
  periodOn,
  planningOn,
  primaryMetric,
  recoveredGroups,
  restDaysFrom,
  totalXp,
  trainingDaysBefore,
  utcMs,
  validatePlanning,
  weeklyRegularity,
  xp,
  type XpAward,
} from '@/lib/engine';
import { BENCH, SQUAT, cfg, d, session, set } from './helpers';

const days = (...list: string[]) => new Set(list.map(civil));

describe('niveau : l’assiduité, pas la force', () => {
  const costs = cfg.levelCosts;

  it('niveau 1 au départ, coût 100 + 25 × (n − 1), reliquat conservé', () => {
    expect(levelFromXp(0, costs)).toEqual({ level: 1, totalXp: 0, xpInLevel: 0, xpToNext: 100 });
    expect(levelFromXp(99, costs)).toMatchObject({ level: 1, xpInLevel: 99 });
    expect(levelFromXp(100, costs)).toMatchObject({ level: 2, xpInLevel: 0, xpToNext: 125 });
    expect(levelFromXp(230, costs)).toMatchObject({ level: 3, xpInLevel: 5, xpToNext: 150 });
  });

  it('cumul de deux niveaux d’un coup', () => {
    expect(levelsGained(90, 230, costs)).toEqual([2, 3]);
    expect(levelsGained(230, 231, costs)).toEqual([]);
  });

  it('valeurs invalides : niveau 1', () => {
    expect(levelFromXp(Number.NaN, costs).level).toBe(1);
    expect(levelFromXp(-50, costs).level).toBe(1);
    expect(levelFromXp(150.9, costs)).toMatchObject({ level: 2, totalXp: 150, xpInLevel: 50 });
  });
});

describe('XP depuis les sources', () => {
  const award = (key: string, source: XpAward['source'], date: string, amount: number): XpAward => ({
    key,
    source,
    civilDate: civil(date),
    xp: xp(amount),
  });

  it('70 XP par jour au maximum hors bonus hebdomadaires ; une double validation ne compte qu’une fois', () => {
    const awards = [
      award('p|2026-12-20|main', 'daily', '2026-12-20', 40),
      award('p|2026-12-20|main', 'daily', '2026-12-20', 40), // double clic
      award('p|2026-12-20|secondary', 'daily', '2026-12-20', 20),
      award('p|2026-12-20|optional', 'daily', '2026-12-20', 10),
      award('p|2026-12-20|intrus', 'daily', '2026-12-20', 40),
      award('p|week:2026-12-14|weekly1', 'weekly', '2026-12-14', 50),
      award('p|week:2026-12-14|weekly2', 'weekly', '2026-12-14', 50),
      award('p|2026-12-21|main', 'daily', '2026-12-21', 40),
      award('p|2026-12-21|penalty', 'penalty', '2026-12-21', 0),
    ];
    expect(totalXp(awards, cfg.balance.quests.dailyXpCap)).toBe(70 + 100 + 40);
  });
});

describe('série de jours (VOL)', () => {
  it('la Veille est neutre, aujourd’hui non accompli ne casse rien', () => {
    const s = dailyStreak({
      from: d('2026-12-01'),
      asOf: d('2026-12-08'),
      completedDays: days('2026-12-01', '2026-12-02', '2026-12-04', '2026-12-06', '2026-12-07'),
      restDays: days('2026-12-05'),
    });
    // 03 manqué → repart ; 04, (05 Veille), 06, 07 ; 08 en cours.
    expect(s).toEqual({ current: 3, best: 3, lastMissed: '2026-12-03', todayDone: false });
    // Une directive accomplie un jour de Veille compte quand même.
    expect(
      dailyStreak({ from: d('2026-12-07'), asOf: d('2026-12-09'), completedDays: days('2026-12-07', '2026-12-08'), restDays: days('2026-12-07', '2026-12-08', '2026-12-09') }).current,
    ).toBe(2);
    const done = dailyStreak({ from: d('2026-12-07'), asOf: d('2026-12-08'), completedDays: days('2026-12-07', '2026-12-08'), restDays: days() });
    expect(done).toMatchObject({ current: 2, todayDone: true, lastMissed: null });
  });
});

describe('zone rouge', () => {
  const base = {
    date: d('2026-12-10'),
    profileStart: d('2026-12-01'),
    completedDays: days('2026-12-08'),
    restDays: days(),
    modes: [{ since: d('2026-12-01'), mode: 'hard' as const }],
  };

  it('mode dur : la veille manquée déclenche une seule directive supplémentaire', () => {
    expect(penaltyZone(base)).toEqual({ active: true, missedDay: '2026-12-09' });
  });

  it('rien en mode souple, en Veille, avant le profil, ni si la veille est accomplie', () => {
    expect(penaltyZone({ ...base, modes: [] }).active).toBe(false);
    expect(penaltyZone({ ...base, modes: [...base.modes, { since: d('2026-12-10'), mode: 'soft' }] }).active).toBe(false);
    expect(penaltyZone({ ...base, restDays: days('2026-12-09') }).active).toBe(false);
    expect(penaltyZone({ ...base, restDays: days('2026-12-10') }).active).toBe(false);
    expect(penaltyZone({ ...base, profileStart: d('2026-12-10') }).active).toBe(false);
    expect(penaltyZone({ ...base, completedDays: days('2026-12-09') })).toEqual({ active: false, missedDay: null });
  });
});

describe('régularité en semaines', () => {
  const planning = [{ since: d('2026-11-01'), weekdays: [1, 3, 5] }];

  it('trois séances par semaine comme prévu : régularité parfaite', () => {
    const r = weeklyRegularity({
      from: d('2026-11-30'),
      asOf: d('2026-12-13'),
      trainingDays: days('2026-11-30', '2026-12-02', '2026-12-04', '2026-12-08', '2026-12-09', '2026-12-12'),
      planning,
      restDays: days(),
    });
    expect(r.weeks.map((w) => w.status)).toEqual(['met', 'met']);
    expect(r).toMatchObject({ metStreak: 2, metWeeks: 2, countedWeeks: 2 });
  });

  it('semaine manquée, semaine en cours, Veille, sans planning', () => {
    const r = weeklyRegularity({
      from: d('2026-11-18'),
      asOf: d('2026-12-16'),
      trainingDays: days('2026-11-18', '2026-11-20', '2026-11-30', '2026-12-14', '2026-12-20'),
      planning,
      restDays: new Set(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13'].map(civil)),
    });
    expect(r.weeks.map((w) => [w.weekStart, w.planned, w.done, w.status])).toEqual([
      ['2026-11-16', 2, 2, 'met'], // créé un mercredi : lundi non compté
      ['2026-11-23', 3, 0, 'missed'],
      ['2026-11-30', 3, 1, 'missed'],
      ['2026-12-07', 0, 0, 'rest'],
      ['2026-12-14', 3, 1, 'inProgress'],
    ]);
    expect(r).toMatchObject({ metStreak: 0, metWeeks: 1, countedWeeks: 3 });
    const none = weeklyRegularity({ from: d('2026-12-14'), asOf: d('2026-12-16'), trainingDays: days(), planning: [], restDays: days() });
    expect(none.weeks[0]!.status).toBe('unplanned');
  });
});

describe('réglages datés', () => {
  it('la période la plus récente en vigueur', () => {
    const periods = [
      { since: d('2026-12-10'), mode: 'soft' as const },
      { since: d('2026-12-01'), mode: 'hard' as const },
    ];
    expect(periodOn(periods, d('2026-11-30'))).toBeUndefined();
    expect(modeOn(periods, d('2026-12-05'))).toBe('hard');
    expect(modeOn(periods, d('2026-12-12'))).toBe('soft');
    expect(modeOn([], d('2026-12-12'))).toBe('soft');
    expect(planningOn([], d('2026-12-12'))).toEqual([]);
    expect(planningOn([{ since: d('2026-12-01'), weekdays: [2, 4] }], d('2026-12-12'))).toEqual([2, 4]);
  });

  it('jours de Veille, période close ou en cours', () => {
    const r = restDaysFrom(
      [
        { from: d('2026-12-01'), to: d('2026-12-02') },
        { from: d('2026-12-19'), to: null },
        { from: d('2026-12-18'), to: d('2026-12-30') },
      ],
      d('2026-12-20'),
    );
    expect([...r].sort()).toEqual(['2026-12-01', '2026-12-02', '2026-12-18', '2026-12-19', '2026-12-20']);
  });
});

describe('records personnels', () => {
  const rules = { repsDivisor: 30, maxReps: 10 };

  it('indice pour les exercices chargés, répétitions au poids du corps, durée pour le gainage', () => {
    expect(primaryMetric(cfg.exercises['ex.bench.barbell']!)).toBe('index');
    expect(primaryMetric(cfg.exercises['ex.pullup']!)).toBe('reps');
    expect(primaryMetric(cfg.exercises['ex.pullup.assisted']!)).toBe('reps');
    expect(primaryMetric(cfg.exercises['ex.plank']!)).toBe('duration');
    expect(isIndexedLoadMode('machineStack')).toBe(true);
    expect(isIndexedLoadMode('assisted')).toBe(false);
  });

  it('record battu ou première mesure ; charge la plus lourde à part', () => {
    const r = computeRecords(
      [
        session('2026-12-04', [set(BENCH, 72.5, 5, { id: 'b2' }), set(BENCH, 75, 2, { id: 'b3' })]),
        session('2026-12-01', [
          set(BENCH, 70, 6, { id: 'b1' }),
          set(BENCH, 100, 12, { id: 'trop' }),
          set(BENCH, 40, 10, { kind: 'warmup' }),
          set('ex.pullup', null, 8, { id: 'p1' }),
          set('ex.plank', null, null, { id: 'g1', durationSec: 60 }),
          set('ex.plank', null, null, { durationSec: null }),
          set('ex.inconnu', 50, 5),
          set('ex.pullup', null, 0),
        ]),
        session('2026-12-04', [set('ex.pullup', null, 7), set('ex.plank', null, null, { id: 'g2', durationSec: 75 })]),
      ],
      cfg.exercises,
      rules,
    );
    expect(r.primary[BENCH]).toMatchObject({ setId: 'b2', metric: 'index' }); // 72,5 × 35/30 = 84,58 > 75 × 32/30 = 80
    expect(r.primary['ex.pullup']).toMatchObject({ setId: 'p1', value: { num: 8n, den: 1n } });
    expect(r.primary['ex.plank']).toMatchObject({ setId: 'g2' });
    expect(r.bestLoad[BENCH]).toMatchObject({ loadG: 100_000 });
    expect(r.bestLoad['ex.pullup']).toBeUndefined();
    const benchEvents = r.events.filter((e) => e.exerciseId === BENCH);
    expect(benchEvents.map((e) => [e.setId, e.previous === null])).toEqual([
      ['b1', true],
      ['b2', false],
    ]);
  });
});

describe('garde-fous', () => {
  const rules = cfg.loadCapRules;

  it('aucune charge suggérée au-delà de +5 % du dernier record, arrondie au pas', () => {
    expect(maxSuggestedLoad(kg(100), rules)).toBe(105_000);
    expect(maxSuggestedLoad(kg(72.5), rules)).toBe(76_000); // 76,125 → 76
    expect(capSuggestedLoad(kg(120), kg(100), rules)).toBe(105_000);
    expect(capSuggestedLoad(kg(90), kg(100), rules)).toBe(90_000);
    expect(maxSuggestedLoad(null, rules)).toBeNull();
    expect(maxSuggestedLoad(grams(0), rules)).toBeNull();
    expect(maxSuggestedLoad(grams(300), rules)).toBeNull();
    expect(capSuggestedLoad(kg(10), null, rules)).toBeNull();
  });

  it('48 h de récupération par groupe musculaire', () => {
    const s = session('2026-12-01', [set(BENCH, 70, 6), set(SQUAT, 100, 5, { kind: 'warmup' }), set('ex.inconnu', 10, 5)]);
    const last = lastTrainedByGroup([s, session('2026-11-20', [set(BENCH, 60, 6)])], cfg.exercises);
    expect([...last.keys()].sort()).toEqual(['chest', 'shoulders', 'triceps']);
    const trainedAt = last.get('chest')!;
    const after47h = recoveredGroups(utcMs(trainedAt + 47 * 3_600_000), last, 48);
    expect(after47h.has('chest')).toBe(false);
    expect(after47h.has('quads')).toBe(true);
    expect(recoveredGroups(utcMs(trainedAt + 48 * 3_600_000), last, 48).has('chest')).toBe(true);
  });

  it('jamais plus de six jours d’entraînement sur sept', () => {
    expect(validatePlanning([1, 3, 5], 6)).toBeNull();
    expect(validatePlanning([1, 2, 3, 4, 5, 6, 7], 6)).toBe('tooManyDays');
    expect(validatePlanning([1, 1], 6)).toBe('duplicateWeekday');
    expect(validatePlanning([0], 6)).toBe('invalidWeekday');
    expect(validatePlanning([1.5], 6)).toBe('invalidWeekday');
    expect(validatePlanning([8], 6)).toBe('invalidWeekday');
    const six = days('2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19');
    expect(trainingDaysBefore(d('2026-12-20'), six, 6)).toBe(6);
    expect(mustRestToday(d('2026-12-20'), six, 6)).toBe(true);
    expect(mustRestToday(d('2026-12-21'), six, 6)).toBe(false);
    expect(exerciseId('x')).toBe('x');
  });
});
