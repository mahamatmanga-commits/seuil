import { expect, test, type Page } from '@playwright/test';
import { createProfile, dismissAllVigie, expectNoHorizontalOverflow, startSession } from './helpers';

async function dismissVigie(page: Page) {
  const overlay = page.locator('[data-testid="vigie-fullscreen"], [data-testid="vigie-panel"]');
  await expect(overlay).toBeVisible();
  const title = (await page.locator('#vigie-title').textContent()) ?? '';
  const button = page.getByTestId('vigie-dismiss');
  // L'interface est bloquée une seconde : le bouton n'est pas encore actif.
  await expect(button).toBeDisabled();
  await expect(button).toBeEnabled({ timeout: 3000 });
  await button.click();
  // Ce message-là disparaît ; un autre message en attente peut lui succéder.
  await expect(overlay.filter({ hasText: title })).toHaveCount(0);
}

/** Séances de la démo : lun/mer/ven sur huit semaines pleines, plus ceux de la semaine en cours déjà passés. */
function demoSessionCount(): number {
  const todayParis = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
  const weekday = ((new Date(`${todayParis}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
  return 24 + [1, 3, 5].filter((d) => d < weekday).length;
}

test('panneau de statut : rang, jauge, sceau, épreuve, niveau, radar — sans débordement', async ({ page }) => {
  await createProfile(page);
  await expect(page.getByTestId('rank-current')).toContainText('En attente de mesures');
  await expect(page.getByTestId('seal-tile')).toContainText('Aucun sceau confirmé');
  await expect(page.getByTestId('trial-tile')).toContainText('Aucune épreuve active');
  await expect(page.getByTestId('level')).toContainText('0 / 100 XP');
  await expect(page.getByTestId('stat-radar')).toBeVisible();
  for (const path of ['/', '/quetes/', '/seance/', '/historique/', '/exercices/', '/reglages/']) {
    await page.goto(path);
    await expect(page.locator('nav')).toBeVisible();
    await expectNoHorizontalOverflow(page);
  }
});

test('passage de rang : la Vigie se matérialise, bloque une seconde, et ne rejoue jamais', async ({ page }) => {
  await createProfile(page, 'Arpenteur', '100');
  await startSession(page);
  for (const [chip, load] of [
    ['Développé couché barre', '90'],
    ['Squat arrière barre', '120'],
    ['Soulevé de terre', '145'],
  ] as const) {
    await page.getByTestId('exercise-chips').getByRole('button', { name: new RegExp(`^${chip}`) }).click();
    await page.getByTestId('input-load').fill(load);
    await page.getByTestId('input-reps').fill('1');
    await page.getByTestId('validate-set').click();
    await expect(page.getByTestId('set-row')).toHaveCount(1);
  }
  await page.getByTestId('finish-session').click();
  await page.getByTestId('confirm-finish').click();
  await expect(page.getByTestId('vigie-panel')).toContainText('Rang B atteint');
  await dismissVigie(page);
  await dismissAllVigie(page); // titre « Première trace » : un autre message, lui aussi montré une seule fois
  await expect(page.getByTestId('recap')).toBeVisible();
  await page.goto('/');
  await expect(page.getByTestId('go-session')).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.locator('[data-testid^="vigie-"]')).toHaveCount(0);
  await expect(page.getByTestId('trial-tile')).toContainText('B');
  await expect(page.getByTestId('rank-letter')).toContainText('B');
});

test('démo : repère permanent, Vigie à l’entrée, étanchéité totale avec les vraies données', async ({ page }) => {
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
  await page.getByTestId('toggle-demo').click();
  await expect(page.getByTestId('demo-badge')).toBeVisible();
  await dismissVigie(page);
  await dismissAllVigie(page, 1500); // une brèche peut s'ouvrir à l'entrée (une chance sur vingt)
  await expect(page.getByRole('heading', { name: 'Démo' })).toBeVisible();
  await expect(page.getByTestId('seal-tile')).not.toContainText('Aucun sceau');

  for (const name of ['Historique', 'Directives', 'Séance', 'Réglages']) {
    await page.getByRole('link', { name, exact: true }).click();
    await expect(page.getByTestId('demo-badge')).toBeVisible();
  }
  await page.getByRole('link', { name: 'Historique', exact: true }).click();
  await expect(page.getByTestId('history-entry')).toHaveCount(demoSessionCount());
  await expect(page.getByTestId('score-chart')).toBeVisible();

  // Écrire dans la démo n'atteint pas les vraies données.
  await page.getByRole('link', { name: 'Séance', exact: true }).click();
  await page.getByTestId('start-session').click();
  await page.getByTestId('validate-set').click();
  await expect(page.getByTestId('set-row')).toHaveCount(1);

  await page.reload();
  await expect(page.getByTestId('demo-badge')).toBeVisible();
  await page.getByTestId('demo-badge').getByRole('button', { name: 'Quitter la démo' }).click();
  await expect(page.getByTestId('demo-badge')).toHaveCount(0);
  await dismissAllVigie(page);
  await expect(page.getByRole('heading', { name: 'Arpenteur' })).toBeVisible();
  await page.getByRole('link', { name: 'Historique', exact: true }).click();
  await expect(page.getByTestId('history-entry')).toHaveCount(1);
  await page.getByRole('link', { name: 'Séance', exact: true }).click();
  await expect(page.getByTestId('start-session')).toBeVisible();
});

test('démo depuis la première ouverture ; courbe avec infobulle ; animations réduites respectées', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByTestId('enter-demo').click();
  await expect(page.getByTestId('demo-badge')).toBeVisible();
  const panel = page.locator('[data-testid^="vigie-"] .bevel.panel-surface');
  await expect(panel).toBeVisible();
  await expect(panel).not.toHaveClass(/sweep/);
  await dismissVigie(page);
  await dismissAllVigie(page, 1500); // une brèche peut s'ouvrir à l'entrée (une chance sur vingt)
  await page.getByRole('link', { name: 'Historique', exact: true }).click();
  const chart = page.getByTestId('score-chart').locator('svg');
  const box = (await chart.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2);
  await expect(page.getByTestId('score-tooltip')).toContainText('pts');
  await page.getByTestId('demo-badge').getByRole('button', { name: 'Quitter la démo' }).click();
  await expect(page).toHaveURL(/\/bienvenue\/$/);
});
