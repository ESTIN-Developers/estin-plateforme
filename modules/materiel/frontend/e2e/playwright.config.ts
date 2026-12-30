import { defineConfig, devices } from 'playwright/test';

/**
 * Parcours complets sur la plateforme démarrée (voir « Parcours dans un navigateur » du README du
 * module) : coque, API hôte, PostgreSQL avec le jeu de démonstration, référentiel de P2 et Keycloak.
 *
 *   E2E_BASE_URL   adresse de la coque (http://localhost:3000)
 *   E2E_CHROMIUM   chemin d'un Chromium déjà installé
 */
const executablePath = process.env['E2E_CHROMIUM'];

export default defineConfig({
  testDir: '.',
  testMatch: '*.e2e.ts',
  outputDir: 'resultats',
  // Les parcours s'enchaînent sur la même base : un seul à la fois.
  workers: 1,
  timeout: 60_000,
  reporter: [['list']],
  use: {
    baseURL: process.env['E2E_BASE_URL'] ?? 'http://localhost:3000',
    locale: 'fr-FR',
    timezoneId: 'Africa/Algiers',
    trace: 'retain-on-failure',
    ...devices['Desktop Chrome'],
    ...(executablePath && { launchOptions: { executablePath } }),
  },
});
