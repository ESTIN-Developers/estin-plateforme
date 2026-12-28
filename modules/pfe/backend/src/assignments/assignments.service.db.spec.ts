import { Logger, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, localDay, pfeTimeZone } from '../common/dates.js';
import type { PfePrismaService } from '../database/pfe-prisma.service.js';
import type { Prisma, StatutCandidature, StatutSujet } from '../generated/prisma/client.js';
import type { Student, Teacher } from '../referentiel/referentiel.client.js';
import { createPfeTestApp } from '../testing/create-pfe-test-app.js';
import { FakeReferentiel } from '../testing/fake-referentiel.js';
import { createPfeTestDatabase, type PfeTestDatabase } from '../testing/pfe-test-database.js';
import { readZip } from '../testing/read-zip.js';

/**
 * Règles de l'ancien service des affectations (code:apps/api/src/modules/candidature/candidature.service.ts :
 * `etat`, `lignesEtat`, `controles`, `annulerAffectation` ; affectation.controller.ts : `exporter`) et cas
 * « Candidatures et affectations » de code:apps/api/test/parcours.e2e-spec.ts (export, annulation), sur une
 * vraie base (base jetable, `pnpm --filter @estin/pfe-backend test:db`), à travers l'API du module.
 *
 * Personnes : comptes de test de P1 ; `etu-9xxx` sont des fiches fictives du référentiel en mémoire
 * (sans jeton), pour peupler la promotion.
 */

const API = '/api/v1/pfe/assignments';
const ADMIN = 'adm-0001';
const TEACHER = 'ens-0010';
const OTHER_TEACHER = 'ens-0002';
const STUDENT = 'etu-0083';
const STUDENT_2 = 'etu-0001';
const STUDENT_3 = 'etu-0055';
/** 2CS, inconnue de la liste des étudiants de dernière année, mais candidate dans le module. */
const LATE_STUDENT = 'etu-9002';
const IA = 'pro-2026-3cs-ia';
const SIL = 'pro-2026-3cs-sil';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const today = localDay(new Date(), pfeTimeZone());

const student = (
  id: string,
  firstName: string,
  lastName: string,
  data: Partial<Student> = {},
): Student => ({
  id,
  firstName,
  lastName,
  email: null,
  registrationNumber: `2022-${id.slice(-4)}`,
  cohortId: IA,
  groupId: null,
  level: '3CS',
  departmentId: 'dep-0002',
  academicYearId: 'au-2026-2027',
  status: 'enrolled',
  ...data,
});

const teacher = (id: string, firstName: string, lastName: string): Teacher => ({
  id,
  firstName,
  lastName,
  email: null,
  departmentId: 'dep-0002',
  domains: [],
});

describe('affectations (base réelle)', () => {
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
    await prisma.juryMembre.deleteMany();
    await prisma.soutenance.deleteMany();
    await prisma.document.deleteMany();
    await prisma.affectation.deleteMany();
    await prisma.candidature.deleteMany();
    await prisma.sujet.deleteMany();
    await prisma.campagne.deleteMany();
    referentiel.people.clear();
    referentiel.students.clear();
    referentiel.teachers.clear();
    referentiel.unavailable = false;
    referentiel.addStudents(
      student(STUDENT, 'Karim', 'Ouali'),
      student(STUDENT_2, 'Lina', 'Haddad', { cohortId: SIL }),
      student(STUDENT_3, 'Sofiane', 'Brâhimi'),
      // Pas en dernière année, ou plus inscrit : hors de l'état, sauf s'ils sont connus du module.
      student('etu-9001', 'Amine', 'Aït', { level: '2CS', cohortId: 'pro-2026-2cs' }),
      student(LATE_STUDENT, 'Nadia', 'Zerrouki', { level: '2CS', cohortId: 'pro-2026-2cs' }),
      student('etu-9003', 'Yacine', 'Bouzid', { status: 'suspended' }),
    );
    referentiel.addTeachers(
      teacher(TEACHER, 'Meriem', 'Lounis'),
      teacher(OTHER_TEACHER, 'Rayan', 'Yahiaoui'),
    );
    vi.restoreAllMocks();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  const call = (method: 'get' | 'post', path: string, personId = ADMIN, body?: object) => {
    const req = request(app.getHttpServer())
      [method](`${API}${path}`)
      .set('Authorization', `Bearer ${tokenFor(personId)}`);
    return body ? req.send(body) : req;
  };

  async function campaigns() {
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
      },
    });
    return { closed, current };
  }

  let fixtureCounter = 0;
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
    promotionId: string | null = IA,
  ) => prisma.candidature.create({ data: { sujetId, studentId, statut, promotionId } });

  const assign = async (sujetId: number, studentId: string, promotionId: string | null = IA) => {
    const candidature = await application(sujetId, studentId, 'ACCEPTEE', promotionId);
    return prisma.affectation.create({
      data: {
        studentId,
        sujetId,
        promotionId,
        candidatureId: candidature.id,
        affecteParId: TEACHER,
      },
    });
  };

  /**
   * Campagne type : Ouali affecté (FIX encadré par TEACHER) ; Haddad (SIL) deux candidatures en
   * attente ; Brâhimi sans candidature ; Zerrouki (2CS) une candidature en attente ; un étudiant d'une
   * campagne passée, affecté, hors de l'état.
   */
  async function typicalCampaign() {
    const { closed, current } = await campaigns();
    const s1 = await subject(current.id, { titre: 'Détection de fraudes' });
    const s2 = await subject(current.id, { teacherId: OTHER_TEACHER });
    const s3 = await subject(current.id);
    const assignment = await assign(s1.id, STUDENT);
    await application(s2.id, STUDENT_2, 'EN_ATTENTE', SIL);
    await application(s3.id, STUDENT_2, 'EN_ATTENTE', SIL);
    await application(s3.id, STUDENT_3, 'REFUSEE');
    await application(s2.id, LATE_STUDENT, 'EN_ATTENTE', 'pro-2026-2cs');
    await assign((await subject(closed.id)).id, 'etu-9004', 'pro-2025-3cs-ia');
    return { current, s1, s2, s3, assignment };
  }

  /** Pièce déposée dans le dossier d'une affectation. */
  const fileDocument = (affectationId: number) =>
    prisma.document.create({
      data: {
        affectationId,
        type: 'AUTORISATION',
        version: 1,
        nomFichier: 'autorisation.pdf',
        cleStockage: `test/autorisation-${affectationId}.pdf`,
        taille: 10,
        sha256: 'x'.repeat(64),
        deposeParId: TEACHER,
      },
    });

  /** Soutenance programmée pour le dossier d'une affectation (ou tenue : rapport déposé). */
  const scheduleDefense = (
    affectationId: number,
    ref: string,
    statut: 'PROGRAMMEE' | 'RAPPORT_DEPOSE' = 'PROGRAMMEE',
  ) =>
    prisma.soutenance.create({
      data: {
        ref,
        affectationId,
        roomId: 'sal-c101',
        debut: new Date('2027-06-15T08:00:00.000Z'),
        fin: new Date('2027-06-15T09:00:00.000Z'),
        programmeeParId: ADMIN,
        statut,
      },
    });

  const ids = (res: request.Response) =>
    res.body.data.map((row: { student: { id: string } }) => row.student.id);

  // ------------------------------------------------------------------ État

  describe('état des affectations', () => {
    it('étudiants de dernière année du référentiel et étudiants connus du module : états, encadrant, candidatures en attente, tri par nom', async () => {
      const { s1, assignment } = await typicalCampaign();

      const res = await call('get', '');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        data: [
          {
            student: { id: STUDENT_3, firstName: 'Sofiane', lastName: 'Brâhimi' },
            promotionId: IA,
            state: 'unassigned',
            assignment: null,
            supervisor: null,
            pendingApplications: 0,
            cancellationBlocker: null,
          },
          {
            student: { id: STUDENT_2, firstName: 'Lina', lastName: 'Haddad' },
            promotionId: SIL,
            state: 'pending',
            assignment: null,
            supervisor: null,
            pendingApplications: 2,
            cancellationBlocker: null,
          },
          {
            student: { id: STUDENT, firstName: 'Karim', lastName: 'Ouali' },
            promotionId: IA,
            state: 'assigned',
            assignment: {
              id: assignment.id,
              studentId: STUDENT,
              subjectRef: s1.ref,
              projectId: assignment.id,
              createdAt: assignment.affecteLe.toISOString(),
            },
            supervisor: { id: TEACHER, firstName: 'Meriem', lastName: 'Lounis' },
            pendingApplications: 0,
            cancellationBlocker: null,
          },
          {
            student: { id: LATE_STUDENT, firstName: 'Nadia', lastName: 'Zerrouki' },
            promotionId: 'pro-2026-2cs',
            state: 'pending',
            assignment: null,
            supervisor: null,
            pendingApplications: 1,
            cancellationBlocker: null,
          },
        ],
        pagination: { page: 1, pageSize: 25, totalItems: 4, totalPages: 1 },
      });
    });

    it('filtres : état, encadrant, promotion, recherche (sans accents, matricule, identifiant) ; pagination', async () => {
      await typicalCampaign();

      expect(ids(await call('get', '?state=unassigned'))).toEqual([STUDENT_3]);
      expect(ids(await call('get', '?state=pending'))).toEqual([STUDENT_2, LATE_STUDENT]);
      expect(ids(await call('get', '?state=assigned'))).toEqual([STUDENT]);
      expect(ids(await call('get', `?teacherId=${TEACHER}`))).toEqual([STUDENT]);
      expect(ids(await call('get', `?teacherId=${OTHER_TEACHER}`))).toEqual([]);
      expect(ids(await call('get', `?promotionId=${SIL}`))).toEqual([STUDENT_2]);
      expect(ids(await call('get', `?promotionId=${IA}&state=unassigned`))).toEqual([STUDENT_3]);
      expect(ids(await call('get', '?q=BRAHIMI'))).toEqual([STUDENT_3]);
      expect(ids(await call('get', '?q=karim%20ouali'))).toEqual([STUDENT]);
      expect(ids(await call('get', '?q=2022-0001'))).toEqual([STUDENT_2]);
      expect(ids(await call('get', `?q=${LATE_STUDENT}`))).toEqual([LATE_STUDENT]);

      const second = await call('get', '?page=2&pageSize=3');
      expect(ids(second)).toEqual([LATE_STUDENT]);
      expect(second.body.pagination).toEqual({
        page: 2,
        pageSize: 3,
        totalItems: 4,
        totalPages: 2,
      });
    });

    it('dit pourquoi une affectation ne peut plus être annulée : soutenance programmée ou tenue, puis pièces déposées (N-3, M-5)', async () => {
      const { current } = await campaigns();
      await assign((await subject(current.id)).id, STUDENT);
      const withDocument = await assign((await subject(current.id)).id, STUDENT_2);
      await fileDocument(withDocument.id);
      const withDefense = await assign((await subject(current.id)).id, STUDENT_3);
      await fileDocument(withDefense.id);
      await scheduleDefense(withDefense.id, 'S-9002');
      // Soutenance tenue (rapport déposé) : « tenue », pas « programmée ».
      referentiel.addStudents(student('etu-9005', 'Rania', 'Mebarki'));
      const held = await assign((await subject(current.id)).id, 'etu-9005');
      await fileDocument(held.id);
      await scheduleDefense(held.id, 'S-9003', 'RAPPORT_DEPOSE');
      // Soutenance annulée (ligne supprimée) : restent les pièces.
      referentiel.addStudents(student('etu-9006', 'Walid', 'Saadi'));
      const cancelled = await assign((await subject(current.id)).id, 'etu-9006');
      await fileDocument(cancelled.id);
      await scheduleDefense(cancelled.id, 'S-9004');
      await prisma.soutenance.delete({ where: { ref: 'S-9004' } });

      const res = await call('get', '?state=assigned');

      expect(res.status).toBe(200);
      const blockers = Object.fromEntries(
        res.body.data.map((row: { student: { id: string }; cancellationBlocker: unknown }) => [
          row.student.id,
          row.cancellationBlocker,
        ]),
      );
      // Dans l'ordre des vérifications de l'annulation (409) : la soutenance d'abord.
      expect(blockers).toEqual({
        [STUDENT]: null,
        [STUDENT_2]: 'documents',
        [STUDENT_3]: 'defense-scheduled',
        'etu-9005': 'defense-held',
        'etu-9006': 'documents',
      });
      // Même règle que le refus de l'annulation : chaque raison donne son 409.
      for (const [assignment, message] of [
        [
          held,
          "La soutenance a eu lieu (rapport déposé) : l'affectation ne peut plus être annulée.",
        ],
        [
          cancelled,
          "Des pièces sont déjà déposées dans le dossier : l'affectation ne peut plus être annulée.",
        ],
      ] as const) {
        const refused = await call('post', `/${assignment.id}/cancellation`, ADMIN, {
          reason: 'Essai annulé',
        });
        expect(refused.status).toBe(409);
        expect(refused.body).toEqual({ code: 'RESOURCE_CONFLICT', message });
      }
    });

    it('P2 injoignable : les étudiants connus du module seulement, noms null, sans erreur', async () => {
      await typicalCampaign();
      referentiel.unavailable = true;

      const res = await call('get', '');
      expect(res.status).toBe(200);
      expect(
        res.body.data.map((row: { student: object; state: string; supervisor: object | null }) => [
          row.student,
          row.state,
          row.supervisor,
        ]),
      ).toEqual([
        // Noms inconnus : tri par identifiant ; Brâhimi est connu du module (candidature refusée).
        [{ id: STUDENT_2, firstName: null, lastName: null }, 'pending', null],
        [{ id: STUDENT_3, firstName: null, lastName: null }, 'unassigned', null],
        [
          { id: STUDENT, firstName: null, lastName: null },
          'assigned',
          { id: TEACHER, firstName: null, lastName: null },
        ],
        [{ id: LATE_STUDENT, firstName: null, lastName: null }, 'pending', null],
      ]);
    });

    it('sans campagne en cours : un état vide', async () => {
      expect((await call('get', '')).body).toEqual({
        data: [],
        pagination: { page: 1, pageSize: 25, totalItems: 0, totalPages: 0 },
      });
    });
  });

  // ------------------------------------------------------------------ Export

  describe("export de l'état", () => {
    it("exporte l'état filtré en Excel et en PDF, noms lus dans le référentiel au moment de l'export", async () => {
      const { s1 } = await typicalCampaign();

      const xlsx = await call('get', '/export?format=xlsx').responseType('blob').expect(200);
      expect(xlsx.headers['content-type']).toBe(XLSX);
      expect(xlsx.headers['content-disposition']).toBe(
        `attachment; filename="etat_affectations_${today}.xlsx"`,
      );
      const sheet =
        readZip(xlsx.body as Buffer)
          .get('xl/worksheets/sheet1.xml')
          ?.toString('utf8') ?? '';
      for (const text of [
        'Karim Ouali',
        STUDENT,
        '2022-0083',
        s1.ref,
        'Détection de fraudes',
        'Meriem Lounis',
        TEACHER,
        'Affecté',
      ]) {
        expect(sheet).toContain(text);
      }
      expect(sheet).toContain('2 candidatures en attente');
      expect(sheet).toContain('Aucun sujet');
      expect(sheet).not.toContain('etu-9004');

      const pdf = await call('get', '/export?format=pdf&state=pending&promotionId=pro-2026-3cs-sil')
        .responseType('blob')
        .expect(200);
      expect(pdf.headers['content-type']).toBe('application/pdf');
      expect(pdf.headers['content-disposition']).toBe(
        `attachment; filename="etat_affectations_${today}.pdf"`,
      );
      const text = (pdf.body as Buffer).toString('latin1');
      expect(text.startsWith('%PDF-')).toBe(true);
      expect(text).toContain('(\xC9tat des affectations \xB7 campagne 2026-2027) Tj');
      expect(text).toMatch(
        /\(\xC9dit\xE9 le .+ \xB7 promotion pro-2026-3cs-sil, \xE9tat en attente\) Tj/,
      );
      expect(text).toContain('(Lina Haddad) Tj');
      expect(text).not.toContain('Karim Ouali');
      expect(text).toContain('(1 \xE9tudiant) Tj');
    });

    it('P2 injoignable : les identifiants, avec des noms vides (jamais de 500)', async () => {
      await typicalCampaign();
      referentiel.unavailable = true;

      const xlsx = await call('get', '/export?format=xlsx').responseType('blob').expect(200);
      const sheet =
        readZip(xlsx.body as Buffer)
          .get('xl/worksheets/sheet1.xml')
          ?.toString('utf8') ?? '';
      expect(sheet).toContain(STUDENT);
      expect(sheet).toContain(TEACHER);
      expect(sheet).not.toContain('Ouali');
      expect(sheet).not.toContain('Lounis');
    });
  });

  // ------------------------------------------------------------------ Contrôles

  describe('contrôles de la campagne', () => {
    it('incohérences, sujets sans candidature ou sans affectation', async () => {
      const { closed, current } = await campaigns();
      const over = await subject(current.id, { capacite: 1 });
      await assign(over.id, STUDENT);
      await assign(over.id, STUDENT_2);
      const submitted = await subject(current.id, { statut: 'SOUMIS' });
      await assign(submitted.id, STUDENT_3);
      const accepted = await subject(current.id);
      const orphan = await application(accepted.id, 'etu-9001', 'ACCEPTEE');
      await application(accepted.id, STUDENT, 'EN_ATTENTE');
      const lonely = await subject(current.id, { titre: 'Sujet sans candidat' });
      await subject(current.id, { statut: 'BROUILLON' });
      await subject(closed.id);

      const res = await call('get', '/checks');
      expect(res.status).toBe(200);
      const supervisor = { id: TEACHER, firstName: 'Meriem', lastName: 'Lounis' };
      expect(res.body.data).toEqual([
        {
          code: 'CAPACITY',
          ok: false,
          message: `Plus d'étudiants affectés que de places : ${over.ref} (2 pour 1 place).`,
          detail: { subjects: [{ ref: over.ref, assigned: 2, capacity: 1 }] },
        },
        {
          code: 'SUBJECT_STATUS',
          ok: false,
          message: `Étudiants affectés à un sujet non validé : ${submitted.ref}.`,
          detail: { subjects: [{ ref: submitted.ref, status: 'submitted' }] },
        },
        {
          code: 'ACCEPTED_WITHOUT_ASSIGNMENT',
          ok: false,
          message: `Candidatures acceptées sans affectation enregistrée : ${accepted.ref} · etu-9001.`,
          detail: {
            applications: [{ id: orphan.id, subjectRef: accepted.ref, studentId: 'etu-9001' }],
          },
        },
        {
          code: 'PENDING_AFTER_ASSIGNMENT',
          ok: false,
          message: `Étudiants affectés qui gardent des candidatures en attente : ${STUDENT} (${over.ref}).`,
          detail: {
            students: [{ studentId: STUDENT, subjectRef: over.ref, pendingApplications: 1 }],
          },
        },
        {
          code: 'SUBJECTS_WITHOUT_APPLICATION',
          ok: false,
          message: `1 sujet ouvert sans candidature : ${lonely.ref}.`,
          detail: { subjects: [{ ref: lonely.ref, title: 'Sujet sans candidat', supervisor }] },
        },
        {
          code: 'SUBJECTS_WITHOUT_ASSIGNMENT',
          ok: false,
          message: `1 sujet avec des candidatures mais sans affectation : ${accepted.ref}.`,
          detail: { subjects: [{ ref: accepted.ref, title: accepted.titre, supervisor }] },
        },
      ]);
    });

    it('campagne sans incohérence : chaque contrôle est satisfait ; sans campagne : aucun contrôle', async () => {
      expect((await call('get', '/checks')).body).toEqual({ data: [] });
      const { current } = await campaigns();
      const s = await subject(current.id);
      await assign(s.id, STUDENT);

      const res = await call('get', '/checks');
      expect(res.body.data.map((c: { code: string; ok: boolean }) => [c.code, c.ok])).toEqual([
        ['CAPACITY', true],
        ['SUBJECT_STATUS', true],
        ['ACCEPTED_WITHOUT_ASSIGNMENT', true],
        ['PENDING_AFTER_ASSIGNMENT', true],
        ['SUBJECTS_WITHOUT_APPLICATION', true],
        ['SUBJECTS_WITHOUT_ASSIGNMENT', true],
      ]);
      expect(res.body.data[0]).toEqual({
        code: 'CAPACITY',
        ok: true,
        message: "Aucun sujet ne compte plus d'étudiants affectés que de places.",
        detail: { subjects: [] },
      });
    });
  });

  // ------------------------------------------------------------------ Annulation

  describe("annulation d'une affectation", () => {
    /** Plus grand identifiant du journal, à relever avant l'opération (le journal n'est jamais vidé). */
    const journalMark = async () =>
      (await prisma.journalEntry.aggregate({ _max: { id: true } }))._max.id ?? 0;

    it('annule une affectation sans pièce : candidature retirée, sujet rouvert, journal et avis sans nom', async () => {
      const { current } = await campaigns();
      const s = await subject(current.id, { capacite: 1, statut: 'CLOTURE' });
      const assignment = await assign(s.id, STUDENT);
      const mark = await journalMark();

      const res = await call('post', `/${assignment.id}/cancellation`, ADMIN, {
        reason: ' Erreur de saisie ',
      });

      expect(res.status).toBe(204);
      expect(await prisma.affectation.count()).toBe(0);
      expect((await prisma.sujet.findUniqueOrThrow({ where: { id: s.id } })).statut).toBe('VALIDE');
      expect(
        await prisma.candidature.findUniqueOrThrow({
          where: { id: assignment.candidatureId ?? 0 },
          select: { statut: true, motif: true },
        }),
      ).toEqual({
        statut: 'RETIREE',
        motif: 'Affectation annulée par la scolarité : Erreur de saisie',
      });
      const entries = await prisma.journalEntry.findMany({ where: { id: { gt: mark } } });
      expect(
        entries.map((e) => [e.personId, e.categorie, e.action, e.objet, e.cote, e.detail]),
      ).toEqual([
        [
          ADMIN,
          'AFFECTATION',
          'Affectation annulée',
          `${s.ref} · ${STUDENT}`,
          s.ref,
          'Erreur de saisie',
        ],
      ]);
      expect(
        (await prisma.notification.findMany({ orderBy: { id: 'asc' } })).map((n) => [
          n.personId,
          n.evenement,
          n.texte,
          n.lien,
        ]),
      ).toEqual([
        [
          STUDENT,
          'AFFECTATION_ANNULEE',
          `La scolarité a annulé votre affectation au sujet ${s.ref} : Erreur de saisie`,
          '/pfe/etudiant/pfe',
        ],
        [
          TEACHER,
          'AFFECTATION_ANNULEE',
          `La scolarité a annulé l'affectation d'un étudiant à votre sujet ${s.ref} : Erreur de saisie`,
          '/pfe/enseignant/encadres',
        ],
      ]);
      expect(
        (await call('post', `/${assignment.id}/cancellation`, ADMIN, { reason: 'Encore une fois' }))
          .status,
      ).toBe(404);
    });

    it("pas celle d'un dossier entamé ni d'une soutenance programmée (409) ; inconnue → 404", async () => {
      const { current } = await campaigns();
      const s = await subject(current.id);
      const withDocument = await assign(s.id, STUDENT);
      await fileDocument(withDocument.id);
      const withDefense = await assign((await subject(current.id)).id, STUDENT_2);
      await scheduleDefense(withDefense.id, 'S-9001');

      const documents = await call('post', `/${withDocument.id}/cancellation`, ADMIN, {
        reason: 'Essai annulé',
      });
      expect(documents.status).toBe(409);
      expect(documents.body).toEqual({
        code: 'RESOURCE_CONFLICT',
        message:
          "Des pièces sont déjà déposées dans le dossier : l'affectation ne peut plus être annulée.",
      });
      const defense = await call('post', `/${withDefense.id}/cancellation`, ADMIN, {
        reason: 'Essai annulé',
      });
      expect(defense.status).toBe(409);
      expect(defense.body).toEqual({
        code: 'RESOURCE_CONFLICT',
        message: "La soutenance est programmée : annulez-la d'abord.",
      });
      const unknown = await call('post', '/999999/cancellation', ADMIN, { reason: 'Essai annulé' });
      expect(unknown.status).toBe(404);
      expect(unknown.body).toEqual({
        code: 'RESOURCE_NOT_FOUND',
        message: "Cette affectation n'existe pas.",
      });
      expect(await prisma.affectation.count()).toBe(2);
    });
  });
});
