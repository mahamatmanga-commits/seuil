// Après `next build` : écrit out/sw.js, le service worker hors ligne, avec la liste exacte des
// fichiers construits et une version tirée de leur contenu (une version par build différent).
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Fichiers inutiles hors ligne : anciens formats de polices, alphabets non utilisés, sources. */
const SKIP = [/^sw\.js$/, /\.woff$/, /-vietnamese-/, /-cyrillic/, /-greek/, /\.map$/, /(^|\/)\.DS_Store$/];

/** Adresses à mettre en cache, depuis les chemins relatifs des fichiers construits (séparateur « / »). */
export function precacheList(files) {
  const urls = new Set();
  for (const file of files) {
    if (SKIP.some((re) => re.test(file))) continue;
    if (file === 'index.html') urls.add('/');
    else if (file.endsWith('/index.html')) urls.add(`/${file.slice(0, -'index.html'.length)}`);
    else urls.add(`/${file}`);
  }
  return [...urls].sort();
}

/** Version : empreinte du contenu, indépendante de l'ordre de lecture. */
export function versionOf(entries) {
  const hash = createHash('sha256');
  for (const [file, digest] of [...entries].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) hash.update(`${file}:${digest}\n`);
  return hash.digest('hex').slice(0, 12);
}

async function walk(dir, root = dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full, root)));
    else out.push(relative(root, full).split(sep).join('/'));
  }
  return out;
}

export async function buildServiceWorker(outDir) {
  const files = (await walk(outDir)).filter((f) => f !== 'sw.js');
  const entries = await Promise.all(files.map(async (f) => [f, createHash('sha256').update(await readFile(join(outDir, f))).digest('hex')]));
  const template = await readFile(new URL('./sw-template.js', import.meta.url), 'utf8');
  // Le code du service worker compte aussi : le modifier crée une nouvelle version.
  const version = versionOf([...entries, ['sw-template.js', createHash('sha256').update(template).digest('hex')]]);
  const precache = precacheList(files);
  const source = template.replace('__SEUIL_VERSION__', version).replace('__SEUIL_PRECACHE__', JSON.stringify(precache, null, 2));
  await writeFile(join(outDir, 'sw.js'), source);
  return { version, count: precache.length };
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const outDir = fileURLToPath(new URL('../out/', import.meta.url));
  const { version, count } = await buildServiceWorker(outDir);
  console.log(`out/sw.js : version ${version}, ${count} fichiers mis en cache pour le hors-ligne.`);
}
