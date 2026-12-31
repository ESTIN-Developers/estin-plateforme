import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OUTSIDER, PEOPLE, createLab, type LabFixture } from '../testing/test-app.js';

describe('journal des actions (US03)', () => {
  let lab: LabFixture;
  beforeAll(async () => {
    lab = await createLab();
    await lab.prisma.journalEntry.createMany({
      data: [
        {
          actorId: 'ens-0010',
          action: 'equipment.create',
          object: 'A',
          createdAt: new Date('2026-12-01T22:30:00Z'),
        },
        {
          actorId: 'ens-0010',
          action: 'equipment.create',
          object: 'B',
          createdAt: new Date('2026-12-01T23:30:00Z'),
        },
        {
          actorId: 'ens-0010',
          action: 'request.approve',
          object: 'C',
          createdAt: new Date('2026-12-05T09:00:00Z'),
        },
        {
          actorId: 'ens-0002',
          action: 'component.borrow',
          object: 'D',
          createdAt: new Date('2026-12-05T10:00:00Z'),
        },
      ],
    });
  });
  afterAll(() => lab.close());

  const objects = async (query: string) =>
    (await lab.api(PEOPLE.admin).get(`/journal-entries?${query}`)).body.data.map(
      (entry: { object: string }) => entry.object,
    );

  it('filtre par utilisateur, période (jours d’Alger, bornes incluses) et type d’action', async () => {
    expect(await objects('actorId=ens-0010&from=2026-12-01&to=2026-12-05')).toEqual([
      'C',
      'B',
      'A',
    ]);
    // 23 h 30 UTC le 1er décembre : déjà le 2 à Alger.
    expect(await objects('from=2026-12-02&to=2026-12-02')).toEqual(['B']);
    expect(await objects('to=2026-12-01')).toEqual(['A']);
    expect(await objects('action=component.borrow')).toEqual(['D']);
    const invalid = await lab
      .api(PEOPLE.admin)
      .get('/journal-entries?from=2026-12-05&to=2026-12-01');
    expect(invalid.status).toBe(422);
    expect((await lab.api(PEOPLE.admin).get('/journal-entries?action=inconnue')).status).toBe(422);
  });

  it('est réservé à l’administrateur ; chaque refus est journalisé, une fois par minute', async () => {
    for (let i = 0; i < 3; i += 1) {
      expect((await lab.api(PEOPLE.team_lead).get('/journal-entries')).status).toBe(403);
    }
    await lab
      .api(OUTSIDER)
      .post('/members')
      .send({ personId: 'etu-0001', role: 'admin' })
      .expect(403);
    const refused = await lab.api(PEOPLE.admin).get('/journal-entries?outcome=refused');
    expect(refused.body.data).toEqual([
      expect.objectContaining({
        actor: { id: OUTSIDER, name: null },
        action: 'member.create',
        object: 'POST /api/v1/materiel/members',
        detail: { code: 'MATERIEL_NOT_A_MEMBER' },
      }),
      expect.objectContaining({
        actor: { id: 'ens-0010', name: 'Meriem Lounis' },
        action: 'page.view',
        detail: { code: 'MATERIEL_ROLE_FORBIDDEN' },
      }),
    ]);
  });

  it('refuse toute modification, même par une requête SQL directe', async () => {
    for (const statement of [
      `UPDATE materiel.journal_entries SET actor_id = 'x'`,
      'DELETE FROM materiel.journal_entries',
      'TRUNCATE materiel.journal_entries',
    ]) {
      await expect(lab.db.sql(statement), statement).rejects.toThrow(/ajout seul/);
    }
  });
});
