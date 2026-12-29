import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ApiException } from '@estin/shell-nest';
import { StorageService, sanitizeFileName } from './storage.service.js';

describe('StorageService', () => {
  const dirs: string[] = [];

  async function makeStorage(maxBytes = 1024) {
    const dir = await mkdtemp(join(tmpdir(), 'pfe-iris-storage-'));
    dirs.push(dir);
    return new StorageService({ rootDir: dir, maxBytes });
  }

  afterEach(async () => {
    await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  it('nettoie les noms de fichiers contre les traversées de chemin', () => {
    expect(sanitizeFileName('../../secret/memoire\n.pdf')).toBe('memoire.pdf');
    expect(sanitizeFileName('rapport')).toBe('rapport.pdf');
  });

  it('enregistre un PDF valide et le relit en flux', async () => {
    const storage = await makeStorage();
    const content = Buffer.from('%PDF-1.7\ncontenu fictif de test');
    const saved = await storage.savePdf(content, '../memoire.pdf');

    expect(saved.storageKey).toMatch(/^[0-9a-f-]{36}\.pdf$/);
    expect(saved.fileName).toBe('memoire.pdf');
    expect(saved.sizeBytes).toBe(content.length);
    expect(saved.sha256).toHaveLength(64);

    const stream = await storage.openPdfStream(saved.storageKey);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.from(chunk as Uint8Array));
    }
    expect(Buffer.concat(chunks)).toEqual(content);
  });

  it('refuse un fichier sans signature %PDF-', async () => {
    const storage = await makeStorage();
    await expect(storage.savePdf(Buffer.from('not a pdf'), 'fake.pdf')).rejects.toMatchObject({
      body: { code: 'PFE_IRIS_INVALID_PDF' },
    });
  });

  it('refuse un PDF dépassant la taille max', async () => {
    const storage = await makeStorage(10);
    await expect(
      storage.savePdf(Buffer.from('%PDF-1.7-trop-grand'), 'big.pdf'),
    ).rejects.toMatchObject({
      body: { code: 'PFE_IRIS_FILE_TOO_LARGE' },
    });
  });

  it('refuse une clé invalide sans révéler de chemin', async () => {
    const storage = await makeStorage();
    try {
      await storage.openPdfStream('../etc/passwd');
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ApiException);
      expect((error as ApiException).getStatus()).toBe(404);
      expect((error as ApiException).body.code).toBe('PFE_IRIS_RESOURCE_NOT_FOUND');
    }
  });
});
