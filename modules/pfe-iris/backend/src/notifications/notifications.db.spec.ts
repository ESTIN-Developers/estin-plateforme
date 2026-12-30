import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationsService } from './notifications.service.js';
import {
  ADMIN,
  COLLEAGUE,
  STUDENT,
  TEACHER,
  createTestApp,
  type TestApp,
} from '../testing/test-app.js';

describe('notifications in-app (Phase 6, Lot 2)', () => {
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
        pfe_iris.audit_events,
        pfe_iris.teacher_eligibility
      CASCADE
    `);
  });

  afterAll(async () => {
    await test.app.close();
  });

  it('isole les notifications par destinataire, filtre unreadOnly et marque lue de façon idempotente', async () => {
    const notifications = test.app.get(NotificationsService);
    await notifications.notify(STUDENT.id, {
      type: 'subject.decided',
      message: 'Première notification étudiant.',
      link: '/pfe-iris/sujets',
    });
    await notifications.notify(TEACHER.id, {
      type: 'subject.decided',
      message: 'Notification enseignant.',
      link: '/pfe-iris/sujets',
    });

    const studentList = await test.call(STUDENT, 'get', '/notifications');
    expect(studentList.status).toBe(200);
    expect(studentList.body.data).toHaveLength(1);
    const notifId = studentList.body.data[0].id as string;
    expect(studentList.body.data[0].readAt).toBeNull();

    // Un autre utilisateur obtient 404 (hors portée)
    expect((await test.call(TEACHER, 'patch', `/notifications/${notifId}/read`)).status).toBe(404);

    const read1 = await test.call(STUDENT, 'patch', `/notifications/${notifId}/read`);
    expect(read1.status).toBe(200);
    const firstReadAt = read1.body.readAt as string;
    expect(firstReadAt).toBeTruthy();

    // Idempotent
    const read2 = await test.call(STUDENT, 'patch', `/notifications/${notifId}/read`);
    expect(read2.status).toBe(200);
    expect(read2.body.readAt).toBe(firstReadAt);

    const unreadOnly = await test.call(STUDENT, 'get', '/notifications?unreadOnly=true');
    expect(unreadOnly.status).toBe(200);
    expect(unreadOnly.body.data).toHaveLength(0);
  });

  it('déclenche les notifications sur décision sujet, décision candidature et affectation', async () => {
    const createSub = await test.call(TEACHER, 'post', '/subjects', {
      title: 'Sujet notifié',
      description: 'Description détaillée du sujet notifié.',
      problem: 'Problématique claire pour le projet.',
      objectives: 'Objectifs mesurables et précis.',
      expectedResults: 'Prototype fonctionnel et rapport.',
      domain: 'IA',
      capacity: 1,
    });
    expect(createSub.status).toBe(201);
    const subjectId = createSub.body.id as string;

    expect((await test.call(TEACHER, 'post', `/subjects/${subjectId}/submission`)).status).toBe(
      200,
    );
    expect(
      (
        await test.call(ADMIN, 'post', `/subjects/${subjectId}/decision`, {
          decision: 'validated',
        })
      ).status,
    ).toBe(200);

    const teacherNotifs = await test.call(TEACHER, 'get', '/notifications');
    expect(
      teacherNotifs.body.data.some((n: { type: string }) => n.type === 'subject.decided'),
    ).toBe(true);

    const appRes = await test.call(STUDENT, 'post', `/subjects/${subjectId}/applications`, {
      motivation: 'Très motivée pour travailler sur ce sujet de PFE.',
    });
    expect(appRes.status).toBe(201);
    const applicationId = appRes.body.id as string;

    expect(
      (
        await test.call(TEACHER, 'post', `/applications/${applicationId}/decision`, {
          decision: 'accepted',
        })
      ).status,
    ).toBe(200);
    const assignRes = await test.call(TEACHER, 'post', '/assignments', { applicationId });
    expect(assignRes.status).toBe(201);
    const assignmentId = assignRes.body.id as string;

    expect(
      (
        await test.call(ADMIN, 'post', `/assignments/${assignmentId}/cancellation`, {
          reason: 'Réorganisation pédagogique de test.',
        })
      ).status,
    ).toBe(200);

    const studentNotifs = await test.call(STUDENT, 'get', '/notifications');
    const types = (studentNotifs.body.data as { type: string }[]).map((n) => n.type);
    expect(types).toContain('application.decided');
    expect(types).toContain('assignment.created');
    expect(types).toContain('assignment.cancelled');
  });

  it('n’annule jamais l’action métier si notify() échoue', async () => {
    const createSub = await test.call(TEACHER, 'post', '/subjects', {
      title: 'Sujet résilient',
      description: 'Description détaillée du sujet résilient.',
      problem: 'Problématique claire pour le projet.',
      objectives: 'Objectifs mesurables et précis.',
      expectedResults: 'Prototype fonctionnel et rapport.',
      domain: 'Cybersécurité',
      capacity: 1,
    });
    const subjectId = createSub.body.id as string;
    expect((await test.call(TEACHER, 'post', `/subjects/${subjectId}/submission`)).status).toBe(
      200,
    );

    const spy = vi
      .spyOn(test.prisma.notification, 'createMany')
      .mockRejectedValueOnce(new Error('DB notification down'));

    const decided = await test.call(ADMIN, 'post', `/subjects/${subjectId}/decision`, {
      decision: 'validated',
    });
    expect(decided.status).toBe(200);
    expect(decided.body.status).toBe('validated');
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();

    // Le sujet reste bien validé en base malgré l'échec de notification
    const fetched = await test.call(COLLEAGUE, 'get', `/subjects/${subjectId}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.status).toBe('validated');
  });

  it('notifie l’étudiant lors du dépôt d’autorisation et les parties lors de programmation/annulation soutenance', async () => {
    const subject = await test.prisma.subject.create({
      data: {
        title: 'Sujet soutenance notifié',
        description: 'Description du sujet pour test notification soutenance.',
        problem: 'Problématique claire et précise.',
        objectives: 'Objectifs atteignables.',
        expectedResults: 'Démonstrateur et rapport.',
        domain: 'IA',
        status: 'validated',
        supervisorId: TEACHER.id,
        academicYearId: 'au-2026-2027',
      },
    });
    const assignment = await test.prisma.assignment.create({
      data: {
        subjectId: subject.id,
        studentId: STUDENT.id,
        supervisorId: TEACHER.id,
        academicYearId: 'au-2026-2027',
        status: 'active',
      },
    });

    const pdf = Buffer.from('%PDF-1.7\nfichier de test');
    await test
      .request(TEACHER, 'post', `/dossiers/${assignment.id}/documents`)
      .field('type', 'authorization')
      .attach('file', pdf, { filename: 'autorisation.pdf', contentType: 'application/pdf' })
      .expect(201);
    await test
      .request(STUDENT, 'post', `/dossiers/${assignment.id}/documents`)
      .field('type', 'thesis')
      .attach('file', pdf, { filename: 'memoire.pdf', contentType: 'application/pdf' })
      .expect(201);
    await test
      .request(STUDENT, 'post', `/dossiers/${assignment.id}/documents`)
      .field('type', 'plagiarism_report')
      .attach('file', pdf, { filename: 'plagiat.pdf', contentType: 'application/pdf' })
      .expect(201);

    await test.prisma.teacherEligibility.createMany({
      data: [
        { teacherId: 'ens-0001', eligible: true },
        { teacherId: 'ens-0002', eligible: true },
        { teacherId: 'ens-0003', eligible: true },
      ],
    });

    const defenseRes = await test.call(ADMIN, 'post', '/defenses', {
      assignmentId: assignment.id,
      roomId: 'sal-c101',
      startsAt: '2027-06-20T09:00:00Z',
      endsAt: '2027-06-20T10:00:00Z',
      jury: [
        { teacherId: 'ens-0001', isPresident: true },
        { teacherId: 'ens-0002', isPresident: false },
        { teacherId: 'ens-0003', isPresident: false },
      ],
    });
    expect(defenseRes.status).toBe(201);
    const defenseId = defenseRes.body.id as string;

    expect(
      (
        await test.call(ADMIN, 'post', `/defenses/${defenseId}/cancellation`, {
          reason: 'Changement de disponibilité du jury.',
        })
      ).status,
    ).toBe(200);

    const studentNotifs = await test.call(STUDENT, 'get', '/notifications');
    const studentTypes = (studentNotifs.body.data as { type: string }[]).map((n) => n.type);
    expect(studentTypes).toContain('authorization.deposited');
    expect(studentTypes).toContain('defense.scheduled');
    expect(studentTypes).toContain('defense.cancelled');
  });
});
