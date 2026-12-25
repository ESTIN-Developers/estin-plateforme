import { randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { access, mkdir, rename, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Injectable } from '@nestjs/common';

const KEY = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/**
 * Fichiers déposés, dans un dossier local (PFE_STAGES_STORAGE_DIR) en attendant le stockage partagé
 * de la plateforme. Les clés sont produites ici : aucun chemin ne vient de l'appelant.
 */
@Injectable()
export class DocumentStorage {
  private readonly root = resolve(
    process.env['PFE_STAGES_STORAGE_DIR'] || join(import.meta.dirname, '../../storage'),
  );

  /** Écrit le flux et rend sa clé ; si le flux échoue, rien ne reste. */
  async save(content: Readable): Promise<string> {
    const key = randomUUID();
    const path = this.pathOf(key);
    // Renommé une fois complet : un fichier à moitié écrit n'apparaît jamais sous sa clé.
    const partial = `${path}.part`;
    await mkdir(this.root, { recursive: true });
    try {
      await pipeline(content, createWriteStream(partial, { flags: 'wx', flush: true }));
      await rename(partial, path);
    } catch (error) {
      await rm(partial, { force: true });
      throw error;
    }
    return key;
  }

  async open(key: string): Promise<Readable> {
    const path = this.pathOf(key);
    // `createReadStream` ne signalerait un fichier absent qu'après l'envoi des en-têtes.
    await access(path);
    return createReadStream(path);
  }

  async remove(key: string): Promise<void> {
    await rm(this.pathOf(key), { force: true });
  }

  private pathOf(key: string): string {
    if (!KEY.test(key)) throw new Error(`Clé de stockage invalide : ${key}`);
    return join(this.root, key);
  }
}
