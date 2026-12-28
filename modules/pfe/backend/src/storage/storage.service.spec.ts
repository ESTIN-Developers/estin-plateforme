import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_STORAGE_DIR, StorageService, isPdf } from './storage.service.js';

/**
 * Stockage local des pièces (règles de code:apps/api/src/core/storage/storage.service.ts) : noms générés,
 * jamais de chemin fourni par l'utilisateur, aucune sortie du dossier de stockage. Sans base : un
 * dossier temporaire, supprimé à la fin.
 */

const PDF = Buffer.from('%PDF-1.4\n%%EOF\n', 'latin1');
const KEY = /^\d{4}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.pdf$/;

const read = async (stream: NodeJS.ReadableStream) => {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk as Buffer));
  return Buffer.concat(chunks);
};

describe('StorageService (stockage local des pièces)', () => {
  let root: string;
  let storage: StorageService;
  const previous = process.env['PFE_STORAGE_DIR'];

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'pfe-storage-'));
    process.env['PFE_STORAGE_DIR'] = root;
    storage = new StorageService();
  });

  afterEach(() => {
    if (previous === undefined) delete process.env['PFE_STORAGE_DIR'];
    else process.env['PFE_STORAGE_DIR'] = previous;
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('dossier : PFE_STORAGE_DIR, sinon modules/pfe/backend/storage', () => {
    expect(storage.root).toBe(root);
    delete process.env['PFE_STORAGE_DIR'];
    expect(new StorageService().root).toBe(DEFAULT_STORAGE_DIR);
    expect(DEFAULT_STORAGE_DIR).toBe(fileURLToPath(new URL('../../storage', import.meta.url)));
    process.env['PFE_STORAGE_DIR'] = '';
    expect(new StorageService().root).toBe(DEFAULT_STORAGE_DIR);
  });

  it('enregistre sous un nom généré (année/uuid.pdf), avec empreinte et taille, sans fichier provisoire', async () => {
    const stored = await storage.save(PDF);

    expect(stored.key).toMatch(KEY);
    expect(stored.key.startsWith(`${new Date().getUTCFullYear()}/`)).toBe(true);
    expect(stored.size).toBe(PDF.length);
    expect(stored.sha256).toBe(createHash('sha256').update(PDF).digest('hex'));
    expect(await readFile(join(root, stored.key))).toEqual(PDF);
    const year = stored.key.split('/')[0] as string;
    expect((await readdir(join(root, year))).filter((name) => name.endsWith('.part'))).toEqual([]);

    const other = await storage.save(PDF);
    expect(other.key).not.toBe(stored.key);
  });

  it('ouvre un fichier enregistré : contenu et taille', async () => {
    const stored = await storage.save(PDF);
    const file = await storage.open(stored.key);

    expect(file.size).toBe(PDF.length);
    expect(await read(file.stream)).toEqual(PDF);
  });

  it('supprime un fichier ; supprimer un fichier absent ne lève pas', async () => {
    const stored = await storage.save(PDF);
    await storage.remove(stored.key);
    await expect(readFile(join(root, stored.key))).rejects.toThrow();
    await expect(storage.remove(stored.key)).resolves.toBeUndefined();
  });

  it('fichier absent : open lève (ENOENT) avant tout envoi', async () => {
    await expect(storage.open('2026/00000000-0000-4000-8000-000000000000.pdf')).rejects.toThrow(
      /ENOENT/,
    );
  });

  it.each([
    '../../etc/passwd',
    '/etc/passwd',
    '2026/../../secret.pdf',
    '2026/memoire.pdf',
    '2026/00000000-0000-4000-8000-000000000000.pdf/..',
    '',
  ])('refuse toute clé qui n’est pas une clé générée : %j', async (key) => {
    await expect(storage.open(key)).rejects.toThrow('Clé de stockage invalide');
    await expect(storage.remove(key)).rejects.toThrow('Clé de stockage invalide');
  });

  it('isPdf : un PDF commence par « %PDF- » (ni l’extension ni le type annoncé ne suffisent)', () => {
    expect(isPdf(PDF)).toBe(true);
    expect(isPdf(Buffer.from('PK\u0003\u0004 docx', 'latin1'))).toBe(false);
    expect(isPdf(Buffer.from('%PDF', 'latin1'))).toBe(false);
    expect(isPdf(Buffer.alloc(0))).toBe(false);
  });

  it('isPdf : il se termine par « %%EOF » dans son dernier Ko (contrôle de fin, signature seule refusée)', () => {
    // LOG-7 : signature PDF suivie d'autre chose (page HTML) → refusé.
    expect(isPdf(Buffer.from('%PDF-1.4\n<html><script>alert(1)</script></html>', 'latin1'))).toBe(
      false,
    );
    expect(isPdf(Buffer.from('%PDF-', 'latin1'))).toBe(false);
    // Fin de fichier usuelle : saut de ligne ou espaces après le marqueur.
    expect(isPdf(Buffer.from('%PDF-1.7\n%%EOF', 'latin1'))).toBe(true);
    expect(isPdf(Buffer.from('%PDF-1.7\n%%EOF\r\n  \n', 'latin1'))).toBe(true);
    // Mises à jour incrémentales : seul le dernier marqueur compte.
    const big = Buffer.concat([
      Buffer.from('%PDF-1.4\n', 'latin1'),
      Buffer.alloc(4096, 0x20),
      Buffer.from('\n%%EOF\n', 'latin1'),
    ]);
    expect(isPdf(big)).toBe(true);
    // Marqueur hors du dernier Ko (suivi de plus de 1 024 octets) → refusé.
    const trailing = Buffer.concat([PDF, Buffer.alloc(1024, 0x41)]);
    expect(isPdf(trailing)).toBe(false);
  });
});
