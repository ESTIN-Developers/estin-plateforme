import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { addDays, today } from '../common/dates.js';
import { INACTIVE, OUTSIDER, PEOPLE, createLab, type LabFixture } from '../testing/test-app.js';
import { MaintenanceService } from './maintenance.service.js';

const UNKNOWN = '00000000-0000-4000-8000-000000000000';

describe('maintenance (US11 à US13) et tableau de bord', () => {
  let lab: LabFixture;
  const lead = () => lab.api(PEOPLE.team_lead);
  let sequence = 0;
  const equip = async (extra: object = {}): Promise<string> => {
    const response = await lead()
      .post('/equipment')
      .send({
        designation: 'Imprimante 3D',
        reference: `LIT-IMP-${(sequence += 1)}`,
        categoryId: lab.refs.category,
        locationId: lab.refs.location,
        state: 'available',
        ...extra,
      });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body.id;
  };
  const report = async (
    equipmentId: string,
    person: string = PEOPLE.associate,
  ): Promise<string> => {
    const response = await lab
      .api(person)
      .post('/anomalies')
      .send({ equipmentId, description: 'La buse ne chauffe plus.' });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body.id;
  };
  const stateOf = async (id: string) => (await lead().get(`/equipment/${id}`)).body.state;
  const handle = (id: string, state = 'broken') =>
    lead().post(`/anomalies/${id}/handling`).send({ state });
  const resolve = (id: string) =>
    lead().post(`/anomalies/${id}/resolution`).send({ resolution: 'Buse remplacée.' });

  beforeAll(async () => {
    lab = await createLab();
  });
  afterAll(() => lab.close());

  it('US11 : signaler crée une anomalie « signalée », datée, avec son auteur, et prévient les responsables', async () => {
    const equipmentId = await equip();
    const response = await lab
      .api(PEOPLE.associate)
      .post('/anomalies')
      .send({ equipmentId, description: 'La buse ne chauffe plus.' });
    expect(response.body).toMatchObject({
      status: 'reported',
      reporter: { id: 'etu-0083' },
      equipment: { id: equipmentId, state: 'available' },
    });
    expect(Date.now() - Date.parse(response.body.createdAt)).toBeLessThan(60_000);
    const notified = await lab.prisma.notification.findMany({
      where: { targetId: response.body.id },
    });
    expect(notified.map((n) => n.recipientId).sort()).toEqual(['adm-0001', 'ens-0010']);
    expect(await stateOf(equipmentId)).toBe('available');
  });

  it('US11 : équipement et description sont obligatoires ; un équipement réformé est refusé', async () => {
    const empty = await lab.api(PEOPLE.permanent).post('/anomalies').send({});
    expect(empty.body.detail.fields.map((f: { path: string }) => f.path)).toEqual([
      'equipmentId',
      'description',
    ]);
    const retired = await equip({ state: 'retired' });
    for (const equipmentId of [retired, UNKNOWN]) {
      const refused = await lab
        .api(PEOPLE.permanent)
        .post('/anomalies')
        .send({ equipmentId, description: 'x' });
      expect(refused.status).toBe(422);
    }
  });

  it('refuse à chaque rôle ce que la matrice lui interdit', async () => {
    const id = await report(await equip());
    for (const person of [PEOPLE.permanent, PEOPLE.associate, PEOPLE.guest, OUTSIDER]) {
      const api = lab.api(person);
      const statuses = [
        await api.get('/anomalies'),
        await api.post(`/anomalies/${id}/handling`).send({}),
        await api.post(`/anomalies/${id}/resolution`).send({}),
        await api.get('/interventions'),
        await api.post('/interventions').send({}),
        await api.get('/maintenance-plans'),
        await api.post('/maintenance-plans').send({}),
        await api.patch(`/maintenance-plans/${id}`).send({}),
        await api.post(`/maintenance-plans/${id}/completion`).send({}),
        await api.get('/backups/latest'),
      ].map((response) => response.status);
      expect(new Set(statuses), person).toEqual(new Set([403]));
    }
    for (const person of [PEOPLE.guest, OUTSIDER]) {
      expect((await lab.api(person).post('/anomalies').send({})).status).toBe(403);
      expect((await lab.api(person).get('/anomalies/mine')).status).toBe(403);
      expect((await lab.api(person).get(`/anomalies/${id}`)).status).toBe(403);
    }
    expect((await lead().get('/backups/latest')).status).toBe(403);
    // Un signalement ne se lit que par son auteur et les responsables.
    expect((await lab.api(PEOPLE.permanent).get(`/anomalies/${id}`)).status).toBe(404);
    expect((await lab.api(PEOPLE.associate).get(`/anomalies/${id}`)).status).toBe(200);
    expect((await lab.api(PEOPLE.associate).get('/anomalies/mine')).body.data[0].id).toBe(id);
  });

  it.each([
    ['sans utilisateur', {}, 'available'],
    ['avec un utilisateur', { currentUserId: PEOPLE.permanent }, 'in_use'],
  ])(
    'US12, D2 : %s, prise en charge puis résolution mettent l’état à jour',
    async (_label, extra, final) => {
      const equipmentId = await equip(extra);
      const id = await report(equipmentId);
      expect((await handle(id, 'under_maintenance')).body).toMatchObject({
        status: 'in_progress',
        handledBy: { id: 'ens-0010' },
        equipment: { state: 'under_maintenance' },
      });
      expect((await handle(id)).status).toBe(409);
      expect((await resolve(id)).body).toMatchObject({
        status: 'resolved',
        resolution: 'Buse remplacée.',
      });
      expect(await stateOf(equipmentId)).toBe(final);
      const followed = await lab.prisma.notification.findMany({
        where: { targetId: id, recipientId: PEOPLE.associate },
        orderBy: { id: 'asc' },
      });
      expect(followed.map((n) => n.status)).toEqual(['in_progress', 'resolved']);
    },
  );

  it('US12 : garde l’équipement en panne tant qu’une autre anomalie est en cours', async () => {
    const equipmentId = await equip();
    const [first, second] = [await report(equipmentId), await report(equipmentId)];
    await handle(first);
    await handle(second);
    await resolve(first);
    expect(await stateOf(equipmentId)).toBe('broken');
    await resolve(second);
    expect(await stateOf(equipmentId)).toBe('available');
  });

  it('ne résout pas une anomalie non prise en charge, ni ne ranime un matériel réformé', async () => {
    const equipmentId = await equip();
    const id = await report(equipmentId);
    expect((await resolve(id)).status).toBe(409);
    expect((await handle(id, 'perdu')).status).toBe(422);
    await handle(id);
    await lead().patch(`/equipment/${equipmentId}`).send({ state: 'retired' }).expect(200);
    await resolve(id);
    expect(await stateOf(equipmentId)).toBe('retired');
    expect((await handle(UNKNOWN)).status).toBe(404);
  });

  it('US12 : une intervention a type, date, description et intervenant, et figure sur la fiche', async () => {
    const equipmentId = await equip();
    const anomalyId = await report(equipmentId);
    const intervene = (extra: object) =>
      lead()
        .post('/interventions')
        .send({
          equipmentId,
          type: 'repair',
          performedOn: today(),
          description: 'Réglage.',
          ...extra,
        });
    expect(
      (await intervene({ technicianId: PEOPLE.permanent, anomalyId, equipmentState: 'broken' }))
        .status,
    ).toBe(201);
    expect(await stateOf(equipmentId)).toBe('broken');
    expect(
      (await intervene({ provider: 'Atelier Exemple', equipmentState: 'operational' })).status,
    ).toBe(201);
    expect(await stateOf(equipmentId)).toBe('available');

    const field = async (extra: object) => (await intervene(extra)).body.detail.fields[0].path;
    expect(await field({})).toBe('technicianId');
    expect(await field({ technicianId: PEOPLE.permanent, provider: 'X' })).toBe('provider');
    expect(await field({ technicianId: INACTIVE })).toBe('technicianId');
    expect(await field({ provider: 'X', performedOn: addDays(today(), 1) })).toBe('performedOn');
    expect(await field({ provider: 'X', anomalyId: await report(await equip()) })).toBe(
      'anomalyId',
    );

    const history = await lead().get(`/interventions?equipmentId=${equipmentId}`);
    expect(history.body.data).toHaveLength(2);
    expect(history.body.data).toContainEqual(
      expect.objectContaining({
        technician: { id: 'ens-0002', name: 'Rayan Yahiaoui' },
        provider: null,
        anomalyId,
      }),
    );
    expect((await lead().get(`/interventions?anomalyId=${anomalyId}`)).body.data).toHaveLength(1);
  });

  it('US13 : planifie, rappelle une seule fois avant l’échéance, puis programme la suivante', async () => {
    const equipmentId = await equip();
    const plannedOn = addDays(today(), 10);
    const created = await lead()
      .post('/maintenance-plans')
      .send({ equipmentId, title: 'Étalonnage', plannedOn, periodDays: 90 });
    expect(created.body).toMatchObject({ due: 'planned', reminderDays: 7, active: true });
    const { id } = created.body;
    const service = lab.app.get(MaintenanceService);
    const reminders = () => lab.prisma.notification.count({ where: { targetId: id } });

    await service.remind(addDays(today(), 2));
    expect(await reminders()).toBe(0);
    await service.remind(addDays(today(), 3));
    await Promise.all([service.remind(addDays(today(), 3)), service.remind(addDays(today(), 4))]);
    expect(await reminders()).toBe(2);

    const complete = () =>
      lead().post(`/maintenance-plans/${id}/completion`).send({ plannedOn, completedOn: today() });
    const results = await Promise.all([complete(), complete()]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const { body: plans } = await lead().get('/maintenance-plans');
    const plan = plans.data.find((p: { id: string }) => p.id === id);
    expect(plan).toMatchObject({
      plannedOn: addDays(today(), 90),
      lastCompletedOn: today(),
      due: 'planned',
    });
    const interventions = await lead().get(`/interventions?equipmentId=${equipmentId}`);
    expect(interventions.body.data).toEqual([
      expect.objectContaining({ type: 'preventive', description: 'Étalonnage' }),
    ]);
    await service.remind(addDays(today(), 85));
    expect(await reminders()).toBe(4);
  });

  it('US13 : suspend une maintenance, sans rappel ni réalisation possibles', async () => {
    const plannedOn = addDays(today(), 30);
    const { body } = await lead()
      .post('/maintenance-plans')
      .send({
        equipmentId: await equip(),
        title: 'Graissage',
        plannedOn,
        periodDays: 30,
        reminderDays: 0,
      });
    const path = `/maintenance-plans/${body.id}`;
    expect((await lead().patch(path).send({ active: false })).body.due).toBe('suspended');
    await lab.app.get(MaintenanceService).remind(plannedOn);
    expect(await lab.prisma.notification.count({ where: { targetId: body.id } })).toBe(0);
    expect(
      (await lead().post(`${path}/completion`).send({ plannedOn, completedOn: today() })).status,
    ).toBe(409);
    expect((await lead().patch(path).send({})).status).toBe(422);
    expect((await lead().patch(path).send({ periodDays: 0 })).status).toBe(422);
    expect(
      (await lead().patch(`/maintenance-plans/${UNKNOWN}`).send({ active: true })).status,
    ).toBe(404);
    expect((await lead().post('/maintenance-plans').send({})).status).toBe(422);
  });

  it('E2 : le tableau de bord ne donne que les blocs du rôle', async () => {
    const boards = await Promise.all(
      (['guest', 'associate', 'permanent', 'team_lead', 'admin'] as const).map(
        async (role) => (await lab.api(PEOPLE[role]).get('/dashboard')).body,
      ),
    );
    expect(
      boards.map((b) => [
        b.myLoans !== null,
        b.myRequests !== null,
        b.lead !== null,
        b.admin !== null,
      ]),
    ).toEqual([
      [false, false, false, false],
      [false, true, false, false],
      [true, true, false, false],
      [true, true, true, false],
      [true, true, true, true],
    ]);
    const open = await lab.prisma.anomaly.count({ where: { status: { not: 'resolved' } } });
    expect(boards[3].lead.openAnomalies).toBe(open);
    expect((await lab.api(OUTSIDER).get('/dashboard')).status).toBe(403);
  });

  it('US18 : montre à l’administrateur la date de la dernière sauvegarde', async () => {
    const admin = lab.api(PEOPLE.admin);
    expect((await admin.get('/backups/latest')).body).toEqual({ backup: null });
    await lab.db.sql(
      `INSERT INTO materiel.backup_runs (created_at, file_name, size_bytes, sha256)
       VALUES ('2026-12-26T01:00:00Z', 'materiel-1.dump', 4096, repeat('a', 64)),
              ('2026-12-27T01:00:00Z', 'materiel-2.dump', 8192, repeat('b', 64))`,
    );
    const latest = { at: '2026-12-27T01:00:00.000Z', fileName: 'materiel-2.dump', sizeBytes: 8192 };
    expect((await admin.get('/backups/latest')).body).toEqual({ backup: latest });
    expect((await admin.get('/dashboard')).body.admin.lastBackup).toEqual(latest);
  });
});
