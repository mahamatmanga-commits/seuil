/**
 * Exécution SQL synchrone sur une base SQLite WebAssembly (API oo1).
 * Le même code sert dans le Web Worker (base OPFS persistante) et dans les tests Node (base en mémoire).
 */
export type QueryMethod = 'run' | 'all' | 'values' | 'get';

export interface SqlRunner {
  /** Lignes en mode tableau, comme l'attend le pilote sqlite-proxy de Drizzle. */
  query(sql: string, params: readonly unknown[], method: QueryMethod): { rows: unknown };
  exec(sql: string): void;
  close(): void;
}

/** Sous-ensemble de l'API oo1.DB de @sqlite.org/sqlite-wasm utilisé ici. */
export interface Oo1Database {
  exec(options: { sql: string; bind?: unknown[]; returnValue: 'resultRows'; rowMode: 'array' }): unknown[][];
  exec(sql: string): unknown;
  close(): void;
}

export function oo1Runner(db: Oo1Database): SqlRunner {
  return {
    query(sql, params, method) {
      const rows = db.exec({ sql, bind: [...params], returnValue: 'resultRows', rowMode: 'array' });
      if (method === 'get') return { rows: rows[0] };
      if (method === 'run') return { rows: [] };
      return { rows };
    },
    exec(sql) {
      db.exec(sql);
    },
    close() {
      db.close();
    },
  };
}
