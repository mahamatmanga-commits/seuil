import { expect, test } from '@playwright/test';
import { createProfile, expectNoHorizontalOverflow, startSession } from './helpers';

test('directives du jour : trois cartes, série, compte à rebours, validation manuelle, remplacement', async ({ page }) => {
  await createProfile(page);
  await page.getByRole('link', { name: 'Directives', exact: true }).click();
  for (const slot of ['main', 'secondary', 'optional']) await expect(page.getByTestId(`quest-${slot}`)).toBeVisible();
  await expect(page.getByTestId('streak')).toContainText('Série : 0 jour');
  await expect(page.getByTestId('countdown')).toContainText(/\d\d:\d\d:\d\d/);
  await expectNoHorizontalOverflow(page);

  const optional = page.getByTestId('quest-optional');
  const before = await optional.locator('h3').textContent();
  await optional.getByRole('button', { name: 'Remplacer' }).click();
  await expect(optional.locator('h3')).not.toHaveText(before!);

  const main = page.getByTestId('quest-main');
  await main.getByRole('button', { name: /^Valider/ }).click();
  await expect(main.getByTestId('quest-done')).toContainText('validée manuellement');
  await expect(main.getByRole('button', { name: 'Remplacer' })).toHaveCount(0);
  await expect(page.getByText('XP du jour : 40 / 70')).toBeVisible();
  await expect(page.getByTestId('streak')).toContainText('Série : 1 jour');
});

test('la séance remplit les directives selon le journal ; le bilan annonce l’XP', async ({ page }) => {
  await createProfile(page);
  await startSession(page);
  for (const [chip, load, reps] of [
    ['Développé couché barre', '60', '8'],
    ['Squat arrière barre', '80', '5'],
    ['Soulevé de terre', '100', '5'],
  ] as const) {
    await page.getByTestId('exercise-chips').getByRole('button', { name: new RegExp(`^${chip}`) }).click();
    await page.getByTestId('input-load').fill(load);
    await page.getByTestId('input-reps').fill(reps);
    for (let i = 0; i < 2; i++) await page.getByTestId('validate-set').click();
    await expect(page.getByTestId('set-row')).toHaveCount(2);
  }
  await page.getByTestId('finish-session').click();
  await page.getByTestId('confirm-finish').click();
  // La Vigie peut annoncer l'épreuve : on la laisse se fermer.
  const dismiss = page.getByTestId('vigie-dismiss');
  if (await dismiss.isVisible().catch(() => false)) {
    await expect(dismiss).toBeEnabled({ timeout: 3000 });
    await dismiss.click();
  }
  await expect(page.getByTestId('recap-quests')).toBeVisible();
  await expect(page.getByTestId('recap-xp')).toContainText(/XP gagnée : \d+/);
});

test('Veille : tout est gelé, puis on en sort', async ({ page }) => {
  await createProfile(page);
  await page.getByRole('link', { name: 'Directives', exact: true }).click();
  await page.getByTestId('rest-on').click();
  await expect(page.getByTestId('rest-active')).toBeVisible();
  await expect(page.getByTestId('quest-main')).toHaveCount(0);
  await page.getByRole('link', { name: 'Statut', exact: true }).click();
  await expect(page.getByTestId('assiduity')).toContainText('Veille active');
  await page.getByRole('link', { name: 'Directives', exact: true }).click();
  await page.getByRole('button', { name: 'Sortir de la veille' }).click();
  await expect(page.getByTestId('quest-main')).toBeVisible();
});
