/**
 * Applique les migrations embarquées, une seule fois chacune, dans une transaction.
 * Une migration déjà appliquée dont le contenu a changé est refusée : on ne réécrit pas l'historique.
 */
import type { SqlRunner } from './runner';
import { MIGRATIONS, type BundledMigration } from './migrations.generated';

export interface MigrationReport {
  readonly applied: readonly string[];
  readonly current: string;
}

export function migrate(runner: SqlRunner, migrations: readonly BundledMigration[] = MIGRATIONS): MigrationReport {
  runner.exec(
    'CREATE TABLE IF NOT EXISTS __seuil_migrations (tag TEXT PRIMARY KEY NOT NULL, hash TEXT NOT NULL, applied_at INTEGER NOT NULL);',
  );
  const done = new Map(
    (runner.query('SELECT tag, hash FROM __seuil_migrations', [], 'all').rows as [string, string][]).map(([tag, hash]) => [tag, hash]),
  );
  const applied: string[] = [];
  for (const m of migrations) {
    const previous = done.get(m.tag);
    if (previous !== undefined) {
      if (previous !== m.hash) throw new Error(`Migration ${m.tag} modifiée après application`);
      continue;
    }
    runner.exec('BEGIN');
    try {
      for (const statement of m.statements) runner.exec(statement);
      runner.query('INSERT INTO __seuil_migrations (tag, hash, applied_at) VALUES (?, ?, ?)', [m.tag, m.hash, 0], 'run');
      runner.exec('COMMIT');
    } catch (error) {
      runner.exec('ROLLBACK');
      throw error;
    }
    applied.push(m.tag);
  }
  return { applied, current: migrations[migrations.length - 1]?.tag ?? 'none' };
}
