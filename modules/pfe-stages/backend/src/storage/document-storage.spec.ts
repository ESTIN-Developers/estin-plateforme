import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { text } from 'node:stream/consumers';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DocumentStorage } from './document-storage.js';

let directory: string;
let storage: DocumentStorage;
beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 'pfe-stages-'));
  process.env['PFE_STAGES_STORAGE_DIR'] = directory;
  storage = new DocumentStorage();
});
afterAll(async () => {
  delete process.env['PFE_STAGES_STORAGE_DIR'];
  await rm(directory, { recursive: true, force: true });
});

describe('stockage des fichiers', () => {
  it('rend ce qui a été écrit, puis le retire', async () => {
    const key = await storage.save(Readable.from(['%PDF-', 'contenu']));
    expect(await text(await storage.open(key))).toBe('%PDF-contenu');
    await storage.remove(key);
    await expect(storage.open(key)).rejects.toThrow('ENOENT');
    await expect(storage.remove(key)).resolves.toBeUndefined();
  });

  it('ne laisse rien quand le flux échoue en route', async () => {
    async function* broken() {
      yield '%PDF-';
      throw new Error('coupure');
    }
    await expect(storage.save(Readable.from(broken()))).rejects.toThrow('coupure');
    expect(await readdir(directory)).toEqual([]);
  });

  it.each([
    '',
    '..',
    '../evil',
    'a/../b',
    '/etc/passwd',
    'C:/Windows/x',
    '..\\evil',
    '00000000-0000-4000-8000-000000000000/..',
    '00000000-0000-4000-8000-000000000000.part',
  ])('refuse la clé « %s »', async (key) => {
    await expect(storage.open(key)).rejects.toThrow('Clé de stockage invalide');
    await expect(storage.remove(key)).rejects.toThrow('Clé de stockage invalide');
  });
});
