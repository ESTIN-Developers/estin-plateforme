import { Logger, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PfePrismaService } from '../database/pfe-prisma.service.js';
import { createPfeTestApp } from '../testing/create-pfe-test-app.js';
import { FakeReferentiel } from '../testing/fake-referentiel.js';
import { createPfeTestDatabase, type PfeTestDatabase } from '../testing/pfe-test-database.js';

/**
 * Salles ouvertes aux soutenances (R18, R28 ; ancien `Salle.disponible` et
 * code:apps/api/src/modules/soutenance/planning.service.ts `salles`, `modifierSalle`), sur une vraie
 * base : les salles en service du référentiel (P2), et la décision de la scolarité
 * (`salles_disponibilite`) ; une salle sans ligne est ouverte par défaut.
 */

const API = '/api/v1/pfe';
const ADMIN = 'adm-0001';

describe('salles ouvertes aux soutenances (base réelle)', () => {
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
    await prisma.disponibiliteSalle.deleteMany();
    referentiel.rooms.clear();
    referentiel.unavailable = false;
    referentiel.addRooms(
      { id: 'sal-c102', label: 'Salle C102', capacity: 20 },
      { id: 'sal-a1', label: 'Amphi A', capacity: 200 },
      { id: 'sal-c101', label: 'Salle C101', capacity: 30 },
    );
    vi.restoreAllMocks();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  const admin = () => ({ Authorization: `Bearer ${tokenFor(ADMIN)}` });
  const list = () => request(app.getHttpServer()).get(`${API}/rooms-availability`).set(admin());
  const put = (roomId: string, body: object) =>
    request(app.getHttpServer()).put(`${API}/rooms-availability/${roomId}`).set(admin()).send(body);
  const maxJournalId = async () =>
    (await prisma.journalEntry.aggregate({ _max: { id: true } }))._max.id ?? 0;
  const journalSince = (before: number) =>
    prisma.journalEntry.findMany({ where: { id: { gt: before } }, orderBy: { id: 'asc' } });

  const view = (roomId: string, label: string | null, capacity: number | null, more = {}) => ({
    roomId,
    label,
    capacity,
    available: true,
    equipment: null,
    remark: null,
    ...more,
  });

  it('liste les salles en service du référentiel, ouvertes par défaut, par libellé', async () => {
    const res = await list().expect(200);
    expect(res.body).toEqual({
      data: [
        view('sal-a1', 'Amphi A', 200),
        view('sal-c101', 'Salle C101', 30),
        view('sal-c102', 'Salle C102', 20),
      ],
    });
  });

  it('ferme puis rouvre une salle ; la décision est journalisée', async () => {
    const before = await maxJournalId();

    const closed = await put('sal-c102', { available: false, remark: 'En travaux' }).expect(200);
    expect(closed.body).toEqual(
      view('sal-c102', 'Salle C102', 20, { available: false, remark: 'En travaux' }),
    );
    expect((await list().expect(200)).body.data[2]).toEqual(closed.body);

    const reopened = await put('sal-c102', {
      available: true,
      equipment: 'Vidéoprojecteur',
      remark: '',
    }).expect(200);
    expect(reopened.body).toEqual(
      view('sal-c102', 'Salle C102', 20, { equipment: 'Vidéoprojecteur' }),
    );
    expect(
      await prisma.disponibiliteSalle.findUniqueOrThrow({ where: { roomId: 'sal-c102' } }),
    ).toEqual({
      roomId: 'sal-c102',
      disponible: true,
      equipement: 'Vidéoprojecteur',
      remarque: null,
    });

    const journal = await journalSince(before);
    expect(journal.map((e) => [e.personId, e.categorie, e.action, e.objet, e.detail])).toEqual([
      [ADMIN, 'PARAMETRE', 'Salle modifiée', 'sal-c102', 'Fermée aux soutenances : En travaux'],
      [ADMIN, 'PARAMETRE', 'Salle modifiée', 'sal-c102', 'Ouverte aux soutenances'],
    ]);
  });

  it('référentiel injoignable → 503 SERVICE_UNAVAILABLE (pas 404), rien enregistré', async () => {
    referentiel.unavailable = true;
    const before = await maxJournalId();

    const res = await put('sal-c101', { available: false }).expect(503);

    expect(res.body).toEqual({
      code: 'SERVICE_UNAVAILABLE',
      message:
        'Le référentiel est injoignable : la salle ne peut pas être vérifiée, réessayez plus tard.',
    });
    expect(await prisma.disponibiliteSalle.count()).toBe(0);
    expect(await journalSince(before)).toEqual([]);
  });

  it('salle inconnue du référentiel → 404, rien enregistré', async () => {
    const res = await put('sal-z99', { available: true }).expect(404);
    expect(res.body).toEqual({
      code: 'RESOURCE_NOT_FOUND',
      message: "Cette salle n'existe pas dans le référentiel.",
    });
    expect(await prisma.disponibiliteSalle.count()).toBe(0);
  });

  it('référentiel injoignable : les salles déclarées, sans libellé ; une salle déclarée hors liste reste visible', async () => {
    await prisma.disponibiliteSalle.createMany({
      data: [
        { roomId: 'sal-c101', disponible: false, remarque: 'En travaux' },
        { roomId: 'sal-old', disponible: true },
      ],
    });

    const listed = await list().expect(200);
    expect(listed.body.data).toEqual([
      view('sal-a1', 'Amphi A', 200),
      view('sal-c101', 'Salle C101', 30, { available: false, remark: 'En travaux' }),
      view('sal-c102', 'Salle C102', 20),
      view('sal-old', null, null),
    ]);

    referentiel.unavailable = true;
    const down = await list().expect(200);
    expect(down.body.data).toEqual([
      view('sal-c101', null, null, { available: false, remark: 'En travaux' }),
      view('sal-old', null, null),
    ]);
  });
});
