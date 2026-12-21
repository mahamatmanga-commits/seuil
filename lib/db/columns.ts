/**
 * Colonnes neutres du schéma métier.
 *
 * C'est le SEUL fichier qui importe le dialecte SQLite de Drizzle. Le schéma n'utilise que ces
 * helpers, qui ont tous un équivalent direct en Postgres :
 *   id / text      → text
 *   int / grams    → integer
 *   utcMs          → bigint
 *   civilDate      → date (ou text 'AAAA-MM-JJ')
 *   bool           → boolean
 *   json           → jsonb
 * Migrer vers Postgres revient à réécrire ce fichier avec drizzle-orm/pg-core.
 */
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const table = sqliteTable;
export { index, primaryKey, uniqueIndex };

/** Identifiant UUID v7, généré côté client. */
export const id = (name: string) => text(name);
export const str = (name: string) => text(name);
/** Entier sûr (nombre de répétitions, position, points…). */
export const int = (name: string) => integer(name, { mode: 'number' });
/** Masse en grammes entiers. */
export const grams = (name: string) => integer(name, { mode: 'number' });
/** Instant en millisecondes UTC. */
export const utcMs = (name: string) => integer(name, { mode: 'number' });
/** Date civile 'AAAA-MM-JJ'. */
export const civilDate = (name: string) => text(name);
export const bool = (name: string) => integer(name, { mode: 'boolean' });
export const json = <T>(name: string) => text(name, { mode: 'json' }).$type<T>();
export const enumText = <const T extends readonly [string, ...string[]]>(name: string, values: T) =>
  text(name, { enum: values });
