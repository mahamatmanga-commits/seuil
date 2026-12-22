/**
 * Point d'entrée des services applicatifs. En production, ils tournent dans le Web Worker
 * et l'interface les appelle par RPC ; dans les tests, ils tournent directement en Node.
 */
import type { GameConfig } from '../config';
import { createDb } from '../db/client';
import { migrate } from '../db/migrate';
import type { SqlRunner } from '../db/runner';
import type { Clock } from '../platform/clock';
import { createContext, type ServiceContext } from './context';
import * as card from './card';
import * as demo from './demo';
import * as dungeons from './dungeons';
import * as titles from './titles';
import * as events from './events';
import * as exercises from './exercises';
import * as profile from './profile';
import * as quests from './quests';
import { seedReference } from './reference';
import * as sessions from './sessions';
import * as status from './status';
import * as transfer from './transfer';

/** Lie chaque service au contexte : l'interface n'a jamais accès à la base. */
export function createServices(ctx: ServiceContext, options: { readonly isDemo?: boolean } = {}) {
  const isDemo = options.isDemo === true;
  return {
    isDemo: async () => isDemo,
    resetDemo: () => demo.resetDemo(ctx, isDemo),
    pendingMessages: (profileId: string) => events.pendingMessages(ctx, profileId),
    getToday: (profileId: string) => quests.getToday(ctx, profileId),
    /** À l'ouverture : instantané du jour, tirage de la brèche, titres. */
    openApp: async (profileId: string) => {
      await status.refreshDaily(ctx, profileId);
      return ctx.db.transaction(async (tx) => {
        const portal = await quests.openPortal(tx, ctx, profileId);
        await titles.syncTitles(tx, ctx, profileId);
        return { portal };
      });
    },
    listDungeons: (profileId: string) => dungeons.listDungeons(ctx, profileId),
    enterDungeon: (profileId: string, dungeonId: string) => dungeons.enterDungeon(ctx, profileId, dungeonId),
    sessionDungeon: (sessionId: string) => dungeons.sessionDungeon(ctx, sessionId),
    listTitles: (profileId: string) => titles.listTitles(ctx, profileId),
    equipTitle: (profileId: string, titleId: string | null) => titles.equipTitle(ctx, profileId, titleId),
    validateQuest: (profileId: string, questId: string) => quests.validateQuest(ctx, profileId, questId),
    replaceQuest: (profileId: string, questId: string) => quests.replaceQuest(ctx, profileId, questId),
    setRestMode: (profileId: string, on: boolean) => quests.setRestMode(ctx, profileId, on),
    markSeen: (profileId: string, ids: readonly string[]) => events.markSeen(ctx, profileId, ids),

    getAppState: () => status.getAppState(ctx),
    refreshDaily: (profileId: string) => status.refreshDaily(ctx, profileId),
    getStatus: (profileId: string) => status.getStatus(ctx, profileId),
    listRecords: (profileId: string) => status.listRecords(ctx, profileId),
    rankCardSource: (profileId: string) => card.rankCardSource(ctx, profileId, isDemo),

    createProfile: (input: profile.ProfileInput) => profile.createProfile(ctx, input),
    getProfile: (profileId: string) => profile.getProfile(ctx, profileId),
    updateProfile: (profileId: string, patch: profile.ProfilePatch) => profile.updateProfile(ctx, profileId, patch),
    logBodyweight: (profileId: string, weightG: number) => profile.logBodyweight(ctx, profileId, weightG),
    setSessionBodyweight: (sessionId: string, weightG: number | null) => profile.setSessionBodyweight(ctx, sessionId, weightG),

    listExercises: (profileId: string, includeArchived?: boolean) => exercises.listExercises(ctx, profileId, includeArchived),
    createCustomExercise: (profileId: string, input: exercises.CustomExerciseInput) =>
      exercises.createCustomExercise(ctx, profileId, input),
    archiveExercise: (profileId: string, exerciseId: string, archived: boolean) =>
      exercises.archiveExercise(ctx, profileId, exerciseId, archived),

    startSession: (profileId: string, options?: sessions.StartOptions) => sessions.startSession(ctx, profileId, options),
    getActiveSession: (profileId: string) => sessions.getActiveSession(ctx, profileId),
    getSession: (sessionId: string) => sessions.getSession(ctx, sessionId),
    addSet: (sessionId: string, input: sessions.SetInput) => sessions.addSet(ctx, sessionId, input),
    updateSet: (setId: string, patch: sessions.SetPatch) => sessions.updateSet(ctx, setId, patch),
    deleteSet: (setId: string) => sessions.deleteSet(ctx, setId),
    previewSetChange: (setId: string, change: sessions.SetChange) => sessions.previewSetChange(ctx, setId, change),
    setCurrentExercise: (sessionId: string, exerciseId: string | null) => sessions.setCurrentExercise(ctx, sessionId, exerciseId),
    updateSessionInfo: (sessionId: string, info: { feeling?: number | null; note?: string | null }) =>
      sessions.updateSessionInfo(ctx, sessionId, info),
    discardSession: (sessionId: string) => sessions.discardSession(ctx, sessionId),
    deleteSession: (sessionId: string) => sessions.deleteSession(ctx, sessionId),
    finishSession: (sessionId: string, finishKey: string) => sessions.finishSession(ctx, sessionId, finishKey),
    getRecap: (sessionId: string) => sessions.getRecap(ctx, sessionId),
    lastPerformance: (profileId: string, exerciseId: string, excludeSessionId?: string | null) =>
      sessions.lastPerformance(ctx, profileId, exerciseId, excludeSessionId ?? null),
    listSessions: (profileId: string) => sessions.listSessions(ctx, profileId),

    exportJson: () => transfer.exportJson(ctx),
    validateImport: async (text: string) => {
      const check = await transfer.validateImport(ctx, text);
      return check.ok ? { ok: true as const, preview: check.preview } : check;
    },
    importReplace: (text: string) => transfer.importReplace(ctx, text),
    listBackups: () => transfer.listBackups(ctx),
    getBackup: (backupId: string) => transfer.getBackup(ctx, backupId),
  };
}

export type Services = ReturnType<typeof createServices>;
export type ServiceName = keyof Services;

/** Ouvre la base : migrations, données de référence, services prêts à l'emploi. */
export async function bootServices(
  runner: SqlRunner,
  clock: Clock,
  config?: GameConfig,
  newId?: () => string,
  options: { readonly isDemo?: boolean } = {},
) {
  migrate(runner);
  const ctx = createContext(createDb(runner), clock, config, newId);
  await seedReference(ctx);
  return { ctx, services: createServices(ctx, options) };
}
