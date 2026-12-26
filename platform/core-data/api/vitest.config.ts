import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { conditions: ['@estin/source'] },
  ssr: { resolve: { conditions: ['@estin/source'] } },
  test: {
    include: ['src/**/*.spec.ts'],
    setupFiles: ['reflect-metadata'],
    // Les suites d'intégration partagent une même base PostgreSQL : en parallèle, un import
    // massif (1000 lignes) fausse les assertions de comptage des autres suites.
    fileParallelism: false,
    env: {
      // Les tests d'intégration lisent une base PostgreSQL peuplée par `db:setup`.
      // La CI et le poste local peuvent surcharger DATABASE_URL ; sinon, on vise le Compose de P3.
      DATABASE_URL:
        process.env.DATABASE_URL ??
        'postgresql://estin:estin-dev@localhost:5432/estin?schema=core_data',
      IDENTITY_ISSUER_URL: 'http://localhost:8080/realms/estin',
    },
  },
});
