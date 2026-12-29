/** URL PostgreSQL du module (`PFE_IRIS_DATABASE_URL`, sinon le PostgreSQL local de P3). */
export function databaseUrl(): string {
  return (
    process.env['PFE_IRIS_DATABASE_URL'] ??
    'postgresql://estin:estin-dev@localhost:5432/estin?schema=pfe_iris'
  );
}
