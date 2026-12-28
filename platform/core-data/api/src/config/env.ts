/**
 * Configuration du service, lue depuis l'environnement au démarrage.
 *
 * Pas de dépendance à `@nestjs/config` : le service n'a que quelques variables, une validation
 * explicite suffit et évite d'ajouter un paquet dont le verrou est géré par P3.
 */

import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LOG_LEVELS: readonly LogLevel[] = ['debug', 'info', 'warn', 'error'];

/** Dossier de stockage local des fichiers, hors dépôt par défaut. */
export const DEFAULT_FILES_DIR = join(tmpdir(), 'estin-core-data-files');

export interface AppConfig {
  /** Port HTTP du service (3333 par défaut, pour ne pas masquer la maquette 4011). */
  readonly port: number;
  /** Chaîne de connexion PostgreSQL, schéma `core_data`. */
  readonly databaseUrl: string;
  /** Émetteur Keycloak de P1 (vérification des jetons par `@estin/identity-auth`). */
  readonly identityIssuerUrl: string;
  readonly logLevel: LogLevel;
  /** Dossier de stockage des contenus de fichiers (volume dédié en dev/staging). */
  readonly filesDir: string;
}

const DEFAULT_IDENTITY_ISSUER_URL = 'http://localhost:8080/realms/estin';

/**
 * Valide l'environnement et renvoie la configuration typée.
 * Toutes les erreurs sont rassemblées : un démarrage échoue avec la liste complète, pas la première.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const errors: string[] = [];

  const rawPort = env.PORT ?? '3333';
  const port = Number(rawPort);
  if (!/^[0-9]+$/.test(rawPort) || !Number.isInteger(port) || port < 1 || port > 65535) {
    errors.push('PORT doit être un entier entre 1 et 65535.');
  }

  const databaseUrl = env.DATABASE_URL ?? '';
  if (databaseUrl === '') {
    errors.push('DATABASE_URL est obligatoire (PostgreSQL).');
  } else if (!/^postgres(ql)?:\/\//.test(databaseUrl)) {
    errors.push('DATABASE_URL doit commencer par postgresql://.');
  }

  const identityIssuerUrl = env.IDENTITY_ISSUER_URL ?? DEFAULT_IDENTITY_ISSUER_URL;
  if (!isAbsoluteUrl(identityIssuerUrl)) {
    errors.push('IDENTITY_ISSUER_URL doit être une URL absolue (http/https).');
  }

  const logLevel = (env.LOG_LEVEL ?? 'info') as LogLevel;
  if (!LOG_LEVELS.includes(logLevel)) {
    errors.push(`LOG_LEVEL doit valoir ${LOG_LEVELS.join(', ')}.`);
  }

  const rawFilesDir = env.CORE_DATA_FILES_DIR?.trim();
  const filesDir =
    rawFilesDir === undefined || rawFilesDir === '' ? DEFAULT_FILES_DIR : resolve(rawFilesDir);

  if (errors.length > 0) {
    throw new Error(`Configuration invalide :\n- ${errors.join('\n- ')}`);
  }

  return { port, databaseUrl, identityIssuerUrl, logLevel, filesDir };
}

function isAbsoluteUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}
