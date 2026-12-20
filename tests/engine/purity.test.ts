/**
 * Contrainte d'architecture non négociable : lib/engine est du TypeScript pur.
 * Aucun import hors du dossier, aucune lecture de l'heure, aucun hasard non déterministe.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ENGINE = resolve(__dirname, '../../lib/engine');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith('.ts') ? [path] : [];
  });
}

describe('pureté du moteur', () => {
  const sources = files(ENGINE).map((path) => ({ path: relative(ENGINE, path), code: readFileSync(path, 'utf8') }));

  it('contient bien des fichiers', () => {
    expect(sources.length).toBeGreaterThan(20);
  });

  it.each(sources.map((s) => [s.path, s.code]))('%s : imports relatifs internes uniquement', (path, code) => {
    const imports = [...code.matchAll(/(?:import|export)[^'"]*from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]!);
    for (const spec of imports) {
      expect(spec.startsWith('./') || spec.startsWith('../'), `${path} importe ${spec}`).toBe(true);
      expect(resolve(ENGINE, path, '..', spec).startsWith(ENGINE), `${path} sort de lib/engine`).toBe(true);
    }
    expect(code).not.toMatch(/\brequire\(|import\(/);
  });

  it.each(sources.map((s) => [s.path, s.code]))('%s : ni horloge ni hasard', (_path, code) => {
    expect(code).not.toMatch(/Date\.now\(|new Date\(\)|Math\.random\(|performance\.now\(/);
    // Pas d'accès au navigateur ni au stockage : la persistance vit ailleurs.
    expect(code).not.toMatch(/\b(localStorage|sessionStorage|indexedDB|navigator|document|globalThis)\b/);
  });
});
