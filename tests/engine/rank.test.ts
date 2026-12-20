import { describe, expect, it } from 'vitest';
import {
  applyRust,
  civil,
  compareSessions,
  computeScoreState,
  formatProgressNote,
  points,
  replayScores,
  rustFloor,
  sessionId,
  sessionRecap,
  type ProgressNote,
  type RankEvent,
  type SessionFacts,
} from '@/lib/engine';
import { BENCH, DEADLIFT, OHP, SQUAT, cfg, hard, scoreInput, session, set } from './helpers';

const { bareme, rustRules } = cfg;
const state = (sessions: readonly SessionFacts[], asOf: string, options?: Parameters<typeof scoreInput>[2]) =>
  computeScoreState(scoreInput(sessions, asOf, options), bareme, rustRules);
const types = (events: readonly RankEvent[]) => events.map((e) => e.type);

/** À 100 kg et 1 répétition, la charge vaut le ratio : couché 90 → 450, 115 → 600 ; squat 120/150 ; soulevé 145/180. */
const at100 = (date: string, bench: number | null, squat: number | null, deadlift: number | null, extra: Partial<Parameters<typeof session>[2]> = {}) =>
  session(
    date,
    [
      ...(bench === null ? [] : [set(BENCH, bench, 1)]),
      ...(squat === null ? [] : [set(SQUAT, squat, 1)]),
      ...(deadlift === null ? [] : [set(DEADLIFT, deadlift, 1)]),
    ],
    { bodyweightKg: 100, ...extra },
  );
const B = (date: string, extra = {}) => at100(date, 90, 120, 145, extra);
const A = (date: string, extra = {}) => at100(date, 115, 150, 180, extra);

describe('profil vide et données manquantes', () => {
  it('aucune séance : en attente, ni score, ni insigne, ni instantané', () => {
    const r = replayScores(scoreInput([], '2026-12-20'), bareme, rustRules);
    expect(r.state.global.status).toBe('awaiting');
    expect(r.state.currentPoints).toBeNull();
    expect(r.state.position).toBeNull();
    expect(r.state.rank).toEqual({ seal: null, trial: null });
    expect(r.snapshots).toEqual([]);
    expect(Object.values(r.state.movements).every((m) => m.current.status === 'notEvaluated')).toBe(true);
  });

  it('sans poids de corps : « Poids à renseigner », la séance reste au journal', () => {
    const s = state([session('2026-12-01', [set(BENCH, 70, 6)], { bodyweightKg: null })], '2026-12-02');
    expect(s.movements['bench.barbell']!.current.status).toBe('bodyweightMissing');
    expect(s.movements['bench.barbell']!.sessionsMissingBodyweight).toHaveLength(1);
    expect(s.axes[0]!.value.status).toBe('bodyweightMissing');
    expect(s.global.status).toBe('awaiting');
  });

  it('une séance en cours n’entre pas dans le rang ; une séance future non plus', () => {
    const s = state([B('2026-12-01', { status: 'inProgress' }), B('2026-12-30')], '2026-12-20');
    expect(s.global.status).toBe('awaiting');
  });

  it('un ou deux axes : provisoire, pas d’épreuve', () => {
    const s = state([at100('2026-12-01', 90, 120, null)], '2026-12-01');
    expect(s.global).toMatchObject({ status: 'provisional', covered: 2, points: 450 });
    expect(s.rank.trial).toBeNull();
    expect(s.events).toEqual([]);
  });
});

describe('épreuve de confirmation', () => {
  it('confirmée par une autre séance, un autre jour ; pas le même jour', () => {
    const sameDay = state([B('2026-12-01'), at100('2026-12-01', 90, null, null, { startHourUtc: 19 })], '2026-12-01');
    expect(sameDay.rank.seal).toBeNull();
    expect(sameDay.rank.trial).toMatchObject({ target: 'B', openedOn: '2026-12-01' });
    expect(sameDay.currentPoints).toBe(450);
    expect(sameDay.position!.tier).toBe('B');

    const s = state([B('2026-12-01'), at100('2026-12-03', 90, null, null)], '2026-12-03');
    expect(s.rank.trial).toBeNull();
    expect(s.rank.seal).toMatchObject({ tier: 'B', confirmedOn: '2026-12-03' });
    const granted = s.events.find((e) => e.type === 'sealGranted')!;
    expect(granted).toMatchObject({ firstTry: true, partial: false, tiersCrossed: ['E', 'D', 'C', 'B'] });
    expect(types(s.events)).toEqual(['trialOpened', 'sealGranted']);
  });

  it('poussée : la meilleure des deux performances de la séance est substituée', () => {
    const both = (date: string, bench: number, ohp: number) =>
      session(date, [set(BENCH, bench, 1), set(OHP, ohp, 1)], { bodyweightKg: 100 });
    // Militaire 40 → 300, plus faible que le couché 90 → 450 : le couché confirme.
    expect(state([B('2026-12-01'), both('2026-12-02', 90, 40)], '2026-12-02').rank.seal!.tier).toBe('B');
    // Militaire 55 → 450 plus fort que le couché 65 → 300 : le militaire confirme.
    expect(state([B('2026-12-01'), both('2026-12-02', 65, 55)], '2026-12-02').rank.seal!.tier).toBe('B');
  });

  it('une séance sans axe déclencheur ne tente rien', () => {
    const s = state([at100('2026-12-01', 90, 120, null), at100('2026-12-02', null, null, 145), at100('2026-12-04', null, null, null)], '2026-12-04');
    // L'épreuve s'ouvre à la séance du soulevé ; seul cet axe a monté.
    expect(s.rank.trial).toMatchObject({ target: 'B', triggeringAxes: ['hinge'] });
    const later = state(
      [at100('2026-12-01', 90, 120, null), at100('2026-12-02', null, null, 145), at100('2026-12-04', 90, null, null)],
      '2026-12-04',
    );
    expect(later.rank.seal).toBeNull();
    expect(later.rank.trial!.failedAttempts).toBe(0);
  });

  it('échec sans lettre gagnée, puis réussite : pas « du premier coup »', () => {
    const sessions = [
      B('2026-12-01'),
      at100('2026-12-02', 90, null, null), // sceau B
      A('2026-12-03'), // épreuve A
      at100('2026-12-04', 100, null, null), // (510 + 600 + 600) / 3 = 570 : échec, B déjà acquis
      at100('2026-12-06', null, 150, null), // (600 + 600 + 600) / 3 : réussite
    ];
    const s = state(sessions, '2026-12-06');
    expect(s.rank.seal).toMatchObject({ tier: 'A', confirmedOn: '2026-12-06' });
    const attempt = s.events.find((e) => e.type === 'trialAttempt')!;
    expect(attempt).toMatchObject({ substitutedGlobal: 570, threshold: 600 });
    expect(s.events.filter((e) => e.type === 'sealGranted').at(-1)).toMatchObject({ firstTry: false, tiersCrossed: ['A'] });
  });

  it('confirmation partielle : la lettre atteinte est scellée, l’épreuve reste ouverte', () => {
    const sessions = [A('2026-12-01'), at100('2026-12-02', 80, null, null)]; // (390 + 600 + 600) / 3 = 530
    const s = state(sessions, '2026-12-02');
    expect(s.rank.seal).toMatchObject({ tier: 'B' });
    expect(s.rank.trial).toMatchObject({ target: 'A', failedAttempts: 1 });
    expect(s.events.find((e) => e.type === 'sealGranted')).toMatchObject({ partial: true, firstTry: false });
  });

  it('saut de plusieurs rangs le même jour : cible relevée, confirmée en une seule fois', () => {
    const s = state([B('2026-12-01'), A('2026-12-01', { startHourUtc: 19 }), at100('2026-12-02', 115, null, null)], '2026-12-02');
    expect(types(s.events)).toEqual(['trialOpened', 'trialRetargeted', 'sealGranted']);
    expect(s.events[1]).toMatchObject({ from: 'B', to: 'A', cause: 'score' });
    expect(s.rank.seal!.tier).toBe('A');
    expect(s.events[2]).toMatchObject({ tiersCrossed: ['E', 'D', 'C', 'B', 'A'], firstTry: true });
  });

  it('la séance qui confirme peut ouvrir l’épreuve suivante', () => {
    const s = state([B('2026-12-01'), A('2026-12-02')], '2026-12-02');
    expect(s.rank.seal!.tier).toBe('B');
    expect(s.rank.trial).toMatchObject({ target: 'A', openedOn: '2026-12-02' });
  });

  it('score retombé sous la cible : cible abaissée, puis fermeture si l’insigne est atteint', () => {
    const drop = (date: string, h: number) => B(date, { startHourUtc: h });
    const lowered = state([A('2026-12-01'), drop('2026-12-01', 18), drop('2026-12-01', 19), drop('2026-12-01', 20)], '2026-12-01');
    expect(lowered.rank.trial).toMatchObject({ target: 'B', threshold: 450 });
    expect(lowered.events.at(-1)).toMatchObject({ type: 'trialRetargeted', from: 'A', to: 'B', cause: 'score' });

    const closed = state(
      [B('2026-12-01'), B('2026-12-02'), A('2026-12-03'), drop('2026-12-03', 18), drop('2026-12-03', 19), drop('2026-12-03', 20)],
      '2026-12-03',
    );
    expect(closed.rank.trial).toBeNull();
    expect(closed.rank.seal!.tier).toBe('B');
    expect(closed.events.at(-1)).toMatchObject({ type: 'trialClosed', cause: 'score' });
  });
});

describe('fenêtre des trois séances et correction rétroactive', () => {
  it('remplacement d’un record dans la fenêtre ; record de carrière, date et dernière mesure à part', () => {
    const benchOnly = (date: string, kg: number) => session(date, [set(BENCH, kg, 1)], { bodyweightKg: 100 });
    const s = state([benchOnly('2026-12-01', 115), benchOnly('2026-12-03', 100), benchOnly('2026-12-05', 105), benchOnly('2026-12-08', 102)], '2026-12-08');
    const m = s.movements['bench.barbell']!;
    expect(m.current).toMatchObject({ status: 'evaluated', value: { civilDate: '2026-12-05', points: 540 } });
    expect(m.careerBest).toMatchObject({ civilDate: '2026-12-01', points: 600 });
    expect(m.lastMeasuredOn).toBe('2026-12-08');
  });

  it('une pause seule ne fait perdre aucun point (mode souple)', () => {
    const s = state([B('2026-01-05'), B('2026-01-07')], '2026-12-20');
    expect(s.currentPoints).toBe(450);
    expect(s.rust).toBeNull();
  });

  it('corriger une série rejoue tout : records, épreuves et insigne', () => {
    const typo = [A('2026-12-01'), A('2026-12-02')];
    expect(state(typo, '2026-12-02').rank.seal!.tier).toBe('A');
    const fixed = [A('2026-12-01'), at100('2026-12-02', 90, 120, 145)];
    fixed[0] = { ...fixed[0]!, sets: fixed[0]!.sets.map((x) => (x.exerciseId === BENCH ? { ...x, loadG: 11_500 as never } : x)) };
    const s = state(fixed, '2026-12-02');
    expect(s.rank.seal?.tier).not.toBe('A');
    expect(s.movements['bench.barbell']!.careerBest!.points).toBe(450);
  });
});

describe('rouille (pénalités dures)', () => {
  it('1 % par jour au-delà de 7 jours, jamais plus d’un rang, ni insigne ni record touchés', () => {
    const sessions = [B('2026-12-01'), B('2026-12-02'), A('2026-12-03')];
    const day10 = state(sessions, '2026-12-10', { modes: hard() });
    expect(day10.rust).toMatchObject({ daysBeyondGrace: 0, percentOff: 0, displayedPoints: 600 });
    expect(day10.rank.trial).toMatchObject({ target: 'A' });

    const day11 = state(sessions, '2026-12-11', { modes: hard() });
    expect(day11.rust).toMatchObject({ daysBeyondGrace: 1, percentOff: 1, displayedPoints: 594, floor: 450 });
    expect(day11.rank.trial).toBeNull();
    expect(day11.events.at(-1)).toMatchObject({ type: 'trialClosed', cause: 'rust' });

    const later = state(sessions, '2027-06-30', { modes: hard() });
    expect(later.rust).toMatchObject({ percentOff: 100, displayedPoints: 450 });
    expect(later.rank.seal!.tier).toBe('B');
    expect(later.movements['bench.barbell']!.careerBest!.points).toBe(600);
  });

  it('la rouille abaisse la cible si elle reste au-dessus de l’insigne', () => {
    const s = state([A('2026-12-01')], '2026-12-09', { modes: hard() });
    expect(s.events.at(-1)).toMatchObject({ type: 'trialRetargeted', from: 'A', to: 'B', cause: 'rust' });
  });

  it('disparaît dès la séance suivante ; l’épreuve se rouvre sur tous les axes', () => {
    const sessions = [B('2026-12-01'), B('2026-12-02'), A('2026-12-03'), at100('2026-12-20', 100, null, null)];
    const s = state(sessions, '2026-12-20', { modes: hard() });
    expect(s.currentPoints).toBe(600);
    expect(s.rust).toMatchObject({ percentOff: 0 });
    expect(s.rank.trial).toMatchObject({ target: 'A', triggeringAxes: ['push', 'squat', 'hinge'] });
  });

  it('la Veille gèle la rouille ; le mode souple n’en a pas', () => {
    const sessions = [A('2026-12-01')];
    const rest = Array.from({ length: 20 }, (_, i) => `2026-12-${String(i + 2).padStart(2, '0')}`);
    const frozen = state(sessions, '2026-12-21', { modes: hard(), restDays: rest });
    expect(frozen.rust).toMatchObject({ percentOff: 0, displayedPoints: 600 });
    const soft = state(sessions, '2026-12-21', { modes: [{ since: civil('2026-01-01'), mode: 'soft' }] });
    expect(soft.rust).toBeNull();
    const switched = state(sessions, '2026-12-21', {
      modes: [...hard(), { since: civil('2026-12-15'), mode: 'soft' }],
    });
    expect(switched.rust).toBeNull();
    expect(switched.currentPoints).toBe(600);
  });

  it('plancher : seuil de la lettre inférieure, 0 pour E', () => {
    expect(rustFloor(points(620), bareme.rankThresholds)).toBe(450);
    expect(rustFloor(points(120), bareme.rankThresholds)).toBe(0);
    expect(applyRust(points(120), 40, rustRules, bareme.rankThresholds)).toMatchObject({ percentOff: 33, displayedPoints: 80 });
  });
});

describe('instantanés quotidiens', () => {
  it('un par jour, du premier jour de séance à la date demandée', () => {
    const r = replayScores(scoreInput([at100('2026-12-01', 90, null, null), B('2026-12-03')], '2026-12-04'), bareme, rustRules);
    expect(r.snapshots.map((x) => x.civilDate)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']);
    expect(r.snapshots[0]).toMatchObject({ globalStatus: 'provisional', rawPoints: 450, tier: 'B', sealTier: null, trialTarget: null });
    expect(r.snapshots[0]!.components).toEqual({ push: 450, squat: null, hinge: null });
    expect(r.snapshots[2]).toMatchObject({ globalStatus: 'complete', trialTarget: 'B', baremeVersion: 'v1' });
    expect(r.snapshots[3]!.movements['ohp.standing']).toBeNull();
  });

  it('une journée sans mouvement classé reste « en attente »', () => {
    const r = replayScores(scoreInput([session('2026-12-01', [set('ex.row.barbell', 60, 8)])], '2026-12-01'), bareme, rustRules);
    expect(r.snapshots[0]).toMatchObject({ globalStatus: 'awaiting', rawPoints: null, currentPoints: null, tier: null });
  });

  it('l’ordre de rejeu est stable', () => {
    const a = at100('2026-12-01', 90, null, null, { id: 'a' });
    const b = at100('2026-12-01', 90, null, null, { id: 'b' });
    const later = at100('2026-12-01', 90, null, null, { id: 'c', startHourUtc: 20 });
    expect(compareSessions(a, b)).toBe(-1);
    expect(compareSessions(b, a)).toBe(1);
    expect(compareSessions(a, a)).toBe(0);
    expect(compareSessions(later, a)).toBeGreaterThan(0);
    expect(compareSessions(at100('2026-11-30', 90, null, null), a)).toBe(-1);
    expect(compareSessions(a, at100('2026-11-30', 90, null, null))).toBe(1);
  });
});

describe('bilan de fin de séance', () => {
  const s1 = session('2026-12-01', [set(BENCH, 70, 6)], { id: 's1' });
  const s2 = session('2026-12-04', [set(BENCH, 70, 7)], { id: 's2' });

  it('« Une répétition de plus à 70 kg · +18 pts au couché »', () => {
    const recap = sessionRecap(scoreInput([s1, s2], '2026-12-04'), sessionId('s2'), bareme, rustRules);
    expect(recap.notes).toHaveLength(1);
    const note = recap.notes[0]!;
    expect(note).toMatchObject({ kind: 'moreReps', extraReps: 1, scoreDelta: 18, performanceDelta: 18, points: 558 });
    expect(formatProgressNote(note, cfg.recapTexts, 'kg')).toBe('Une répétition de plus à 70 kg · +18 pts au couché');
    expect(recap.globalDelta).toBe(18);
  });

  it('première mesure, charge en plus, même performance, autre, baisse', () => {
    const texts = cfg.recapTexts;
    const first = sessionRecap(scoreInput([s1], '2026-12-01'), sessionId('s1'), bareme, rustRules);
    expect(formatProgressNote(first.notes[0]!, texts, 'kg')).toBe('Première mesure · 540 pts au couché');
    expect(first.globalDelta).toBeNull();

    const recapOf = (sets: Parameters<typeof session>[1]) => {
      const next = session('2026-12-04', sets, { id: 'n' });
      return sessionRecap(scoreInput([s1, next], '2026-12-04'), sessionId('n'), bareme, rustRules).notes[0]!;
    };
    const moreLoad = recapOf([set(BENCH, 72.5, 6)]);
    expect(moreLoad.kind).toBe('moreLoad');
    expect(formatProgressNote(moreLoad, texts, 'kg')).toMatch(/^2,5 kg de plus, 6 rép\. · \+\d+ pts au couché$/);
    const same = recapOf([set(BENCH, 70, 6)]);
    expect(formatProgressNote(same, texts, 'kg')).toBe('Même performance : 70 kg × 6 · score inchangé au couché');
    const lower = recapOf([set(BENCH, 60, 8)]) as Extract<ProgressNote, { kind: 'other' }>;
    expect(lower.kind).toBe('other');
    expect(lower.scoreDelta).toBe(0); // la fenêtre garde 540
    expect(lower.performanceDelta).toBeLessThan(0);
    const many = recapOf([set(BENCH, 70, 9)]);
    expect(formatProgressNote(many, texts, 'kg')).toMatch(/^3 répétitions de plus à 70 kg/);
    expect(formatProgressNote({ ...lower, scoreDelta: -12 }, texts, 'kg')).toBe('60 kg × 8 · −12 pts au couché');
    expect(formatProgressNote({ ...lower, standardId: 'inconnu' as never, scoreDelta: 0 }, texts, 'kg')).toContain('score inchangé inconnu');
  });

  it('nouveaux événements, aperçu d’une séance en cours, séance inconnue', () => {
    const recap = sessionRecap(
      scoreInput([B('2026-12-01', { id: 'b1' }), at100('2026-12-03', 90, null, null, { id: 'b2', status: 'inProgress' })], '2026-12-03'),
      sessionId('b2'),
      bareme,
      rustRules,
    );
    expect(types(recap.newEvents)).toEqual(['sealGranted']);
    expect(() => sessionRecap(scoreInput([], '2026-12-03'), sessionId('absente'), bareme, rustRules)).toThrow('Séance inconnue');
    expect(OHP).toBeDefined();
  });
});
