import { defineConfig } from 'vitest/config';

// Tests sur une vraie base PostgreSQL (`pnpm --filter @estin/materiel-backend test:db`) :
//   docker compose -f platform/shell/infra/docker-compose.yml up -d postgres
// Base visée : MATERIEL_DATABASE_URL, sinon celle du Docker Compose de P3 (schéma `materiel`).
// Les fichiers partagent la base : ils s'exécutent l'un après l'autre.
export default defineConfig({
  resolve: { conditions: ['@estin/source'] },
  ssr: { resolve: { conditions: ['@estin/source'] } },
  test: {
    include: ['src/**/*.db.spec.ts'],
    setupFiles: ['reflect-metadata'],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
