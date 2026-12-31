#!/usr/bin/env node
// Sauvegarde le seul schéma `materiel`, depuis le conteneur PostgreSQL (US18).
//
//   node modules/materiel/tools/backup.mjs [--garder 30]
//
// Variables : MATERIEL_BACKUP_DIR, _CONTAINER, _DATABASE, _USER (voir le README du module).
// Le fichier n'est gardé qu'après relecture ; la date est alors inscrite pour l'administrateur.
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { BACKUP_DIR, DATABASE, SCHEMA, USER, inContainer, recordRun, sha256 } from './postgres.mjs';

const FILE = /^materiel-\d{8}T\d{9}Z\.dump$/;

export async function backup({ database = DATABASE, dir = BACKUP_DIR, keep } = {}) {
  await mkdir(dir, { recursive: true });
  const at = new Date();
  const fileName = `materiel-${at.toISOString().replace(/[-:.]/g, '')}.dump`;
  const file = join(dir, fileName);
  const partial = `${file}.partiel`;
  try {
    // Droits réservés au propriétaire : la sauvegarde contient des identifiants de personnes.
    await inContainer(['pg_dump', '-U', USER, '-d', database, `--schema=${SCHEMA}`, '-Fc'], {
      output: createWriteStream(partial, { mode: 0o600 }),
    });
    const content = await inContainer(['pg_restore', '--list'], {
      input: createReadStream(partial),
    });
    for (const table of ['members', 'equipment', 'journal_entries']) {
      if (!content.includes(`TABLE DATA ${SCHEMA} ${table} `)) {
        throw new Error(`Sauvegarde incomplète : table ${table} absente.`);
      }
    }
    await rename(partial, file);
  } catch (error) {
    await rm(partial, { force: true });
    throw error;
  }
  const hash = await sha256(file);
  const { size } = await stat(file);
  await writeFile(`${file}.sha256`, `${hash}  ${fileName}\n`, { mode: 0o600 });
  await recordRun(database, { at, fileName, sizeBytes: size, hash });
  const removed = keep ? await prune(dir, keep) : [];
  return { file, fileName, size, hash, removed };
}

/** Ne garde que les `keep` sauvegardes les plus récentes. */
async function prune(dir, keep) {
  const old = (await readdir(dir))
    .filter((name) => FILE.test(name))
    .sort()
    .reverse()
    .slice(keep);
  for (const name of old) {
    await rm(join(dir, name));
    await rm(join(dir, `${name}.sha256`), { force: true });
  }
  return old;
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const index = process.argv.indexOf('--garder');
  const keep = index === -1 ? undefined : Number(process.argv[index + 1]);
  if (keep !== undefined && (!Number.isInteger(keep) || keep < 1)) {
    console.error('Usage : node modules/materiel/tools/backup.mjs [--garder <nombre ≥ 1>]');
    process.exit(2);
  }
  try {
    const { file, size, removed } = await backup({ keep });
    console.log(`Sauvegarde relue et enregistrée : ${file} (${size} octets).`);
    if (removed.length > 0) console.log(`Anciennes sauvegardes supprimées : ${removed.length}.`);
  } catch (error) {
    console.error(`Échec de la sauvegarde : ${error.message}`);
    process.exit(1);
  }
}
