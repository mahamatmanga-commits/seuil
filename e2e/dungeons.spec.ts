import { expect, test } from '@playwright/test';
import { createProfile, dismissAllVigie, expectNoHorizontalOverflow, startSession } from './helpers';

test('failles : verrouillées puis ouvertes, passage complet, franchie, XP ; titre équipé sous le rang', async ({ page }) => {
  await createProfile(page);
  await page.getByRole('link', { name: 'Failles', exact: true }).click();
  await expect(page.getByTestId('dungeon-faille.pompes')).toContainText('Rang E requis');
  await expect(page.getByTestId('dungeon-gardien.couche')).toContainText('Niveau 4 requis');
  await expectNoHorizontalOverflow(page);

  // Une première séance classée donne un rang : la faille de rang E s'ouvre.
  await page.getByRole('link', { name: 'Statut', exact: true }).click();
  await startSession(page);
  await page.getByTestId('input-load').fill('60');
  await page.getByTestId('input-reps').fill('8');
  await page.getByTestId('validate-set').click();
  await page.getByTestId('finish-session').click();
  await page.getByTestId('confirm-finish').click();
  await dismissAllVigie(page);

  await page.getByRole('link', { name: 'Failles', exact: true }).click();
  const pompes = page.getByTestId('dungeon-faille.pompes');
  await expect(pompes).toContainText('Franchie à 15 répétitions');
  await pompes.getByTestId('enter-dungeon').click();
  await expect(page.getByTestId('dungeon-banner')).toContainText('Faille des pompes');
  await expect(page.getByTestId('current-exercise')).toContainText('Pompes');
  await expect(page.getByTestId('input-load')).toHaveCount(0); // poids du corps : répétitions seulement
  await page.getByTestId('input-reps').fill('18');
  await page.getByTestId('validate-set').click();
  await page.getByTestId('finish-session').click();
  await page.getByTestId('confirm-finish').click();
  await dismissAllVigie(page);
  await expect(page.getByTestId('recap-dungeon')).toContainText('Faille franchie');
  await expect(page.getByTestId('recap-dungeon')).toContainText('+30 XP');

  await page.getByRole('link', { name: 'Statut', exact: true }).click();
  await dismissAllVigie(page);
  await page.getByTestId('equipped-title').click();
  await expect(page.getByTestId('title-titre.premiere-trace')).toContainText('Débloqué');
  await expectNoHorizontalOverflow(page);
  await page.getByTestId('title-titre.premiere-trace').getByRole('button', { name: 'Équiper' }).click();
  await page.getByRole('link', { name: 'Statut', exact: true }).click();
  await expect(page.getByTestId('equipped-title')).toHaveText('Première trace');
});

test('six entrées de navigation sans débordement à toutes les largeurs testées', async ({ page }) => {
  await createProfile(page);
  for (const path of ['/', '/quetes/', '/seance/', '/donjons/', '/historique/', '/reglages/', '/titres/']) {
    await page.goto(path);
    await dismissAllVigie(page);
    await expect(page.locator('nav li')).toHaveCount(6);
    await expectNoHorizontalOverflow(page);
  }
});
