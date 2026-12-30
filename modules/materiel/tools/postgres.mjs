// Accès au PostgreSQL du Docker Compose de P3, partagé par backup.mjs et restore.mjs.
// Les outils pg_dump, pg_restore et psql sont ceux du conteneur : rien à installer sur le poste.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { resolve } from 'node:path';

const workspace = resolve(import.meta.dirname, '../../..');

export const SCHEMA = 'materiel';
export const USER = process.env.MATERIEL_BACKUP_USER ?? 'estin';
export const DATABASE = process.env.MATERIEL_BACKUP_DATABASE ?? 'estin';
export const BACKUP_DIR = resolve(
  process.env.MATERIEL_BACKUP_DIR ?? resolve(import.meta.dirname, '../backups'),
);

/** MATERIEL_BACKUP_CONTAINER : nom d'un conteneur ; sinon le service `postgres` du Compose de P3. */
const container = process.env.MATERIEL_BACKUP_CONTAINER;
const prefix = container
  ? ['exec', '-i', container]
  : [
      'compose',
      '-f',
      resolve(workspace, 'platform/shell/infra/docker-compose.yml'),
      'exec',
      '-T',
      'postgres',
    ];

/**
 * Lance une commande dans le conteneur. `input` : flux ou texte envoyé sur l'entrée ; `output` : flux
 * de destination, sinon la sortie est renvoyée en texte. Un code de sortie non nul lève une erreur.
 */
export function inContainer(command, { input, output } = {}) {
  return new Promise((done, fail) => {
    const child = spawn('docker', [...prefix, ...command], {
      stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'],
    });
    const chunks = [];
    let errors = '';
    let written = Promise.resolve();
    child.stderr.on('data', (chunk) => (errors += chunk));
    if (output) {
      child.stdout.pipe(output);
      written = new Promise((ok, ko) => output.on('finish', ok).on('error', ko));
    } else child.stdout.on('data', (chunk) => chunks.push(chunk));
    if (input !== undefined) {
      // La commande peut se terminer avant d'avoir tout lu : son code de sortie dit pourquoi.
      child.stdin.on('error', () => undefined);
      if (typeof input === 'string') child.stdin.end(input);
      else input.pipe(child.stdin);
    }
    child.on('error', (error) =>
      fail(new Error(`Docker est introuvable ou ne démarre pas : ${error.message}`)),
    );
    child.on('close', (code) => {
      if (code !== 0) {
        fail(new Error(`${command[0]} a échoué (code ${code}) : ${errors.trim()}`));
        return;
      }
      written.then(() => done(Buffer.concat(chunks).toString('utf8')), fail);
    });
  });
}

export const psql = (database, sql, options = []) =>
  inContainer(
    ['psql', '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-U', USER, '-d', database, ...options],
    { input: sql },
  );

export async function sha256(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

/** Inscrit la sauvegarde, une seule fois, pour la date montrée à l'administrateur (US18). */
export async function recordRun(database, { at, fileName, sizeBytes, hash }) {
  // Valeurs produites par les scripts ; le nom de fichier est limité à des caractères sûrs.
  if (!/^[\w.-]+$/.test(fileName)) throw new Error(`Nom de fichier inattendu : ${fileName}`);
  await psql(
    database,
    `INSERT INTO ${SCHEMA}.backup_runs (created_at, file_name, size_bytes, sha256)
     SELECT '${at.toISOString()}', '${fileName}', ${Number(sizeBytes)}, '${hash}'
      WHERE NOT EXISTS (SELECT 1 FROM ${SCHEMA}.backup_runs WHERE sha256 = '${hash}');`,
  );
}

/** Nombre de lignes de chaque table du schéma. */
export async function rowCounts(database) {
  const text = await psql(
    database,
    `SELECT table_name || '=' || (xpath('/row/n/text()',
              query_to_xml(format('SELECT count(*) AS n FROM ${SCHEMA}.%I', table_name), false, true, '')))[1]
       FROM information_schema.tables WHERE table_schema = '${SCHEMA}' ORDER BY table_name;`,
  );
  return text.trim().split('\n').filter(Boolean);
}
