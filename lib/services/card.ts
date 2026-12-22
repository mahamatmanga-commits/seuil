/**
 * Données de la carte de rang. Tout est lu sur l'appareil ; le choix de ce qui apparaît sur
 * l'image (et les réglages par défaut qui masquent le sensible) est dans lib/card.
 */
import { and, desc, eq, isNotNull } from 'drizzle-orm';
import { compare, formatLoad, frac, STAT_IDS, type Grams } from '../engine';
import { personalRecord, session, workoutSet } from '../db/schema';
import type { RankCardSource } from '../card/rank-card';
import { today, type ServiceContext } from './context';
import { bodyweightOn, exerciseCatalog, getProfileRow } from './facts';
import { getStatus } from './status';

export async function rankCardSource(ctx: ServiceContext, profileId: string, isDemo: boolean): Promise<RankCardSource> {
  const day = today(ctx);
  const [status, prof, catalog, records, bodyweightG, sessionNotes, setNotes] = await Promise.all([
    getStatus(ctx, profileId),
    getProfileRow(ctx.db, profileId),
    exerciseCatalog(ctx.db, profileId),
    ctx.db
      .select()
      .from(personalRecord)
      .where(and(eq(personalRecord.profileId, profileId), eq(personalRecord.metric, 'index'), isNotNull(personalRecord.setId))),
    bodyweightOn(ctx.db, profileId, day),
    ctx.db
      .select({ note: session.note, at: session.startedAtUtc })
      .from(session)
      .where(and(eq(session.profileId, profileId), eq(session.status, 'finished'), isNotNull(session.note)))
      .orderBy(desc(session.startedAtUtc))
      .limit(1),
    ctx.db
      .select({ note: workoutSet.note, at: workoutSet.loggedAtUtc })
      .from(workoutSet)
      .innerJoin(session, eq(session.id, workoutSet.sessionId))
      .where(and(eq(workoutSet.profileId, profileId), eq(session.status, 'finished'), isNotNull(workoutSet.note)))
      .orderBy(desc(workoutSet.loggedAtUtc))
      .limit(1),
  ]);
  // Dernière note écrite, sur une série ou sur la séance.
  const notes = [...sessionNotes, ...setNotes].filter((n) => n.note !== null && n.note.trim() !== '').sort((a, b) => b.at - a.at);

  /** Meilleure série classée de chaque mouvement (tous exercices du même standard confondus). */
  const bestByStandard = new Map<string, { value: ReturnType<typeof frac>; text: string }>();
  for (const r of records) {
    const standardId = catalog[r.exerciseId]?.standardId;
    if (standardId === null || standardId === undefined || r.loadG === null || r.reps === null) continue;
    const value = frac(BigInt(r.valueNum), BigInt(r.valueDen));
    const current = bestByStandard.get(standardId);
    if (current === undefined || compare(value, current.value) > 0) {
      bestByStandard.set(standardId, { value, text: `${formatLoad(r.loadG as Grams, prof.unit)} × ${r.reps}` });
    }
  }

  return {
    app: ctx.config.lore.app.name,
    tagline: ctx.config.lore.app.tagline,
    pseudo: status.pseudo,
    title: status.title,
    tier: status.current?.tier ?? null,
    division: status.current?.division ?? null,
    points: status.global.points,
    provisional: status.global.status === 'provisional',
    seal: status.seal,
    level: status.level.level,
    movements: status.movements.map((m) => ({ label: m.label, points: m.points, best: bestByStandard.get(m.id)?.text ?? null })),
    stats: STAT_IDS.map((id) => ({ id, label: status.statInfo[id].label, value: status.stats[id] })),
    bodyweight: bodyweightG === null ? null : formatLoad(bodyweightG as Grams, prof.unit),
    lastNote: notes[0]?.note ?? null,
    today: day,
    bareme: status.baremeLabel,
    isDemo,
  };
}
