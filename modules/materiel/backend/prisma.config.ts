// Configuration Prisma du module Matériel (schéma PostgreSQL `materiel`).
// Même valeur par défaut que src/database/database-url.ts : PostgreSQL du Docker Compose de P3.
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url:
      process.env.MATERIEL_DATABASE_URL ??
      'postgresql://estin:estin-dev@localhost:5432/estin?schema=materiel',
  },
});
