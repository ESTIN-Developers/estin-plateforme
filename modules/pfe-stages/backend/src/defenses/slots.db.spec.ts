import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN, TEACHER, createTestApp, resetTestApp, type TestApp } from '../testing/test-app.js';

/** Heure d'Alger (UTC+1) du 20 juin 2027, comme l'API la rend. */
const at = (time: string) => new Date(`2027-06-20T${time}:00+01:00`).toISOString();

let test: TestApp;
beforeAll(async () => {
  test = await createTestApp();
});
afterAll(() => test.app.close());
beforeEach(async () => {
  await resetTestApp(test);
  test.reference.addRoom({ id: 'sal-amphi-a' });
  test.reference.addRoom({ id: 'sal-b101' });
  test.reference.addRoom({ id: 'sal-b102', active: false });
});

const open = (from: string, to: string, roomId = 'sal-amphi-a') =>
  test.call(ADMIN, 'post', '/defense-slots', { roomId, startsAt: at(from), endsAt: at(to) });

const seed = async (roomId: string, startsAt: string, endsAt: string) =>
  (
    await test.prisma.defenseSlot.create({
      data: { roomId, startsAt, endsAt, createdBy: ADMIN.id },
    })
  ).id;

/** Une soutenance programmée sur la plage, sans passer par la programmation. */
async function occupy(slotId: string): Promise<string> {
  const subject = await test.prisma.subject.create({
    data: {
      title: 'Sujet programmé',
      description: 'Un sujet dont la soutenance occupe une plage.',
      academicYear: '2026-2027',
      supervisorId: TEACHER.id,
    },
  });
  const assignment = await test.prisma.assignment.create({
    data: { studentId: 'etu-0083', subjectId: subject.id, assignedBy: ADMIN.id },
  });
  const defense = await test.prisma.defense.create({
    data: { assignmentId: assignment.id, slotId, scheduledBy: ADMIN.id },
  });
  return defense.id;
}

describe('ouverture d’une plage', () => {
  it('enregistre la plage d’une salle en service', async () => {
    const response = await open('09:00', '10:30');
    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      id: expect.any(String),
      roomId: 'sal-amphi-a',
      startsAt: at('09:00'),
      endsAt: at('10:30'),
      defenseId: null,
    });
  });

  it.each([
    ['inconnue', 'sal-z999'],
    ['hors service', 'sal-b102'],
  ])('refuse une salle %s', async (_name, roomId) => {
    const response = await open('09:00', '10:30', roomId);
    expect(response.status).toBe(422);
    expect(response.body.detail.fields).toMatchObject([{ path: 'roomId' }]);
    expect(await test.prisma.defenseSlot.count()).toBe(0);
  });

  it('une panne du référentiel est une erreur', async () => {
    test.reference.down = true;
    expect((await open('09:00', '10:30')).status).toBe(503);
  });

  it.each([
    ['chevauche la fin', '10:00', '11:00'],
    ['chevauche le début d’une minute', '08:00', '09:01'],
    ['est contenue', '09:30', '10:00'],
    ['contient l’autre', '08:00', '12:00'],
    ['est identique', '09:00', '10:30'],
  ])('refuse dans la même salle une plage qui %s', async (_name, from, to) => {
    await open('09:00', '10:30');
    const response = await open(from, to);
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('PFE_STAGES_SLOT_OVERLAP');
  });

  it('accepte des plages qui se suivent, ou aux mêmes heures dans une autre salle', async () => {
    await open('09:00', '10:30');
    expect((await open('10:30', '12:00')).status).toBe(201);
    expect((await open('09:00', '10:30', 'sal-b101')).status).toBe(201);
  });

  it('deux ouvertures simultanées qui se chevauchent : une seule passe', async () => {
    const responses = await Promise.all([open('09:00', '10:30'), open('10:00', '11:00')]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
  });
});

describe('liste et suppression', () => {
  const list = async (query = '') => {
    const response = await test.call(ADMIN, 'get', `/defense-slots${query}`);
    expect(response.status).toBe(200);
    return response.body.items as { id: string; defenseId: string | null }[];
  };
  const ids = async (query = '') => (await list(query)).map((slot) => slot.id);

  it('liste par début les plages pas terminées, avec leur soutenance, et les filtre', async () => {
    const over = await seed('sal-b101', '2026-12-06T07:00:00Z', '2026-12-06T09:00:00Z');
    const running = await seed('sal-b101', '2026-12-06T09:00:00Z', '2026-12-06T11:00:00Z');
    const taken = await seed('sal-amphi-a', at('09:00'), at('10:30'));
    const free = await seed('sal-b101', at('14:00'), at('15:00'));
    const defenseId = await occupy(taken);

    expect(await ids()).toEqual([running, taken, free]);
    expect((await list())[1]?.defenseId).toBe(defenseId);
    expect(await ids('?free=true')).toEqual([running, free]);
    expect(await ids('?free=false')).toEqual([taken]);
    expect(await ids('?roomId=sal-b101')).toEqual([running, free]);
    expect(await ids('?from=2026-12-01T00:00:00Z')).toEqual([over, running, taken, free]);
  });

  it('supprime une plage libre, pas une plage occupée', async () => {
    const free = await seed('sal-b101', at('14:00'), at('15:00'));
    const taken = await seed('sal-amphi-a', at('09:00'), at('10:30'));
    await occupy(taken);
    const remove = (id: string) => test.call(ADMIN, 'delete', `/defense-slots/${id}`);

    expect((await remove(free)).status).toBe(204);
    const refused = await remove(taken);
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe('PFE_STAGES_SLOT_IN_USE');
    expect(await ids()).toEqual([taken]);
    expect((await remove(free)).status).toBe(404);
    expect((await remove('abc')).status).toBe(404);
  });
});
