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

const OTHER = student(1);
const REASON = 'Changement demandé par le département.';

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
const applicationOf = (id: string) => test.prisma.application.findUniqueOrThrow({ where: { id } });
const statusOf = async (subjectId: string) =>
  (await test.prisma.subject.findUniqueOrThrow({ where: { id: subjectId } })).status;
const accept = (applicationId: string, person = TEACHER) =>
  test.call(person, 'post', '/assignments', { applicationId });
const assign = (subjectId: string, person = STUDENT) =>
  test.prisma.assignment.create({
    data: { studentId: person.id, subjectId, assignedBy: TEACHER.id },
  });
const activeCount = (where: { subjectId?: string; studentId?: string }) =>
  test.prisma.assignment.count({ where: { ...where, status: 'active' } });
const inbox = async (person: TestPerson) =>
  (await test.call(person, 'get', '/notifications')).body.items;
const statuses = (responses: { status: number }[]) => responses.map((r) => r.status).sort();

function scheduleDefense(assignmentId: string) {
  return test.prisma.defense.create({
    data: {
      scheduledBy: ADMIN.id,
      assignment: { connect: { id: assignmentId } },
      slot: {
        create: {
          roomId: 'sal-a1',
          startsAt: new Date('2027-06-20T09:00:00Z'),
          endsAt: new Date('2027-06-20T10:30:00Z'),
          createdBy: ADMIN.id,
        },
      },
    },
  });
}

describe('acceptation', () => {
  it('affecte, date la décision et refuse les autres candidatures de l’étudiant', async () => {
    const { id: subjectId, title } = await subject({ capacity: 2 });
    const elsewhere = await subject({ supervisorId: COLLEAGUE.id });
    const { id } = await application(subjectId);
    const other = await application(elsewhere.id);
    const rival = await application(subjectId, OTHER);

    const response = await accept(id);
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      studentId: STUDENT.id,
      subjectId,
      subjectTitle: title,
      supervisorId: TEACHER.id,
      academicYear: '2026-2027',
      applicationId: id,
      status: 'active',
      assignedBy: TEACHER.id,
      reason: null,
    });
    const now = test.clock.current;
    expect(await applicationOf(id)).toMatchObject({ status: 'accepted', decidedAt: now });
    expect(await applicationOf(other.id)).toMatchObject({
      status: 'rejected',
      autoReason: 'student_assigned',
      reason: null,
      decidedAt: now,
    });
    expect((await applicationOf(rival.id)).status).toBe('pending');
    expect(await statusOf(subjectId)).toBe('approved');
    expect(await inbox(STUDENT)).toMatchObject([
      { type: 'application_accepted', params: { subjectId, title }, link: '/candidatures' },
    ]);
    expect(await test.prisma.auditEvent.findMany()).toMatchObject([
      {
        actorId: TEACHER.id,
        action: 'assignment_created',
        entityType: 'assignment',
        entityId: response.body.id,
        details: { studentId: STUDENT.id, subjectId, title },
      },
    ]);
  });

  it('la dernière place ferme le sujet et refuse les candidatures en attente', async () => {
    const { id: subjectId, title } = await subject({ capacity: 2 });
    const ids: string[] = [];
    for (const n of [1, 2, 3, 4]) ids.push((await application(subjectId, student(n))).id);
    const [first, second, third, fourth] = ids as [string, string, string, string];

    expect((await accept(first)).status).toBe(201);
    expect((await accept(second)).status).toBe(201);

    expect(await statusOf(subjectId)).toBe('closed');
    expect(await test.prisma.subjectEvent.findMany()).toMatchObject([
      { fromStatus: 'approved', toStatus: 'closed', actorId: TEACHER.id },
    ]);
    for (const id of [third, fourth]) {
      expect(await applicationOf(id)).toMatchObject({
        status: 'rejected',
        autoReason: 'subject_full',
      });
    }
    expect(await inbox(student(3))).toMatchObject([
      { type: 'application_rejected', params: { subjectId, title, autoReason: 'subject_full' } },
    ]);
    const late = await application(subjectId, student(5));
    const response = await accept(late.id);
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('PFE_STAGES_SUBJECT_CAPACITY_REACHED');
    expect(await activeCount({ subjectId })).toBe(2);
  });

  const nothingChanged = async (applicationId: string, assignments: number) => {
    expect((await applicationOf(applicationId)).status).not.toBe('accepted');
    expect(await test.prisma.assignment.count()).toBe(assignments);
    expect(await test.prisma.notification.count()).toBe(0);
    expect(await test.prisma.auditEvent.count()).toBe(0);
  };

  it('la candidature au sujet d’un collègue n’existe pas', async () => {
    const { id } = await application((await subject()).id);
    expect((await accept(id, COLLEAGUE)).status).toBe(404);
    expect((await accept(UNKNOWN_ID)).status).toBe(404);
    expect((await accept('abc')).status).toBe(404);
    await nothingChanged(id, 0);
  });

  it('refuse une candidature retirée', async () => {
    const { id } = await application((await subject()).id, STUDENT, { status: 'withdrawn' });
    expect((await accept(id)).body.code).toBe('PFE_STAGES_APPLICATION_STATUS_INVALID');
    await nothingChanged(id, 0);
  });

  it('refuse un étudiant déjà affecté', async () => {
    await assign((await subject()).id);
    const { id } = await application((await subject()).id);
    expect((await accept(id)).body.code).toBe('PFE_STAGES_STUDENT_ALREADY_ASSIGNED');
    await nothingChanged(id, 1);
  });

  it.each<[string, string, string]>([
    ['un sujet complet', 'closed', 'PFE_STAGES_SUBJECT_CAPACITY_REACHED'],
    ['un sujet renvoyé', 'changes_requested', 'PFE_STAGES_SUBJECT_STATUS_INVALID'],
  ])('refuse %s', async (_name, status, code) => {
    const { id } = await application((await subject({ status })).id);
    const response = await accept(id);
    expect(response.status).toBe(409);
    expect(response.body.code).toBe(code);
    await nothingChanged(id, 0);
  });

  it('refuse un sujet plein mais encore marqué validé', async () => {
    const { id: subjectId } = await subject();
    await assign(subjectId, OTHER);
    const { id } = await application(subjectId);
    expect((await accept(id)).body.code).toBe('PFE_STAGES_SUBJECT_CAPACITY_REACHED');
    await nothingChanged(id, 1);
  });
});

describe('accès simultanés', () => {
  it('des acceptations pour la dernière place : une seule passe', async () => {
    const { id: subjectId } = await subject();
    const ids: string[] = [];
    for (const n of [1, 2, 3, 4, 5, 6]) ids.push((await application(subjectId, student(n))).id);

    const responses = await Promise.all(ids.map((id) => accept(id)));
    expect(statuses(responses)).toEqual([201, 409, 409, 409, 409, 409]);
    expect(await activeCount({ subjectId })).toBe(1);
    expect(await statusOf(subjectId)).toBe('closed');
  });

  it('plusieurs enseignants acceptent le même étudiant : une seule affectation', async () => {
    const teachers = [10, 11, 12, 13].map((n) => ({ id: `ens-00${n}`, roles: ['teacher'] }));
    const pairs: [string, TestPerson][] = [];
    for (const teacher of teachers) {
      const { id } = await subject({ supervisorId: teacher.id, capacity: 2 });
      pairs.push([(await application(id)).id, teacher]);
    }

    const responses = await Promise.all(pairs.map(([id, teacher]) => accept(id, teacher)));
    expect(statuses(responses)).toEqual([201, 409, 409, 409]);
    expect(await activeCount({ studentId: STUDENT.id })).toBe(1);
  });

  it('candidater pendant qu’on est affecté ne laisse aucune candidature en attente', async () => {
    for (const n of [1, 2, 3, 4, 5]) {
      const person = student(n);
      const { id } = await application((await subject()).id, person);
      const { id: target } = await subject();
      const [accepted, applied] = await Promise.all([
        accept(id),
        test.call(person, 'post', '/applications', { subjectId: target, motivation: MOTIVATION }),
      ]);
      expect(accepted.status).toBe(201);
      expect([201, 409]).toContain(applied.status);
      expect(
        await test.prisma.application.count({ where: { studentId: person.id, status: 'pending' } }),
      ).toBe(0);
    }
  });

  it('deux sujets qui se remplissent avec des candidats communs ne s’interbloquent pas', async () => {
    for (const round of [1, 2, 3, 4, 5]) {
      const first = await subject();
      const second = await subject({ supervisorId: COLLEAGUE.id });
      const [one, two] = [student(round * 10), student(round * 10 + 1)];
      const mine = await application(first.id, one);
      await application(second.id, one);
      await application(first.id, two);
      const theirs = await application(second.id, two);

      const responses = await Promise.all([accept(mine.id), accept(theirs.id, COLLEAGUE)]);
      expect(statuses(responses)).toEqual([201, 201]);
      expect(await test.prisma.application.count({ where: { status: 'pending' } })).toBe(0);
    }
  });
});

describe('annulation par la scolarité', () => {
  const cancel = (id: string, reason = REASON) =>
    test.call(ADMIN, 'post', `/assignments/${id}/cancellation`, { reason });

  it('garde l’affectation, rouvre le sujet complet, journalise et prévient', async () => {
    const { id: subjectId, title } = await subject({ status: 'closed' });
    const { id } = await assign(subjectId);

    const response = await cancel(id, `  ${REASON}  `);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id,
      status: 'cancelled',
      reason: REASON,
      cancelledBy: ADMIN.id,
      cancelledAt: test.clock.current.toISOString(),
    });
    expect(await statusOf(subjectId)).toBe('approved');
    expect(await inbox(STUDENT)).toMatchObject([
      { type: 'assignment_cancelled', params: { subjectId, title, reason: REASON } },
    ]);
    expect(await test.prisma.auditEvent.findMany()).toMatchObject([
      {
        actorId: ADMIN.id,
        action: 'assignment_cancelled',
        entityId: id,
        details: { studentId: STUDENT.id, subjectId, title, reason: REASON },
      },
    ]);
  });

  it('un sujet qui avait encore une place garde son statut et son historique', async () => {
    const { id: subjectId } = await subject({ capacity: 2 });
    const { id } = await assign(subjectId);
    expect((await cancel(id)).status).toBe(200);
    expect(await statusOf(subjectId)).toBe('approved');
    expect(await test.prisma.subjectEvent.count()).toBe(0);
  });

  it('les pièces déjà déposées restent attachées à l’affectation annulée', async () => {
    const { id } = await assign((await subject()).id);
    await test.prisma.documentVersion.create({
      data: {
        assignmentId: id,
        type: 'thesis',
        version: 1,
        storageKey: 'memoire-1',
        fileName: 'memoire.pdf',
        size: 1,
        sha256: 'a'.repeat(64),
        uploadedBy: STUDENT.id,
      },
    });
    expect((await cancel(id)).status).toBe(200);
    expect(await test.prisma.documentVersion.count({ where: { assignmentId: id } })).toBe(1);
  });

  it('exige un motif', async () => {
    const { id } = await assign((await subject()).id);
    expect((await cancel(id, '   ')).status).toBe(422);
    expect((await cancel(id, 'court')).status).toBe(422);
    expect(await activeCount({ studentId: STUDENT.id })).toBe(1);
  });

  it('refuse une affectation déjà annulée et ne connaît pas les autres', async () => {
    const { id } = await assign((await subject()).id);
    await cancel(id);
    expect((await cancel(id)).body.code).toBe('PFE_STAGES_ASSIGNMENT_STATUS_INVALID');
    expect((await cancel(UNKNOWN_ID)).status).toBe(404);
    expect((await cancel('abc')).status).toBe(404);
  });
});

describe('changement par la scolarité', () => {
  const change = (id: string, subjectId: string) =>
    test.call(ADMIN, 'post', `/assignments/${id}/change`, { subjectId, reason: REASON });

  it('déplace l’étudiant, garde l’historique, rouvre l’ancien sujet et ferme le nouveau', async () => {
    const previous = await subject({ status: 'closed' });
    const next = await subject({ title: 'Détection d’anomalies', supervisorId: COLLEAGUE.id });
    const { id } = await assign(previous.id);
    const waiting = await application(next.id, OTHER);

    const response = await change(id, next.id.toUpperCase());
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      studentId: STUDENT.id,
      subjectId: next.id,
      status: 'active',
      assignedBy: ADMIN.id,
      reason: REASON,
      applicationId: null,
    });
    expect(response.body.id).not.toBe(id);
    expect(await test.prisma.assignment.findUnique({ where: { id } })).toMatchObject({
      status: 'cancelled',
    });
    expect(await statusOf(previous.id)).toBe('approved');
    expect(await statusOf(next.id)).toBe('closed');
    expect(await applicationOf(waiting.id)).toMatchObject({ autoReason: 'subject_full' });

    const details = {
      subjectId: next.id,
      title: next.title,
      previousTitle: previous.title,
      reason: REASON,
    };
    expect(await inbox(STUDENT)).toMatchObject([{ type: 'assignment_changed', params: details }]);
    expect(await test.prisma.auditEvent.findMany()).toMatchObject([
      {
        action: 'assignment_changed',
        entityId: response.body.id,
        details: { ...details, studentId: STUDENT.id, previousAssignmentId: id },
      },
    ]);
  });

  it.each<[string, Parameters<typeof seedSubject>[1], string]>([
    ['complet', { status: 'closed' }, 'PFE_STAGES_SUBJECT_CAPACITY_REACHED'],
    ['non validé', { status: 'submitted' }, 'PFE_STAGES_SUBJECT_STATUS_INVALID'],
  ])('vers un sujet %s : l’affectation reste', async (_name, data, code) => {
    const { id } = await assign((await subject()).id);
    const response = await change(id, (await subject(data)).id);
    expect(response.status).toBe(409);
    expect(response.body.code).toBe(code);
    expect(await test.prisma.assignment.findMany()).toMatchObject([{ id, status: 'active' }]);
    expect(await test.prisma.auditEvent.count()).toBe(0);
  });

  it('refuse le même sujet, un sujet inconnu et une affectation annulée', async () => {
    const { id: subjectId } = await subject();
    const { id } = await assign(subjectId);
    const same = await change(id, subjectId);
    expect(same.status).toBe(422);
    expect(same.body.detail.fields).toMatchObject([{ path: 'subjectId' }]);
    expect((await change(id, UNKNOWN_ID)).status).toBe(404);
    await test.call(ADMIN, 'post', `/assignments/${id}/cancellation`, { reason: REASON });
    expect((await change(id, (await subject()).id)).body.code).toBe(
      'PFE_STAGES_ASSIGNMENT_STATUS_INVALID',
    );
  });

  it('refuse un sujet d’une autre année : l’affectation reste', async () => {
    const { id } = await assign((await subject()).id);
    const response = await change(id, (await subject({ academicYear: '2025-2026' })).id);
    expect(response.status).toBe(422);
    expect(response.body.detail.fields).toMatchObject([{ path: 'subjectId' }]);
    expect(await test.prisma.assignment.findMany()).toMatchObject([{ id, status: 'active' }]);
  });

  it('une soutenance programmée bloque l’annulation comme le changement', async () => {
    const { id } = await assign((await subject()).id);
    await scheduleDefense(id);
    const cancellation = await test.call(ADMIN, 'post', `/assignments/${id}/cancellation`, {
      reason: REASON,
    });
    for (const response of [cancellation, await change(id, (await subject()).id)]) {
      expect(response.status).toBe(409);
      expect(response.body.code).toBe('PFE_STAGES_DEFENSE_SCHEDULED');
    }
    expect(await activeCount({ studentId: STUDENT.id })).toBe(1);
  });
});

describe('liste', () => {
  beforeEach(async () => {
    const mine = await subject({ capacity: 3 });
    const theirs = await subject({ capacity: 3, supervisorId: COLLEAGUE.id });
    const old = await subject({ capacity: 3, academicYear: '2025-2026' });
    await test.prisma.assignment.create({
      data: {
        studentId: STUDENT.id,
        subjectId: theirs.id,
        assignedBy: COLLEAGUE.id,
        status: 'cancelled',
        reason: REASON,
        cancelledBy: ADMIN.id,
        cancelledAt: test.clock.current,
      },
    });
    await assign(mine.id);
    await assign(theirs.id, OTHER);
    await assign(old.id, student(2));
  });

  it.each<[string, TestPerson, string, number]>([
    ['étudiant : les siennes, annulées comprises', STUDENT, '', 2],
    ['enseignant : ses étudiants actifs de l’année', COLLEAGUE, '', 1],
    ['enseignant : avec les annulées', COLLEAGUE, '?includeCancelled=true', 2],
    ['scolarité : les actives de l’année', ADMIN, '', 2],
    ['scolarité : avec les annulées', ADMIN, '?includeCancelled=true', 3],
  ])('%s', async (_name, person, query, expected) => {
    const response = await test.call(person, 'get', `/assignments${query}`);
    expect(response.status).toBe(200);
    expect(response.body.items).toHaveLength(expected);
  });

  it('un filtre invalide répond 422', async () => {
    const response = await test.call(ADMIN, 'get', '/assignments?includeCancelled=oui');
    expect(response.status).toBe(422);
  });
});
