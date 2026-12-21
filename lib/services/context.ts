/**
 * Contexte des services applicatifs : base, horloge injectable, configuration, générateur d'identifiants.
 * Les services tournent dans le Web Worker en production et en Node dans les tests.
 */
import type { CivilDate } from '../engine';
import { civilDateOf } from '../engine';
import { loadGameConfig, type GameConfig } from '../config';
import type { Db } from '../db/client';
import type { Clock } from '../platform/clock';
import { uuidv7 } from '../platform/ids';

/** Base ou transaction en cours : les deux exposent le même constructeur de requêtes. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
export type Q = Db | Tx;

export interface ServiceContext {
  readonly db: Db;
  readonly clock: Clock;
  readonly config: GameConfig;
  readonly newId: () => string;
}

export function createContext(db: Db, clock: Clock, config: GameConfig = loadGameConfig(), newId?: () => string): ServiceContext {
  return { db, clock, config, newId: newId ?? (() => uuidv7(clock.now())) };
}

export function today(ctx: ServiceContext, timeZone?: string): CivilDate {
  return civilDateOf(ctx.clock.now(), (timeZone ?? ctx.clock.timeZone()) as never);
}

export type ServiceErrorCode =
  | 'notFound'
  | 'invalidInput'
  | 'invalidPlanning'
  | 'sessionNotInProgress'
  | 'emptySession'
  | 'invalidImport';

/** Erreur métier : son code et son message traversent le Worker jusqu'à l'interface. */
export class ServiceError extends Error {
  constructor(
    readonly code: ServiceErrorCode,
    message: string,
    readonly details: readonly string[] = [],
  ) {
    super(message);
    this.name = 'ServiceError';
  }
}

export function assertFound<T>(value: T | undefined | null, what: string): T {
  if (value === undefined || value === null) throw new ServiceError('notFound', `${what} introuvable`);
  return value;
}
