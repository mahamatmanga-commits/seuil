/**
 * Rejeu chronologique complet : mouvements, axes, score global, rouille, épreuve et insigne.
 *
 * Tout est recalculé depuis les séances sources, jour après jour. Corriger ou supprimer une série
 * revient à rejouer : records, promotions et instantanés se remettent d'eux-mêmes en ordre.
 */
import type {
  AscensionTrial,
  AxisId,
  AxisStanding,
  BaremeConfig,
  CivilDate,
  GlobalScore,
  MovementMeasure,
  MovementStanding,
  Points,
  RankEvent,
  Rust,
  RustRules,
  ScoreInput,
  ScoreSnapshot,
  ScoreState,
  Seal,
  SessionFacts,
  SessionId,
  StandardId,
  Tier,
  TrialCause,
} from '../types';
import { TIERS } from '../types';
import { addDays } from '../time/civil';
import { axisStandings, globalScore, meanPoints } from '../score/global';
import { movementStanding, sessionResults, type SessionStandardResults } from '../score/movement';
import { position, tierIndex, tierOf } from '../score/tiers';
import { modeOn } from '../progression/periods';
import { applyRust } from './rust';

export interface ReplayResult {
  readonly state: ScoreState;
  /** Un instantané par jour, du premier jour de séance terminée jusqu'à `asOf`. */
  readonly snapshots: readonly ScoreSnapshot[];
}

/** Ordre de rejeu : date civile, puis heure de début, puis identifiant. */
export function compareSessions(a: SessionFacts, b: SessionFacts): number {
  if (a.civilDate !== b.civilDate) return a.civilDate < b.civilDate ? -1 : 1;
  if (a.startedAtUtc !== b.startedAtUtc) return a.startedAtUtc - b.startedAtUtc;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function evaluatedAxes(axes: readonly AxisStanding[]): Map<AxisId, Points> {
  const out = new Map<AxisId, Points>();
  for (const a of axes) if (a.value.status === 'evaluated') out.set(a.axis, a.value.value.points);
  return out;
}

export function replayScores(input: ScoreInput, bareme: BaremeConfig, rules: RustRules): ReplayResult {
  const thresholds = bareme.rankThresholds;
  const sessions = input.sessions
    .filter((s) => s.status === 'finished' && s.civilDate <= input.asOf)
    .slice()
    .sort(compareSessions);

  const measures = new Map<StandardId, MovementMeasure[]>();
  const missing = new Map<StandardId, SessionId[]>();
  for (const id of Object.keys(bareme.standards) as StandardId[]) {
    measures.set(id, []);
    missing.set(id, []);
  }
  const axisById = new Map(bareme.axes.map((a) => [a.id, a]));

  const computeStandings = (): Record<string, MovementStanding> => {
    const out: Record<string, MovementStanding> = {};
    for (const [id, list] of measures) out[id] = movementStanding(id, list, missing.get(id)!, bareme.movementWindow);
    return out;
  };

  let standings = computeStandings();
  let axes = axisStandings(bareme, standings);
  let global: GlobalScore = globalScore(axes);
  let seal: Seal | null = null;
  let trial: AscensionTrial | null = null;
  let rust: Rust | null = null;
  let current: Points | null = null;
  const events: RankEvent[] = [];
  const snapshots: ScoreSnapshot[] = [];

  const sealIndex = (): number => (seal === null ? -1 : tierIndex(seal.tier));

  /**
   * Axes dont la valeur a monté pendant la séance ; tous les axes si aucun (réouverture).
   * Appelé seulement quand le score est complet : tous les axes sont évalués.
   */
  const risingAxes = (before: ReadonlyMap<AxisId, Points>): AxisId[] => {
    const now = evaluatedAxes(axes);
    const rising = axes
      .map((a) => a.axis)
      .filter((id) => {
        const previous = before.get(id);
        return previous === undefined || now.get(id)! > previous;
      });
    return rising.length > 0 ? rising : axes.map((a) => a.axis);
  };

  const grantSeal = (s: SessionFacts, tier: Tier, firstTry: boolean, partial: boolean): void => {
    const tiersCrossed = TIERS.slice(sealIndex() + 1, tierIndex(tier) + 1);
    seal = { tier, confirmedOn: s.civilDate, confirmedBySessionId: s.id };
    events.push({
      type: 'sealGranted',
      id: `seal:${s.id}:${tier}`,
      on: s.civilDate,
      sessionId: s.id,
      seal,
      tiersCrossed,
      firstTry,
      partial,
    });
  };

  /** Le score courant repasse sous le seuil : cible abaissée si elle reste au-dessus de l'insigne, sinon fermeture. */
  const lowerTrial = (t: AscensionTrial, day: CivilDate, points: Points, cause: TrialCause): void => {
    const tier = tierOf(points, thresholds);
    if (tierIndex(tier) > sealIndex()) {
      trial = { ...t, target: tier, threshold: thresholds[tier] };
      events.push({ type: 'trialRetargeted', id: `retarget:${day}:${t.target}:${tier}`, on: day, from: t.target, to: tier, cause });
    } else {
      trial = null;
      events.push({ type: 'trialClosed', id: `closed:${day}:${t.target}`, on: day, cause });
    }
  };

  /** Une séance d'un autre jour, sur un axe déclencheur, tente de confirmer l'épreuve. */
  const attemptConfirmation = (
    t: AscensionTrial,
    s: SessionFacts,
    results: SessionStandardResults,
    before: ReadonlyMap<AxisId, Points>,
  ): void => {
    const substitutes = new Map<AxisId, Points>();
    for (const axisId of t.triggeringAxes) {
      let best: Points | null = null;
      for (const id of axisById.get(axisId)!.standards) {
        const score = results.bests.get(id);
        if (score !== undefined && (best === null || score.points > best)) best = score.points;
      }
      if (best !== null) substitutes.set(axisId, best);
    }
    if (substitutes.size === 0) return;
    const substituted = meanPoints(bareme.axes.map((a) => substitutes.get(a.id) ?? before.get(a.id)!));
    if (substituted >= t.threshold) {
      grantSeal(s, t.target, t.failedAttempts === 0, false);
      trial = null;
      return;
    }
    const reached = tierOf(substituted, thresholds);
    if (tierIndex(reached) > sealIndex()) grantSeal(s, reached, false, true);
    trial = { ...t, failedAttempts: t.failedAttempts + 1 };
    events.push({
      type: 'trialAttempt',
      id: `attempt:${s.id}`,
      on: s.civilDate,
      sessionId: s.id,
      substitutedGlobal: substituted,
      threshold: t.threshold,
    });
  };

  /** Après la séance : ouverture, relèvement ou abaissement de l'épreuve. */
  const adjustTrial = (s: SessionFacts, points: Points, before: ReadonlyMap<AxisId, Points>): void => {
    const tier = tierOf(points, thresholds);
    if (trial === null) {
      if (tierIndex(tier) > sealIndex()) {
        const triggeringAxes = risingAxes(before);
        trial = {
          target: tier,
          threshold: thresholds[tier],
          openedOn: s.civilDate,
          openedBySessionId: s.id,
          triggeringAxes,
          failedAttempts: 0,
        };
        events.push({ type: 'trialOpened', id: `open:${s.id}:${tier}`, on: s.civilDate, sessionId: s.id, target: tier, triggeringAxes });
      }
      return;
    }
    if (tierIndex(tier) > tierIndex(trial.target)) {
      events.push({
        type: 'trialRetargeted',
        id: `retarget:${s.id}:${trial.target}:${tier}`,
        on: s.civilDate,
        from: trial.target,
        to: tier,
        cause: 'score',
      });
      trial = {
        target: tier,
        threshold: thresholds[tier],
        openedOn: s.civilDate,
        openedBySessionId: s.id,
        triggeringAxes: risingAxes(before),
        failedAttempts: trial.failedAttempts,
      };
    } else if (points < trial.threshold) {
      lowerTrial(trial, s.civilDate, points, 'score');
    }
  };

  const processSession = (s: SessionFacts): void => {
    const before = evaluatedAxes(axes);
    const results = sessionResults(s, input.exercises, bareme);
    for (const [id, best] of results.bests) {
      measures.get(id)!.push({ sessionId: s.id, civilDate: s.civilDate, points: best.points, best });
    }
    for (const id of results.bodyweightMissing) missing.get(id)!.push(s.id);
    standings = computeStandings();
    axes = axisStandings(bareme, standings);
    global = globalScore(axes);
    if (trial !== null && s.civilDate !== trial.openedOn) attemptConfirmation(trial, s, results, before);
    if (global.status === 'complete') adjustTrial(s, global.points, before);
  };

  const snapshot = (day: CivilDate): ScoreSnapshot => {
    const components: Record<string, Points | null> = {};
    for (const a of axes) components[a.axis] = a.value.status === 'evaluated' ? a.value.value.points : null;
    const movements: Record<string, Points | null> = {};
    for (const [id, m] of Object.entries(standings)) {
      movements[id] = m.current.status === 'evaluated' ? m.current.value.points : null;
    }
    return {
      profileId: input.profileId,
      civilDate: day,
      baremeVersion: bareme.version,
      globalStatus: global.status,
      rawPoints: global.status === 'awaiting' ? null : global.points,
      currentPoints: current,
      components,
      movements,
      tier: current === null ? null : tierOf(current, thresholds),
      sealTier: seal === null ? null : (seal as Seal).tier,
      trialTarget: trial === null ? null : (trial as AscensionTrial).target,
    };
  };

  const first = sessions[0];
  if (first !== undefined) {
    let next = 0;
    let idleDays = 0;
    for (let day = first.civilDate; day <= input.asOf; day = addDays(day, 1)) {
      const hard = modeOn(input.penaltyModes, day) === 'hard';
      const start = next;
      while (next < sessions.length && sessions[next]!.civilDate === day) processSession(sessions[next++]!);
      if (next > start) idleDays = 0;
      else if (hard && !input.restDays.has(day)) idleDays++;
      if (global.status === 'awaiting') {
        rust = null;
        current = null;
      } else {
        rust = hard ? applyRust(global.points, idleDays, rules, thresholds) : null;
        current = rust === null ? global.points : rust.displayedPoints;
        // TypeScript ne suit pas les affectations faites dans les fermetures : on relit l'état.
        const open = trial as AscensionTrial | null;
        if (open !== null && current < open.threshold) lowerTrial(open, day, current, 'rust');
      }
      snapshots.push(snapshot(day));
    }
  }

  return {
    state: {
      asOf: input.asOf,
      baremeVersion: bareme.version,
      movements: standings,
      axes,
      global,
      currentPoints: current,
      position: current === null ? null : position(current, bareme),
      rust,
      rank: { seal, trial },
      events,
    },
    snapshots,
  };
}

/** État du score à une date. */
export function computeScoreState(input: ScoreInput, bareme: BaremeConfig, rules: RustRules): ScoreState {
  return replayScores(input, bareme, rules).state;
}
