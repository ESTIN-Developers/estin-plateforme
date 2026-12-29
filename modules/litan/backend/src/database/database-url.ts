/**
 * Base PostgreSQL du module LITAN : schéma `litan` (un schéma par module, ADR-0002).
 * Sans LITAN_DATABASE_URL, pointe vers le PostgreSQL du Docker Compose de P3.
 */
export const LITAN_DATABASE_URL_DEFAULT =
  'postgresql://estin:estin-dev@localhost:5432/estin?schema=litan';

export function litanDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  return env['LITAN_DATABASE_URL'] ?? LITAN_DATABASE_URL_DEFAULT;
}
