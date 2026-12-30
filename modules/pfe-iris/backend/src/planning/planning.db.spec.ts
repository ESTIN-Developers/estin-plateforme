import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ADMIN, TEACHER, createTestApp, type TestApp } from '../testing/test-app.js';

describe('Planning API — Phase 5, Lot 1 (US-31)', () => {
  let test: TestApp;

  beforeAll(async () => {
    test = await createTestApp();
  });

  beforeEach(async () => {
    test.reference.reset();
    await test.prisma.$executeRawUnsafe(`
      TRUNCATE TABLE
        pfe_iris.time_slots,
        pfe_iris.teacher_eligibility,
        pfe_iris.teacher_unavailability,
        pfe_iris.audit_events
      CASCADE
    `);
  });

  afterAll(async () => {
    await test.app.close();
  });

  it('gère les créneaux de soutenance (créer, lister, modifier)', async () => {
    const created = await test.call(ADMIN, 'post', '/time-slots', {
      label: 'Matinée 1',
      startsAt: '2027-06-15T08:00:00Z',
      endsAt: '2027-06-15T09:00:00Z',
    });
    expect(created.status).toBe(201);
    const id = created.body.id as string;

    expect((await test.call(ADMIN, 'get', '/time-slots')).body.data).toHaveLength(1);
    expect((await test.call(TEACHER, 'get', '/time-slots')).status).toBe(403);

    const updated = await test.call(ADMIN, 'put', `/time-slots/${id}`, {
      label: 'Matinée 1 (modifié)',
      startsAt: '2027-06-15T08:30:00Z',
      endsAt: '2027-06-15T09:30:00Z',
      active: false,
    });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({ label: 'Matinée 1 (modifié)', active: false });

    expect(
      (
        await test.call(ADMIN, 'put', '/time-slots/pas-un-uuid', {
          label: 'Test',
          startsAt: '2027-06-15T08:00:00Z',
          endsAt: '2027-06-15T09:00:00Z',
        })
      ).status,
    ).toBe(404);
  });

  it('gère l’éligibilité jury en vérifiant l’enseignant dans core-data', async () => {
    const unknown = await test.call(ADMIN, 'post', '/teacher-eligibilities', {
      teacherId: 'ens-inconnu',
      eligible: true,
    });
    expect(unknown.status).toBe(422);

    const created = await test.call(ADMIN, 'post', '/teacher-eligibilities', {
      teacherId: TEACHER.id,
      eligible: true,
    });
    expect(created.status).toBe(201);

    // Doublon sur POST : 409.
    expect(
      (
        await test.call(ADMIN, 'post', '/teacher-eligibilities', {
          teacherId: TEACHER.id,
          eligible: false,
        })
      ).status,
    ).toBe(409);

    // PUT effectue un upsert.
    const updated = await test.call(ADMIN, 'put', `/teacher-eligibilities/${TEACHER.id}`, {
      eligible: false,
    });
    expect(updated.status).toBe(200);
    expect(updated.body).toEqual({ teacherId: TEACHER.id, eligible: false });

    expect((await test.call(ADMIN, 'get', '/teacher-eligibilities')).body.data).toHaveLength(1);
  });

  it('gère les indisponibilités enseignants avec filtrage par teacherId', async () => {
    const unknown = await test.call(ADMIN, 'post', '/teacher-unavailabilities', {
      teacherId: 'ens-inconnu',
      startsAt: '2027-06-16T08:00:00Z',
      endsAt: '2027-06-16T10:00:00Z',
    });
    expect(unknown.status).toBe(422);

    const created = await test.call(ADMIN, 'post', '/teacher-unavailabilities', {
      teacherId: TEACHER.id,
      startsAt: '2027-06-16T08:00:00Z',
      endsAt: '2027-06-16T10:00:00Z',
      reason: 'Colloque',
    });
    expect(created.status).toBe(201);
    const id = created.body.id as string;

    expect(
      (await test.call(ADMIN, 'get', `/teacher-unavailabilities?teacherId=${TEACHER.id}`)).body
        .data,
    ).toHaveLength(1);
    expect(
      (await test.call(ADMIN, 'get', '/teacher-unavailabilities?teacherId=ens-9999')).body.data,
    ).toHaveLength(0);

    const updated = await test.call(ADMIN, 'put', `/teacher-unavailabilities/${id}`, {
      teacherId: TEACHER.id,
      startsAt: '2027-06-16T09:00:00Z',
      endsAt: '2027-06-16T12:00:00Z',
      reason: 'Colloque prolongé',
    });
    expect(updated.status).toBe(200);
    expect(updated.body.reason).toBe('Colloque prolongé');
  });
});
