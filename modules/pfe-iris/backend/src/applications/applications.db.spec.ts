import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ADMIN,
  COLLEAGUE,
  STUDENT,
  TEACHER,
  createTestApp,
  type TestApp,
  type TestPerson,
} from '../testing/test-app.js';

const OTHER_STUDENT: TestPerson = { id: 'etu-0084', roles: ['student'] };

describe('Applications API — Phase 3, Lot 1 (US-14..18)', () => {
  let test: TestApp;

  beforeAll(async () => {
    test = await createTestApp();
  });

  beforeEach(async () => {
    delete process.env['PFE_IRIS_MAX_APPLICATIONS'];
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

  async function seedSubject(status = 'validated', supervisorId = TEACHER.id, title = 'Sujet PFE') {
    return test.prisma.subject.create({
      data: {
        title,
        description: 'Description détaillée suffisamment longue pour le test.',
        problem: 'Problématique détaillée suffisamment longue.',
        objectives: 'Objectifs détaillés suffisamment longs.',
        expectedResults: 'Résultats attendus suffisamment longs.',
        domain: 'Génie logiciel',
        status,
        supervisorId,
        academicYearId: 'au-2026-2027',
      },
    });
  }

  it('permet de candidater, bloque non-validé/clôturé/déjà affecté, et autorise la recandidature après retrait', async () => {
    const validated = await seedSubject('validated');
    const draft = await seedSubject('draft');
    const closed = await seedSubject('closed');

    expect(
      (
        await test.call(STUDENT, 'post', `/subjects/${draft.id}/applications`, {
          motivation: 'Motivation valide et détaillée.',
        })
      ).status,
    ).toBe(404);

    expect(
      (
        await test.call(STUDENT, 'post', `/subjects/${closed.id}/applications`, {
          motivation: 'Motivation valide et détaillée.',
        })
      ).status,
    ).toBe(409);

    const created = await test.call(STUDENT, 'post', `/subjects/${validated.id}/applications`, {
      motivation: 'Très intéressé par ce sujet.',
    });
    expect(created.status).toBe(201);
    expect(created.body.status).toBe('pending');
    const appId = created.body.id as string;

    // Doublon actif refusé (409).
    expect(
      (
        await test.call(STUDENT, 'post', `/subjects/${validated.id}/applications`, {
          motivation: 'Deuxième tentative interdite.',
        })
      ).status,
    ).toBe(409);

    // Retrait par un autre étudiant : 404.
    expect(
      (await test.call(OTHER_STUDENT, 'post', `/applications/${appId}/withdrawal`)).status,
    ).toBe(404);

    // Retrait par le propriétaire puis recandidature autorisée.
    const withdrawn = await test.call(STUDENT, 'post', `/applications/${appId}/withdrawal`);
    expect(withdrawn.status).toBe(200);
    expect(withdrawn.body.status).toBe('withdrawn');

    expect((await test.call(STUDENT, 'post', `/applications/${appId}/withdrawal`)).status).toBe(
      409,
    );

    const reapplied = await test.call(STUDENT, 'post', `/subjects/${validated.id}/applications`, {
      motivation: 'Nouvelle candidature après retrait.',
    });
    expect(reapplied.status).toBe(201);

    // Étudiant déjà affecté sur l'année : nouvelle candidature bloquée (409).
    const otherSubject = await seedSubject('validated', TEACHER.id, 'Autre sujet');
    await test.prisma.assignment.create({
      data: {
        subjectId: validated.id,
        studentId: STUDENT.id,
        supervisorId: TEACHER.id,
        academicYearId: 'au-2026-2027',
        status: 'active',
      },
    });
    expect(
      (
        await test.call(STUDENT, 'post', `/subjects/${otherSubject.id}/applications`, {
          motivation: 'Ne devrait pas passer.',
        })
      ).status,
    ).toBe(409);
  });

  it('applique le quota PFE_IRIS_MAX_APPLICATIONS sous appels concurrents', async () => {
    process.env['PFE_IRIS_MAX_APPLICATIONS'] = '2';
    const s1 = await seedSubject('validated', TEACHER.id, 'Sujet 1');
    const s2 = await seedSubject('validated', TEACHER.id, 'Sujet 2');
    const s3 = await seedSubject('validated', TEACHER.id, 'Sujet 3');

    expect(
      (
        await test.call(STUDENT, 'post', `/subjects/${s1.id}/applications`, {
          motivation: 'Motivation sujet 1.',
        })
      ).status,
    ).toBe(201);

    const [r2, r3] = await Promise.all([
      test.call(STUDENT, 'post', `/subjects/${s2.id}/applications`, {
        motivation: 'Motivation sujet 2.',
      }),
      test.call(STUDENT, 'post', `/subjects/${s3.id}/applications`, {
        motivation: 'Motivation sujet 3.',
      }),
    ]);
    expect([r2.status, r3.status].sort((a, b) => a - b)).toEqual([201, 409]);
    const refused = r2.status === 409 ? r2 : r3;
    expect(refused.body.code).toBe('PFE_IRIS_QUOTA_EXCEEDED');
  });

  it('filtre les candidatures par rôle et gère les décisions atomiques de l’enseignant', async () => {
    const ownSubject = await seedSubject('validated', TEACHER.id, 'Mon sujet');
    const otherSubject = await seedSubject('validated', COLLEAGUE.id, 'Sujet collègue');

    const a1 = (
      await test.call(STUDENT, 'post', `/subjects/${ownSubject.id}/applications`, {
        motivation: 'Candidature sur sujet TEACHER.',
      })
    ).body.id as string;
    await test.call(OTHER_STUDENT, 'post', `/subjects/${otherSubject.id}/applications`, {
      motivation: 'Candidature sur sujet COLLEAGUE.',
    });

    // Portée des listes.
    expect((await test.call(STUDENT, 'get', '/applications')).body.data).toHaveLength(1);
    expect(
      (await test.call(STUDENT, 'get', `/applications?studentId=${OTHER_STUDENT.id}`)).body.data,
    ).toHaveLength(0);
    expect((await test.call(TEACHER, 'get', '/applications')).body.data).toHaveLength(1);
    expect((await test.call(ADMIN, 'get', '/applications')).body.data).toHaveLength(2);

    // Collègue ne peut pas décider sur une candidature d'un autre enseignant (404).
    expect(
      (await test.call(COLLEAGUE, 'post', `/applications/${a1}/decision`, { decision: 'accepted' }))
        .status,
    ).toBe(404);

    // Décisions concurrentes : exactement une réussit (200) et l'autre échoue (409).
    const [d1, d2] = await Promise.all([
      test.call(TEACHER, 'post', `/applications/${a1}/decision`, { decision: 'accepted' }),
      test.call(TEACHER, 'post', `/applications/${a1}/decision`, {
        decision: 'rejected',
        comment: 'Trop tard.',
      }),
    ]);
    expect([d1.status, d2.status].sort((a, b) => a - b)).toEqual([200, 409]);

    // Seconde décision impossible (409).
    expect(
      (await test.call(TEACHER, 'post', `/applications/${a1}/decision`, { decision: 'rejected' }))
        .status,
    ).toBe(409);

    const audits = await test.prisma.auditEvent.findMany({ where: { entityId: a1 } });
    expect(audits.map((a) => a.action).sort()).toEqual([
      'application.created',
      'application.decided',
    ]);
  });
});
