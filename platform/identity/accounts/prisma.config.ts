// Configuration Prisma du journal d'audit (schéma PostgreSQL `identity_audit`, A1-06).
// IDENTITY_AUDIT_DATABASE_URL vient de l'environnement (fournie par l'infra de P3) ;
// repli sur DATABASE_URL, puis sur le PostgreSQL du Docker Compose de P3
// (platform/shell/infra, identifiants de développement publics), utile pour `prisma validate`.
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: {
    url:
      process.env.IDENTITY_AUDIT_DATABASE_URL ??
      process.env.DATABASE_URL ??
      'postgresql://estin:estin-dev@localhost:5432/estin?schema=identity_audit',
  },
});
