import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { createProfile, dismissAllVigie, expectNoHorizontalOverflow, startSession } from './helpers';

const MONTHS = 'janvier|février|mars|avril|mai|juin|juillet|août|septembre|octobre|novembre|décembre';

test('carte de rang : aperçu prudent par défaut, rien ne part sans geste, PNG exporté', async ({ page }) => {
  const hosts = new Set<string>();
  page.on('request', (r) => {
    const url = new URL(r.url());
    if (url.protocol === 'data:') return; // contenu inline, aucune requête réseau
    // L'aperçu est un blob: créé par la page elle-même (blob:http://localhost…).
    hosts.add(url.protocol === 'blob:' ? new URL(r.url().slice('blob:'.length)).hostname : url.hostname);
  });
  let downloads = 0;
  page.on('download', () => downloads++);

  await createProfile(page); // poids de corps : 80 kg
  await startSession(page);
  await page.getByTestId('input-load').fill('70');
  await page.getByTestId('input-reps').fill('7');
  await page.getByRole('button', { name: 'Ressenti et note' }).click();
  await page.getByRole('textbox', { name: 'Note' }).fill('Épaule gauche raide');
  await page.getByTestId('validate-set').click();
  await page.getByTestId('finish-session').click();
  await page.getByTestId('confirm-finish').click();
  await dismissAllVigie(page);
  await page.getByRole('link', { name: 'Statut', exact: true }).click();
  await dismissAllVigie(page, 1000);

  await page.getByTestId('open-card').click();
  const preview = page.getByTestId('card-preview');
  await expect(preview).toBeVisible();
  const alt = async () => (await preview.getAttribute('alt')) ?? '';
  // Par défaut : ni poids de corps, ni charges, ni note, ni date précise ; le mois seul.
  expect(await alt()).toContain('Arpenteur');
  expect(await alt()).toMatch(new RegExp(`(${MONTHS}) \\d{4}`));
  expect(await alt()).not.toMatch(new RegExp(`\\d{1,2} (${MONTHS})`));
  expect(await alt()).not.toMatch(/80 kg|70 kg|Épaule/);
  await expectNoHorizontalOverflow(page);
  expect(downloads).toBe(0);

  // Chaque élément sensible n'apparaît que sur demande, et l'aperçu suit.
  await page.getByTestId('card-opt-bodyweight').getByRole('button').click();
  await expect.poll(alt).toContain('Poids de corps : 80 kg');
  await page.getByTestId('card-opt-loads').getByRole('button').click();
  await expect.poll(alt).toContain('70 kg × 7');
  await page.getByTestId('card-opt-notes').getByRole('button').click();
  await expect.poll(alt).toContain('Épaule gauche raide');
  await page.getByTestId('card-opt-preciseDates').getByRole('button').click();
  await expect.poll(alt).toMatch(new RegExp(`\\d{1,2} (${MONTHS}) \\d{4}`));
  await page.getByTestId('card-opt-pseudo').getByRole('button').click();
  await expect.poll(alt).not.toContain('Arpenteur');
  await page.getByRole('button', { name: 'Revenir aux réglages prudents' }).click();
  await expect.poll(alt).not.toMatch(/80 kg|70 kg|Épaule/);
  await expect.poll(alt).toContain('Arpenteur');
  expect(downloads).toBe(0); // l'aperçu ne déclenche jamais d'export

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('card-download').click()]);
  expect(download.suggestedFilename()).toMatch(/^seuil-carte-de-rang(-[a-z]+)?\.png$/);
  const png = readFileSync((await download.path())!);
  expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1350]);
  // Le fichier exporté est exactement l'image de l'aperçu, dont le texte de remplacement a été vérifié.
  const shown = await preview.evaluate(async (img: HTMLImageElement) => Array.from(new Uint8Array(await (await fetch(img.src)).arrayBuffer())));
  expect(Buffer.from(shown).equals(png)).toBe(true);
  expect(await alt()).not.toMatch(/80 kg|70 kg|Épaule/);
  await download.saveAs(test.info().outputPath('carte.png'));
  expect(downloads).toBe(1);

  // Aucun transfert externe : toutes les requêtes restent sur l'appareil (serveur local de test).
  expect([...hosts]).toEqual(['localhost']);
});
