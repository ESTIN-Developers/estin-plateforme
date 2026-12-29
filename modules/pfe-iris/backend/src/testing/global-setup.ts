import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from '../database/database-url.js';

/** Crée une base jetable migrée sur le serveur PostgreSQL de `PFE_IRIS_DATABASE_URL`. */
export default async function setup(): Promise<() => Promise<void>> {
  const url = new URL(databaseUrl());
  const dbName = `pfe_iris_test_${randomBytes(6).toString('hex')}`;
  const adminClient = new pg.Client({ connectionString: url.href });
  await adminClient.connect();
  await adminClient.query(`CREATE DATABASE "${dbName}"`);

  const cleanup = async () => {
    await adminClient.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
    await adminClient.end();
  };

  try {
    url.pathname = `/${dbName}`;
    process.env['PFE_IRIS_DATABASE_URL'] = url.href;
    const prismaCli = join(
      createRequire(import.meta.url).resolve('prisma/package.json'),
      '../build/index.js',
    );
    execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
      cwd: join(import.meta.dirname, '../..'),
      env: process.env,
      stdio: 'pipe',
    });
  } catch (error) {
    await cleanup();
    throw error;
  }

  return cleanup;
}
