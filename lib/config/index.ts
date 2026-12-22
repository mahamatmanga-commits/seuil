/**
 * Chargement et validation des fichiers de config/.
 *
 * Le moteur reçoit toujours sa configuration en paramètre ; ce module la lit, la valide
 * (forme et cohérence entre fichiers) et la convertit vers les types du moteur.
 * Un fichier invalide lève une ConfigError qui liste tous les problèmes.
 */
import { z } from 'zod';
import baremeJson from '../../config/bareme/v1.json';
import balanceJson from '../../config/balance.json';
import exercisesJson from '../../config/exercises.json';
import questsJson from '../../config/quests.json';
import loreJson from '../../config/lore.fr.json';
import themeJson from '../../config/theme.json';
import dungeonsJson from '../../config/dungeons.json';
import titlesJson from '../../config/titles.json';
import {
  EQUIPMENT,
  LOAD_MODES,
  MOVEMENT_PATTERNS,
  MUSCLE_GROUPS,
  STAT_IDS,
  TIERS,
  type BaremeConfig,
  type DungeonDef,
  type PortalRules,
  type TitleDef,
  type Equipment,
  type ExerciseCatalog,
  type ExerciseDef,
  type LevelCosts,
  type LoadCapRules,
  type MuscleGroup,
  type Points,
  type QuestCatalog,
  type QuestRules,
  type RecapTexts,
  type RustRules,
  type ScaleAnchor,
  type StandardDefinition,
  type StatRules,
  type Tier,
} from '../engine';

export class ConfigError extends Error {
  constructor(readonly issues: readonly string[]) {
    super(`Configuration invalide :\n- ${issues.join('\n- ')}`);
    this.name = 'ConfigError';
  }
}

const int = z.number().int();
const nonNegative = int.min(0);
const positive = int.min(1);
const text = z.string().min(1);
const tierRecord = z.object(Object.fromEntries(TIERS.map((t) => [t, nonNegative])) as Record<Tier, typeof nonNegative>);
const statId = z.enum(STAT_IDS);

/* ───────────────────────────── Barème ───────────────────────────── */

const baremeSchema = z.object({
  version: text,
  cap: positive,
  movementWindow: positive,
  rankThresholds: tierRecord,
  measure: z.object({
    kind: z.literal('loadRatio'),
    repsDivisor: positive,
    repsRange: z.object({ min: positive, max: positive }),
  }),
  standards: z
    .array(z.object({ id: text, label: text, bounds: z.array(nonNegative).length(TIERS.length + 1) }))
    .min(1),
  axes: z.array(z.object({ id: text, label: text, standards: z.array(text).min(1) })).min(1),
});

/* ───────────────────────────── Équilibrage ───────────────────────────── */

const balanceSchema = z.object({
  version: positive,
  level: z.object({ baseCost: positive, stepCost: nonNegative }),
  quests: z.object({
    rewards: z.object({ main: nonNegative, secondary: nonNegative, optional: nonNegative, weekly: nonNegative, penalty: nonNegative }),
    dailyXpCap: positive,
    maxDailyMinutes: positive,
    avoidRepeatDays: nonNegative,
    historyMinSessions: positive,
    comebackAfterDays: positive,
    penaltyMaxMinutes: positive,
  }),
  penalties: z.object({
    defaultMode: z.enum(['hard', 'soft']),
    rust: z.object({ graceDays: nonNegative, percentPerDay: int.min(0).max(100) }),
  }),
  guards: z.object({
    recoveryHours: positive,
    maxTrainingDaysPer7: int.min(1).max(6),
    maxLoadIncreasePercent: int.min(0).max(5),
    loadIncrementG: positive,
  }),
  stats: z.object({
    windowDays: positive,
    END: z.object({ targetWeeklyReps: positive }),
    VIT: z.object({
      targetSetsPerHour: positive,
      targetCardioMinutesPerWeek: positive,
      densityWeight: nonNegative,
      cardioWeight: nonNegative,
    }),
    CON: z.object({ windowWeeks: positive, regularityWeight: positive, recoveryWeight: positive, recoveryHours: positive }),
    VOL: z.object({ targetStreakDays: positive }),
    tieOrder: z.array(statId).length(STAT_IDS.length),
  }),
  portals: z.object({ chanceOneIn: positive, durationHours: positive, xpMultiplier: positive }),
  dungeons: z.object({ xpPerClear: nonNegative }),
  unlocks: z.object({ emblemPulse: positive }),
});

/* ───────────────────────────── Failles et titres ───────────────────────────── */

const tier = z.enum(TIERS);
const dungeonTest = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('maxReps'), exerciseId: text, clearReps: positive }),
  z.object({ kind: z.literal('hold'), exerciseId: text, clearSeconds: positive }),
  z.object({ kind: z.literal('density'), sets: positive, maxMinutes: positive }),
  z.object({ kind: z.literal('loadSet'), exerciseId: text, bodyweightMultipleCenti: positive, reps: positive }),
  z.object({ kind: z.literal('boss'), exerciseId: text, standardId: text }),
]);
const dungeonsSchema = z.object({
  texts: z.object({
    lock: z.object({ level: text, rank: text, equipment: text, bodyweight: text, noRecord: text, record: text }),
    target: z.object({ maxReps: text, hold: text, density: text, loadSet: text, boss: text }),
    result: z.object({ cleared: text, failed: text, bossCleared: text, bossFailed: text }),
    exam: text,
    examBody: text,
  }),
  dungeons: z
    .array(z.object({ id: text, name: text, category: statId, tier, minLevel: positive, test: dungeonTest, lore: text }))
    .min(1),
});
const titleCondition = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('streakDays'), min: positive }),
  z.object({ kind: z.literal('recordsInMonth'), min: positive }),
  z.object({ kind: z.literal('dungeonCategories') }),
  z.object({ kind: z.literal('trialFirstTry') }),
  z.object({ kind: z.literal('level'), min: positive }),
  z.object({ kind: z.literal('seal'), tier }),
  z.object({ kind: z.literal('sessions'), min: positive }),
  z.object({ kind: z.literal('portals'), min: positive }),
  z.object({ kind: z.literal('bossDefeated'), min: positive }),
  z.object({ kind: z.literal('weeksMet'), min: positive }),
]);
const titlesSchema = z.object({
  titles: z.array(z.object({ id: text, name: text, description: text, condition: titleCondition })).min(1),
});
export type DungeonTexts = z.infer<typeof dungeonsSchema>['texts'];

/* ───────────────────────────── Exercices ───────────────────────────── */

const groupLabel = z.object({ label: text, phrase: text, of: text });

const exercisesSchema = z.object({
  groups: z.object(Object.fromEntries(MUSCLE_GROUPS.map((g) => [g, groupLabel])) as Record<MuscleGroup, typeof groupLabel>),
  equipment: z.object(Object.fromEntries(EQUIPMENT.map((e) => [e, text])) as Record<Equipment, typeof text>),
  exercises: z
    .array(
      z.object({
        id: text,
        name: text,
        pattern: z.enum(MOVEMENT_PATTERNS),
        muscleGroups: z.array(z.enum(MUSCLE_GROUPS)),
        equipment: z.array(z.enum(EQUIPMENT)),
        loadMode: z.enum(LOAD_MODES),
        unilateral: z.boolean(),
        standardId: text.nullable(),
        variantOf: text.nullable(),
      }),
    )
    .min(20),
});

/* ───────────────────────────── Quêtes ───────────────────────────── */

const dayType = z.enum(['discovery', 'planned', 'plannedWithHistory', 'rest', 'comeback']);
const questType = z.enum(['training', 'habit', 'comparison', 'preparation']);
const questText = z.object({ title: text, condition: text, reason: text });

const dailyBuild = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('finishSession'), minSets: positive }),
  z.object({ kind: z.literal('groupSets'), sets: positive }),
  z.object({ kind: z.literal('exerciseReps'), sets: positive, defaultReps: positive }),
  z.object({ kind: z.literal('matchPrevious') }),
  z.object({ kind: z.literal('oneMoreRep') }),
  z.object({ kind: z.literal('rankedSet') }),
  z.object({ kind: z.literal('density'), maxMinutes: positive, minSets: positive }),
  z.object({ kind: z.literal('cardio'), minutes: positive }),
  z.object({ kind: z.literal('warmup'), count: positive }),
  z.object({ kind: z.literal('feeling') }),
  z.object({ kind: z.literal('backfill'), count: positive }),
  z.object({ kind: z.literal('declaration'), needsHistory: z.boolean() }),
]);

const weeklyBuild = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('weekSessions') }),
  z.object({ kind: z.literal('weekGroups'), count: positive }),
  z.object({ kind: z.literal('weekMainQuests'), count: positive }),
  z.object({ kind: z.literal('weekFeelings') }),
  z.object({ kind: z.literal('weekRankedMovements'), count: positive }),
]);

const questsSchema = z.object({
  texts: z.object({ weakestStat: text, unmeasuredStat: text, sinceDays: text, sinceNever: text, separator: text, portalReason: text }),
  daily: z
    .array(
      z.object({
        id: text,
        type: questType,
        slots: z.array(z.enum(['main', 'secondary', 'optional'])).min(1),
        dayTypes: z.array(dayType).min(1),
        firstOn: z.array(dayType).optional(),
        stats: z.array(statId),
        minLevel: positive,
        minutes: nonNegative,
        sessionBound: z.boolean(),
        penaltyEligible: z.boolean(),
        build: dailyBuild,
        text: questText,
      }),
    )
    .min(15),
  weekly: z
    .array(z.object({ id: text, type: questType, stats: z.array(statId), minLevel: positive, build: weeklyBuild, text: questText }))
    .min(2),
});

/* ───────────────────────────── Univers ───────────────────────────── */

const statLore = z.object({ label: text, name: text, description: text });

const loreSchema = z.object({
  app: z.object({ name: text, tagline: text }),
  entity: z.object({ name: text, short: text }),
  fiction: text,
  terms: z.record(z.string(), text),
  stats: z.object(Object.fromEntries(STAT_IDS.map((s) => [s, statLore])) as Record<(typeof STAT_IDS)[number], typeof statLore>),
  scoring: z.object({
    baremeLabel: text,
    notEvaluated: text,
    bodyweightMissing: text,
    awaiting: text,
    provisional: text,
    measures: text,
    doesNotMeasure: text,
  }),
  recap: z.object({
    first: text,
    moreRepsOne: text,
    moreRepsMany: text,
    moreLoad: text,
    same: text,
    other: text,
    firstScore: text,
    scoreUp: text,
    scoreDown: text,
    scoreSame: text,
    separator: text,
    movements: z.record(z.string(), text),
  }),
  loadModes: z.object(Object.fromEntries(LOAD_MODES.map((m) => [m, text])) as Record<(typeof LOAD_MODES)[number], typeof text>),
  explain: z.record(z.string(), text),
  system: z.record(z.string(), z.union([text, z.object({ title: text, body: text })])),
  card: z.object({
    heading: text,
    rank: text,
    rankDivision: text,
    noRank: text,
    points: text,
    provisional: text,
    seal: text,
    sealOn: text,
    noSeal: text,
    level: text,
    movement: text,
    movementLoad: text,
    notMeasured: text,
    bodyweight: text,
    note: text,
    demo: text,
    footer: text,
    alt: text,
  }),
});

/* ───────────────────────────── Thème ───────────────────────────── */

const color = z.string().regex(/^(#[0-9a-fA-F]{6}|rgba?\([\d\s.,]+\))$/, 'couleur hexadécimale ou rgba attendue');
const COLOR_KEYS = ['bg', 'bgGlow', 'panel', 'surface', 'line', 'text', 'muted', 'accent', 'accentDeep', 'ink', 'danger', 'seal', 'series'] as const;
const themeSchema = z.object({
  colors: z.object(Object.fromEntries(COLOR_KEYS.map((k) => [k, color])) as Record<(typeof COLOR_KEYS)[number], typeof color>),
  tiers: z.object(Object.fromEntries(TIERS.map((t) => [t, color])) as Record<Tier, typeof color>),
});
export type Theme = z.infer<typeof themeSchema>;

/* ───────────────────────────── Assemblage ───────────────────────────── */

export type Lore = z.infer<typeof loreSchema>;
export type Balance = z.infer<typeof balanceSchema>;

export interface GameConfig {
  readonly bareme: BaremeConfig;
  readonly balance: Balance;
  readonly exercises: ExerciseCatalog;
  readonly exerciseList: readonly ExerciseDef[];
  readonly equipmentLabels: Readonly<Record<Equipment, string>>;
  readonly questCatalog: QuestCatalog;
  readonly questRules: QuestRules;
  readonly statRules: StatRules;
  readonly rustRules: RustRules;
  readonly levelCosts: LevelCosts;
  readonly loadCapRules: LoadCapRules;
  readonly recapTexts: RecapTexts;
  readonly lore: Lore;
  readonly theme: Theme;
  readonly dungeons: readonly DungeonDef[];
  readonly dungeonTexts: DungeonTexts;
  readonly titles: readonly TitleDef[];
  readonly portalRules: PortalRules;
}

export interface RawConfig {
  readonly bareme: unknown;
  readonly balance: unknown;
  readonly exercises: unknown;
  readonly quests: unknown;
  readonly lore: unknown;
  readonly theme?: unknown;
  readonly dungeons?: unknown;
  readonly titles?: unknown;
}

function parse<T>(name: string, schema: z.ZodType<T>, value: unknown, issues: string[]): T | null {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  for (const issue of result.error.issues) issues.push(`${name} › ${issue.path.join('.') || '(racine)'} : ${issue.message}`);
  return null;
}

function duplicates(ids: readonly string[]): string[] {
  return ids.filter((id, i) => ids.indexOf(id) !== i);
}

export function buildGameConfig(raw: RawConfig): GameConfig {
  const issues: string[] = [];
  const bareme = parse('bareme', baremeSchema, raw.bareme, issues);
  const balance = parse('balance', balanceSchema, raw.balance, issues);
  const exercises = parse('exercises', exercisesSchema, raw.exercises, issues);
  const quests = parse('quests', questsSchema, raw.quests, issues);
  const lore = parse('lore', loreSchema, raw.lore, issues);
  const theme = parse('theme', themeSchema, raw.theme ?? themeJson, issues);
  const dungeons = parse('dungeons', dungeonsSchema, raw.dungeons ?? dungeonsJson, issues);
  const titles = parse('titles', titlesSchema, raw.titles ?? titlesJson, issues);
  if (!bareme || !balance || !exercises || !quests || !lore || !theme || !dungeons || !titles) throw new ConfigError(issues);

  // Barème : seuils et bornes strictement croissants, E à 0, références d'axes valides.
  const thresholds = TIERS.map((t) => bareme.rankThresholds[t]);
  if (thresholds[0] !== 0) issues.push('bareme › le seuil E doit valoir 0');
  thresholds.forEach((v, i) => {
    if (i > 0 && v <= thresholds[i - 1]!) issues.push(`bareme › seuil ${TIERS[i]} non croissant`);
  });
  if (thresholds[thresholds.length - 1]! >= bareme.cap) issues.push('bareme › le seuil SSS doit rester sous le plafond');
  if (bareme.measure.repsRange.min > bareme.measure.repsRange.max) issues.push('bareme › repsRange.min > repsRange.max');
  for (const s of bareme.standards) {
    if (s.bounds[0] !== 0) issues.push(`bareme › ${s.id} : la borne E doit valoir 0`);
    s.bounds.forEach((b, i) => {
      if (i > 0 && b <= s.bounds[i - 1]!) issues.push(`bareme › ${s.id} : bornes non croissantes`);
    });
  }
  const standardIds = bareme.standards.map((s) => s.id);
  for (const id of duplicates(standardIds)) issues.push(`bareme › mouvement en double : ${id}`);
  for (const axis of bareme.axes) {
    for (const id of axis.standards) if (!standardIds.includes(id)) issues.push(`bareme › axe ${axis.id} : mouvement inconnu ${id}`);
  }
  for (const id of duplicates(bareme.axes.map((a) => a.id))) issues.push(`bareme › axe en double : ${id}`);

  // Exercices : identifiants uniques, références valides.
  const exerciseIds = exercises.exercises.map((e) => e.id);
  for (const id of duplicates(exerciseIds)) issues.push(`exercises › exercice en double : ${id}`);
  for (const e of exercises.exercises) {
    if (e.standardId !== null && !standardIds.includes(e.standardId)) issues.push(`exercises › ${e.id} : barème inconnu ${e.standardId}`);
    if (e.variantOf !== null && !exerciseIds.includes(e.variantOf)) issues.push(`exercises › ${e.id} : variante de ${e.variantOf} inconnue`);
    if (e.pattern !== 'cardio' && e.muscleGroups.length === 0) issues.push(`exercises › ${e.id} : aucun groupe musculaire`);
  }

  // Quêtes : identifiants uniques ; une directive de zone rouge est courte et déclarative, jamais un effort physique.
  for (const id of duplicates([...quests.daily, ...quests.weekly].map((q) => q.id))) issues.push(`quests › modèle en double : ${id}`);
  for (const q of quests.daily) {
    if (q.penaltyEligible && (q.type === 'training' || q.build.kind !== 'declaration' || q.minutes > balance.quests.penaltyMaxMinutes)) {
      issues.push(`quests › ${q.id} : une directive de zone rouge doit être déclarative, courte et non physique`);
    }
    if (q.minutes > balance.quests.maxDailyMinutes) issues.push(`quests › ${q.id} : dépasse le temps quotidien maximal`);
  }
  for (const id of standardIds) {
    if (lore.recap.movements[id] === undefined) issues.push(`lore › recap.movements : ${id} manquant`);
  }
  for (const id of duplicates(dungeons.dungeons.map((d) => d.id))) issues.push(`dungeons › faille en double : ${id}`);
  for (const d of dungeons.dungeons) {
    if ('exerciseId' in d.test && !exerciseIds.includes(d.test.exerciseId)) issues.push(`dungeons › ${d.id} : exercice inconnu ${d.test.exerciseId}`);
    if (d.test.kind === 'boss' && !standardIds.includes(d.test.standardId)) issues.push(`dungeons › ${d.id} : barème inconnu ${d.test.standardId}`);
  }
  for (const id of duplicates(titles.titles.map((t) => t.id))) issues.push(`titles › titre en double : ${id}`);
  if (issues.length > 0) throw new ConfigError(issues);

  const standards: Record<string, StandardDefinition> = {};
  for (const s of bareme.standards) {
    const anchors: ScaleAnchor[] = s.bounds.map((bound, i) => ({
      tier: i < TIERS.length ? TIERS[i]! : 'CAP',
      points: (i < TIERS.length ? bareme.rankThresholds[TIERS[i]!] : bareme.cap) as Points,
      bound: bound as ScaleAnchor['bound'],
    }));
    standards[s.id] = { id: s.id as StandardDefinition['id'], label: s.label, measure: bareme.measure, anchors };
  }
  const baremeConfig: BaremeConfig = {
    version: bareme.version,
    standards,
    axes: bareme.axes.map((a) => ({
      id: a.id as BaremeConfig['axes'][number]['id'],
      label: a.label,
      standards: a.standards as unknown as BaremeConfig['axes'][number]['standards'],
    })),
    rankThresholds: bareme.rankThresholds as Record<Tier, Points>,
    movementWindow: bareme.movementWindow,
    cap: bareme.cap as Points,
  };

  const exerciseList = exercises.exercises.map((e) => ({ ...e, custom: false }) as unknown as ExerciseDef);
  const catalog: ExerciseCatalog = Object.fromEntries(exerciseList.map((e) => [e.id, e]));

  const questCatalog = {
    daily: quests.daily,
    weekly: quests.weekly,
    groups: exercises.groups,
    statLabels: Object.fromEntries(STAT_IDS.map((s) => [s, lore.stats[s].label])),
    texts: quests.texts,
  } as unknown as QuestCatalog;

  const questRules: QuestRules = {
    rewards: balance.quests.rewards,
    maxDailyMinutes: balance.quests.maxDailyMinutes,
    avoidRepeatDays: balance.quests.avoidRepeatDays,
    historyMinSessions: balance.quests.historyMinSessions,
    comebackAfterDays: balance.quests.comebackAfterDays,
    penaltyMaxMinutes: balance.quests.penaltyMaxMinutes,
    recoveryHours: balance.guards.recoveryHours,
    maxTrainingDaysPer7: balance.guards.maxTrainingDaysPer7,
    repsDivisor: bareme.measure.repsDivisor,
    maxRankedReps: bareme.measure.repsRange.max,
    statTieOrder: balance.stats.tieOrder,
  };

  return {
    bareme: baremeConfig,
    balance,
    exercises: catalog,
    exerciseList,
    equipmentLabels: exercises.equipment,
    questCatalog,
    questRules,
    statRules: balance.stats,
    rustRules: balance.penalties.rust,
    levelCosts: balance.level,
    loadCapRules: {
      maxIncreasePercent: balance.guards.maxLoadIncreasePercent,
      incrementG: balance.guards.loadIncrementG,
    },
    recapTexts: lore.recap,
    lore,
    theme,
    dungeons: dungeons.dungeons as unknown as DungeonDef[],
    dungeonTexts: dungeons.texts,
    titles: titles.titles as TitleDef[],
    portalRules: balance.portals,
  };
}

let cached: GameConfig | null = null;

/** Configuration livrée dans config/, validée une fois. */
export function loadGameConfig(): GameConfig {
  cached ??= buildGameConfig({
    bareme: baremeJson,
    balance: balanceJson,
    exercises: exercisesJson,
    quests: questsJson,
    lore: loreJson,
    theme: themeJson,
    dungeons: dungeonsJson,
    titles: titlesJson,
  });
  return cached;
}
