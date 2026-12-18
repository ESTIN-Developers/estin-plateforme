import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { pfeDatabaseUrl } from '../database/database-url.js';

/**
 * Base jetable pour les tests sur base (`*.db.spec.ts`) : une base PostgreSQL neuve, créée sur le
 * serveur de PFE_DATABASE_URL et supprimée à la fin du fichier de test. La base de développement
 * (et son schéma `pfe`) n'est jamais vidée ni modifiée par les tests.
 */
export interface PfeTestDatabase {
  /** URL de la base jetable, schéma `pfe` (même forme que PFE_DATABASE_URL). */
  readonly url: string;
  /** Applique toutes les migrations du module (`prisma migrate deploy`). */
  migrate(): void;
  /** Supprime la base jetable. */
  drop(): Promise<void>;
}

const backendRoot = fileURLToPath(new URL('../../', import.meta.url));

export async function createPfeTestDatabase(): Promise<PfeTestDatabase> {
  const serverUrl = new URL(pfeDatabaseUrl());
  const name = `pfe_test_${randomBytes(6).toString('hex')}`;
  await onServer(serverUrl, `CREATE DATABASE "${name}"`);

  const testUrl = new URL(serverUrl);
  testUrl.pathname = `/${name}`;
  testUrl.searchParams.set('schema', 'pfe');
  const url = testUrl.toString();

  return {
    url,
    migrate() {
      const prismaCli = createRequire(import.meta.url).resolve('prisma/build/index.js');
      execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
        cwd: backendRoot,
        env: { ...process.env, PFE_DATABASE_URL: url },
        stdio: 'pipe',
      });
    },
    async drop() {
      await onServer(serverUrl, `DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    },
  };
}

async function onServer(serverUrl: URL, sql: string): Promise<void> {
  const client = new pg.Client({ connectionString: serverUrl.toString() });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}
