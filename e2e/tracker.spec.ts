import { expect, test } from '@playwright/test';
import { createProfile, dismissAllVigie, expectNoHorizontalOverflow, expectNotCovered, startSession } from './helpers';

test('démarrer une séance, valider une série préremplie en un geste, finir, comprendre la variation', async ({ page }) => {
  await createProfile(page);
  await startSession(page);
  await expect(page.getByTestId('current-exercise')).toContainText('Développé couché barre');
  await expect(page.getByTestId('last-performance')).toContainText('aucune');

  await page.getByTestId('input-load').fill('70');
  await page.getByTestId('input-reps').fill('6');
  await page.getByTestId('validate-set').click();
  await expect(page.getByTestId('set-row')).toHaveCount(1);
  await expect(page.getByTestId('rest-timer')).toContainText('Repos');

  // Série identique : les champs sont préremplis, un seul appui suffit.
  await expect(page.getByTestId('input-load')).toHaveValue('70');
  await expect(page.getByTestId('input-reps')).toHaveValue('6');
  await expectNotCovered(page, 'validate-set');
  await page.getByTestId('validate-set').click();
  await expect(page.getByTestId('set-row')).toHaveCount(2);
  await expect(page.getByTestId('previous-set')).toContainText('70 kg × 6 rép.');

  await expectNotCovered(page, 'finish-session');
  await page.getByTestId('finish-session').click();
  await expectNoHorizontalOverflow(page);
  await expectNotCovered(page, 'confirm-finish');
  await page.getByTestId('confirm-finish').click();
  await dismissAllVigie(page);
  await expect(page.getByTestId('recap')).toBeVisible();
  await expect(page.getByTestId('recap-movement').first()).toContainText('Première mesure · 540 pts au couché');
  await expect(page.getByTestId('recap-global')).toContainText('Score : — → 540 pts');
  // Chaque ligne s'ouvre pour expliquer son calcul.
  await page.getByTestId('recap-movement').first().locator('summary').click();
  await expect(page.getByTestId('recap-movement').first()).toContainText('Indice de jeu : 70 kg × (30 + 6) / 30 = 84 kg');
  await expect(page.getByTestId('next-step')).toContainText('il manque Squat, Charnière de hanche');

  await page.getByRole('link', { name: 'Retour à l’accueil' }).click();
  await expect(page.getByTestId('global-score')).toHaveText('540 pts');
  await expect(page.getByTestId('rank-current')).toContainText('provisoire · 1/3');
});

test('fermeture au milieu d’une séance : reprise au bon exercice, rien de perdu', async ({ page }) => {
  await createProfile(page);
  await startSession(page);
  await page.getByTestId('exercise-chips').getByRole('button', { name: 'Squat arrière barre · barème' }).or(page.getByTestId('exercise-chips').getByRole('button', { name: 'Squat arrière barre' })).click();
  await page.getByTestId('input-load').fill('100');
  await page.getByTestId('input-reps').fill('5');
  await page.getByTestId('validate-set').click();
  await expect(page.getByTestId('set-row')).toHaveCount(1);
  await page.reload();
  await expect(page.getByTestId('current-exercise')).toContainText('Squat arrière barre');
  await expect(page.getByTestId('set-row')).toHaveCount(1);
  await expect(page.getByTestId('input-load')).toHaveValue('100');
});

test('virgule décimale, correction et suppression annoncée', async ({ page }) => {
  await createProfile(page);
  await startSession(page);
  await page.getByTestId('input-load').fill('72,5');
  await page.getByTestId('input-reps').fill('5');
  await page.getByTestId('validate-set').click();
  await expect(page.getByTestId('set-row')).toContainText('72,5 kg × 5 rép.');

  await page.getByTestId('set-row').getByRole('button', { name: 'Modifier' }).click();
  await page.getByTestId('set-row').getByRole('textbox', { name: 'Répétitions' }).fill('6');
  await page.getByTestId('set-row').getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByTestId('set-row')).toContainText('72,5 kg × 6 rép.');

  await page.getByTestId('set-row').getByRole('button', { name: 'Supprimer' }).click();
  await expect(page.getByTestId('delete-preview')).toContainText('La série sera retirée du journal.');
  await expect(page.getByTestId('delete-preview')).toContainText('Aucun effet sur le score ni sur le rang.');
  await page.getByRole('button', { name: 'Confirmer la suppression' }).click();
  await expect(page.getByTestId('set-row')).toHaveCount(0);
});

test('cibles tactiles d’au moins 44 px et préférence de réduction des animations', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await createProfile(page);
  await startSession(page);
  const small = await page.locator('button:visible, a:visible').evaluateAll((els) =>
    els
      .map((el) => ({ text: (el.textContent ?? '').trim(), box: el.getBoundingClientRect() }))
      .filter(({ box }) => box.width > 0 && (box.height < 44 || box.width < 44))
      .map(({ text, box }) => `${text} (${Math.round(box.width)}×${Math.round(box.height)})`),
  );
  expect(small).toEqual([]);
  const duration = await page.getByTestId('validate-set').evaluate((el) => getComputedStyle(el).transitionDuration);
  expect(parseFloat(duration)).toBeLessThan(0.001);
});

test('deux onglets : un seul écrit, l’autre peut reprendre la main', async ({ page, context }) => {
  await createProfile(page);
  const second = await context.newPage();
  await second.goto('/');
  await expect(second.getByTestId('db-gate')).toContainText('déjà ouvert dans un autre onglet');
  await second.getByRole('button', { name: 'Utiliser ici' }).click();
  await expect(second.getByTestId('go-session')).toBeVisible();
  await expect(page.getByTestId('db-gate')).toContainText('a été ouvert dans un autre onglet');
});

test('import d’un fichier corrompu : refusé, données intactes', async ({ page }) => {
  await createProfile(page);
  await page.getByRole('link', { name: 'Réglages', exact: true }).click();
  await page.getByTestId('import-file').setInputFiles({ name: 'faux.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"autre"}') });
  await expect(page.getByTestId('import-errors')).toContainText('Ce fichier n’est pas un export SEUIL.');
  await page.getByRole('link', { name: 'Statut', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Arpenteur' })).toBeVisible();
});

test('export puis réimport depuis l’interface', async ({ page }) => {
  await createProfile(page);
  await startSession(page);
  await page.getByTestId('input-load').fill('70');
  await page.getByTestId('input-reps').fill('6');
  await page.getByTestId('validate-set').click();
  await page.getByTestId('finish-session').click();
  await page.getByTestId('confirm-finish').click();
  await dismissAllVigie(page);
  await expect(page.getByTestId('recap')).toBeVisible();
  await page.getByRole('link', { name: 'Réglages', exact: true }).click();
  const download = page.waitForEvent('download');
  await page.getByTestId('export').click();
  const file = await (await download).path();
  await page.getByTestId('import-file').setInputFiles(file!);
  await expect(page.getByTestId('import-preview')).toContainText('Arpenteur : 1 séance(s), 1 série(s)');
  await page.getByTestId('confirm-import').click();
  await expect(page.getByText('Import terminé.')).toBeVisible();
  await expect(page.getByText('Avant import')).toBeVisible();
  await page.getByRole('link', { name: 'Historique', exact: true }).click();
  await expect(page.getByTestId('history-entry')).toHaveCount(1);
});
