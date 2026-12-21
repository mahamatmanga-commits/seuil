import { defineConfig } from '@playwright/test';

/** Parcours de bout en bout sur le build statique, à 360 et 390 px de large. */
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  workers: 2,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:4173', trace: 'off', locale: 'fr-FR', timezoneId: 'Europe/Paris' },
  webServer: { command: 'node scripts/serve.mjs out 4173', url: 'http://localhost:4173', reuseExistingServer: true },
  projects: [
    { name: 'mobile-360', use: { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } },
    { name: 'mobile-390', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 } },
  ],
});
