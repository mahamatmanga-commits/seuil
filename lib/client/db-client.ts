/**
 * Client de la base, côté interface : chaque appel de service part dans le Worker et revient typé.
 */
import type { ServiceName, Services } from '../services';
import type { WorkerError, WorkerRequest, WorkerResponse } from '../worker/protocol';

export class DbCallError extends Error {
  readonly code: string;
  readonly details: readonly string[];
  constructor(error: WorkerError) {
    super(error.message);
    this.name = 'DbCallError';
    this.code = error.code;
    this.details = error.details;
  }
}

type Pending = { resolve: (value: unknown) => void; reject: (error: unknown) => void };

export class DbClient {
  private readonly worker: Worker;
  private readonly pending = new Map<number, Pending>();
  private seq = 0;

  constructor() {
    this.worker = new Worker(new URL('../worker/db.worker.ts', import.meta.url), { type: 'module', name: 'seuil-db' });
    this.worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const response = event.data;
      const pending = this.pending.get(response.id);
      if (pending === undefined) return;
      this.pending.delete(response.id);
      if (response.ok) pending.resolve(response.result);
      else pending.reject(new DbCallError(response.error));
    };
    this.worker.onerror = (event) => {
      for (const p of this.pending.values()) p.reject(new Error(event.message || 'Erreur du Worker'));
      this.pending.clear();
    };
  }

  private send(request: Omit<WorkerRequest, 'id'> & { kind: WorkerRequest['kind'] }): Promise<unknown> {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ ...request, id });
    });
  }

  open(database: string): Promise<void> {
    return this.send({ kind: 'open', database } as never) as Promise<void>;
  }

  call<K extends ServiceName>(method: K, ...args: Parameters<Services[K]>): Promise<Awaited<ReturnType<Services[K]>>> {
    return this.send({ kind: 'call', method, args } as never) as Promise<Awaited<ReturnType<Services[K]>>>;
  }

  async close(): Promise<void> {
    try {
      await this.send({ kind: 'close' } as never);
    } finally {
      this.worker.terminate();
    }
  }

  terminate(): void {
    this.worker.terminate();
    for (const p of this.pending.values()) p.reject(new Error('Base fermée'));
    this.pending.clear();
  }
}
