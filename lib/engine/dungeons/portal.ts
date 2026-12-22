/**
 * Brèches : à l'ouverture de l'application, une chance sur vingt qu'un défi bonus apparaisse,
 * valable 24 h, XP double. Le tirage est déterministe par jour : rouvrir l'application ne le relance pas.
 * Le défi est déclaratif et faisable un jour sans entraînement.
 */
import type { CivilDate, UtcMs, Xp } from '../types';
import { fill } from '../text';
import { hash32 } from '../quests/hash';
import { dailyCandidates, dayFacts } from '../quests/daily';
import type { DailyContext, GeneratedQuest, QuestCatalog, QuestRules } from '../quests/types';

export interface PortalRules {
  readonly chanceOneIn: number;
  readonly durationHours: number;
  readonly xpMultiplier: number;
}

/** Une brèche s'ouvre-t-elle ce jour-là pour ce profil ? Un seul tirage par jour civil. */
export function portalOpens(profileId: string, date: CivilDate, chanceOneIn: number): boolean {
  return hash32(`portal|${profileId}|${date}`) % chanceOneIn === 0;
}

export function generatePortalQuest(
  ctx: DailyContext,
  catalog: QuestCatalog,
  rules: QuestRules,
  portal: PortalRules,
  openedAt: UtcMs,
  excludeTemplates: ReadonlySet<string>,
): GeneratedQuest | null {
  const facts = dayFacts(ctx, rules);
  const pool = dailyCandidates(ctx, facts, catalog, rules).filter(
    (c) => c.template.build.kind === 'declaration' && !c.template.sessionBound && !excludeTemplates.has(c.template.id),
  );
  if (pool.length === 0) return null;
  const key = (id: string) => hash32(`${ctx.profileId}|${ctx.date}|portal|${id}`);
  const pick = pool.reduce((a, b) => (key(a.template.id) <= key(b.template.id) ? a : b));
  return {
    id: `${ctx.profileId}:${ctx.date}:portal:0`,
    key: `${ctx.profileId}|${ctx.date}|portal`,
    profileId: ctx.profileId,
    periodKey: ctx.date,
    civilDate: ctx.date,
    slot: 'portal',
    reroll: 0,
    templateId: pick.template.id,
    type: pick.template.type,
    verification: 'declaration',
    condition: pick.condition,
    target: pick.target,
    rewardXp: (rules.rewards.secondary * portal.xpMultiplier) as Xp,
    deadlineUtc: (openedAt + portal.durationHours * 3_600_000) as UtcMs,
    title: fill(pick.template.text.title, pick.params),
    conditionText: fill(pick.template.text.condition, pick.params),
    reason: catalog.texts.portalReason,
    minutes: pick.template.minutes,
    sessionBound: false,
    stats: pick.template.stats,
  };
}
