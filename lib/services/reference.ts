/**
 * Données de référence recopiées depuis config/ : bibliothèque d'exercices et bornes du barème.
 * Idempotent : relancé à chaque démarrage, il met à jour sans dupliquer.
 */
import { sql } from 'drizzle-orm';
import { exercise, standard, title } from '../db/schema';
import type { ServiceContext } from './context';

export async function seedReference(ctx: ServiceContext): Promise<void> {
  const { config, db } = ctx;
  await db.transaction(async (tx) => {
    for (const e of config.exerciseList) {
      const row = {
        id: e.id,
        profileId: null,
        name: e.name,
        pattern: e.pattern,
        muscleGroups: [...e.muscleGroups],
        equipment: [...e.equipment],
        loadMode: e.loadMode,
        unilateral: e.unilateral,
        rankable: e.standardId !== null,
        standardId: e.standardId,
        variantOf: e.variantOf,
        archived: false,
        createdAtUtc: 0,
      };
      await tx
        .insert(exercise)
        .values(row)
        .onConflictDoUpdate({
          target: exercise.id,
          set: {
            name: row.name,
            pattern: row.pattern,
            muscleGroups: row.muscleGroups,
            equipment: row.equipment,
            loadMode: row.loadMode,
            unilateral: row.unilateral,
            rankable: row.rankable,
            standardId: row.standardId,
            variantOf: row.variantOf,
          },
        });
    }
    for (const t of config.titles) {
      const row = { id: t.id, name: t.name, description: t.description, condition: t.condition as unknown as Record<string, unknown> };
      await tx.insert(title).values(row).onConflictDoUpdate({ target: title.id, set: { name: row.name, description: row.description, condition: row.condition } });
    }
    const version = config.bareme.version;
    await tx.delete(standard).where(sql`${standard.baremeVersion} = ${version}`);
    for (const def of Object.values(config.bareme.standards)) {
      for (const anchor of def.anchors) {
        await tx.insert(standard).values({
          id: `${version}:${def.id}:${anchor.tier}`,
          baremeVersion: version,
          standardKey: def.id,
          sex: null,
          ageBand: null,
          tier: anchor.tier,
          boundCenti: anchor.bound,
          points: anchor.points,
        });
      }
    }
  });
}
