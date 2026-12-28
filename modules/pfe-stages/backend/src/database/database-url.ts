/** Base du module : PFE_STAGES_DATABASE_URL, sinon le PostgreSQL du Docker Compose de P3. */
export function databaseUrl(): string {
  return (
    process.env['PFE_STAGES_DATABASE_URL'] ??
    'postgresql://estin:estin-dev@localhost:5432/estin?schema=pfe_stages'
  );
}
