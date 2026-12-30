import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN, HEAD, STUDENT, TEACHER, createTestApp, type TestApp } from '../testing/test-app.js';

describe('tableaux de bord /dashboards/me (US-40)', () => {
  let test: TestApp;

  beforeAll(async () => {
    test = await createTestApp();
  });

  beforeEach(async () => {
    test.reference.reset();
    await test.prisma.$executeRawUnsafe(`
      TRUNCATE TABLE
        pfe_iris.defense_report_versions,
        pfe_iris.jury_members,
        pfe_iris.defenses,
        pfe_iris.document_versions,
        pfe_iris.documents,
        pfe_iris.assignments,
        pfe_iris.applications,
        pfe_iris.subject_events,
        pfe_iris.subjects,
        pfe_iris.notifications,
        pfe_iris.audit_events
      CASCADE
    `);
  });

  afterAll(async () => {
    await test.app.close();
  });

  it('retourne des indicateurs adaptés à chaque rôle et refuse les appels anonymes', async () => {
    expect((await test.call(undefined, 'get', '/dashboards/me')).status).toBe(401);

    const subject = await test.prisma.subject.create({
      data: {
        title: 'Sujet tableau de bord',
        description: 'Description détaillée pour les compteurs du tableau de bord.',
        problem: 'Problématique claire.',
        objectives: 'Objectifs mesurables.',
        expectedResults: 'Rapport et prototype.',
        domain: 'IA',
        status: 'submitted',
        supervisorId: TEACHER.id,
        academicYearId: 'au-2026-2027',
      },
    });
    await test.prisma.application.create({
      data: {
        subjectId: subject.id,
        studentId: STUDENT.id,
        motivation: 'Candidature pour le test du tableau de bord.',
        status: 'pending',
      },
    });

    const adminRes = await test.call(ADMIN, 'get', '/dashboards/me');
    expect(adminRes.status).toBe(200);
    expect(adminRes.body.role).toBe('administration');
    expect(adminRes.body.metrics.subjectsTotal).toBe(1);
    expect(adminRes.body.metrics.subjectsPendingReview).toBe(1);
    expect(adminRes.body.metrics.applicationsPending).toBe(1);

    const teacherRes = await test.call(TEACHER, 'get', '/dashboards/me');
    expect(teacherRes.status).toBe(200);
    expect(teacherRes.body.role).toBe('teacher');
    expect(teacherRes.body.metrics.mySubjects).toBe(1);
    expect(teacherRes.body.metrics.pendingApplications).toBe(1);

    const headRes = await test.call(HEAD, 'get', '/dashboards/me');
    expect(headRes.status).toBe(200);
    expect(headRes.body.role).toBe('department-head');

    const studentRes = await test.call(STUDENT, 'get', '/dashboards/me');
    expect(studentRes.status).toBe(200);
    expect(studentRes.body.role).toBe('student');
    expect(studentRes.body.metrics.activeApplications).toBe(1);
    expect(studentRes.body.metrics.assigned).toBe(0);
  });
});
