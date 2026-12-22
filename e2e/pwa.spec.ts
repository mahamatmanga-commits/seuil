import { spawn, type ChildProcess } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createProfile, dismissAllVigie, startSession } from './helpers';

/** Attend que le service worker ait tout mis en cache et contrôle la page. */
async function waitOfflineReady(page: Page) {
  await page.waitForFunction(async () => {
    const reg = await navigator.serviceWorker.getRegistration();
    return reg?.active?.state === 'activated' && navigator.serviceWorker.controller !== null;
  }, undefined, { timeout: 30_000 });
}

function pngSize(buffer: Buffer): { width: number; height: number } {
  expect(buffer.subarray(1, 4).toString('latin1')).toBe('PNG');
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

test('installable : manifeste, icônes aux bonnes tailles, métadonnées iOS', async ({ page, request }) => {
  await page.goto('/bienvenue/');
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.webmanifest');
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', '/icons/apple-touch-icon.png');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#050915');
  const manifest = await (await request.get('/manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ name: 'SEUIL', display: 'standalone', start_url: '/', scope: '/', lang: 'fr' });
  const purposes = new Set<string>();
  for (const icon of manifest.icons as { src: string; sizes: string; purpose: string }[]) {
    const res = await request.get(icon.src);
    expect(res.status()).toBe(200);
    const { width, height } = pngSize(await res.body());
    expect(`${width}x${height}`).toBe(icon.sizes);
    purposes.add(icon.purpose);
  }
  expect([...purposes].sort()).toEqual(['any', 'maskable']);
  expect(pngSize(await (await request.get('/icons/apple-touch-icon.png')).body())).toEqual({ width: 180, height: 180 });
});

test('hors ligne : rouvrir, naviguer, enregistrer une séance sans réseau', async ({ page, context }) => {
  await createProfile(page);
  await waitOfflineReady(page);
  await page.getByRole('link', { name: 'Réglages', exact: true }).click();
  await expect(page.getByTestId('pwa-offline')).toContainText('prête');
  await expect(page.getByTestId('pwa-offline')).toContainText(/version [0-9a-f]{12}/);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Réglages' })).toBeVisible();
  // Ouverture directe d'une autre page, puis navigation interne : tout vient du cache.
  await page.goto('/');
  await expect(page.getByTestId('go-session')).toBeVisible();
  for (const name of ['Directives', 'Failles', 'Historique', 'Réglages', 'Statut']) {
    await page.getByRole('link', { name, exact: true }).click();
    await expect(page.getByRole('link', { name, exact: true })).toHaveAttribute('aria-current', 'page');
  }
  await startSession(page);
  await page.getByTestId('input-load').fill('60');
  await page.getByTestId('input-reps').fill('8');
  await page.getByTestId('validate-set').click();
  await page.getByTestId('finish-session').click();
  await page.getByTestId('confirm-finish').click();
  await dismissAllVigie(page);
  await expect(page.getByTestId('recap')).toBeVisible();
  await page.reload();
  await page.getByRole('link', { name: 'Historique', exact: true }).click();
  await expect(page.getByTestId('history-entry')).toHaveCount(1);
  await context.setOffline(false);
});

test.describe('mise à jour', () => {
  const port = 4180 + Math.floor(Math.random() * 100);
  let dir = '';
  let server: ChildProcess | null = null;
  test.use({ baseURL: `http://localhost:${port}` });

  test.beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), 'seuil-maj-'));
    cpSync('out', dir, { recursive: true });
    server = spawn(process.execPath, ['scripts/serve.mjs', dir, String(port)], { stdio: 'ignore' });
    for (let i = 0; i < 50; i++) {
      try {
        if ((await fetch(`http://localhost:${port}/`)).ok) return;
      } catch {
        /* pas encore prêt */
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error('serveur de test indisponible');
  });

  test.afterAll(() => {
    server?.kill();
    rmSync(dir, { recursive: true, force: true });
  });

  test('une nouvelle version attend un geste, puis s’active ; les données restent', async ({ page }) => {
    await createProfile(page, 'Veilleur');
    await waitOfflineReady(page);
    /** Version du service worker qui contrôle la page (null s'il ne répond pas). */
    const version = async () =>
      page.evaluate(
        () =>
          new Promise<string | null>((resolve) => {
            const controller = navigator.serviceWorker.controller;
            if (controller === null) return resolve(null);
            const channel = new MessageChannel();
            const timer = setTimeout(() => resolve(null), 1000);
            channel.port1.onmessage = (e) => {
              clearTimeout(timer);
              resolve(e.data.version);
            };
            controller.postMessage({ type: 'GET_VERSION' }, [channel.port2]);
          }),
      );
    const before = await version();
    expect(before).toMatch(/^[0-9a-f]{12}$/);

    // Nouveau build publié : le service worker change.
    const sw = join(dir, 'sw.js');
    writeFileSync(sw, readFileSync(sw, 'utf8').replace(`const VERSION = '${before}'`, "const VERSION = 'nouvelle0001'"));
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.update());
    await expect(page.getByTestId('update-banner')).toBeVisible({ timeout: 15_000 });
    // Rien ne change tant que l'utilisateur n'a rien demandé.
    await page.waitForTimeout(1000);
    expect(await version()).toBe(before);

    // L'accord donné, la nouvelle version prend la main et la page se recharge une fois.
    const reloaded = page.waitForEvent('load', { timeout: 15_000 });
    await page.getByTestId('apply-update').click();
    await reloaded;
    await expect.poll(() => version().catch(() => null), { timeout: 15_000 }).toBe('nouvelle0001');
    await expect(page.getByTestId('update-banner')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Veilleur' })).toBeVisible();
  });
});
