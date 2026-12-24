import { Logger, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, localDay, pfeTimeZone } from '../common/dates.js';
import type { PfePrismaService } from '../database/pfe-prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { createPfeTestApp } from '../testing/create-pfe-test-app.js';
import { FakeReferentiel } from '../testing/fake-referentiel.js';
import { waitForLockWait } from '../testing/lock-wait.js';
import { createPfeTestDatabase, type PfeTestDatabase } from '../testing/pfe-test-database.js';

/**
 * Règles de l'ancienne campagne (code:apps/api/src/modules/campagne/campagne.service.ts) et des
 * plages de soutenance (code:apps/api/src/modules/soutenance/planning.service.ts), sur une vraie base
 * (base jetable, `pnpm --filter @estin/pfe-backend test:db`), à travers l'API du module.
 *
 * Invariants de l'ancien service (il n'a aucune route pour ouvrir une campagne : « une seule campagne
 * ouverte à la fois » n'y est pas une opération, c'est la règle de lecture ci-dessous) :
 * - I1 la campagne en cours est la campagne active ; une campagne close n'est ni lue ni modifiée ;
 * - I2 calendrier cohérent : candidatures ouvertes au plus tôt à la publication des sujets, clôture
 *   après l'ouverture, minimum de sujets par enseignant au plus égal au maximum ;
 * - I3 plages : fin après le début, pas de chevauchement le même jour, pas de suppression d'une plage
 *   où une soutenance est programmée.
 */

const API = '/api/v1/pfe/campaigns';
const ADMIN = 'adm-0001';
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
/** Instant en heure d'Alger (UTC+1, sans heure d'été), comme le jeu de démonstration. */
const algiers = (iso: string, time: string) => new Date(`${iso}T${time}:00.000+01:00`);

const CAMPAIGN_INPUT = {
  proposalsDeadline: '2026-11-30',
  subjectsPublication: '2026-12-07',
  applicationsOpening: '2026-12-07',
  applicationsClosing: '2027-01-15',
  maxApplicationsPerStudent: 4,
  minSubjectsPerTeacher: 1,
  maxSubjectsPerTeacher: 5,
  maxStudentsPerSubject: 3,
  defenseDurationMinutes: 45,
  maxThesisSizeMb: 30,
  maxDocumentSizeMb: 5,
  documentReplacementAllowed: false,
};

describe('campagnes et plages de soutenance (base réelle)', () => {
  let db: PfeTestDatabase;
  let app: INestApplication;
  let prisma: PfePrismaService;
  let tokenFor: (personId: string) => string;
  /** Référentiel P2 en mémoire : ses salles en service sont celles de GET /core-data/rooms. */
  const referentiel = new FakeReferentiel();
  const p2Room = (id: string) => ({ id, label: `Salle ${id}`, capacity: 30 });
  const previousUrl = process.env['PFE_DATABASE_URL'];
  const today = localDay(new Date(), pfeTimeZone());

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
    // Le journal est en ajout seul (déclencheur) : il n'est jamais vidé.
    await prisma.juryMembre.deleteMany();
    await prisma.soutenance.deleteMany();
    await prisma.affectation.deleteMany();
    await prisma.sujet.deleteMany();
    await prisma.plageSoutenance.deleteMany();
    await prisma.disponibiliteSalle.deleteMany();
    await prisma.campagne.deleteMany();
    referentiel.rooms.clear();
    referentiel.unavailable = false;
    vi.restoreAllMocks();
  });

  type Method = 'get' | 'put' | 'post' | 'delete';
  const call = (method: Method, path: string, body?: object, personId = ADMIN) => {
    const req = request(app.getHttpServer())
      [method](`${API}${path}`)
      .set('Authorization', `Bearer ${tokenFor(personId)}`);
    return body ? req.send(body) : req;
  };

  /** Campagne 2026-2027 active (dates du jeu de démonstration), et une campagne 2025-2026 close. */
  async function campaigns(active: Partial<Prisma.CampagneCreateInput> = {}) {
    const closed = await prisma.campagne.create({
      data: {
        annee: '2025-2026',
        active: false,
        finPropositions: day('2025-11-30'),
        publicationSujets: day('2025-12-07'),
        ouvertureCandidatures: day('2025-12-07'),
        clotureCandidatures: day('2026-01-15'),
      },
    });
    const current = await prisma.campagne.create({
      data: {
        annee: '2026-2027',
        active: true,
        finPropositions: day('2026-11-30'),
        publicationSujets: day('2026-12-07'),
        ouvertureCandidatures: day('2026-12-07'),
        clotureCandidatures: day('2027-01-15'),
        ...active,
      },
    });
    return { closed, current };
  }

  let defenseCounter = 0;
  /** Soutenance programmée (sujet + affectation + soutenance), identifiants seulement. */
  async function scheduleDefense(
    campagneId: number,
    studentId: string,
    roomId: string,
    start: Date,
    minutes = 60,
  ) {
    const affectation = await assignment(campagneId, studentId);
    return prisma.soutenance.create({
      data: defenseData(affectation.id, roomId, start, minutes),
    });
  }

  /** Affectation d'un étudiant à un nouveau sujet validé (identifiants seulement). */
  async function assignment(campagneId: number, studentId: string) {
    defenseCounter += 1;
    const sujet = await prisma.sujet.create({
      data: {
        ref: `PFE-2027-${String(defenseCounter).padStart(3, '0')}`,
        campagneId,
        teacherId: 'ens-0010',
        titre: 'Sujet de test',
        domaine: 'Génie logiciel',
        description: 'Description',
        problematique: 'Problématique',
        competences: 'Compétences',
        capacite: 1,
        statut: 'VALIDE',
      },
    });
    return prisma.affectation.create({
      data: { studentId, sujetId: sujet.id, affecteParId: 'ens-0010' },
    });
  }

  /** Soutenance d'une affectation (ligne à créer), cote d'après le compteur des sujets. */
  const defenseData = (affectationId: number, roomId: string, start: Date, minutes = 60) => ({
    ref: `S-${String(defenseCounter).padStart(4, '0')}`,
    affectationId,
    roomId,
    debut: start,
    fin: new Date(start.getTime() + minutes * 60_000),
    programmeeParId: ADMIN,
  });

  /**
   * Transaction qui tient le verrou du planning (comme une programmation de soutenance, R36) et
   * n'écrit qu'après `release()` : `isLocked` est résolue une fois le verrou pris.
   */
  function holdPlanningLock(write: (tx: Prisma.TransactionClient) => Promise<unknown>) {
    let locked!: () => void;
    const isLocked = new Promise<void>((resolve) => (locked = resolve));
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const done = prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(2002::int, 0)`;
        locked();
        await gate;
        await write(tx);
      },
      { timeout: 30_000 },
    );
    return { isLocked, release, done };
  }

  const lastJournalEntry = (action: string) =>
    prisma.journalEntry.findFirst({ where: { action }, orderBy: { id: 'desc' } });

  // ------------------------------------------------------------------ Campagne en cours

  describe('campagne en cours (I1)', () => {
    it("GET current : la campagne active, au format du contrat ; la campagne close n'est jamais renvoyée", async () => {
      const { current } = await campaigns({
        finPropositions: day(addDays(today, -10)),
        publicationSujets: day(addDays(today, -3)),
        ouvertureCandidatures: day(addDays(today, -3)),
        clotureCandidatures: day(addDays(today, 20)),
      });

      for (const personId of ['etu-0083', 'ens-0010', 'ens-0009', ADMIN]) {
        const res = await call('get', '/current', undefined, personId);
        expect(res.status).toBe(200);
        expect(res.body).toEqual({
          id: current.id,
          year: 2027,
          status: 'open',
          currentPhase: 'applications',
          proposalsDeadline: addDays(today, -10),
          subjectsPublication: addDays(today, -3),
          applicationsOpening: addDays(today, -3),
          applicationsClosing: addDays(today, 20),
          maxApplicationsPerStudent: 3,
          minSubjectsPerTeacher: 2,
          maxSubjectsPerTeacher: 3,
          maxStudentsPerSubject: 2,
          defenseDurationMinutes: 60,
          maxThesisSizeMb: 20,
          maxDocumentSizeMb: 10,
          documentReplacementAllowed: true,
        });
      }
    });

    it('sans campagne active → 404 RESOURCE_NOT_FOUND (une campagne close ne la remplace pas)', async () => {
      await prisma.campagne.create({
        data: {
          annee: '2025-2026',
          active: false,
          finPropositions: day('2025-11-30'),
          publicationSujets: day('2025-12-07'),
          ouvertureCandidatures: day('2025-12-07'),
          clotureCandidatures: day('2026-01-15'),
        },
      });

      const res = await call('get', '/current', undefined, 'etu-0083');
      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        code: 'RESOURCE_NOT_FOUND',
        message: "Aucune campagne PFE n'est ouverte. La scolarité doit d'abord la préparer.",
      });
      expect((await call('put', '/current', CAMPAIGN_INPUT)).status).toBe(404);
    });

    it('currentPhase suit le calendrier et le premier jour de soutenance', async () => {
      const { current } = await campaigns();
      const phaseWith = async (
        dates: [proposals: number, publication: number, opening: number, closing: number],
        firstSlotIn?: number,
      ) => {
        const [proposals, publication, opening, closing] = dates;
        await prisma.campagne.update({
          where: { id: current.id },
          data: {
            finPropositions: day(addDays(today, proposals)),
            publicationSujets: day(addDays(today, publication)),
            ouvertureCandidatures: day(addDays(today, opening)),
            clotureCandidatures: day(addDays(today, closing)),
          },
        });
        await prisma.plageSoutenance.deleteMany();
        if (firstSlotIn !== undefined) {
          await prisma.plageSoutenance.create({
            data: { date: day(addDays(today, firstSlotIn)), debut: '08:30', fin: '12:00' },
          });
          await prisma.plageSoutenance.create({
            data: { date: day(addDays(today, firstSlotIn + 5)), debut: '08:30', fin: '12:00' },
          });
        }
        return (await call('get', '/current')).body.currentPhase;
      };

      expect(await phaseWith([0, 5, 5, 20])).toBe('proposals');
      expect(await phaseWith([-1, 0, 2, 20])).toBe('review');
      expect(await phaseWith([-10, -3, 0, 20])).toBe('applications');
      expect(await phaseWith([-10, -3, -3, 0])).toBe('applications');
      expect(await phaseWith([-30, -20, -20, -1])).toBe('assignment');
      expect(await phaseWith([-30, -20, -20, -1], 10)).toBe('assignment');
      expect(await phaseWith([-30, -20, -20, -1], 0)).toBe('defenses');
      expect(await phaseWith([-60, -50, -50, -40], -3)).toBe('defenses');
    });
  });

  // ------------------------------------------------------------------ Modification

  describe('modification du calendrier et des règles (I1, I2)', () => {
    it("modifie la seule campagne active et l'inscrit au journal (identifiants seulement)", async () => {
      const { closed, current } = await campaigns();
      const closedBefore = await prisma.campagne.findUniqueOrThrow({ where: { id: closed.id } });

      const res = await call('put', '/current', CAMPAIGN_INPUT);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        id: current.id,
        year: 2027,
        status: 'open',
        ...CAMPAIGN_INPUT,
      });
      expect(await prisma.campagne.findUniqueOrThrow({ where: { id: current.id } })).toMatchObject({
        maxCandidatures: 4,
        minSujetsParEnseignant: 1,
        maxSujetsParEnseignant: 5,
        maxEtudiantsParSujet: 3,
        dureeSoutenanceMin: 45,
        tailleMaxMemoireMo: 30,
        tailleMaxDocumentMo: 5,
        remplacementAutorise: false,
      });
      expect(await prisma.campagne.findUniqueOrThrow({ where: { id: closed.id } })).toEqual(
        closedBefore,
      );

      expect(await lastJournalEntry('Paramètres de la campagne modifiés')).toMatchObject({
        personId: ADMIN,
        categorie: 'PARAMETRE',
        objet: 'Campagne 2026-2027',
        cote: null,
        detail: 'Candidatures du 7 décembre 2026 au 15 janvier 2027',
      });
    });

    it('dates incohérentes et minimum au-dessus du maximum → 422, rien ne change', async () => {
      const { current } = await campaigns();
      const before = await prisma.campagne.findUniqueOrThrow({ where: { id: current.id } });

      const res = await call('put', '/current', {
        ...CAMPAIGN_INPUT,
        subjectsPublication: '2026-12-10',
        applicationsOpening: '2026-12-09',
        applicationsClosing: '2026-12-09',
        minSubjectsPerTeacher: 4,
        maxSubjectsPerTeacher: 3,
      });

      expect(res.status).toBe(422);
      expect(res.body).toEqual({
        code: 'VALIDATION_FAILED',
        message: 'Les candidatures ne peuvent pas ouvrir avant la publication des sujets.',
        detail: {
          fields: [
            {
              path: 'applicationsOpening',
              rule: 'NOT_BEFORE_SUBJECTS_PUBLICATION',
              message: 'Les candidatures ne peuvent pas ouvrir avant la publication des sujets.',
            },
            {
              path: 'applicationsClosing',
              rule: 'AFTER_APPLICATIONS_OPENING',
              message: 'La clôture doit être après le 9 décembre 2026.',
            },
            {
              path: 'minSubjectsPerTeacher',
              rule: 'NOT_ABOVE_MAXIMUM',
              message: 'Le minimum de sujets ne peut pas dépasser le maximum.',
            },
          ],
        },
      });
      expect(await prisma.campagne.findUniqueOrThrow({ where: { id: current.id } })).toEqual(
        before,
      );
    });

    it('LOG-5 : propositions qui finissent après la publication et l’ouverture des candidatures → 422, rien ne change', async () => {
      const { current } = await campaigns();
      const before = await prisma.campagne.findUniqueOrThrow({ where: { id: current.id } });

      const res = await call('put', '/current', {
        ...CAMPAIGN_INPUT,
        proposalsDeadline: '2027-02-16',
        subjectsPublication: '2026-12-15',
        applicationsOpening: '2026-12-15',
        applicationsClosing: '2027-01-07',
      });

      expect(res.status).toBe(422);
      expect(res.body.detail.fields).toEqual([
        {
          path: 'subjectsPublication',
          rule: 'NOT_BEFORE_PROPOSALS_DEADLINE',
          message:
            'La publication des sujets ne peut pas précéder la fin des propositions (16 février 2027).',
        },
      ]);
      expect(await prisma.campagne.findUniqueOrThrow({ where: { id: current.id } })).toEqual(
        before,
      );
      // Publication le jour de la fin des propositions : accepté.
      const sameDay = await call('put', '/current', {
        ...CAMPAIGN_INPUT,
        proposalsDeadline: '2026-12-07',
      });
      expect(sameDay.status).toBe(200);
    });

    it('les candidatures peuvent ouvrir le jour de la publication ; minimum = maximum accepté', async () => {
      await campaigns();
      const res = await call('put', '/current', {
        ...CAMPAIGN_INPUT,
        subjectsPublication: '2026-12-09',
        applicationsOpening: '2026-12-09',
        applicationsClosing: '2026-12-10',
        minSubjectsPerTeacher: 3,
        maxSubjectsPerTeacher: 3,
      });
      expect(res.status).toBe(200);
    });
  });

  // ------------------------------------------------------------------ Plages de soutenance

  describe('plages de soutenance (I3)', () => {
    it("ouvre une plage (201) et l'inscrit au journal", async () => {
      await campaigns();

      const res = await call('post', '/current/defense-slots', {
        date: '2027-06-15',
        start: '08:30',
        end: '12:00',
      });

      expect(res.status).toBe(201);
      expect(res.body).toEqual({
        id: expect.any(Number),
        date: '2027-06-15',
        start: '08:30',
        end: '12:00',
        defenseCount: 0,
      });
      expect(await prisma.plageSoutenance.count()).toBe(1);
      expect(await lastJournalEntry('Plage de soutenances ajoutée')).toMatchObject({
        personId: ADMIN,
        categorie: 'PARAMETRE',
        objet: '15 juin 2027',
        detail: '08:30 – 12:00',
      });
    });

    it("l'heure de fin doit suivre l'heure de début → 422", async () => {
      await campaigns();
      for (const end of ['08:30', '08:00']) {
        const res = await call('post', '/current/defense-slots', {
          date: '2027-06-15',
          start: '08:30',
          end,
        });
        expect(res.status).toBe(422);
        expect(res.body.detail.fields).toEqual([
          {
            path: 'end',
            rule: 'AFTER_START',
            message: "L'heure de fin doit suivre l'heure de début.",
          },
        ]);
      }
      expect(await prisma.plageSoutenance.count()).toBe(0);
    });

    it("LOG-6 : une plage passée → 422 sur date ; aujourd'hui : acceptée", async () => {
      await campaigns();
      const past = await call('post', '/current/defense-slots', {
        date: addDays(today, -1),
        start: '08:00',
        end: '10:00',
      });
      expect(past.status).toBe(422);
      expect(past.body).toEqual({
        code: 'VALIDATION_FAILED',
        message: "La plage doit être aujourd'hui ou à une date à venir.",
        detail: {
          fields: [
            {
              path: 'date',
              rule: 'NOT_IN_PAST',
              message: "La plage doit être aujourd'hui ou à une date à venir.",
            },
          ],
        },
      });
      expect(await prisma.plageSoutenance.count()).toBe(0);

      const res = await call('post', '/current/defense-slots', {
        date: today,
        start: '22:00',
        end: '23:00',
      });
      expect(res.status).toBe(201);
    });

    it('une plage qui en chevauche une autre le même jour → 409 ; contiguë ou un autre jour : acceptée', async () => {
      await campaigns();
      const slot = (date: string, start: string, end: string) =>
        call('post', '/current/defense-slots', { date, start, end });

      expect((await slot('2027-06-15', '08:30', '12:00')).status).toBe(201);

      for (const [start, end] of [
        ['08:30', '12:00'],
        ['11:00', '13:00'],
        ['08:00', '09:00'],
        ['09:00', '10:00'],
        ['07:00', '13:00'],
      ] as const) {
        const res = await slot('2027-06-15', start, end);
        expect(res.status, `${start}–${end}`).toBe(409);
        expect(res.body).toEqual({
          code: 'RESOURCE_CONFLICT',
          message: 'Cette plage chevauche celle de 08:30 à 12:00 le même jour.',
          detail: { date: '2027-06-15', start: '08:30', end: '12:00' },
        });
      }

      expect((await slot('2027-06-15', '12:00', '13:00')).status).toBe(201);
      expect((await slot('2027-06-15', '07:30', '08:30')).status).toBe(201);
      expect((await slot('2027-06-16', '08:30', '12:00')).status).toBe(201);
      expect(await prisma.plageSoutenance.count()).toBe(4);
    });

    it('ouverture sous le verrou du planning : attend, puis voit la plage ouverte entre-temps → 409', async () => {
      await campaigns();
      // Une autre ouverture tient le verrou du planning et ouvre 08:00–10:00 le même jour.
      const holder = holdPlanningLock((tx) =>
        tx.plageSoutenance.create({
          data: { date: day('2027-06-15'), debut: '08:00', fin: '10:00' },
        }),
      );
      await holder.isLocked;

      let finished = false;
      const pending = call('post', '/current/defense-slots', {
        date: '2027-06-15',
        start: '09:00',
        end: '11:00',
      }).then((res) => {
        finished = true;
        return res;
      });
      // Bloquée par un verrou de PostgreSQL (et pas seulement lente) avant la libération.
      await waitForLockWait(prisma);
      expect(finished).toBe(false);

      holder.release();
      await holder.done;
      const res = await pending;
      expect(res.status).toBe(409);
      expect(res.body.message).toBe('Cette plage chevauche celle de 08:00 à 10:00 le même jour.');
      expect(await prisma.plageSoutenance.count()).toBe(1);
    });

    it('liste par jour : plages triées, soutenances par plage, créneaux libres (durée et salles ouvertes)', async () => {
      const { current } = await campaigns();
      referentiel.addRooms(p2Room('sal-c101'), p2Room('sal-c102'));
      await prisma.disponibiliteSalle.createMany({
        data: [
          { roomId: 'sal-c101', disponible: true },
          { roomId: 'sal-c102', disponible: false },
        ],
      });
      const afternoon = await prisma.plageSoutenance.create({
        data: { date: day('2027-06-15'), debut: '14:00', fin: '15:30' },
      });
      const morning = await prisma.plageSoutenance.create({
        data: { date: day('2027-06-15'), debut: '08:30', fin: '12:00' },
      });
      const nextDay = await prisma.plageSoutenance.create({
        data: { date: day('2027-06-16'), debut: '09:00', fin: '10:00' },
      });
      await scheduleDefense(current.id, 'etu-0083', 'sal-c101', algiers('2027-06-15', '09:00'));
      // Soutenance un jour sans plage : le jour figure dans la liste, sans plage ni créneau.
      await scheduleDefense(current.id, 'etu-0001', 'sal-c101', algiers('2027-06-17', '10:00'));

      const res = await call('get', '/current/defense-slots');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        data: [
          {
            date: '2027-06-15',
            slots: [
              { id: morning.id, date: '2027-06-15', start: '08:30', end: '12:00', defenseCount: 1 },
              {
                id: afternoon.id,
                date: '2027-06-15',
                start: '14:00',
                end: '15:30',
                defenseCount: 0,
              },
            ],
            freeTimeSlots: [
              { start: '08:30', end: '09:30', free: false },
              { start: '09:00', end: '10:00', free: false },
              { start: '09:30', end: '10:30', free: false },
              { start: '10:00', end: '11:00', free: true },
              { start: '10:30', end: '11:30', free: true },
              { start: '11:00', end: '12:00', free: true },
              { start: '14:00', end: '15:00', free: true },
              { start: '14:30', end: '15:30', free: true },
            ],
          },
          {
            date: '2027-06-16',
            slots: [
              { id: nextDay.id, date: '2027-06-16', start: '09:00', end: '10:00', defenseCount: 0 },
            ],
            freeTimeSlots: [{ start: '09:00', end: '10:00', free: true }],
          },
          { date: '2027-06-17', slots: [], freeTimeSlots: [] },
        ],
      });
    });

    describe('salles ouvertes aux soutenances (créneaux libres)', () => {
      /** Une plage 08:30–10:00 (départs 08:30 et 09:00) et une soutenance 08:30–09:30 en sal-c101. */
      async function oneBusyRoom() {
        const { current } = await campaigns();
        await prisma.plageSoutenance.create({
          data: { date: day('2027-06-15'), debut: '08:30', fin: '10:00' },
        });
        await scheduleDefense(current.id, 'etu-0083', 'sal-c101', algiers('2027-06-15', '08:30'));
      }
      const freeTimeSlots = async () =>
        (await call('get', '/current/defense-slots')).body.data[0].freeTimeSlots;

      it('une salle de P2 sans ligne de disponibilité est ouverte ; une salle marquée indisponible ne compte pas', async () => {
        await oneBusyRoom();
        referentiel.addRooms(p2Room('sal-c101'), p2Room('sal-c102'));
        await prisma.disponibiliteSalle.create({ data: { roomId: 'sal-c102', disponible: false } });

        // sal-c101 occupée, sal-c102 fermée : aucun créneau libre.
        expect(await freeTimeSlots()).toEqual([
          { start: '08:30', end: '09:30', free: false },
          { start: '09:00', end: '10:00', free: false },
        ]);

        // sal-c103 : salle en service dans P2, sans ligne → ouverte par défaut.
        referentiel.addRooms(p2Room('sal-c103'));
        expect(await freeTimeSlots()).toEqual([
          { start: '08:30', end: '09:30', free: true },
          { start: '09:00', end: '10:00', free: true },
        ]);

        // Une salle déclarée ouverte mais absente de P2 (hors service) ne compte pas.
        referentiel.rooms.delete('sal-c103');
        await prisma.disponibiliteSalle.create({ data: { roomId: 'sal-c999', disponible: true } });
        expect((await freeTimeSlots()).map((slot: { free: boolean }) => slot.free)).toEqual([
          false,
          false,
        ]);
      });

      it('P2 injoignable : repli sur les salles déclarées ouvertes, un avertissement', async () => {
        await oneBusyRoom();
        referentiel.addRooms(p2Room('sal-c101'), p2Room('sal-c103'));
        await prisma.disponibiliteSalle.createMany({
          data: [
            { roomId: 'sal-c101', disponible: true },
            { roomId: 'sal-c102', disponible: false },
          ],
        });
        referentiel.unavailable = true;
        const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

        // Repli : seule sal-c101 (déclarée ouverte, occupée) ; sal-c103 de P2 n'est pas connue.
        const res = await call('get', '/current/defense-slots');
        expect(res.status).toBe(200);
        expect(res.body.data[0].freeTimeSlots).toEqual([
          { start: '08:30', end: '09:30', free: false },
          { start: '09:00', end: '10:00', free: false },
        ]);
        expect(warn).toHaveBeenCalledTimes(1);
        expect(String(warn.mock.calls[0]?.[0])).toContain('salles déclarées ouvertes');

        // Une salle déclarée ouverte et libre rend les créneaux libres pendant le repli.
        await prisma.disponibiliteSalle.create({ data: { roomId: 'sal-c104', disponible: true } });
        expect((await freeTimeSlots()).map((slot: { free: boolean }) => slot.free)).toEqual([
          true,
          true,
        ]);
      });
    });

    it("supprime une plage sans soutenance (204) et l'inscrit au journal", async () => {
      await campaigns();
      const slot = await prisma.plageSoutenance.create({
        data: { date: day('2027-06-15'), debut: '08:30', fin: '12:00' },
      });

      const res = await call('delete', `/current/defense-slots/${slot.id}`);

      expect(res.status).toBe(204);
      expect(await prisma.plageSoutenance.count()).toBe(0);
      expect(await lastJournalEntry('Plage de soutenances supprimée')).toMatchObject({
        personId: ADMIN,
        categorie: 'PARAMETRE',
        objet: '15 juin 2027',
        detail: '08:30 – 12:00',
      });
    });

    it('refuse de supprimer une plage où une soutenance est programmée → 409', async () => {
      const { current } = await campaigns();
      const slot = await prisma.plageSoutenance.create({
        data: { date: day('2027-06-15'), debut: '08:30', fin: '12:00' },
      });
      await scheduleDefense(current.id, 'etu-0083', 'sal-c101', algiers('2027-06-15', '09:00'));

      const one = await call('delete', `/current/defense-slots/${slot.id}`);
      expect(one.status).toBe(409);
      expect(one.body).toEqual({
        code: 'RESOURCE_CONFLICT',
        message: "1 soutenance est programmée dans cette plage : déplacez-la d'abord.",
        detail: { defenseCount: 1 },
      });

      // Une soutenance qui déborde sur la plage la rend aussi occupée.
      await scheduleDefense(current.id, 'etu-0001', 'sal-c102', algiers('2027-06-15', '11:30'));
      const two = await call('delete', `/current/defense-slots/${slot.id}`);
      expect(two.status).toBe(409);
      expect(two.body.message).toBe(
        "2 soutenances sont programmées dans cette plage : déplacez-les d'abord.",
      );
      expect(await prisma.plageSoutenance.count()).toBe(1);
    });

    it('suppression sous le verrou du planning : attend la programmation en cours, puis 409', async () => {
      const { current } = await campaigns();
      const slot = await prisma.plageSoutenance.create({
        data: { date: day('2027-06-15'), debut: '08:30', fin: '12:00' },
      });
      const affectation = await assignment(current.id, 'etu-0083');
      // Une programmation tient le verrou du planning, a vu la plage et écrit sa soutenance.
      const holder = holdPlanningLock((tx) =>
        tx.soutenance.create({
          data: defenseData(affectation.id, 'sal-c101', algiers('2027-06-15', '09:00')),
        }),
      );
      await holder.isLocked;

      let finished = false;
      const pending = call('delete', `/current/defense-slots/${slot.id}`).then((res) => {
        finished = true;
        return res;
      });
      // Bloquée par un verrou de PostgreSQL (et pas seulement lente) avant la libération.
      await waitForLockWait(prisma);
      expect(finished).toBe(false);

      holder.release();
      await holder.done;
      const res = await pending;
      expect(res.status).toBe(409);
      expect(res.body.detail).toEqual({ defenseCount: 1 });
      expect(await prisma.plageSoutenance.count()).toBe(1);
    });

    it('plage inconnue → 404', async () => {
      await campaigns();
      const res = await call('delete', '/current/defense-slots/999');
      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        code: 'RESOURCE_NOT_FOUND',
        message: "Cette plage n'existe pas.",
      });
    });

    it('campaignId : `current` ou la campagne active ; inconnue → 404 ; close → 404 en lecture, 409 PFE_CAMPAIGN_CLOSED en écriture', async () => {
      const { closed, current } = await campaigns();
      const slot = await prisma.plageSoutenance.create({
        data: { date: day('2027-06-15'), debut: '08:30', fin: '12:00' },
      });
      const input = { date: '2027-06-16', start: '08:30', end: '12:00' };

      expect((await call('get', `/${current.id}/defense-slots`)).body.data).toHaveLength(1);

      const unknown = current.id + closed.id + 100;
      expect((await call('get', `/${unknown}/defense-slots`)).status).toBe(404);
      expect((await call('post', `/${unknown}/defense-slots`, input)).status).toBe(404);
      expect((await call('delete', `/${unknown}/defense-slots/${slot.id}`)).status).toBe(404);

      const read = await call('get', `/${closed.id}/defense-slots`);
      expect(read.status).toBe(404);
      expect(read.body.code).toBe('RESOURCE_NOT_FOUND');
      for (const res of [
        await call('post', `/${closed.id}/defense-slots`, input),
        await call('delete', `/${closed.id}/defense-slots/${slot.id}`),
      ]) {
        expect(res.status).toBe(409);
        expect(res.body).toEqual({
          code: 'PFE_CAMPAIGN_CLOSED',
          message:
            'La campagne 2025-2026 est close : ses plages de soutenance ne se modifient plus.',
        });
      }
      expect(await prisma.plageSoutenance.count()).toBe(1);

      expect((await call('post', `/${current.id}/defense-slots`, input)).status).toBe(201);
      expect((await call('delete', `/${current.id}/defense-slots/${slot.id}`)).status).toBe(204);
    });
  });
});
