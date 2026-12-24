import { Logger, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PfePrismaService } from '../database/pfe-prisma.service.js';
import { createPfeTestApp } from '../testing/create-pfe-test-app.js';
import { FakeReferentiel } from '../testing/fake-referentiel.js';
import { createPfeTestDatabase, type PfeTestDatabase } from '../testing/pfe-test-database.js';

/**
 * Éligibilité des enseignants aux jurys (R14, ancien `Enseignant.jureAutorise` et
 * code:apps/api/src/modules/compte/compte.service.ts `autoriserJure`), sur une vraie base : une ligne
 * par décision de la scolarité, un enseignant sans ligne est éligible. Le refus d'un juré non
 * autorisé par le planificateur est vérifié dans defenses.service.db.spec.ts.
 */

const API = '/api/v1/pfe';
const ADMIN = 'adm-0001';
const EXAMINER = 'ens-0002';
const PRESIDENT = 'ens-0018';

describe('éligibilité aux jurys (base réelle)', () => {
  let db: PfeTestDatabase;
  let app: INestApplication;
  let prisma: PfePrismaService;
  let tokenFor: (personId: string) => string;
  const referentiel = new FakeReferentiel();
  const previousUrl = process.env['PFE_DATABASE_URL'];

  beforeAll(async () => {
    db = await createPfeTestDatabase();
    db.migrate();
    process.env['PFE_DATABASE_URL'] = db.url;
    ({ app, prisma, tokenFor } = await createPfeTestApp({ referentiel }));
  });

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      if (previousUrl === undefined) delete process.env['PFE_DATABASE_URL'];
      else process.env['PFE_DATABASE_URL'] = previousUrl;
      await db?.drop();
    }
  });

  beforeEach(async () => {
    await prisma.juryEligibilite.deleteMany();
    referentiel.teachers.clear();
    referentiel.people.clear();
    referentiel.unavailable = false;
    referentiel.addTeachers(
      {
        id: EXAMINER,
        firstName: 'Rayan',
        lastName: 'Yahiaoui',
        email: null,
        departmentId: 'dep-cp',
        domains: [],
      },
      {
        id: PRESIDENT,
        firstName: 'Lina',
        lastName: 'Boukhalfa',
        email: null,
        departmentId: 'dep-cyb',
        domains: [],
      },
    );
    vi.restoreAllMocks();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  const put = (teacherId: string, body: object) =>
    request(app.getHttpServer())
      .put(`${API}/juries/eligibility/${teacherId}`)
      .set({ Authorization: `Bearer ${tokenFor(ADMIN)}` })
      .send(body);
  const list = () =>
    request(app.getHttpServer())
      .get(`${API}/juries/eligibility`)
      .set({ Authorization: `Bearer ${tokenFor(ADMIN)}` });
  const maxJournalId = async () =>
    (await prisma.journalEntry.aggregate({ _max: { id: true } }))._max.id ?? 0;
  const journalSince = (before: number) =>
    prisma.journalEntry.findMany({ where: { id: { gt: before } }, orderBy: { id: 'asc' } });

  it('sans décision enregistrée : liste vide (chacun est éligible par défaut)', async () => {
    expect((await list().expect(200)).body).toEqual({ data: [] });
  });

  const rayan = { id: EXAMINER, firstName: 'Rayan', lastName: 'Yahiaoui' };
  const lina = { id: PRESIDENT, firstName: 'Lina', lastName: 'Boukhalfa' };

  it('retire puis rétablit un juré ; chaque décision est journalisée, sans nom', async () => {
    const before = await maxJournalId();

    const removed = await put(EXAMINER, { allowed: false }).expect(200);
    expect(removed.body).toEqual({ teacherId: EXAMINER, teacher: rayan, allowed: false });
    await put(PRESIDENT, { allowed: true }).expect(200);
    // Le nom d'un enseignant retiré reste connu, bien qu'il ne soit plus parmi les jurés possibles.
    expect((await list().expect(200)).body).toEqual({
      data: [
        { teacherId: EXAMINER, teacher: rayan, allowed: false },
        { teacherId: PRESIDENT, teacher: lina, allowed: true },
      ],
    });

    const restored = await put(EXAMINER, { allowed: true }).expect(200);
    expect(restored.body).toEqual({ teacherId: EXAMINER, teacher: rayan, allowed: true });
    expect(await prisma.juryEligibilite.findMany({ orderBy: { teacherId: 'asc' } })).toEqual([
      { teacherId: EXAMINER, autorise: true },
      { teacherId: PRESIDENT, autorise: true },
    ]);

    const journal = await journalSince(before);
    expect(journal.map((e) => [e.personId, e.categorie, e.action, e.objet, e.detail])).toEqual([
      [ADMIN, 'PARAMETRE', 'Juré retiré', EXAMINER, null],
      [ADMIN, 'PARAMETRE', 'Juré autorisé', PRESIDENT, null],
      [ADMIN, 'PARAMETRE', 'Juré autorisé', EXAMINER, null],
    ]);
  });

  it("liste des décisions, référentiel injoignable : noms null, jamais d'erreur", async () => {
    await put(EXAMINER, { allowed: false }).expect(200);
    referentiel.unavailable = true;

    expect((await list().expect(200)).body).toEqual({
      data: [
        {
          teacherId: EXAMINER,
          teacher: { id: EXAMINER, firstName: null, lastName: null },
          allowed: false,
        },
      ],
    });
  });

  it('enseignant inconnu du référentiel → 404, rien enregistré', async () => {
    const res = await put('ens-0999', { allowed: false }).expect(404);
    expect(res.body).toEqual({
      code: 'RESOURCE_NOT_FOUND',
      message: "Cet enseignant n'existe pas dans le référentiel.",
    });
    expect(await prisma.juryEligibilite.count()).toBe(0);
  });

  it('référentiel injoignable → 503 SERVICE_UNAVAILABLE (pas 404), rien enregistré', async () => {
    referentiel.unavailable = true;
    const before = await maxJournalId();

    const res = await put(EXAMINER, { allowed: false }).expect(503);

    expect(res.body).toEqual({
      code: 'SERVICE_UNAVAILABLE',
      message:
        "Le référentiel est injoignable : l'enseignant ne peut pas être vérifié, réessayez plus tard.",
    });
    expect(await prisma.juryEligibilite.count()).toBe(0);
    expect(await journalSince(before)).toEqual([]);
  });
});
