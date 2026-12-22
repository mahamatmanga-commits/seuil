/**
 * Validations : déclaratives et horodatées, les manuelles identifiées comme telles.
 * Idempotentes : une clé (profil, période, emplacement) ne rapporte qu'une fois,
 * même après un double clic, une reconnexion, deux onglets ou un remplacement.
 */
import type { CivilDate, UtcMs, Xp } from '../types';
import type { XpAward, XpSource } from '../progression/xp';
import type { GeneratedQuest, QuestSlot } from './types';

export type ValidationKind = 'log' | 'manual';

export interface QuestCompletion {
  readonly key: string;
  readonly questId: string;
  readonly templateId: string;
  readonly slot: QuestSlot;
  readonly periodKey: string;
  readonly civilDate: CivilDate;
  readonly completedAtUtc: UtcMs;
  readonly validation: ValidationKind;
  readonly rewardXp: Xp;
}

export function sourceOf(slot: QuestSlot): XpSource {
  if (slot === 'penalty' || slot === 'portal') return slot;
  return slot === 'weekly1' || slot === 'weekly2' ? 'weekly' : 'daily';
}

export interface CompletionResult {
  readonly ledger: readonly QuestCompletion[];
  /** false : déjà acquise, rien n'est ajouté. */
  readonly created: boolean;
  readonly completion: QuestCompletion;
}

export function completeQuest(
  ledger: readonly QuestCompletion[],
  quest: GeneratedQuest,
  at: UtcMs,
  validation: ValidationKind,
): CompletionResult {
  const existing = ledger.find((c) => c.key === quest.key);
  if (existing !== undefined) return { ledger, created: false, completion: existing };
  const completion: QuestCompletion = {
    key: quest.key,
    questId: quest.id,
    templateId: quest.templateId,
    slot: quest.slot,
    periodKey: quest.periodKey,
    civilDate: quest.civilDate,
    completedAtUtc: at,
    validation,
    rewardXp: quest.rewardXp,
  };
  return { ledger: [...ledger, completion], created: true, completion };
}

export function isCompleted(ledger: readonly QuestCompletion[], quest: GeneratedQuest): boolean {
  return ledger.some((c) => c.key === quest.key);
}

export function xpAwardsFrom(ledger: readonly QuestCompletion[]): XpAward[] {
  return ledger.map((c) => ({ key: c.key, source: sourceOf(c.slot), civilDate: c.civilDate, xp: c.rewardXp }));
}

/** Jours où la directive principale a été accomplie (série VOL, objectif hebdomadaire). */
export function mainCompletedDays(ledger: readonly QuestCompletion[]): Set<CivilDate> {
  return new Set(ledger.filter((c) => c.slot === 'main').map((c) => c.civilDate));
}
