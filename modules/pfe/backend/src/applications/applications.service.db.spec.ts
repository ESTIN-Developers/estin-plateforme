import { Logger, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, localDay, pfeTimeZone } from '../common/dates.js';
import type { PfePrismaService } from '../database/pfe-prisma.service.js';
import type { Prisma, StatutCandidature, StatutSujet } from '../generated/prisma/client.js';
import { ENROLMENT_UNVERIFIED, NOT_FINAL_YEAR } from '../common/enrolment.js';
import type { Student, Teacher } from '../referentiel/referentiel.client.js';
import { createPfeTestApp } from '../testing/create-pfe-test-app.js';
import { FakeReferentiel } from '../testing/fake-referentiel.js';
import { createPfeTestDatabase, type PfeTestDatabase } from '../testing/pfe-test-database.js';

/**
 * Règles de l'ancien service des candidatures (code:apps/api/src/modules/candidature/candidature.service.ts :
 * `postuler`, `retirer`, `miennes`, `recues`, `accepter`, `refuser`) et cas « Candidatures et
 * affectations » de code:apps/api/test/parcours.e2e-spec.ts, sur une vraie base (base jetable,
 * `pnpm --filter @estin/pfe-backend test:db`), à travers l'API du module.
 *
 * Personnes : comptes de test de P1 (identifiants seulement ; les noms viennent du référentiel).
 */

const API = '/api/v1/pfe/applications';
const TEACHER = 'ens-0010';
const HEAD = 'ens-0009';
const OTHER_TEACHER = 'ens-0002';
const STUDENT = 'etu-0083';
const STUDENT_2 = 'etu-0001';
const STUDENT_3 = 'etu-0055';
const PROMOTION = 'pro-2026-3cs-ia';

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const today = localDay(new Date(), pfeTimeZone());
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const student = (id: string, firstName: string, lastName: string): Student => ({
  id,
  firstName,
  lastName,
  email: null,
  registrationNumber: '2022-0001',
  cohortId: PROMOTION,
  groupId: null,
  level: '3CS',
  departmentId: 'dep-0002',
  academicYearId: 'au-2026-2027',
  status: 'enrolled',
});

const teacher = (id: string, firstName: string, lastName: string): Teacher => ({
  id,
  firstName,
  lastName,
  email: null,
  departmentId: 'dep-0002',
  domains: [],
});

const STUDENT_NAMES = ['Karim', 'Ouali', 'Lina', 'Haddad', 'Sofiane', 'Brahimi'];

describe('candidatures (base réelle)', () => {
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
    // Le journal est en ajout seul (déclencheur) : il n'est jamais vidé.
    await prisma.notification.deleteMany();
    await prisma.document.deleteMany();
    await prisma.affectation.deleteMany();
    await prisma.candidature.deleteMany();
    await prisma.sujet.deleteMany();
    await prisma.campagne.deleteMany();
    referentiel.people.clear();
    referentiel.students.clear();
    referentiel.teachers.clear();
    referentiel.unavailable = false;
    referentiel.currentAcademicYearId = 'au-2026-2027';
    referentiel.addStudents(
      student(STUDENT, 'Karim', 'Ouali'),
      student(STUDENT_2, 'Lina', 'Haddad'),
      student(STUDENT_3, 'Sofiane', 'Brahimi'),
    );
    referentiel.addTeachers(
      teacher(TEACHER, 'Meriem', 'Lounis'),
      teacher(HEAD, 'Idir', 'Saidi'),
      teacher(OTHER_TEACHER, 'Rayan', 'Yahiaoui'),
    );
    vi.restoreAllMocks();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  const call = (method: 'get' | 'post', path: string, personId: string, body?: object) => {
    const req = request(app.getHttpServer())
      [method](`${API}${path}`)
      .set('Authorization', `Bearer ${tokenFor(personId)}`);
    return body ? req.send(body) : req;
  };

  /**
   * Campagne 2026-2027 active : candidatures ouvertes depuis hier, jusqu'à dans 20 jours ;
   * 3 candidatures en attente au plus. Plus une campagne 2025-2026 close.
   */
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
        finPropositions: day(addDays(today, -10)),
        publicationSujets: day(addDays(today, -1)),
        ouvertureCandidatures: day(addDays(today, -1)),
        clotureCandidatures: day(addDays(today, 20)),
        maxCandidatures: 3,
        ...active,
      },
    });
    return { closed, current };
  }

  let fixtureCounter = 0;
  /** Sujet posé directement en base (cote `FIX-…`), validé, 2 places, de TEACHER par défaut. */
  async function subject(
    campagneId: number,
    data: Partial<Prisma.SujetUncheckedCreateInput> & { statut?: StatutSujet } = {},
  ) {
    fixtureCounter += 1;
    return prisma.sujet.create({
      data: {
        ref: `FIX-${String(fixtureCounter).padStart(4, '0')}`,
        campagneId,
        teacherId: TEACHER,
        titre: `Sujet de test ${fixtureCounter}`,
        domaine: 'Génie logiciel',
        description: 'Description',
        problematique: 'Problématique',
        objectifs: ['Un prototype'],
        technologies: ['TypeScript'],
        competences: 'Programmation',
        capacite: 2,
        statut: 'VALIDE',
        ...data,
      },
    });
  }

  const application = (
    sujetId: number,
    studentId: string,
    statut: StatutCandidature = 'EN_ATTENTE',
    data: Partial<Prisma.CandidatureUncheckedCreateInput> = {},
  ) =>
    prisma.candidature.create({
      data: { sujetId, studentId, statut, promotionId: PROMOTION, ...data },
    });

  /** Plus grand identifiant du journal, à relever avant l'opération (le journal n'est jamais vidé). */
  const journalMark = async () =>
    (await prisma.journalEntry.aggregate({ _max: { id: true } }))._max.id ?? 0;
  const journalSince = (mark: number) =>
    prisma.journalEntry.findMany({ where: { id: { gt: mark } }, orderBy: { id: 'asc' } });

  const notices = async () =>
    (await prisma.notification.findMany({ orderBy: { id: 'asc' } })).map((n) => [
      n.personId,
      n.evenement,
      n.texte,
      n.lien,
    ]);

  /** Aucun nom de personne n'est écrit dans les avis ni dans le journal. */
  const expectNoNames = async (mark: number) => {
    const texts = [
      ...(await prisma.notification.findMany()).map((n) => n.texte),
      ...(await journalSince(mark)).flatMap((e) => [e.objet, e.detail ?? '']),
    ];
    for (const name of [...STUDENT_NAMES, 'Meriem', 'Lounis', 'Rayan', 'Yahiaoui']) {
      for (const text of texts) expect(text).not.toContain(name);
    }
  };

  // ------------------------------------------------------------------ Candidater

  describe('candidater', () => {
    it("enregistre la candidature : promotion relevée dans le référentiel, avis à l'encadrant sans nom, nom lu par la fiche de l'étudiant", async () => {
      const { current } = await campaigns();
      const s = await subject(current.id);
      const getPeople = vi.spyOn(referentiel, 'getPeople');
      const mark = await journalMark();

      const res = await call('post', '', STUDENT, { subjectRef: s.ref, message: '  Motivé.  ' });

      expect(res.status).toBe(201);
      expect(res.body).toEqual({
        id: expect.any(Number),
        status: 'pending',
        subject: {
          ref: s.ref,
          title: s.titre,
          domain: 'Génie logiciel',
          status: 'validated',
          supervisor: { id: TEACHER, firstName: 'Meriem', lastName: 'Lounis' },
          capacity: 2,
          placesLeft: 2,
          applicationCount: 1,
          updatedAt: expect.any(String),
        },
        student: { id: STUDENT, firstName: 'Karim', lastName: 'Ouali' },
        message: 'Motivé.',
        rejectionReason: null,
        createdAt: expect.any(String),
      });
      expect(
        await prisma.candidature.findUniqueOrThrow({
          where: { id: res.body.id },
          select: { studentId: true, promotionId: true, statut: true, message: true },
        }),
      ).toEqual({
        studentId: STUDENT,
        promotionId: PROMOTION,
        statut: 'EN_ATTENTE',
        message: 'Motivé.',
      });
      expect(await notices()).toEqual([
        [
          TEACHER,
          'CANDIDATURE_NOUVELLE',
          `Nouvelle candidature sur votre sujet ${s.ref}.`,
          `/pfe/enseignant/candidatures?sujet=${s.ref}`,
        ],
      ]);
      // Avec un jeton étudiant, P2 ne résout aucun etu- par la liste : seule sa propre fiche.
      for (const [ids] of getPeople.mock.calls) {
        expect(ids.filter((id) => id.startsWith('etu-'))).toEqual([]);
      }
      await expectNoNames(mark);
    });

    it('limite de candidatures → 422 PFE_APPLICATION_LIMIT_REACHED', async () => {
      const { current } = await campaigns();
      const pending = [
        await subject(current.id),
        await subject(current.id),
        await subject(current.id),
      ];
      for (const s of pending.slice(0, 2)) {
        expect((await call('post', '', STUDENT, { subjectRef: s.ref })).status).toBe(201);
      }
      // Une candidature refusée ne compte pas dans la limite.
      await application((await subject(current.id)).id, STUDENT, 'REFUSEE');
      expect((await call('post', '', STUDENT, { subjectRef: pending[2]?.ref })).status).toBe(201);

      const fourth = await subject(current.id);
      const res = await call('post', '', STUDENT, { subjectRef: fourth.ref });
      expect(res.status).toBe(422);
      expect(res.body).toEqual({
        code: 'PFE_APPLICATION_LIMIT_REACHED',
        message:
          "Vous avez déjà 3 candidatures en attente, le maximum fixé par l'école. Retirez-en une pour candidater ici.",
      });
      expect(await prisma.candidature.count({ where: { sujetId: fourth.id } })).toBe(0);
    });

    it("refuse la candidature d'un étudiant déjà affecté → 409 PFE_ALREADY_ASSIGNED", async () => {
      const { current } = await campaigns();
      const assigned = await subject(current.id);
      const other = await subject(current.id);
      await prisma.affectation.create({
        data: { studentId: STUDENT, sujetId: assigned.id, affecteParId: TEACHER },
      });

      const res = await call('post', '', STUDENT, { subjectRef: other.ref });
      expect(res.status).toBe(409);
      expect(res.body).toEqual({
        code: 'PFE_ALREADY_ASSIGNED',
        message: `Vous êtes déjà affecté au sujet ${assigned.ref} : les candidatures sont fermées pour vous.`,
      });
    });

    it('exige la lecture des conditions particulières (relues sur le sujet verrouillé)', async () => {
      const { current } = await campaigns();
      const s = await subject(current.id, { conditions: 'Stage à Alger, 6 mois.' });

      const refused = await call('post', '', STUDENT, { subjectRef: s.ref });
      expect(refused.status).toBe(422);
      expect(refused.body).toEqual({
        code: 'VALIDATION_FAILED',
        message: 'Confirmez que vous avez lu les conditions du sujet.',
        detail: {
          fields: [
            {
              path: 'conditionsAccepted',
              rule: 'REQUIRED',
              message: 'Confirmez que vous avez lu les conditions du sujet.',
            },
          ],
        },
      });
      expect(
        (await call('post', '', STUDENT, { subjectRef: s.ref, conditionsAccepted: false })).status,
      ).toBe(422);
      expect(
        (await call('post', '', STUDENT, { subjectRef: s.ref, conditionsAccepted: true })).status,
      ).toBe(201);
    });

    it("candidatures closes → 409 PFE_CAMPAIGN_CLOSED ; sujet inconnu, non publié ou d'une autre campagne → 404 ; candidature déjà envoyée → 409", async () => {
      const { closed: closedCampaign, current } = await campaigns({
        ouvertureCandidatures: day(addDays(today, -20)),
        clotureCandidatures: day(addDays(today, -1)),
      });
      const s = await subject(current.id);
      const closed = await call('post', '', STUDENT, { subjectRef: s.ref });
      expect(closed.status).toBe(409);
      expect(closed.body.code).toBe('PFE_CAMPAIGN_CLOSED');
      expect(closed.body.message).toMatch(/^Les candidatures sont closes depuis le /);

      await prisma.campagne.update({
        where: { id: current.id },
        data: { clotureCandidatures: day(addDays(today, 5)) },
      });
      const draft = await subject(current.id, { statut: 'SOUMIS' });
      const unknown = await call('post', '', STUDENT, { subjectRef: 'PFE-2027-999' });
      expect(unknown.status).toBe(404);
      expect(unknown.body).toEqual({
        code: 'RESOURCE_NOT_FOUND',
        message: "Ce sujet n'existe pas.",
      });
      expect((await call('post', '', STUDENT, { subjectRef: draft.ref })).status).toBe(404);
      // Sujet encore validé d'une campagne passée : il n'est pas au catalogue de la campagne en cours.
      const past = await subject(closedCampaign.id);
      expect((await call('post', '', STUDENT, { subjectRef: past.ref })).status).toBe(404);

      expect((await call('post', '', STUDENT, { subjectRef: s.ref })).status).toBe(201);
      const again = await call('post', '', STUDENT, { subjectRef: s.ref });
      expect(again.status).toBe(409);
      expect(again.body).toEqual({
        code: 'RESOURCE_CONFLICT',
        message:
          "Votre candidature à ce sujet est déjà enregistrée et attend la décision de l'encadrant.",
      });

      const full = await subject(current.id, { statut: 'CLOTURE' });
      const complete = await call('post', '', STUDENT, { subjectRef: full.ref });
      expect(complete.status).toBe(409);
      expect(complete.body.message).toBe(`Le sujet ${full.ref} est complet ou clôturé.`);

      // LOG-4 : avant la publication des sujets, un sujet validé n'existe pas pour un étudiant.
      await prisma.campagne.update({
        where: { id: current.id },
        data: {
          publicationSujets: day(addDays(today, 1)),
          ouvertureCandidatures: day(addDays(today, 1)),
        },
      });
      const hidden = await call('post', '', STUDENT_2, { subjectRef: s.ref });
      expect(hidden.status).toBe(404);
      expect(hidden.body).toEqual({
        code: 'RESOURCE_NOT_FOUND',
        message: "Ce sujet n'existe pas.",
      });

      await prisma.campagne.update({ where: { id: current.id }, data: { active: false } });
      expect((await call('post', '', STUDENT_2, { subjectRef: s.ref })).status).toBe(404);
    });

    it('une candidature retirée se réutilise : même ligne, de nouveau en attente', async () => {
      const { current } = await campaigns();
      const s = await subject(current.id);
      const withdrawn = await application(s.id, STUDENT, 'RETIREE', {
        motif: "Retirée par l'étudiant",
        message: 'Ancien message',
        promotionId: null,
      });

      const res = await call('post', '', STUDENT, { subjectRef: s.ref });
      expect(res.status).toBe(201);
      expect(res.body.id).toBe(withdrawn.id);
      expect(res.body).toMatchObject({ status: 'pending', message: null, rejectionReason: null });
      expect(
        await prisma.candidature.findUniqueOrThrow({
          where: { id: withdrawn.id },
          select: { statut: true, motif: true, message: true, promotionId: true, decideeLe: true },
        }),
      ).toEqual({
        statut: 'EN_ATTENTE',
        motif: null,
        message: null,
        promotionId: PROMOTION,
        decideeLe: null,
      });
    });

    it("R46 : P2 injoignable → 503 SERVICE_UNAVAILABLE (inscription non vérifiée), rien n'est enregistré", async () => {
      const { current } = await campaigns();
      const s = await subject(current.id, { conditions: 'Stage à Alger' });
      referentiel.unavailable = true;

      // Avant même les conditions du sujet (non acceptées ici).
      const res = await call('post', '', STUDENT, { subjectRef: s.ref });
      expect(res.status).toBe(503);
      expect(res.body).toEqual({ code: 'SERVICE_UNAVAILABLE', message: ENROLMENT_UNVERIFIED });
      expect(await prisma.candidature.count()).toBe(0);
      expect(await notices()).toEqual([]);

      // Le sujet inconnu reste un 404, même sans le référentiel.
      expect((await call('post', '', STUDENT, { subjectRef: 'PFE-2027-999' })).status).toBe(404);
    });

    it("R46 : réservé aux étudiants de dernière année (3CS), inscrits cette année → sinon 403 PFE_NOT_IN_SCOPE, avant les conditions, rien n'est enregistré", async () => {
      const { current } = await campaigns();
      const s = await subject(current.id, { conditions: 'Stage à Alger' });
      const base = student(STUDENT_2, 'Lina', 'Haddad');
      const refused = async (profile: Partial<Student> | null, label: string) => {
        referentiel.students.delete(STUDENT_2);
        if (profile !== null) referentiel.addStudents({ ...base, ...profile });
        const res = await call('post', '', STUDENT_2, { subjectRef: s.ref });
        expect(res.status, label).toBe(403);
        expect(res.body, label).toEqual({ code: 'PFE_NOT_IN_SCOPE', message: NOT_FINAL_YEAR });
      };
      await refused({ level: '1CP', cohortId: 'pro-2026-1cp' }, '1CP');
      await refused({ level: '1CS', cohortId: 'pro-2026-1cs-cyb' }, '1CS');
      await refused({ status: 'suspended' }, '3CS suspendu');
      await refused({ status: 'graduated', academicYearId: 'au-2025-2026' }, '3CS diplômé');
      await refused({ academicYearId: 'au-2025-2026' }, "3CS d'une autre année");
      await refused(null, 'inconnu du référentiel');
      expect(await prisma.candidature.count()).toBe(0);
      expect(await notices()).toEqual([]);

      // 3CS inscrit de l'année en cours : la candidature passe (conditions acceptées).
      referentiel.addStudents(base);
      const ok = await call('post', '', STUDENT_2, { subjectRef: s.ref, conditionsAccepted: true });
      expect(ok.status).toBe(201);
    });
  });

  // ------------------------------------------------------------------ Étudiant : lecture et retrait

  describe("lecture et retrait par l'étudiant", () => {
    it("un étudiant ne lit pas la candidature d'un autre (404)", async () => {
      const { current } = await campaigns();
      const s = await subject(current.id);
      const mine = await application(s.id, STUDENT);

      const res = await call('post', `/${mine.id}/withdrawal`, STUDENT_2);
      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        code: 'RESOURCE_NOT_FOUND',
        message: "Cette candidature n'existe pas.",
      });
      expect((await call('post', '/999999/withdrawal', STUDENT_2)).status).toBe(404);
      expect((await call('get', '/mine', STUDENT_2)).body).toEqual({ data: [] });
      expect((await prisma.candidature.findUniqueOrThrow({ where: { id: mine.id } })).statut).toBe(
        'EN_ATTENTE',
      );
    });

    it("retire une candidature en attente (avis à l'encadrant) ; une candidature décidée ne se retire pas ; ni après la clôture", async () => {
      const { current } = await campaigns();
      const s = await subject(current.id);
      const pending = await application(s.id, STUDENT);
      const decided = await application((await subject(current.id)).id, STUDENT, 'REFUSEE', {
        motif: 'Profil trop éloigné',
      });

      const res = await call('post', `/${pending.id}/withdrawal`, STUDENT);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        id: pending.id,
        status: 'withdrawn',
        rejectionReason: "Retirée par l'étudiant",
        student: { id: STUDENT, firstName: 'Karim', lastName: 'Ouali' },
        subject: { ref: s.ref, applicationCount: 0 },
      });
      expect(await notices()).toEqual([
        [
          TEACHER,
          'CANDIDATURE_RETIREE',
          `Un étudiant a retiré sa candidature à votre sujet ${s.ref}.`,
          `/pfe/enseignant/candidatures?sujet=${s.ref}`,
        ],
      ]);

      for (const id of [pending.id, decided.id]) {
        const conflict = await call('post', `/${id}/withdrawal`, STUDENT);
        expect(conflict.status).toBe(409);
        expect(conflict.body).toEqual({
          code: 'RESOURCE_CONFLICT',
          message: 'Seule une candidature en attente peut être retirée.',
        });
      }

      const late = await application((await subject(current.id)).id, STUDENT);
      await prisma.campagne.update({
        where: { id: current.id },
        data: {
          ouvertureCandidatures: day(addDays(today, -20)),
          clotureCandidatures: day(addDays(today, -1)),
        },
      });
      const closed = await call('post', `/${late.id}/withdrawal`, STUDENT);
      expect(closed.status).toBe(409);
      expect(closed.body.code).toBe('PFE_CAMPAIGN_CLOSED');
      expect(closed.body.message).toMatch(
        /^Les candidatures sont closes depuis le .+ : la candidature ne peut plus être retirée\.$/,
      );

      // LOG-3 : candidatures repoussées (ouverture demain) → « ouvriront le … », pas « closes ».
      await prisma.campagne.update({
        where: { id: current.id },
        data: {
          ouvertureCandidatures: day(addDays(today, 1)),
          clotureCandidatures: day(addDays(today, 10)),
        },
      });
      const notYet = await call('post', `/${late.id}/withdrawal`, STUDENT);
      expect(notYet.status).toBe(409);
      expect(notYet.body.code).toBe('PFE_CAMPAIGN_CLOSED');
      expect(notYet.body.message).toMatch(
        /^Les candidatures ouvriront le .+ : la candidature pourra être retirée à partir de cette date\.$/,
      );
    });

    it('mes candidatures : campagne en cours seulement, les plus récentes en premier, motif du refus', async () => {
      const { closed, current } = await campaigns();
      const old = await subject(closed.id);
      await application(old.id, STUDENT, 'REFUSEE');
      const first = await subject(current.id);
      const second = await subject(current.id, { teacherId: OTHER_TEACHER });
      await application(first.id, STUDENT, 'REFUSEE', {
        motif: 'Profil trop éloigné',
        envoyeeLe: new Date(Date.now() - 60_000),
      });
      await application(second.id, STUDENT, 'EN_ATTENTE', { message: 'Motivé' });
      await application(second.id, STUDENT_2);

      const res = await call('get', '/mine', STUDENT);
      expect(res.status).toBe(200);
      type Row = {
        status: string;
        rejectionReason: string | null;
        subject: { ref: string; supervisor: object };
      };
      expect(
        res.body.data.map((a: Row) => [
          a.subject.ref,
          a.status,
          a.rejectionReason,
          a.subject.supervisor,
        ]),
      ).toEqual([
        [
          second.ref,
          'pending',
          null,
          { id: OTHER_TEACHER, firstName: 'Rayan', lastName: 'Yahiaoui' },
        ],
        [
          first.ref,
          'rejected',
          'Profil trop éloigné',
          { id: TEACHER, firstName: 'Meriem', lastName: 'Lounis' },
        ],
      ]);
      expect(res.body.data[0].student).toEqual({
        id: STUDENT,
        firstName: 'Karim',
        lastName: 'Ouali',
      });

      await prisma.campagne.update({ where: { id: current.id }, data: { active: false } });
      expect((await call('get', '/mine', STUDENT)).body).toEqual({ data: [] });
    });
  });

  // ------------------------------------------------------------------ Encadrant

  describe("décisions de l'encadrant", () => {
    it('candidatures reçues : sujets de l’enseignant, retirées exclues par défaut, filtres cote et statut, noms des étudiants', async () => {
      const { current } = await campaigns();
      const s1 = await subject(current.id);
      const s2 = await subject(current.id, { statut: 'CLOTURE' });
      const draft = await subject(current.id, { statut: 'BROUILLON' });
      const foreign = await subject(current.id, { teacherId: OTHER_TEACHER });
      const a1 = await application(s1.id, STUDENT, 'EN_ATTENTE', {
        envoyeeLe: new Date(Date.now() - 60_000),
      });
      const a2 = await application(s1.id, STUDENT_2, 'REFUSEE', { motif: 'Non retenu' });
      await application(s1.id, STUDENT_3, 'RETIREE');
      const a4 = await application(s2.id, STUDENT_3, 'EN_ATTENTE');
      await application(draft.id, STUDENT, 'EN_ATTENTE');
      await application(foreign.id, STUDENT_2, 'EN_ATTENTE');

      const all = await call('get', '/received', TEACHER);
      expect(all.status).toBe(200);
      const summary = (res: request.Response) =>
        res.body.data.map((a: { id: number; status: string; subject: { ref: string } }) => [
          a.id,
          a.subject.ref,
          a.status,
        ]);
      // Par sujet (cote), puis en attente d'abord, puis par date d'envoi.
      expect(summary(all)).toEqual([
        [a1.id, s1.ref, 'pending'],
        [a2.id, s1.ref, 'rejected'],
        [a4.id, s2.ref, 'pending'],
      ]);
      expect(all.body.data[0].student).toEqual({
        id: STUDENT,
        firstName: 'Karim',
        lastName: 'Ouali',
      });
      expect(all.body.data[1]).toMatchObject({
        student: { id: STUDENT_2, firstName: 'Lina', lastName: 'Haddad' },
        rejectionReason: 'Non retenu',
      });

      expect(
        summary(await call('get', `/received?subjectRef=${s1.ref}&status=withdrawn`, TEACHER)),
      ).toEqual([[expect.any(Number), s1.ref, 'withdrawn']]);
      expect(summary(await call('get', '/received?status=pending', TEACHER))).toEqual([
        [a1.id, s1.ref, 'pending'],
        [a4.id, s2.ref, 'pending'],
      ]);
      expect((await call('get', `/received?subjectRef=${foreign.ref}`, TEACHER)).body).toEqual({
        data: [],
      });
      // Le chef de département voit les candidatures de SES sujets seulement.
      expect((await call('get', '/received', HEAD)).body).toEqual({ data: [] });
    });

    it('affecte en acceptant : sujet complet, autres candidatures retirées ou refusées, avis sans nom', async () => {
      const { current } = await campaigns();
      const s = await subject(current.id, { capacite: 1 });
      const elsewhere = await subject(current.id, { teacherId: OTHER_TEACHER });
      const elsewhere2 = await subject(current.id);
      const accepted = await application(s.id, STUDENT, 'EN_ATTENTE', { promotionId: null });
      const competitor = await application(s.id, STUDENT_2);
      const other1 = await application(elsewhere.id, STUDENT);
      const other2 = await application(elsewhere2.id, STUDENT);
      const mark = await journalMark();

      const res = await call('post', `/${accepted.id}/acceptance`, TEACHER);

      expect(res.status).toBe(200);
      const assignment = await prisma.affectation.findUniqueOrThrow({
        where: { studentId: STUDENT },
      });
      expect(res.body).toEqual({
        id: assignment.id,
        studentId: STUDENT,
        subjectRef: s.ref,
        projectId: assignment.id,
        createdAt: assignment.affecteLe.toISOString(),
      });
      expect(assignment).toMatchObject({
        sujetId: s.id,
        candidatureId: accepted.id,
        affecteParId: TEACHER,
        // Relevée dans le référentiel au moment de l'affectation (absente de la candidature).
        promotionId: PROMOTION,
      });
      expect((await prisma.sujet.findUniqueOrThrow({ where: { id: s.id } })).statut).toBe(
        'CLOTURE',
      );
      const statuses = await prisma.candidature.findMany({
        where: { id: { in: [accepted.id, competitor.id, other1.id, other2.id] } },
        select: { id: true, statut: true, motif: true },
        orderBy: { id: 'asc' },
      });
      expect(statuses).toEqual([
        { id: accepted.id, statut: 'ACCEPTEE', motif: null },
        { id: competitor.id, statut: 'REFUSEE', motif: 'Le sujet est complet' },
        { id: other1.id, statut: 'RETIREE', motif: `Affectation au sujet ${s.ref}` },
        { id: other2.id, statut: 'RETIREE', motif: `Affectation au sujet ${s.ref}` },
      ]);
      expect(await journalSince(mark)).toEqual([
        expect.objectContaining({
          personId: TEACHER,
          categorie: 'AFFECTATION',
          action: 'Candidature acceptée',
          objet: `${s.ref} · ${STUDENT}`,
          cote: s.ref,
          detail: 'Sujet complet',
        }),
      ]);
      expect(await notices()).toEqual([
        [
          STUDENT,
          'CANDIDATURE_DECISION',
          `Votre candidature au sujet ${s.ref} est acceptée : vous êtes affecté à ce sujet.`,
          '/pfe/etudiant/pfe',
        ],
        [
          OTHER_TEACHER,
          'CANDIDATURE_RETIREE',
          `Un candidat à votre sujet ${elsewhere.ref} est affecté à un autre sujet : sa candidature est retirée.`,
          `/pfe/enseignant/candidatures?sujet=${elsewhere.ref}`,
        ],
        [
          TEACHER,
          'CANDIDATURE_RETIREE',
          `Un candidat à votre sujet ${elsewhere2.ref} est affecté à un autre sujet : sa candidature est retirée.`,
          `/pfe/enseignant/candidatures?sujet=${elsewhere2.ref}`,
        ],
        [
          STUDENT_2,
          'CANDIDATURE_DECISION',
          `Le sujet ${s.ref} est complet : votre candidature n'a pas été retenue.`,
          '/pfe/etudiant/candidatures',
        ],
      ]);
      await expectNoNames(mark);
    });

    it("le sujet reste ouvert tant qu'il reste des places", async () => {
      const { current } = await campaigns();
      const s = await subject(current.id, { capacite: 2 });
      const first = await application(s.id, STUDENT);
      const second = await application(s.id, STUDENT_2);
      const mark = await journalMark();

      expect((await call('post', `/${first.id}/acceptance`, TEACHER)).status).toBe(200);
      expect((await prisma.sujet.findUniqueOrThrow({ where: { id: s.id } })).statut).toBe('VALIDE');
      expect(
        (await prisma.candidature.findUniqueOrThrow({ where: { id: second.id } })).statut,
      ).toBe('EN_ATTENTE');
      expect((await journalSince(mark)).map((e) => e.detail)).toEqual(['1 place restante']);
    });

    it('ne traite pas deux fois une candidature et protège les sujets des autres enseignants', async () => {
      const { current } = await campaigns();
      const s = await subject(current.id, { capacite: 1 });
      const first = await application(s.id, STUDENT);
      const second = await application(s.id, STUDENT_2);
      const foreign = await application(
        (await subject(current.id, { teacherId: OTHER_TEACHER })).id,
        STUDENT_3,
      );

      expect((await call('post', `/${first.id}/acceptance`, TEACHER)).status).toBe(200);
      for (const path of [
        `/${first.id}/acceptance`,
        `/${second.id}/acceptance`,
        `/${second.id}/rejection`,
      ]) {
        const res = await call('post', path, TEACHER);
        expect(res.status, path).toBe(409);
        expect(res.body, path).toEqual({
          code: 'RESOURCE_CONFLICT',
          message: 'Cette candidature a déjà été traitée.',
        });
      }
      for (const path of [
        `/${foreign.id}/acceptance`,
        `/${foreign.id}/rejection`,
        '/999999/acceptance',
      ]) {
        const res = await call('post', path, TEACHER);
        expect(res.status, path).toBe(404);
        expect(res.body.message, path).toBe("Cette candidature n'existe pas.");
      }
      expect(
        (await prisma.candidature.findUniqueOrThrow({ where: { id: foreign.id } })).statut,
      ).toBe('EN_ATTENTE');
    });

    it("un étudiant déjà affecté ailleurs n'est pas accepté une seconde fois (409 PFE_ALREADY_ASSIGNED)", async () => {
      const { current } = await campaigns();
      const s = await subject(current.id);
      const elsewhere = await subject(current.id, { teacherId: OTHER_TEACHER });
      const pending = await application(s.id, STUDENT);
      await prisma.affectation.create({
        data: { studentId: STUDENT, sujetId: elsewhere.id, affecteParId: OTHER_TEACHER },
      });

      const res = await call('post', `/${pending.id}/acceptance`, TEACHER);
      expect(res.status).toBe(409);
      expect(res.body).toEqual({
        code: 'PFE_ALREADY_ASSIGNED',
        message: `L'étudiant ne peut pas être affecté : il est déjà affecté au sujet ${elsewhere.ref}.`,
      });
      expect(await prisma.affectation.count({ where: { sujetId: s.id } })).toBe(0);
    });

    it("un sujet clôturé n'accepte plus personne (409)", async () => {
      const { current } = await campaigns();
      const s = await subject(current.id, { statut: 'CLOTURE' });
      const pending = await application(s.id, STUDENT);

      const res = await call('post', `/${pending.id}/acceptance`, TEACHER);
      expect(res.status).toBe(409);
      expect(res.body).toEqual({
        code: 'RESOURCE_CONFLICT',
        message: `Le sujet ${s.ref} est complet ou clôturé : aucune place n'est disponible.`,
      });
    });

    it("R46 : un étudiant qui n'est plus de dernière année n'est pas affecté (409) ; P2 injoignable → 503 ; rien ne change", async () => {
      const { current } = await campaigns();
      const s = await subject(current.id);
      const pending = await application(s.id, STUDENT_2);

      // Candidature envoyée avant que l'étudiant soit suspendu par la scolarité.
      referentiel.addStudents({ ...student(STUDENT_2, 'Lina', 'Haddad'), status: 'suspended' });
      const conflict = await call('post', `/${pending.id}/acceptance`, TEACHER);
      expect(conflict.status).toBe(409);
      expect(conflict.body).toEqual({
        code: 'RESOURCE_CONFLICT',
        message:
          "L'étudiant ne peut pas être affecté : le PFE est réservé aux étudiants de dernière année (3CS) inscrits cette année universitaire.",
      });

      referentiel.unavailable = true;
      const down = await call('post', `/${pending.id}/acceptance`, TEACHER);
      expect(down.status).toBe(503);
      expect(down.body.code).toBe('SERVICE_UNAVAILABLE');

      expect(await prisma.affectation.count()).toBe(0);
      expect(
        (await prisma.candidature.findUniqueOrThrow({ where: { id: pending.id } })).statut,
      ).toBe('EN_ATTENTE');
      expect(await notices()).toEqual([]);

      // De nouveau inscrit, P2 joignable : l'acceptation passe.
      referentiel.unavailable = false;
      referentiel.addStudents(student(STUDENT_2, 'Lina', 'Haddad'));
      expect((await call('post', `/${pending.id}/acceptance`, TEACHER)).status).toBe(200);
    });

    it("une candidature d'une campagne terminée ne s'accepte plus (409 PFE_CAMPAIGN_CLOSED)", async () => {
      const { closed } = await campaigns();
      const old = await subject(closed.id);
      const pending = await application(old.id, STUDENT);
      const mark = await journalMark();

      const res = await call('post', `/${pending.id}/acceptance`, TEACHER);
      expect(res.status).toBe(409);
      expect(res.body).toEqual({
        code: 'PFE_CAMPAIGN_CLOSED',
        message:
          'Cette candidature appartient à une campagne terminée : elle ne peut plus être acceptée.',
      });
      expect(await prisma.affectation.count()).toBe(0);
      expect(
        await prisma.candidature.findUniqueOrThrow({ where: { id: pending.id } }),
      ).toMatchObject({ statut: 'EN_ATTENTE' });
      expect(await journalSince(mark)).toEqual([]);
      expect(await notices()).toEqual([]);
    });

    it("refuse avec ou sans motif : avis à l'étudiant, journal sans nom", async () => {
      const { current } = await campaigns();
      const s = await subject(current.id);
      const withReason = await application(s.id, STUDENT);
      const withoutReason = await application(s.id, STUDENT_2);
      const mark = await journalMark();

      expect(
        (
          await call('post', `/${withReason.id}/rejection`, TEACHER, {
            reason: ' Profil trop éloigné. ',
          })
        ).status,
      ).toBe(204);
      expect((await call('post', `/${withoutReason.id}/rejection`, TEACHER)).status).toBe(204);

      expect(
        await prisma.candidature.findMany({
          where: { sujetId: s.id },
          select: { studentId: true, statut: true, motif: true },
          orderBy: { id: 'asc' },
        }),
      ).toEqual([
        { studentId: STUDENT, statut: 'REFUSEE', motif: 'Profil trop éloigné.' },
        { studentId: STUDENT_2, statut: 'REFUSEE', motif: null },
      ]);
      expect(
        (await journalSince(mark)).map((e) => [e.personId, e.action, e.objet, e.cote, e.detail]),
      ).toEqual([
        [TEACHER, 'Candidature refusée', `${s.ref} · ${STUDENT}`, s.ref, 'Profil trop éloigné.'],
        [TEACHER, 'Candidature refusée', `${s.ref} · ${STUDENT_2}`, s.ref, null],
      ]);
      expect(await notices()).toEqual([
        [
          STUDENT,
          'CANDIDATURE_DECISION',
          `Votre candidature au sujet ${s.ref} n'a pas été retenue : Profil trop éloigné.`,
          '/pfe/etudiant/candidatures',
        ],
        [
          STUDENT_2,
          'CANDIDATURE_DECISION',
          `Votre candidature au sujet ${s.ref} n'a pas été retenue.`,
          '/pfe/etudiant/candidatures',
        ],
      ]);
      await expectNoNames(mark);
    });
  });

  // ------------------------------------------------------------------ Concurrence

  describe("concurrence (R32 : verrou du sujet d'abord, puis verrou de l'étudiant)", () => {
    /** Lance la requête tout de suite ; la promesse se résout avec la réponse. */
    const start = (req: request.Test): Promise<request.Response> =>
      new Promise((resolve, reject) => req.then(resolve, reject));
    const stillPending = (promise: Promise<unknown>) =>
      Promise.race([promise.then(() => 'settled'), delay(400).then(() => 'pending')]);

    it('candidature et acceptation simultanées pour le même étudiant et le même sujet : ni interblocage ni 500', async () => {
      const { current } = await campaigns();
      const s = await subject(current.id);
      const pending = await application(s.id, STUDENT);

      // Une autre transaction tient le sujet : l'acceptation part la première et attend le verrou du
      // sujet ; la candidature part ensuite. Avec l'ancien ordre (étudiant puis sujet) pour la
      // candidature, elle prendrait le verrou de l'étudiant et attendrait le sujet, que l'acceptation
      // obtiendrait en premier avant d'attendre l'étudiant : interblocage (40P01 → 500).
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => (release = resolve));
      let signalLocked: () => void = () => undefined;
      const locked = new Promise<void>((resolve) => (signalLocked = resolve));
      const holding = prisma.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT id FROM "pfe"."sujets" WHERE id = ${s.id} FOR UPDATE`;
          signalLocked();
          await held;
        },
        { timeout: 30_000 },
      );
      await locked;

      const accepting = start(call('post', `/${pending.id}/acceptance`, TEACHER));
      expect(await stillPending(accepting)).toBe('pending');
      const applying = start(call('post', '', STUDENT, { subjectRef: s.ref }));
      expect(await stillPending(applying)).toBe('pending');
      release();
      await holding;
      const [accepted, applied] = await Promise.all([accepting, applying]);

      expect(accepted.status).toBe(200);
      expect(applied.status).toBe(409);
      expect(applied.body.code).toBe('PFE_ALREADY_ASSIGNED');

      // Sans transaction tierce, à plusieurs reprises : jamais de 500.
      for (let round = 0; round < 5; round += 1) {
        const target = await subject(current.id);
        const candidate = [STUDENT_2, STUDENT_3][round % 2] ?? STUDENT_2;
        await prisma.affectation.deleteMany({ where: { studentId: candidate } });
        const own = await application(target.id, candidate);
        const results = await Promise.all([
          start(call('post', `/${own.id}/acceptance`, TEACHER)),
          start(call('post', '', candidate, { subjectRef: target.ref })),
        ]);
        expect(results.map((r) => r.status)).toEqual([200, 409]);
      }
    });

    it('deux candidatures simultanées au-delà de la limite : une seule passe', async () => {
      const { current } = await campaigns({ maxCandidatures: 3 });
      for (let i = 0; i < 2; i += 1) await application((await subject(current.id)).id, STUDENT);
      const a = await subject(current.id);
      const b = await subject(current.id);

      const results = await Promise.all([
        start(call('post', '', STUDENT, { subjectRef: a.ref })),
        start(call('post', '', STUDENT, { subjectRef: b.ref })),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 422]);
      expect(results.find((r) => r.status === 422)?.body.code).toBe(
        'PFE_APPLICATION_LIMIT_REACHED',
      );
      expect(
        await prisma.candidature.count({ where: { studentId: STUDENT, statut: 'EN_ATTENTE' } }),
      ).toBe(3);
    });

    it('deux acceptations simultanées sur la dernière place : une seule passe', async () => {
      const { current } = await campaigns();
      const s = await subject(current.id, { capacite: 1 });
      const first = await application(s.id, STUDENT);
      const second = await application(s.id, STUDENT_2);

      const results = await Promise.all([
        start(call('post', `/${first.id}/acceptance`, TEACHER)),
        start(call('post', `/${second.id}/acceptance`, TEACHER)),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await prisma.affectation.count({ where: { sujetId: s.id } })).toBe(1);
      expect((await prisma.sujet.findUniqueOrThrow({ where: { id: s.id } })).statut).toBe(
        'CLOTURE',
      );
    });
  });
});
