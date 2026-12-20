/**
 * Remplissage des textes de jeu, qui vivent dans config/ : « {reps} séries pour {group} ».
 * Une variable absente reste visible telle quelle plutôt que de disparaître.
 */
export type TextParams = Readonly<Record<string, string | number>>;

export function fill(template: string, params: TextParams): string {
  return template.replace(/\{(\w+)\}/g, (whole: string, key: string) => {
    const value = params[key];
    return value === undefined ? whole : String(value);
  });
}
