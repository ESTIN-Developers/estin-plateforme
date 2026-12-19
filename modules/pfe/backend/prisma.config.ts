// Configuration Prisma du module PFE (schéma PostgreSQL `pfe`).
// PFE_DATABASE_URL vient de l'environnement ; valeur par défaut = PostgreSQL du Docker Compose de P3
// (platform/shell/infra, identifiants de développement publics), comme platform/core-data.
// Même valeur que src/database/database-url.ts (utilisée par PfePrismaService).
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url:
      process.env.PFE_DATABASE_URL ??
      'postgresql://estin:estin-dev@localhost:5432/estin?schema=pfe',
  },
});
