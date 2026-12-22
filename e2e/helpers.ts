import { expect, type Page } from '@playwright/test';

/** Première ouverture : création du profil, poids facultatif renseigné. */
export async function createProfile(page: Page, pseudo = 'Arpenteur', bodyweight = '80') {
  await page.goto('/');
  await expect(page).toHaveURL(/\/bienvenue\/$/);
  await page.getByRole('button', { name: 'Créer mon profil' }).click();
  await page.getByRole('textbox', { name: 'Pseudo' }).fill(pseudo);
  await page.locator('input[name="bodyweight"]').fill(bodyweight);
  await page.getByRole('button', { name: 'Créer mon profil' }).click();
  await expect(page.getByTestId('profile-created')).toBeVisible();
  await page.getByRole('button', { name: 'Commencer sans historique' }).click();
  await expect(page.getByTestId('go-session')).toBeVisible();
}

export async function startSession(page: Page) {
  await page.getByTestId('go-session').click();
  await page.getByTestId('start-session').click();
  await expect(page.getByTestId('tracker')).toBeVisible();
}

/** Le centre de l'élément est bien cliquable : rien (barre de navigation comprise) ne le recouvre. */
export async function expectNotCovered(page: Page, testId: string) {
  const target = page.getByTestId(testId);
  await target.scrollIntoViewIfNeeded();
  const covered = await target.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return hit !== null && !el.contains(hit);
  });
  expect(covered, `${testId} est recouvert`).toBe(false);
}

/** Aucun débordement horizontal : sinon la page s'élargit et la navigation fixe sort de l'écran. */
export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, 'débordement horizontal').toBeLessThanOrEqual(0);
}

/** Ferme tous les messages de la Vigie en attente (chacun bloque une seconde). */
export async function dismissAllVigie(page: Page, firstWait = 2500) {
  for (let i = 0; i < 6; i++) {
    const button = page.getByTestId('vigie-dismiss');
    try {
      await button.waitFor({ state: 'visible', timeout: i === 0 ? firstWait : 1500 });
    } catch {
      return;
    }
    await expect(button).toBeEnabled({ timeout: 3000 });
    // Le panneau peut se refermer (ou changer de message) pendant le clic : on vérifie l'état ensuite.
    await button.click({ timeout: 4000 }).catch(() => undefined);
    await page.waitForTimeout(400);
  }
}
