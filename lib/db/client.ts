/**
 * Base Drizzle au-dessus d'un SqlRunner, via le pilote sqlite-proxy.
 * Les transactions passent par begin/commit/rollback sur l'unique connexion :
 * les services s'exécutent un par un dans une file, donc rien ne s'entrelace.
 */
import { drizzle, type SqliteRemoteDatabase } from 'drizzle-orm/sqlite-proxy';
import * as schema from './schema';
import type { SqlRunner } from './runner';

export type Db = SqliteRemoteDatabase<typeof schema>;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- contrat du pilote sqlite-proxy
export function createDb(runner: SqlRunner): Db {
  runner.exec('PRAGMA foreign_keys = ON;');
  return drizzle(async (sql, params, method) => runner.query(sql, params, method) as { rows: any[] }, { schema });
}

export { schema };
