// Configuration Prisma du module (schéma PostgreSQL `pfe_stages`, un schéma par module : ADR-0002).
import { defineConfig } from 'prisma/config';
import { databaseUrl } from './src/database/database-url.js';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: databaseUrl() },
});
