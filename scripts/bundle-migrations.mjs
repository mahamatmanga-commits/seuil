// Regroupe les migrations SQL générées par drizzle-kit dans un module TypeScript,
// pour qu'elles soient embarquées dans l'application (et donc disponibles hors ligne).
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const dir = new URL('../lib/db/migrations/', import.meta.url);
const journal = JSON.parse(readFileSync(new URL('meta/_journal.json', dir), 'utf8'));
const migrations = journal.entries.map((entry) => {
  const sql = readFileSync(new URL(`${entry.tag}.sql`, dir), 'utf8');
  return {
    tag: entry.tag,
    hash: createHash('sha256').update(sql).digest('hex'),
    statements: sql.split('--> statement-breakpoint').map((s) => s.trim()).filter(Boolean),
  };
});
const out = `// Fichier généré par scripts/bundle-migrations.mjs : ne pas modifier à la main.
export interface BundledMigration {
  readonly tag: string;
  readonly hash: string;
  readonly statements: readonly string[];
}

export const MIGRATIONS: readonly BundledMigration[] = ${JSON.stringify(migrations, null, 2)};
`;
writeFileSync(new URL('../lib/db/migrations.generated.ts', import.meta.url), out);
console.log(`${migrations.length} migration(s) embarquée(s).`);
