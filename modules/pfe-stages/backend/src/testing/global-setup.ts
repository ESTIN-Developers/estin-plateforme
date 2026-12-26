import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import pg from 'pg';
import { databaseUrl } from '../database/database-url.js';

/** Base jetable, migrée, dont l'URL remplace PFE_STAGES_DATABASE_URL le temps des tests. */
export default async function setup(): Promise<() => Promise<void>> {
  const url = new URL(databaseUrl());
  const name = `pfe_stages_test_${randomBytes(6).toString('hex')}`;
  const server = new pg.Client({ connectionString: url.href });
  await server.connect();
  await server.query(`CREATE DATABASE "${name}"`);

  const drop = async () => {
    await server.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await server.end();
  };
  try {
    url.pathname = `/${name}`;
    process.env['PFE_STAGES_DATABASE_URL'] = url.href;
    const prisma = join(
      createRequire(import.meta.url).resolve('prisma/package.json'),
      '../build/index.js',
    );
    execFileSync(process.execPath, [prisma, 'migrate', 'deploy'], {
      cwd: join(import.meta.dirname, '../..'),
      env: process.env,
      stdio: 'pipe',
    });
  } catch (error) {
    await drop();
    throw error;
  }
  return drop;
}
