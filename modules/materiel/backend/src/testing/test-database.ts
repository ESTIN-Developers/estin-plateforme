import { randomBytes } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import pg from 'pg';
import { materielDatabaseUrl } from '../database/database-url.js';

const migrations = new URL('../../prisma/migrations/', import.meta.url);

export interface TestDatabase {
  readonly url: string;
  /** Requête SQL directe, comme un administrateur de la base. */
  sql<T extends pg.QueryResultRow>(text: string, values?: unknown[]): Promise<T[]>;
  drop(): Promise<void>;
}

/**
 * Base jetable `materiel_test_…` sur le serveur de MATERIEL_DATABASE_URL : les migrations commitées y
 * sont appliquées dans l'ordre, sur une base vide. La base visée par l'URL n'est jamais modifiée.
 */
export async function createTestDatabase(): Promise<TestDatabase> {
  const server = materielDatabaseUrl();
  const name = `materiel_test_${randomBytes(6).toString('hex')}`;
  await once(server, `CREATE DATABASE "${name}"`);
  const target = new URL(server);
  target.pathname = `/${name}`;
  target.searchParams.set('schema', 'materiel');
  const url = target.toString();

  const pool = new pg.Pool({ connectionString: url, max: 2 });
  const folders = readdirSync(migrations, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  for (const folder of folders) {
    await pool.query(readFileSync(new URL(`${folder}/migration.sql`, migrations), 'utf8'));
  }
  return {
    url,
    sql: async <T extends pg.QueryResultRow>(text: string, values?: unknown[]) =>
      (await pool.query<T>(text, values)).rows,
    async drop() {
      await pool.end();
      await once(server, `DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    },
  };
}

async function once(connectionString: string, text: string): Promise<void> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query(text);
  } finally {
    await client.end();
  }
}
