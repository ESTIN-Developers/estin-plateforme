#!/usr/bin/env node
// Restaure le seul schéma `materiel` depuis une sauvegarde de backup.mjs (US18).
//
//   node modules/materiel/tools/restore.mjs <fichier.dump> --essai    base jetable, rien n'est modifié
//   node modules/materiel/tools/restore.mjs <fichier.dump> --remplacer  remplace les données actuelles
//
// --remplacer sauvegarde d'abord l'état actuel, puis fait tout dans une seule transaction : en cas
// d'erreur, la base reste comme avant. Les schémas des autres modules ne sont jamais touchés.
import { createReadStream, existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { backup } from './backup.mjs';
import { DATABASE, SCHEMA, inContainer, psql, recordRun, rowCounts, sha256 } from './postgres.mjs';

/** SQL complet de la sauvegarde ; un fichier abîmé échoue ici, avant toute écriture. */
async function readBackup(file) {
  const hash = await sha256(file);
  if (existsSync(`${file}.sha256`)) {
    const [expected] = (await readFile(`${file}.sha256`, 'utf8')).split(/\s/);
    if (expected !== hash)
      throw new Error("L'empreinte du fichier ne correspond pas : il est abîmé.");
  }
  const sql = await inContainer(['pg_restore', '--no-owner', '--no-privileges', '-f', '-'], {
    input: createReadStream(file),
  });
  if (!sql.includes(`CREATE SCHEMA ${SCHEMA};`)) {
    throw new Error(`Ce fichier n'est pas une sauvegarde du schéma ${SCHEMA}.`);
  }
  return { sql, hash };
}

const load = (database, sql) =>
  psql(database, `DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;\n${sql}`, ['--single-transaction']);

export async function replace(file, { database = DATABASE, dir } = {}) {
  const { sql, hash } = await readBackup(file);
  const precaution = await backup({ database, ...(dir && { dir }) });
  await load(database, sql);
  const { size, mtime } = await stat(file);
  await recordRun(database, { at: mtime, fileName: basename(file), sizeBytes: size, hash });
  return { precaution: precaution.file, counts: await rowCounts(database) };
}

export async function rehearse(file) {
  const { sql } = await readBackup(file);
  const database = `materiel_essai_${Date.now()}`;
  await psql('postgres', `CREATE DATABASE ${database};`);
  try {
    await load(database, sql);
    return await rowCounts(database);
  } finally {
    await psql('postgres', `DROP DATABASE IF EXISTS ${database} WITH (FORCE);`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const [file, mode, ...rest] = process.argv.slice(2);
  if (!file || !['--essai', '--remplacer'].includes(mode) || rest.length > 0) {
    console.error(
      'Usage : node modules/materiel/tools/restore.mjs <fichier.dump> --essai|--remplacer',
    );
    process.exit(2);
  }
  try {
    if (mode === '--essai') {
      const counts = await rehearse(file);
      console.log(`Restauration d'essai réussie, base jetable supprimée :\n${counts.join('\n')}`);
    } else {
      const { precaution, counts } = await replace(file);
      console.log(`État précédent sauvegardé : ${precaution}`);
      console.log(`Schéma ${SCHEMA} restauré :\n${counts.join('\n')}`);
    }
  } catch (error) {
    console.error(`Échec de la restauration : ${error.message}`);
    process.exit(1);
  }
}
