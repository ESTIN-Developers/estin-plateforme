import { createHash } from 'node:crypto';
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocumentStorage } from '../storage/document-storage.js';
import {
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
import { readZip } from '../testing/zip.js';
import { ArchivesService } from './archives.service.js';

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

const pdf = (text: string) => Buffer.from(`%PDF-1.7\n${text}\n`);
/** Au-delà d'un morceau de lecture, pour que le fichier arrive en plusieurs fois. */
const THESIS = pdf('mémoire '.repeat(40_000));
const CONTENT = {
  'autorisation-v1.pdf': pdf('autorisation'),
  'memoire-v2.pdf': THESIS,
  'plagiat-v1.pdf': pdf('plagiat'),
  'pv-soutenance-v2.pdf': pdf('rapport corrigé'),
};

async function upload(person: TestPerson, path: string, content: Buffer, fileName = 'pièce.pdf') {
  const response = await uploadPdf(test, person, path, content, fileName);
  expect(response.status).toBe(201);
}

interface Options {
  student?: TestPerson;
  academicYear?: string;
}

/** Un dossier mené par l'API jusqu'à la tenue et au rapport ; archivé à la demande. */
async function prepare({ student = STUDENT, academicYear = '2026-2027' }: Options = {}) {
  const assignment = await seedAssignment(test, { student, academicYear });
  const file = `/files/${assignment}/documents`;
  await upload(TEACHER, `${file}/authorization`, CONTENT['autorisation-v1.pdf']);
  await upload(student, `${file}/thesis`, pdf('première version'));
  await upload(student, `${file}/thesis`, THESIS, '../../mémoire final.pdf');
  await upload(student, `${file}/plagiarism_report`, CONTENT['plagiat-v1.pdf']);
  const defense = await seedDefense(test.prisma, assignment, {
    status: 'held',
    president: COLLEAGUE,
    member: HEAD,
  });
  await upload(COLLEAGUE, `/defenses/${defense}/reports`, pdf('rapport'));
  await upload(COLLEAGUE, `/defenses/${defense}/reports`, CONTENT['pv-soutenance-v2.pdf']);
  return { assignment, defense };
}

async function archive(options: Options = {}, at = '2027-06-21T08:00:00Z') {
  const file = await prepare(options);
  test.clock.current = new Date(at);
  const response = await test.call(ADMIN, 'post', `/defenses/${file.defense}/archiving`);
  expect(response.status).toBe(200);
  test.clock.current = new Date('2026-12-06T10:00:00Z');
  return file;
}

const list = (query = '') => test.call(ADMIN, 'get', `/archives${query}`);
const listed = async (query = '') => {
  const { status, body } = await list(query);
  expect(status).toBe(200);
  return body.items.map((item: { id: string }) => item.id);
};
const contentOf = (defense: string) => download(test, ADMIN, `/archives/${defense}/content`);

function directory() {
  test.reference.addStudent({ id: STUDENT.id, firstName: 'Sara', lastName: 'Amrani' });
  test.reference.addTeacher({ id: TEACHER.id, firstName: 'Karim', lastName: 'Haddad' });
  test.reference.addTeacher({ id: COLLEAGUE.id, firstName: 'Nadia', lastName: 'Ziani' });
  test.reference.addRoom({ id: 'sal-b101', label: 'Salle B101' });
}

describe('liste des archives', () => {
  it('rend la soutenance, ses pièces et son rapport dans leur dernière version', async () => {
    const { assignment, defense } = await archive();
    const { body } = await list();
    expect(body.items).toEqual([
      expect.objectContaining({
        id: defense,
        assignmentId: assignment,
        status: 'archived',
        studentId: STUDENT.id,
        supervisorId: TEACHER.id,
        archivedAt: '2027-06-21T08:00:00.000Z',
        examiners: [
          { teacherId: COLLEAGUE.id, role: 'president' },
          { teacherId: HEAD.id, role: 'member' },
        ],
        report: expect.objectContaining({ version: 2 }),
      }),
    ]);
    const documents = body.items[0].documents;
    expect(documents.map((d: { type: string; version: number }) => [d.type, d.version])).toEqual([
      ['authorization', 1],
      ['thesis', 2],
      ['plagiarism_report', 1],
    ]);
    expect(JSON.stringify(body)).not.toContain('storageKey');
  });

  it('du dernier archivé au premier, par année, sans les dossiers non archivés', async () => {
    const early = await archive();
    const late = await archive(
      { student: { id: 'etu-0084', roles: ['student'] } },
      '2027-06-22T08:00:00Z',
    );
    const old = await archive({
      student: { id: 'etu-0085', roles: ['student'] },
      academicYear: '2025-2026',
    });
    await prepare({ student: { id: 'etu-0086', roles: ['student'] } });

    expect(await listed()).toEqual([late.defense, early.defense]);
    expect(await listed('?academicYear=2025-2026')).toEqual([old.defense]);
    expect(await listed('?academicYear=2020-2021')).toEqual([]);
  });

  it('cherche dans le titre, les identifiants et les noms de l’étudiant et de l’encadrant', async () => {
    directory();
    const { defense } = await archive();
    for (const q of ['gestion des PFE', 'ETU-0083', 'amr', 'sara amrani', 'haddad', ' Karim ']) {
      expect(await listed(`?q=${encodeURIComponent(q)}`), q).toEqual([defense]);
    }
    // Ni le jury, ni des jokers.
    for (const q of ['ziani', '%', 'Plateforme_de']) {
      expect(await listed(`?q=${encodeURIComponent(q)}`), q).toEqual([]);
    }
  });

  it.each([
    ['academicYear=2026', ['academicYear']],
    ['academicYear=', ['academicYear']],
    ['q=', ['q']],
    ['q=%20%20', ['q']],
    [`q=${'a'.repeat(101)}`, ['q']],
    ['academicYear=x&q=', ['academicYear', 'q']],
  ])('refuse %s', async (query, fields) => {
    const response = await list(`?${query}`);
    expect(response.status).toBe(422);
    expect(response.body.detail.fields.map((f: { path: string }) => f.path)).toEqual(
      fields.map((field) => `query.${field}`),
    );
  });

  it('accepte une recherche de 100 caractères', async () => {
    expect(await listed(`?q=${'é'.repeat(100)}`)).toEqual([]);
  });
});

describe('ZIP d’un dossier archivé', () => {
  it('contient les dernières versions, intactes, et le manifeste', async () => {
    directory();
    const { assignment, defense } = await archive();
    const response = await contentOf(defense);

    expect(response.status).toBe(200);
    expect(response.headers).toMatchObject({
      'content-type': 'application/zip',
      'content-disposition': expect.stringContaining(`filename="dossier-pfe-${defense}.zip"`),
      'x-content-type-options': 'nosniff',
      'cache-control': 'private, no-store',
    });
    const entries = readZip(response.body);
    expect(entries.map((entry) => entry.name)).toEqual([...Object.keys(CONTENT), 'manifest.json']);
    for (const [index, content] of Object.values(CONTENT).entries()) {
      expect(entries[index]?.data.equals(content), entries[index]?.name).toBe(true);
    }

    const manifest = JSON.parse(String(entries.at(-1)?.data));
    expect(manifest).toMatchObject({
      format: 1,
      generatedAt: '2026-12-06T10:00:00.000Z',
      defenseId: defense,
      assignmentId: assignment,
      academicYear: '2026-2027',
      studentId: STUDENT.id,
      studentName: 'Sara Amrani',
      supervisorId: TEACHER.id,
      supervisorName: 'Karim Haddad',
      jury: [
        { teacherId: COLLEAGUE.id, name: 'Nadia Ziani', role: 'president' },
        // Inconnu du référentiel : son identifiant.
        { teacherId: HEAD.id, name: HEAD.id, role: 'member' },
        { teacherId: TEACHER.id, name: 'Karim Haddad', role: 'supervisor' },
      ],
      slot: { roomName: `sal-${assignment.slice(0, 8)}` },
      archivedAt: '2027-06-21T08:00:00.000Z',
    });
    expect(manifest.files.map((f: { type: string }) => f.type)).toEqual([
      'authorization',
      'thesis',
      'plagiarism_report',
      'defense_report',
    ]);
    expect(manifest.files[1]).toMatchObject({
      name: 'memoire-v2.pdf',
      version: 2,
      fileName: 'mémoire final.pdf',
      size: THESIS.length,
      sha256: createHash('sha256').update(THESIS).digest('hex'),
      uploadedBy: STUDENT.id,
      uploadedByName: 'Sara Amrani',
    });
    // Chaque entrée porte l'heure de son dépôt, à la seconde près.
    const uploadedAt = Date.parse(manifest.files[1].uploadedAt);
    expect(entries[1]?.modifiedAt.getTime()).toBe(Math.floor(uploadedAt / 1000) * 1000);
  });

  it('répond 404 pour un dossier inconnu, mal désigné ou pas encore archivé', async () => {
    const { defense } = await prepare();
    for (const id of [defense, '00000000-0000-4000-8000-000000000000', 'oups']) {
      const response = await test.call(ADMIN, 'get', `/archives/${id}/content`);
      expect(response.status, id).toBe(404);
    }
  });

  const keyOfThesis = async () => {
    const row = await test.prisma.documentVersion.findFirstOrThrow({
      where: { type: 'thesis', version: 2 },
    });
    return join(String(process.env['PFE_STAGES_STORAGE_DIR']), row.storageKey);
  };

  it('un fichier disparu donne une erreur, sans début d’archive', async () => {
    const { defense } = await archive();
    await rm(await keyOfThesis());
    const response = await test.call(ADMIN, 'get', `/archives/${defense}/content`);
    expect(response.status).toBe(500);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.headers['content-disposition']).toBeUndefined();
  });

  it('un fichier modifié coupe la réponse au lieu de la terminer', async () => {
    const { defense } = await archive();
    // Même taille, autres octets : seule l'empreinte le voit.
    await writeFile(await keyOfThesis(), Buffer.alloc(THESIS.length, 'x'));
    await expect(contentOf(defense)).rejects.toThrow();
  });

  it('ferme tous les fichiers quand le client abandonne', async () => {
    const { defense } = await archive();
    const storage = test.app.get(DocumentStorage);
    const open = storage.open.bind(storage);
    const opened: Readable[] = [];
    vi.spyOn(storage, 'open').mockImplementation(async (key) => {
      const source = await open(key);
      opened.push(source);
      return source;
    });
    const caller = { personId: ADMIN.id, roles: ADMIN.roles, token: undefined };
    for (const chunksRead of [0, 3]) {
      opened.length = 0;
      const zip = (await test.app.get(ArchivesService).content(caller, defense)).getStream();
      for (let n = 0; n < chunksRead; n++) {
        await new Promise<void>((resolve) => {
          zip.once('data', () => {
            zip.pause();
            resolve();
          });
          zip.resume();
        });
      }
      zip.destroy();
      expect(opened).toHaveLength(4);
      await vi.waitFor(() => expect(opened.every((source) => source.closed)).toBe(true));
    }
  });
});
