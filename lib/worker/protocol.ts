/**
 * Messages entre l'interface et le Web Worker qui possède la base.
 */
import type { ServiceName } from '../services';

/** Deux fichiers de base distincts : les vraies données et la démo ne se croisent jamais. */
export const REAL_DATABASE = 'seuil.sqlite3';
export const DEMO_DATABASE = 'demo.sqlite3';

export type WorkerRequest =
  | { readonly kind: 'open'; readonly id: number; readonly database: string }
  | { readonly kind: 'call'; readonly id: number; readonly method: ServiceName; readonly args: readonly unknown[] }
  | { readonly kind: 'close'; readonly id: number };

export interface WorkerError {
  readonly code: string;
  readonly message: string;
  readonly details: readonly string[];
}

export type WorkerResponse =
  | { readonly id: number; readonly ok: true; readonly result: unknown }
  | { readonly id: number; readonly ok: false; readonly error: WorkerError };
