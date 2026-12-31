import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OUTSIDER, PEOPLE, createLab, type LabFixture } from '../testing/test-app.js';
import { REQUEST_STATUSES, canMove } from './request-rules.js';

const STEPS = {
  approved: 'validation',
  refused: 'refusal',
  in_progress: 'processing',
  delivered: 'delivery',
} as const;
type Status = (typeof REQUEST_STATUSES)[number];
const PATH: Record<Status, (keyof typeof STEPS)[]> = {
  pending: [],
  approved: ['approved'],
  in_progress: ['approved', 'in_progress'],
  delivered: ['approved', 'in_progress', 'delivered'],
  refused: ['refused'],
};

describe('demandes (US14 à US16)', () => {
  let lab: LabFixture;
  const lead = () => lab.api(PEOPLE.team_lead);
  const input = (extra: object = {}) => ({
    type: 'new_equipment',
    designation: 'Oscilloscope numérique',
    quantity: 1,
    justification: 'Nécessaire aux essais\nde cartes du projet IoT.',
    ...extra,
  });
  const create = async (extra: object = {}, person: string = PEOPLE.permanent): Promise<string> => {
    const response = await lab.api(person).post('/requests').send(input(extra));
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body.id;
  };
  const move = (id: string, status: keyof typeof STEPS, body: object = {}) =>
    lead()
      .post(`/requests/${id}/${STEPS[status]}`)
      .send(status === 'refused' ? { reason: 'Budget épuisé.', ...body } : body);
  const createAt = async (status: Status, extra: object = {}): Promise<string> => {
    const id = await create(extra);
    for (const step of PATH[status]) expect((await move(id, step)).status).toBe(200);
    return id;
  };

  beforeAll(async () => {
    lab = await createLab();
  });
  afterAll(() => lab.close());

  it('US14 : crée une demande « En attente » et prévient les responsables', async () => {
    const response = await lab.api(PEOPLE.associate).post('/requests').send(input());
    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      status: 'pending',
      requester: { id: 'etu-0083', name: 'Karim Ouali' },
      events: [{ status: 'pending' }],
    });
    const notified = await lab.prisma.notification.findMany({
      where: { targetId: response.body.id },
    });
    expect(notified.map((n) => n.recipientId).sort()).toEqual(['adm-0001', 'ens-0010']);
  });

  it('US14 : bloque un formulaire incomplet et signale chaque champ', async () => {
    const response = await lab
      .api(PEOPLE.permanent)
      .post('/requests')
      .send(input({ justification: '  ', quantity: 0, type: 'cadeau' }));
    expect(response.status).toBe(422);
    expect(response.body.detail.fields.map((f: { path: string }) => f.path)).toEqual([
      'type',
      'quantity',
      'justification',
    ]);
  });

  it('refuse à chaque rôle ce que la matrice lui interdit', async () => {
    const id = await create();
    for (const person of [PEOPLE.permanent, PEOPLE.associate, PEOPLE.guest, OUTSIDER]) {
      const api = lab.api(person);
      expect((await api.get('/requests')).status, person).toBe(403);
      for (const step of [...Object.values(STEPS), 'integration']) {
        expect((await api.post(`/requests/${id}/${step}`).send({})).status, step).toBe(403);
      }
    }
    for (const person of [PEOPLE.guest, OUTSIDER]) {
      expect((await lab.api(person).post('/requests').send(input())).status).toBe(403);
      expect((await lab.api(person).get('/requests/mine')).status).toBe(403);
      expect((await lab.api(person).get(`/requests/${id}`)).status).toBe(403);
    }
  });

  it('US15 : valider change le statut et prévient le demandeur', async () => {
    const id = await create();
    const approved = await move(id, 'approved');
    expect(approved.body).toMatchObject({ status: 'approved' });
    const mine = await lab.api(PEOPLE.permanent).get('/notifications');
    expect(mine.body.data[0]).toMatchObject({
      type: 'request_updated',
      status: 'approved',
      targetId: id,
    });
  });

  it('US15 : un refus sans motif n’est pas enregistré', async () => {
    const id = await create();
    for (const reason of [undefined, '', '   ']) {
      const refused = await lead().post(`/requests/${id}/refusal`).send({ reason });
      expect(refused.status).toBe(422);
      expect(refused.body.detail.fields[0]).toMatchObject({
        path: 'reason',
        message: 'Indiquez le motif du refus.',
      });
    }
    expect((await lead().get(`/requests/${id}`)).body.status).toBe('pending');
    expect((await move(id, 'refused')).body).toMatchObject({
      status: 'refused',
      decisionReason: 'Budget épuisé.',
    });
  });

  it('US16 : seules les transitions du cycle passent, quel que soit le statut de départ', async () => {
    for (const from of REQUEST_STATUSES) {
      for (const to of Object.keys(STEPS) as (keyof typeof STEPS)[]) {
        const id = await createAt(from);
        const response = await move(id, to);
        expect(response.status, `${from} → ${to}`).toBe(canMove(from, to) ? 200 : 409);
        if (response.status === 409) {
          expect(response.body.code).toBe(
            to === 'approved' || to === 'refused'
              ? 'MATERIEL_REQUEST_ALREADY_DECIDED'
              : 'MATERIEL_INVALID_TRANSITION',
          );
          expect((await lead().get(`/requests/${id}`)).body.status).toBe(from);
        }
      }
    }
  });

  it('US15 : de deux décisions simultanées, une seule est enregistrée', async () => {
    for (let round = 0; round < 5; round += 1) {
      const id = await create();
      const results = await Promise.all([
        move(id, 'approved'),
        lab.api(PEOPLE.admin).post(`/requests/${id}/refusal`).send({ reason: 'Non.' }),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await lab.prisma.requestEvent.count({ where: { requestId: id } })).toBe(2);
    }
  });

  it('US16 : le demandeur voit ses seules demandes, avec la date de chaque étape', async () => {
    const id = await createAt('approved');
    const seen = await lab.api(PEOPLE.permanent).get(`/requests/${id}`);
    expect(seen.body.events.map((e: { status: string }) => e.status)).toEqual([
      'pending',
      'approved',
    ]);
    expect(seen.body.events.every((e: { at: string }) => !Number.isNaN(Date.parse(e.at)))).toBe(
      true,
    );
    expect((await lab.api(PEOPLE.associate).get(`/requests/${id}`)).status).toBe(404);
    const mine = await lab.api(PEOPLE.associate).get('/requests/mine');
    expect(
      mine.body.data.every((r: { requester: { id: string } }) => r.requester.id === 'etu-0083'),
    ).toBe(true);
    const approved = await lab.api(PEOPLE.permanent).get('/requests/mine?status=approved');
    expect(new Set(approved.body.data.map((r: { status: string }) => r.status))).toEqual(
      new Set(['approved']),
    );
    expect((await lead().get('/requests?status=perdue')).status).toBe(422);
  });

  it('D5 : un responsable traite sa propre demande, et le journal le montre', async () => {
    const id = await create({}, PEOPLE.team_lead);
    expect((await move(id, 'approved')).status).toBe(200);
    const journal = await lab.api(PEOPLE.admin).get('/journal-entries?action=request.approve');
    expect(journal.body.data[0].detail).toEqual({ ownRequest: true });
  });

  it('livraison : ajoute un nouveau matériel à l’inventaire, un par un, sans dépasser', async () => {
    const id = await createAt('delivered', { quantity: 2 });
    const equipment = (reference: string) => ({
      target: 'equipment',
      designation: 'Oscilloscope numérique',
      reference,
      categoryId: lab.refs.category,
      locationId: lab.refs.location,
      state: 'available',
    });
    const integrate = (body: object) => lead().post(`/requests/${id}/integration`).send(body);
    const first = await integrate(equipment('LIV-1'));
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({
      integratedQuantity: 1,
      integrations: [{ equipment: { reference: 'LIV-1' } }],
    });
    const duplicate = await integrate(equipment('liv-1'));
    expect(duplicate.status).toBe(422);
    expect(duplicate.body.detail.fields[0].path).toBe('reference');
    expect((await integrate(equipment('LIV-2'))).status).toBe(201);
    const over = await integrate(equipment('LIV-3'));
    expect(over.body.code).toBe('MATERIEL_INTEGRATION_EXCEEDS_REQUEST');
    expect((await lead().get('/equipment?q=LIV-')).body.pagination.totalItems).toBe(2);
  });

  it('livraison : complète un composant en stock ou en crée un, et clôt l’alerte', async () => {
    const { body: component } = await lead().post('/components').send({
      name: 'Capteur HC-SR04',
      typeId: lab.refs.type,
      storageId: lab.refs.storage,
      quantity: 3,
      threshold: 5,
    });
    const id = await createAt('delivered', { type: 'restocking', quantity: 20 });
    const integrate = (body: object) => lead().post(`/requests/${id}/integration`).send(body);
    expect(
      (await integrate({ target: 'existing_component', componentId: component.id, quantity: 12 }))
        .status,
    ).toBe(201);
    expect((await lead().get(`/components/${component.id}`)).body).toMatchObject({
      quantity: 15,
      low: false,
    });
    expect(
      await lab.prisma.stockAlert.count({ where: { componentId: component.id, closedAt: null } }),
    ).toBe(0);
    expect(
      (await integrate({ target: 'existing_component', componentId: component.id, quantity: 9 }))
        .status,
    ).toBe(409);
    const created = await integrate({
      target: 'new_component',
      name: 'Capteur neuf',
      typeId: lab.refs.type,
      storageId: lab.refs.storage,
      quantity: 8,
      threshold: 2,
    });
    expect(created.body.integratedQuantity).toBe(20);
    expect((await integrate({ target: 'autre' })).status).toBe(422);
    expect((await integrate({})).body.detail.fields[0].path).toBe('target');
  });

  it('refuse d’ajouter à l’inventaire une demande qui n’est pas livrée', async () => {
    const id = await createAt('in_progress');
    const response = await lead()
      .post(`/requests/${id}/integration`)
      .send({ target: 'existing_component', componentId: id, quantity: 1 });
    expect(response.status).toBe(409);
    expect((await move('00000000-0000-4000-8000-000000000000', 'approved')).status).toBe(404);
  });
});
