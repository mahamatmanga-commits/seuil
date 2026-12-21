/**
 * Formats d'affichage côté interface (dates françaises, charges, durées).
 */
import { formatLoad, type Grams, type MassUnit } from '../engine';

export function frDate(civil: string): string {
  const [y, m, d] = civil.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!)).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
}

export function loadText(g: number | null, unit: MassUnit): string {
  return g === null ? '—' : formatLoad(g as Grams, unit);
}

export function durationText(sec: number | null): string {
  if (sec === null) return '—';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m} min ${String(s).padStart(2, '0')} s` : `${s} s`;
}

export function setText(
  set: { readonly loadG: number | null; readonly reps: number | null; readonly durationSec: number | null; readonly kind: string },
  unit: MassUnit,
): string {
  const parts: string[] = [];
  if (set.loadG !== null && set.loadG > 0) parts.push(loadText(set.loadG, unit));
  if (set.reps !== null) parts.push(`${set.reps} rép.`);
  if (set.durationSec !== null) parts.push(durationText(set.durationSec));
  const text = parts.join(' × ');
  return set.kind === 'warmup' ? `${text} (échauffement)` : text;
}

/** Durée pour un champ de saisie : « 1:30 ». */
export function durationInput(sec: number): string {
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

/** Saisie de durée : « 90 », « 1:30 » ou « 1 30 ». */
export function parseDuration(text: string): number | null {
  const m = /^\s*(?:(\d{1,3})\s*[:\s]\s*)?(\d{1,4})\s*$/.exec(text);
  if (!m) return null;
  return (m[1] === undefined ? 0 : Number(m[1]) * 60) + Number(m[2]);
}

export const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'] as const;
export const WEEKDAY_NAMES = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'] as const;
