/**
 * Web Worker propriétaire de la base : SQLite WebAssembly persisté dans l'OPFS (VFS opfs-sahpool),
 * Drizzle par-dessus, puis les services. Les appels sont traités un par un, dans l'ordre :
 * deux opérations ne s'entrelacent jamais et chacune a sa propre transaction.
 */
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { oo1Runner, type Oo1Database, type SqlRunner } from '../db/runner';
import { bootServices, type Services } from '../services';
import { ServiceError } from '../services/context';
import { systemClock } from '../platform/clock';
import { DEMO_DATABASE, type WorkerRequest, type WorkerResponse } from './protocol';

type InitWithOptions = (options: { locateFile: (file: string) => string }) => ReturnType<typeof sqlite3InitModule>;

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse): void;
  location: Location;
};

let runner: SqlRunner | null = null;
let services: Services | null = null;
let queue: Promise<void> = Promise.resolve();
let pool: { OpfsSAHPoolDb: new (path: string) => unknown } | null = null;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function installPool() {
  const sqlite3 = await (sqlite3InitModule as unknown as InitWithOptions)({
    locateFile: (file) => new URL(`/${file}`, scope.location.origin).href,
  });
  // Un autre onglet peut encore libérer ses fichiers : quelques essais avant d'abandonner.
  let lastError: unknown = null;
  for (let attempt = 0; attempt < 15; attempt++) {
    try {
      return (await sqlite3.installOpfsSAHPoolVfs({ name: 'seuil', preserveOnInitFailure: true, forceReinitIfPreviouslyFailed: true } as never)) as never;
    } catch (error) {
      lastError = error;
      await sleep(200);
    }
  }
  throw lastError;
}

/** Ouvre (ou change de) fichier de base : vraies données ou démo, jamais les deux. */
async function open(database: string): Promise<void> {
  pool ??= await installPool();
  runner?.close();
  services = null;
  const db = new pool!.OpfsSAHPoolDb(`/${database}`) as unknown as Oo1Database;
  runner = oo1Runner(db);
  services = (await bootServices(runner, systemClock, undefined, undefined, { isDemo: database === DEMO_DATABASE })).services;
}

function toWorkerError(error: unknown) {
  if (error instanceof ServiceError) return { code: error.code, message: error.message, details: error.details };
  const message = error instanceof Error ? error.message : String(error);
  return { code: 'internal', message, details: [] };
}

scope.onmessage = (event) => {
  const request = event.data;
  queue = queue.then(async () => {
    try {
      let result: unknown = null;
      if (request.kind === 'open') await open(request.database);
      else if (request.kind === 'close') {
        runner?.close();
        runner = null;
        services = null;
      } else {
        if (services === null) throw new Error('Base non ouverte');
        const fn = services[request.method] as (...args: unknown[]) => Promise<unknown>;
        result = await fn(...request.args);
      }
      scope.postMessage({ id: request.id, ok: true, result });
    } catch (error) {
      scope.postMessage({ id: request.id, ok: false, error: toWorkerError(error) });
    }
  });
};
