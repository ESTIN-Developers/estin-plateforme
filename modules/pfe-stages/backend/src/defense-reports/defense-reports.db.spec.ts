import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocumentStorage } from '../storage/document-storage.js';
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

// L'encadrant est TEACHER ; le président COLLEAGUE, l'autre examinateur HEAD.
const PRESIDENT = COLLEAGUE;
const MEMBER = HEAD;
const OUTSIDER: TestPerson = { id: 'ens-0012', roles: ['teacher'] };
const OTHER_STUDENT: TestPerson = { id: 'etu-0084', roles: ['student'] };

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

async function defense(
  status: 'scheduled' | 'held' | 'report_submitted' | 'archived' = 'held',
  student = STUDENT,
  president = PRESIDENT,
): Promise<string> {
  const assignmentId = await seedAssignment(test, { student });
  return seedDefense(test.prisma, assignmentId, { status, president, member: MEMBER });
}
const upload = (id: string, person = PRESIDENT, content = PDF) =>
  uploadPdf(test, person, `/defenses/${id}/reports`, content, 'PV signé.pdf');
const statusOf = async (id: string) =>
  (await test.prisma.defense.findUniqueOrThrow({ where: { id } })).status;

describe('dépôt du rapport', () => {
  it('le président dépose : la soutenance avance, l’étudiant et l’encadrant sont prévenus', async () => {
    const id = await defense('held');
    const response = await upload(id);
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      defenseId: id,
      version: 1,
      fileName: 'PV signé.pdf',
      size: PDF.length,
      uploadedBy: PRESIDENT.id,
    });
    expect(response.body).not.toHaveProperty('storageKey');
    expect(await statusOf(id)).toBe('report_submitted');

    expect(await test.prisma.auditEvent.findMany()).toMatchObject([
      {
        actorId: PRESIDENT.id,
        action: 'defense_report_uploaded',
        entityType: 'defense_report',
        entityId: response.body.id,
        details: {
          defenseId: id,
          version: '1',
          fileName: 'PV signé.pdf',
          sha256: response.body.sha256,
          studentId: STUDENT.id,
        },
      },
    ]);
    const notifications = await test.prisma.notification.findMany();
    expect(notifications.map((n) => n.recipientId).sort()).toEqual([TEACHER.id, STUDENT.id].sort());
    for (const notification of notifications) {
      expect(notification).toMatchObject({
        type: 'defense_report_uploaded',
        params: { defenseId: id, uploadedBy: PRESIDENT.id },
        link: `/soutenances/${id}`,
      });
    }
  });

  it('chaque dépôt ajoute une version, même simultané', async () => {
    const id = await defense('held');
    const responses = await Promise.all([upload(id), upload(id), upload(id)]);
    expect(responses.map((r) => r.body.version).sort()).toEqual([1, 2, 3]);
    expect((await upload(id)).body.version).toBe(4);
    expect(await statusOf(id)).toBe('report_submitted');
    expect(await stored.files()).toHaveLength(4);
    expect(await test.prisma.notification.count()).toBe(8);
  });

  it.each<[string, TestPerson, number]>([
    ['l’autre examinateur', MEMBER, 403],
    ['l’encadrant', TEACHER, 403],
    ['l’étudiant', STUDENT, 403],
    ['la scolarité', ADMIN, 403],
    ['un enseignant étranger au jury', OUTSIDER, 404],
  ])('refuse %s, sans rien lire du fichier', async (_who, person, status) => {
    const id = await defense('held');
    const save = vi.spyOn(test.app.get(DocumentStorage), 'save');
    const response = await upload(id, person, Buffer.from('pas un PDF'));
    expect(response.status).toBe(status);
    expect(save).not.toHaveBeenCalled();
    expect(await statusOf(id)).toBe('held');
  });

  it('le président d’un autre jury ne voit pas la soutenance', async () => {
    const id = await defense('held');
    await defense('held', OTHER_STUDENT, OUTSIDER);
    expect((await upload(id, OUTSIDER)).status).toBe(404);
    expect((await upload('abc')).status).toBe(404);
  });

  it.each(['scheduled', 'archived'] as const)('refuse une soutenance %s', async (status) => {
    const id = await defense(status);
    const response = await upload(id);
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('PFE_STAGES_DEFENSE_REPORT_NOT_ALLOWED');
    expect(await statusOf(id)).toBe(status);
    expect(await stored.files()).toEqual([]);
  });

  it('applique le même contrôle de fichier que le dossier', async () => {
    const id = await defense('held');
    const response = await upload(id, PRESIDENT, Buffer.from('<html>'));
    expect(response.status).toBe(422);
    expect(await statusOf(id)).toBe('held');
    expect(await test.prisma.defenseReportVersion.count()).toBe(0);
    expect(await stored.files()).toEqual([]);
  });

  it('retire le fichier si la soutenance est archivée pendant l’envoi', async () => {
    const id = await defense('held');
    const storage = test.app.get(DocumentStorage);
    const save = storage.save.bind(storage);
    vi.spyOn(storage, 'save').mockImplementationOnce(async (content) => {
      const key = await save(content);
      await test.prisma.defense.update({
        where: { id },
        data: { status: 'archived', archivedAt: new Date() },
      });
      return key;
    });
    expect((await upload(id)).status).toBe(409);
    expect(await test.prisma.defenseReportVersion.count()).toBe(0);
    expect(await test.prisma.notification.count()).toBe(0);
    expect(await stored.files()).toEqual([]);
  });
});

describe('lecture du rapport', () => {
  it.each<[string, TestPerson, number]>([
    ['l’étudiant', STUDENT, 200],
    ['l’encadrant', TEACHER, 200],
    ['le président', PRESIDENT, 200],
    ['l’autre examinateur', MEMBER, 200],
    ['la scolarité', ADMIN, 200],
    ['un autre étudiant', OTHER_STUDENT, 404],
    ['un autre enseignant', OUTSIDER, 404],
  ])('liste et téléchargement : %s → %i', async (_who, person, status) => {
    const id = await defense('held');
    const version = (await upload(id)).body;
    expect((await test.call(person, 'get', `/defenses/${id}/reports`)).status).toBe(status);
    const content = await download(test, person, `/defenses/${id}/reports/${version.id}/content`);
    expect(content.status).toBe(status);
  });

  it('liste de la plus récente à la plus ancienne et rend le PDF en pièce jointe', async () => {
    const id = await defense('held');
    const empty = await test.call(ADMIN, 'get', `/defenses/${id}/reports`);
    expect(empty.body).toEqual({ items: [] });
    const first = (await upload(id)).body;
    await upload(id);
    const list = await test.call(TEACHER, 'get', `/defenses/${id}/reports`);
    expect(list.body.items.map((item: { version: number }) => item.version)).toEqual([2, 1]);

    const response = await download(test, STUDENT, `/defenses/${id}/reports/${first.id}/content`);
    expect(response.headers).toMatchObject({
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="PV signe.pdf"; filename*=UTF-8''PV%20sign%C3%A9.pdf`,
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, no-store',
    });
    expect(response.body).toEqual(PDF);
  });

  it('le rapport d’une autre soutenance est introuvable', async () => {
    const mine = await defense('held');
    const theirs = await defense('held', OTHER_STUDENT);
    const secret = (await upload(theirs)).body;
    for (const versionId of [secret.id, 'abc']) {
      const path = `/defenses/${mine}/reports/${versionId}/content`;
      expect((await test.call(STUDENT, 'get', path)).status).toBe(404);
    }
  });
});
