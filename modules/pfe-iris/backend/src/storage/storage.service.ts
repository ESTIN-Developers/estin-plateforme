import { createHash, randomUUID } from 'node:crypto';
import { createReadStream, type ReadStream } from 'node:fs';
import { access, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { basename, resolve, sep } from 'node:path';
import { HttpStatus, Inject, Injectable, Optional } from '@nestjs/common';
import { loadConfig } from '../common/config.js';
import { PfeIrisErrorCode, pfeIrisError } from '../common/errors.js';

export const STORAGE_OPTIONS = Symbol('PFE_IRIS_STORAGE_OPTIONS');

export interface StorageOptions {
  rootDir?: string;
  maxBytes?: number;
}

const PDF_SIGNATURE = Buffer.from('%PDF-', 'ascii');
const STORAGE_KEY_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/;

export interface StoredPdf {
  storageKey: string;
  fileName: string;
  sizeBytes: number;
  sha256: string;
}

export function sanitizeFileName(raw: string): string {
  const base = basename(raw.replaceAll('\\', '/')).replace(/[\r\n\0]/g, '');
  const cleaned = base.replace(/[^A-Za-z0-9._ -]/g, '_').trim();
  const safe = cleaned.length > 0 ? cleaned.slice(0, 120) : 'document.pdf';
  return safe.toLowerCase().endsWith('.pdf') ? safe : `${safe}.pdf`;
}

@Injectable()
export class StorageService {
  private readonly rootDir: string;
  private readonly maxBytes: number;

  constructor(@Optional() @Inject(STORAGE_OPTIONS) options?: StorageOptions) {
    const config = loadConfig();
    this.rootDir = resolve(options?.rootDir ?? config.storageDir);
    this.maxBytes = options?.maxBytes ?? config.maxFileBytes;
  }

  private resolveSafePath(storageKey: string): string {
    if (!STORAGE_KEY_PATTERN.test(storageKey)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        'Fichier introuvable.',
      );
    }
    const target = resolve(this.rootDir, storageKey);
    if (!target.startsWith(`${this.rootDir}${sep}`)) {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        'Fichier introuvable.',
      );
    }
    return target;
  }

  /** Valide la signature `%PDF-` et la taille, puis écrit atomiquement sous une clé UUID. */
  async savePdf(buffer: Buffer, originalName: string): Promise<StoredPdf> {
    if (buffer.length === 0 || !buffer.subarray(0, PDF_SIGNATURE.length).equals(PDF_SIGNATURE)) {
      throw pfeIrisError(
        HttpStatus.UNPROCESSABLE_ENTITY,
        PfeIrisErrorCode.INVALID_PDF,
        'Le fichier fourni doit être un PDF valide.',
      );
    }
    if (buffer.length > this.maxBytes) {
      throw pfeIrisError(
        HttpStatus.PAYLOAD_TOO_LARGE,
        PfeIrisErrorCode.FILE_TOO_LARGE,
        'Le fichier dépasse la taille maximale autorisée.',
      );
    }

    await mkdir(this.rootDir, { recursive: true });
    const storageKey = `${randomUUID()}.pdf`;
    const target = this.resolveSafePath(storageKey);
    const temp = `${target}.tmp-${randomUUID()}`;
    try {
      await writeFile(temp, buffer, { flag: 'wx' });
      await rename(temp, target);
    } catch (error) {
      await rm(temp, { force: true });
      throw error;
    }

    return {
      storageKey,
      fileName: sanitizeFileName(originalName),
      sizeBytes: buffer.length,
      sha256: createHash('sha256').update(buffer).digest('hex'),
    };
  }

  async openPdfStream(storageKey: string): Promise<ReadStream> {
    const target = this.resolveSafePath(storageKey);
    try {
      await access(target);
    } catch {
      throw pfeIrisError(
        HttpStatus.NOT_FOUND,
        PfeIrisErrorCode.RESOURCE_NOT_FOUND,
        'Fichier introuvable.',
      );
    }
    return createReadStream(target);
  }

  /** Suppression interne utilisée uniquement en cas d’échec transactionnel après écriture. */
  async deletePdf(storageKey: string): Promise<void> {
    if (!STORAGE_KEY_PATTERN.test(storageKey)) return;
    const target = resolve(this.rootDir, storageKey);
    if (!target.startsWith(`${this.rootDir}${sep}`)) return;
    await rm(target, { force: true });
  }
}
