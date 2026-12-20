import { describe, expect, it } from 'vitest';
import {
  computeScoreState,
  computeStats,
  recoveryViolations,
  statCON,
  statEND,
  statFOR,
  statVIT,
  statVOL,
  statsByWeakness,
  weeklyRegularity,
  type StatInput,
} from '@/lib/engine';
import { BENCH, SQUAT, cfg, d, scoreInput, session, set } from './helpers';

const rules = cfg.statRules;

function input(sessions: StatInput['sessions'], asOf: string, extra: Partial<StatInput> = {}): StatInput {
  const state = computeScoreState(scoreInput(sessions, asOf), cfg.bareme, cfg.rustRules);
  return {
    asOf: d(asOf),
    sessions,
    exercises: cfg.exercises,
    movements: state.movements,
    regularityWeeks: [],
    streakDays: 0,
    ...extra,
  };
}

describe('statistiques : un portrait, pas une note', () => {
  it('profil vide : rien n’est mesuré, sauf la série à zéro', () => {
    expect(computeStats(input([], '2026-12-20'), rules)).toEqual({ FOR: null, END: null, VIT: null, CON: null, VOL: 0 });
  });

  it('FOR : moyenne des mouvements classés / 10, sans percentile', () => {
    const s = [session('2026-12-01', [set(BENCH, 70, 6), set(SQUAT, 100, 5)])];
    // couché 540 ; squat 100 × 35/30 / 80 = 1,4583 → 450 + 150 × (145,83 − 120)/30 = 579
    expect(statFOR(input(s, '2026-12-01').movements)).toBe(56);
  });

  it('END : répétitions de travail par semaine, hors cardio et échauffements', () => {
    const s = [
      session('2026-12-10', [
        set(BENCH, 70, 10),
        set(BENCH, 70, 10),
        set(BENCH, 40, 10, { kind: 'warmup' }),
        set('ex.cardio.bike', null, 30),
        set('ex.inconnu', 10, 50),
        set(SQUAT, 100, null),
      ]),
      session('2026-10-01', [set(BENCH, 70, 100)]),
    ];
    // 20 reps en 28 jours → 5 / semaine → 5/300.
    expect(statEND(input(s, '2026-12-20'), rules)).toBe(2);
    expect(statEND(input([session('2026-12-10', [], { status: 'inProgress' })], '2026-12-20'), rules)).toBeNull();
  });

  it('VIT : densité et cardio pondérés', () => {
    const dense = session(
      '2026-12-10',
      Array.from({ length: 18 }, () => set(BENCH, 60, 8)),
      { durationMin: 60 },
    );
    const cardio = session('2026-12-11', [set('ex.cardio.run', null, null, { durationSec: 360 * 60 }), set('ex.inconnu', 1, 1), set(BENCH, 50, 5, { kind: 'warmup' }), set('ex.cardio.bike', null, null)], { durationMin: 360 });
    const noEnd = session('2026-12-12', [set(BENCH, 60, 8)], { durationMin: null });
    // densité 18/h → 1 ; cardio 360 min en 4 semaines = 90 / semaine → 1.
    expect(statVIT(input([dense, cardio, noEnd], '2026-12-20'), rules)).toBe(100);
    expect(statVIT(input([cardio], '2026-12-20'), rules)).toBe(33);
    expect(statVIT(input([session('2026-01-01', [set(BENCH, 60, 8)])], '2026-12-20'), rules)).toBe(0);
    expect(statVIT(input([], '2026-12-20'), rules)).toBeNull();
  });

  it('CON : semaines respectées et récupération respectée', () => {
    const planning = [{ since: d('2026-11-01'), weekdays: [1, 3, 5] }];
    const sessions = [
      session('2026-11-30', [set(BENCH, 70, 5)]),
      session('2026-12-01', [set(BENCH, 70, 5)]), // pectoraux 24 h après : non respecté
      session('2026-12-04', [set(SQUAT, 100, 5)]),
      session('2026-12-04', [set('ex.inconnu', 1, 1), set(BENCH, 40, 5, { kind: 'warmup' })], { status: 'inProgress' }),
    ];
    // Échauffements et exercices inconnus n'entrent pas dans la règle des 48 h.
    const extra = session('2026-12-05', [set('ex.inconnu', 1, 1), set(SQUAT, 40, 5, { kind: 'warmup' })]);
    expect(recoveryViolations([...sessions, extra], cfg.exercises, 48).has(extra.id)).toBe(false);
    const regularity = weeklyRegularity({
      from: d('2026-11-30'),
      asOf: d('2026-12-14'), // le dimanche 13, la semaine est encore en cours
      trainingDays: new Set(['2026-11-30', '2026-12-01', '2026-12-04'].map(d)),
      planning,
      restDays: new Set(),
    });
    expect([...recoveryViolations(sessions, cfg.exercises, 48)]).toEqual([sessions[1]!.id]);
    // régularité 1/2 (poids 3), récupération 2/3 (poids 1) → (1,5 + 0,667) / 4 = 54 %.
    expect(regularity.weeks.map((w) => w.status)).toEqual(['met', 'missed', 'inProgress']);
    expect(statCON(input(sessions, '2026-12-14', { regularityWeeks: regularity.weeks }), rules)).toBe(54);
    expect(statCON(input([], '2026-12-14', { regularityWeeks: regularity.weeks }), rules)).toBe(50);
    expect(statCON(input(sessions, '2026-12-14'), rules)).toBe(67);
    expect(statCON(input([], '2026-12-13'), rules)).toBeNull();
  });

  it('VOL : la série rapportée à la cible, plafonnée à 100', () => {
    expect(statVOL(15, rules)).toBe(50);
    expect(statVOL(90, rules)).toBe(100);
  });

  it('la plus faible d’abord, non mesurée en tête, égalités par l’ordre de config', () => {
    expect(statsByWeakness({ FOR: 40, END: 20, VIT: null, CON: 20, VOL: 90 }, cfg.questRules.statTieOrder)).toEqual([
      'VIT',
      'CON',
      'END',
      'FOR',
      'VOL',
    ]);
  });
});
