/**
 * Deux objectifs hebdomadaires, adaptés aux jours prévus restants. La semaine commence le lundi local.
 */
import type { CivilDate, Equipment, ExerciseCatalog, ExerciseDef, ExerciseId, ProfileId, TimeZone, Xp } from '../types';
import { addDays, daysInRange, isoWeekday, weekStart } from '../time/civil';
import { startOfCivilDayUtc } from '../time/zone';
import { fill, type TextParams } from '../text';
import { hash32 } from './hash';
import type { GeneratedQuest, QuestCatalog, QuestCondition, QuestRules, WeeklyTemplate } from './types';

export interface WeeklyContext {
  readonly profileId: ProfileId;
  /** Jour du premier lancement de la semaine. */
  readonly date: CivilDate;
  readonly timeZone: TimeZone;
  readonly level: number;
  readonly plannedWeekdays: readonly number[];
  readonly restDays: ReadonlySet<CivilDate>;
  readonly program: readonly ExerciseId[];
  readonly equipment: ReadonlySet<Equipment>;
  readonly exercises: ExerciseCatalog;
  /** Modèles de la semaine précédente, à éviter si possible. */
  readonly recentTemplateIds: readonly string[];
}

interface WeeklyCandidate {
  readonly template: WeeklyTemplate;
  readonly condition: QuestCondition;
  readonly count: number;
}

export function generateWeeklyQuests(ctx: WeeklyContext, catalog: QuestCatalog, rules: QuestRules): GeneratedQuest[] {
  const start = weekStart(ctx.date);
  const remaining = daysInRange(ctx.date, addDays(start, 6)).filter((d) => !ctx.restDays.has(d));
  const plannedRemaining = remaining.filter((d) => ctx.plannedWeekdays.includes(isoWeekday(d))).length;
  const focus = ctx.program
    .map((id) => ctx.exercises[id])
    .filter((e): e is ExerciseDef => e !== undefined && e.equipment.every((x) => ctx.equipment.has(x)));
  const groups = new Set(focus.filter((e) => e.pattern !== 'cardio').flatMap((e) => e.muscleGroups));
  const ranked = new Set(focus.flatMap((e) => (e.standardId === null ? [] : [e.standardId])));

  const resolve = (t: WeeklyTemplate): WeeklyCandidate | null => {
    const b = t.build;
    let condition: QuestCondition;
    switch (b.kind) {
      case 'weekSessions':
        condition = { kind: 'weekSessions', count: plannedRemaining };
        break;
      case 'weekGroups':
        condition = { kind: 'weekGroups', count: Math.min(b.count, groups.size) };
        break;
      case 'weekMainQuests':
        condition = { kind: 'weekMainQuests', count: Math.min(b.count, remaining.length) };
        break;
      case 'weekFeelings':
        condition = { kind: 'weekFeelings', count: plannedRemaining };
        break;
      case 'weekRankedMovements':
        condition = { kind: 'weekRankedMovements', count: plannedRemaining === 0 ? 0 : Math.min(b.count, ranked.size) };
        break;
    }
    return condition.count > 0 ? { template: t, condition, count: condition.count } : null;
  };

  const candidates = catalog.weekly
    .filter((t) => t.minLevel <= ctx.level)
    .map(resolve)
    .filter((c): c is WeeklyCandidate => c !== null);
  const recent = new Set(ctx.recentTemplateIds);
  const key = (c: WeeklyCandidate): number => hash32(`${ctx.profileId}|week:${start}|${c.template.id}`);
  const ordered = candidates.sort((a, b) => {
    const ra = recent.has(a.template.id) ? 1 : 0;
    const rb = recent.has(b.template.id) ? 1 : 0;
    return ra - rb || key(a) - key(b);
  });

  const periodKey = `week:${start}`;
  return ordered.slice(0, 2).map((c, i) => {
    const slot = i === 0 ? 'weekly1' : 'weekly2';
    const params: TextParams = { count: c.count };
    return {
      id: `${ctx.profileId}:${periodKey}:${slot}:0`,
      key: `${ctx.profileId}|${periodKey}|${slot}`,
      profileId: ctx.profileId,
      periodKey,
      civilDate: start,
      slot,
      reroll: 0,
      templateId: c.template.id,
      type: c.template.type,
      verification: 'log',
      condition: c.condition,
      target: c.count,
      rewardXp: rules.rewards.weekly as Xp,
      deadlineUtc: startOfCivilDayUtc(addDays(start, 7), ctx.timeZone),
      title: fill(c.template.text.title, params),
      conditionText: fill(c.template.text.condition, params),
      reason: fill(c.template.text.reason, params),
      minutes: 0,
      sessionBound: false,
      stats: c.template.stats,
    };
  });
}
