/**
 * Base SQLite WebAssembly en mémoire, pour les tests Node (et la démo si besoin).
 * Même moteur SQLite et même pilote que dans le navigateur ; seule la persistance diffère.
 */
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { oo1Runner, type Oo1Database, type SqlRunner } from './runner';

let modulePromise: ReturnType<typeof sqlite3InitModule> | null = null;

export async function openMemoryRunner(): Promise<SqlRunner> {
  modulePromise ??= sqlite3InitModule();
  const sqlite3 = await modulePromise;
  return oo1Runner(new sqlite3.oo1.DB(':memory:', 'c') as unknown as Oo1Database);
}
