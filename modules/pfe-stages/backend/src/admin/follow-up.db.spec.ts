import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedApplication, seedSubject, student } from '../testing/application-seeds.js';
import {
  ADMIN,
  COLLEAGUE,
  HEAD,
  TEACHER,
  createTestApp,
  resetTestApp,
  type TestApp,
} from '../testing/test-app.js';
import type { Prisma } from '../generated/prisma/client.js';

let test: TestApp;
beforeAll(async () => {
  test = await createTestApp();
});
afterAll(() => test.app.close());
beforeEach(() => resetTestApp(test));

const CURRENT = '2026-2027';
/** L'horloge de test est au 6 décembre 2026. */
const FUTURE = new Date('2027-06-20T08:00:00Z');
const PAST = new Date('2026-12-01T08:00:00Z');
const ALL = ['authorization', 'thesis', 'plagiarism_report'];

const e = (n: number) => student(n).id;
const get = (path: string) => test.call(ADMIN, 'get', path);

function subject(name: string, data: Partial<Prisma.SubjectUncheckedCreateInput> = {}) {
  return seedSubject(test.prisma, { title: `Sujet ${name}`, specialties: [], ...data });
}

async function assign(
  subjectId: string,
  studentId: string,
  documents: string[] = [],
  data: Partial<Prisma.AssignmentUncheckedCreateInput> = {},
) {
  const assignment = await test.prisma.assignment.create({
    data: {
      subjectId,
      studentId,
      assignedBy: TEACHER.id,
      documents: {
        create: documents.map((type) => ({
          type,
          version: 1,
          storageKey: randomUUID(),
          fileName: 'piece.pdf',
          size: 1000,
          sha256: 'a'.repeat(64),
          uploadedBy: studentId,
        })),
      },
      ...data,
    },
  });
  return assignment.id;
}

async function defend(assignmentId: string, status: string, startsAt: Date, president: string) {
  const defense = await test.prisma.defense.create({
    data: {
      assignment: { connect: { id: assignmentId } },
      status,
      scheduledBy: ADMIN.id,
      heldAt: status === 'scheduled' ? null : startsAt,
      archivedAt: status === 'archived' ? startsAt : null,
      slot: {
        create: {
          roomId: `sal-${assignmentId.slice(0, 8)}`,
          startsAt,
          endsAt: new Date(startsAt.getTime() + 90 * 60 * 1000),
          createdBy: ADMIN.id,
        },
      },
      examiners: {
        create: [
          { teacherId: president, role: 'president' },
          { teacherId: HEAD.id, role: 'member' },
        ],
      },
    },
  });
  return defense.id;
}

/**
 * Sujets de l'année : 2 brouillons, 1 soumis, 1 en vérification, 1 refusé, 1 à modifier, validés
 * V1 à V5 (2, 3, 1, 1, 1 places), complets C1 (1) et C2 (3). Une autre année, que tout doit ignorer.
 */
async function seed() {
  const add = (name: string, data: Partial<Prisma.SubjectUncheckedCreateInput>) =>
    subject(name, data).then((row) => row.id);
  await add('brouillon 1', { status: 'draft' });
  await add('brouillon 2', { status: 'draft' });
  await add('soumis', { status: 'submitted' });
  await add('en vérification', { status: 'in_review' });
  await add('refusé', { status: 'rejected', reason: 'Hors périmètre' });
  await add('à modifier', { status: 'changes_requested' });
  const colleague = { supervisorId: COLLEAGUE.id };
  const ids = {
    v1: await add('V1', {
      capacity: 2,
      domain: 'ai',
      specialties: ['ai_data_science', 'cybersecurity'],
    }),
    v2: await add('V2', { capacity: 3, domain: 'networks' }),
    v3: await add('V3', {}),
    v4: await add('V4', colleague),
    v5: await add('V5', colleague),
    c1: await add('C1', { status: 'closed', domain: 'ai', specialties: ['cybersecurity'] }),
    c2: await add('C2', { ...colleague, status: 'closed', capacity: 3, domain: 'software' }),
  };

  const apply = (subjectId: string, n: number, status: string) =>
    seedApplication(test.prisma, subjectId, e(n), { status });
  await apply(ids.c1, 1, 'accepted');
  await apply(ids.v1, 1, 'rejected');
  await apply(ids.v1, 2, 'pending');
  await apply(ids.v2, 2, 'pending');
  await apply(ids.v4, 3, 'withdrawn');
  await apply(ids.v1, 4, 'accepted');
  await apply(ids.v3, 5, 'rejected');

  const a1 = await assign(ids.c1, e(1), ALL);
  const a4 = await assign(ids.v1, e(4), ALL);
  const a7 = await assign(ids.v2, e(7), ['authorization', 'thesis']);
  const a8 = await assign(ids.v2, e(8));
  const a9 = await assign(ids.c2, e(9), ALL);
  const a10 = await assign(ids.c2, e(10), ALL);
  const a11 = await assign(ids.c2, e(11), ALL);
  const a12 = await assign(ids.v2, e(12), ALL);
  await assign(ids.v3, e(5), [], {
    status: 'cancelled',
    cancelledBy: ADMIN.id,
    cancelledAt: PAST,
  });

  const d1 = await defend(a1, 'scheduled', FUTURE, TEACHER.id);
  await defend(a9, 'held', PAST, COLLEAGUE.id);
  await defend(a10, 'report_submitted', PAST, COLLEAGUE.id);
  await defend(a11, 'archived', PAST, COLLEAGUE.id);
  await defend(a12, 'scheduled', PAST, TEACHER.id);

  const other = { academicYear: '2025-2026' };
  const v9 = await add('autre année validé', { ...other, capacity: 3 });
  await add('autre année brouillon', { ...other, status: 'draft' });
  await add('autre année complet', { ...other, status: 'closed' });
  await apply(v9, 6, 'accepted');
  await apply(v9, 5, 'pending');
  await defend(await assign(v9, e(6), ALL), 'scheduled', FUTURE, TEACHER.id);

  return { ids, d1, assignments: { a1, a4, a7, a8, a9, a10, a11, a12 } };
}

const invalid = (...paths: string[]) => ({
  code: 'VALIDATION_FAILED',
  detail: { fields: paths.map((path) => ({ path: `query.${path}`, rule: 'NOT_ALLOWED' })) },
});

describe('tableau de bord', () => {
  it('compte l’année en cours, chaque statut présent', async () => {
    await seed();
    const response = await get('/indicators');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      academicYear: CURRENT,
      specialty: null,
      generatedAt: '2026-12-06T10:00:00.000Z',
      subjects: {
        byStatus: {
          draft: 2,
          submitted: 1,
          in_review: 1,
          approved: 5,
          rejected: 1,
          changes_requested: 1,
          closed: 2,
        },
        capacity: 12,
        placesTaken: 8,
        // V4 (candidature retirée), V5, C2 (affecté sans candidature).
        withoutApplication: 3,
        // V3 (son affectation est annulée), V4, V5.
        withoutAssignment: 3,
      },
      applications: { byStatus: { pending: 2, accepted: 2, rejected: 2, withdrawn: 1 } },
      students: { applicants: 5, assigned: 8, unassigned: 3 },
      files: {
        complete: 6,
        incomplete: 2,
        missing: { authorization: 1, thesis: 1, plagiarism_report: 2 },
      },
      defenses: {
        byStatus: { scheduled: 2, held: 1, report_submitted: 1, archived: 1 },
        toSchedule: 1,
        // La soutenance d'e12 a déjà commencé.
        upcoming: 1,
      },
    });
  });

  it('une année sans donnée vaut zéro partout', async () => {
    const { body } = await get('/indicators');
    expect(body.subjects).toMatchObject({ capacity: 0, placesTaken: 0, withoutApplication: 0 });
    expect(body.students).toEqual({ applicants: 0, assigned: 0, unassigned: 0 });
    expect(body.files.complete + body.files.incomplete).toBe(0);
    expect(Object.values(body.defenses.byStatus)).toEqual([0, 0, 0, 0]);
  });

  it('avec une spécialité, ne compte que ses sujets et ce qui en dépend (PFE-33)', async () => {
    await seed();
    const { body } = await get('/indicators?specialty=cybersecurity');
    expect(body).toMatchObject({
      specialty: 'cybersecurity',
      subjects: { byStatus: { approved: 1, closed: 1, draft: 0 }, capacity: 3, placesTaken: 2 },
      applications: { byStatus: { accepted: 2, rejected: 1, pending: 1, withdrawn: 0 } },
      students: { applicants: 3, assigned: 2, unassigned: 1 },
      files: { complete: 2, incomplete: 0 },
      defenses: { byStatus: { scheduled: 1, held: 0 }, toSchedule: 1, upcoming: 1 },
    });
    const none = await get('/indicators?specialty=smart_connected_systems');
    expect(none.body.subjects.capacity).toBe(0);
    expect(none.body.students.assigned).toBe(0);
    expect(none.body.files.complete).toBe(0);
  });

  it('refuse une spécialité inconnue', async () => {
    const response = await get('/indicators?specialty=master');
    expect(response.status).toBe(422);
    expect(response.body).toMatchObject(invalid('specialty'));
  });
});

describe('sujets à surveiller', () => {
  const titles = async (query = '') => {
    const { body } = await get(`/subject-watch${query}`);
    return body.items.map((item: { title: string }) => item.title.replace('Sujet ', ''));
  };

  it('liste les sujets offerts, les moins demandés d’abord puis par titre', async () => {
    const { ids } = await seed();
    expect(await titles()).toEqual(['C2', 'V4', 'V5', 'C1', 'V2', 'V3', 'V1']);
    const { body } = await get('/subject-watch');
    expect(body.items.at(-1)).toEqual({
      subjectId: ids.v1,
      title: 'Sujet V1',
      supervisorId: TEACHER.id,
      domain: 'ai',
      specialties: ['ai_data_science', 'cybersecurity'],
      status: 'approved',
      capacity: 2,
      applications: 3,
      pendingApplications: 1,
      assigned: 1,
    });
  });

  it.each([
    ['?problem=no_application', ['C2', 'V4', 'V5']],
    ['?problem=no_assignment', ['V4', 'V5', 'V3']],
    ['?specialty=cybersecurity', ['C1', 'V1']],
    ['?specialty=ai_data_science', ['V1']],
    ['?specialty=smart_connected_systems', []],
    ['?specialty=cybersecurity&problem=no_assignment', []],
  ])('filtre %s', async (query, expected) => {
    await seed();
    expect(await titles(query)).toEqual(expected);
  });

  it('nomme chaque filtre invalide', async () => {
    const response = await get('/subject-watch?problem=NO_APPLICATION&specialty=x');
    expect(response.status).toBe(422);
    expect(response.body).toMatchObject(invalid('problem', 'specialty'));
  });
});

describe('récapitulatif des affectations', () => {
  const students = async (query = '') => {
    const { body } = await get(`/assignment-summary${query}`);
    return body.items.map((item: { studentId: string }) => Number(item.studentId.slice(4)));
  };
  const directory = () => {
    test.reference.addStudent({ id: e(1), departmentId: 'dep-0002' });
    test.reference.addStudent({ id: e(4), departmentId: 'dep-0003' });
  };

  it('une ligne porte le dossier, la soutenance et la spécialité', async () => {
    directory();
    const { ids, d1, assignments } = await seed();
    const { body } = await get('/assignment-summary');
    expect(body.items).toHaveLength(8);
    expect(body.items[0]).toEqual({
      assignmentId: assignments.a1,
      studentId: e(1),
      specialty: 'ai_data_science',
      subjectId: ids.c1,
      subjectTitle: 'Sujet C1',
      domain: 'ai',
      supervisorId: TEACHER.id,
      assignedAt: expect.any(String),
      fileStatus: 'complete',
      missingDocuments: [],
      defense: {
        id: d1,
        status: 'scheduled',
        startsAt: FUTURE.toISOString(),
        endsAt: '2027-06-20T09:30:00.000Z',
        roomId: `sal-${assignments.a1.slice(0, 8)}`,
        presidentId: TEACHER.id,
      },
    });
    expect(body.items[1]).toMatchObject({ specialty: 'cybersecurity', defense: null });
    expect(body.items[2]).toMatchObject({
      specialty: null,
      fileStatus: 'incomplete',
      missingDocuments: ['plagiarism_report'],
    });
    expect(body.items[3].missingDocuments).toEqual(ALL);
  });

  it.each([
    ['', [1, 4, 7, 8, 9, 10, 11, 12]],
    [`?supervisorId=${COLLEAGUE.id}`, [9, 10, 11]],
    ['?supervisorId=ens-0099', []],
    ['?domain=ai', [1, 4]],
    ['?specialty=cybersecurity', [4]],
    ['?specialty=smart_connected_systems', []],
    ['?fileStatus=complete', [1, 4, 9, 10, 11, 12]],
    ['?fileStatus=incomplete', [7, 8]],
    ['?scheduled=true', [1, 9, 10, 11, 12]],
    ['?scheduled=false', [4, 7, 8]],
    [`?supervisorId=${TEACHER.id}&fileStatus=complete&scheduled=false`, [4]],
  ])('filtre %s', async (query, expected) => {
    directory();
    await seed();
    expect(await students(query)).toEqual(expected);
  });

  it('nomme chaque filtre invalide', async () => {
    const response = await get(
      '/assignment-summary?supervisorId=x&domain=x&specialty=x&fileStatus=x&scheduled=1',
    );
    expect(response.status).toBe(422);
    expect(response.body).toMatchObject(
      invalid('supervisorId', 'domain', 'specialty', 'fileStatus', 'scheduled'),
    );
  });

  it('un référentiel en panne est une erreur, pas une colonne vide', async () => {
    await seed();
    test.reference.down = true;
    expect((await get('/assignment-summary')).status).toBe(503);
  });
});
