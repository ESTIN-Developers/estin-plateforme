import 'reflect-metadata';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { validateError, validateSchema } from '../testing/contract.js';
import { bearer, createTestApp, PREFIX, type TestApp } from '../testing/test-app.js';

const MAX_FILE_BYTES = 5 * 1024 * 1024;

describe('@estin/core-data-api - fichiers (Sprint 3)', () => {
  let app: INestApplication;
  let tokens: TestApp['tokens'];
  let prisma: PrismaService;
  let filesDir: string;
  let previousFilesDir: string | undefined;

  const admin = (): string => bearer(tokens, 'adm-0001');
  const teacher = (): string => bearer(tokens, 'ens-0010');
  const student = (): string => bearer(tokens, 'etu-0083');

  const upload = (token: string | undefined, body: Record<string, unknown>): request.Test => {
    const call = request(app.getHttpServer())
      .post(`${PREFIX}/files`)
      .set('Content-Type', 'application/json');
    return (token === undefined ? call : call.set('Authorization', token)).send(body);
  };

  const filePayload = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
    fileName: 'note.txt',
    mimeType: 'text/plain',
    contentBase64: Buffer.from('bonjour fichier', 'utf8').toString('base64'),
    ...overrides,
  });

  const cleanup = async (): Promise<void> => {
    await prisma.storedFile.deleteMany({});
  };

  beforeAll(async () => {
    previousFilesDir = process.env.CORE_DATA_FILES_DIR;
    filesDir = mkdtempSync(join(tmpdir(), 'estin-core-data-files-test-'));
    process.env.CORE_DATA_FILES_DIR = filesDir;

    const testApp = await createTestApp();
    app = testApp.app;
    tokens = testApp.tokens;
    prisma = app.get(PrismaService);
  });

  afterEach(async () => {
    await cleanup();
  });

  afterAll(async () => {
    await cleanup();
    await app.close();
    if (previousFilesDir === undefined) {
      delete process.env.CORE_DATA_FILES_DIR;
    } else {
      process.env.CORE_DATA_FILES_DIR = previousFilesDir;
    }
    rmSync(filesDir, { recursive: true, force: true });
  });

  it('refuse un dépôt sans jeton (401)', async () => {
    const response = await upload(undefined, filePayload()).expect(401);
    expect(response.body).toMatchObject({ code: 'AUTH_TOKEN_MISSING' });
    expect(validateError(response.body).valid).toBe(true);
  });

  it('dépose un fichier, expose ses métadonnées et son contenu au propriétaire', async () => {
    const content = Buffer.from('bonjour fichier', 'utf8');
    const response = await upload(student(), filePayload()).expect(201);
    expect(validateSchema('FileObject', response.body).valid).toBe(true);
    expect(response.body).toMatchObject({
      ownerId: 'etu-0083',
      fileName: 'note.txt',
      mimeType: 'text/plain',
      size: content.length,
      sha256: createHash('sha256').update(content).digest('hex'),
    });
    expect(response.body.id).toMatch(/^fil-[0-9]{4}$/);

    const id = response.body.id as string;
    const metadata = await request(app.getHttpServer())
      .get(`${PREFIX}/files/${id}`)
      .set('Authorization', student())
      .expect(200);
    expect(validateSchema('FileObject', metadata.body).valid).toBe(true);
    expect(metadata.body).toEqual(response.body);

    const downloaded = await request(app.getHttpServer())
      .get(`${PREFIX}/files/${id}/content`)
      .set('Authorization', student())
      .expect(200);
    expect(downloaded.headers['content-type']).toContain('application/octet-stream');
    expect(Buffer.from(downloaded.body)).toEqual(content);
  });

  it('autorise administration à lire et supprimer, mais refuse les autres rôles', async () => {
    const created = await upload(student(), filePayload({ fileName: 'prive.txt' })).expect(201);
    const id = created.body.id as string;

    const metadataByAdmin = await request(app.getHttpServer())
      .get(`${PREFIX}/files/${id}`)
      .set('Authorization', admin())
      .expect(200);
    expect(metadataByAdmin.body.id).toBe(id);

    const contentByAdmin = await request(app.getHttpServer())
      .get(`${PREFIX}/files/${id}/content`)
      .set('Authorization', admin())
      .expect(200);
    expect(Buffer.from(contentByAdmin.body).toString('utf8')).toBe('bonjour fichier');

    const forbidden = await request(app.getHttpServer())
      .get(`${PREFIX}/files/${id}`)
      .set('Authorization', teacher())
      .expect(403);
    expect(forbidden.body).toMatchObject({ code: 'AUTH_FORBIDDEN' });
    expect(validateError(forbidden.body).valid).toBe(true);

    await request(app.getHttpServer())
      .delete(`${PREFIX}/files/${id}`)
      .set('Authorization', admin())
      .expect(204);

    const afterDelete = await request(app.getHttpServer())
      .get(`${PREFIX}/files/${id}`)
      .set('Authorization', admin())
      .expect(404);
    expect(afterDelete.body).toMatchObject({ code: 'RESOURCE_NOT_FOUND' });
  });

  it('supprime logiquement un fichier et refuse ensuite métadonnées et contenu', async () => {
    const created = await upload(student(), filePayload()).expect(201);
    const id = created.body.id as string;

    await request(app.getHttpServer())
      .delete(`${PREFIX}/files/${id}`)
      .set('Authorization', student())
      .expect(204);

    const metadata = await request(app.getHttpServer())
      .get(`${PREFIX}/files/${id}`)
      .set('Authorization', student())
      .expect(404);
    expect(metadata.body).toMatchObject({ code: 'RESOURCE_NOT_FOUND' });

    const content = await request(app.getHttpServer())
      .get(`${PREFIX}/files/${id}/content`)
      .set('Authorization', student())
      .expect(404);
    expect(content.body).toMatchObject({ code: 'RESOURCE_NOT_FOUND' });

    const row = await prisma.storedFile.findUnique({ where: { id } });
    expect(row?.deletedAt).not.toBeNull();
  });

  it('nettoie le nom de fichier pour empêcher toute traversée de chemin', async () => {
    const response = await upload(
      student(),
      filePayload({ fileName: '../dossier/secret/note.txt' }),
    ).expect(201);
    expect(response.body.fileName).toBe('note.txt');
  });

  it('refuse un MIME non autorisé, un base64 invalide, un nom vide et un fichier trop grand', async () => {
    const badMime = await upload(student(), filePayload({ mimeType: 'application/zip' })).expect(
      422,
    );
    expect(validateError(badMime.body).valid).toBe(true);

    const badBase64 = await upload(student(), filePayload({ contentBase64: '###' })).expect(422);
    expect(validateError(badBase64.body).valid).toBe(true);

    const emptyName = await upload(student(), filePayload({ fileName: '   ' })).expect(422);
    expect(validateError(emptyName.body).valid).toBe(true);

    const tooLarge = await upload(
      student(),
      filePayload({
        contentBase64: Buffer.alloc(MAX_FILE_BYTES + 1).toString('base64'),
      }),
    ).expect(422);
    expect(validateError(tooLarge.body).valid).toBe(true);
  });

  it('renvoie 422 sur un identifiant mal formé et 404 sur un fichier inconnu', async () => {
    const malformed = await request(app.getHttpServer())
      .get(`${PREFIX}/files/fil-1`)
      .set('Authorization', admin())
      .expect(422);
    expect(validateError(malformed.body).valid).toBe(true);

    const unknown = await request(app.getHttpServer())
      .get(`${PREFIX}/files/fil-9999`)
      .set('Authorization', admin())
      .expect(404);
    expect(unknown.body).toMatchObject({ code: 'RESOURCE_NOT_FOUND' });
  });
});
