import { defineConfig } from 'vitest/config';

// Tests sur un vrai PostgreSQL (cible `test:db`). `global-setup` crée une base jetable sur le serveur
// de PFE_STAGES_DATABASE_URL (droit CREATEDB requis), y applique les migrations et la supprime.
export default defineConfig({
  resolve: { conditions: ['@estin/source'] },
  ssr: { resolve: { conditions: ['@estin/source'] } },
  test: {
    include: ['src/**/*.db.spec.ts'],
    setupFiles: ['reflect-metadata'],
    globalSetup: ['src/testing/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
});
