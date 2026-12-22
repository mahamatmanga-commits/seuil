/**
 * Disponibilité, cible et résultat d'une faille. Garde-fou : aucune charge proposée au-delà
 * de +5 % du dernier record constaté ; sans record, pas de proposition (faille verrouillée).
 */
import { TIERS } from '../types';
import type { ExerciseCatalog, Grams, LoggedSet, SessionFacts } from '../types';
import { compare, frac } from '../units/fraction';
import { gameIndex } from '../score/game-index';
import { maxSuggestedLoad, type LoadCapRules } from '../guards/load-cap';
import type { DungeonAvailability, DungeonDef, DungeonProfile, DungeonResult, DungeonTarget, LockReason } from './types';

const NO_TARGET: DungeonTarget = { exerciseId: null, loadG: null, reps: null, seconds: null, sets: null, maxMinutes: null, recordIndexG: null };

export function dungeonAvailability(
  def: DungeonDef,
  profile: DungeonProfile,
  exercises: ExerciseCatalog,
  rules: LoadCapRules & { readonly maxRankedReps: number },
): DungeonAvailability {
  const reasons: LockReason[] = [];
  if (profile.level < def.minLevel) reasons.push('level');
  const tierIndex = profile.tier === null ? -1 : TIERS.indexOf(profile.tier);
  if (tierIndex < TIERS.indexOf(def.tier)) reasons.push('rank');
  const t = def.test;
  const exercise = 'exerciseId' in t ? exercises[t.exerciseId] : undefined;
  if (exercise !== undefined && !exercise.equipment.every((e) => profile.equipment.has(e))) reasons.push('equipment');

  let target: DungeonTarget | null = null;
  switch (t.kind) {
    case 'maxReps':
      target = { ...NO_TARGET, exerciseId: t.exerciseId, reps: t.clearReps };
      break;
    case 'hold':
      target = { ...NO_TARGET, exerciseId: t.exerciseId, seconds: t.clearSeconds };
      break;
    case 'density':
      target = { ...NO_TARGET, sets: t.sets, maxMinutes: t.maxMinutes };
      break;
    case 'loadSet': {
      if (profile.bodyweightG === null) {
        reasons.push('bodyweight');
        break;
      }
      const wanted = Math.floor((profile.bodyweightG * t.bodyweightMultipleCenti) / 100 / rules.incrementG) * rules.incrementG;
      const max = maxSuggestedLoad(profile.bestLoadG[t.exerciseId] ?? null, rules);
      if (max === null) reasons.push('noRecord');
      else if (wanted > max) reasons.push('record');
      else target = { ...NO_TARGET, exerciseId: t.exerciseId, loadG: wanted as Grams, reps: t.reps };
      break;
    }
    case 'boss': {
      const best = profile.bestIndexG[t.exerciseId];
      if (best === undefined || best.loadG === null || best.reps === null) {
        reasons.push('noRecord');
        break;
      }
      // Suggestion : même charge, une répétition de plus. Au plafond de répétitions classées,
      // un pas de charge en plus, jamais au-delà du record + 5 %.
      const moreReps = best.reps < rules.maxRankedReps;
      const cap = maxSuggestedLoad(profile.bestLoadG[t.exerciseId] ?? best.loadG, rules) ?? best.loadG;
      const loadG = moreReps ? best.loadG : Math.max(best.loadG, Math.min(best.loadG + rules.incrementG, cap));
      target = {
        ...NO_TARGET,
        exerciseId: t.exerciseId,
        loadG: loadG as Grams,
        reps: moreReps ? best.reps + 1 : best.reps,
        recordIndexG: { num: best.num.toString(), den: best.den.toString() },
      };
      break;
    }
  }
  return reasons.length === 0 ? { status: 'available', reasons, target } : { status: 'locked', reasons, target: null };
}

const working = (session: SessionFacts, exerciseId: string | null): LoggedSet[] =>
  session.sets.filter((s) => s.kind === 'working' && (exerciseId === null || s.exerciseId === exerciseId));

/** Résultat d'une faille, lu dans la séance qui lui a servi. */
export function evaluateDungeon(
  def: DungeonDef,
  target: DungeonTarget,
  session: SessionFacts,
  rules: { readonly repsDivisor: number; readonly maxRankedReps: number },
): DungeonResult {
  const t = def.test;
  switch (t.kind) {
    case 'maxReps': {
      const best = Math.max(0, ...working(session, t.exerciseId).map((s) => s.reps ?? 0));
      return { cleared: best >= t.clearReps, measured: best };
    }
    case 'hold': {
      const best = Math.max(0, ...working(session, t.exerciseId).map((s) => s.durationSec ?? 0));
      return { cleared: best >= t.clearSeconds, measured: best };
    }
    case 'density': {
      const sets = working(session, null).length;
      const minutes = session.finishedAtUtc === null ? Infinity : (session.finishedAtUtc - session.startedAtUtc) / 60_000;
      return { cleared: sets >= t.sets && minutes <= t.maxMinutes, measured: sets };
    }
    case 'loadSet': {
      const hit = working(session, t.exerciseId).some((s) => (s.loadG ?? 0) >= target.loadG! && (s.reps ?? 0) >= t.reps);
      return { cleared: hit, measured: Math.max(0, ...working(session, t.exerciseId).map((s) => s.loadG ?? 0)) };
    }
    case 'boss': {
      const record = frac(BigInt(target.recordIndexG!.num), BigInt(target.recordIndexG!.den));
      let best = frac(0n);
      for (const s of working(session, t.exerciseId)) {
        if (s.loadG === null || s.loadG <= 0 || s.reps === null || s.reps < 1 || s.reps > rules.maxRankedReps) continue;
        const index = gameIndex(s.loadG, s.reps, rules.repsDivisor);
        if (compare(index, best) > 0) best = index;
      }
      return { cleared: compare(best, record) > 0, measured: Math.floor(Number(best.num) / Number(best.den)) };
    }
  }
}
