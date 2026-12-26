import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocumentStorage } from '../storage/document-storage.js';
import { MAX_PDF_BYTES } from '../storage/pdf-upload.js';
import {
  PDF,
  createTemporaryStorage,
  download,
  seedAssignment,
  seedDefense,
  uploadPdf,
} from '../testing/pfe-files.js';
import {
  ADMIN,
  COLLEAGUE,
  HEAD,
  STUDENT,
  TEACHER,
  createTestApp,
  resetTestApp,
  type TestApp,
  type TestPerson,
} from '../testing/test-app.js';
import { lockPfeFile } from './pfe-file.js';

const OTHER_STUDENT: TestPerson = { id: 'etu-0084', roles: ['student'] };
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';
const JURY = { president: COLLEAGUE, member: HEAD };
const TYPES = ['authorization', 'thesis', 'plagiarism_report'] as const;

let test: TestApp;
let stored: Awaited<ReturnType<typeof createTemporaryStorage>>;
beforeAll(async () => {
  stored = await createTemporaryStorage();
  test = await createTestApp();
});
afterAll(async () => {
  await test.app.close();
  await stored.remove();
});
beforeEach(async () => {
  vi.restoreAllMocks();
  await resetTestApp(test);
  await stored.empty();
});

const uploaderOf = (type: string) => (type === 'authorization' ? TEACHER : STUDENT);
const upload = (id: string, type: string, person = uploaderOf(type), content = PDF) =>
  uploadPdf(test, person, `/files/${id}/documents/${type}`, content);
const fileOf = async (id: string, person: TestPerson = ADMIN) =>
  (await test.call(person, 'get', `/files/${id}`)).body;
const schedule = (id: string) => seedDefense(test.prisma, id, JURY);

/** Exécute `change` une fois le fichier écrit, avant la transaction qui l'enregistre. */
function changeDuringUpload(change: () => Promise<unknown>): void {
  const storage = test.app.get(DocumentStorage);
  const save = storage.save.bind(storage);
  vi.spyOn(storage, 'save').mockImplementationOnce(async (content) => {
    const key = await save(content);
    await change();
    return key;
  });
}

async function expectNothingRecorded(): Promise<void> {
  expect(await test.prisma.documentVersion.count()).toBe(0);
  expect(await test.prisma.auditEvent.count()).toBe(0);
  expect(await test.prisma.notification.count()).toBe(0);
  // Multer répond parfois avant la fin du ménage.
  await vi.waitFor(async () => expect(await stored.files()).toEqual([]));
}

describe('dépôt d’une pièce', () => {
  it.each([
    ['thesis', STUDENT, TEACHER],
    ['plagiarism_report', STUDENT, TEACHER],
    ['authorization', TEACHER, STUDENT],
  ])('%s : enregistre, journalise et prévient l’autre partie', async (type, by, to) => {
    const id = await seedAssignment(test);
    const response = await upload(id, type, by);
    expect(response.status).toBe(201);
    const sha256 = createHash('sha256').update(PDF).digest('hex');
    expect(response.body).toEqual({
      id: expect.any(String),
      type,
      version: 1,
      fileName: 'mémoire.pdf',
      size: PDF.length,
      sha256,
      uploadedBy: by.id,
      createdAt: expect.any(String),
    });
    expect(await stored.files()).toHaveLength(1);

    expect(await test.prisma.auditEvent.findMany()).toMatchObject([
      {
        actorId: by.id,
        action: 'document_uploaded',
        entityType: 'document',
        entityId: response.body.id,
        details: {
          fileId: id,
          document: type,
          version: '1',
          fileName: 'mémoire.pdf',
          sha256,
          studentId: STUDENT.id,
          title: 'Plateforme de gestion des PFE',
        },
      },
    ]);
    expect(await test.prisma.notification.findMany()).toMatchObject([
      {
        recipientId: to.id,
        type: 'document_uploaded',
        params: { document: type, uploadedBy: by.id, title: 'Plateforme de gestion des PFE' },
        link: `/dossiers/${id}`,
      },
    ]);
  });

  it('garde chaque version, numérotée par pièce', async () => {
    const id = await seedAssignment(test);
    const first = Buffer.from('%PDF-première');
    const second = Buffer.from('%PDF-seconde');
    const v1 = await upload(id, 'thesis', STUDENT, first);
    const v2 = await upload(id, 'thesis', STUDENT, second);
    expect([v1.body.version, v2.body.version]).toEqual([1, 2]);
    expect((await upload(id, 'plagiarism_report')).body.version).toBe(1);
    expect(await stored.files()).toHaveLength(3);

    const versions = await test.call(STUDENT, 'get', `/files/${id}/documents/thesis/versions`);
    expect(versions.body.items.map((item: { version: number }) => item.version)).toEqual([2, 1]);
    for (const [version, content] of [
      [v1, first],
      [v2, second],
    ] as const) {
      const response = await download(
        test,
        STUDENT,
        `/files/${id}/versions/${version.body.id}/content`,
      );
      expect(response.body).toEqual(content);
    }
  });

  it('dit ce qui manque jusqu’au dossier complet', async () => {
    const id = await seedAssignment(test);
    expect(await fileOf(id)).toMatchObject({
      status: 'incomplete',
      missingDocuments: [...TYPES],
      documents: [],
      defenseId: null,
    });
    await upload(id, 'thesis');
    await upload(id, 'thesis');
    await upload(id, 'authorization');
    // Critère d'acceptation : seul le rapport de plagiat manque.
    expect(await fileOf(id)).toMatchObject({
      status: 'incomplete',
      missingDocuments: ['plagiarism_report'],
    });
    await upload(id, 'plagiarism_report');
    expect(await fileOf(id)).toMatchObject({
      status: 'complete',
      missingDocuments: [],
      documents: [
        { type: 'authorization', version: 1 },
        { type: 'thesis', version: 2 },
        { type: 'plagiarism_report', version: 1 },
      ],
    });
  });

  it.each<[string, TestPerson, string, number]>([
    ['l’étudiant ne dépose pas l’autorisation', STUDENT, 'authorization', 403],
    ['l’encadrant ne dépose pas le mémoire', TEACHER, 'thesis', 403],
    ['l’encadrant ne dépose pas le rapport de plagiat', TEACHER, 'plagiarism_report', 403],
    ['la scolarité ne dépose rien', ADMIN, 'thesis', 403],
    ['un autre étudiant ne voit pas le dossier', OTHER_STUDENT, 'thesis', 404],
    ['un autre enseignant ne voit pas le dossier', COLLEAGUE, 'authorization', 404],
    ['un type inconnu est refusé', STUDENT, 'rapport', 422],
  ])('%s, sans rien lire du fichier', async (_rule, person, type, status) => {
    const id = await seedAssignment(test);
    const save = vi.spyOn(test.app.get(DocumentStorage), 'save');
    // Un contenu qui ne serait refusé (422) qu'après lecture.
    const response = await upload(id, type, person, Buffer.from('pas un PDF'));
    expect(response.status).toBe(status);
    expect(save).not.toHaveBeenCalled();
    await expectNothingRecorded();
  });

  it('refuse dès que la soutenance est programmée, et garde l’historique lisible', async () => {
    const id = await seedAssignment(test);
    const version = (await upload(id, 'thesis')).body;
    const defenseId = await schedule(id);

    for (const type of ['thesis', 'authorization']) {
      const response = await upload(id, type);
      expect(response.status).toBe(409);
      expect(response.body.code).toBe('PFE_STAGES_FILE_LOCKED');
    }
    expect(await test.prisma.documentVersion.count()).toBe(1);
    expect(await stored.files()).toHaveLength(1);
    expect(await fileOf(id)).toMatchObject({ defenseId });
    const content = await download(test, STUDENT, `/files/${id}/versions/${version.id}/content`);
    expect(content.status).toBe(200);
  });

  it.each([
    ['une soutenance programmée', 409, (id: string) => schedule(id)],
    [
      'une affectation annulée',
      404,
      (id: string) =>
        test.prisma.assignment.update({
          where: { id },
          data: { status: 'cancelled', cancelledBy: ADMIN.id, cancelledAt: new Date() },
        }),
    ],
  ])('retire le fichier si %s survient pendant l’envoi', async (_change, status, change) => {
    const id = await seedAssignment(test);
    changeDuringUpload(() => change(id));
    expect((await upload(id, 'thesis')).status).toBe(status);
    await expectNothingRecorded();
  });

  it('attend la programmation en cours, puis refuse', async () => {
    const id = await seedAssignment(test);
    let settled = false;
    let response: Promise<{ status: number }> | undefined;
    await test.prisma.$transaction(async (tx) => {
      await lockPfeFile(tx, id);
      response = upload(id, 'thesis').then((r) => {
        settled = true;
        return r;
      });
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(settled).toBe(false);
      await seedDefense(tx, id, JURY);
    });
    expect((await response)?.status).toBe(409);
    await expectNothingRecorded();
  });

  it('numérote sans doublon des dépôts simultanés', async () => {
    const id = await seedAssignment(test);
    const responses = await Promise.all(Array.from({ length: 6 }, () => upload(id, 'thesis')));
    expect(responses.map((r) => r.body.version).sort()).toEqual([1, 2, 3, 4, 5, 6]);
    expect(await stored.files()).toHaveLength(6);
  });
});

describe('contrôle du fichier', () => {
  it.each<[string, Buffer]>([
    ['un ZIP renommé en .pdf', Buffer.from('PK\u0003\u0004 archive')],
    ['une page HTML', Buffer.from('<html>pas un PDF</html>')],
    ['un fichier vide', Buffer.alloc(0)],
    ['un fichier plus court que la signature', Buffer.from('%PDF')],
  ])('refuse %s', async (_name, content) => {
    const response = await upload(await seedAssignment(test), 'thesis', STUDENT, content);
    expect(response.status).toBe(422);
    expect(response.body).toMatchObject({
      code: 'VALIDATION_FAILED',
      detail: { fields: [{ path: 'file', rule: 'FORMAT' }] },
    });
    await expectNothingRecorded();
  });

  it('accepte un PDF quel que soit le type déclaré', async () => {
    const id = await seedAssignment(test);
    const response = await test
      .request(STUDENT, 'post', `/files/${id}/documents/thesis`)
      .attach('file', PDF, { filename: 'x.bin', contentType: 'application/octet-stream' });
    expect(response.status).toBe(201);
  });

  it('accepte 20 Mio exactement', async () => {
    const content = Buffer.alloc(MAX_PDF_BYTES);
    PDF.copy(content);
    const response = await upload(await seedAssignment(test), 'thesis', STUDENT, content);
    expect(response.status).toBe(201);
    expect(response.body.size).toBe(MAX_PDF_BYTES);
  });

  it('refuse un octet de plus, sans rien garder', async () => {
    const content = Buffer.alloc(MAX_PDF_BYTES + 1);
    PDF.copy(content);
    const response = await upload(await seedAssignment(test), 'thesis', STUDENT, content);
    expect(response.status).toBe(413);
    expect(response.body.code).toBe('PAYLOAD_TOO_LARGE');
    await expectNothingRecorded();
  });

  it('demande le champ `file` quand il manque', async () => {
    const path = `/files/${await seedAssignment(test)}/documents/thesis`;
    for (const response of [
      await test.call(STUDENT, 'post', path, { file: 'x' }),
      await test.request(STUDENT, 'post', path),
    ]) {
      expect(response.status).toBe(422);
      expect(response.body.detail.fields).toMatchObject([{ path: 'file', rule: 'REQUIRED' }]);
    }
    await expectNothingRecorded();
  });

  it.each(['autre', 'file2'])('refuse un fichier envoyé sous « %s »', async (field) => {
    const id = await seedAssignment(test);
    const response = await test
      .request(STUDENT, 'post', `/files/${id}/documents/thesis`)
      .attach(field, PDF, 'x.pdf');
    expect(response.status).toBe(400);
    await expectNothingRecorded();
  });

  const partHeader =
    '--b\r\nContent-Disposition: form-data; name="file"; filename="x.pdf"\r\n\r\n%PDF-1.7';

  it('ne garde rien d’un envoi tronqué', async () => {
    const id = await seedAssignment(test);
    const response = await test
      .request(STUDENT, 'post', `/files/${id}/documents/thesis`)
      .set('Content-Type', 'multipart/form-data; boundary=b')
      .send(partHeader);
    expect(response.status).toBe(400);
    await expectNothingRecorded();
  });

  it('ne garde rien d’un envoi abandonné par le client', async () => {
    const id = await seedAssignment(test);
    // supertest n'envoie un corps par morceaux qu'à un serveur qui écoute déjà.
    await test.app.listen(0);
    const call = test
      .request(STUDENT, 'post', `/files/${id}/documents/thesis`)
      .set('Content-Type', 'multipart/form-data; boundary=b');
    call.on('error', () => undefined);
    call.write(partHeader);
    await vi.waitFor(async () => expect(await stored.files()).toHaveLength(1));
    call.abort();
    await expectNothingRecorded();
  });
});

describe('lecture des dossiers', () => {
  it.each<[string, TestPerson, number]>([
    ['son étudiant', STUDENT, 200],
    ['son encadrant', TEACHER, 200],
    ['la scolarité', ADMIN, 200],
    ['un autre étudiant', OTHER_STUDENT, 404],
    ['un autre enseignant', COLLEAGUE, 404],
    ['un chef de département non encadrant', HEAD, 404],
  ])('dossier, versions et téléchargement : %s → %i', async (_who, person, status) => {
    const id = await seedAssignment(test);
    const version = (await upload(id, 'thesis')).body;
    for (const path of [
      `/files/${id}`,
      `/files/${id}/documents/thesis/versions`,
      `/files/${id}/versions/${version.id}/content`,
    ]) {
      expect((await test.call(person, 'get', path)).status, path).toBe(status);
    }
  });

  it('le jury lit le dossier sans rien y déposer, jusqu’à la déprogrammation', async () => {
    const id = await seedAssignment(test);
    const version = (await upload(id, 'thesis')).body;
    const paths = [
      `/files/${id}`,
      `/files/${id}/documents/thesis/versions`,
      `/files/${id}/versions/${version.id}/content`,
    ];
    const statuses = (person: TestPerson) =>
      Promise.all(paths.map(async (path) => (await test.call(person, 'get', path)).status));
    const defenseId = await schedule(id);

    for (const examiner of [JURY.president, JURY.member]) {
      expect(await statuses(examiner)).toEqual([200, 200, 200]);
      expect((await upload(id, 'thesis', examiner)).status).toBe(403);
      // La liste reste celle de ses propres étudiants.
      expect((await test.call(examiner, 'get', '/files')).body.items).toEqual([]);
    }
    expect(await statuses(OTHER_STUDENT)).toEqual([404, 404, 404]);

    await test.prisma.defense.delete({ where: { id: defenseId } });
    expect(await statuses(JURY.president)).toEqual([404, 404, 404]);
  });

  it('télécharge en pièce jointe, avec le nom d’origine et sans cache', async () => {
    const id = await seedAssignment(test);
    const version = (await upload(id, 'thesis')).body;
    const response = await download(test, STUDENT, `/files/${id}/versions/${version.id}/content`);
    expect(response.headers).toMatchObject({
      'content-type': 'application/pdf',
      'content-length': String(PDF.length),
      'content-disposition': `attachment; filename="memoire.pdf"; filename*=UTF-8''m%C3%A9moire.pdf`,
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, no-store',
    });
    expect(response.body).toEqual(PDF);
  });

  it('une version d’un autre dossier est introuvable, même pour la scolarité', async () => {
    const mine = await seedAssignment(test);
    const theirs = await seedAssignment(test, { student: OTHER_STUDENT, supervisor: COLLEAGUE });
    const secret = (await upload(theirs, 'thesis', OTHER_STUDENT)).body;
    for (const person of [STUDENT, ADMIN]) {
      const response = await test.call(
        person,
        'get',
        `/files/${mine}/versions/${secret.id}/content`,
      );
      expect(response.status).toBe(404);
    }
    for (const versionId of ['abc', UNKNOWN_ID]) {
      const path = `/files/${mine}/versions/${versionId}/content`;
      expect((await test.call(STUDENT, 'get', path)).status).toBe(404);
    }
  });

  it('une affectation annulée n’a plus de dossier', async () => {
    const id = await seedAssignment(test);
    await test.prisma.assignment.update({
      where: { id },
      data: { status: 'cancelled', cancelledBy: ADMIN.id, cancelledAt: new Date() },
    });
    expect((await test.call(STUDENT, 'get', `/files/${id}`)).status).toBe(404);
    expect((await upload(id, 'thesis')).status).toBe(404);
    expect((await test.call(ADMIN, 'get', '/files')).body.items).toEqual([]);
    expect((await test.call(ADMIN, 'get', '/files/abc')).status).toBe(404);
  });

  it('liste selon le rôle, l’année et l’état, triée par étudiant', async () => {
    const mine = await seedAssignment(test);
    const complete = await seedAssignment(test, { student: OTHER_STUDENT });
    const foreign = await seedAssignment(test, {
      student: { id: 'etu-0001', roles: ['student'] },
      supervisor: COLLEAGUE,
    });
    const old = await seedAssignment(test, {
      student: { id: 'etu-0002', roles: ['student'] },
      academicYear: '2025-2026',
    });
    for (const type of TYPES)
      await upload(complete, type, type === 'authorization' ? TEACHER : OTHER_STUDENT);

    const ids = async (person: TestPerson, query = '') => {
      const response = await test.call(person, 'get', `/files${query}`);
      expect(response.status).toBe(200);
      return response.body.items.map((item: { id: string }) => item.id);
    };
    expect(await ids(STUDENT)).toEqual([mine]);
    expect(await ids(TEACHER)).toEqual([mine, complete]);
    expect(await ids(ADMIN)).toEqual([foreign, mine, complete]);
    expect(await ids(ADMIN, '?status=complete')).toEqual([complete]);
    expect(await ids(ADMIN, '?status=incomplete')).toEqual([foreign, mine]);
    expect(await ids(TEACHER, '?status=complete')).toEqual([complete]);
    expect(await ids(HEAD)).toEqual([]);
    expect(await ids({ id: 'etu-0002', roles: ['student'] })).toEqual([old]);
    expect((await test.call(ADMIN, 'get', '/files?status=presque')).status).toBe(422);
  });
});
