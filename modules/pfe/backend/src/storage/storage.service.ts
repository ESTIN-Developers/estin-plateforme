import { Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import type { ReadStream } from 'node:fs';
import { mkdir, open, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Dossier par défaut : `modules/pfe/backend/storage` (ignoré par git), depuis `src/` comme depuis `dist/`. */
export const DEFAULT_STORAGE_DIR = fileURLToPath(new URL('../../storage', import.meta.url));

/**
 * Clé de stockage : `<année>/<uuid v4>.pdf`, toujours générée ici. Aucune autre forme n'est acceptée,
 * ni à l'écriture, ni à la lecture, ni à la suppression : aucun nom ni chemin fourni par l'utilisateur
 * n'atteint le disque.
 */
const KEY_PATTERN = /^\d{4}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/;

export interface StoredFile {
  /** Clé de stockage (colonne `documents.cle_stockage`). */
  key: string;
  sha256: string;
  size: number;
}

export interface OpenedFile {
  stream: ReadStream;
  size: number;
}

/**
 * Pièces déposées, rangées sur le disque local hors de toute racine web, sous un nom opaque (reprise de
 * code:apps/api/src/core/storage/storage.service.ts), en attendant un stockage de fichiers de la
 * plateforme (demande à P2/P3 dans interfaces.md).
 *
 * Dossier : `PFE_STORAGE_DIR`, sinon DEFAULT_STORAGE_DIR (lu à la création du service).
 * Règles de sûreté :
 * - nom généré (`<année>/<uuid>.pdf`), jamais celui du fichier envoyé ;
 * - toute clé est contrôlée (motif strict, puis chemin résolu sous le dossier) : pas de sortie du dossier ;
 * - écriture dans un fichier provisoire `.part` créé en exclusif (`wx`, jamais d'écrasement), puis
 *   renommage atomique : un fichier visible est toujours complet ;
 * - la nature du fichier (PDF) et sa taille sont contrôlées avant l'appel (isPdf, limites de la campagne).
 */
@Injectable()
export class StorageService {
  readonly root = resolve(process.env['PFE_STORAGE_DIR'] || DEFAULT_STORAGE_DIR);

  async save(content: Buffer): Promise<StoredFile> {
    const key = `${new Date().getUTCFullYear()}/${randomUUID()}.pdf`;
    const path = this.pathOf(key);
    await mkdir(dirname(path), { recursive: true });
    const partial = `${path}.part`;
    try {
      await writeFile(partial, content, { flag: 'wx' });
      await rename(partial, path);
    } catch (error) {
      await rm(partial, { force: true });
      throw error;
    }
    return {
      key,
      sha256: createHash('sha256').update(content).digest('hex'),
      size: content.length,
    };
  }

  /** Ouvre le fichier avant tout envoi : un fichier absent lève ici (ENOENT), pas au milieu de la réponse. */
  async open(key: string): Promise<OpenedFile> {
    const handle = await open(this.pathOf(key), 'r');
    try {
      const { size } = await handle.stat();
      return { stream: handle.createReadStream(), size };
    } catch (error) {
      await handle.close();
      throw error;
    }
  }

  async remove(key: string): Promise<void> {
    await rm(this.pathOf(key), { force: true });
  }

  private pathOf(key: string): string {
    const path = resolve(this.root, key);
    if (!KEY_PATTERN.test(key) || !path.startsWith(this.root + sep)) {
      throw new Error('Clé de stockage invalide');
    }
    return path;
  }
}

/** Le marqueur de fin d'un PDF (`%%EOF`) se cherche dans ses derniers octets (fin de fichier usuelle). */
const PDF_TRAILER_WINDOW = 1024;

/**
 * Signature PDF vérifiée (LOG-7) : le fichier commence par « %PDF- » et son dernier Ko contient le
 * marqueur de fin « %%EOF ». L'extension et le type annoncé ne suffisent pas ; ce n'est pas une
 * analyse complète du contenu (pas d'antivirus, écart connu).
 */
export const isPdf = (content: Buffer): boolean =>
  content.subarray(0, 5).toString('latin1') === '%PDF-' &&
  content.subarray(-PDF_TRAILER_WINDOW).includes('%%EOF', 0, 'latin1');
