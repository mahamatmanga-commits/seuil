import { describe, expect, it } from 'vitest';
import baremeJson from '@/config/bareme/v1.json';
import balanceJson from '@/config/balance.json';
import exercisesJson from '@/config/exercises.json';
import questsJson from '@/config/quests.json';
import loreJson from '@/config/lore.fr.json';
import { ConfigError, buildGameConfig, loadGameConfig } from '@/lib/config';

const raw = { bareme: baremeJson, balance: balanceJson, exercises: exercisesJson, quests: questsJson, lore: loreJson };
const clone = <T,>(v: T): T => structuredClone(v);

function issues(mutate: (r: ReturnType<typeof clone<typeof raw>>) => void): readonly string[] {
  const r = clone(raw);
  mutate(r);
  try {
    buildGameConfig(r);
  } catch (e) {
    expect(e).toBeInstanceOf(ConfigError);
    return (e as ConfigError).issues;
  }
  return [];
}

describe('configuration livrée', () => {
  const cfg = loadGameConfig();

  it('est valide et chargée une seule fois', () => {
    expect(loadGameConfig()).toBe(cfg);
    expect(cfg.bareme.version).toBe('v1');
  });

  it('au moins vingt exercices et quinze modèles de quêtes', () => {
    expect(cfg.exerciseList.length).toBeGreaterThanOrEqual(20);
    expect(cfg.questCatalog.daily.length).toBeGreaterThanOrEqual(15);
    expect(cfg.questCatalog.weekly.length).toBeGreaterThanOrEqual(2);
  });

  it('exactement quatre mouvements classés en v1, sur trois axes', () => {
    expect(Object.keys(cfg.bareme.standards).sort()).toEqual(['bench.barbell', 'deadlift.conventional', 'ohp.standing', 'squat.back']);
    expect(cfg.bareme.axes.map((a) => a.id)).toEqual(['push', 'squat', 'hinge']);
    expect(cfg.exerciseList.filter((e) => e.standardId !== null)).toHaveLength(4);
  });

  it('bornes du barème v1 telles que spécifiées', () => {
    const bounds = (id: string) => cfg.bareme.standards[id]!.anchors.map((a) => a.bound);
    expect(bounds('bench.barbell')).toEqual([0, 40, 65, 90, 115, 140, 165, 190, 210]);
    expect(bounds('squat.back')).toEqual([0, 60, 90, 120, 150, 180, 215, 250, 280]);
    expect(bounds('deadlift.conventional')).toEqual([0, 75, 110, 145, 180, 215, 250, 285, 310]);
    expect(bounds('ohp.standing')).toEqual([0, 25, 40, 55, 70, 85, 100, 115, 125]);
    expect(cfg.bareme.standards['bench.barbell']!.anchors.map((a) => a.points)).toEqual([0, 150, 300, 450, 600, 750, 875, 975, 1000]);
  });

  it('récompenses : 70 XP par jour au maximum, deux hebdomadaires à 50, pénalités dures par défaut', () => {
    const r = cfg.questRules.rewards;
    expect(r.main + r.secondary + r.optional).toBe(70);
    expect(cfg.balance.quests.dailyXpCap).toBe(70);
    expect(r.weekly).toBe(50);
    expect(cfg.balance.penalties.defaultMode).toBe('hard');
  });

  it('aucun emoji dans les textes de jeu', () => {
    const text = JSON.stringify([questsJson, loreJson, exercisesJson]);
    expect(text).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});

describe('configuration invalide : refusée avec la liste des problèmes', () => {
  it('forme incorrecte', () => {
    expect(issues((r) => ((r.bareme as { cap: unknown }).cap = 'mille'))).toEqual([expect.stringContaining('bareme › cap')]);
    expect(issues((r) => ((r.lore as { app: unknown }).app = {}))[0]).toContain('lore › app');
  });

  it('seuils et bornes incohérents', () => {
    const found = issues((r) => {
      r.bareme.rankThresholds.E = 10;
      r.bareme.rankThresholds.C = 100;
      r.bareme.rankThresholds.SSS = 1000;
      r.bareme.measure.repsRange.min = 11;
      r.bareme.standards[0]!.bounds = [5, 40, 30, 90, 115, 140, 165, 190, 210];
      r.bareme.standards.push(clone(r.bareme.standards[1]!));
      r.bareme.axes[0]!.standards.push('inconnu');
      r.bareme.axes.push(clone(r.bareme.axes[1]!));
    });
    for (const fragment of ['seuil E', 'seuil C non croissant', 'sous le plafond', 'repsRange', 'borne E', 'bornes non croissantes', 'mouvement en double', 'mouvement inconnu', 'axe en double']) {
      expect(found.some((i) => i.includes(fragment)), fragment).toBe(true);
    }
  });

  it('références d’exercices et règles des quêtes', () => {
    const found = issues((r) => {
      r.exercises.exercises.push(clone(r.exercises.exercises[0]!));
      (r.exercises.exercises[1] as { standardId: string | null }).standardId = 'inconnu';
      (r.exercises.exercises[2] as { variantOf: string | null }).variantOf = 'ex.absent';
      (r.exercises.exercises[3] as { muscleGroups: string[] }).muscleGroups = [];
      r.quests.daily.push(clone(r.quests.daily[0]!));
      (r.quests.daily[1] as { penaltyEligible: boolean }).penaltyEligible = true;
      (r.quests.daily[2] as { minutes: number }).minutes = 90;
      delete (r.lore.recap.movements as Record<string, string>)['ohp.standing'];
    });
    for (const fragment of ['exercice en double', 'barème inconnu', 'variante', 'aucun groupe', 'modèle en double', 'zone rouge', 'temps quotidien', 'recap.movements']) {
      expect(found.some((i) => i.includes(fragment)), fragment).toBe(true);
    }
  });
});
