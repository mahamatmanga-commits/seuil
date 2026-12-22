/**
 * Carte de rang partageable : ce qu'elle montre, selon les choix de confidentialité.
 *
 * Garde-fou : par défaut, la carte masque le poids de corps, les dates précises et les notes
 * privées. Elle masque aussi les charges : avec les scores, elles permettraient d'estimer le
 * poids de corps (le barème normalise la force par le poids). Pur : aucune dépendance au DOM.
 */
import { fill } from '../engine/text';
import type { StatId, Tier } from '../engine';

export interface RankCardSource {
  readonly app: string;
  readonly tagline: string;
  readonly pseudo: string;
  readonly title: string | null;
  readonly tier: Tier | null;
  readonly division: string | null;
  readonly points: number | null;
  readonly provisional: boolean;
  readonly seal: { readonly tier: Tier; readonly confirmedOn: string } | null;
  readonly level: number;
  /** Mouvements classés ; best : meilleure série, déjà formatée (« 70 kg × 7 »). */
  readonly movements: readonly { readonly label: string; readonly points: number | null; readonly best: string | null }[];
  readonly stats: readonly { readonly id: StatId; readonly label: string; readonly value: number | null }[];
  /** Poids de corps formaté, ou null s'il n'est pas renseigné. */
  readonly bodyweight: string | null;
  /** Note de la dernière séance qui en porte une. */
  readonly lastNote: string | null;
  /** Date civile du jour, AAAA-MM-JJ. */
  readonly today: string;
  readonly bareme: string;
  readonly isDemo: boolean;
}

export interface RankCardOptions {
  readonly pseudo: boolean;
  readonly title: boolean;
  readonly loads: boolean;
  readonly bodyweight: boolean;
  readonly preciseDates: boolean;
  readonly notes: boolean;
}

/** Réglages par défaut : rien de sensible ne sort sans un choix explicite. */
export const DEFAULT_CARD_OPTIONS: RankCardOptions = {
  pseudo: true,
  title: true,
  loads: false,
  bodyweight: false,
  preciseDates: false,
  notes: false,
};

export interface RankCardTexts {
  readonly rank: string;
  readonly rankDivision: string;
  readonly noRank: string;
  readonly points: string;
  readonly provisional: string;
  readonly seal: string;
  readonly sealOn: string;
  readonly noSeal: string;
  readonly level: string;
  readonly movement: string;
  readonly movementLoad: string;
  readonly notMeasured: string;
  readonly bodyweight: string;
  readonly note: string;
  readonly demo: string;
  readonly footer: string;
  readonly alt: string;
}

export interface RankCardModel {
  readonly app: string;
  readonly tagline: string;
  readonly pseudo: string | null;
  readonly title: string | null;
  readonly tier: Tier | null;
  readonly rankText: string;
  readonly pointsText: string | null;
  readonly sealTier: Tier | null;
  readonly sealText: string;
  readonly levelText: string;
  readonly movements: readonly { readonly label: string; readonly value: string }[];
  readonly stats: readonly { readonly id: StatId; readonly label: string; readonly value: number | null; readonly valueText: string }[];
  /** Lignes facultatives : poids de corps, note. */
  readonly extras: readonly string[];
  readonly dateText: string;
  readonly footer: string;
  readonly demo: string | null;
  /** Texte de remplacement de l'image : tout ce que la carte montre, rien de plus. */
  readonly alt: string;
}

const MAX_MOVEMENTS = 4;
const MAX_NOTE = 120;

const civilUtc = (civil: string) => {
  const [y, m, d] = civil.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
};

/** « décembre 2026 » : le mois suffit à situer la carte sans dater une séance. */
export const monthYear = (civil: string) => civilUtc(civil).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** « 22 décembre 2026 ». */
export const fullDate = (civil: string) => civilUtc(civil).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Séparateur des milliers : espace insécable ordinaire, présente dans toutes les polices. */
const points = (n: number) => new Intl.NumberFormat('fr-FR').format(n).replace(/\s/g, '\u00a0');

function shorten(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length <= max ? flat : `${flat.slice(0, max - 1).trimEnd()}…`;
}

export function buildRankCard(source: RankCardSource, options: RankCardOptions, texts: RankCardTexts): RankCardModel {
  const pseudo = options.pseudo ? source.pseudo : null;
  const title = options.title ? source.title : null;
  const rankText =
    source.tier === null
      ? texts.noRank
      : source.division === null
        ? fill(texts.rank, { tier: source.tier })
        : fill(texts.rankDivision, { tier: source.tier, division: source.division });
  const pointsText = source.points === null ? null : fill(source.provisional ? texts.provisional : texts.points, { points: points(source.points) });
  const sealText =
    source.seal === null
      ? texts.noSeal
      : options.preciseDates
        ? fill(texts.sealOn, { tier: source.seal.tier, date: fullDate(source.seal.confirmedOn) })
        : fill(texts.seal, { tier: source.seal.tier });
  const movements = source.movements
    .filter((m): m is typeof m & { points: number } => m.points !== null)
    .slice(0, MAX_MOVEMENTS)
    .map((m) => ({
      label: m.label,
      value: options.loads && m.best !== null ? fill(texts.movementLoad, { points: points(m.points), best: m.best }) : fill(texts.movement, { points: points(m.points) }),
    }));
  const stats = source.stats.map((s) => ({ ...s, valueText: s.value === null ? texts.notMeasured : String(s.value) }));
  const extras: string[] = [];
  if (options.bodyweight && source.bodyweight !== null) extras.push(fill(texts.bodyweight, { weight: source.bodyweight }));
  if (options.notes && source.lastNote !== null && source.lastNote.trim() !== '') extras.push(fill(texts.note, { note: shorten(source.lastNote, MAX_NOTE) }));
  const dateText = options.preciseDates ? fullDate(source.today) : monthYear(source.today);
  const levelText = fill(texts.level, { level: source.level });
  const footer = fill(texts.footer, { bareme: source.bareme });
  const demo = source.isDemo ? texts.demo : null;

  const alt = [
    fill(texts.alt, { app: source.app }),
    demo,
    pseudo,
    title,
    [rankText, pointsText].filter((x) => x !== null).join(', '),
    sealText,
    levelText,
    ...movements.map((m) => `${m.label} : ${m.value}`),
    stats.map((s) => `${s.label} ${s.valueText}`).join(', '),
    ...extras,
    dateText,
    footer,
  ]
    .filter((x): x is string => x !== null && x !== '')
    .map((x) => x.replace(/\.+$/, ''))
    .join('. ')
    .concat('.');

  return {
    app: source.app,
    tagline: source.tagline,
    pseudo,
    title,
    tier: source.tier,
    rankText,
    pointsText,
    sealTier: source.seal?.tier ?? null,
    sealText,
    levelText,
    movements,
    stats,
    extras,
    dateText,
    footer,
    demo,
    alt,
  };
}

/** Nom du fichier exporté : ni date, ni pseudo, pour ne rien révéler par le nom. */
export function cardFileName(model: Pick<RankCardModel, 'tier'>): string {
  return `seuil-carte-de-rang${model.tier === null ? '' : `-${model.tier.toLowerCase()}`}.png`;
}
