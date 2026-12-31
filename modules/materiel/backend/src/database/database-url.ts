/**
 * Base PostgreSQL du module : schéma `materiel` (un schéma par module, ADR-0002). Sans
 * MATERIEL_DATABASE_URL, on vise le PostgreSQL du Docker Compose de P3. Même valeur dans prisma.config.ts.
 */
export const MATERIEL_DATABASE_URL_DEFAULT =
  'postgresql://estin:estin-dev@localhost:5432/estin?schema=materiel';

export function materielDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  return env['MATERIEL_DATABASE_URL'] ?? MATERIEL_DATABASE_URL_DEFAULT;
}
