import { describe, expect, it } from 'vitest';
import {
  TIERS,
  axisStandings,
  civil,
  compare,
  divisionRanges,
  exerciseId,
  formatDecimal,
  frac,
  gameIndex,
  globalScore,
  grams,
  interpolate,
  kg,
  meanPoints,
  movementStanding,
  points,
  position,
  ratioCenti,
  scorePerformance,
  sessionId,
  sessionResults,
  setEligibility,
  setId,
  standardId,
  tierOf,
  type MovementMeasure,
  type MovementStanding,
  type StandardDefinition,
} from '@/lib/engine';
import { BENCH, DEADLIFT, OHP, SQUAT, cfg, session, set } from './helpers';

const bareme = cfg.bareme;
const benchStd = bareme.standards['bench.barbell']!;

/** Score d'une série unique, poids de corps donné. */
function score(standard: StandardDefinition, loadKg: number, reps: number, bodyweightKg: number) {
  return scorePerformance(
    { setId: setId('s'), sessionId: sessionId('x'), loadG: kg(loadKg), reps, bodyweightG: kg(bodyweightKg) },
    standard,
    bareme,
  );
}

describe('exemple chiffré du couché (profil fictif de 80 kg)', () => {
  it('70 kg × 6 : indice 84, ratio 1,05, 540 points', () => {
    const s = score(benchStd, 70, 6, 80);
    expect(formatDecimal(frac(s.gameIndexG.num, s.gameIndexG.den * 1000n), 2)).toBe('84');
    expect(formatDecimal(frac(s.ratioCenti.num, s.ratioCenti.den * 100n), 4)).toBe('1,05');
    expect(s.exactPoints).toEqual({ num: 540n, den: 1n });
    expect(s.points).toBe(540);
    expect(s.baremeVersion).toBe('v1');
  });

  it('70 kg × 7 : indice 86,33, ratio 1,0792, 557,5 arrondi à 558', () => {
    const s = score(benchStd, 70, 7, 80);
    expect(formatDecimal(frac(s.gameIndexG.num, s.gameIndexG.den * 1000n), 2)).toBe('86,33');
    expect(formatDecimal(frac(s.ratioCenti.num, s.ratioCenti.den * 100n), 4)).toBe('1,0792');
    expect(s.exactPoints).toEqual({ num: 1115n, den: 2n });
    expect(s.points).toBe(558);
    expect(s.segment).toMatchObject({ from: { tier: 'B' }, to: { tier: 'A' } });
  });
});

describe('seuils exacts de chaque rang, pour chaque mouvement', () => {
  // À 100 kg de poids de corps et une répétition, la charge en kg vaut le ratio × 100.
  for (const standard of Object.values(bareme.standards)) {
    it(`${standard.label} : chaque borne donne exactement les points de son palier`, () => {
      standard.anchors.forEach((anchor) => {
        const s = score(standard, anchor.bound, 1, 100);
        expect(s.points).toBe(anchor.points);
        if (anchor.tier !== 'CAP') expect(tierOf(s.points, bareme.rankThresholds)).toBe(anchor.tier);
        if (anchor.bound > 0) {
          // Un gramme sous la borne : on reste dans le palier inférieur.
          const below = scorePerformance(
            { setId: setId('s'), sessionId: sessionId('x'), loadG: grams(anchor.bound * 1000 - 1), reps: 1, bodyweightG: kg(100) },
            standard,
            bareme,
          );
          expect(compare(below.exactPoints, frac(BigInt(anchor.points)))).toBe(-1);
        }
      });
    });
  }

  it('les seuils de rang global', () => {
    expect(TIERS.map((t) => bareme.rankThresholds[t])).toEqual([0, 150, 300, 450, 600, 750, 875, 975]);
    expect(tierOf(149, bareme.rankThresholds)).toBe('E');
    expect(tierOf(150, bareme.rankThresholds)).toBe('D');
    expect(tierOf(974, bareme.rankThresholds)).toBe('SS');
    expect(tierOf(975, bareme.rankThresholds)).toBe('SSS');
    expect(tierOf(1000, bareme.rankThresholds)).toBe('SSS');
  });
});

describe('plafond, répétitions et valeurs invalides', () => {
  it('plafonne à 1 000 au-delà de la dernière borne', () => {
    const s = score(benchStd, 250, 1, 100);
    expect(s.segment).toBe('capped');
    expect(s.points).toBe(1000);
    expect(score(benchStd, 210, 1, 100).points).toBe(1000);
  });

  it('sous le premier seuil, une performance valide vaut E, pas zéro', () => {
    const s = score(benchStd, 20, 1, 100); // ratio 0,20 → 75
    expect(s.points).toBe(75);
    expect(position(s.points, bareme).tier).toBe('E');
    const tiny = scorePerformance(
      { setId: setId('s'), sessionId: sessionId('x'), loadG: grams(100), reps: 1, bodyweightG: kg(100) },
      benchStd,
      bareme,
    );
    expect(tiny.points).toBe(0);
    expect(position(tiny.points, bareme).tier).toBe('E');
  });

  it('1 répétition : la charge réelle ; 10 : charge × 40 / 30', () => {
    expect(gameIndex(kg(100), 1, 30)).toEqual({ num: 100_000n, den: 1n });
    expect(gameIndex(kg(90), 10, 30)).toEqual({ num: 120_000n, den: 1n });
    expect(ratioCenti(frac(84_000n), kg(80))).toEqual({ num: 105n, den: 1n });
  });

  const s = session('2026-12-01', []);

  it('11 répétitions, échauffement, charge nulle ou absente : hors calcul de rang', () => {
    const ex = cfg.exercises[BENCH];
    const check = (x: ReturnType<typeof set>, sess = s) => setEligibility(x, sess, ex, bareme);
    expect(check(set(BENCH, 70, 1)).eligible).toBe(true);
    expect(check(set(BENCH, 70, 10)).eligible).toBe(true);
    expect(check(set(BENCH, 70, 11))).toEqual({ eligible: false, reason: 'repsOutOfRange' });
    expect(check(set(BENCH, 70, 0))).toEqual({ eligible: false, reason: 'repsOutOfRange' });
    expect(check(set(BENCH, 70, 2.5))).toEqual({ eligible: false, reason: 'repsOutOfRange' });
    expect(check(set(BENCH, 70, null))).toEqual({ eligible: false, reason: 'missingReps' });
    expect(check(set(BENCH, null, 5))).toEqual({ eligible: false, reason: 'missingLoad' });
    expect(check(set(BENCH, 0, 5))).toEqual({ eligible: false, reason: 'invalidLoad' });
    expect(check({ ...set(BENCH, 0, 5), loadG: grams(Number.NaN) })).toEqual({ eligible: false, reason: 'invalidLoad' });
    expect(check(set(BENCH, 70, 5, { kind: 'warmup' }))).toEqual({ eligible: false, reason: 'warmup' });
  });

  it('mouvement sans barème, exercice inconnu ou barème absent : non classé', () => {
    const row = set('ex.row.barbell', 70, 5);
    expect(setEligibility(row, s, cfg.exercises['ex.row.barbell'], bareme)).toEqual({ eligible: false, reason: 'notRanked' });
    expect(setEligibility(row, s, undefined, bareme)).toEqual({ eligible: false, reason: 'notRanked' });
    const orphan = { ...cfg.exercises[BENCH]!, standardId: standardId('inconnu') };
    expect(setEligibility(set(BENCH, 70, 5), s, orphan, bareme)).toEqual({ eligible: false, reason: 'notRanked' });
  });

  it('poids de corps absent, nul ou invalide : « Poids à renseigner »', () => {
    const ex = cfg.exercises[BENCH];
    for (const bw of [null, 0, 80.5]) {
      const sess = { ...s, bodyweightG: bw === null ? null : grams(bw) };
      const result = setEligibility(set(BENCH, 70, 5), sess, ex, bareme);
      expect(result).toMatchObject({ eligible: false, reason: 'bodyweightMissing' });
    }
  });
});

describe('divisions III → II → I', () => {
  it('largeurs aussi égales que possible', () => {
    expect(divisionRanges('E', bareme).map((r) => [r.division, r.from, r.to])).toEqual([
      ['III', 0, 49],
      ['II', 50, 99],
      ['I', 100, 149],
    ]);
    expect(divisionRanges('S', bareme).map((r) => [r.from, r.to])).toEqual([
      [750, 791],
      [792, 833],
      [834, 874],
    ]);
    expect(divisionRanges('SS', bareme).map((r) => [r.from, r.to])).toEqual([
      [875, 908],
      [909, 941],
      [942, 974],
    ]);
    expect(divisionRanges('SSS', bareme)).toEqual([]);
  });

  it('points jusqu’à la division suivante', () => {
    expect(position(points(540), bareme)).toEqual({
      tier: 'B',
      division: 'II',
      range: { from: 500, to: 549 },
      pointsToNext: 10,
      next: { tier: 'B', division: 'I' },
    });
    expect(position(points(599), bareme)).toMatchObject({ division: 'I', pointsToNext: 1, next: { tier: 'A', division: 'III' } });
    expect(position(points(974), bareme)).toMatchObject({ tier: 'SS', pointsToNext: 1, next: { tier: 'SSS', division: null } });
    expect(position(points(1000), bareme)).toEqual({
      tier: 'SSS',
      division: null,
      range: { from: 975, to: 1000 },
      pointsToNext: null,
      next: null,
    });
  });
});

describe('meilleure série par séance et fenêtre des trois séances', () => {
  it('garde la meilleure valeur par mouvement et par séance, la première à égalité', () => {
    const sess = session('2026-12-01', [
      set(BENCH, 70, 6, { id: 'a' }),
      set(BENCH, 70, 6, { id: 'b' }),
      set(BENCH, 72.5, 6, { id: 'c' }),
      set(BENCH, 60, 6, { id: 'd' }),
      set('ex.row.barbell', 80, 5),
      set(SQUAT, 100, 12),
    ]);
    const results = sessionResults(sess, cfg.exercises, bareme);
    expect(results.bests.get(standardId('bench.barbell'))!.setId).toBe('c');
    expect(results.bests.has(standardId('squat.back'))).toBe(false);
    expect(results.bodyweightMissing.size).toBe(0);
  });

  it('signale les mouvements classés qui attendent un poids de corps', () => {
    const sess = session('2026-12-01', [set(BENCH, 70, 6), set(SQUAT, 100, 5)], { bodyweightKg: null });
    const results = sessionResults(sess, cfg.exercises, bareme);
    expect(results.bests.size).toBe(0);
    expect([...results.bodyweightMissing].sort()).toEqual(['bench.barbell', 'squat.back']);
  });

  const measure = (date: string, pts: number): MovementMeasure => {
    const best = scorePerformance(
      { setId: setId(`set-${date}`), sessionId: sessionId(`s-${date}`), loadG: kg(pts / 10), reps: 1, bodyweightG: kg(100) },
      benchStd,
      bareme,
    );
    return { sessionId: sessionId(`s-${date}`), civilDate: civil(date), points: best.points, best };
  };

  it('le record sort de la fenêtre au bout de trois séances, le record de carrière reste', () => {
    const id = standardId('bench.barbell');
    const list = [measure('2026-12-01', 1000), measure('2026-12-03', 600), measure('2026-12-05', 700)];
    let st = movementStanding(id, list, [], 3);
    expect(st.current).toMatchObject({ status: 'evaluated', value: { civilDate: '2026-12-01' } });
    st = movementStanding(id, [...list, measure('2026-12-08', 650)], [], 3);
    expect(st.current).toMatchObject({ status: 'evaluated', value: { civilDate: '2026-12-05' } });
    expect(st.careerBest!.civilDate).toBe('2026-12-01');
    expect(st.lastMeasuredOn).toBe('2026-12-08');
    expect(st.window.map((m) => m.civilDate)).toEqual(['2026-12-08', '2026-12-05', '2026-12-03']);
  });

  it('à égalité : la plus récente dans la fenêtre, la plus ancienne pour le record', () => {
    const id = standardId('bench.barbell');
    const st = movementStanding(id, [measure('2026-12-01', 600), measure('2026-12-03', 600)], [], 3);
    expect(st.current).toMatchObject({ value: { civilDate: '2026-12-03' } });
    expect(st.careerBest!.civilDate).toBe('2026-12-01');
  });

  it('pas de mesure : « Non évalué » ou « Poids à renseigner », jamais zéro', () => {
    const id = standardId('bench.barbell');
    expect(movementStanding(id, [], [], 3).current).toEqual({ status: 'notEvaluated' });
    expect(movementStanding(id, [], [sessionId('s1')], 3).current).toEqual({ status: 'bodyweightMissing' });
  });
});

describe('axes et score global', () => {
  const standing = (id: string, pts: number | 'none' | 'bw'): MovementStanding => {
    const sid = standardId(id);
    if (pts === 'none') return movementStanding(sid, [], [], 3);
    if (pts === 'bw') return movementStanding(sid, [], [sessionId('x')], 3);
    const best = scorePerformance(
      { setId: setId('x'), sessionId: sessionId('x'), loadG: kg(1), reps: 1, bodyweightG: kg(100) },
      benchStd,
      bareme,
    );
    return movementStanding(sid, [{ sessionId: sessionId('x'), civilDate: civil('2026-12-01'), points: points(pts), best: { ...best, points: points(pts), exactPoints: frac(BigInt(pts)) } }], [], 3);
  };
  const movements = (b: number | 'none' | 'bw', o: number | 'none' | 'bw', s: number | 'none' | 'bw', dl: number | 'none' | 'bw') => ({
    'bench.barbell': standing('bench.barbell', b),
    'ohp.standing': standing('ohp.standing', o),
    'squat.back': standing('squat.back', s),
    'deadlift.conventional': standing('deadlift.conventional', dl),
  });

  it('poussée = meilleur du couché et du militaire (égalité → couché)', () => {
    expect(axisStandings(bareme, movements(500, 620, 'none', 'none'))[0]!.value).toEqual({
      status: 'evaluated',
      value: { points: 620, drivenBy: 'ohp.standing' },
    });
    expect(axisStandings(bareme, movements(500, 400, 'none', 'none'))[0]!.value).toMatchObject({ value: { drivenBy: 'bench.barbell' } });
    expect(axisStandings(bareme, movements(500, 500, 'none', 'none'))[0]!.value).toMatchObject({ value: { drivenBy: 'bench.barbell' } });
    expect(axisStandings(bareme, movements('none', 500, 'none', 'none'))[0]!.value).toMatchObject({ value: { drivenBy: 'ohp.standing' } });
  });

  it('trois axes : moyenne arrondie, demi vers le haut', () => {
    const g = globalScore(axisStandings(bareme, movements(540, 'none', 558, 601)));
    expect(g).toMatchObject({ status: 'complete', points: 566 });
    expect(meanPoints([540, 559])).toBe(550); // 549,5 → 550
  });

  it('un ou deux axes : moyenne « provisoire », un axe absent ne vaut jamais zéro', () => {
    const g = globalScore(axisStandings(bareme, movements(540, 'none', 559, 'none')));
    expect(g).toMatchObject({ status: 'provisional', covered: 2, total: 3, points: 550 });
    expect(globalScore(axisStandings(bareme, movements(540, 'none', 'none', 'none')))).toMatchObject({
      status: 'provisional',
      covered: 1,
      points: 540,
    });
  });

  it('aucun axe : « En attente de mesures »', () => {
    const axes = axisStandings(bareme, movements('none', 'bw', 'bw', 'none'));
    expect(globalScore(axes).status).toBe('awaiting');
    expect(axes.map((a) => a.value.status)).toEqual(['bodyweightMissing', 'bodyweightMissing', 'notEvaluated']);
  });

  it('interpolation : segment par segment', () => {
    const r = interpolate(frac(105n), benchStd.anchors);
    expect(r.exact).toEqual({ num: 540n, den: 1n });
    expect(exerciseId(OHP)).toBe(OHP);
    expect([BENCH, SQUAT, DEADLIFT].length).toBe(3);
  });
});
