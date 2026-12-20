/**
 * Bilan de fin de séance : variation du score, une ligne par mouvement classé, nouveaux événements.
 */
import type {
  BaremeConfig,
  Grams,
  MovementMeasure,
  Points,
  RankEvent,
  RustRules,
  ScoreInput,
  ScoreState,
  SessionFacts,
  SessionId,
  SetScore,
  StandardId,
} from '../types';
import type { MassUnit } from '../units/mass';
import { formatLoad } from '../units/mass';
import { fill } from '../text';
import { compareSessions, computeScoreState } from '../rank/replay';
import { sessionResults } from './movement';

interface NoteBase {
  readonly standardId: StandardId;
  readonly loadG: Grams;
  readonly reps: number;
  /** Score courant du mouvement après la séance. */
  readonly points: Points;
  readonly best: SetScore;
}

interface ComparedNote extends NoteBase {
  /** Variation du score courant du mouvement (fenêtre des trois séances). */
  readonly scoreDelta: number;
  /** Écart entre la meilleure série du jour et celle de la séance précédente. */
  readonly performanceDelta: number;
}

export type ProgressNote =
  | ({ readonly kind: 'firstMeasure' } & NoteBase)
  | ({ readonly kind: 'moreReps'; readonly extraReps: number } & ComparedNote)
  | ({ readonly kind: 'moreLoad'; readonly extraLoadG: Grams } & ComparedNote)
  | ({ readonly kind: 'same' } & ComparedNote)
  | ({ readonly kind: 'other' } & ComparedNote);

export interface SessionRecap {
  readonly sessionId: SessionId;
  readonly before: ScoreState;
  readonly after: ScoreState;
  readonly notes: readonly ProgressNote[];
  /** Variation du score global courant ; null si l'un des deux n'existe pas. */
  readonly globalDelta: number | null;
  /** Événements de rang apparus avec cette séance. */
  readonly newEvents: readonly RankEvent[];
}

function noteFor(standardId: StandardId, best: SetScore, before: ScoreState, after: ScoreState): ProgressNote {
  // Toujours évalué : la séance vient d'ajouter une mesure à ce mouvement.
  const points = (after.movements[standardId]!.current as { readonly value: MovementMeasure }).value.points;
  const base = { standardId, loadG: best.loadG, reps: best.reps, points, best };
  const previous = before.movements[standardId]!;
  if (previous.current.status !== 'evaluated') return { kind: 'firstMeasure', ...base };
  const last = previous.window[0]!.best;
  const compared = {
    ...base,
    scoreDelta: points - previous.current.value.points,
    performanceDelta: best.points - last.points,
  };
  if (best.loadG === last.loadG && best.reps > last.reps) {
    return { kind: 'moreReps', extraReps: best.reps - last.reps, ...compared };
  }
  if (best.loadG > last.loadG && best.reps === last.reps) {
    return { kind: 'moreLoad', extraLoadG: (best.loadG - last.loadG) as Grams, ...compared };
  }
  if (best.loadG === last.loadG && best.reps === last.reps) return { kind: 'same', ...compared };
  return { kind: 'other', ...compared };
}

/**
 * Compare l'état juste avant la séance à l'état juste après, à la date de la séance.
 * Une séance encore en cours est évaluée comme si elle était terminée (aperçu).
 */
export function sessionRecap(
  input: ScoreInput,
  sessionId: SessionId,
  bareme: BaremeConfig,
  rules: RustRules,
): SessionRecap {
  const session = input.sessions.find((s) => s.id === sessionId);
  if (session === undefined) throw new Error(`Séance inconnue : ${sessionId}`);
  const finished: SessionFacts = { ...session, status: 'finished' };
  const earlier = input.sessions.filter((s) => s.id !== sessionId && compareSessions(s, session) < 0);
  const at = { ...input, asOf: session.civilDate };
  const before = computeScoreState({ ...at, sessions: earlier }, bareme, rules);
  const after = computeScoreState({ ...at, sessions: [...earlier, finished] }, bareme, rules);
  const notes = [...sessionResults(finished, input.exercises, bareme).bests].map(([id, best]) =>
    noteFor(id, best, before, after),
  );
  const seen = new Set(before.events.map((e) => e.id));
  return {
    sessionId,
    before,
    after,
    notes,
    globalDelta:
      before.currentPoints === null || after.currentPoints === null ? null : after.currentPoints - before.currentPoints,
    newEvents: after.events.filter((e) => !seen.has(e.id)),
  };
}

export interface RecapTexts {
  readonly first: string;
  readonly moreRepsOne: string;
  readonly moreRepsMany: string;
  readonly moreLoad: string;
  readonly same: string;
  readonly other: string;
  readonly firstScore: string;
  readonly scoreUp: string;
  readonly scoreDown: string;
  readonly scoreSame: string;
  readonly separator: string;
  /** Mouvement avec sa préposition : { "bench.barbell": "au couché" }. */
  readonly movements: Readonly<Record<string, string>>;
}

/** « Une répétition de plus à 70 kg · +18 pts au couché ». */
export function formatProgressNote(note: ProgressNote, texts: RecapTexts, unit: MassUnit): string {
  const params = {
    load: formatLoad(note.loadG, unit),
    reps: note.reps,
    points: note.points,
    movement: texts.movements[note.standardId] ?? note.standardId,
  };
  if (note.kind === 'firstMeasure') {
    return fill(texts.first, params) + texts.separator + fill(texts.firstScore, params);
  }
  let lead: string;
  if (note.kind === 'moreReps') {
    lead = fill(note.extraReps === 1 ? texts.moreRepsOne : texts.moreRepsMany, { ...params, extra: note.extraReps });
  } else if (note.kind === 'moreLoad') {
    lead = fill(texts.moreLoad, { ...params, extra: formatLoad(note.extraLoadG, unit) });
  } else {
    lead = fill(note.kind === 'same' ? texts.same : texts.other, params);
  }
  let score: string;
  if (note.scoreDelta > 0) score = fill(texts.scoreUp, { ...params, delta: note.scoreDelta });
  else if (note.scoreDelta < 0) score = fill(texts.scoreDown, { ...params, delta: -note.scoreDelta });
  else score = fill(texts.scoreSame, params);
  return lead + texts.separator + score;
}
