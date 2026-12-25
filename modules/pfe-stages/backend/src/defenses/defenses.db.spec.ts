import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DOCUMENT_TYPES, type DocumentType } from '../documents/pfe-file.js';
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
import type { Examiner } from './defense-rules.js';

const PRESIDENT: TestPerson = { id: 'ens-0001', roles: ['teacher'] };
const MEMBER: TestPerson = { id: 'ens-0002', roles: ['teacher'] };
const OTHER_STUDENT: TestPerson = { id: 'etu-0002', roles: ['student'] };
const THIS_YEAR = '2026-2027';
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

/** Heure d'Alger (UTC+1) d'un jour de juin 2027, comme l'API la rend. */
const at = (time: string, day = 20) => new Date(`2027-06-${day}T${time}:00+01:00`).toISOString();
const teacher = (n: number) => `ens-${String(n).padStart(4, '0')}`;
const student = (n: number) => `etu-${String(n).padStart(4, '0')}`;

const jury = (president = PRESIDENT.id, member = MEMBER.id): Examiner[] => [
  { teacherId: president, role: 'president' },
  { teacherId: member, role: 'member' },
];

let test: TestApp;
beforeAll(async () => {
  test = await createTestApp();
});
afterAll(() => test.app.close());
beforeEach(async () => {
  await resetTestApp(test);
  for (let i = 1; i <= 12; i++) {
    test.reference.addTeacher({ id: teacher(i) });
    test.reference.addStudent({ id: student(i) });
  }
  test.reference.addTeacher({ id: 'ens-0001', firstName: 'Amine', lastName: 'Cherif' });
  test.reference.addStudent({ id: STUDENT.id });
  test.reference.addRoom({ id: 'sal-amphi-a', label: 'Amphithéâtre A' });
  test.reference.addRoom({ id: 'sal-b101' });
});

interface FileOptions {
  studentId?: string;
  supervisorId?: string;
  missing?: DocumentType[];
  academicYear?: string;
}

/** Un dossier : sujet validé, affectation active et ses pièces. Renvoie l'affectation. */
async function file({
  studentId = STUDENT.id,
  supervisorId = TEACHER.id,
  missing = [],
  academicYear = THIS_YEAR,
}: FileOptions = {}): Promise<string> {
  const subject = await test.prisma.subject.create({
    data: {
      title: `Sujet de ${studentId}`,
      description: 'Une description assez longue pour un sujet de PFE.',
      academicYear,
      supervisorId,
      status: 'approved',
    },
  });
  const assignment = await test.prisma.assignment.create({
    data: { studentId, subjectId: subject.id, assignedBy: ADMIN.id },
  });
  await test.prisma.documentVersion.createMany({
    data: DOCUMENT_TYPES.filter((type) => !missing.includes(type)).map((type) => ({
      assignmentId: assignment.id,
      type,
      version: 1,
      storageKey: randomUUID(),
      fileName: `${type}.pdf`,
      size: 1024,
      sha256: 'a'.repeat(64),
      uploadedBy: studentId,
    })),
  });
  return assignment.id;
}

async function slot(from = at('09:00'), to = at('10:30'), roomId = 'sal-amphi-a'): Promise<string> {
  const created = await test.prisma.defenseSlot.create({
    data: { roomId, startsAt: from, endsAt: to, createdBy: ADMIN.id },
  });
  return created.id;
}

const schedule = (assignmentId: string, slotId: string, examiners = jury()) =>
  test.call(ADMIN, 'post', '/defenses', { assignmentId, slotId, examiners });

/** Programme et vérifie que la demande a été acceptée. */
async function scheduled(assignmentId: string, slotId: string, examiners = jury()) {
  const response = await schedule(assignmentId, slotId, examiners);
  expect(response.body).toMatchObject({ status: 'scheduled' });
  return response.body.id as string;
}

const reschedule = (id: string, slotId: string, examiners = jury()) =>
  test.call(ADMIN, 'put', `/defenses/${id}`, { slotId, examiners });
const unschedule = (id: string) => test.call(ADMIN, 'delete', `/defenses/${id}`);
const hold = (id: string, person: TestPerson = ADMIN) =>
  test.call(person, 'post', `/defenses/${id}/holding`);
const archive = (id: string) => test.call(ADMIN, 'post', `/defenses/${id}/archiving`);

const notificationsAfter = async (act: () => Promise<unknown>) => {
  await test.prisma.notification.deleteMany();
  await act();
  return test.prisma.notification.findMany({ orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
};
const actions = async () =>
  (await test.prisma.auditEvent.findMany({ orderBy: { createdAt: 'asc' } })).map((e) => e.action);

describe('programmation', () => {
  it('programme un dossier complet, journalise et convoque chacun une fois', async () => {
    const assignmentId = await file();
    const slotId = await slot();
    const response = await schedule(assignmentId, slotId, [...jury()].reverse());
    expect(response.status).toBe(201);
    const { id } = response.body;
    expect(response.body).toEqual({
      id,
      assignmentId,
      studentId: STUDENT.id,
      supervisorId: TEACHER.id,
      subjectId: expect.any(String),
      subjectTitle: `Sujet de ${STUDENT.id}`,
      academicYear: THIS_YEAR,
      status: 'scheduled',
      slot: {
        id: slotId,
        roomId: 'sal-amphi-a',
        startsAt: at('09:00'),
        endsAt: at('10:30'),
        defenseId: id,
      },
      examiners: jury(),
      scheduledBy: ADMIN.id,
      heldAt: null,
      archivedAt: null,
      report: null,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });

    expect(await test.prisma.auditEvent.findMany()).toMatchObject([
      {
        actorId: ADMIN.id,
        action: 'defense_scheduled',
        entityType: 'defense',
        entityId: id,
        details: {
          assignmentId,
          studentId: STUDENT.id,
          startsAt: at('09:00'),
          roomId: 'sal-amphi-a',
          jury: `${PRESIDENT.id},${MEMBER.id},${TEACHER.id}`,
        },
      },
    ]);
    const sent = await test.prisma.notification.findMany();
    expect(sent.map((n) => n.recipientId).sort()).toEqual(
      [STUDENT.id, TEACHER.id, PRESIDENT.id, MEMBER.id].sort(),
    );
    expect(sent.find((n) => n.recipientId === TEACHER.id)).toMatchObject({
      type: 'defense_scheduled',
      params: { defenseId: id, roomId: 'sal-amphi-a', role: 'supervisor' },
      link: `/soutenances/${id}`,
    });
  });

  it.each<[DocumentType[], string]>([
    [['plagiarism_report'], 'le rapport de plagiat'],
    [['authorization', 'thesis'], "l'autorisation de soutenance, le mémoire"],
  ])('refuse un dossier auquel manque %s', async (missing, labels) => {
    const response = await schedule(await file({ missing }), await slot());
    expect(response.status).toBe(409);
    expect(response.body).toMatchObject({
      code: 'PFE_STAGES_FILE_INCOMPLETE',
      detail: { missing },
    });
    expect(response.body.message).toContain(labels);
    expect(await test.prisma.defense.count()).toBe(0);
    expect(await test.prisma.notification.count()).toBe(0);
  });

  it('un dossier annulé, un dossier ou une plage inconnus répondent 404', async () => {
    const slotId = await slot();
    const cancelled = await file();
    await test.prisma.assignment.update({
      where: { id: cancelled },
      data: { status: 'cancelled', cancelledBy: ADMIN.id, cancelledAt: test.clock.current },
    });
    const complete = await file();
    for (const [assignmentId, target] of [
      [cancelled, slotId],
      [UNKNOWN_ID, slotId],
      ['abc', slotId],
      [complete, UNKNOWN_ID],
      [complete, 'abc'],
    ] as const) {
      expect((await schedule(assignmentId, target)).status).toBe(404);
    }
  });

  it('refuse une plage qui commence à l’instant', async () => {
    const slotId = await slot(test.clock.current.toISOString(), '2026-12-06T11:00:00Z');
    const response = await schedule(await file(), slotId);
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('PFE_STAGES_SLOT_STARTED');
  });

  it('un dossier n’a qu’une soutenance', async () => {
    const assignmentId = await file();
    await scheduled(assignmentId, await slot());
    const response = await schedule(assignmentId, await slot(at('14:00'), at('15:00')));
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('PFE_STAGES_DEFENSE_EXISTS');
  });

  it.each<[string, Examiner[], string]>([
    ['l’encadrant', jury(PRESIDENT.id, TEACHER.id), 'SUPERVISOR_MEMBER_BY_RIGHT'],
    ['un enseignant inconnu', jury(PRESIDENT.id, 'ens-0999'), 'NOT_ACTIVE_TEACHER'],
    ['un enseignant inactif', jury(PRESIDENT.id, 'ens-0050'), 'NOT_ACTIVE_TEACHER'],
  ])('refuse %s comme examinateur', async (_name, examiners, rule) => {
    test.reference.addTeacher({ id: 'ens-0050', active: false });
    const response = await schedule(await file(), await slot(), examiners);
    expect(response.status).toBe(422);
    expect(response.body.detail.fields).toMatchObject([{ path: 'examiners', rule }]);
    expect(await test.prisma.defense.count()).toBe(0);
  });

  it('une panne du référentiel est une erreur', async () => {
    const assignmentId = await file();
    const slotId = await slot();
    test.reference.down = true;
    expect((await schedule(assignmentId, slotId)).status).toBe(503);
  });
});

describe('conflits', () => {
  it('un enseignant déjà au jury du 20 juin 9 h ne peut pas rejoindre un jury qui chevauche', async () => {
    const first = await scheduled(await file(), await slot());
    const second = await file({ studentId: 'etu-0002', supervisorId: COLLEAGUE.id });
    const response = await schedule(
      second,
      await slot(at('10:00'), at('11:30'), 'sal-b101'),
      jury(PRESIDENT.id, 'ens-0003'),
    );
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('PFE_STAGES_DEFENSE_CONFLICT');
    expect(response.body.message).toContain(
      'Dr Amine Cherif est déjà attendu à une autre soutenance le 20/06/2027 de 09:00 à 10:30, salle Amphithéâtre A.',
    );
    expect(response.body.detail.conflicts).toEqual([
      {
        kind: 'jury',
        personId: PRESIDENT.id,
        role: 'president',
        defenseId: first,
        roomId: 'sal-amphi-a',
        startsAt: at('09:00'),
        endsAt: at('10:30'),
      },
    ]);
    expect(await test.prisma.defense.count()).toBe(1);
  });

  it('rend d’un coup la salle prise et chaque personne attendue', async () => {
    const slotId = await slot();
    await scheduled(await file(), slotId);
    const second = await file({ studentId: 'etu-0002' });
    const response = await schedule(second, slotId, jury(PRESIDENT.id, 'ens-0003'));
    expect(response.status).toBe(409);
    expect(response.body.message).toContain('La salle Amphithéâtre A est déjà occupée');
    expect(response.body.detail.conflicts.map((c: { kind: string }) => c.kind)).toEqual([
      'room',
      'jury',
      'supervisor',
    ]);
  });

  /** Lance les programmations en même temps et exige une seule réussite. */
  async function onlyOneWins(requests: Promise<{ status: number; body: { code?: string } }>[]) {
    const responses = await Promise.all(requests);
    expect(responses.filter((r) => r.status === 201)).toHaveLength(1);
    return responses.filter((r) => r.status !== 201).map((r) => r.body.code);
  }

  it('programmations simultanées du même enseignant : une seule passe', async () => {
    // Plusieurs tours : sans verrou la fenêtre est courte, un tour pourrait passer par chance.
    for (let round = 0; round < 3; round++) {
      const requests = [];
      for (let i = 0; i < 4; i++) {
        const assignmentId = await file({
          studentId: student(round * 4 + i + 1),
          supervisorId: teacher(i + 3),
        });
        const roomId = `sal-r${i}`;
        const slotId = await slot(at(`09:0${i}`, 21 + round), at('10:30', 21 + round), roomId);
        requests.push({ assignmentId, slotId, examiner: teacher(i + 7) });
      }
      const refusals = await onlyOneWins(
        requests.map((r) => schedule(r.assignmentId, r.slotId, jury(PRESIDENT.id, r.examiner))),
      );
      expect(refusals).toEqual(Array(3).fill('PFE_STAGES_DEFENSE_CONFLICT'));
    }
  });

  it('programmations simultanées de la même plage : une seule passe', async () => {
    const slotId = await slot();
    const requests = [];
    for (let i = 1; i <= 4; i++) {
      requests.push({
        assignmentId: await file({ studentId: student(i), supervisorId: teacher(i) }),
        examiners: jury(teacher(i + 4), teacher(i + 8)),
      });
    }
    const refusals = await onlyOneWins(
      requests.map((r) => schedule(r.assignmentId, slotId, r.examiners)),
    );
    expect(refusals).toEqual(Array(3).fill('PFE_STAGES_DEFENSE_CONFLICT'));
  });

  it('programmations simultanées du même dossier : une seule passe', async () => {
    const assignmentId = await file();
    const slots = [];
    for (let day = 21; day < 25; day++) slots.push(await slot(at('09:00', day), at('10:00', day)));
    const refusals = await onlyOneWins(slots.map((slotId) => schedule(assignmentId, slotId)));
    expect(refusals).toEqual(Array(3).fill('PFE_STAGES_DEFENSE_EXISTS'));
  });
});

describe('consultation', () => {
  let first: string;
  let second: string;
  let lastYear: string;
  beforeEach(async () => {
    first = await scheduled(await file(), await slot(at('14:00'), at('15:00')));
    second = await scheduled(
      await file({ studentId: OTHER_STUDENT.id, supervisorId: COLLEAGUE.id }),
      await slot(at('09:00'), at('10:00')),
      jury('ens-0003', MEMBER.id),
    );
    lastYear = await scheduled(
      await file({ studentId: 'etu-0003', academicYear: '2025-2026' }),
      await slot(at('16:00'), at('17:00')),
    );
  });

  const list = async (person: TestPerson, query = '') => {
    const response = await test.call(person, 'get', `/defenses${query}`);
    expect(response.status).toBe(200);
    return response.body.items.map((item: { id: string }) => item.id);
  };

  it.each<[string, TestPerson, () => string[]]>([
    ['la scolarité : toutes celles de l’année, par début', ADMIN, () => [second, first]],
    ['un étudiant : la sienne', STUDENT, () => [first]],
    ['un étudiant sans soutenance', { id: 'etu-0009', roles: ['student'] }, () => []],
    ['un encadrant', COLLEAGUE, () => [second]],
    ['un président', PRESIDENT, () => [first]],
    ['un examinateur des deux', MEMBER, () => [second, first]],
    ['un enseignant étranger', { id: 'ens-0009', roles: ['teacher'] }, () => []],
  ])('liste pour %s', async (_name, person, expected) => {
    expect(await list(person)).toEqual(expected());
  });

  it('filtre par statut et refuse un statut inconnu', async () => {
    expect(await list(ADMIN, '?status=scheduled')).toHaveLength(2);
    expect(await list(ADMIN, '?status=archived')).toEqual([]);
    expect((await test.call(ADMIN, 'get', '/defenses?status=perdu')).status).toBe(422);
  });

  it('une soutenance se lit par ses participants et la scolarité, sinon elle n’existe pas', async () => {
    const read = async (person: TestPerson, id = first) =>
      (await test.call(person, 'get', `/defenses/${id}`)).status;
    for (const person of [ADMIN, STUDENT, TEACHER, PRESIDENT, MEMBER]) {
      expect(await read(person), person.id).toBe(200);
    }
    expect(await read(OTHER_STUDENT)).toBe(404);
    expect(await read(COLLEAGUE)).toBe(404);
    expect(await read(ADMIN, UNKNOWN_ID)).toBe(404);
    expect(await read(ADMIN, 'abc')).toBe(404);
    expect(await read(ADMIN, lastYear)).toBe(200);
  });

  it('donne la dernière version du rapport', async () => {
    for (const version of [1, 2]) {
      await test.prisma.defenseReportVersion.create({
        data: {
          defenseId: first,
          version,
          storageKey: randomUUID(),
          fileName: `pv-${version}.pdf`,
          size: 10,
          sha256: 'b'.repeat(64),
          uploadedBy: PRESIDENT.id,
        },
      });
    }
    const response = await test.call(STUDENT, 'get', `/defenses/${first}`);
    expect(response.body.report).toMatchObject({ version: 2, fileName: 'pv-2.pdf' });
    expect(response.body.report).not.toHaveProperty('storageKey');
  });
});

describe('reprogrammation', () => {
  let id: string;
  let original: string;
  beforeEach(async () => {
    original = await slot();
    id = await scheduled(await file(), original);
  });

  it('garder plage et jury ne prévient personne', async () => {
    test.clock.current = new Date('2026-12-07T10:00:00Z');
    const sent = await notificationsAfter(async () => {
      const response = await reschedule(id, original, [...jury()].reverse());
      expect(response.status).toBe(200);
      expect(response.body.updatedAt).toBe(test.clock.current.toISOString());
    });
    expect(sent).toEqual([]);
    expect(await actions()).toEqual(['defense_scheduled']);
  });

  it('déplacer libère l’ancienne plage et la rappelle à tous', async () => {
    const moved = await slot(at('14:00'), at('15:00'), 'sal-b101');
    const sent = await notificationsAfter(async () => {
      const response = await reschedule(id, moved);
      expect(response.body.slot).toMatchObject({ id: moved, roomId: 'sal-b101' });
    });
    expect(sent).toHaveLength(4);
    for (const notification of sent) {
      expect(notification).toMatchObject({
        type: 'defense_rescheduled',
        params: {
          roomId: 'sal-b101',
          previousStartsAt: at('09:00'),
          previousRoomId: 'sal-amphi-a',
        },
      });
    }
    expect(await actions()).toEqual(['defense_scheduled', 'defense_rescheduled']);
    const free = await test.call(ADMIN, 'get', '/defense-slots?free=true');
    expect(free.body.items.map((s: { id: string }) => s.id)).toEqual([original]);
  });

  it('changer un membre convoque le nouveau et libère l’ancien', async () => {
    const sent = await notificationsAfter(() =>
      reschedule(id, original, jury(PRESIDENT.id, 'ens-0003')),
    );
    expect(Object.fromEntries(sent.map((n) => [n.recipientId, n.type]))).toEqual({
      [STUDENT.id]: 'defense_rescheduled',
      [TEACHER.id]: 'defense_rescheduled',
      [PRESIDENT.id]: 'defense_rescheduled',
      'ens-0003': 'defense_scheduled',
      [MEMBER.id]: 'defense_unscheduled',
    });
  });

  it('refait la vérification des conflits et ne change rien en cas de refus', async () => {
    await scheduled(
      await file({ studentId: OTHER_STUDENT.id, supervisorId: COLLEAGUE.id }),
      await slot(at('10:00'), at('11:00'), 'sal-b101'),
      jury('ens-0003', 'ens-0004'),
    );
    const sent = await notificationsAfter(async () => {
      const response = await reschedule(id, original, jury(PRESIDENT.id, 'ens-0004'));
      expect(response.status).toBe(409);
      expect(response.body.detail.conflicts).toMatchObject([{ personId: 'ens-0004' }]);
    });
    expect(sent).toEqual([]);
    const read = await test.call(ADMIN, 'get', `/defenses/${id}`);
    expect(read.body.examiners).toEqual(jury());
  });

  it('une plage déjà commencée permet de corriger le jury, pas d’y déplacer', async () => {
    const started = await slot(at('07:00'), at('08:00'));
    test.clock.current = new Date(at('09:30'));
    expect((await reschedule(id, original, jury(PRESIDENT.id, 'ens-0003'))).status).toBe(200);
    const response = await reschedule(id, started);
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('PFE_STAGES_SLOT_STARTED');
  });

  it('deux reprogrammations simultanées du même enseignant : une seule passe', async () => {
    const other = await scheduled(
      await file({ studentId: OTHER_STUDENT.id, supervisorId: COLLEAGUE.id }),
      await slot(at('14:00'), at('15:00')),
      jury('ens-0003', 'ens-0004'),
    );
    const responses = await Promise.all([
      reschedule(id, await slot(at('09:00', 22), at('10:00', 22)), jury('ens-0007', 'ens-0005')),
      reschedule(
        other,
        await slot(at('09:30', 22), at('10:30', 22), 'sal-b101'),
        jury('ens-0007', 'ens-0006'),
      ),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it('une soutenance ou une plage inconnues répondent 404', async () => {
    expect((await reschedule(UNKNOWN_ID, original)).status).toBe(404);
    expect((await reschedule(id, UNKNOWN_ID)).status).toBe(404);
  });
});

describe('annulation', () => {
  it('libère la plage et le dossier, et prévient chacun', async () => {
    const assignmentId = await file();
    const slotId = await slot();
    const id = await scheduled(assignmentId, slotId);
    const sent = await notificationsAfter(async () => {
      expect((await unschedule(id)).status).toBe(204);
    });
    expect(sent).toHaveLength(4);
    expect(sent[0]).toMatchObject({
      type: 'defense_unscheduled',
      params: { startsAt: at('09:00'), roomId: 'sal-amphi-a' },
      link: '/soutenances',
    });
    expect(await test.prisma.defenseExaminer.count()).toBe(0);
    expect(await actions()).toEqual(['defense_scheduled', 'defense_unscheduled']);
    await scheduled(assignmentId, slotId);
  });

  it('une soutenance inconnue répond 404', async () => {
    expect((await unschedule(UNKNOWN_ID)).status).toBe(404);
  });
});

describe('tenue et archivage', () => {
  let id: string;
  let slotId: string;
  beforeEach(async () => {
    slotId = await slot();
    id = await scheduled(await file(), slotId);
    test.clock.current = new Date(at('09:00'));
  });

  const setStatus = (status: 'report_submitted') =>
    test.prisma.defense.update({
      where: { id },
      data: { status, heldAt: test.clock.current },
    });

  it.each([
    ['le président du jury', PRESIDENT],
    ['la scolarité', ADMIN],
  ])('%s constate la tenue dès le début de la plage', async (_name, person) => {
    const sent = await notificationsAfter(async () => {
      const response = await hold(id, person);
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ status: 'held', heldAt: at('09:00') });
    });
    expect(sent).toEqual([]);
    expect(await actions()).toEqual(['defense_scheduled', 'defense_held']);
  });

  it.each<[string, TestPerson, number]>([
    ['l’autre examinateur', MEMBER, 403],
    ['l’encadrant', TEACHER, 403],
    ['un enseignant étranger', COLLEAGUE, 404],
  ])('refuse %s', async (_name, person, status) => {
    expect((await hold(id, person)).status).toBe(status);
    expect(await actions()).toEqual(['defense_scheduled']);
  });

  it('pas avant le début de la plage', async () => {
    test.clock.current = new Date(at('08:59'));
    const response = await hold(id, PRESIDENT);
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('PFE_STAGES_DEFENSE_NOT_STARTED');
  });

  it('une soutenance tenue ne se tient plus, ne se déplace plus et ne s’annule plus', async () => {
    await hold(id);
    for (const response of [await hold(id), await reschedule(id, slotId), await unschedule(id)]) {
      expect(response.status).toBe(409);
      expect(response.body.code).toBe('PFE_STAGES_DEFENSE_STATUS_INVALID');
    }
  });

  it('archive une fois le rapport déposé, une seule fois', async () => {
    await setStatus('report_submitted');
    const sent = await notificationsAfter(async () => {
      const response = await archive(id);
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ status: 'archived', archivedAt: at('09:00') });
    });
    expect(sent).toEqual([]);
    expect((await archive(id)).status).toBe(409);
    expect((await hold(id)).status).toBe(409);
    expect((await unschedule(id)).status).toBe(409);
    expect(await actions()).toEqual(['defense_scheduled', 'defense_archived']);
  });

  it('refuse d’archiver sans rapport', async () => {
    expect((await archive(id)).status).toBe(409);
    await hold(id);
    expect((await archive(id)).status).toBe(409);
    expect((await archive(UNKNOWN_ID)).status).toBe(404);
  });
});

describe('proposition', () => {
  let complete: string[];
  let incomplete: string;
  let slots: string[];
  beforeEach(async () => {
    complete = [
      await file({ studentId: 'etu-0001', supervisorId: 'ens-0001' }),
      await file({ studentId: 'etu-0002', supervisorId: 'ens-0002' }),
      await file({ studentId: 'etu-0003', supervisorId: 'ens-0001' }),
    ];
    incomplete = await file({ studentId: 'etu-0004', missing: ['plagiarism_report'] });
    slots = [
      await slot(at('09:00'), at('10:30')),
      await slot(at('09:00'), at('10:30'), 'sal-b101'),
      await slot(at('10:30'), at('12:00')),
      await slot(at('12:00'), at('13:30'), 'sal-b101'),
    ];
  });

  interface Line {
    assignmentId: string;
    slot: { id: string };
    examiners: Examiner[];
  }
  const propose = (body?: object) => test.call(ADMIN, 'post', '/defenses/proposal', body);
  const placed = (body: { proposals: Line[] }) => body.proposals.map((line) => line.assignmentId);

  it('place les dossiers complets sans rien écrire, chaque ligne étant programmable', async () => {
    const response = await propose();
    expect(response.status).toBe(200);
    expect(placed(response.body)).toEqual(complete);
    expect(response.body.unplaced).toEqual([]);
    expect(await test.prisma.defense.count()).toBe(0);
    expect(await test.prisma.auditEvent.count()).toBe(0);
    expect(await test.prisma.notification.count()).toBe(0);

    for (const line of response.body.proposals as Line[]) {
      await scheduled(line.assignmentId, line.slot.id, line.examiners);
    }
    expect((await propose()).body.proposals).toEqual([]);
  });

  it('tient compte des soutenances déjà programmées', async () => {
    await scheduled(complete[0] ?? '', slots[0] ?? '', jury('ens-0005', 'ens-0006'));
    const response = await propose({ teacherIds: ['ens-0005', 'ens-0006', 'ens-0007'] });
    expect(placed(response.body)).toEqual(complete.slice(1));
    for (const line of response.body.proposals as Line[]) {
      await scheduled(line.assignmentId, line.slot.id, line.examiners);
    }
  });

  it('dit pourquoi un dossier demandé n’est pas placé', async () => {
    await scheduled(complete[0] ?? '', slots[0] ?? '', jury('ens-0005', 'ens-0006'));
    const response = await propose({ assignmentIds: [complete[0], incomplete] });
    expect(response.body.proposals).toEqual([]);
    expect(response.body.unplaced).toMatchObject([
      { assignmentId: complete[0], reason: 'defense_exists' },
      { assignmentId: incomplete, reason: 'file_incomplete' },
    ]);
  });

  it('se limite aux plages et aux enseignants demandés', async () => {
    const response = await propose({ slotIds: [slots[2]], teacherIds: ['ens-0011', 'ens-0012'] });
    expect(response.body.proposals).toMatchObject([
      { slot: { id: slots[2] }, examiners: jury('ens-0011', 'ens-0012') },
    ]);
    expect(response.body.unplaced).toMatchObject([{ reason: 'no_slot' }, { reason: 'no_slot' }]);
  });

  it('refuse un enseignant inactif', async () => {
    test.reference.addTeacher({ id: 'ens-0050', active: false });
    const response = await propose({ teacherIds: ['ens-0050'] });
    expect(response.status).toBe(422);
    expect(response.body.detail.fields).toMatchObject([{ rule: 'NOT_ACTIVE_TEACHER' }]);
  });

  it('un dossier d’une autre année ou une plage inconnue répondent 404', async () => {
    const old = await file({ studentId: 'etu-0009', academicYear: '2025-2026' });
    expect((await propose({ assignmentIds: [old] })).status).toBe(404);
    expect((await propose({ slotIds: [UNKNOWN_ID] })).status).toBe(404);
  });

  it.each<[string, object, string, string]>([
    ['une liste vide', { slotIds: [] }, 'slotIds', 'MIN_LENGTH'],
    ['un doublon', { assignmentIds: ['a', 'a'] }, 'assignmentIds', 'DUPLICATE'],
    [
      'trop d’enseignants',
      { teacherIds: Array.from({ length: 201 }, (_, i) => `ens-${i}`) },
      'teacherIds',
      'MAXIMUM',
    ],
    ['une valeur qui n’est pas une liste', { slotIds: 'a' }, 'slotIds', 'TYPE'],
  ])('refuse %s', async (_name, body, path, rule) => {
    const response = await propose(body);
    expect(response.status).toBe(422);
    expect(response.body.detail.fields[0]).toMatchObject({ path, rule });
  });
});
