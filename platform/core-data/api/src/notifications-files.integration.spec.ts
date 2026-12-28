import 'reflect-metadata';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from './prisma/prisma.service.js';
import { validateError, validateSchema, type ValidationResult } from './testing/contract.js';
import { bearer, createTestApp, PREFIX, type TestApp } from './testing/test-app.js';

/**
 * Tests d'intégration des notifications in-app et des fichiers (lot 3).
 * Suite autonome : elle nettoie les tables `notifications`, `email_outbox` et `files` ainsi que le
 * stockage local avant et après chaque test, sans toucher aux données du référentiel.
 */

function expectValid(result: ValidationResult): void {
  expect(result.errors ?? []).toEqual([]);
  expect(result.valid).toBe(true);
}

/** Corps de réponse binaire (supertest peut renvoyer un Buffer ou une chaîne selon le type MIME). */
function bodyAsBuffer(body: unknown): Buffer {
  if (Buffer.isBuffer(body)) {
    return body;
  }
  if (body instanceof ArrayBuffer) {
    return Buffer.from(body);
  }
  if (ArrayBuffer.isView(body)) {
    return Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  }
  if (typeof body === 'string') {
    return Buffer.from(body, 'utf8');
  }
  return Buffer.from(String(body));
}

describe('@estin/core-data-api — notifications et fichiers (PostgreSQL peuplé)', () => {
  let app: INestApplication;
  let tokens: TestApp['tokens'];
  let prisma: PrismaService;
  let filesDir: string;
  let previousFilesDir: string | undefined;

  const admin = (): string => bearer(tokens, 'adm-0001');
  const teacher = (): string => bearer(tokens, 'ens-0010');
  const departmentHead = (): string => bearer(tokens, 'ens-0009');
  const student = (): string => bearer(tokens, 'etu-0083');

  const get = (path: string, token?: string) => {
    const call = request(app.getHttpServer()).get(`${PREFIX}${path}`);
    return token === undefined ? call : call.set('Authorization', token);
  };
  const post = (path: string, token?: string) => {
    const call = request(app.getHttpServer()).post(`${PREFIX}${path}`);
    return token === undefined ? call : call.set('Authorization', token);
  };
  const patch = (path: string, token?: string) => {
    const call = request(app.getHttpServer()).patch(`${PREFIX}${path}`);
    return token === undefined ? call : call.set('Authorization', token);
  };
  const del = (path: string, token?: string) => {
    const call = request(app.getHttpServer()).delete(`${PREFIX}${path}`);
    return token === undefined ? call : call.set('Authorization', token);
  };

  async function resetState(): Promise<void> {
    await prisma.notification.deleteMany();
    await prisma.emailOutbox.deleteMany();
    await prisma.fileObject.deleteMany();
    rmSync(filesDir, { recursive: true, force: true });
  }

  beforeAll(async () => {
    previousFilesDir = process.env.CORE_DATA_FILES_DIR;
    filesDir = mkdtempSync(join(tmpdir(), 'estin-core-data-files-test-'));
    process.env.CORE_DATA_FILES_DIR = filesDir;

    const testApp = await createTestApp();
    app = testApp.app;
    tokens = testApp.tokens;
    prisma = app.get(PrismaService);
    await resetState();
  });

  afterEach(async () => {
    await resetState();
  });

  afterAll(async () => {
    await resetState();
    await app.close();
    if (previousFilesDir === undefined) {
      delete process.env.CORE_DATA_FILES_DIR;
    } else {
      process.env.CORE_DATA_FILES_DIR = previousFilesDir;
    }
    rmSync(filesDir, { recursive: true, force: true });
  });

  describe('notifications', () => {
    it('GET /notifications sans jeton → 401 AUTH_TOKEN_MISSING', async () => {
      const response = await get('/notifications').expect(401);
      expect(response.body).toMatchObject({ code: 'AUTH_TOKEN_MISSING' });
      expectValid(validateError(response.body));
    });

    it('POST /notifications par un étudiant → 403 (rôle)', async () => {
      const response = await post('/notifications', student())
        .send({ recipientId: 'etu-0045', type: 'info', title: 'Titre', body: 'Corps' })
        .expect(403);
      expect(response.body).toMatchObject({ code: 'AUTH_FORBIDDEN' });
      expectValid(validateError(response.body));
    });

    it('un administration notifie un étudiant → 201, et le destinataire le voit', async () => {
      const created = await post('/notifications', admin())
        .send({ recipientId: 'etu-0083', type: 'info', title: 'Bienvenue', body: 'Bonjour.' })
        .expect(201);
      expectValid(validateSchema('Notification', created.body));
      expect(created.body).toMatchObject({
        recipientId: 'etu-0083',
        senderId: 'adm-0001',
        type: 'info',
        title: 'Bienvenue',
        readAt: null,
      });
      expect(created.body.id).toMatch(/^not-[0-9]{4}$/);

      const list = await get('/notifications', student()).expect(200);
      expectValid(validateSchema('NotificationPage', list.body));
      expect(list.body.data.map((n: { id: string }) => n.id)).toContain(created.body.id);
    });

    it('isolation : un autre compte ne voit pas la notification', async () => {
      await post('/notifications', admin())
        .send({ recipientId: 'etu-0083', type: 'info', title: 'Privé', body: 'Corps' })
        .expect(201);

      const list = await get('/notifications', bearer(tokens, 'etu-0001')).expect(200);
      expect(list.body.data).toEqual([]);
    });

    it('un enseignant notifie un étudiant de son département → 201', async () => {
      const response = await post('/notifications', teacher())
        .send({ recipientId: 'etu-0083', type: 'cours', title: 'Rappel', body: 'Cours demain.' })
        .expect(201);
      expect(response.body.senderId).toBe('ens-0010');
      expect(response.body.recipientId).toBe('etu-0083');
    });

    it('un enseignant ne peut pas notifier un étudiant d’un autre département → 403', async () => {
      const response = await post('/notifications', teacher())
        .send({ recipientId: 'etu-0001', type: 'cours', title: 'Rappel', body: 'Cours.' })
        .expect(403);
      expect(response.body).toMatchObject({ code: 'AUTH_FORBIDDEN' });
    });

    it('un chef de département notifie un destinataire de son département → 201', async () => {
      const response = await post('/notifications', departmentHead())
        .send({ recipientId: 'etu-0083', type: 'info', title: 'Info', body: 'Corps.' })
        .expect(201);
      expect(response.body.senderId).toBe('ens-0009');
    });

    it('destinataire inconnu → 422 VALIDATION_FAILED', async () => {
      const response = await post('/notifications', admin())
        .send({ recipientId: 'etu-9999', type: 'info', title: 'Titre', body: 'Corps' })
        .expect(422);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
      expect(response.body.detail.fields).toEqual([
        { path: 'recipientId', rule: 'NOT_ALLOWED', message: 'Destinataire inconnu.' },
      ]);
    });

    it('corps invalide (champ manquant) → 422 avec detail.fields', async () => {
      const response = await post('/notifications', admin())
        .send({ recipientId: 'etu-0083', title: 'Sans type ni corps' })
        .expect(422);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
      const paths = response.body.detail.fields.map((f: { path: string }) => f.path);
      expect(paths).toEqual(expect.arrayContaining(['type', 'body']));
    });

    it('PATCH /notifications/{id}/read par le destinataire → 200, idempotent', async () => {
      const created = await post('/notifications', admin())
        .send({ recipientId: 'etu-0083', type: 'info', title: 'Titre', body: 'Corps' })
        .expect(201);

      const first = await patch(`/notifications/${created.body.id}/read`, student()).expect(200);
      expectValid(validateSchema('Notification', first.body));
      expect(first.body.readAt).not.toBeNull();

      const second = await patch(`/notifications/${created.body.id}/read`, student()).expect(200);
      expect(second.body.readAt).toBe(first.body.readAt);
    });

    it('PATCH /notifications/{id}/read par un non-destinataire → 404', async () => {
      const created = await post('/notifications', admin())
        .send({ recipientId: 'etu-0083', type: 'info', title: 'Titre', body: 'Corps' })
        .expect(201);

      await patch(`/notifications/${created.body.id}/read`, bearer(tokens, 'etu-0001')).expect(404);
    });

    it('PATCH /notifications/not-9999/read → 404', async () => {
      await patch('/notifications/not-9999/read', student()).expect(404);
    });

    it('GET /notifications respecte la pagination { data, pagination }', async () => {
      for (let index = 0; index < 3; index += 1) {
        await post('/notifications', admin())
          .send({ recipientId: 'etu-0083', type: 'info', title: `T${index}`, body: 'Corps' })
          .expect(201);
      }
      const page1 = await get('/notifications?page=1&pageSize=2', student()).expect(200);
      expect(page1.body.data).toHaveLength(2);
      expect(page1.body.pagination).toMatchObject({
        page: 1,
        pageSize: 2,
        totalItems: 3,
        totalPages: 2,
      });

      const page2 = await get('/notifications?page=2&pageSize=2', student()).expect(200);
      expect(page2.body.data).toHaveLength(1);
    });
  });

  describe('fichiers', () => {
    const content = Buffer.from('Hello, monde ! — données fictives.');
    const contentBase64 = content.toString('base64');

    it('POST /files → 201 puis GET /files/{id} renvoie les métadonnées', async () => {
      const created = await post('/files', student())
        .send({ fileName: 'note.txt', mimeType: 'text/plain', contentBase64 })
        .expect(201);
      expectValid(validateSchema('FileObject', created.body));
      expect(created.body).toMatchObject({
        ownerId: 'etu-0083',
        fileName: 'note.txt',
        mimeType: 'text/plain',
        size: content.length,
      });
      expect(created.body.sha256).toMatch(/^[a-f0-9]{64}$/);

      const metadata = await get(`/files/${created.body.id}`, student()).expect(200);
      expect(metadata.body).toEqual(created.body);
    });

    it('aller-retour upload / téléchargement du contenu', async () => {
      const binary = Buffer.from([
        0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0xff, 0x00, 0xfe,
      ]);
      const created = await post('/files', student())
        .send({
          fileName: 'doc.pdf',
          mimeType: 'application/pdf',
          contentBase64: binary.toString('base64'),
        })
        .expect(201);

      const downloaded = await get(`/files/${created.body.id}/content`, student()).expect(200);
      expect(bodyAsBuffer(downloaded.body).equals(binary)).toBe(true);
    });

    it('type MIME non autorisé → 422', async () => {
      const response = await post('/files', student())
        .send({ fileName: 'note.zip', mimeType: 'application/zip', contentBase64 })
        .expect(422);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
    });

    it('fichier de plus de 5 Mo → 422', async () => {
      const large = Buffer.alloc(5 * 1024 * 1024 + 1, 0x61).toString('base64');
      const response = await post('/files', student())
        .send({ fileName: 'gros.txt', mimeType: 'text/plain', contentBase64: large })
        .expect(422);
      expect(response.body).toMatchObject({ code: 'VALIDATION_FAILED' });
      expect(response.body.detail.fields).toEqual([
        {
          path: 'contentBase64',
          rule: 'MAX_LENGTH',
          message: 'Le fichier ne peut pas dépasser 5 Mo.',
        },
      ]);
    });

    it('nom avec ../ → nettoyé, pas de traversée', async () => {
      const created = await post('/files', student())
        .send({ fileName: '../../secret.txt', mimeType: 'text/plain', contentBase64 })
        .expect(201);
      expect(created.body.fileName).toBe('secret.txt');
    });

    it('accès par un autre utilisateur → 403', async () => {
      const created = await post('/files', student())
        .send({ fileName: 'note.txt', mimeType: 'text/plain', contentBase64 })
        .expect(201);

      await get(`/files/${created.body.id}`, bearer(tokens, 'etu-0001')).expect(403);
      await get(`/files/${created.body.id}/content`, bearer(tokens, 'etu-0001')).expect(403);
    });

    it('administration lit le fichier d’un autre compte', async () => {
      const created = await post('/files', student())
        .send({ fileName: 'note.txt', mimeType: 'text/plain', contentBase64 })
        .expect(201);

      await get(`/files/${created.body.id}`, admin()).expect(200);
    });

    it('DELETE /files/{id} → 204 puis GET → 404 (suppression logique)', async () => {
      const created = await post('/files', student())
        .send({ fileName: 'note.txt', mimeType: 'text/plain', contentBase64 })
        .expect(201);

      await del(`/files/${created.body.id}`, student()).expect(204);
      await get(`/files/${created.body.id}`, student()).expect(404);
      await get(`/files/${created.body.id}/content`, student()).expect(404);
    });

    it('suppression par un autre utilisateur → 403', async () => {
      const created = await post('/files', student())
        .send({ fileName: 'note.txt', mimeType: 'text/plain', contentBase64 })
        .expect(201);

      await del(`/files/${created.body.id}`, bearer(tokens, 'etu-0001')).expect(403);
    });

    it('GET /files/fil-9999 → 404', async () => {
      await get('/files/fil-9999', student()).expect(404);
    });
  });
});
