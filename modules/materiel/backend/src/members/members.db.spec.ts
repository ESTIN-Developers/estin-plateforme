import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { INACTIVE, OUTSIDER, PEOPLE, createLab, type LabFixture } from '../testing/test-app.js';

describe('membres, droits et avis', () => {
  let lab: LabFixture;
  beforeAll(async () => {
    lab = await createLab();
  });
  afterAll(() => lab.close());

  it('répond 401 sans jeton, 403 clair sans adhésion ou avec une adhésion désactivée', async () => {
    expect((await lab.api().get('/me')).status).toBe(401);
    const outsider = await lab.api(OUTSIDER).get('/me');
    expect(outsider.status).toBe(403);
    expect(outsider.body).toMatchObject({ code: 'MATERIEL_NOT_A_MEMBER' });
    expect(outsider.body.message).toContain("n'êtes pas membre");
    const inactive = await lab.api(INACTIVE).get('/me');
    expect(inactive.body.code).toBe('MATERIEL_MEMBERSHIP_INACTIVE');
  });

  it('refuse un compte sans rôle de plateforme avant le guard du module', async () => {
    const response = await lab.api('tst-0001').get('/me');
    expect(response.status).toBe(403);
    expect(response.body.code).toBe('AUTH_FORBIDDEN');
  });

  it('donne à chacun son rôle et ses droits, et ne trace qu’un accès par demi-heure', async () => {
    for (let i = 0; i < 3; i += 1) {
      const me = await lab.api(PEOPLE.permanent).get('/me');
      expect(me.body).toMatchObject({ personId: 'ens-0002', role: 'permanent' });
      expect(me.body.permissions).toContain('borrowComponents');
    }
    const entries = await lab.prisma.journalEntry.count({
      where: { actorId: PEOPLE.permanent, action: 'module.access' },
    });
    expect(entries).toBe(1);
  });

  it('réserve les membres et la vérification d’identité à l’administrateur', async () => {
    for (const role of ['team_lead', 'permanent', 'associate', 'guest'] as const) {
      const api = lab.api(PEOPLE[role]);
      for (const response of [
        await api.get('/members'),
        await api.get('/people/ens-0002'),
        await api.post('/members').send({ personId: 'ens-0001', role: 'admin' }),
        await api.patch(`/members/${PEOPLE[role]}`).send({ role: 'admin' }),
      ]) {
        expect(response.status, role).toBe(403);
        expect(response.body.code).toBe('MATERIEL_ROLE_FORBIDDEN');
      }
    }
    const list = await lab.api(PEOPLE.admin).get('/members');
    expect(list.body.pagination).toMatchObject({ totalItems: 6, pageSize: 20 });
    expect(list.body.data.find((m: never) => (m as { role: string }).role === 'team_lead')).toEqual(
      expect.objectContaining({ person: { id: 'ens-0010', name: 'Meriem Lounis' } }),
    );
    const person = await lab.api(PEOPLE.admin).get('/people/ens-0002');
    expect(person.body).toEqual({
      person: { id: 'ens-0002', name: 'Rayan Yahiaoui' },
      status: 'found',
    });
  });

  it('ajoute un membre actif avec les droits de son rôle, et refuse un doublon', async () => {
    const admin = lab.api(PEOPLE.admin);
    const created = await admin.post('/members').send({ personId: 'ens-0001', role: 'associate' });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ role: 'associate', active: true });
    expect((await lab.api('ens-0001').get('/me')).body.role).toBe('associate');

    const twice = await admin.post('/members').send({ personId: 'ens-0001', role: 'guest' });
    expect(twice.status).toBe(409);
    const invalid = await admin.post('/members').send({ personId: 'x', role: 'chef' });
    expect(invalid.status).toBe(422);
    expect(invalid.body.detail.fields.map((f: { path: string }) => f.path)).toEqual([
      'personId',
      'role',
    ]);
  });

  it('applique aussitôt un changement de rôle et une désactivation, et les journalise', async () => {
    const admin = lab.api(PEOPLE.admin);
    await admin.patch('/members/ens-0001').send({ role: 'team_lead' }).expect(200);
    expect((await lab.api('ens-0001').get('/assignable-members')).status).toBe(200);
    await admin.patch('/members/ens-0001').send({ active: false }).expect(200);
    expect((await lab.api('ens-0001').get('/me')).status).toBe(403);
    await admin.patch('/members/ens-0001').send({ active: true }).expect(200);
    expect((await lab.api('ens-0001').get('/me')).status).toBe(200);

    const journal = await admin.get('/journal-entries?actorId=adm-0001');
    const actions = journal.body.data.map((entry: { action: string }) => entry.action);
    expect(actions.slice(0, 3)).toEqual([
      'member.reactivate',
      'member.deactivate',
      'member.role_change',
    ]);
    expect(journal.body.data[2]).toMatchObject({
      object: 'ens-0001',
      detail: { from: 'associate', to: 'team_lead' },
    });
    expect((await admin.patch('/members/ens-0099').send({ active: false })).status).toBe(404);
    expect((await admin.patch('/members/ens-0001').send({})).status).toBe(422);
  });

  it('garde toujours un administrateur actif, même avec deux retraits simultanés', async () => {
    const admin = lab.api(PEOPLE.admin);
    const alone = await admin.patch('/members/adm-0001').send({ active: false });
    expect(alone.status).toBe(409);
    expect(alone.body.code).toBe('MATERIEL_LAST_ADMIN');
    expect((await admin.patch('/members/adm-0001').send({ role: 'guest' })).status).toBe(409);

    await admin.patch('/members/ens-0001').send({ role: 'admin' }).expect(200);
    const results = await Promise.all([
      admin.patch('/members/adm-0001').send({ role: 'guest' }),
      lab.api('ens-0001').patch('/members/ens-0001').send({ role: 'guest' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await lab.prisma.member.count({ where: { role: 'admin', active: true } })).toBe(1);
    await lab.prisma.member.update({ where: { personId: 'adm-0001' }, data: { role: 'admin' } });
  });

  it('partage les listes de valeurs ; seuls les responsables les complètent, sans doublon', async () => {
    const lead = lab.api(PEOPLE.team_lead);
    expect((await lab.api(PEOPLE.guest).get('/reference-values?kind=location')).body).toHaveLength(
      2,
    );
    const refused = await lab
      .api(PEOPLE.permanent)
      .post('/reference-values')
      .send({ kind: 'location', label: 'Salle 9' });
    expect(refused.status).toBe(403);
    const created = await lead
      .post('/reference-values')
      .send({ kind: 'location', label: 'Salle 9' });
    expect(created.status).toBe(201);
    const same = await lead
      .post('/reference-values')
      .send({ kind: 'location', label: ' SALLE  9 ' });
    expect(same.status).toBe(409);
    expect((await lead.get('/assignable-members')).body).not.toContainEqual({
      id: INACTIVE,
      name: null,
    });
    expect((await lab.api(PEOPLE.associate).get('/assignable-members')).status).toBe(403);
  });

  it('montre à chacun ses seuls avis et les marque comme lus', async () => {
    const targetId = lab.refs.category;
    await lab.prisma.notification.createMany({
      data: ['ens-0010', 'ens-0010', 'ens-0002'].map((recipientId) => ({
        recipientId,
        type: 'low_stock' as const,
        subject: 'Carte',
        targetId,
      })),
    });
    const lead = lab.api(PEOPLE.team_lead);
    const mine = await lead.get('/notifications');
    expect(mine.body).toMatchObject({ unread: 2, pagination: { totalItems: 2 } });
    expect(JSON.stringify(mine.body)).not.toContain('recipientId');
    const [first] = mine.body.data as { id: string }[];
    expect((await lab.api(PEOPLE.permanent).post(`/notifications/${first?.id}/read`)).status).toBe(
      404,
    );
    expect((await lead.post(`/notifications/${first?.id}/read`)).status).toBe(204);
    expect((await lead.get('/notifications')).body.unread).toBe(1);
    expect((await lead.post('/notifications/read')).status).toBe(204);
    expect((await lead.get('/notifications')).body.unread).toBe(0);
    expect((await lab.api(PEOPLE.permanent).get('/notifications')).body.unread).toBe(1);
    expect((await lab.api(OUTSIDER).post('/notifications/read')).status).toBe(403);
  });
});
