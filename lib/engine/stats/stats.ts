/**
 * Panneau de statut : cinq statistiques dérivées de 0 à 100, jamais attribuées à la main.
 * Elles n'entrent dans aucun calcul de rang ni d'XP : c'est un portrait, pas une note.
 * Une statistique sans aucune donnée vaut null (« Non mesurée »), jamais zéro.
 */
import type { CivilDate, ExerciseCatalog, MovementStanding, SessionFacts, UtcMs } from '../types';
import { addDays } from '../time/civil';
import type { WeekRecord } from '../progression/regularity';

export const STAT_IDS = ['FOR', 'END', 'VIT', 'CON', 'VOL'] as const;
export type StatId = (typeof STAT_IDS)[number];
export type StatBlock = Readonly<Record<StatId, number | null>>;

export interface StatRules {
  /** Fenêtre glissante, en jours, pour END et VIT. */
  readonly windowDays: number;
  readonly END: { readonly targetWeeklyReps: number };
  readonly VIT: {
    readonly targetSetsPerHour: number;
    readonly targetCardioMinutesPerWeek: number;
    readonly densityWeight: number;
    readonly cardioWeight: number;
  };
  readonly CON: {
    readonly windowWeeks: number;
    readonly regularityWeight: number;
    readonly recoveryWeight: number;
    readonly recoveryHours: number;
  };
  readonly VOL: { readonly targetStreakDays: number };
}

export interface StatInput {
  readonly asOf: CivilDate;
  readonly sessions: readonly SessionFacts[];
  readonly exercises: ExerciseCatalog;
  readonly movements: Readonly<Record<string, MovementStanding>>;
  readonly regularityWeeks: readonly WeekRecord[];
  readonly streakDays: number;
}

const HOUR_MS = 3_600_000;
const clamp100 = (ratio: number): number => Math.min(100, Math.round(100 * ratio));

/** FOR : moyenne des scores courants des mouvements classés, ramenée sur 100. Pas de percentile. */
export function statFOR(movements: Readonly<Record<string, MovementStanding>>): number | null {
  const values = Object.values(movements).flatMap((m) => (m.current.status === 'evaluated' ? [m.current.value.points] : []));
  if (values.length === 0) return null;
  return Math.round(values.reduce((s, v) => s + v, 0) / values.length / 10);
}

function finishedIn(sessions: readonly SessionFacts[], from: CivilDate, to: CivilDate): SessionFacts[] {
  return sessions.filter((s) => s.status === 'finished' && s.civilDate >= from && s.civilDate <= to);
}

/** END : répétitions de travail par semaine (hors cardio) rapportées à la cible. */
export function statEND(input: StatInput, rules: StatRules): number | null {
  if (!input.sessions.some((s) => s.status === 'finished')) return null;
  const from = addDays(input.asOf, 1 - rules.windowDays);
  let reps = 0;
  for (const session of finishedIn(input.sessions, from, input.asOf)) {
    for (const set of session.sets) {
      const exercise = input.exercises[set.exerciseId];
      if (set.kind === 'working' && set.reps !== null && exercise !== undefined && exercise.pattern !== 'cardio') reps += set.reps;
    }
  }
  return clamp100((reps * 7) / rules.windowDays / rules.END.targetWeeklyReps);
}

/** VIT : densité des séances (séries de travail par heure) et minutes de cardio par semaine. */
export function statVIT(input: StatInput, rules: StatRules): number | null {
  if (!input.sessions.some((s) => s.status === 'finished')) return null;
  const from = addDays(input.asOf, 1 - rules.windowDays);
  const densities: number[] = [];
  let cardioSeconds = 0;
  for (const session of finishedIn(input.sessions, from, input.asOf)) {
    let workingSets = 0;
    for (const set of session.sets) {
      const exercise = input.exercises[set.exerciseId];
      if (set.kind !== 'working' || exercise === undefined) continue;
      if (exercise.pattern === 'cardio') cardioSeconds += set.durationSec ?? 0;
      else workingSets++;
    }
    const durationMs = (session.finishedAtUtc ?? session.startedAtUtc) - session.startedAtUtc;
    if (workingSets > 0 && durationMs > 0) densities.push(workingSets / (durationMs / HOUR_MS));
  }
  const density = densities.length === 0 ? 0 : densities.reduce((s, v) => s + v, 0) / densities.length;
  const densityScore = Math.min(1, density / rules.VIT.targetSetsPerHour);
  const cardioPerWeek = (cardioSeconds / 60) * (7 / rules.windowDays);
  const cardioScore = Math.min(1, cardioPerWeek / rules.VIT.targetCardioMinutesPerWeek);
  const { densityWeight, cardioWeight } = rules.VIT;
  return clamp100((densityWeight * densityScore + cardioWeight * cardioScore) / (densityWeight + cardioWeight));
}

/**
 * Séances terminées qui sollicitent un groupe travaillé moins de `hours` heures auparavant
 * dans une séance précédente.
 */
export function recoveryViolations(
  sessions: readonly SessionFacts[],
  exercises: ExerciseCatalog,
  hours: number,
): Set<SessionFacts['id']> {
  const ordered = sessions.filter((s) => s.status === 'finished').sort((a, b) => a.startedAtUtc - b.startedAtUtc);
  const last = new Map<string, UtcMs>();
  const violations = new Set<SessionFacts['id']>();
  for (const session of ordered) {
    const touched = new Map<string, UtcMs>();
    for (const set of session.sets) {
      const exercise = exercises[set.exerciseId];
      if (set.kind !== 'working' || exercise === undefined) continue;
      for (const group of exercise.muscleGroups) {
        const previous = last.get(group);
        if (previous !== undefined && set.loggedAtUtc - previous < hours * HOUR_MS) violations.add(session.id);
        touched.set(group, set.loggedAtUtc);
      }
    }
    for (const [group, at] of touched) last.set(group, at);
  }
  return violations;
}

/** CON : semaines respectant le planning et respect de la récupération, pondérés. */
export function statCON(input: StatInput, rules: StatRules): number | null {
  const counted = input.regularityWeeks.filter((w) => w.status === 'met' || w.status === 'missed').slice(-rules.CON.windowWeeks);
  const regularity = counted.length === 0 ? null : counted.filter((w) => w.status === 'met').length / counted.length;
  const from = addDays(input.asOf, 1 - rules.CON.windowWeeks * 7);
  const recent = finishedIn(input.sessions, from, input.asOf);
  let recovery: number | null = null;
  if (recent.length > 0) {
    const violations = recoveryViolations(input.sessions, input.exercises, rules.CON.recoveryHours);
    recovery = 1 - recent.filter((s) => violations.has(s.id)).length / recent.length;
  }
  if (regularity === null && recovery === null) return null;
  const parts: Array<[number, number]> = [];
  if (regularity !== null) parts.push([rules.CON.regularityWeight, regularity]);
  if (recovery !== null) parts.push([rules.CON.recoveryWeight, recovery]);
  const weight = parts.reduce((s, [w]) => s + w, 0);
  return clamp100(parts.reduce((s, [w, v]) => s + w * v, 0) / weight);
}

/** VOL : série de jours avec directive principale accomplie, rapportée à la cible. */
export function statVOL(streakDays: number, rules: StatRules): number {
  return clamp100(streakDays / rules.VOL.targetStreakDays);
}

export function computeStats(input: StatInput, rules: StatRules): StatBlock {
  return {
    FOR: statFOR(input.movements),
    END: statEND(input, rules),
    VIT: statVIT(input, rules),
    CON: statCON(input, rules),
    VOL: statVOL(input.streakDays, rules),
  };
}

/**
 * Statistiques de la plus faible à la plus forte. Une statistique non mesurée passe devant ;
 * à égalité, l'ordre de `tieOrder` départage.
 */
export function statsByWeakness(stats: StatBlock, tieOrder: readonly StatId[]): StatId[] {
  const rank = (id: StatId): number => stats[id] ?? -1;
  return [...tieOrder].sort((a, b) => rank(a) - rank(b) || tieOrder.indexOf(a) - tieOrder.indexOf(b));
}
