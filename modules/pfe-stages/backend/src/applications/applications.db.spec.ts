import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  MOTIVATION,
  UNKNOWN_ID,
  seedApplication,
  seedSubject,
  student,
} from '../testing/application-seeds.js';
import {
  ADMIN,
  COLLEAGUE,
  STUDENT,
  TEACHER,
  createTestApp,
  resetTestApp,
  type TestApp,
  type TestPerson,
} from '../testing/test-app.js';
import type { ApplicationStatus } from './application-rules.js';

const OTHER = student(1);
const REASON = 'Le profil demandé est différent.';

let test: TestApp;
beforeAll(async () => {
  test = await createTestApp();
});
afterAll(() => test.app.close());
beforeEach(async () => {
  await resetTestApp(test);
});

const subject = (data?: Parameters<typeof seedSubject>[1]) => seedSubject(test.prisma, data);
const application = (
  subjectId: string,
  person = STUDENT,
  data?: Parameters<typeof seedApplication>[3],
) => seedApplication(test.prisma, subjectId, person.id, data);
const apply = (subjectId: string, person = STUDENT) =>
  test.call(person, 'post', '/applications', { subjectId, motivation: MOTIVATION });
const assignTo = (subjectId: string, person = STUDENT) =>
  test.prisma.assignment.create({
    data: { studentId: person.id, subjectId, assignedBy: TEACHER.id },
  });

describe('dépôt', () => {
  it('crée une candidature en attente et prévient l’encadrant', async () => {
    const { id: subjectId, title } = await subject();
    const response = await test.call(STUDENT, 'post', '/applications', {
      subjectId,
      motivation: `  ${MOTIVATION}  `,
    });
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      subjectId,
      subjectTitle: title,
      subjectStatus: 'approved',
      supervisorId: TEACHER.id,
      studentId: STUDENT.id,
      motivation: MOTIVATION,
      status: 'pending',
      reason: null,
      autoReason: null,
      decidedAt: null,
    });
    const inbox = await test.call(TEACHER, 'get', '/notifications');
    expect(inbox.body.items).toMatchObject([
      {
        type: 'application_received',
        params: { subjectId, title, applicationId: response.body.id, studentId: STUDENT.id },
        link: `/sujets/${subjectId}`,
      },
    ]);
  });

  it('une motivation trop courte répond 422 et ne change rien', async () => {
    const { id: subjectId } = await subject();
    const response = await test.call(STUDENT, 'post', '/applications', {
      subjectId,
      motivation: 'court',
    });
    expect(response.status).toBe(422);
    expect(response.body.detail.fields).toMatchObject([{ path: 'motivation' }]);
    expect(await test.prisma.application.count()).toBe(0);
    expect(await test.prisma.notification.count()).toBe(0);
  });

  it.each(['draft', 'submitted', 'in_review', 'rejected', 'changes_requested'])(
    'un sujet %s n’existe pas pour l’étudiant',
    async (status) => {
      const { id } = await subject({ status, reason: status === 'rejected' ? REASON : null });
      expect((await apply(id)).status).toBe(404);
    },
  );

  it('un sujet d’une autre année, inconnu ou mal désigné répond 404', async () => {
    const old = await subject({ academicYear: '2025-2026' });
    for (const id of [old.id, UNKNOWN_ID, 'abc']) expect((await apply(id)).status).toBe(404);
  });

  it('un sujet complet n’accepte plus de candidatures', async () => {
    const response = await apply((await subject({ status: 'closed' })).id);
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('PFE_STAGES_SUBJECT_CLOSED');
  });

  it('un étudiant affecté ne candidate plus', async () => {
    await assignTo((await subject()).id);
    const response = await apply((await subject()).id);
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('PFE_STAGES_STUDENT_ALREADY_ASSIGNED');
  });

  it.each(['pending', 'withdrawn', 'rejected'])(
    'une seule candidature par sujet, même après une candidature %s',
    async (status) => {
      const { id } = await subject();
      await application(id, STUDENT, { status });
      const response = await apply(id);
      expect(response.status).toBe(409);
      expect(response.body.code).toBe('PFE_STAGES_APPLICATION_EXISTS');
    },
  );

  it('des dépôts simultanés au même sujet n’en créent qu’un', async () => {
    const { id } = await subject();
    const statuses = (await Promise.all([1, 2, 3, 4, 5].map(() => apply(id)))).map((r) => r.status);
    expect(statuses.sort()).toEqual([201, 409, 409, 409, 409]);
    expect(await test.prisma.application.count()).toBe(1);
  });
});

describe('spécialité', () => {
  const inDataScience = () =>
    test.reference.addStudent({ id: STUDENT.id, departmentId: 'dep-0002' });

  it('un sujet ouvert à sa spécialité accepte la candidature', async () => {
    inDataScience();
    expect((await apply((await subject()).id)).status).toBe(201);
  });

  it.each(['approved', 'closed'])(
    'un sujet %s d’une autre spécialité n’existe pas',
    async (status) => {
      inDataScience();
      const { id } = await subject({ status, specialties: ['cybersecurity'] });
      expect((await apply(id)).status).toBe(404);
      expect(await test.prisma.application.count()).toBe(0);
    },
  );

  it('un étudiant inconnu du référentiel n’est pas restreint', async () => {
    const { id } = await subject({ specialties: ['cybersecurity'] });
    expect((await apply(id)).status).toBe(201);
  });

  it('une panne du référentiel refuse le dépôt', async () => {
    const { id } = await subject();
    test.reference.down = true;
    expect((await apply(id)).status).toBe(503);
    expect(await test.prisma.application.count()).toBe(0);
  });
});

describe('limite par étudiant', () => {
  const setLimit = (maxApplications: number | null, person = ADMIN) =>
    test.call(person, 'put', '/applications/settings', { maxApplications });
  const limit = async () =>
    (await test.call(STUDENT, 'get', '/applications/settings')).body.maxApplications;

  it('aucune limite par défaut ; la scolarité la fixe puis la retire', async () => {
    expect(await limit()).toBeNull();
    expect((await setLimit(3)).body).toEqual({ maxApplications: 3 });
    expect(await limit()).toBe(3);
    expect((await setLimit(null)).status).toBe(200);
    expect(await limit()).toBeNull();
  });

  it('une limite hors bornes ne change rien', async () => {
    await setLimit(3);
    for (const value of [0, 21]) expect((await setLimit(value)).status).toBe(422);
    expect(await limit()).toBe(3);
  });

  it('bloque au-delà de la limite de candidatures en attente', async () => {
    await setLimit(2);
    await application((await subject()).id);
    await application((await subject()).id);
    const response = await apply((await subject()).id);
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('PFE_STAGES_APPLICATION_LIMIT_REACHED');
  });

  it('ne compte ni les retirées ni les refusées', async () => {
    await setLimit(1);
    await application((await subject()).id, STUDENT, { status: 'withdrawn' });
    await application((await subject()).id, STUDENT, { status: 'rejected' });
    expect((await apply((await subject()).id)).status).toBe(201);
  });

  it('des dépôts simultanés ne la dépassent pas', async () => {
    await setLimit(1);
    const ids = await Promise.all([1, 2, 3, 4].map(async () => (await subject()).id));
    const statuses = (await Promise.all(ids.map((id) => apply(id)))).map((r) => r.status);
    expect(statuses.sort()).toEqual([201, 409, 409, 409]);
  });
});

describe('retrait', () => {
  const withdraw = (id: string, person: TestPerson = STUDENT) =>
    test.call(person, 'post', `/applications/${id}/withdrawal`);

  it('retire une candidature en attente, sans date de décision', async () => {
    const { id } = await application((await subject()).id);
    const response = await withdraw(id);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: 'withdrawn', decidedAt: null });
  });

  it.each<ApplicationStatus>(['accepted', 'rejected', 'withdrawn'])(
    'refuse de retirer une candidature %s',
    async (status) => {
      const { id } = await application((await subject()).id, STUDENT, { status });
      const response = await withdraw(id);
      expect(response.status).toBe(409);
      expect(response.body.code).toBe('PFE_STAGES_APPLICATION_STATUS_INVALID');
    },
  );

  it('la candidature d’un autre n’existe pas', async () => {
    const { id } = await application((await subject()).id);
    expect((await withdraw(id, OTHER)).status).toBe(404);
    expect((await withdraw(UNKNOWN_ID)).status).toBe(404);
  });
});

describe('refus par l’encadrant', () => {
  const reject = (id: string, body: object = {}, person = TEACHER) =>
    test.call(person, 'post', `/applications/${id}/rejection`, body);

  it.each<[string, object, string | null]>([
    ['avec un motif', { reason: `  ${REASON}  ` }, REASON],
    ['sans motif', {}, null],
  ])('refuse %s et prévient l’étudiant', async (_name, body, reason) => {
    const { id: subjectId, title } = await subject();
    const { id } = await application(subjectId);
    const response = await reject(id, body);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: 'rejected',
      reason,
      autoReason: null,
      decidedAt: test.clock.current.toISOString(),
    });
    const inbox = await test.call(STUDENT, 'get', '/notifications');
    expect(inbox.body.items).toHaveLength(1);
    expect(inbox.body.items[0]).toMatchObject({
      type: 'application_rejected',
      link: '/candidatures',
    });
    expect(inbox.body.items[0].params).toEqual({ subjectId, title, ...(reason ? { reason } : {}) });
  });

  it('la candidature d’un sujet d’un collègue n’existe pas', async () => {
    const { id } = await application((await subject()).id);
    expect((await reject(id, {}, COLLEAGUE)).status).toBe(404);
  });

  it.each<ApplicationStatus>(['accepted', 'rejected', 'withdrawn'])(
    'refuse de décider d’une candidature %s et ne prévient personne',
    async (status) => {
      const { id } = await application((await subject()).id, STUDENT, { status });
      expect((await reject(id)).status).toBe(409);
      expect(await test.prisma.notification.count()).toBe(0);
    },
  );

  it('un retrait et un refus simultanés : un seul passe', async () => {
    const { id } = await application((await subject()).id);
    const responses = await Promise.all([
      reject(id),
      test.call(STUDENT, 'post', `/applications/${id}/withdrawal`),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
  });
});

describe('visibilité', () => {
  let mine: string;
  let theirs: string;
  beforeEach(async () => {
    mine = (await subject()).id;
    theirs = (await subject({ supervisorId: COLLEAGUE.id })).id;
    const old = (await subject({ academicYear: '2025-2026', status: 'closed' })).id;
    await application(mine);
    await application(theirs, STUDENT, { status: 'rejected' });
    await application(mine, OTHER, { status: 'withdrawn' });
    await application(old, OTHER, { status: 'accepted' });
  });

  const count = async (person: TestPerson, query = '') => {
    const response = await test.call(person, 'get', `/applications${query}`);
    expect(response.status).toBe(200);
    return response.body.items.length;
  };

  it.each<[string, TestPerson, () => string, number]>([
    ['étudiant : les siennes', STUDENT, () => '', 2],
    ['étudiant : toutes les années', OTHER, () => '', 2],
    ['enseignant : ses sujets de l’année', TEACHER, () => '', 2],
    ['enseignant : par statut', TEACHER, () => '?status=pending', 1],
    ['enseignant : jamais le sujet d’un autre', COLLEAGUE, () => `?subjectId=${mine}`, 0],
    ['étudiant : par sujet', STUDENT, () => `?subjectId=${theirs}`, 1],
    ['scolarité : toutes celles de l’année', ADMIN, () => '', 3],
  ])('%s', async (_name, person, query, expected) => {
    expect(await count(person, query())).toBe(expected);
  });

  it.each([
    ['?status=perdue', 422],
    ['?subjectId=abc', 404],
  ])('le filtre %s répond %i', async (query, status) => {
    expect((await test.call(ADMIN, 'get', `/applications${query}`)).status).toBe(status);
  });

  it('une candidature se voit par son étudiant, l’encadrant et la scolarité', async () => {
    const { id } = await test.prisma.application.findFirstOrThrow({
      where: { subjectId: mine, studentId: STUDENT.id },
    });
    const get = async (person: TestPerson) =>
      (await test.call(person, 'get', `/applications/${id}`)).status;
    for (const person of [STUDENT, TEACHER, ADMIN]) expect(await get(person)).toBe(200);
    for (const person of [OTHER, COLLEAGUE]) expect(await get(person)).toBe(404);
  });
});
