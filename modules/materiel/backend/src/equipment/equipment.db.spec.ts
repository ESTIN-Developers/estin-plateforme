import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { today, addDays } from '../common/dates.js';
import { INACTIVE, OUTSIDER, PEOPLE, createLab, type LabFixture } from '../testing/test-app.js';

const UNKNOWN = '00000000-0000-4000-8000-000000000000';

describe('matériel (US04 à US07)', () => {
  let lab: LabFixture;
  const lead = () => lab.api(PEOPLE.team_lead);
  const input = (reference: string, extra: object = {}) => ({
    designation: `Matériel ${reference}`,
    reference,
    categoryId: lab.refs.category,
    locationId: lab.refs.location,
    state: 'available',
    ...extra,
  });
  const create = async (reference: string, extra: object = {}): Promise<{ id: string }> => {
    const response = await lead().post('/equipment').send(input(reference, extra));
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return response.body;
  };
  const fields = (body: { detail: { fields: { path: string }[] } }) =>
    body.detail.fields.map((field) => field.path);

  beforeAll(async () => {
    lab = await createLab();
  });
  afterAll(() => lab.close());

  it('US04 : enregistre un matériel, qui apparaît dans la liste et sur sa fiche', async () => {
    const { id } = await create('LIT-PC-014', {
      supplier: 'Fournisseur A',
      acquiredOn: '2026-11-03',
    });
    const list = await lab.api(PEOPLE.guest).get('/equipment?q=pc-014');
    expect(list.body.data).toEqual([
      {
        id,
        designation: 'Matériel LIT-PC-014',
        reference: 'LIT-PC-014',
        category: { id: lab.refs.category, label: 'Informatique' },
        location: { id: lab.refs.location, label: 'Salle 2' },
        supplier: 'Fournisseur A',
        acquiredOn: '2026-11-03',
        state: 'available',
        currentUser: null,
      },
    ]);
    expect((await lab.api(PEOPLE.guest).get(`/equipment/${id}`)).body).toEqual(list.body.data[0]);
  });

  it('US04 : bloque une référence en double (casse comprise) et signale le champ', async () => {
    const twice = await lead().post('/equipment').send(input('lit-pc-014'));
    expect(twice.status).toBe(422);
    expect(twice.body.detail.fields).toEqual([
      { path: 'reference', rule: 'UNIQUE', message: 'Cette référence existe déjà.' },
    ]);
    const other = await create('LIT-PC-015');
    const renamed = await lead().patch(`/equipment/${other.id}`).send({ reference: 'LIT-PC-014' });
    expect(fields(renamed.body)).toEqual(['reference']);
  });

  it('US04 : contrôle les champs obligatoires, la date et les listes', async () => {
    const empty = await lead().post('/equipment').send({});
    expect(fields(empty.body)).toEqual([
      'designation',
      'reference',
      'categoryId',
      'locationId',
      'state',
    ]);
    const invalid = await lead()
      .post('/equipment')
      .send(input('X', { acquiredOn: addDays(today(), 1), state: 'perdu', prix: 10 }));
    expect(fields(invalid.body)).toEqual(['state', 'acquiredOn', 'prix']);
    // Une localisation n'est pas une catégorie, même si l'identifiant existe.
    const swapped = await lead()
      .post('/equipment')
      .send(input('X', { categoryId: lab.refs.location }));
    expect(fields(swapped.body)).toEqual(['categoryId']);
    const inactive = await lead()
      .post('/equipment')
      .send(input('X', { currentUserId: INACTIVE }));
    expect(fields(inactive.body)).toEqual(['currentUserId']);
  });

  it('refuse l’écriture, l’étiquette et l’historique aux autres rôles', async () => {
    const { id } = await create('LIT-DROITS');
    for (const person of [PEOPLE.permanent, PEOPLE.associate, PEOPLE.guest, OUTSIDER]) {
      const api = lab.api(person);
      const attempts = [
        await api.post('/equipment').send(input('PIRATE')),
        await api.patch(`/equipment/${id}`).send({ designation: 'x' }),
        await api.get(`/equipment/${id}/label`),
        await api.get(`/equipment/${id}/movements`),
      ];
      expect(
        attempts.map((response) => response.status),
        person,
      ).toEqual([403, 403, 403, 403]);
    }
    for (const path of ['/equipment', '/equipment/filter-options', `/equipment/${id}`]) {
      expect((await lab.api(OUTSIDER).get(path)).status).toBe(403);
      expect((await lab.api(PEOPLE.guest).get(path)).status).toBe(200);
    }
    expect((await lab.api(PEOPLE.guest).post('/equipment').send(input('X'))).body.message).toBe(
      'Votre rôle dans le laboratoire ne permet pas cette action.',
    );
  });

  it('US05 : combine recherche et filtres, sans tenir compte de la casse', async () => {
    await create('LIT-OSC-002', {
      categoryId: lab.refs.otherCategory,
      supplier: 'B',
      designation: 'Oscilloscope 100 MHz',
    });
    await create('LIT-PCT-1', { designation: 'Remise 50 % réelle' });
    const search = async (query: string) =>
      (await lab.api(PEOPLE.associate).get(`/equipment?${query}`)).body.data.map(
        (row: { reference: string }) => row.reference,
      );
    expect(await search('q=OSCILLO')).toEqual(['LIT-OSC-002']);
    expect(await search('q=lit-osc')).toEqual(['LIT-OSC-002']);
    // « % » est cherché tel quel, pas comme joker.
    expect(await search(`q=${encodeURIComponent('%')}`)).toEqual(['LIT-PCT-1']);
    expect(await search(`categoryId=${lab.refs.otherCategory}&state=available`)).toEqual([
      'LIT-OSC-002',
    ]);
    expect(await search(`categoryId=${lab.refs.otherCategory}&state=broken`)).toEqual([]);
    expect(await search('supplier=B')).toEqual(['LIT-OSC-002']);
    expect(await search(`locationId=${lab.refs.otherLocation}`)).toEqual([]);
    expect((await lab.api(PEOPLE.guest).get('/equipment?state=perdu')).status).toBe(422);
    const options = await lab.api(PEOPLE.guest).get('/equipment/filter-options');
    expect(options.body).toEqual({ suppliers: ['B', 'Fournisseur A'], users: [] });
  });

  it('US05 : donne 20 résultats par page', async () => {
    await lab.prisma.equipment.createMany({
      data: Array.from({ length: 45 }, (_, index) => {
        const reference = `PAGE-${String(index).padStart(2, '0')}`;
        return { ...input(reference), referenceKey: reference, state: 'available' as const };
      }),
    });
    const third = await lab.api(PEOPLE.guest).get('/equipment?q=PAGE-&page=3');
    expect(third.body.pagination).toEqual({ page: 3, pageSize: 20, totalItems: 45, totalPages: 3 });
    expect(third.body.data).toHaveLength(5);
    expect((await lab.api(PEOPLE.guest).get('/equipment?page=0')).status).toBe(422);
  });

  it('US06 : l’étiquette porte l’adresse de la fiche, inchangée après modification', async () => {
    const { id } = await create('LIT-QR-1');
    const before = await lead().get(`/equipment/${id}/label`);
    expect(before.body).toEqual({
      reference: 'LIT-QR-1',
      designation: 'Matériel LIT-QR-1',
      url: `http://localhost:3000/materiel/equipements/${id}`,
    });
    await lead().patch(`/equipment/${id}`).send({ reference: 'LIT-QR-2', designation: 'Autre' });
    const after = await lead().get(`/equipment/${id}/label`);
    expect(after.body.url).toBe(before.body.url);
    expect(after.body.reference).toBe('LIT-QR-2');
  });

  it('US07 : affectation, déplacement et retour créent des entrées, la plus récente en premier', async () => {
    const { id } = await create('LIT-MVT');
    const assigned = await lead()
      .patch(`/equipment/${id}`)
      .send({ currentUserId: PEOPLE.permanent });
    expect(assigned.body).toMatchObject({
      state: 'in_use',
      currentUser: { id: 'ens-0002', name: 'Rayan Yahiaoui' },
    });
    await lead().patch(`/equipment/${id}`).send({ locationId: lab.refs.otherLocation }).expect(200);
    const returned = await lead().patch(`/equipment/${id}`).send({ currentUserId: null });
    expect(returned.body).toMatchObject({ state: 'available', currentUser: null });
    await lead().patch(`/equipment/${id}`).send({ designation: 'Sans mouvement' }).expect(200);

    const history = await lead().get(`/equipment/${id}/movements`);
    expect(
      history.body.data.map(({ type, user, from, to, author }: Record<string, unknown>) => ({
        type,
        user,
        from,
        to,
        author,
      })),
    ).toEqual([
      {
        type: 'return',
        user: { id: 'ens-0002', name: 'Rayan Yahiaoui' },
        from: null,
        to: null,
        author: { id: 'ens-0010', name: 'Meriem Lounis' },
      },
      {
        type: 'relocation',
        user: null,
        from: 'Salle 2',
        to: 'Atelier',
        author: { id: 'ens-0010', name: 'Meriem Lounis' },
      },
      {
        type: 'assignment',
        user: { id: 'ens-0002', name: 'Rayan Yahiaoui' },
        from: null,
        to: null,
        author: { id: 'ens-0010', name: 'Meriem Lounis' },
      },
    ]);
    const journal = await lab.api(PEOPLE.admin).get('/journal-entries?actorId=ens-0010');
    expect(
      journal.body.data
        .filter((e: { object: string }) => e.object === 'LIT-MVT')
        .map((e: { action: string }) => e.action),
    ).toEqual([
      'equipment.update',
      'equipment.state_change',
      'equipment.return',
      'equipment.relocate',
      'equipment.state_change',
      'equipment.assign',
      'equipment.create',
    ]);
  });

  it('garde un historique exact quand deux affectations arrivent ensemble', async () => {
    const { id } = await create('LIT-CONC');
    await Promise.all(
      [PEOPLE.permanent, PEOPLE.associate].map((currentUserId) =>
        lead().patch(`/equipment/${id}`).send({ currentUserId }).expect(200),
      ),
    );
    const { currentUserId } = await lab.prisma.equipment.findUniqueOrThrow({ where: { id } });
    const history = await lead().get(`/equipment/${id}/movements`);
    expect(history.body.data).toHaveLength(2);
    expect(history.body.data[0].user.id).toBe(currentUserId);
  });

  it('corrige une fiche dont l’utilisateur a été désactivé depuis', async () => {
    const { id } = await create('LIT-ANCIEN', { currentUserId: PEOPLE.associate });
    await lab.prisma.member.update({
      where: { personId: PEOPLE.associate },
      data: { active: false },
    });
    const response = await lead()
      .patch(`/equipment/${id}`)
      .send({ designation: 'Corrigé', currentUserId: PEOPLE.associate });
    expect(response.status).toBe(200);
    await lab.prisma.member.update({
      where: { personId: PEOPLE.associate },
      data: { active: true },
    });
  });

  it('répond 404 à un matériel inconnu ou à une adresse impossible', async () => {
    for (const id of [UNKNOWN, 'abc']) {
      expect((await lead().get(`/equipment/${id}`)).status).toBe(404);
      expect((await lead().get(`/equipment/${id}/label`)).status).toBe(404);
      expect((await lead().get(`/equipment/${id}/movements`)).status).toBe(404);
      expect((await lead().patch(`/equipment/${id}`).send({ designation: 'x' })).status).toBe(404);
    }
    const { id } = await create('LIT-VIDE');
    expect((await lead().patch(`/equipment/${id}`).send({})).status).toBe(422);
  });
});
