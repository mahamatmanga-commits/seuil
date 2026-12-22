import { describe, expect, it } from 'vitest';
import { loadGameConfig } from '@/lib/config';
import { emblemShapes, pointsAttr, polygon, star } from '@/lib/card/emblem';
import { DEFAULT_CARD_OPTIONS, buildRankCard, cardFileName, fullDate, monthYear, type RankCardSource } from '@/lib/card/rank-card';

const texts = loadGameConfig().lore.card;

const source = (over: Partial<RankCardSource> = {}): RankCardSource => ({
  app: 'SEUIL',
  tagline: 'Chaque seuil se franchit deux fois.',
  pseudo: 'Arpenteur',
  title: 'Première trace',
  tier: 'B',
  division: 'II',
  points: 1234,
  provisional: false,
  seal: { tier: 'C', confirmedOn: '2026-12-14' },
  level: 7,
  movements: [
    { label: 'Développé couché', points: 412, best: '70 kg × 7' },
    { label: 'Squat', points: null, best: null },
    { label: 'Soulevé de terre', points: 455, best: null },
    { label: 'Développé militaire', points: 300, best: '45 kg × 5' },
    { label: 'Rowing', points: 280, best: '60 kg × 8' },
    { label: 'Tractions', points: 250, best: '0 kg × 8' },
  ],
  stats: [
    { id: 'FOR', label: 'FOR', value: 41 },
    { id: 'END', label: 'END', value: null },
    { id: 'VIT', label: 'VIT', value: 30 },
    { id: 'CON', label: 'CON', value: 75 },
    { id: 'VOL', label: 'VOL', value: 10 },
  ],
  bodyweight: '80 kg',
  lastNote: 'Épaule gauche   un peu raide.',
  today: '2026-12-22',
  bareme: 'Barème de jeu v1',
  isDemo: false,
  ...over,
});

describe('carte de rang : confidentialité par défaut', () => {
  it('masque le poids de corps, les dates précises, les notes et les charges', () => {
    const card = buildRankCard(source(), DEFAULT_CARD_OPTIONS, texts);
    expect(card.extras).toEqual([]);
    expect(card.dateText).toBe('décembre 2026');
    expect(card.sealText).toBe('Sceau C');
    expect(card.movements.map((m) => m.value)).toEqual(['412 pts', '455 pts', '300 pts', '280 pts']);
    for (const hidden of ['80 kg', '14', '22 décembre', 'raide', '70 kg', '× 7']) expect(card.alt).not.toContain(hidden);
    // Le pseudo et le titre, choisis pour être montrés, restent visibles.
    expect(card.alt).toContain('Arpenteur');
    expect(card.alt).toContain('Première trace');
    expect(card.alt).toBe(
      'Carte de rang SEUIL. Arpenteur. Première trace. Rang B · II, 1\u00a0234 pts. Sceau C. Niveau 7. Développé couché : 412 pts. Soulevé de terre : 455 pts. Développé militaire : 300 pts. Rowing : 280 pts. FOR 41, END non mesurée, VIT 30, CON 75, VOL 10. décembre 2026. Barème de jeu v1 · créée sur l’appareil, sans compte.'.replace('’', "'"),
    );
  });

  it('chaque élément sensible n’apparaît que sur demande explicite', () => {
    const all = { pseudo: true, title: true, loads: true, bodyweight: true, preciseDates: true, notes: true };
    const card = buildRankCard(source(), all, texts);
    expect(card.extras).toEqual(['Poids de corps : 80 kg', 'Note : « Épaule gauche un peu raide. »']);
    expect(card.dateText).toBe('22 décembre 2026');
    expect(card.sealText).toBe('Sceau C · scellé le 14 décembre 2026');
    expect(card.movements[0]).toEqual({ label: 'Développé couché', value: '412 pts · 70 kg × 7' });
    expect(card.movements[1]).toEqual({ label: 'Soulevé de terre', value: '455 pts' }); // pas de charge connue
    expect(card.alt).toContain('Poids de corps : 80 kg');
  });

  it('pseudo et titre se masquent aussi ; démo signalée ; note tronquée', () => {
    const card = buildRankCard(
      source({ isDemo: true, lastNote: 'x'.repeat(300) }),
      { ...DEFAULT_CARD_OPTIONS, pseudo: false, title: false, notes: true },
      texts,
    );
    expect(card.pseudo).toBeNull();
    expect(card.title).toBeNull();
    expect(card.alt).not.toContain('Arpenteur');
    expect(card.demo).toBe('Démo · saison fictive');
    expect(card.alt).toContain('Démo · saison fictive');
    expect(card.extras[0]!.length).toBeLessThan(140);
    expect(card.extras[0]).toContain('…');
  });

  it('sans mesure, sans sceau, sans poids ni note : la carte reste honnête', () => {
    const all = { pseudo: true, title: true, loads: true, bodyweight: true, preciseDates: true, notes: true };
    const card = buildRankCard(
      source({ tier: null, division: null, points: null, seal: null, title: null, movements: [], bodyweight: null, lastNote: '   ' }),
      all,
      texts,
    );
    expect(card.rankText).toBe('En attente de mesures');
    expect(card.pointsText).toBeNull();
    expect(card.sealText).toBe('Aucun sceau confirmé');
    expect(card.extras).toEqual([]);
    expect(buildRankCard(source({ lastNote: null }), all, texts).extras).toEqual(['Poids de corps : 80 kg']);
    expect(card.sealTier).toBeNull();
  });

  it('score provisoire, rang sans division, nom de fichier sans date ni pseudo', () => {
    const card = buildRankCard(source({ provisional: true, division: null, tier: 'SSS' }), DEFAULT_CARD_OPTIONS, texts);
    expect(card.rankText).toBe('Rang SSS');
    expect(card.pointsText).toBe('1\u00a0234 pts · provisoire');
    expect(cardFileName(card)).toBe('seuil-carte-de-rang-sss.png');
    expect(cardFileName({ tier: null })).toBe('seuil-carte-de-rang.png');
    expect(monthYear('2026-01-05')).toBe('janvier 2026');
    expect(fullDate('2026-01-05')).toBe('5 janvier 2026');
  });
});

describe('emblèmes de rang', () => {
  it('de plus en plus riches de E à SSS', () => {
    expect(emblemShapes(null).map((s) => s.kind)).toEqual(['outline']);
    expect(emblemShapes(null)[0]!.points).toHaveLength(6);
    expect(emblemShapes('E').map((s) => s.kind)).toEqual(['outline']);
    expect(emblemShapes('E')[0]!.points).toHaveLength(3);
    expect(emblemShapes('D').map((s) => s.kind)).toEqual(['outline', 'circle']);
    expect(emblemShapes('C').map((s) => s.kind)).toEqual(['outline', 'ring', 'circle']);
    expect(emblemShapes('SS').map((s) => s.kind)).toEqual(['outline', 'ring', 'ring', 'star', 'circle']);
    expect(emblemShapes('SS').find((s) => s.kind === 'star')!.points).toHaveLength(8);
    expect(emblemShapes('SSS').find((s) => s.kind === 'star')!.points).toHaveLength(16);
    expect(polygon(4, 10, 0)).toEqual([
      [60, 50],
      [50, 60],
      [40, 50],
      [50, 40],
    ]);
    expect(star(2, 10, 5)[0]).toEqual([50, 40]);
    expect(pointsAttr([[1, 2], [3, 4]])).toBe('1,2 3,4');
  });
});
