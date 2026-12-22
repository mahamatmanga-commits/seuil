/**
 * Dessin de la carte de rang sur un canvas, entièrement sur l'appareil (aucun service externe).
 * Le contenu vient de buildRankCard : ce module ne décide pas de ce qui est montré.
 */
import type { RankCardModel } from '@/lib/card/rank-card';
import { emblemShapes } from '@/lib/card/emblem';
import type { Tier } from '@/lib/engine';

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;

export interface CardTheme {
  readonly colors: Readonly<Record<'bg' | 'bgGlow' | 'surface' | 'line' | 'text' | 'muted' | 'accent' | 'seal' | 'series', string>>;
  readonly tiers: Readonly<Record<Tier, string>>;
}

const CONDENSED = '"Barlow Condensed", "Barlow", sans-serif';
const SANS = '"Barlow", sans-serif';
const PAD = 84;

/** Charge les polices avant de dessiner : sinon le canvas prend une police de secours. */
export async function loadCardFonts(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  await Promise.all(
    [`700 120px ${CONDENSED}`, `600 60px ${CONDENSED}`, `500 30px ${CONDENSED}`, `400 30px ${SANS}`, `500 30px ${SANS}`, `600 40px ${SANS}`].map((f) =>
      document.fonts.load(f).catch(() => []),
    ),
  );
}

function spaced(ctx: CanvasRenderingContext2D, px: number) {
  if ('letterSpacing' in ctx) (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${px}px`;
}

/** Écrit sur une ligne, en réduisant la taille jusqu'à tenir dans la largeur donnée. */
function fitText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth: number, weight: number, size: number, family: string, minSize = 18) {
  let s = size;
  ctx.font = `${weight} ${s}px ${family}`;
  while (ctx.measureText(text).width > maxWidth && s > minSize) {
    s -= 2;
    ctx.font = `${weight} ${s}px ${family}`;
  }
  let shown = text;
  while (ctx.measureText(shown).width > maxWidth && shown.length > 1) shown = `${shown.slice(0, -2)}…`;
  ctx.fillText(shown, x, y);
}

/** Coupe un texte en lignes qui tiennent dans la largeur (au plus maxLines). */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const next = line === '' ? word : `${line} ${word}`;
    if (ctx.measureText(next).width <= maxWidth || line === '') line = next;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line !== '') lines.push(line);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    kept[maxLines - 1] = `${kept[maxLines - 1]!.replace(/\s*\S*$/, '')}…`;
    return kept;
  }
  return lines;
}

function bevelPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, cut: number) {
  ctx.beginPath();
  ctx.moveTo(x + cut, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h - cut);
  ctx.lineTo(x + w - cut, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + cut);
  ctx.closePath();
}

function sectionTitle(ctx: CanvasRenderingContext2D, theme: CardTheme, text: string, y: number) {
  ctx.fillStyle = theme.colors.accent;
  ctx.font = `600 26px ${CONDENSED}`;
  spaced(ctx, 6);
  ctx.textAlign = 'left';
  ctx.fillText(text.toUpperCase(), PAD, y);
  spaced(ctx, 0);
  ctx.strokeStyle = theme.colors.line;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(PAD, y + 16);
  ctx.lineTo(CARD_WIDTH - PAD, y + 16);
  ctx.stroke();
}

function drawEmblem(ctx: CanvasRenderingContext2D, theme: CardTheme, tier: Tier | null, cx: number, cy: number, size: number) {
  const color = tier === null ? theme.colors.line : theme.tiers[tier];
  const scale = size / 100;
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(scale, scale);
  ctx.shadowColor = color;
  ctx.shadowBlur = 18;
  ctx.strokeStyle = color;
  for (const shape of emblemShapes(tier)) {
    ctx.globalAlpha = shape.opacity;
    ctx.lineWidth = shape.strokeWidth;
    ctx.beginPath();
    if (shape.kind === 'circle') ctx.arc(50, 50, shape.radius, 0, Math.PI * 2);
    else shape.points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    if (shape.kind === 'outline') {
      ctx.save();
      ctx.globalAlpha = 0.1;
      ctx.fillStyle = color;
      ctx.fill();
      ctx.restore();
    }
    ctx.stroke();
  }
  ctx.restore();
  ctx.save();
  ctx.fillStyle = theme.colors.text;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${tier !== null && tier.length > 1 ? size * 0.26 : size * 0.36}px ${CONDENSED}`;
  ctx.shadowColor = color;
  ctx.shadowBlur = 12;
  ctx.fillText(tier ?? '—', cx, cy + size * 0.02);
  ctx.restore();
}

/** Dessine la carte. Le canvas doit faire CARD_WIDTH × CARD_HEIGHT. */
export function drawRankCard(canvas: HTMLCanvasElement, model: RankCardModel, theme: CardTheme): void {
  const ctx = canvas.getContext('2d');
  if (ctx === null) throw new Error('Canvas indisponible');
  const W = CARD_WIDTH;
  const H = CARD_HEIGHT;
  const c = theme.colors;
  ctx.textBaseline = 'alphabetic';

  // Fond : nuit profonde, halo en haut, trame discrète.
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, -100, 50, W / 2, -100, H * 0.9);
  glow.addColorStop(0, c.bgGlow);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = c.line;
  ctx.globalAlpha = 0.18;
  ctx.lineWidth = 1;
  for (let x = 0; x <= W; x += 54) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, H);
    ctx.stroke();
  }
  for (let y = 0; y <= H; y += 54) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(W, y + 0.5);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  // Cadre biseauté lumineux.
  ctx.save();
  bevelPath(ctx, 36, 36, W - 72, H - 72, 44);
  ctx.fillStyle = 'rgba(10, 22, 48, 0.55)';
  ctx.fill();
  ctx.shadowColor = c.accent;
  ctx.shadowBlur = 24;
  ctx.strokeStyle = c.accent;
  ctx.globalAlpha = 0.85;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  // En-tête.
  ctx.textAlign = 'left';
  ctx.fillStyle = c.text;
  ctx.font = `700 46px ${CONDENSED}`;
  spaced(ctx, 14);
  ctx.fillText(model.app, PAD, 132);
  spaced(ctx, 6);
  ctx.textAlign = 'right';
  ctx.fillStyle = c.muted;
  ctx.font = `500 26px ${CONDENSED}`;
  ctx.fillText('CARTE DE RANG', W - PAD, 130);
  spaced(ctx, 0);

  if (model.demo !== null) {
    ctx.font = `600 26px ${CONDENSED}`;
    spaced(ctx, 4);
    const label = model.demo.toUpperCase();
    const w = ctx.measureText(label).width + 36;
    ctx.strokeStyle = c.seal;
    ctx.lineWidth = 2;
    bevelPath(ctx, W - PAD - w, 152, w, 44, 10);
    ctx.stroke();
    ctx.fillStyle = c.seal;
    ctx.textAlign = 'center';
    ctx.fillText(label, W - PAD - w / 2, 183);
    spaced(ctx, 0);
  }

  // Identité.
  let y = 238;
  ctx.textAlign = 'left';
  if (model.pseudo !== null) {
    ctx.fillStyle = c.text;
    spaced(ctx, 4);
    fitText(ctx, model.pseudo.toUpperCase(), PAD, y, W - 2 * PAD, 600, 76, CONDENSED);
    spaced(ctx, 0);
    y += 50;
  }
  if (model.title !== null) {
    ctx.fillStyle = c.seal;
    fitText(ctx, model.title, PAD, y, W - 2 * PAD, 500, 34, SANS);
  }

  // Emblème et rang.
  const top = 330;
  drawEmblem(ctx, theme, model.tier, PAD + 150, top + 150, 300);
  const colX = PAD + 350;
  const colW = W - PAD - colX;
  ctx.textAlign = 'left';
  ctx.fillStyle = model.tier === null ? c.muted : theme.tiers[model.tier];
  spaced(ctx, 3);
  fitText(ctx, model.rankText.toUpperCase(), colX, top + 78, colW, 600, 60, CONDENSED);
  spaced(ctx, 0);
  if (model.pointsText !== null) {
    ctx.fillStyle = c.text;
    fitText(ctx, model.pointsText, colX, top + 146, colW, 600, 50, SANS);
  }
  ctx.fillStyle = c.seal;
  fitText(ctx, model.sealText, colX, top + 206, colW, 500, 34, SANS);
  ctx.fillStyle = c.muted;
  spaced(ctx, 4);
  fitText(ctx, model.levelText.toUpperCase(), colX, top + 262, colW, 600, 36, CONDENSED);
  spaced(ctx, 0);

  // Mouvements classés.
  y = 690;
  sectionTitle(ctx, theme, 'Mouvements', y);
  y += 62;
  if (model.movements.length === 0) {
    ctx.fillStyle = c.muted;
    ctx.font = `400 30px ${SANS}`;
    ctx.fillText('Aucun mouvement mesuré', PAD, y);
    y += 56;
  }
  for (const m of model.movements) {
    ctx.textAlign = 'left';
    ctx.fillStyle = c.text;
    fitText(ctx, m.label, PAD, y, 520, 500, 32, SANS);
    ctx.textAlign = 'right';
    ctx.fillStyle = c.accent;
    fitText(ctx, m.value, W - PAD, y, 400, 600, 32, SANS);
    y += 50;
  }

  // Portrait : cinq statistiques, de 0 à 100.
  y += 6;
  sectionTitle(ctx, theme, 'Portrait', y);
  y += 30;
  const colWidth = (W - 2 * PAD) / model.stats.length;
  model.stats.forEach((s, i) => {
    const x = PAD + i * colWidth;
    const barW = colWidth - 28;
    ctx.fillStyle = c.surface;
    ctx.fillRect(x, y + 34, barW, 14);
    if (s.value !== null) {
      ctx.fillStyle = c.series;
      ctx.fillRect(x, y + 34, (barW * Math.max(0, Math.min(100, s.value))) / 100, 14);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = c.muted;
    ctx.font = `600 24px ${CONDENSED}`;
    spaced(ctx, 3);
    ctx.fillText(s.label, x, y + 22);
    spaced(ctx, 0);
    ctx.fillStyle = s.value === null ? c.muted : c.text;
    ctx.font = s.value === null ? `400 22px ${SANS}` : `600 32px ${SANS}`;
    ctx.fillText(s.value === null ? '—' : s.valueText, x, y + 84);
  });
  y += 132;

  // Lignes facultatives (poids de corps, note) : seulement si elles ont été choisies.
  ctx.textAlign = 'left';
  ctx.fillStyle = c.text;
  ctx.font = `400 28px ${SANS}`;
  for (const extra of model.extras) {
    for (const line of wrap(ctx, extra, W - 2 * PAD, 2)) {
      ctx.fillText(line, PAD, y);
      y += 36;
    }
  }

  // Pied : date (mois seul par défaut) et barème.
  ctx.fillStyle = c.muted;
  ctx.textAlign = 'left';
  ctx.font = `500 26px ${SANS}`;
  ctx.fillText(model.dateText, PAD, H - 88);
  fitText(ctx, model.footer, PAD, H - 56, W - 2 * PAD - 40, 400, 22, SANS, 14);
}

/** PNG de la carte. */
export function canvasToPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b === null ? reject(new Error('Export impossible')) : resolve(b)), 'image/png'));
}
