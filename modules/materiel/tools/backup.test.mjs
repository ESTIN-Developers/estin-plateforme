// Essai complet de la sauvegarde et de la restauration, dans une base jetable du conteneur.
//   docker compose -f platform/shell/infra/docker-compose.yml up -d postgres
//   node --test modules/materiel/tools/backup.test.mjs
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { backup } from './backup.mjs';
import { psql, rowCounts } from './postgres.mjs';
import { rehearse, replace } from './restore.mjs';

const database = `materiel_sauvegarde_${Date.now()}`;
let dir;

/** Empreinte du contenu de chaque table, hors `backup_runs` (que la sauvegarde complète elle-même). */
const contentOf = async () => {
  const tables = (await rowCounts(database)).map((line) => line.split('=')[0]);
  const queries = tables
    .filter((table) => table !== 'backup_runs')
    .map(
      (table) =>
        `SELECT '${table}', count(*), md5(coalesce(string_agg(t::text, '|' ORDER BY t::text), '')) FROM materiel.${table} t`,
    );
  return psql(database, `${queries.join(' UNION ALL ')} ORDER BY 1;`);
};
const structureOf = () =>
  psql(
    database,
    `SELECT conrelid::regclass || ' ' || conname FROM pg_constraint WHERE connamespace = 'materiel'::regnamespace
     UNION ALL SELECT tgrelid::regclass || ' ' || tgname FROM pg_trigger WHERE NOT tgisinternal
     UNION ALL SELECT indexrelid::regclass::text FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid
                WHERE c.relnamespace = 'materiel'::regnamespace ORDER BY 1;`,
  );

before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'materiel-sauvegarde-'));
  await psql('postgres', `CREATE DATABASE ${database};`);
  const migrations = join(import.meta.dirname, '../backend/prisma/migrations');
  for (const name of readdirSync(migrations).sort()) {
    if (name.endsWith('.toml')) continue;
    await psql(database, readFileSync(join(migrations, name, 'migration.sql'), 'utf8'));
  }
  await psql(
    database,
    `INSERT INTO materiel.members (person_id, role, updated_at) VALUES ('adm-0001', 'admin', now());
     INSERT INTO materiel.journal_entries (id, actor_id, action, object)
       SELECT gen_random_uuid(), 'adm-0001', 'equipment.create', 'Écran n° ' || n FROM generate_series(1, 500) n;
     CREATE SCHEMA autre_module; CREATE TABLE autre_module.temoin (valeur text);
     INSERT INTO autre_module.temoin VALUES ('intact');`,
  );
});
after(async () => {
  await psql('postgres', `DROP DATABASE IF EXISTS ${database} WITH (FORCE);`);
  await rm(dir, { recursive: true, force: true });
});

test('sauvegarde, essai, perte de données, restauration identique', async () => {
  const [content, structure] = [await contentOf(), await structureOf()];
  const saved = await backup({ database, dir });
  assert.equal(
    await psql(database, 'SELECT file_name FROM materiel.backup_runs;'),
    `${saved.fileName}\n`,
  );
  assert.ok((await rehearse(saved.file)).includes('journal_entries=500'));

  await psql(
    database,
    `ALTER TABLE materiel.journal_entries DISABLE TRIGGER append_only;
     DELETE FROM materiel.journal_entries; DROP TABLE materiel.backup_runs;
     UPDATE materiel.members SET role = 'guest'; UPDATE autre_module.temoin SET valeur = 'modifié depuis';`,
  );
  await psql(
    database,
    `CREATE TABLE materiel.backup_runs (id uuid DEFAULT gen_random_uuid(), created_at timestamptz, file_name text, size_bytes bigint, sha256 text);`,
  );
  assert.notEqual(await contentOf(), content);

  await replace(saved.file, { database, dir });
  assert.equal(await contentOf(), content);
  assert.equal(await structureOf(), structure);
  await assert.rejects(psql(database, 'DELETE FROM materiel.journal_entries;'), /ajout seul/);
  // Le schéma d'un autre module n'est ni sauvegardé ni ramené en arrière.
  assert.equal(await psql(database, 'SELECT valeur FROM autre_module.temoin;'), 'modifié depuis\n');
});

test('un fichier abîmé est refusé sans toucher aux données', async () => {
  const saved = await backup({ database, dir });
  const before = await contentOf();
  const bytes = await readFile(saved.file);
  await writeFile(saved.file, bytes.subarray(0, bytes.length / 2));
  await assert.rejects(replace(saved.file, { database, dir }), /empreinte/);
  await rm(`${saved.file}.sha256`);
  await assert.rejects(replace(saved.file, { database, dir }), /pg_restore a échoué/);
  assert.equal(await contentOf(), before);
});

test('ne garde que le nombre demandé de sauvegardes', async () => {
  await backup({ database, dir });
  const last = await backup({ database, dir, keep: 2 });
  const kept = (await readdir(dir)).filter((name) => name.endsWith('.dump'));
  assert.equal(kept.length, 2);
  assert.ok(kept.includes(last.fileName));
});

test('échoue clairement si la base n’existe pas, sans laisser de fichier', async () => {
  const before = await readdir(dir);
  await assert.rejects(backup({ database: 'base_absente', dir }), /pg_dump a échoué/);
  assert.deepEqual(await readdir(dir), before);
});
