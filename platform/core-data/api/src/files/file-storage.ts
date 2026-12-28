import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';

/** Jeton d'injection du stockage de fichiers. */
export const FILE_STORAGE = Symbol('FILE_STORAGE');

export interface FileStorage {
  write(key: string, content: Buffer): Promise<void>;
  read(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}

const FILE_KEY_PATTERN = /^fil-[0-9]{4}$/;

/**
 * Stockage local des contenus, hors dépôt.
 *
 * Le dossier racine est fourni par `CORE_DATA_FILES_DIR` (volume dédié en dev/staging). La clé
 * est l'identifiant `fil-NNNN`, ce qui interdit toute traversée de chemin.
 */
export class LocalFileStorage implements FileStorage {
  readonly #root: string;

  constructor(root: string) {
    this.#root = resolve(root);
  }

  async write(key: string, content: Buffer): Promise<void> {
    const target = this.#path(key);
    await mkdir(this.#root, { recursive: true });
    const temporary = `${target}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, content);
      await rename(temporary, target);
    } catch (error) {
      await rm(temporary, { force: true }).catch(() => undefined);
      throw error;
    }
  }

  async read(key: string): Promise<Buffer> {
    return readFile(this.#path(key));
  }

  async remove(key: string): Promise<void> {
    await rm(this.#path(key), { force: true });
  }

  #path(key: string): string {
    if (!FILE_KEY_PATTERN.test(key)) {
      throw new Error(`Clé de stockage invalide : ${key}`);
    }
    const target = resolve(this.#root, key);
    if (target !== join(this.#root, key) || !target.startsWith(this.#root + sep)) {
      throw new Error(`Clé de stockage hors du dossier autorisé : ${key}`);
    }
    return target;
  }
}
