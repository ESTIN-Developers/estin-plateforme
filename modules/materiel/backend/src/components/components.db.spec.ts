import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { today } from '../common/dates.js';
import { OUTSIDER, PEOPLE, createLab, type LabFixture } from '../testing/test-app.js';

describe('composants, emprunts et alertes (US08 à US10)', () => {
  let lab: LabFixture;
  const lead = () => lab.api(PEOPLE.team_lead);
  const permanent = () => lab.api(PEOPLE.permanent);
  let sequence = 0;
  const create = async (quantity: number, threshold = 0): Promise<{ id: string; name: string }> => {
    const response = await lead()
      .post('/components')
      .send({
        name: `Composant ${(sequence += 1)}`,
        typeId: lab.refs.type,
        storageId: lab.refs.storage,
        quantity,
        threshold,
      });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body;
  };
  const stock = async (id: string) =>
    (await lab.prisma.component.findUniqueOrThrow({ where: { id } })).quantity;
  const borrow = (componentId: string, quantity: number, person: string = PEOPLE.permanent) =>
    lab.api(person).post('/loans').send({ componentId, quantity });

  beforeAll(async () => {
    lab = await createLab();
  });
  beforeEach(() => lab.prisma.notification.deleteMany());
  afterAll(() => lab.close());

  it('US08 : ajoute un composant avec sa date d’entrée, visible par tous les membres', async () => {
    const { id } = await create(12, 5);
    const seen = await lab.api(PEOPLE.guest).get(`/components/${id}`);
    expect(seen.body).toMatchObject({
      quantity: 12,
      threshold: 5,
      low: false,
      enteredOn: today(),
      lastExitOn: null,
      type: { label: 'Carte' },
      storage: { label: 'Armoire A' },
    });
  });

  it('US08 : refuse une quantité négative ou décimale, et un champ manquant', async () => {
    const valid = { name: 'X', typeId: lab.refs.type, storageId: lab.refs.storage, threshold: 1 };
    for (const quantity of [-5, 1.5, '3', null]) {
      const response = await lead()
        .post('/components')
        .send({ ...valid, quantity });
      expect(response.status, String(quantity)).toBe(422);
      expect(response.body.detail.fields[0].path).toBe('quantity');
    }
    const { id } = await create(3);
    expect((await lead().patch(`/components/${id}`).send({ quantity: -1 })).status).toBe(422);
    expect((await lead().patch(`/components/${id}`).send({})).status).toBe(422);
  });

  it('US08 : filtre par nom, type, emplacement et stock faible', async () => {
    const low = await create(2, 5);
    const ids = async (query: string) =>
      (await lab.api(PEOPLE.associate).get(`/components?${query}`)).body.data.map(
        (row: { id: string }) => row.id,
      );
    expect(await ids('low=true')).toEqual([low.id]);
    expect(await ids(`q=${low.name.toUpperCase()}`)).toEqual([low.id]);
    expect(await ids(`typeId=${lab.refs.type}&storageId=${lab.refs.storage}&low=true`)).toEqual([
      low.id,
    ]);
    expect((await ids('low=false')).length).toBeGreaterThan(1);
    expect((await lab.api(PEOPLE.guest).get('/components?low=oui')).status).toBe(422);
  });

  it('refuse à chaque rôle ce que la matrice lui interdit', async () => {
    const { id } = await create(5);
    const status = async (person: string) => {
      const api = lab.api(person);
      return [
        (await api.get('/components')).status,
        (await api.post('/components').send({})).status,
        (await api.patch(`/components/${id}`).send({ threshold: 1 })).status,
        (await api.get(`/components/${id}/stock-movements`)).status,
        (await api.get('/loans')).status,
        (await api.get('/loans/mine')).status,
        (await api.post('/loans').send({ componentId: id, quantity: 0 })).status,
      ];
    };
    expect(await status(PEOPLE.permanent)).toEqual([200, 403, 403, 403, 403, 200, 422]);
    expect(await status(PEOPLE.associate)).toEqual([200, 403, 403, 403, 403, 403, 403]);
    expect(await status(PEOPLE.guest)).toEqual([200, 403, 403, 403, 403, 403, 403]);
    expect(await status(OUTSIDER)).toEqual([403, 403, 403, 403, 403, 403, 403]);
    expect(
      (await lab.api(PEOPLE.guest).post(`/loans/${id}/returns`).send({ quantity: 1 })).status,
    ).toBe(403);
  });

  it('US09 : emprunter 2 cartes sur 12 laisse 10 en stock ; les rendre clôt l’emprunt', async () => {
    const { id, name } = await create(12);
    const loan = await borrow(id, 2);
    expect(loan.status).toBe(201);
    expect(loan.body).toMatchObject({
      component: { id, name },
      borrower: { id: 'ens-0002', name: 'Rayan Yahiaoui' },
      quantity: 2,
      remaining: 2,
      closedAt: null,
    });
    expect(await stock(id)).toBe(10);
    expect((await permanent().get(`/components/${id}`)).body.lastExitOn).toBe(today());
    expect((await permanent().get('/loans/mine')).body.data[0].id).toBe(loan.body.id);

    const back = await permanent().post(`/loans/${loan.body.id}/returns`).send({ quantity: 2 });
    expect(back.body).toMatchObject({ remaining: 0 });
    expect(back.body.closedAt).not.toBeNull();
    expect(await stock(id)).toBe(12);
    expect((await permanent().get('/loans/mine')).body.data).toEqual([]);

    const movements = await lead().get(`/components/${id}/stock-movements`);
    expect(
      movements.body.data.map((m: { type: string; delta: number; quantityAfter: number }) => [
        m.type,
        m.delta,
        m.quantityAfter,
      ]),
    ).toEqual([
      ['return', 2, 12],
      ['loan', -2, 10],
      ['entry', 12, 12],
    ]);
  });

  it('US09 : refuse un emprunt supérieur au stock, sans rien changer, et journalise le refus', async () => {
    const { id } = await create(3);
    const refused = await borrow(id, 5);
    expect(refused.status).toBe(409);
    expect(refused.body).toEqual({
      code: 'MATERIEL_INSUFFICIENT_STOCK',
      message: 'Stock insuffisant : 3 unités disponibles.',
      detail: { available: 3 },
    });
    expect(await stock(id)).toBe(3);
    expect(await lab.prisma.loan.count({ where: { componentId: id } })).toBe(0);
    const journal = await lab
      .api(PEOPLE.admin)
      .get('/journal-entries?outcome=refused&action=component.borrow&actorId=ens-0002');
    expect(journal.body.data[0].detail).toEqual({ code: 'MATERIEL_INSUFFICIENT_STOCK' });
    expect((await borrow('00000000-0000-4000-8000-000000000000', 1)).status).toBe(404);
  });

  it('US09 : on ne rend jamais plus que ce qu’il reste à rendre', async () => {
    const { id } = await create(10);
    const { body: loan } = await borrow(id, 3);
    const back = (quantity: number) =>
      permanent().post(`/loans/${loan.id}/returns`).send({ quantity });
    expect((await back(4)).body).toMatchObject({
      code: 'MATERIEL_RETURN_EXCEEDS_LOAN',
      detail: { remaining: 3 },
    });
    expect((await back(0)).status).toBe(422);
    expect((await back(1)).body.remaining).toBe(2);
    expect((await back(3)).status).toBe(409);
    expect((await back(2)).body.remaining).toBe(0);
    expect((await back(1)).status).toBe(409);
    expect(await stock(id)).toBe(10);
  });

  it('D4 : un responsable enregistre le retour d’un autre ; un membre ne voit pas cet emprunt', async () => {
    const { id } = await create(4);
    const { body: loan } = await borrow(id, 2, PEOPLE.admin);
    expect((await permanent().post(`/loans/${loan.id}/returns`).send({ quantity: 1 })).status).toBe(
      404,
    );
    expect((await lead().get('/loans')).body.data.map((l: { id: string }) => l.id)).toContain(
      loan.id,
    );
    expect((await lead().post(`/loans/${loan.id}/returns`).send({ quantity: 2 })).status).toBe(201);
    const [row] = await lab.prisma.loanReturn.findMany({ where: { loanId: loan.id } });
    expect(row?.authorId).toBe(PEOPLE.team_lead);
  });

  it('US09 : 20 emprunts simultanés de la dernière dizaine : 10 passent, le stock finit à 0', async () => {
    const { id } = await create(10);
    const results = await Promise.all(Array.from({ length: 20 }, () => borrow(id, 1)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(10);
    expect(results.filter((r) => r.status === 409)).toHaveLength(10);
    expect(await stock(id)).toBe(0);
    const movements = await lab.prisma.stockMovement.findMany({
      where: { componentId: id, type: 'loan' },
    });
    expect(movements.map((m) => m.quantityAfter).sort((a, b) => b - a)).toEqual([
      9, 8, 7, 6, 5, 4, 3, 2, 1, 0,
    ]);
  });

  it('US09 : 10 retours simultanés du même emprunt n’en rendent jamais plus que prévu', async () => {
    const { id } = await create(5);
    const { body: loan } = await borrow(id, 4);
    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        permanent().post(`/loans/${loan.id}/returns`).send({ quantity: 1 }),
      ),
    );
    expect(results.filter((r) => r.status === 201)).toHaveLength(4);
    expect(await stock(id)).toBe(5);
  });

  it('US09 : emprunts et retours croisés sur deux composants : aucun interblocage, total exact', async () => {
    const [a, b] = [await create(50), await create(50)];
    const loans = await Promise.all([a, b].map(async ({ id }) => (await borrow(id, 20)).body));
    const results = await Promise.all(
      Array.from({ length: 24 }, (_, index) => {
        const side = index % 2;
        return index % 4 < 2
          ? borrow([a, b][side]?.id ?? '', 1)
          : permanent().post(`/loans/${loans[side].id}/returns`).send({ quantity: 1 });
      }),
    );
    expect(new Set(results.map((r) => r.status))).toEqual(new Set([201]));
    for (const { id } of [a, b]) {
      const out = await lab.prisma.loan.aggregate({
        where: { componentId: id },
        _sum: { quantity: true, returnedQuantity: true },
      });
      expect((await stock(id)) + (out._sum.quantity ?? 0) - (out._sum.returnedQuantity ?? 0)).toBe(
        50,
      );
    }
  });

  it('US10 : une seule alerte tant que le stock reste faible, réarmée au-dessus du seuil', async () => {
    const { id, name } = await create(6, 5);
    const alerts = () =>
      lab.prisma.notification.findMany({
        where: { targetId: id },
        orderBy: { recipientId: 'asc' },
      });
    expect(await alerts()).toEqual([]);
    const { body: loan } = await borrow(id, 1);
    expect((await permanent().get(`/components/${id}`)).body.low).toBe(true);
    expect((await alerts()).map((n) => [n.recipientId, n.type, n.subject])).toEqual([
      ['adm-0001', 'low_stock', name],
      ['ens-0010', 'low_stock', name],
    ]);
    await borrow(id, 1);
    expect(await alerts()).toHaveLength(2);

    await lead().patch(`/components/${id}`).send({ quantity: 9 }).expect(200);
    expect(await lab.prisma.stockAlert.count({ where: { componentId: id, closedAt: null } })).toBe(
      0,
    );
    await permanent().post(`/loans/${loan.id}/returns`).send({ quantity: 1 }).expect(201);
    await borrow(id, 6);
    expect(await alerts()).toHaveLength(4);
    expect(await lab.prisma.stockAlert.count({ where: { componentId: id } })).toBe(2);
  });

  it('US10 : relever le seuil déclenche l’alerte ; des emprunts simultanés n’en créent qu’une', async () => {
    const raised = await create(8, 2);
    await lead().patch(`/components/${raised.id}`).send({ threshold: 8 }).expect(200);
    expect(await lab.prisma.stockAlert.count({ where: { componentId: raised.id } })).toBe(1);

    const { id } = await create(10, 9);
    await Promise.all(Array.from({ length: 8 }, () => borrow(id, 1)));
    expect(await lab.prisma.stockAlert.count({ where: { componentId: id } })).toBe(1);
    expect(await lab.prisma.notification.count({ where: { targetId: id } })).toBe(2);
  });
});
