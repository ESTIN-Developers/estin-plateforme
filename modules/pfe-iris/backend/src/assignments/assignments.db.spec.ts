import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ADMIN,
  COLLEAGUE,
  HEAD,
  STUDENT,
  TEACHER,
  createTestApp,
  type TestApp,
  type TestPerson,
} from '../testing/test-app.js';

const STUDENT_TWO: TestPerson = { id: 'etu-0084', roles: ['student'] };

describe('Assignments API — Phase 3, Lot 2 (US-19..21)', () => {
  let test: TestApp;

  beforeAll(async () => {
    test = await createTestApp();
  });

  beforeEach(async () => {
    test.reference.reset();
    await test.prisma.$executeRawUnsafe(`
      TRUNCATE TABLE
        pfe_iris.assignments,
        pfe_iris.applications,
        pfe_iris.subject_events,
        pfe_iris.subjects,
        pfe_iris.audit_events
      CASCADE
    `);
  });

  afterAll(async () => {
    await test.app.close();
  });

  async function seedSubject(
    options: {
      supervisorId?: string;
      status?: string;
      capacity?: number | null;
      title?: string;
    } = {},
  ) {
    return test.prisma.subject.create({
      data: {
        title: options.title ?? 'Sujet PFE affectation',
        description: 'Description détaillée suffisamment longue pour le test.',
        problem: 'Problématique détaillée suffisamment longue.',
        objectives: 'Objectifs détaillés suffisamment longs.',
        expectedResults: 'Résultats attendus suffisamment longs.',
        domain: 'Génie logiciel',
        status: options.status ?? 'validated',
        capacity: options.capacity === undefined ? 2 : options.capacity,
        supervisorId: options.supervisorId ?? TEACHER.id,
        academicYearId: 'au-2026-2027',
      },
    });
  }

  async function seedApplication(
    subjectId: string,
    studentId: string,
    status: 'pending' | 'accepted' | 'rejected' | 'withdrawn',
  ) {
    return test.prisma.application.create({
      data: {
        subjectId,
        studentId,
        motivation: 'Motivation valide et suffisamment longue.',
        status,
        decidedBy: status === 'accepted' || status === 'rejected' ? TEACHER.id : null,
        decidedAt: status === 'accepted' || status === 'rejected' ? new Date() : null,
      },
    });
  }

  it('affecte depuis une candidature acceptée, retire les pending et conserve les autres accepted (non affectables)', async () => {
    const s1 = await seedSubject({ supervisorId: TEACHER.id, title: 'Sujet 1' });
    const s2 = await seedSubject({ supervisorId: COLLEAGUE.id, title: 'Sujet 2' });
    const s3 = await seedSubject({ supervisorId: TEACHER.id, title: 'Sujet 3' });

    const pendingApp = await seedApplication(s1.id, STUDENT.id, 'pending');
    const acceptedS1 = await seedApplication(s3.id, STUDENT.id, 'accepted');
    const otherPending = await seedApplication(s2.id, STUDENT.id, 'pending');
    const s2Accepted = await seedApplication(s2.id, STUDENT_TWO.id, 'accepted');
    await test.prisma.application.update({
      where: { id: pendingApp.id },
      data: { status: 'rejected' },
    });
    const acceptedOtherSubject = await seedApplication(s1.id, STUDENT_TWO.id, 'accepted');

    // Candidature non acceptée refusée (409).
    const refusedPending = await test.call(COLLEAGUE, 'post', '/assignments', {
      applicationId: otherPending.id,
    });
    expect(refusedPending.status).toBe(409);

    // Collègue ne peut pas affecter sur un sujet qui ne lui appartient pas (404).
    expect(
      (await test.call(COLLEAGUE, 'post', '/assignments', { applicationId: acceptedS1.id })).status,
    ).toBe(404);

    // Affectation réussie pour STUDENT sur s3 : otherPending devient withdrawn.
    const assigned = await test.call(TEACHER, 'post', '/assignments', {
      applicationId: acceptedS1.id,
    });
    expect(assigned.status).toBe(201);
    expect(assigned.body).toMatchObject({
      subjectId: s3.id,
      studentId: STUDENT.id,
      supervisorId: TEACHER.id,
      academicYearId: 'au-2026-2027',
      status: 'active',
      cancelledReason: null,
    });

    const refreshedPending = await test.prisma.application.findUniqueOrThrow({
      where: { id: otherPending.id },
    });
    expect(refreshedPending.status).toBe('withdrawn');

    // Pour STUDENT_TWO : deux candidatures accepted ; après affectation sur s2, celle sur s1 reste accepted mais ne peut plus être affectée.
    expect(
      (await test.call(COLLEAGUE, 'post', '/assignments', { applicationId: s2Accepted.id })).status,
    ).toBe(201);

    const stillAccepted = await test.prisma.application.findUniqueOrThrow({
      where: { id: acceptedOtherSubject.id },
    });
    expect(stillAccepted.status).toBe('accepted');

    const secondAssign = await test.call(TEACHER, 'post', '/assignments', {
      applicationId: acceptedOtherSubject.id,
    });
    expect(secondAssign.status).toBe(409);

    // Vérification du compteur activeAssignmentsCount exposé sur /subjects/{id}.
    const subjectDetail = await test.call(TEACHER, 'get', `/subjects/${s3.id}`);
    expect(subjectDetail.body.activeAssignmentsCount).toBe(1);

    // Portée des listes.
    expect((await test.call(STUDENT, 'get', '/assignments')).body.data).toHaveLength(1);
    expect((await test.call(TEACHER, 'get', '/assignments')).body.data).toHaveLength(1);
    expect((await test.call(COLLEAGUE, 'get', '/assignments')).body.data).toHaveLength(1);
    expect((await test.call(ADMIN, 'get', '/assignments')).body.data).toHaveLength(2);
    expect(
      (await test.call(ADMIN, 'get', `/assignments?subjectId=${s3.id}`)).body.data,
    ).toHaveLength(1);
    expect(
      (await test.call(ADMIN, 'get', '/assignments?subjectId=invalide')).body.data,
    ).toHaveLength(0);
  });

  it('respecte la capacité bloquante sous appels concurrents et n’invente aucune limite si capacity est null (US-20)', async () => {
    const capped = await seedSubject({ capacity: 1, title: 'Capacité 1' });
    const a1 = await seedApplication(capped.id, STUDENT.id, 'accepted');
    const a2 = await seedApplication(capped.id, STUDENT_TWO.id, 'accepted');

    const [r1, r2] = await Promise.all([
      test.call(TEACHER, 'post', '/assignments', { applicationId: a1.id }),
      test.call(TEACHER, 'post', '/assignments', { applicationId: a2.id }),
    ]);
    expect([r1.status, r2.status].sort((a, b) => a - b)).toEqual([201, 409]);
    const refused = r1.status === 409 ? r1 : r2;
    expect(refused.body.code).toBe('PFE_IRIS_CAPACITY_EXCEEDED');

    // Sans capacité (null) : aucune limite inventée.
    const uncapped = await seedSubject({ capacity: null, title: 'Sans limite' });
    const s3: TestPerson = { id: 'etu-0085', roles: ['student'] };
    const s4: TestPerson = { id: 'etu-0086', roles: ['student'] };
    const s5: TestPerson = { id: 'etu-0087', roles: ['student'] };
    const s6: TestPerson = { id: 'etu-0088', roles: ['student'] };
    for (const st of [s3, s4, s5, s6]) {
      const app = await seedApplication(uncapped.id, st.id, 'accepted');
      expect(
        (await test.call(TEACHER, 'post', '/assignments', { applicationId: app.id })).status,
      ).toBe(201);
    }
  });

  it('refuse une affectation sur un sujet clôturé et permet au chef de département d’affecter sur son sujet', async () => {
    const closed = await seedSubject({ status: 'closed' });
    const closedApp = await seedApplication(closed.id, STUDENT.id, 'accepted');
    expect(
      (await test.call(TEACHER, 'post', '/assignments', { applicationId: closedApp.id })).status,
    ).toBe(409);

    const headSubject = await seedSubject({ supervisorId: HEAD.id });
    const headApp = await seedApplication(headSubject.id, STUDENT.id, 'accepted');
    expect(
      (await test.call(HEAD, 'post', '/assignments', { applicationId: headApp.id })).status,
    ).toBe(201);
  });

  it('permet à l’administration d’annuler une affectation avec motif (audité) et libère la réaffectation', async () => {
    const s1 = await seedSubject({ title: 'Sujet initial' });
    const s2 = await seedSubject({ title: 'Sujet de remplacement' });
    const a1 = await seedApplication(s1.id, STUDENT.id, 'accepted');
    const a2 = await seedApplication(s2.id, STUDENT.id, 'accepted');

    const created = await test.call(TEACHER, 'post', '/assignments', { applicationId: a1.id });
    const id = created.body.id as string;

    // Motif manquant ou trop court : 422.
    expect(
      (await test.call(ADMIN, 'post', `/assignments/${id}/cancellation`, { reason: 'non' })).status,
    ).toBe(422);
    expect(
      (
        await test.call(ADMIN, 'post', '/assignments/pas-un-uuid/cancellation', {
          reason: 'Motif valide.',
        })
      ).status,
    ).toBe(404);

    // Annulation réussie.
    const cancelled = await test.call(ADMIN, 'post', `/assignments/${id}/cancellation`, {
      reason: 'Réorientation validée par la direction.',
    });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body).toMatchObject({
      status: 'cancelled',
      cancelledReason: 'Réorientation validée par la direction.',
    });

    // Double annulation refusée (409).
    expect(
      (
        await test.call(ADMIN, 'post', `/assignments/${id}/cancellation`, {
          reason: 'Seconde tentative.',
        })
      ).status,
    ).toBe(409);

    // Après annulation, l'étudiant peut être affecté à son autre candidature acceptée.
    const reassigned = await test.call(TEACHER, 'post', '/assignments', { applicationId: a2.id });
    expect(reassigned.status).toBe(201);

    const audits = await test.prisma.auditEvent.findMany({ where: { entityId: id } });
    expect(audits.map((a) => a.action).sort()).toEqual([
      'assignment.cancelled',
      'assignment.created',
    ]);
  });
});
