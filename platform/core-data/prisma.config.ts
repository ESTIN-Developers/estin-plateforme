// Configuration Prisma du noyau (schéma PostgreSQL `core_data`).
// DATABASE_URL vient de l'environnement ; valeur par défaut = PostgreSQL du Docker Compose de P3
// (platform/shell/infra, identifiants de développement publics), utile pour `prisma validate`.
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: {
    url:
      process.env.DATABASE_URL ??
      'postgresql://estin:estin-dev@localhost:5432/estin?schema=core_data',
  },
});
