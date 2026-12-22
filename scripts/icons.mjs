// Génère les icônes PNG de l'application à partir de public/icons/icon.svg (Chromium de Playwright).
// À relancer seulement si l'icône change : les PNG sont versionnés.  node scripts/icons.mjs
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const svg = await readFile(new URL('../public/icons/icon.svg', import.meta.url), 'utf8');
const targets = [
  ['icon-32.png', 32],
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['icon-maskable-512.png', 512],
  ['apple-touch-icon.png', 180],
];
const browser = await chromium.launch();
try {
  for (const [name, size] of targets) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await page.setContent(`<html><body style="margin:0;background:#050915">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
    await page.screenshot({ path: new URL(`../public/icons/${name}`, import.meta.url).pathname, omitBackground: false });
    await page.close();
    console.log(`public/icons/${name} (${size} px)`);
  }
} finally {
  await browser.close();
}
