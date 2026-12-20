/**
 * Progression d'une quête, déduite du journal. Le journal est lui-même déclaratif :
 * il n'y a pas de vérification possible et le moteur ne fait pas semblant d'en avoir une.
 */
import type { CivilDate, ExerciseCatalog, LoggedSet, SessionFacts, TimeZone } from '../types';
import { addDays, civilDateOf } from '../time/civil';
import { compare } from '../units/fraction';
import { gameIndex } from '../score/game-index';
import type { GeneratedQuest } from './types';

export interface ProgressFacts {
  readonly sessions: readonly SessionFacts[];
  readonly exercises: ExerciseCatalog;
  readonly timeZone: TimeZone;
  /** Jours où la directive principale a été accomplie (objectif hebdomadaire). */
  readonly mainCompletedDays: ReadonlySet<CivilDate>;
  readonly repsDivisor: number;
  readonly maxRankedReps: number;
}

export interface QuestProgress {
  readonly current: number;
  readonly target: number;
  readonly done: boolean;
}

const working = (sessions: readonly SessionFacts[]): LoggedSet[] =>
  sessions.flatMap((s) => s.sets.filter((x) => x.kind === 'working'));

const countWorking = (s: SessionFacts): number => s.sets.filter((x) => x.kind === 'working').length;

const hasFeeling = (s: SessionFacts): boolean => s.feeling !== null || (s.note !== null && s.note.trim() !== '');

export function questProgress(quest: GeneratedQuest, facts: ProgressFacts): QuestProgress {
  const c = quest.condition;
  const day = facts.sessions.filter((s) => s.civilDate === quest.civilDate);
  const weekEnd = addDays(quest.civilDate, 6);
  const week = facts.sessions.filter((s) => s.civilDate >= quest.civilDate && s.civilDate <= weekEnd);
  const finishedDay = day.filter((s) => s.status === 'finished');
  const finishedWeek = week.filter((s) => s.status === 'finished');
  const isRankable = (x: LoggedSet): boolean =>
    x.loadG !== null && x.loadG > 0 && x.reps !== null && x.reps >= 1 && x.reps <= facts.maxRankedReps;

  let current: number;
  switch (c.kind) {
    case 'finishSessions':
      current = finishedDay.filter((s) => countWorking(s) >= c.minSets).length;
      break;
    case 'groupSets':
      current = working(day).filter((x) => facts.exercises[x.exerciseId]?.muscleGroups.includes(c.group) === true).length;
      break;
    case 'exerciseReps':
      current = working(day)
        .filter((x) => x.exerciseId === c.exerciseId)
        .reduce((sum, x) => sum + (x.reps ?? 0), 0);
      break;
    case 'matchPerformance': {
      const target = gameIndex(c.loadG, c.reps, facts.repsDivisor);
      current = working(day).some(
        (x) =>
          x.exerciseId === c.exerciseId &&
          isRankable(x) &&
          compare(gameIndex(x.loadG!, x.reps!, facts.repsDivisor), target) >= 0,
      )
        ? 1
        : 0;
      break;
    }
    case 'repsAtLoad':
      current = working(day).some(
        (x) => x.exerciseId === c.exerciseId && (x.loadG ?? 0) >= c.loadG && (x.reps ?? 0) >= c.reps,
      )
        ? 1
        : 0;
      break;
    case 'rankedSet':
      current = working(day).some((x) => x.exerciseId === c.exerciseId && isRankable(x)) ? 1 : 0;
      break;
    case 'sessionDensity':
      current = finishedDay.some(
        (s) =>
          s.finishedAtUtc !== null &&
          s.finishedAtUtc - s.startedAtUtc <= c.maxMinutes * 60_000 &&
          countWorking(s) >= c.minSets,
      )
        ? 1
        : 0;
      break;
    case 'cardioMinutes': {
      const seconds = working(day)
        .filter((x) => facts.exercises[x.exerciseId]?.pattern === 'cardio')
        .reduce((sum, x) => sum + (x.durationSec ?? 0), 0);
      current = Math.floor(seconds / 60);
      break;
    }
    case 'warmupSets':
      current = day.flatMap((s) => s.sets).filter((x) => x.kind === 'warmup').length;
      break;
    case 'sessionFeeling':
      current = finishedDay.some(hasFeeling) ? 1 : 0;
      break;
    case 'backfillSets':
      current = facts.sessions
        .filter((s) => s.civilDate < quest.civilDate)
        .flatMap((s) => s.sets)
        .filter((x) => civilDateOf(x.loggedAtUtc, facts.timeZone) === quest.civilDate).length;
      break;
    case 'declaration':
      current = 0;
      break;
    case 'weekSessions':
      current = new Set(finishedWeek.map((s) => s.civilDate)).size;
      break;
    case 'weekGroups':
      current = new Set(working(week).flatMap((x) => facts.exercises[x.exerciseId]?.muscleGroups ?? [])).size;
      break;
    case 'weekMainQuests':
      current = [...facts.mainCompletedDays].filter((d) => d >= quest.civilDate && d <= weekEnd).length;
      break;
    case 'weekFeelings':
      current = finishedWeek.filter(hasFeeling).length;
      break;
    case 'weekRankedMovements':
      current = new Set(
        working(week)
          .filter(isRankable)
          .flatMap((x) => {
            const standard = facts.exercises[x.exerciseId]?.standardId;
            return standard === undefined || standard === null ? [] : [standard];
          }),
      ).size;
      break;
  }
  return { current: Math.min(current, quest.target), target: quest.target, done: current >= quest.target };
}
