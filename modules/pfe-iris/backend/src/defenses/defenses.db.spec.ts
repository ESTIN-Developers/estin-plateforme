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
const OUTSIDER: TestPerson = { id: 'ens-0099', roles: ['teacher'] };

describe('Defenses API — Phase 5, Lot 2 (US-32..36, US-39)', () => {
  let test: TestApp;

  beforeAll(async () => {
    test = await createTestApp();
  });

  beforeEach(async () => {
    delete process.env['PFE_IRIS_SUPERVISOR_BLOCKING'];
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
        pfe_iris.teacher_eligibility,
        pfe_iris.teacher_unavailability,
        pfe_iris.audit_events
      CASCADE
    `);
  });

  afterAll(async () => {
    await test.app.close();
  });

  async function seedAssignment(studentId: string, supervisorId: string, withAllThreeDocs = true) {
    const subject = await test.prisma.subject.create({
      data: {
        title: `Sujet ${studentId}`,
        description: 'Description détaillée suffisamment longue pour le test.',
        problem: 'Problématique détaillée suffisamment longue.',
        objectives: 'Objectifs détaillés suffisamment longs.',
        expectedResults: 'Résultats attendus suffisamment longs.',
        domain: 'Génie logiciel',
        status: 'validated',
        supervisorId,
        academicYearId: 'au-2026-2027',
      },
    });
    const assignment = await test.prisma.assignment.create({
      data: {
        subjectId: subject.id,
        studentId,
        supervisorId,
        academicYearId: 'au-2026-2027',
        status: 'active',
      },
    });
    if (withAllThreeDocs) {
      for (const type of ['authorization', 'thesis', 'plagiarism_report'] as const) {
        await test.prisma.document.create({
          data: {
            assignmentId: assignment.id,
            type,
            versions: {
              create: {
                version: 1,
                fileName: `${type}.pdf`,
                storageKey: `${assignment.id}-${type}.pdf`,
                sizeBytes: 120,
                sha256: 'abc',
                uploadedBy: type === 'authorization' ? supervisorId : studentId,
              },
            },
          },
        });
      }
    }
    return assignment;
  }

  async function makeEligible(...teacherIds: string[]) {
    for (const teacherId of teacherIds) {
      await test.prisma.teacherEligibility.upsert({
        where: { teacherId },
        create: { teacherId, eligible: true },
        update: { eligible: true },
      });
    }
  }

  const baseJury = [
    { teacherId: HEAD.id, isPresident: true },
    { teacherId: COLLEAGUE.id, isPresident: false },
    { teacherId: TEACHER.id, isPresident: false },
  ];

  it('bloque la programmation si des documents manquent ou si un membre n’est pas éligible', async () => {
    const incomplete = await seedAssignment(STUDENT.id, TEACHER.id, false);
    const check = await test.call(ADMIN, 'post', '/defenses/checks', {
      assignmentId: incomplete.id,
      roomId: 'sal-c101',
      startsAt: '2027-06-15T09:00:00Z',
      endsAt: '2027-06-15T10:00:00Z',
      jury: baseJury,
    });
    expect(check.status).toBe(200);
    expect(check.body.ok).toBe(false);
    expect(check.body.missingDocuments).toEqual(['authorization', 'thesis', 'plagiarism_report']);
    expect(
      check.body.conflicts.filter((c: { kind: string }) => c.kind === 'eligibility'),
    ).toHaveLength(3);

    const refused = await test.call(ADMIN, 'post', '/defenses', {
      assignmentId: incomplete.id,
      roomId: 'sal-c101',
      startsAt: '2027-06-15T09:00:00Z',
      endsAt: '2027-06-15T10:00:00Z',
      jury: baseJury,
    });
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('PFE_IRIS_INCOMPLETE_DOSSIER');

    // Dossier complet mais jury non éligible : PFE_IRIS_NOT_ELIGIBLE.
    const complete = await seedAssignment(STUDENT_TWO.id, TEACHER.id, true);
    const notEligible = await test.call(ADMIN, 'post', '/defenses', {
      assignmentId: complete.id,
      roomId: 'sal-c101',
      startsAt: '2027-06-15T09:00:00Z',
      endsAt: '2027-06-15T10:00:00Z',
      jury: baseJury,
    });
    expect(notEligible.status).toBe(409);
    expect(notEligible.body.code).toBe('PFE_IRIS_NOT_ELIGIBLE');
  });

  it('programme, détecte les conflits (salle/jury/indispo), gère portée et cycle complet jusqu’à archivage', async () => {
    const a1 = await seedAssignment(STUDENT.id, TEACHER.id, true);
    const a2 = await seedAssignment(STUDENT_TWO.id, TEACHER.id, true);
    await makeEligible(HEAD.id, COLLEAGUE.id, TEACHER.id, OUTSIDER.id);

    // Salle inexistante dans core-data : 422.
    expect(
      (
        await test.call(ADMIN, 'post', '/defenses', {
          assignmentId: a1.id,
          roomId: 'sal-inconnue',
          startsAt: '2027-06-15T09:00:00Z',
          endsAt: '2027-06-15T10:00:00Z',
          jury: baseJury,
        })
      ).status,
    ).toBe(422);

    // Indisponibilité bloquante.
    await test.prisma.teacherUnavailability.create({
      data: {
        teacherId: COLLEAGUE.id,
        startsAt: new Date('2027-06-15T08:30:00Z'),
        endsAt: new Date('2027-06-15T09:30:00Z'),
        reason: 'Cours',
      },
    });
    const unav = await test.call(ADMIN, 'post', '/defenses', {
      assignmentId: a1.id,
      roomId: 'sal-c101',
      startsAt: '2027-06-15T09:00:00Z',
      endsAt: '2027-06-15T10:00:00Z',
      jury: baseJury,
    });
    expect(unav.status).toBe(409);
    expect(unav.body.code).toBe('PFE_IRIS_SCHEDULE_CONFLICT');

    // Programmation valide sur un créneau libre.
    const scheduled = await test.call(ADMIN, 'post', '/defenses', {
      assignmentId: a1.id,
      roomId: 'sal-c101',
      startsAt: '2027-06-15T10:00:00Z',
      endsAt: '2027-06-15T11:00:00Z',
      jury: baseJury,
    });
    expect(scheduled.status).toBe(201);
    const id = scheduled.body.id as string;

    // Conflit horaire (salle + jury) détecté pour a2 sur créneau chevauchant.
    const conflict = await test.call(ADMIN, 'post', '/defenses/checks', {
      assignmentId: a2.id,
      roomId: 'sal-c101',
      startsAt: '2027-06-15T10:30:00Z',
      endsAt: '2027-06-15T11:30:00Z',
      jury: baseJury,
    });
    expect(conflict.body.ok).toBe(false);
    expect(conflict.body.conflicts.map((c: { kind: string }) => c.kind)).toContain('room');
    expect(conflict.body.conflicts.map((c: { kind: string }) => c.kind)).toContain('jury');

    // Portée de lecture (US-36).
    expect((await test.call(STUDENT, 'get', `/defenses/${id}`)).status).toBe(200);
    expect((await test.call(HEAD, 'get', `/defenses/${id}`)).status).toBe(200);
    expect((await test.call(OUTSIDER, 'get', `/defenses/${id}`)).status).toBe(404);
    expect((await test.call(OUTSIDER, 'get', '/defenses')).body.data).toHaveLength(0);

    // Modification (PUT) autorisée depuis scheduled.
    const updated = await test.call(ADMIN, 'put', `/defenses/${id}`, {
      assignmentId: a1.id,
      roomId: 'sal-c101',
      startsAt: '2027-06-15T13:00:00Z',
      endsAt: '2027-06-15T14:00:00Z',
      jury: baseJury,
    });
    expect(updated.status).toBe(200);

    // Passage à held : annulation et modification ensuite refusées (409).
    const held = await test.call(ADMIN, 'post', `/defenses/${id}/completion`);
    expect(held.status).toBe(200);
    expect(held.body.status).toBe('held');
    expect(
      (await test.call(ADMIN, 'post', `/defenses/${id}/cancellation`, { reason: 'Trop tard.' }))
        .status,
    ).toBe(409);

    // Archivage refusé tant que le rapport n'est pas déposé (409).
    expect((await test.call(ADMIN, 'post', `/defenses/${id}/archive`)).status).toBe(409);

    // Simulation report_submitted puis archivage réussi.
    await test.prisma.defense.update({ where: { id }, data: { status: 'report_submitted' } });
    const archived = await test.call(ADMIN, 'post', `/defenses/${id}/archive`);
    expect(archived.status).toBe(200);
    expect(archived.body.archivedAt).toBeTruthy();

    // Double archivage refusé (409).
    expect((await test.call(ADMIN, 'post', `/defenses/${id}/archive`)).status).toBe(409);
  });

  it('annule une soutenance programmée et permet de la reprogrammer', async () => {
    const a1 = await seedAssignment(STUDENT.id, TEACHER.id, true);
    await makeEligible(HEAD.id, COLLEAGUE.id, TEACHER.id);

    const first = await test.call(ADMIN, 'post', '/defenses', {
      assignmentId: a1.id,
      roomId: 'sal-c101',
      startsAt: '2027-06-16T09:00:00Z',
      endsAt: '2027-06-16T10:00:00Z',
      jury: baseJury,
    });
    expect(first.status).toBe(201);

    const cancelled = await test.call(ADMIN, 'post', `/defenses/${first.body.id}/cancellation`, {
      reason: 'Indisponibilité imprévue.',
    });
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.status).toBe('cancelled');

    const rescheduled = await test.call(ADMIN, 'post', '/defenses', {
      assignmentId: a1.id,
      roomId: 'sal-c101',
      startsAt: '2027-06-16T09:00:00Z',
      endsAt: '2027-06-16T10:00:00Z',
      jury: baseJury,
    });
    expect(rescheduled.status).toBe(201);
  });
});
