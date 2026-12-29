// Configuration Prisma du module LITAN (schéma PostgreSQL `litan`).
// LITAN_DATABASE_URL vient de l'environnement ; valeur par défaut = PostgreSQL du Docker Compose de P3.
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url:
      process.env['LITAN_DATABASE_URL'] ??
      'postgresql://estin:estin-dev@localhost:5432/estin?schema=litan',
  },
});
