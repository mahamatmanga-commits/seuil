/**
 * Démo : une saison déjà commencée, fictive et déterministe, dans un fichier de base à part
 * (demo.sqlite3). Elle ne peut être générée que dans ce fichier : les vraies données sont
 * inaccessibles depuis la démo, et inversement.
 *
 * Profil fictif de 80 kg, lundi / mercredi / vendredi, neuf semaines dont une manquée.
 * Les deux dernières séances de couché reproduisent l'exemple de référence :
 * 70 kg × 6 (540 points) puis 70 kg × 7 (558 points), « +18 pts au couché ».
 */
import { isNotNull } from 'drizzle-orm';
import { addDays, isoWeekday, startOfCivilDayUtc, weekStart, type CivilDate, type QuestSlot, type UtcMs } from '../engine';
import { backup, questCompletion, seenEvent, session, workoutSet } from '../db/schema';
import { manualClock } from '../platform/clock';
import { createContext, ServiceError, today, type ServiceContext } from './context';
import { allMessages, markSeen } from './events';
import { createProfile } from './profile';
import { recomputeDerived } from './derived';
import { syncTitles } from './titles';
import { clearUserData } from './transfer';

const WEEKS = 9;
const SKIPPED_WEEK = 4;
const STEP_G = 2500;

interface Lift {
  readonly exerciseId: string;
  readonly fromG: number;
  readonly toG: number;
  readonly reps: number;
  readonly warmup: boolean;
}

const DAY_A: readonly Lift[] = [
  { exerciseId: 'ex.bench.barbell', fromG: 57_500, toG: 70_000, reps: 6, warmup: true },
  { exerciseId: 'ex.squat.back', fromG: 75_000, toG: 95_000, reps: 5, warmup: true },
  { exerciseId: 'ex.row.barbell', fromG: 50_000, toG: 62_500, reps: 8, warmup: false },
];
const DAY_B: readonly Lift[] = [
  { exerciseId: 'ex.ohp.standing', fromG: 32_500, toG: 42_500, reps: 6, warmup: true },
  { exerciseId: 'ex.deadlift', fromG: 95_000, toG: 120_000, reps: 5, warmup: true },
  { exerciseId: 'ex.pullup', fromG: 0, toG: 0, reps: 6, warmup: false },
];

const stepped = (g: number) => Math.round(g / STEP_G) * STEP_G;

/** Jours de séance de la saison : lun/mer/ven depuis neuf semaines, sauf une semaine manquée, jusqu'à hier. */
export function demoSchedule(todayDate: CivilDate): CivilDate[] {
  const start = addDays(weekStart(todayDate), -7 * WEEKS);
  const days: CivilDate[] = [];
  for (let d = start; d < todayDate; d = addDays(d, 1)) {
    const week = Math.floor((Date.parse(d) - Date.parse(start)) / (7 * 86_400_000));
    if (week !== SKIPPED_WEEK && [1, 3, 5].includes(isoWeekday(d))) days.push(d);
  }
  return days;
}

/** Remplit la base de démo. Refuse de s'exécuter ailleurs que dans le fichier de démo. */
export async function resetDemo(ctx: ServiceContext, isDemo: boolean): Promise<string> {
  if (!isDemo) throw new ServiceError('invalidInput', 'La démo ne peut être générée que dans sa propre base.');
  const todayDate = today(ctx);
  const timeZone = ctx.clock.timeZone();
  await ctx.db.transaction(async (tx) => {
    await clearUserData(tx);
    await tx.delete(seenEvent);
    await tx.delete(backup).where(isNotNull(backup.id));
  });

  const days = demoSchedule(todayDate);
  const at = (day: CivilDate, hour: number) => (startOfCivilDayUtc(day, timeZone) + hour * 3_600_000) as UtcMs;
  const demo = createContext(ctx.db, manualClock(at(addDays(days[0]!, -1), 20), timeZone), ctx.config);

  const profileId = await createProfile(demo, {
    pseudo: 'Démo',
    unit: 'kg',
    weekdays: [1, 3, 5],
    equipment: ['barbell', 'rack', 'bench', 'dumbbells', 'pullupBar'],
    tracked: ['ex.bench.barbell', 'ex.squat.back', 'ex.deadlift', 'ex.ohp.standing', 'ex.row.barbell', 'ex.pullup'],
    bodyweightG: 80_000,
    penaltyMode: 'soft',
  });

  // Insertion groupée, puis un seul recalcul : la démo s'ouvre en moins d'une seconde.
  const benchDays = days.filter((_, i) => i % 2 === 0);
  const sessions: (typeof session.$inferInsert)[] = [];
  const sets: (typeof workoutSet.$inferInsert)[] = [];
  for (const [i, day] of days.entries()) {
    const lifts = i % 2 === 0 ? DAY_A : DAY_B;
    const progress = days.length === 1 ? 1 : i / (days.length - 1);
    const startedAtUtc = at(day, 17.5);
    const sessionId = ctx.newId();
    let t: number = startedAtUtc;
    let position = 0;
    const push = (exerciseId: string, kind: 'working' | 'warmup', loadG: number | null, reps: number, rpe: number | null) => {
      t += kind === 'warmup' ? 120_000 : 180_000;
      position += 1;
      sets.push({ id: ctx.newId(), sessionId, profileId, exerciseId, position, kind, loadG, reps, durationSec: null, rpe, note: null, loggedAtUtc: t, updatedAtUtc: t });
    };
    for (const lift of lifts) {
      let loadG = stepped(lift.fromG + (lift.toG - lift.fromG) * progress);
      let reps = lift.reps;
      if (lift.exerciseId === 'ex.bench.barbell') {
        // Exemple de référence sur les deux dernières séances de couché.
        const rank = benchDays.indexOf(day);
        loadG = Math.min(loadG, 67_500);
        if (rank === benchDays.length - 2) loadG = 70_000;
        if (rank === benchDays.length - 1) {
          loadG = 70_000;
          reps = 7;
        }
      }
      if (lift.exerciseId === 'ex.pullup') reps = 6 + Math.floor(progress * 3);
      if (lift.warmup) push(lift.exerciseId, 'warmup', stepped(loadG / 2), 8, null);
      for (let k = 0; k < 3; k++) push(lift.exerciseId, 'working', lift.exerciseId === 'ex.pullup' ? null : loadG, reps, k === 2 ? 8 : null);
    }
    const finishedAtUtc = t + 600_000;
    sessions.push({
      id: sessionId,
      profileId,
      startedAtUtc,
      finishedAtUtc,
      civilDate: day,
      timeZone,
      bodyweightG: 80_000,
      status: 'finished',
      origin: 'live',
      feeling: 3 + (i % 2),
      note: day === benchDays[benchDays.length - 1] ? 'Une répétition de plus au couché.' : null,
      currentExerciseId: null,
      finishKey: `demo-${day}`,
      updatedAtUtc: finishedAtUtc,
    });
  }
  // Registre fictif des directives : principale presque chaque jour (sauf la semaine manquée),
  // secondaire et optionnelle souvent, objectifs hebdomadaires tenus les semaines pleines.
  const rewards = ctx.config.questRules.rewards;
  const completions: (typeof questCompletion.$inferInsert)[] = [];
  const start = addDays(days[0]!, -1);
  const skippedFrom = addDays(weekStart(todayDate), -7 * (WEEKS - SKIPPED_WEEK));
  const skippedTo = addDays(skippedFrom, 6);
  const trainingDays = new Set(days);
  const complete = (day: CivilDate, slot: QuestSlot, templateId: string, xp: number, validation: 'log' | 'manual', periodKey: string = day) =>
    completions.push({
      questKey: `${profileId}|${periodKey}|${slot}`,
      profileId,
      questId: `demo:${periodKey}:${slot}`,
      templateId,
      slot,
      periodKey,
      civilDate: periodKey === day ? day : weekStart(day),
      completedAtUtc: at(day, 20),
      validation,
      rewardXp: xp,
    });
  let index = 0;
  for (let day = addDays(start, 1); day < todayDate; day = addDays(day, 1), index++) {
    if (day >= skippedFrom && day <= skippedTo) continue;
    const training = trainingDays.has(day);
    complete(day, 'main', training ? 'seance.terminer' : 'prochaine-seance', rewards.main, training ? 'log' : 'manual');
    if (index % 5 !== 0) complete(day, 'secondary', training ? 'groupe.series' : 'mobilite', rewards.secondary, training ? 'log' : 'manual');
    if (index % 2 === 0) complete(day, 'optional', training ? 'seance.ressenti' : 'sac-pret', rewards.optional, training ? 'log' : 'manual');
    if (isoWeekday(day) === 7 && addDays(day, -6) > start) {
      complete(day, 'weekly1', 'semaine.seances', rewards.weekly, 'log', `week:${weekStart(day)}`);
      complete(day, 'weekly2', 'semaine.principales', rewards.weekly, 'log', `week:${weekStart(day)}`);
    }
  }

  await ctx.db.transaction(async (tx) => {
    for (let i = 0; i < completions.length; i += 100) await tx.insert(questCompletion).values(completions.slice(i, i + 100));
    for (let i = 0; i < sessions.length; i += 100) await tx.insert(session).values(sessions.slice(i, i + 100));
    for (let i = 0; i < sets.length; i += 100) await tx.insert(workoutSet).values(sets.slice(i, i + 100));
    await recomputeDerived(tx, ctx, profileId);
  });

  await ctx.db.transaction((tx) => syncTitles(tx, ctx, profileId));
  // Toute la saison est déjà « vue », sauf le dernier sceau : la Vigie le montre à l'entrée.
  const messages = await allMessages(ctx, profileId);
  const lastRank = [...messages].reverse().find((m) => m.kind === 'seal');
  await markSeen(ctx, profileId, messages.filter((m) => m !== lastRank).map((m) => m.id));
  return profileId;
}
