import type { Student } from '@estin/core-data-contracts';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN, STUDENT, TEACHER, createTestApp, type TestApp } from '../testing/test-app.js';

function makeStudent(
  overrides: Partial<Student> & Pick<Student, 'id' | 'firstName' | 'lastName'>,
): Student {
  return {
    registrationNumber: '20229999',
    sex: 'F',
    institutionalEmail: `${overrides.id}@estin.test`,
    departmentId: 'dep-0002',
    cohortId: 'pro-2026-3cs-ia',
    groupId: 'grp-2026-3cs-ia-g1',
    academicYearId: 'au-2026-2027',
    level: '3CS',
    status: 'enrolled',
    entryYear: 2022,
    ...overrides,
  };
}

describe('suivi administratif (US-22, US-23)', () => {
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

  async function createSubject(options: { status?: string; capacity?: number | null } = {}) {
    return test.prisma.subject.create({
      data: {
        title: 'Sujet suivi IA',
        description: 'Description détaillée du sujet de fin d’études.',
        problem: 'Problématique de test pour le suivi.',
        objectives: 'Objectifs mesurables du projet.',
        expectedResults: 'Prototype et rapport final.',
        domain: 'IA',
        status: options.status ?? 'validated',
        capacity: options.capacity ?? 2,
        supervisorId: 'ens-0009',
        academicYearId: 'au-2026-2027',
      },
    });
  }

  it('réserve les routes de suivi à administration', async () => {
    expect((await test.call(undefined, 'get', '/unassigned-students')).status).toBe(401);
    expect((await test.call(STUDENT, 'get', '/unassigned-students')).status).toBe(403);
    expect((await test.call(TEACHER, 'get', '/students/etu-0083/summary')).status).toBe(403);
  });

  it('liste les étudiants 3CS inscrits non affectés avec compteurs et filtres', async () => {
    test.reference.students = [
      makeStudent({
        id: 'etu-0083',
        firstName: 'Lina',
        lastName: 'Ouali',
        departmentId: 'dep-0002',
      }),
      makeStudent({
        id: 'etu-0084',
        firstName: 'Yacine',
        lastName: 'Boudiaf',
        departmentId: 'dep-0003',
      }),
      makeStudent({
        id: 'etu-0085',
        firstName: 'Amina',
        lastName: 'Kaci',
        departmentId: 'dep-0002',
      }),
      makeStudent({
        id: 'etu-0086',
        firstName: 'Karim',
        lastName: 'Salem',
        departmentId: 'dep-0002',
        status: 'suspended',
      }),
      makeStudent({
        id: 'etu-0087',
        firstName: 'Sara',
        lastName: 'Ziane',
        departmentId: 'dep-0002',
        level: '2CS',
      }),
    ];

    const s1 = await createSubject();
    const s2 = await createSubject();
    await test.prisma.assignment.create({
      data: {
        subjectId: s1.id,
        studentId: 'etu-0085',
        supervisorId: 'ens-0009',
        academicYearId: 'au-2026-2027',
        status: 'active',
      },
    });
    await test.prisma.application.createMany({
      data: [
        {
          subjectId: s1.id,
          studentId: 'etu-0083',
          motivation: 'Motivation suffisante pour le sujet 1.',
          status: 'pending',
        },
        {
          subjectId: s2.id,
          studentId: 'etu-0083',
          motivation: 'Motivation suffisante pour le sujet 2.',
          status: 'accepted',
        },
      ],
    });

    const all = await test.call(ADMIN, 'get', '/unassigned-students');
    expect(all.status).toBe(200);
    expect(all.body.pagination.total).toBe(2);
    expect(all.body.data).toEqual([
      {
        studentId: 'etu-0083',
        firstName: 'Lina',
        lastName: 'Ouali',
        level: '3CS',
        departmentId: 'dep-0002',
        pendingApplications: 1,
        acceptedApplications: 1,
      },
      {
        studentId: 'etu-0084',
        firstName: 'Yacine',
        lastName: 'Boudiaf',
        level: '3CS',
        departmentId: 'dep-0003',
        pendingApplications: 0,
        acceptedApplications: 0,
      },
    ]);

    const filtered = await test.call(
      ADMIN,
      'get',
      '/unassigned-students?departmentId=dep-0002&q=lina',
    );
    expect(filtered.status).toBe(200);
    expect(filtered.body.data).toHaveLength(1);
    expect(filtered.body.data[0].studentId).toBe('etu-0083');
  });

  it('renvoie 404 pour un étudiant inconnu du référentiel', async () => {
    const res = await test.call(ADMIN, 'get', '/students/etu-9999/summary');
    expect(res.status).toBe(404);
  });

  it('détecte les 4 anomalies US-23 sur la synthèse étudiant', async () => {
    test.reference.students = [
      makeStudent({ id: 'etu-0083', firstName: 'Lina', lastName: 'Ouali', status: 'withdrawn' }),
      makeStudent({ id: 'etu-0084', firstName: 'Yacine', lastName: 'Boudiaf' }),
    ];

    const closedSubject = await createSubject({ status: 'closed', capacity: 1 });
    const otherSubject = await createSubject({ status: 'validated', capacity: 2 });

    // Deux affectations actives sur un sujet de capacité 1 => CAPACITY_EXCEEDED
    await test.prisma.assignment.createMany({
      data: [
        {
          subjectId: closedSubject.id,
          studentId: 'etu-0083',
          supervisorId: 'ens-0009',
          academicYearId: 'au-2026-2027',
          status: 'active',
        },
        {
          subjectId: closedSubject.id,
          studentId: 'etu-0084',
          supervisorId: 'ens-0009',
          academicYearId: 'au-2026-2027',
          status: 'active',
        },
      ],
    });

    await test.prisma.application.create({
      data: {
        subjectId: otherSubject.id,
        studentId: 'etu-0083',
        motivation: 'Candidature acceptée ailleurs avant affectation.',
        status: 'accepted',
      },
    });

    const res = await test.call(ADMIN, 'get', '/students/etu-0083/summary');
    expect(res.status).toBe(200);
    expect(res.body.studentId).toBe('etu-0083');
    expect(res.body.assignment).not.toBeNull();
    expect(res.body.applications).toHaveLength(1);
    const codes = (res.body.anomalies as { code: string }[]).map((a) => a.code).sort();
    expect(codes).toEqual([
      'ACCEPTED_APPLICATION_WHILE_ASSIGNED',
      'ASSIGNMENT_ON_CLOSED_SUBJECT',
      'CAPACITY_EXCEEDED',
      'INACTIVE_STUDENT',
    ]);
  });
});
