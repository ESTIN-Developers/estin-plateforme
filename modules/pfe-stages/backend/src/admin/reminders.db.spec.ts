import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { student } from '../testing/application-seeds.js';
import { createTemporaryStorage, seedAssignment, uploadPdf } from '../testing/pfe-files.js';
import {
  ADMIN,
  COLLEAGUE,
  TEACHER,
  createTestApp,
  resetTestApp,
  type TestApp,
} from '../testing/test-app.js';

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
beforeEach(() => resetTestApp(test));

const [FIRST, SECOND, THIRD, COMPLETE] = [student(1), student(2), student(3), student(4)];

const send = (body?: object) => test.call(ADMIN, 'post', '/reminders', body);
const run = (files: number, sent: number, skipped = 0) => ({ files, sent, skipped });
const after = (hours: number, minutes = 0) =>
  new Date(Date.parse('2026-12-06T10:00:00Z') + (hours * 60 + minutes) * 60 * 1000);

async function upload(id: string, type: string, person: typeof FIRST) {
  const response = await uploadPdf(test, person, `/files/${id}/documents/${type}`);
  expect(response.status).toBe(201);
}

/**
 * Le premier dossier n'a rien, le deuxième son mémoire, le troisième l'autorisation et le mémoire,
 * le quatrième est complet.
 */
async function seed() {
  const first = await seedAssignment(test, { student: FIRST });
  const second = await seedAssignment(test, { student: SECOND });
  const third = await seedAssignment(test, { student: THIRD, supervisor: COLLEAGUE });
  const complete = await seedAssignment(test, { student: COMPLETE, supervisor: COLLEAGUE });
  await upload(second, 'thesis', SECOND);
  await upload(third, 'authorization', COLLEAGUE);
  await upload(third, 'thesis', THIRD);
  await upload(complete, 'authorization', COLLEAGUE);
  await upload(complete, 'thesis', COMPLETE);
  await upload(complete, 'plagiarism_report', COMPLETE);
  await test.prisma.notification.deleteMany();
  return { first, second, third, complete };
}

const reminders = () =>
  test.prisma.reminder.findMany({ orderBy: [{ recipientId: 'asc' }, { assignmentId: 'asc' }] });

describe('relances', () => {
  it('relance chacun pour ses pièces, sur tous les dossiers incomplets de l’année', async () => {
    const { first, second, third } = await seed();
    await seedAssignment(test, { student: student(5), academicYear: '2025-2026' });
    const events = await test.prisma.auditEvent.count();

    const response = await send();
    expect(response.status).toBe(200);
    expect(response.body).toEqual(run(3, 5));

    const sent = await reminders();
    expect(sent.map((r) => [r.recipientId, r.assignmentId, r.documents])).toEqual(
      expect.arrayContaining([
        [FIRST.id, first, ['thesis', 'plagiarism_report']],
        [SECOND.id, second, ['plagiarism_report']],
        [THIRD.id, third, ['plagiarism_report']],
        [TEACHER.id, first, ['authorization']],
        [TEACHER.id, second, ['authorization']],
      ]),
    );
    expect(sent).toHaveLength(5);
    expect(sent[0]).toMatchObject({ sentBy: ADMIN.id, sentAt: after(0) });

    const notifications = await test.prisma.notification.findMany();
    expect(notifications).toHaveLength(5);
    expect(notifications.find((n) => n.recipientId === FIRST.id)).toMatchObject({
      type: 'documents_expected',
      link: `/dossiers/${first}`,
      params: {
        assignmentId: first,
        studentId: FIRST.id,
        documents: 'thesis,plagiarism_report',
        title: 'Plateforme de gestion des PFE',
      },
    });
    // Un rappel n'est pas une décision.
    expect(await test.prisma.auditEvent.count()).toBe(events);
  });

  it('laisse en paix pendant 24 heures une personne relancée pour un dossier', async () => {
    await seed();
    await send();
    for (const now of [after(0, 5), after(23, 59)]) {
      test.clock.current = now;
      expect((await send()).body).toEqual(run(3, 0, 5));
    }
    expect(await test.prisma.notification.count()).toBe(5);
    test.clock.current = after(24);
    expect((await send()).body).toEqual(run(3, 5));
    expect(await reminders()).toHaveLength(10);
  });

  it('compte le délai par personne et par dossier', async () => {
    const { first, third } = await seed();
    await test.prisma.reminder.createMany({
      data: [
        {
          assignmentId: first,
          recipientId: FIRST.id,
          documents: ['thesis'],
          sentBy: ADMIN.id,
          sentAt: after(-2),
        },
        // L'encadrant du premier dossier, pour un autre dossier que les siens.
        {
          assignmentId: third,
          recipientId: TEACHER.id,
          documents: ['authorization'],
          sentBy: ADMIN.id,
          sentAt: after(-2),
        },
      ],
    });
    expect((await send()).body).toEqual(run(3, 4, 1));
  });

  it('ne concerne que les dossiers choisis ; un dossier complet n’est pas compté', async () => {
    const { third, complete } = await seed();
    expect((await send({ fileIds: [third, complete] })).body).toEqual(run(1, 1));
    expect((await reminders()).map((r) => r.recipientId)).toEqual([THIRD.id]);
    expect((await send({ fileIds: [complete] })).body).toEqual(run(0, 0));
  });

  it('répond 404 et n’envoie rien pour un dossier inconnu, annulé ou d’une autre année', async () => {
    const { first, second } = await seed();
    await test.prisma.assignment.update({
      where: { id: second },
      data: { status: 'cancelled', cancelledBy: ADMIN.id, cancelledAt: after(0) },
    });
    const past = await seedAssignment(test, { student: student(5), academicYear: '2025-2026' });
    for (const id of ['00000000-0000-4000-8000-000000000000', second, past]) {
      expect((await send({ fileIds: [first, id] })).status).toBe(404);
    }
    expect(await reminders()).toEqual([]);
    expect(await test.prisma.notification.count()).toBe(0);
  });

  it('des envois simultanés ne relancent pas deux fois', async () => {
    await seed();
    const responses = await Promise.all(Array.from({ length: 4 }, () => send()));
    const total = (field: 'sent' | 'skipped') =>
      responses.reduce((sum, response) => sum + response.body[field], 0);
    expect([total('sent'), total('skipped')]).toEqual([5, 15]);
    expect(await reminders()).toHaveLength(5);
  });
});
