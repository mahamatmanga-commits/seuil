/**
 * Générateur des trois directives quotidiennes (principale, secondaire, optionnelle)
 * et de la directive de zone rouge. Règles déterministes, aucun modèle de langage.
 *
 * Garde-fous jamais relâchés : groupe récupéré (48 h), exercice du programme, matériel disponible,
 * pas d'entraînement un jour de repos, moins d'une heure cumulée.
 * Préférences relâchées dans l'ordre si nécessaire : pas de répétition récente, types mélangés,
 * puis un modèle déjà remplacé aujourd'hui.
 */
import type { ExerciseDef, ExerciseId, Fraction, Grams, MuscleGroup, UtcMs } from '../types';
import { addDays } from '../time/civil';
import { startOfCivilDayUtc } from '../time/zone';
import { compare } from '../units/fraction';
import { formatLoad } from '../units/mass';
import { fill, type TextParams } from '../text';
import { gameIndex } from '../score/game-index';
import { isIndexedLoadMode } from '../records/records';
import { compareSessions } from '../rank/replay';
import { lastTrainedByGroup, recoveredGroups } from '../guards/recovery';
import { statsByWeakness, type StatId } from '../stats/stats';
import { classifyDay } from './day-type';
import { hash32 } from './hash';
import {
  DAILY_SLOTS,
  type DailyBuild,
  type DailyContext,
  type DailyPlan,
  type DailySlot,
  type DailyTemplate,
  type DayType,
  type GeneratedQuest,
  type QuestCatalog,
  type QuestCondition,
  type QuestRules,
  type QuestType,
} from './types';

const DAY_MS = 86_400_000;

/** Ce qu'il faut savoir de la journée, calculé une fois. */
export interface DayFacts {
  readonly dayType: DayType;
  /** Exercices de la séance choisie, sinon du programme, avec le matériel disponible. */
  readonly focus: readonly ExerciseDef[];
  /** Exercices de force du focus dont tous les groupes sont récupérés. */
  readonly trainable: readonly ExerciseDef[];
  readonly cardio: readonly ExerciseDef[];
  readonly lastTrained: ReadonlyMap<MuscleGroup, UtcMs>;
  /** Meilleure série (indice) de la dernière séance qui contenait l'exercice. */
  readonly lastPerf: ReadonlyMap<ExerciseId, { readonly loadG: Grams; readonly reps: number }>;
  /** Répétitions de la dernière série de travail de l'exercice. */
  readonly lastReps: ReadonlyMap<ExerciseId, number>;
  readonly hasHistory: boolean;
  readonly weakness: readonly StatId[];
}

export function dayFacts(ctx: DailyContext, rules: QuestRules): DayFacts {
  const dayType = classifyDay(ctx, rules);
  const seen = new Set<ExerciseId>();
  const focus: ExerciseDef[] = [];
  for (const id of ctx.todayPlan ?? ctx.program) {
    const exercise = ctx.exercises[id];
    if (exercise === undefined || seen.has(id) || !exercise.equipment.every((e) => ctx.equipment.has(e))) continue;
    seen.add(id);
    focus.push(exercise);
  }
  const lastTrained = lastTrainedByGroup(ctx.sessions, ctx.exercises);
  const recovered = recoveredGroups(ctx.now, lastTrained, rules.recoveryHours);
  const trainable = focus.filter((e) => e.pattern !== 'cardio' && e.muscleGroups.every((g) => recovered.has(g)));
  const cardio = focus.filter((e) => e.pattern === 'cardio');

  const lastPerf = new Map<ExerciseId, { loadG: Grams; reps: number }>();
  const lastReps = new Map<ExerciseId, number>();
  const finished = ctx.sessions.filter((s) => s.status === 'finished').sort(compareSessions);
  for (const session of finished) {
    const best = new Map<ExerciseId, { loadG: Grams; reps: number; index: Fraction }>();
    for (const set of session.sets) {
      if (set.kind !== 'working' || set.reps === null || set.reps < 1) continue;
      lastReps.set(set.exerciseId, set.reps);
      if (set.loadG === null || set.loadG <= 0 || set.reps > rules.maxRankedReps) continue;
      const index = gameIndex(set.loadG, set.reps, rules.repsDivisor);
      const current = best.get(set.exerciseId);
      if (current === undefined || compare(index, current.index) > 0) best.set(set.exerciseId, { loadG: set.loadG, reps: set.reps, index });
    }
    for (const [id, perf] of best) lastPerf.set(id, { loadG: perf.loadG, reps: perf.reps });
  }
  return {
    dayType,
    focus,
    trainable,
    cardio,
    lastTrained,
    lastPerf,
    lastReps,
    hasHistory: finished.length > 0,
    weakness: statsByWeakness(ctx.stats, rules.statTieOrder),
  };
}

/** Élément travaillé il y a le plus longtemps (jamais = en premier) ; égalité départagée par hachage. */
export function pickOldest<T>(
  items: readonly T[],
  lastAt: (item: T) => number,
  key: (item: T) => string,
  salt: string,
): T | undefined {
  let best: T | undefined;
  let bestAt = 0;
  let bestHash = 0;
  for (const item of items) {
    const at = lastAt(item);
    const h = hash32(`${salt}|${key(item)}`);
    if (best === undefined || at < bestAt || (at === bestAt && h < bestHash)) {
      best = item;
      bestAt = at;
      bestHash = h;
    }
  }
  return best;
}

interface Resolved {
  readonly condition: QuestCondition;
  readonly target: number;
  readonly params: TextParams;
}

export interface Candidate extends Resolved {
  readonly template: DailyTemplate;
  /** Rang de la statistique ciblée dans l'ordre de faiblesse (0 = la plus faible). */
  readonly priority: number;
}

/** Constructions qui exigent un exercice de force récupéré au programme. */
const NEEDS_TRAINABLE = new Set<DailyBuild['kind']>([
  'finishSession',
  'groupSets',
  'exerciseReps',
  'matchPrevious',
  'oneMoreRep',
  'rankedSet',
  'density',
  'warmup',
  'feeling',
]);

function resolve(
  t: DailyTemplate,
  facts: DayFacts,
  ctx: DailyContext,
  catalog: QuestCatalog,
  rules: QuestRules,
): Resolved | null {
  const b = t.build;
  if (NEEDS_TRAINABLE.has(b.kind) && facts.trainable.length === 0) return null;
  const salt = `${ctx.profileId}|${ctx.date}|${t.id}`;
  const since = (at: number): string =>
    at === -Infinity
      ? catalog.texts.sinceNever
      : fill(catalog.texts.sinceDays, { days: Math.floor((ctx.now - at) / DAY_MS) });
  const groupAt = (g: MuscleGroup): number => facts.lastTrained.get(g) ?? -Infinity;
  const exerciseAt = (e: ExerciseDef): number => Math.max(-Infinity, ...e.muscleGroups.map(groupAt));
  const oldestExercise = (pool: readonly ExerciseDef[]): ExerciseDef | undefined =>
    pickOldest(pool, exerciseAt, (e) => e.id, salt);
  const exerciseParams = (e: ExerciseDef): TextParams => ({ exercise: e.name, since: since(exerciseAt(e)) });

  switch (b.kind) {
    case 'finishSession':
      return { condition: { kind: 'finishSessions', count: 1, minSets: b.minSets }, target: 1, params: { minSets: b.minSets } };
    case 'groupSets': {
      const groups = [...new Set(facts.trainable.flatMap((e) => e.muscleGroups))];
      const group = pickOldest(groups, groupAt, (g) => g, salt);
      if (group === undefined) return null;
      const label = catalog.groups[group];
      return {
        condition: { kind: 'groupSets', group, sets: b.sets },
        target: b.sets,
        params: { sets: b.sets, group: label.phrase, Group: label.label, groupOf: label.of, since: since(groupAt(group)) },
      };
    }
    case 'exerciseReps': {
      const exercise = oldestExercise(facts.trainable.filter((e) => e.loadMode !== 'duration'));
      if (exercise === undefined) return null;
      const reps = b.sets * (facts.lastReps.get(exercise.id) ?? b.defaultReps);
      return {
        condition: { kind: 'exerciseReps', exerciseId: exercise.id, reps },
        target: reps,
        params: { ...exerciseParams(exercise), reps, sets: b.sets },
      };
    }
    case 'matchPrevious':
    case 'oneMoreRep': {
      // Comparer une charge n'a de sens que si plus lourd veut dire plus dur (pas l'assistance).
      const pool = facts.trainable.filter((e) => {
        const perf = facts.lastPerf.get(e.id);
        return (
          perf !== undefined &&
          isIndexedLoadMode(e.loadMode) &&
          (b.kind === 'matchPrevious' || perf.reps < rules.maxRankedReps)
        );
      });
      const exercise = oldestExercise(pool);
      if (exercise === undefined) return null;
      // Charge suggérée = charge déjà réalisée : jamais au-dessus du record, a fortiori de +5 %.
      const perf = facts.lastPerf.get(exercise.id)!;
      const reps = b.kind === 'matchPrevious' ? perf.reps : perf.reps + 1;
      const condition: QuestCondition =
        b.kind === 'matchPrevious'
          ? { kind: 'matchPerformance', exerciseId: exercise.id, loadG: perf.loadG, reps }
          : { kind: 'repsAtLoad', exerciseId: exercise.id, loadG: perf.loadG, reps };
      return {
        condition,
        target: 1,
        params: { ...exerciseParams(exercise), load: formatLoad(perf.loadG, ctx.unit), reps, previousReps: perf.reps },
      };
    }
    case 'rankedSet': {
      const exercise = oldestExercise(facts.trainable.filter((e) => e.standardId !== null));
      if (exercise === undefined) return null;
      return { condition: { kind: 'rankedSet', exerciseId: exercise.id }, target: 1, params: exerciseParams(exercise) };
    }
    case 'density':
      return {
        condition: { kind: 'sessionDensity', maxMinutes: b.maxMinutes, minSets: b.minSets },
        target: 1,
        params: { minutes: b.maxMinutes, sets: b.minSets },
      };
    case 'cardio': {
      const exercise = facts.cardio[0];
      if (exercise === undefined) return null;
      return {
        condition: { kind: 'cardioMinutes', minutes: b.minutes },
        target: b.minutes,
        params: { minutes: b.minutes, exercise: exercise.name },
      };
    }
    case 'warmup':
      return { condition: { kind: 'warmupSets', count: b.count }, target: b.count, params: { count: b.count } };
    case 'feeling':
      return { condition: { kind: 'sessionFeeling' }, target: 1, params: {} };
    case 'backfill':
      return { condition: { kind: 'backfillSets', count: b.count }, target: b.count, params: { count: b.count } };
    case 'declaration':
      if (b.needsHistory && !facts.hasHistory) return null;
      return { condition: { kind: 'declaration' }, target: 1, params: {} };
  }
}

/** Toutes les quêtes réalisables aujourd'hui, avant choix des emplacements. */
export function dailyCandidates(
  ctx: DailyContext,
  facts: DayFacts,
  catalog: QuestCatalog,
  rules: QuestRules,
): Candidate[] {
  const out: Candidate[] = [];
  for (const template of catalog.daily) {
    if (!template.dayTypes.includes(facts.dayType) || template.minLevel > ctx.level) continue;
    const resolved = resolve(template, facts, ctx, catalog, rules);
    if (resolved === null) continue;
    // -1 : modèle prioritaire ce type de journée, avant la statistique la plus faible.
    const priority = template.firstOn?.includes(facts.dayType)
      ? -1
      : Math.min(facts.weakness.length, ...template.stats.map((s) => facts.weakness.indexOf(s)));
    out.push({ ...resolved, template, priority });
  }
  return out;
}

/** Temps cumulé : les quêtes liées à la séance partagent son temps, les autres s'additionnent. */
export function totalMinutes(quests: readonly { readonly minutes: number; readonly sessionBound: boolean }[]): number {
  let session = 0;
  let other = 0;
  for (const q of quests) {
    if (q.sessionBound) session = Math.max(session, q.minutes);
    else other += q.minutes;
  }
  return session + other;
}

function toQuest(
  c: Candidate,
  slot: DailySlot | 'penalty',
  reroll: number,
  ctx: DailyContext,
  facts: DayFacts,
  catalog: QuestCatalog,
  rules: QuestRules,
): GeneratedQuest {
  const base = fill(c.template.text.reason, c.params);
  const weakest = facts.weakness[0]!;
  const clause = fill(ctx.stats[weakest] === null ? catalog.texts.unmeasuredStat : catalog.texts.weakestStat, {
    stat: catalog.statLabels[weakest],
  });
  return {
    id: `${ctx.profileId}:${ctx.date}:${slot}:${reroll}`,
    key: `${ctx.profileId}|${ctx.date}|${slot}`,
    profileId: ctx.profileId,
    periodKey: ctx.date,
    civilDate: ctx.date,
    slot,
    reroll,
    templateId: c.template.id,
    type: c.template.type,
    verification: c.template.build.kind === 'declaration' ? 'declaration' : 'log',
    condition: c.condition,
    target: c.target,
    rewardXp: rules.rewards[slot] as GeneratedQuest['rewardXp'],
    deadlineUtc: startOfCivilDayUtc(addDays(ctx.date, 1), ctx.timeZone),
    title: fill(c.template.text.title, c.params),
    conditionText: fill(c.template.text.condition, c.params),
    reason: c.priority === 0 && slot !== 'penalty' ? `${clause}${catalog.texts.separator}${base}` : base,
    minutes: c.template.minutes,
    sessionBound: c.template.sessionBound,
    stats: c.template.stats,
  };
}

const SLOT_ORDER: readonly (DailySlot | 'penalty')[] = [...DAILY_SLOTS, 'penalty'];

export function generateDailyPlan(ctx: DailyContext, catalog: QuestCatalog, rules: QuestRules): DailyPlan {
  const facts = dayFacts(ctx, rules);
  if (ctx.restMode) return { date: ctx.date, dayType: facts.dayType, frozen: true, quests: [], totalMinutes: 0 };

  const candidates = dailyCandidates(ctx, facts, catalog, rules);
  const chosen: GeneratedQuest[] = [];
  const usedTemplates = new Set<string>();
  const usedTypes = new Set<QuestType>();
  const take = (q: GeneratedQuest): void => {
    chosen.push(q);
    usedTemplates.add(q.templateId);
    usedTypes.add(q.type);
  };
  for (const slot of SLOT_ORDER) {
    const kept = ctx.kept[slot];
    if (kept !== undefined) take(kept);
  }
  const fits = (c: Candidate): boolean => totalMinutes([...chosen, c.template]) <= rules.maxDailyMinutes;
  const orderKey = (c: Candidate, slot: string, reroll: number): number =>
    hash32(`${ctx.profileId}|${ctx.date}|${slot}|${reroll}|${c.template.id}`);
  const best = (pool: readonly Candidate[], slot: string, reroll: number): Candidate =>
    pool.reduce((a, b) => {
      if (a.priority !== b.priority) return a.priority < b.priority ? a : b;
      return orderKey(a, slot, reroll) <= orderKey(b, slot, reroll) ? a : b;
    });

  // Zone rouge : une directive supplémentaire, courte, sans effort physique, sans XP.
  if (ctx.penaltyActive && ctx.kept.penalty === undefined) {
    const pool = candidates.filter(
      (c) => c.template.penaltyEligible && c.template.minutes <= rules.penaltyMaxMinutes && !usedTemplates.has(c.template.id),
    );
    if (pool.length > 0) {
      const pick = pool.reduce((a, b) => (orderKey(a, 'penalty', 0) <= orderKey(b, 'penalty', 0) ? a : b));
      take(toQuest(pick, 'penalty', 0, ctx, facts, catalog, rules));
    }
  }

  const recent = new Set(
    ctx.recent.filter((r) => r.date < ctx.date && r.date >= addDays(ctx.date, -rules.avoidRepeatDays)).map((r) => r.templateId),
  );
  for (const slot of DAILY_SLOTS) {
    if (ctx.kept[slot] !== undefined) continue;
    const reroll = ctx.rerolls[slot] ?? 0;
    const shown = new Set(ctx.shownToday[slot] ?? []);
    const base = candidates.filter((c) => c.template.slots.includes(slot) && !usedTemplates.has(c.template.id) && fits(c));
    const preferences: readonly ((c: Candidate) => boolean)[] = [
      (c) => !shown.has(c.template.id) && !usedTypes.has(c.template.type) && !recent.has(c.template.id),
      (c) => !shown.has(c.template.id) && !usedTypes.has(c.template.type),
      (c) => !shown.has(c.template.id),
      () => true,
    ];
    for (const prefer of preferences) {
      const pool = base.filter(prefer);
      if (pool.length > 0) {
        take(toQuest(best(pool, slot, reroll), slot, reroll, ctx, facts, catalog, rules));
        break;
      }
    }
  }

  const quests = chosen.sort((a, b) => SLOT_ORDER.indexOf(a.slot as DailySlot | 'penalty') - SLOT_ORDER.indexOf(b.slot as DailySlot | 'penalty'));
  return { date: ctx.date, dayType: facts.dayType, frozen: false, quests, totalMinutes: totalMinutes(quests) };
}

/**
 * Remplacement gratuit d'une quête non accomplie par une autre du même emplacement.
 * Les autres quêtes du jour restent telles quelles. null si la quête est accomplie ou absente.
 */
export function replaceDailyQuest(
  ctx: DailyContext,
  plan: DailyPlan,
  slot: DailySlot,
  completedKeys: ReadonlySet<string>,
  catalog: QuestCatalog,
  rules: QuestRules,
): DailyPlan | null {
  const current = plan.quests.find((q) => q.slot === slot);
  if (current === undefined || completedKeys.has(current.key)) return null;
  const kept: Partial<Record<DailySlot | 'penalty', GeneratedQuest>> = {};
  for (const q of plan.quests) if (q.slot !== slot) kept[q.slot as DailySlot | 'penalty'] = q;
  return generateDailyPlan(
    {
      ...ctx,
      kept,
      shownToday: { ...ctx.shownToday, [slot]: [...(ctx.shownToday[slot] ?? []), current.templateId] },
      rerolls: { ...ctx.rerolls, [slot]: current.reroll + 1 },
    },
    catalog,
    rules,
  );
}
