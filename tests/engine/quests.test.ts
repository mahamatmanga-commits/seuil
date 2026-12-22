import { describe, expect, it } from 'vitest';
import {
  addDays,
  civil,
  classifyDay,
  completeQuest,
  dailyCandidates,
  dayFacts,
  exerciseId,
  generateDailyPlan,
  generateWeeklyQuests,
  hash32,
  isCompleted,
  kg,
  lastTrainedByGroup,
  mainCompletedDays,
  pickOldest,
  questProgress,
  recoveredGroups,
  replaceDailyQuest,
  sourceOf,
  totalMinutes,
  totalXp,
  utcMs,
  xpAwardsFrom,
  type DailyContext,
  type DailyTemplate,
  type Equipment,
  type ExerciseDef,
  type GeneratedQuest,
  type ProgressFacts,
  type QuestCatalog,
  type QuestCondition,
  type SessionFacts,
  type StatBlock,
  type WeeklyContext,
} from '@/lib/engine';
import { BENCH, DEADLIFT, OHP, PROFILE, SQUAT, TZ, cfg, d, session, set } from './helpers';

const catalog = cfg.questCatalog;
const rules = cfg.questRules;
const UNMEASURED: StatBlock = { FOR: null, END: null, VIT: null, CON: null, VOL: null };
const GYM = new Set<Equipment>(['barbell', 'rack', 'bench', 'dumbbells', 'pullupBar', 'cable', 'machine', 'cardioMachine']);
const PROGRAM = [BENCH, SQUAT, DEADLIFT, OHP, 'ex.row.barbell', 'ex.pullup', 'ex.latpulldown', 'ex.cardio.bike', 'ex.plank'].map(exerciseId);

/** Lundi 21 décembre 2026, 8 h à Paris. Planning lundi, mercredi, vendredi. */
function ctx(overrides: Partial<DailyContext> = {}): DailyContext {
  return {
    profileId: PROFILE,
    date: d('2026-12-21'),
    now: utcMs(Date.parse('2026-12-21T07:00:00Z')),
    timeZone: TZ,
    unit: 'kg',
    level: 5,
    plannedWeekdays: [1, 3, 5],
    todayPlan: null,
    program: PROGRAM,
    equipment: GYM,
    exercises: cfg.exercises,
    sessions: [],
    stats: UNMEASURED,
    recent: [],
    shownToday: {},
    kept: {},
    rerolls: {},
    restMode: false,
    penaltyActive: false,
    ...overrides,
  };
}

/** Historique : trois séances complètes, la dernière vendredi 18. */
const history: SessionFacts[] = [
  session('2026-12-14', [set(BENCH, 70, 6), set(SQUAT, 100, 5), set('ex.row.barbell', 60, 8)]),
  session('2026-12-16', [set(DEADLIFT, 120, 5), set(OHP, 40, 6), set('ex.pullup', null, 8)]),
  session('2026-12-18', [set(BENCH, 72.5, 5), set(SQUAT, 102.5, 5), set('ex.cardio.bike', null, null, { durationSec: 900 })]),
];

/** Groupes de muscles touchés par une quête (condition comprise). */
function groupsOf(q: GeneratedQuest): string[] {
  const c = q.condition;
  if (c.kind === 'groupSets') return [c.group];
  if ('exerciseId' in c) return [...cfg.exercises[c.exerciseId]!.muscleGroups];
  return [];
}

function exerciseOf(q: GeneratedQuest): string | null {
  return 'exerciseId' in q.condition ? q.condition.exerciseId : null;
}

describe('journées types', () => {
  it('classe découverte, séance prévue, historique suffisant, repos, reprise', () => {
    const r = rules;
    const base = { date: d('2026-12-21'), plannedWeekdays: [1, 3, 5], todayPlan: null };
    expect(classifyDay({ ...base, sessions: [] }, r)).toBe('discovery');
    expect(classifyDay({ ...base, sessions: [session('2026-12-18', [])] }, r)).toBe('planned');
    expect(classifyDay({ ...base, sessions: history }, r)).toBe('plannedWithHistory');
    expect(classifyDay({ ...base, date: d('2026-12-22'), sessions: history }, r)).toBe('rest');
    expect(classifyDay({ ...base, date: d('2026-12-22'), todayPlan: [BENCH], sessions: history }, r)).toBe('plannedWithHistory');
    expect(classifyDay({ ...base, sessions: [session('2026-12-05', [])] }, r)).toBe('comeback');
    expect(classifyDay({ ...base, sessions: [session('2026-12-21', [])] }, r)).toBe('planned');
    const sixDays = [15, 16, 17, 18, 19, 20].map((n) => session(`2026-12-${n}`, []));
    expect(classifyDay({ ...base, sessions: sixDays }, r)).toBe('rest');
  });

  it('découverte : sans historique, pas de comparaison ; statistiques non mesurées signalées', () => {
    const plan = generateDailyPlan(ctx(), catalog, rules);
    expect(plan.dayType).toBe('discovery');
    expect(plan.quests.map((q) => q.slot)).toEqual(['main', 'secondary', 'optional']);
    expect(plan.quests.some((q) => q.type === 'comparison')).toBe(false);
    // La directive principale d'un jour de découverte est la première séance, avant toute statistique.
    expect(plan.quests[0]).toMatchObject({ templateId: 'seance.premiere', reason: 'Aucune séance au journal pour l’instant.'.replace('’', "'") });
    expect(plan.quests.slice(1).some((q) => q.reason.includes('pas encore mesurée'))).toBe(true);
    expect(new Set(plan.quests.map((q) => q.type)).size).toBe(3);
  });

  it('séance prévue avec historique : comparaisons possibles, charges déjà réalisées', () => {
    const stats: StatBlock = { FOR: 60, END: 40, VIT: 20, CON: 80, VOL: 50 };
    const plan = generateDailyPlan(ctx({ sessions: history, stats }), catalog, rules);
    expect(plan.dayType).toBe('plannedWithHistory');
    expect(plan.quests).toHaveLength(3);
    expect(plan.quests.map((q) => q.rewardXp)).toEqual([40, 20, 10]);
    expect(plan.quests.some((q) => q.reason.startsWith('Cible VIT, ta statistique la plus basse'))).toBe(true);
  });

  it('repos : aucune quête d’entraînement', () => {
    const plan = generateDailyPlan(ctx({ date: d('2026-12-22'), now: utcMs(Date.parse('2026-12-22T07:00:00Z')), sessions: history }), catalog, rules);
    expect(plan.dayType).toBe('rest');
    expect(plan.quests.length).toBeGreaterThan(0);
    expect(plan.quests.every((q) => q.type !== 'training')).toBe(true);
  });

  it('reprise après coupure : séance courte, sans comparaison', () => {
    const plan = generateDailyPlan(ctx({ sessions: [session('2026-12-01', [set(BENCH, 70, 6)])] }), catalog, rules);
    expect(plan.dayType).toBe('comeback');
    expect(plan.quests[0]!.templateId).toBe('seance.reprise');
    expect(plan.quests.some((q) => q.type === 'comparison' && q.verification === 'log')).toBe(false);
  });

  it('Veille : tout est gelé', () => {
    expect(generateDailyPlan(ctx({ restMode: true }), catalog, rules)).toMatchObject({ frozen: true, quests: [], totalMinutes: 0 });
  });
});

describe('garde-fous du générateur, sur quarante journées', () => {
  const days = Array.from({ length: 40 }, (_, i) => addDays(d('2026-12-19'), i));
  const plans = days.map((date) => {
    const prev = addDays(date, -1);
    // Séance la veille au soir : couché et squat (pectoraux, triceps, épaules, quadriceps, fessiers).
    const sessions = [...history, session(prev, [set(BENCH, 70, 6), set(SQUAT, 100, 5)], { startHourUtc: 19 })];
    const c = ctx({ date, now: utcMs(Date.parse(`${date}T07:00:00Z`)), sessions, stats: { FOR: 50, END: 30, VIT: 40, CON: 70, VOL: 10 } });
    return { c, plan: generateDailyPlan(c, catalog, rules) };
  });

  it('jamais un groupe travaillé il y a moins de 48 h', () => {
    for (const { c, plan } of plans) {
      const recovered = recoveredGroups(c.now, lastTrainedByGroup(c.sessions, c.exercises), rules.recoveryHours);
      for (const q of plan.quests) for (const g of groupsOf(q)) expect(recovered.has(g as never)).toBe(true);
    }
  });

  it('moins d’une heure cumulée, types mélangés, uniquement des exercices du programme', () => {
    for (const { plan } of plans) {
      expect(plan.totalMinutes).toBeLessThanOrEqual(rules.maxDailyMinutes);
      expect(new Set(plan.quests.map((q) => q.type)).size).toBe(plan.quests.length);
      for (const q of plan.quests) {
        const ex = exerciseOf(q);
        if (ex !== null) expect(PROGRAM).toContain(ex);
      }
    }
  });

  it('aucune charge suggérée au-delà du dernier record constaté (a fortiori de +5 %)', () => {
    for (const { plan } of plans) {
      for (const q of plan.quests) {
        if (q.condition.kind === 'matchPerformance' || q.condition.kind === 'repsAtLoad') {
          expect(q.condition.loadG).toBeLessThanOrEqual(kg(72.5));
        }
      }
    }
  });

  it('déterministe : mêmes entrées, mêmes quêtes et mêmes identifiants', () => {
    const { c, plan } = plans[3]!;
    expect(generateDailyPlan(c, catalog, rules)).toEqual(plan);
    expect(plan.quests[0]!.id).toBe(`${PROFILE}:${c.date}:main:0`);
    expect(plan.quests[0]!.key).toBe(`${PROFILE}|${c.date}|main`);
  });

  it('échéance : minuit local', () => {
    const q = plans[0]!.plan.quests[0]!;
    expect(new Date(q.deadlineUtc).toISOString()).toBe('2026-12-19T23:00:00.000Z');
  });
});

describe('matériel et programme', () => {
  it('pratiquant sur machines uniquement : rien qui réclame une barre ou un exercice hors programme', () => {
    const machines = new Set<Equipment>(['machine', 'cable', 'cardioMachine']);
    const program = [BENCH, 'ex.chestpress.machine', 'ex.legpress', 'ex.latpulldown', 'ex.cardio.bike'].map(exerciseId);
    const sessions = [session('2026-12-14', [set('ex.legpress', 140, 10)]), session('2026-12-16', [set('ex.chestpress.machine', 50, 10)]), session('2026-12-18', [])];
    const plan = generateDailyPlan(ctx({ equipment: machines, program, sessions }), catalog, rules);
    expect(plan.quests).toHaveLength(3);
    for (const q of plan.quests) {
      const ex = exerciseOf(q);
      if (ex !== null) {
        expect(program).toContain(ex);
        expect(cfg.exercises[ex]!.equipment.every((e) => machines.has(e))).toBe(true);
      }
    }
    const facts = dayFacts(ctx({ equipment: machines, program, sessions }), rules);
    expect(facts.focus.map((e) => e.id)).not.toContain(BENCH);
  });

  it('séance choisie : elle remplace le programme comme source d’exercices', () => {
    const facts = dayFacts(ctx({ todayPlan: [OHP, OHP, exerciseId('ex.inconnu')], sessions: history }), rules);
    expect(facts.focus.map((e) => e.id)).toEqual([OHP]);
  });

  it('dernière performance : meilleure série de la dernière séance, séries invalides ignorées', () => {
    const sessions = [
      session('2026-12-10', [set(BENCH, 80, 3)]),
      session('2026-12-14', [
        set(BENCH, 60, 8),
        set(BENCH, 65, 8),
        set(BENCH, 62.5, 8),
        set(BENCH, 40, 10, { kind: 'warmup' }),
        set(BENCH, null, 5),
        set(BENCH, 0, 5),
        set(BENCH, 50, 12),
        set(BENCH, 50, 0),
        set(BENCH, 50, null),
      ]),
    ];
    const facts = dayFacts(ctx({ sessions }), rules);
    expect(facts.lastPerf.get(BENCH)).toEqual({ loadG: kg(65), reps: 8 });
    // Une série à 0 répétition ne devient jamais une cible de 0 répétition.
    expect(facts.lastReps.get(BENCH)).toBe(12);
  });
});

describe('remplacement, conservation et zone rouge', () => {
  const c = ctx({ sessions: history, stats: { FOR: 60, END: 40, VIT: 20, CON: 80, VOL: 50 } });
  const plan = generateDailyPlan(c, catalog, rules);

  it('une quête non accomplie se remplace gratuitement par une autre du même emplacement', () => {
    const replaced = replaceDailyQuest(c, plan, 'secondary', new Set(), catalog, rules)!;
    const before = plan.quests.find((q) => q.slot === 'secondary')!;
    const after = replaced.quests.find((q) => q.slot === 'secondary')!;
    expect(after.templateId).not.toBe(before.templateId);
    expect(after.reroll).toBe(1);
    expect(after.key).toBe(before.key); // même emplacement : un seul gain possible
    expect(replaced.quests.find((q) => q.slot === 'main')).toEqual(plan.quests.find((q) => q.slot === 'main'));
  });

  it('une quête accomplie ne se remplace pas ; un emplacement absent non plus', () => {
    const main = plan.quests[0]!;
    expect(replaceDailyQuest(c, plan, 'main', new Set([main.key]), catalog, rules)).toBeNull();
    expect(replaceDailyQuest(c, { ...plan, quests: [] }, 'main', new Set(), catalog, rules)).toBeNull();
  });

  it('une quête terminée reste acquise si le planning change', () => {
    const main = plan.quests[0]!;
    const regenerated = generateDailyPlan({ ...c, plannedWeekdays: [2, 4], kept: { main } }, catalog, rules);
    expect(regenerated.dayType).toBe('rest');
    expect(regenerated.quests[0]).toEqual(main);
  });

  it('zone rouge : une directive de plus, courte, déclarative, sans XP ; conservée telle quelle', () => {
    const red = generateDailyPlan({ ...c, penaltyActive: true }, catalog, rules);
    const penalty = red.quests.find((q) => q.slot === 'penalty')!;
    expect(penalty.rewardXp).toBe(0);
    expect(penalty.minutes).toBeLessThanOrEqual(rules.penaltyMaxMinutes);
    expect(penalty.verification).toBe('declaration');
    expect(penalty.type).not.toBe('training');
    expect(penalty.reason).not.toContain('Cible');
    expect(red.quests.filter((q) => q.slot !== 'penalty')).toHaveLength(3);
    expect(red.totalMinutes).toBeLessThanOrEqual(rules.maxDailyMinutes);
    const again = generateDailyPlan({ ...c, penaltyActive: true, kept: { penalty } }, catalog, rules);
    expect(again.quests.find((q) => q.slot === 'penalty')).toEqual(penalty);
  });

  it('évite les quêtes des jours précédents tant qu’une alternative existe', () => {
    const yesterday = addDays(c.date, -1);
    const recent = plan.quests.map((q) => ({ date: yesterday, templateId: q.templateId }));
    const next = generateDailyPlan({ ...c, recent: [...recent, { date: c.date, templateId: 'x' }, { date: addDays(c.date, -9), templateId: 'y' }] }, catalog, rules);
    for (const q of next.quests) expect(recent.map((r) => r.templateId)).not.toContain(q.templateId);
  });
});

describe('préférences relâchées dans l’ordre, jamais les garde-fous', () => {
  const ALL = ['discovery', 'planned', 'plannedWithHistory', 'rest', 'comeback'] as const;
  const tpl = (id: string, type: DailyTemplate['type'], slots: DailyTemplate['slots'], extra: Partial<DailyTemplate> = {}): DailyTemplate => ({
    id,
    type,
    slots,
    dayTypes: ALL,
    stats: ['CON'],
    minLevel: 1,
    minutes: 5,
    sessionBound: false,
    penaltyEligible: false,
    build: { kind: 'declaration', needsHistory: false },
    text: { title: id, condition: id, reason: id },
    ...extra,
  });
  const custom = (daily: DailyTemplate[]): QuestCatalog => ({ ...catalog, daily });

  it('répétition récente acceptée faute d’alternative', () => {
    const plan = generateDailyPlan(ctx({ recent: [{ date: d('2026-12-20'), templateId: 'a' }] }), custom([tpl('a', 'habit', ['main'])]), rules);
    expect(plan.quests.map((q) => q.templateId)).toEqual(['a']);
  });

  it('même type accepté faute d’alternative ; emplacement vide si rien ne tient dans l’heure', () => {
    const plan = generateDailyPlan(
      ctx(),
      custom([tpl('a', 'habit', ['main'], { minutes: 50 }), tpl('b', 'habit', ['secondary']), tpl('c', 'preparation', ['optional'], { minutes: 30 })]),
      rules,
    );
    expect(plan.quests.map((q) => [q.slot, q.templateId])).toEqual([
      ['main', 'a'],
      ['secondary', 'b'],
    ]);
  });

  it('remplacement sans autre choix : le même modèle revient', () => {
    const cat = custom([tpl('a', 'habit', ['main'])]);
    const c = ctx();
    const plan = generateDailyPlan(c, cat, rules);
    const replaced = replaceDailyQuest(c, plan, 'main', new Set(), cat, rules)!;
    expect(replaced.quests[0]).toMatchObject({ templateId: 'a', reroll: 1 });
  });

  it('priorité à la statistique la plus faible, quel que soit l’ordre du catalogue', () => {
    const stats: StatBlock = { FOR: 10, END: 50, VIT: 50, CON: 90, VOL: 50 };
    const a = generateDailyPlan(ctx({ stats }), custom([tpl('con', 'habit', ['main']), tpl('for', 'habit', ['main'], { stats: ['FOR'] })]), rules);
    const b = generateDailyPlan(ctx({ stats }), custom([tpl('for', 'habit', ['main'], { stats: ['FOR'] }), tpl('con', 'habit', ['main'])]), rules);
    expect(a.quests[0]!.templateId).toBe('for');
    expect(b.quests[0]!.templateId).toBe('for');
    expect(a.quests[0]!.reason).toBe('Cible FOR, ta statistique la plus basse · for');
    const none = generateDailyPlan(ctx({ stats }), custom([tpl('rien', 'habit', ['main'], { stats: [] })]), rules);
    expect(none.quests[0]!.reason).toBe('rien');
  });

  it('zone rouge sans modèle admissible : pas de directive supplémentaire inventée', () => {
    const plan = generateDailyPlan(ctx({ penaltyActive: true }), custom([tpl('a', 'habit', ['main'])]), rules);
    expect(plan.quests.map((q) => q.slot)).toEqual(['main']);
  });

  it('modèles inapplicables : niveau, historique, exercice récupéré, exercice adéquat', () => {
    const plank: ExerciseDef = { ...cfg.exercises['ex.plank']! };
    const groupless: ExerciseDef = { ...cfg.exercises['ex.legextension']!, id: exerciseId('ex.vide'), muscleGroups: [], equipment: [] };
    const daily = [
      tpl('niveau', 'habit', ['main'], { minLevel: 99 }),
      tpl('histo', 'comparison', ['main'], { build: { kind: 'declaration', needsHistory: true } }),
      tpl('groupe', 'training', ['main'], { build: { kind: 'groupSets', sets: 3 } }),
      tpl('reps', 'training', ['main'], { build: { kind: 'exerciseReps', sets: 3, defaultReps: 8 } }),
      tpl('egaler', 'comparison', ['main'], { build: { kind: 'matchPrevious' } }),
      tpl('une', 'comparison', ['main'], { build: { kind: 'oneMoreRep' } }),
      tpl('classee', 'training', ['main'], { build: { kind: 'rankedSet' } }),
      tpl('cardio', 'training', ['main'], { build: { kind: 'cardio', minutes: 20 } }),
      tpl('fin', 'training', ['main'], { build: { kind: 'finishSession', minSets: 3 } }),
    ];
    const exercises = { ...cfg.exercises, [groupless.id]: groupless };
    const sessions = [session('2026-12-18', [set('ex.plank', null, null, { durationSec: 60 })])];
    const ids = (program: ExerciseDef['id'][]) => {
      const c = ctx({ program, exercises, sessions });
      return dailyCandidates(c, dayFacts(c, rules), custom(daily), rules).map((x) => x.template.id);
    };
    // Exercice sans groupe musculaire : pas de quête de groupe ; gainage seul : pas de quête de répétitions.
    expect(ids([groupless.id])).toEqual(['histo', 'reps', 'fin']);
    expect(ids([plank.id])).toEqual(['histo', 'groupe', 'fin']);
    // Sans aucun exercice récupéré : aucune quête d'entraînement.
    const tired = ctx({ program: [BENCH], sessions: [session('2026-12-20', [set(BENCH, 70, 6)], { startHourUtc: 18 })] });
    expect(dailyCandidates(tired, dayFacts(tired, rules), custom(daily), rules).map((x) => x.template.id)).toEqual(['histo']);
  });

  it('sans historique, une quête qui en réclame un est écartée', () => {
    const daily = [tpl('histo', 'comparison', ['main'], { build: { kind: 'declaration', needsHistory: true } }), tpl('libre', 'habit', ['main'])];
    const c = ctx();
    expect(dailyCandidates(c, dayFacts(c, rules), custom(daily), rules).map((x) => x.template.id)).toEqual(['libre']);
  });

  it('pas de comparaison de charge sur un exercice assisté (plus d’assistance = plus facile)', () => {
    const daily = [tpl('egaler', 'comparison', ['main'], { build: { kind: 'matchPrevious' } }), tpl('libre', 'habit', ['main'])];
    const assisted = exerciseId('ex.pullup.assisted');
    const c = ctx({ program: [assisted], sessions: [session('2026-12-14', [set(assisted, 30, 8)])] });
    expect(dailyCandidates(c, dayFacts(c, rules), custom(daily), rules).map((x) => x.template.id)).toEqual(['libre']);
  });

  it('une de plus : pas au-delà de 10 répétitions', () => {
    const daily = [tpl('une', 'comparison', ['main'], { build: { kind: 'oneMoreRep' } }), tpl('egaler', 'comparison', ['main'], { build: { kind: 'matchPrevious' } })];
    const c = ctx({ program: [BENCH], sessions: [session('2026-12-14', [set(BENCH, 60, 10)])] });
    const found = dailyCandidates(c, dayFacts(c, rules), custom(daily), rules);
    expect(found.map((x) => x.template.id)).toEqual(['egaler']);
    expect(found[0]!.params).toMatchObject({ load: '60 kg', reps: 10, exercise: 'Développé couché barre' });
  });

  it('outils : plus ancien d’abord, hachage stable, temps partagé par la séance', () => {
    expect(pickOldest([3, 1, 2], (n) => n, String, 's')).toBe(1);
    expect(pickOldest([], (n: number) => n, String, 's')).toBeUndefined();
    const tie = pickOldest(['a', 'b', 'c'], () => 0, (x) => x, 'sel');
    expect(['a', 'b', 'c']).toContain(tie);
    expect(hash32('seuil')).toBe(hash32('seuil'));
    expect(hash32('a')).not.toBe(hash32('b'));
    expect(totalMinutes([
      { minutes: 45, sessionBound: true },
      { minutes: 25, sessionBound: true },
      { minutes: 10, sessionBound: false },
    ])).toBe(55);
  });
});

describe('objectifs hebdomadaires', () => {
  const wctx = (overrides: Partial<WeeklyContext> = {}): WeeklyContext => ({
    profileId: PROFILE,
    date: d('2026-12-21'),
    timeZone: TZ,
    level: 5,
    plannedWeekdays: [1, 3, 5],
    restDays: new Set(),
    program: PROGRAM,
    equipment: GYM,
    exercises: cfg.exercises,
    recentTemplateIds: [],
    ...overrides,
  });

  it('deux objectifs à 50 XP, semaine du lundi local, adaptés aux jours prévus restants', () => {
    const quests = generateWeeklyQuests(wctx(), catalog, rules);
    expect(quests.map((q) => q.slot)).toEqual(['weekly1', 'weekly2']);
    expect(quests.every((q) => q.rewardXp === 50 && q.periodKey === 'week:2026-12-21')).toBe(true);
    expect(new Date(quests[0]!.deadlineUtc).toISOString()).toBe('2026-12-27T23:00:00.000Z');
    const thursday = generateWeeklyQuests(wctx({ date: d('2026-12-24'), recentTemplateIds: [] }), catalog, rules);
    for (const q of thursday) if (q.condition.kind === 'weekSessions' || q.condition.kind === 'weekFeelings') expect(q.target).toBe(1);
  });

  it('plus aucun jour prévu : seulement les objectifs encore atteignables', () => {
    const saturday = generateWeeklyQuests(wctx({ date: d('2026-12-26') }), catalog, rules);
    expect(saturday.map((q) => q.condition.kind).sort()).toEqual(['weekGroups', 'weekMainQuests']);
    const resting = generateWeeklyQuests(wctx({ date: d('2026-12-26'), restDays: new Set([d('2026-12-26'), d('2026-12-27')]) }), catalog, rules);
    expect(resting.map((q) => q.condition.kind)).toEqual(['weekGroups']);
  });

  it('évite la semaine précédente ; le niveau débloque les objectifs', () => {
    const first = generateWeeklyQuests(wctx(), catalog, rules).map((q) => q.templateId);
    const next = generateWeeklyQuests(wctx({ recentTemplateIds: first }), catalog, rules).map((q) => q.templateId);
    expect(next.some((id) => first.includes(id))).toBe(false);
    const low = generateWeeklyQuests(wctx({ level: 1 }), catalog, rules).map((q) => q.templateId);
    expect(low).not.toContain('semaine.mesures');
    const noRanked = generateWeeklyQuests(wctx({ program: [exerciseId('ex.latpulldown'), exerciseId('ex.inconnu')], level: 5 }), catalog, rules);
    expect(noRanked.map((q) => q.condition.kind)).not.toContain('weekRankedMovements');
  });
});

describe('progression des quêtes, depuis le journal', () => {
  const facts = (sessions: SessionFacts[], main: string[] = []): ProgressFacts => ({
    sessions,
    exercises: cfg.exercises,
    timeZone: TZ,
    mainCompletedDays: new Set(main.map(civil)),
    repsDivisor: 30,
    maxRankedReps: 10,
  });
  const quest = (condition: QuestCondition, target: number, date = '2026-12-21'): GeneratedQuest => ({
    ...generateDailyPlan(ctx(), catalog, rules).quests[0]!,
    civilDate: d(date),
    condition,
    target,
  });
  const today = session(
    '2026-12-21',
    [
      set(BENCH, 40, 10, { kind: 'warmup' }),
      set(BENCH, 40, 8, { kind: 'warmup' }),
      set(BENCH, 70, 7),
      set(BENCH, 70, 6),
      set(SQUAT, 100, 5),
      set('ex.cardio.bike', null, null, { durationSec: 1250 }),
      set('ex.inconnu', 10, 10),
      set(BENCH, null, null),
    ],
    { durationMin: 40, feeling: 4 },
  );
  const sessions = [today, session('2026-12-22', [set(DEADLIFT, 120, 5)], { note: ' bien ' })];

  const cases: Array<[QuestCondition, number, number, boolean]> = [
    [{ kind: 'finishSessions', count: 1, minSets: 4 }, 1, 1, true],
    [{ kind: 'finishSessions', count: 1, minSets: 9 }, 1, 0, false],
    [{ kind: 'groupSets', group: 'chest', sets: 4 }, 4, 3, false],
    [{ kind: 'exerciseReps', exerciseId: BENCH, reps: 12 }, 12, 12, true],
    [{ kind: 'matchPerformance', exerciseId: BENCH, loadG: kg(70), reps: 7 }, 1, 1, true],
    [{ kind: 'matchPerformance', exerciseId: BENCH, loadG: kg(75), reps: 7 }, 1, 0, false],
    [{ kind: 'repsAtLoad', exerciseId: BENCH, loadG: kg(70), reps: 7 }, 1, 1, true],
    [{ kind: 'repsAtLoad', exerciseId: BENCH, loadG: kg(70), reps: 8 }, 1, 0, false],
    [{ kind: 'rankedSet', exerciseId: SQUAT }, 1, 1, true],
    [{ kind: 'rankedSet', exerciseId: OHP }, 1, 0, false],
    [{ kind: 'sessionDensity', maxMinutes: 45, minSets: 4 }, 1, 1, true],
    [{ kind: 'sessionDensity', maxMinutes: 30, minSets: 4 }, 1, 0, false],
    [{ kind: 'cardioMinutes', minutes: 20 }, 20, 20, true],
    [{ kind: 'warmupSets', count: 2 }, 2, 2, true],
    [{ kind: 'sessionFeeling' }, 1, 1, true],
    [{ kind: 'declaration' }, 1, 0, false],
    [{ kind: 'weekSessions', count: 3 }, 3, 2, false],
    [{ kind: 'weekGroups', count: 5 }, 5, 5, true],
    [{ kind: 'weekMainQuests', count: 2 }, 2, 2, true],
    [{ kind: 'weekFeelings', count: 2 }, 2, 2, true],
    [{ kind: 'weekRankedMovements', count: 3 }, 3, 3, true],
  ];

  it.each(cases)('%o', (condition, target, current, done) => {
    expect(questProgress(quest(condition, target), facts(sessions, ['2026-12-21', '2026-12-23', '2026-12-30']))).toEqual({
      current,
      target,
      done,
    });
  });

  it('valeurs absentes : charge ou répétitions manquantes, cardio sans durée', () => {
    const partial = session('2026-12-21', [set(BENCH, 75, null), set(BENCH, null, 9), set('ex.cardio.bike', null, null)]);
    expect(questProgress(quest({ kind: 'repsAtLoad', exerciseId: BENCH, loadG: kg(70), reps: 7 }, 1), facts([partial])).done).toBe(false);
    expect(questProgress(quest({ kind: 'cardioMinutes', minutes: 20 }, 20), facts([partial])).current).toBe(0);
  });

  it('séries saisies aujourd’hui pour une séance passée ; densité sans heure de fin', () => {
    const backfilled = session('2026-12-10', [set(BENCH, 70, 6, { at: Date.parse('2026-12-21T08:00:00Z') }), set(BENCH, 70, 6, { at: Date.parse('2026-12-10T18:00:00Z') })]);
    expect(questProgress(quest({ kind: 'backfillSets', count: 3 }, 3), facts([backfilled, today])).current).toBe(1);
    const unfinished = session('2026-12-21', [set(BENCH, 70, 6)], { durationMin: null });
    expect(questProgress(quest({ kind: 'sessionDensity', maxMinutes: 60, minSets: 1 }, 1), facts([unfinished])).done).toBe(false);
    const silent = session('2026-12-21', [set(BENCH, 70, 6)], { note: '   ' });
    expect(questProgress(quest({ kind: 'sessionFeeling' }, 1), facts([silent])).done).toBe(false);
  });
});

describe('validations idempotentes', () => {
  const plan = generateDailyPlan(ctx(), catalog, rules);
  const [main, secondary] = plan.quests as [GeneratedQuest, GeneratedQuest];

  it('double validation : une seule récompense ; les manuelles identifiées comme telles', () => {
    const first = completeQuest([], main, utcMs(1000), 'manual');
    const second = completeQuest(first.ledger, main, utcMs(2000), 'log');
    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.ledger).toHaveLength(1);
    expect(second.completion).toMatchObject({ validation: 'manual', completedAtUtc: 1000 });
    expect(isCompleted(second.ledger, main)).toBe(true);
    expect(isCompleted(second.ledger, secondary)).toBe(false);
  });

  it('un remplacement ne donne pas de second gain pour le même emplacement', () => {
    const c = ctx();
    const done = completeQuest([], secondary, utcMs(1000), 'manual').ledger;
    const replaced = replaceDailyQuest(c, plan, 'secondary', new Set(done.map((x) => x.key)), catalog, rules);
    expect(replaced).toBeNull();
    const fake = { ...secondary, id: 'autre-id', templateId: 'autre' };
    expect(completeQuest(done, fake, utcMs(3000), 'manual').created).toBe(false);
  });

  it('XP et jours de directive principale depuis le registre', () => {
    let ledger = completeQuest([], main, utcMs(1), 'log').ledger;
    ledger = completeQuest(ledger, secondary, utcMs(2), 'log').ledger;
    const weekly = generateWeeklyQuests(
      { profileId: PROFILE, date: d('2026-12-21'), timeZone: TZ, level: 1, plannedWeekdays: [1], restDays: new Set(), program: PROGRAM, equipment: GYM, exercises: cfg.exercises, recentTemplateIds: [] },
      catalog,
      rules,
    );
    ledger = completeQuest(ledger, weekly[0]!, utcMs(3), 'log').ledger;
    const penalty = { ...main, slot: 'penalty' as const, key: 'p|penalty', rewardXp: 0 as never };
    ledger = completeQuest(ledger, penalty, utcMs(4), 'manual').ledger;
    expect(xpAwardsFrom(ledger).map((a) => a.source)).toEqual(['daily', 'daily', 'weekly', 'penalty']);
    expect(totalXp(xpAwardsFrom(ledger), 70)).toBe(40 + 20 + 50);
    expect([...mainCompletedDays(ledger)]).toEqual(['2026-12-21']);
    expect([sourceOf('optional'), sourceOf('weekly2')]).toEqual(['daily', 'weekly']);
  });
});
