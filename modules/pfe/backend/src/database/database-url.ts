/**
 * Base PostgreSQL du module : schéma `pfe` (un schéma par module, ADR-0002).
 * Sans PFE_DATABASE_URL, on vise le PostgreSQL du Docker Compose de P3
 * (platform/shell/infra, identifiants de développement publics). Même valeur dans prisma.config.ts.
 */
export const PFE_DATABASE_URL_DEFAULT =
  'postgresql://estin:estin-dev@localhost:5432/estin?schema=pfe';

export function pfeDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  return env['PFE_DATABASE_URL'] ?? PFE_DATABASE_URL_DEFAULT;
}
