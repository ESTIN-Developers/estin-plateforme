import { Logger, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, localDay, localInstant, pfeTimeZone, toDateColumn } from '../common/dates.js';
import type { PfePrismaService } from '../database/pfe-prisma.service.js';
import type {
  Prisma,
  StatutCandidature,
  StatutSujet,
  TypeDocument,
} from '../generated/prisma/client.js';
import type { Student, Teacher } from '../referentiel/referentiel.client.js';
import { createPfeTestApp } from '../testing/create-pfe-test-app.js';
import { FakeReferentiel } from '../testing/fake-referentiel.js';
import { createPfeTestDatabase, type PfeTestDatabase } from '../testing/pfe-test-database.js';
import { readZip } from '../testing/read-zip.js';

/**
 * Tableaux de bord (ancien code:apps/api/src/modules/tableau-de-bord/tableau-de-bord.service.ts :
 * `admin`, `indicateurs`, `exportIndicateurs`, `accueilEnseignant`, `accueilEtudiant`, `compteurs`),
 * sur une vraie base (base jetable), à travers l'API du module. Un contenu par rôle (`kind`), calculé
 * sur la campagne en cours ; une personne à plusieurs rôles reçoit celui du rôle le plus élevé (R16 :
 * scolarité > enseignant / chef de département > étudiant). Référentiel injoignable ou personne
 * inconnue (Review Focus 2) : noms `null`, jamais d'erreur.
 *
 * Personnes : comptes de test de P1 ; `etu-9xxx` sont des fiches fictives (inconnues du référentiel
 * en mémoire, sauf mention).
 */

const API = '/api/v1/pfe';
const ADMIN = 'adm-0001';
const TEACHER = 'ens-0010';
const HEAD = 'ens-0009';
const PRESIDENT = 'ens-0018';
const EXAMINER = 'ens-0002';
const STUDENT = 'etu-0083';
const STUDENT_2 = 'etu-0001';
const STUDENT_3 = 'etu-0055';
const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const COMPLETE: TypeDocument[] = ['AUTORISATION', 'MEMOIRE', 'PLAGIAT'];

const timeZone = pfeTimeZone();
const today = localDay(new Date(), timeZone);
const at = (day: string, time: string) => localInstant(day, time, timeZone);
const PAST = at(addDays(today, -2), '09:00');

const student = (id: string, firstName: string, lastName: string, data: Partial<Student> = {}) =>
  ({
    id,
    firstName,
    lastName,
    email: null,
    registrationNumber: `2022-${id.slice(-4)}`,
    cohortId: 'pro-2026-3cs-ia',
    groupId: null,
    level: '3CS',
    departmentId: 'dep-ia',
    academicYearId: 'au-2026-2027',
    status: 'enrolled',
    ...data,
  }) satisfies Student;

const teacher = (id: string, firstName: string, lastName: string): Teacher => ({
  id,
  firstName,
  lastName,
  email: null,
  departmentId: 'dep-ia',
  domains: [],
});

const unnamed = (id: string) => ({ id, firstName: null, lastName: null });

describe('tableaux de bord (base réelle)', () => {
  let db: PfeTestDatabase;
  let app: INestApplication;
  let prisma: PfePrismaService;
  let tokenFor: (personId: string, claims?: Record<string, unknown>) => string;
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
    referentiel.rooms.clear();
    referentiel.unavailable = false;
    referentiel.addStudents(
      student(STUDENT, 'Karim', 'Ouali'),
      student(STUDENT_2, 'Idir', 'Boukhalfa'),
      student(STUDENT_3, 'Nassim', 'Mansouri'),
      student('etu-9001', 'Amine', 'Haddad'),
      student('etu-9002', 'Sara', 'Belkacem', { level: '2CS', cohortId: 'pro-2026-2cs' }),
      student('etu-9003', 'Yacine', 'Bouzid', { status: 'suspended' }),
    );
    referentiel.addTeachers(
      teacher(TEACHER, 'Meriem', 'Lounis'),
      teacher(HEAD, 'Idir', 'Saidi'),
      teacher(PRESIDENT, 'Lina', 'Boukhalfa'),
      teacher(EXAMINER, 'Rayan', 'Yahiaoui'),
    );
    referentiel.addRooms({ id: 'sal-c101', label: 'Salle C101', capacity: 30 });
    vi.restoreAllMocks();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  const getAs = (path: string, token: string) =>
    request(app.getHttpServer())
      .get(`${API}${path}`)
      .set({ Authorization: `Bearer ${token}` });
  const get = (path: string, personId: string) => getAs(path, tokenFor(personId));

  // ---------------------------------------------------------------- Jeu de données

  async function campaign(data: Partial<Prisma.CampagneCreateInput> = {}) {
    return prisma.campagne.create({
      data: {
        annee: '2026-2027',
        active: true,
        finPropositions: toDateColumn(addDays(today, -60)),
        publicationSujets: toDateColumn(addDays(today, -50)),
        ouvertureCandidatures: toDateColumn(addDays(today, -50)),
        clotureCandidatures: toDateColumn(addDays(today, -40)),
        ...data,
      },
    });
  }

  const subject = (campagneId: number, ref: string, teacherId: string, statut: StatutSujet) =>
    prisma.sujet.create({
      data: {
        ref,
        campagneId,
        teacherId,
        titre: `Sujet ${ref}`,
        domaine: 'Intelligence artificielle',
        description: 'Description',
        problematique: 'Problématique',
        objectifs: ['Un prototype'],
        technologies: ['TypeScript'],
        competences: 'Programmation',
        capacite: 4,
        statut,
      },
    });

  let sentAt = Date.parse('2026-12-01T08:00:00Z');
  const application = (sujetId: number, studentId: string, statut: StatutCandidature) => {
    sentAt += 60_000;
    return prisma.candidature.create({
      data: { sujetId, studentId, statut, envoyeeLe: new Date(sentAt) },
    });
  };

  let keyCounter = 0;
  /** Dossier (affectation) posé en base, avec ses pièces (sans fichier). */
  const project = async (
    sujetId: number,
    studentId: string,
    types: TypeDocument[],
    data: { candidatureId?: number; archiveLe?: Date } = {},
  ) => {
    const created = await prisma.affectation.create({
      data: { studentId, sujetId, affecteParId: ADMIN, ...data },
    });
    for (const type of types) {
      keyCounter += 1;
      await prisma.document.create({
        data: {
          affectationId: created.id,
          type,
          version: 1,
          nomFichier: `piece_${keyCounter}.pdf`,
          cleStockage: `2026/fixture-${keyCounter}.pdf`,
          taille: 10,
          sha256: '0'.repeat(64),
          deposeParId: studentId,
        },
      });
    }
    return created;
  };

  /** Soutenance posée en base (passée ou à venir), salle C101, 60 minutes. */
  const defense = (
    affectationId: number,
    ref: string,
    start: Date,
    jury: { president: string; examiner: string; supervisor: string },
    data: Partial<Prisma.SoutenanceCreateInput> = {},
  ) =>
    prisma.soutenance.create({
      data: {
        ref,
        affectation: { connect: { id: affectationId } },
        roomId: 'sal-c101',
        debut: start,
        fin: new Date(start.getTime() + 60 * 60_000),
        programmeeParId: ADMIN,
        ...data,
        jury: {
          create: [
            { teacherId: jury.president, role: 'PRESIDENT' },
            { teacherId: jury.examiner, role: 'EXAMINATEUR' },
            { teacherId: jury.supervisor, role: 'ENCADRANT' },
          ],
        },
      },
    });

  /**
   * Campagne en cours avec un sujet par statut, des candidatures, quatre dossiers et deux
   * soutenances passées ; campagne précédente avec des données qui ne doivent compter nulle part.
   *
   * Étudiants de l'état (R33) : inscrits 3CS du référentiel (Ouali, Boukhalfa, Mansouri, etu-9001)
   * et étudiants connus de la campagne (etu-9002 : candidature retirée ; etu-9004 : affecté) → 6.
   * Affectés : Ouali, Mansouri, etu-9001, etu-9004 (4) ; en attente : Boukhalfa (1) ; sans sujet :
   * etu-9002 (1). Ouali est affecté ET garde une candidature en attente (incohérence).
   */
  async function administrationScenario() {
    const old = await campaign({ annee: '2025-2026', active: false });
    const current = await campaign();
    await subject(current.id, 'PFE-2027-001', TEACHER, 'BROUILLON');
    await subject(current.id, 'PFE-2027-002', HEAD, 'SOUMIS');
    await subject(current.id, 'PFE-2027-003', TEACHER, 'EN_VERIFICATION');
    await subject(current.id, 'PFE-2027-004', TEACHER, 'A_MODIFIER');
    await subject(current.id, 'PFE-2027-005', HEAD, 'REFUSE');
    const a = await subject(current.id, 'PFE-2027-006', TEACHER, 'VALIDE');
    const b = await subject(current.id, 'PFE-2027-007', HEAD, 'VALIDE');
    const c = await subject(current.id, 'PFE-2027-008', TEACHER, 'CLOTURE');

    const accepted = await application(a.id, STUDENT, 'ACCEPTEE');
    await application(b.id, STUDENT, 'EN_ATTENTE');
    await application(b.id, STUDENT_2, 'EN_ATTENTE');
    await application(b.id, 'etu-9002', 'RETIREE');

    const p1 = await project(a.id, STUDENT, COMPLETE, { candidatureId: accepted.id });
    await project(c.id, STUDENT_3, COMPLETE);
    await project(a.id, 'etu-9001', ['AUTORISATION']);
    const p4 = await project(c.id, 'etu-9004', [...COMPLETE, 'RAPPORT_SOUTENANCE'], {
      archiveLe: new Date(),
    });
    const jury = { president: PRESIDENT, examiner: EXAMINER, supervisor: TEACHER };
    await defense(p1.id, 'S-0001', PAST, jury);
    await defense(p4.id, 'S-0002', PAST, jury, { statut: 'RAPPORT_DEPOSE', decision: 'ADMIS' });

    const o = await subject(old.id, 'PFE-2026-001', TEACHER, 'VALIDE');
    await application(o.id, 'etu-9005', 'EN_ATTENTE');
    const po = await project(o.id, 'etu-9006', COMPLETE, { archiveLe: new Date() });
    await defense(po.id, 'S-0003', PAST, jury, { statut: 'RAPPORT_DEPOSE' });
    await project(o.id, 'etu-9007', COMPLETE);
    return { current };
  }

  const INDICATORS = {
    students: 6,
    teachers: 4,
    subjectsProposed: 7,
    subjectsValidated: 3,
    subjectsPublished: 3,
    subjectsUnderReview: 2,
    subjectsToRevise: 1,
    subjectsRejected: 1,
    applications: 4,
    assignedStudents: 4,
    pendingStudents: 1,
    studentsWithoutSubject: 1,
    projectsInProgress: 3,
    completeProjects: 3,
    incompleteProjects: 1,
    defensesScheduled: 2,
    defensesHeld: 2,
    reportsFiled: 1,
    archivedProjects: 1,
  };

  const PENDING_ACTIONS = [
    { code: 'subjectsToReview', count: 2 },
    { code: 'studentsWithoutSubject', count: 1 },
    { code: 'inconsistencies', count: 1 },
    { code: 'projectsToSchedule', count: 1 },
    { code: 'reportsExpected', count: 1 },
  ];

  /**
   * Enseignant ens-0010 : 2 candidatures en attente sur son sujet validé (plus une retirée), un sujet
   * à modifier, un dossier encadré sans autorisation, deux rapports à déposer comme président (l'un
   * de la campagne en cours, l'autre d'une campagne précédente : R38) ; sept soutenances à venir où
   * il siège (dont une d'une campagne précédente) : les cinq premières de la campagne en cours sont
   * renvoyées, par date.
   */
  async function teacherScenario() {
    const old = await campaign({ annee: '2025-2026', active: false });
    const current = await campaign();
    const s1 = await subject(current.id, 'PFE-2027-001', TEACHER, 'VALIDE');
    await application(s1.id, STUDENT, 'EN_ATTENTE');
    await application(s1.id, STUDENT_2, 'EN_ATTENTE');
    await application(s1.id, STUDENT_3, 'RETIREE');
    await subject(current.id, 'PFE-2027-002', TEACHER, 'A_MODIFIER');
    await subject(current.id, 'PFE-2027-003', HEAD, 'A_MODIFIER');
    const s4 = await subject(current.id, 'PFE-2027-004', HEAD, 'VALIDE');
    await application(s4.id, 'etu-9001', 'EN_ATTENTE');
    const oldSubject = await subject(old.id, 'PFE-2026-001', TEACHER, 'VALIDE');
    await application(oldSubject.id, 'etu-9002', 'EN_ATTENTE');

    const s5 = await subject(current.id, 'PFE-2027-005', TEACHER, 'CLOTURE');
    await project(s5.id, 'etu-9003', []);
    await project(s5.id, 'etu-9004', ['AUTORISATION']);

    const s6 = await subject(current.id, 'PFE-2027-006', HEAD, 'CLOTURE');
    const presiding = { president: TEACHER, examiner: EXAMINER, supervisor: HEAD };
    const pa = await project(s6.id, 'etu-9005', COMPLETE);
    await defense(pa.id, 'S-0001', PAST, presiding);
    const pb = await project(s6.id, 'etu-9006', COMPLETE);
    await defense(pb.id, 'S-0002', PAST, presiding, { statut: 'RAPPORT_DEPOSE' });
    const pc = await project(s6.id, 'etu-9007', COMPLETE, { archiveLe: new Date() });
    await defense(pc.id, 'S-0003', PAST, presiding);
    const pd = await project(s6.id, 'etu-9008', COMPLETE);
    await defense(pd.id, 'S-0004', PAST, {
      president: PRESIDENT,
      examiner: TEACHER,
      supervisor: HEAD,
    });
    const po = await project(oldSubject.id, 'etu-9009', COMPLETE);
    await defense(po.id, 'S-0005', PAST, presiding);

    // À venir, insérées dans le désordre.
    const day = (n: number, time: string) => at(addDays(today, n), time);
    const u6 = await project(s6.id, 'etu-9014', COMPLETE);
    await defense(u6.id, 'S-0016', day(5, '09:00'), presiding);
    const u3 = await project(s5.id, 'etu-9011', COMPLETE);
    await defense(u3.id, 'S-0013', day(2, '09:00'), {
      president: PRESIDENT,
      examiner: EXAMINER,
      supervisor: TEACHER,
    });
    const u1 = await project(s6.id, STUDENT, COMPLETE);
    await defense(u1.id, 'S-0011', day(1, '09:00'), presiding);
    const u5 = await project(s6.id, 'etu-9013', COMPLETE);
    await defense(u5.id, 'S-0015', day(3, '09:00'), presiding);
    const u2 = await project(s6.id, 'etu-9010', COMPLETE);
    await defense(u2.id, 'S-0012', day(1, '11:00'), {
      president: PRESIDENT,
      examiner: TEACHER,
      supervisor: HEAD,
    });
    const u4 = await project(s6.id, 'etu-9012', COMPLETE);
    await defense(u4.id, 'S-0014', day(2, '14:00'), presiding);
    const uOld = await project(oldSubject.id, 'etu-9015', COMPLETE);
    await defense(uOld.id, 'S-0010', day(1, '08:00'), presiding);
    const uOther = await project(s6.id, 'etu-9016', COMPLETE);
    await defense(uOther.id, 'S-0017', day(1, '10:00'), {
      president: PRESIDENT,
      examiner: EXAMINER,
      supervisor: HEAD,
    });
    return { current, u1 };
  }

  // ---------------------------------------------------------------- Étudiant

  describe('étudiant', () => {
    it('calendrier, candidatures et affectation de la campagne en cours ; noms résolus sans lire d’autre étudiant', async () => {
      const old = await campaign({ annee: '2025-2026', active: false });
      const current = await campaign();
      const oldSubject = await subject(old.id, 'PFE-2026-001', TEACHER, 'CLOTURE');
      await application(oldSubject.id, STUDENT, 'REFUSEE');
      const s1 = await subject(current.id, 'PFE-2027-001', TEACHER, 'VALIDE');
      const s2 = await subject(current.id, 'PFE-2027-002', HEAD, 'CLOTURE');
      const pending = await application(s1.id, STUDENT, 'EN_ATTENTE');
      const accepted = await application(s2.id, STUDENT, 'ACCEPTEE');
      await application(s1.id, STUDENT_2, 'EN_ATTENTE');
      const assignment = await project(s2.id, STUDENT, ['AUTORISATION'], {
        candidatureId: accepted.id,
      });
      const getPeople = vi.spyOn(referentiel, 'getPeople');

      const res = await get('/dashboard', STUDENT).expect(200);

      expect(res.body.kind).toBe('student');
      expect(res.body.campaign).toMatchObject({
        id: current.id,
        year: 2027,
        status: 'open',
        currentPhase: 'assignment',
        maxApplicationsPerStudent: 3,
      });
      expect(
        res.body.applications.map((a: { id: number; status: string; subject: { ref: string } }) => [
          a.id,
          a.status,
          a.subject.ref,
        ]),
      ).toEqual([
        [accepted.id, 'accepted', 'PFE-2027-002'],
        [pending.id, 'pending', 'PFE-2027-001'],
      ]);
      expect(res.body.applications[0].student).toEqual({
        id: STUDENT,
        firstName: 'Karim',
        lastName: 'Ouali',
      });
      expect(res.body.applications[0].subject.supervisor).toEqual({
        id: HEAD,
        firstName: 'Idir',
        lastName: 'Saidi',
      });
      expect(res.body.assignment).toEqual({
        id: assignment.id,
        studentId: STUDENT,
        subjectRef: 'PFE-2027-002',
        projectId: assignment.id,
        createdAt: assignment.affecteLe.toISOString(),
      });
      // Avec un jeton étudiant, P2 refuse la liste des étudiants : jamais d'etu- dans getPeople.
      const asked = getPeople.mock.calls.flatMap(([ids]) => ids);
      expect(asked.filter((id) => id.startsWith('etu-'))).toEqual([]);
    });

    it("affectation d'une campagne précédente : pas d'affectation ni de candidature dans la campagne en cours", async () => {
      const old = await campaign({ annee: '2025-2026', active: false });
      const current = await campaign();
      const oldSubject = await subject(old.id, 'PFE-2026-001', TEACHER, 'CLOTURE');
      await project(oldSubject.id, STUDENT, COMPLETE);

      const res = await get('/dashboard', STUDENT).expect(200);
      expect(res.body).toMatchObject({ kind: 'student', applications: [], assignment: null });
      expect(res.body.campaign.id).toBe(current.id);
    });

    describe('canApply : peut candidater dans la campagne en cours (N-4, mêmes règles que l’éligibilité)', () => {
      /** Candidatures ouvertes aujourd'hui. */
      const openCampaign = () =>
        campaign({
          ouvertureCandidatures: toDateColumn(addDays(today, -5)),
          clotureCandidatures: toDateColumn(addDays(today, 5)),
        });
      const canApply = async (personId: string) =>
        (await get('/dashboard', personId).expect(200)).body.canApply;

      it('3CS inscrit de l’année, non affecté, candidatures ouvertes : oui, avec ou sans candidature', async () => {
        const current = await openCampaign();
        expect(await canApply(STUDENT)).toBe(true);
        const s1 = await subject(current.id, 'PFE-2027-001', TEACHER, 'VALIDE');
        await application(s1.id, STUDENT, 'EN_ATTENTE');
        expect(await canApply(STUDENT)).toBe(true);
      });

      it('pas de dernière année, plus inscrit, autre année universitaire ou inconnu du référentiel : non', async () => {
        await openCampaign();
        const outside: Partial<Student>[] = [
          { level: '2CS', cohortId: 'pro-2026-2cs' },
          { status: 'suspended' },
          { academicYearId: 'au-2025-2026' },
        ];
        for (const data of outside) {
          referentiel.addStudents(student(STUDENT_2, 'Idir', 'Boukhalfa', data));
          expect(await canApply(STUDENT_2), JSON.stringify(data)).toBe(false);
        }
        referentiel.students.delete(STUDENT_2);
        expect(await canApply(STUDENT_2), 'inconnu du référentiel').toBe(false);
      });

      it('déjà affecté : non', async () => {
        const current = await openCampaign();
        const s1 = await subject(current.id, 'PFE-2027-001', TEACHER, 'CLOTURE');
        await project(s1.id, STUDENT, []);
        expect(await canApply(STUDENT)).toBe(false);
      });

      it('candidatures pas encore ouvertes, ou closes : non', async () => {
        const current = await campaign({
          ouvertureCandidatures: toDateColumn(addDays(today, 2)),
          clotureCandidatures: toDateColumn(addDays(today, 10)),
        });
        expect(await canApply(STUDENT)).toBe(false);
        await prisma.campagne.update({
          where: { id: current.id },
          data: {
            ouvertureCandidatures: toDateColumn(addDays(today, -10)),
            clotureCandidatures: toDateColumn(addDays(today, -1)),
          },
        });
        expect(await canApply(STUDENT)).toBe(false);
      });

      it('référentiel injoignable : non (inscription non vérifiée), le reste du tableau de bord reste', async () => {
        await openCampaign();
        referentiel.unavailable = true;
        const res = await get('/dashboard', STUDENT).expect(200);
        expect(res.body.canApply).toBe(false);
        expect(res.body.applications).toEqual([]);
      });
    });
  });

  // ---------------------------------------------------------------- Enseignant

  describe('enseignant', () => {
    it('à traiter et cinq prochaines soutenances de la campagne en cours, avec son rôle', async () => {
      const { u1 } = await teacherScenario();

      const res = await get('/dashboard', TEACHER).expect(200);

      expect(res.body.kind).toBe('teacher');
      expect(res.body.toDo).toEqual({
        pendingApplications: 2,
        subjectsToRevise: 1,
        authorizationsToUpload: 1,
        // S-0001 (campagne en cours) et S-0005 (campagne précédente, R38).
        reportsToFile: 2,
      });
      expect(
        res.body.upcomingDefenses.map((d: { ref: string; myRole: string }) => [d.ref, d.myRole]),
      ).toEqual([
        ['S-0011', 'president'],
        ['S-0012', 'examiner'],
        ['S-0013', 'supervisor'],
        ['S-0014', 'president'],
        ['S-0015', 'president'],
      ]);
      const [first, second] = res.body.upcomingDefenses;
      expect(first).toMatchObject({
        status: 'scheduled',
        projectId: u1.id,
        start: at(addDays(today, 1), '09:00').toISOString(),
        room: { id: 'sal-c101', label: 'Salle C101' },
        student: { id: STUDENT, firstName: 'Karim', lastName: 'Ouali' },
        subject: {
          ref: 'PFE-2027-006',
          supervisor: { id: HEAD, firstName: 'Idir', lastName: 'Saidi' },
        },
        jury: [
          { id: TEACHER, firstName: 'Meriem', lastName: 'Lounis', role: 'president' },
          { id: EXAMINER, firstName: 'Rayan', lastName: 'Yahiaoui', role: 'examiner' },
          { id: HEAD, firstName: 'Idir', lastName: 'Saidi', role: 'supervisor' },
        ],
      });
      // Étudiant inconnu du référentiel : noms null, la soutenance reste.
      expect(second.student).toEqual(unnamed('etu-9010'));
    });

    it('chef de département : même contenu que les enseignants', async () => {
      await teacherScenario();
      const res = await get('/dashboard', HEAD).expect(200);
      expect(res.body.kind).toBe('teacher');
      expect(res.body.toDo).toEqual({
        pendingApplications: 1,
        subjectsToRevise: 1,
        authorizationsToUpload: 0,
        reportsToFile: 0,
      });
      expect(res.body.upcomingDefenses).toHaveLength(5);
    });

    it("R38 : rapport attendu d'une soutenance d'une campagne précédente, compté pour son président après l'ouverture d'une nouvelle campagne", async () => {
      const previous = await campaign({ annee: '2025-2026' });
      const s = await subject(previous.id, 'PFE-2026-001', HEAD, 'CLOTURE');
      const awaiting = await project(s.id, 'etu-9001', COMPLETE);
      await defense(awaiting.id, 'S-0001', PAST, {
        president: TEACHER,
        examiner: EXAMINER,
        supervisor: HEAD,
      });
      // Non comptées : rapport déposé, dossier archivé.
      const filed = await project(s.id, 'etu-9002', COMPLETE);
      await defense(
        filed.id,
        'S-0002',
        PAST,
        { president: TEACHER, examiner: EXAMINER, supervisor: HEAD },
        { statut: 'RAPPORT_DEPOSE' },
      );
      const archived = await project(s.id, 'etu-9003', COMPLETE, { archiveLe: new Date() });
      await defense(archived.id, 'S-0003', PAST, {
        president: TEACHER,
        examiner: EXAMINER,
        supervisor: HEAD,
      });
      const toDo = async (personId: string) =>
        (await get('/dashboard', personId).expect(200)).body.toDo;
      expect((await toDo(TEACHER)).reportsToFile).toBe(1);

      // La campagne 2025-2026 se ferme, la campagne 2026-2027 s'ouvre.
      await prisma.campagne.update({ where: { id: previous.id }, data: { active: false } });
      await campaign({ annee: '2026-2027' });
      expect(await toDo(TEACHER)).toEqual({
        pendingApplications: 0,
        subjectsToRevise: 0,
        authorizationsToUpload: 0,
        reportsToFile: 1,
      });
      // Seul le président dépose le rapport : l'examinateur et l'encadrant n'ont rien à déposer.
      expect((await toDo(EXAMINER)).reportsToFile).toBe(0);
      expect((await toDo(HEAD)).reportsToFile).toBe(0);
    });

    it('LOG-8 : une soutenance commencée (fin à venir) compte dès son début, comme le dépôt du rapport', async () => {
      const current = await campaign();
      const s = await subject(current.id, 'PFE-2027-001', HEAD, 'CLOTURE');
      const started = await project(s.id, 'etu-9001', COMPLETE);
      // Commencée il y a 10 minutes, fin dans 50 minutes.
      await defense(started.id, 'S-0001', new Date(Date.now() - 10 * 60_000), {
        president: TEACHER,
        examiner: EXAMINER,
        supervisor: HEAD,
      });
      // À venir (dans une heure) : pas encore de rapport possible.
      const later = await project(s.id, 'etu-9002', COMPLETE);
      await defense(later.id, 'S-0002', new Date(Date.now() + 60 * 60_000), {
        president: TEACHER,
        examiner: EXAMINER,
        supervisor: HEAD,
      });
      const res = await get('/dashboard', TEACHER).expect(200);
      expect(res.body.toDo.reportsToFile).toBe(1);
    });
  });

  // ---------------------------------------------------------------- Scolarité

  describe('scolarité', () => {
    it('indicateurs et actions en attente de la campagne en cours', async () => {
      await administrationScenario();
      const res = await get('/dashboard', ADMIN).expect(200);
      expect(res.body).toEqual({
        kind: 'administration',
        indicators: INDICATORS,
        pendingActions: PENDING_ACTIONS,
      });
    });

    it('avant la publication des sujets : aucun sujet publié', async () => {
      const { current } = await administrationScenario();
      await prisma.campagne.update({
        where: { id: current.id },
        data: { publicationSujets: toDateColumn(addDays(today, 5)) },
      });
      const res = await get('/dashboard', ADMIN).expect(200);
      expect(res.body.indicators).toMatchObject({ subjectsValidated: 3, subjectsPublished: 0 });
    });
  });

  // ---------------------------------------------------------------- Sans campagne

  it('sans campagne en cours : contenu vide pour chaque rôle, sauf les rapports à déposer (R38)', async () => {
    const closed = await campaign({ annee: '2025-2026', active: false });
    expect((await get('/dashboard', STUDENT).expect(200)).body).toEqual({
      kind: 'student',
      applications: [],
      assignment: null,
      canApply: false,
    });
    expect((await get('/dashboard', TEACHER).expect(200)).body).toEqual({
      kind: 'teacher',
      toDo: { reportsToFile: 0 },
      upcomingDefenses: [],
    });
    const s = await subject(closed.id, 'PFE-2026-001', HEAD, 'CLOTURE');
    const awaiting = await project(s.id, 'etu-9001', COMPLETE);
    await defense(awaiting.id, 'S-0001', PAST, {
      president: TEACHER,
      examiner: EXAMINER,
      supervisor: HEAD,
    });
    expect((await get('/dashboard', TEACHER).expect(200)).body).toEqual({
      kind: 'teacher',
      toDo: { reportsToFile: 1 },
      upcomingDefenses: [],
    });
    expect((await get('/dashboard', ADMIN).expect(200)).body).toEqual({
      kind: 'administration',
      indicators: {},
      pendingActions: [],
    });
  });

  // ---------------------------------------------------------------- Plusieurs rôles (R16)

  describe('personne à plusieurs rôles (R16 : scolarité > enseignant > étudiant)', () => {
    it('enseignant et scolarité → tableau de la scolarité', async () => {
      await administrationScenario();
      const token = tokenFor(TEACHER, { roles: ['teacher', 'administration'] });
      const res = await getAs('/dashboard', token).expect(200);
      expect(res.body).toEqual({
        kind: 'administration',
        indicators: INDICATORS,
        pendingActions: PENDING_ACTIONS,
      });
      const counters = await getAs('/dashboard/counters', token).expect(200);
      expect(Object.keys(counters.body).sort()).toEqual([
        'assignments',
        'defenses',
        'notifications',
        'projects',
        'subjects',
      ]);
    });

    it('étudiant et enseignant → tableau de l’enseignant', async () => {
      await teacherScenario();
      const token = tokenFor(TEACHER, { roles: ['student', 'teacher'] });
      const res = await getAs('/dashboard', token).expect(200);
      expect(res.body.kind).toBe('teacher');
      expect(res.body.toDo.pendingApplications).toBe(2);
    });
  });

  // ---------------------------------------------------------------- Référentiel injoignable

  describe('référentiel injoignable (Review Focus 2) : les données du PFE restent, noms null', () => {
    it('scolarité : les indicateurs qui dépendent du référentiel sont absents, les autres restent', async () => {
      await administrationScenario();
      referentiel.unavailable = true;
      const res = await get('/dashboard', ADMIN).expect(200);
      const { students, teachers, studentsWithoutSubject, ...fromDatabase } = INDICATORS;
      expect([students, teachers, studentsWithoutSubject]).toHaveLength(3);
      expect(res.body).toEqual({
        kind: 'administration',
        indicators: fromDatabase,
        pendingActions: PENDING_ACTIONS.filter((a) => a.code !== 'studentsWithoutSubject'),
      });
    });

    it('enseignant : soutenances à venir avec des noms null, salle sans libellé', async () => {
      await teacherScenario();
      referentiel.unavailable = true;
      const res = await get('/dashboard', TEACHER).expect(200);
      expect(res.body.toDo.pendingApplications).toBe(2);
      expect(res.body.upcomingDefenses).toHaveLength(5);
      const [first] = res.body.upcomingDefenses;
      expect(first.student).toEqual(unnamed(STUDENT));
      expect(first.room).toEqual({ id: 'sal-c101', label: null });
      expect(first.jury).toEqual([
        { ...unnamed(TEACHER), role: 'president' },
        { ...unnamed(EXAMINER), role: 'examiner' },
        { ...unnamed(HEAD), role: 'supervisor' },
      ]);
    });

    it('étudiant : candidatures avec des noms null', async () => {
      const current = await campaign();
      const s1 = await subject(current.id, 'PFE-2027-001', TEACHER, 'VALIDE');
      await application(s1.id, STUDENT, 'EN_ATTENTE');
      referentiel.unavailable = true;
      const res = await get('/dashboard', STUDENT).expect(200);
      expect(res.body.applications).toHaveLength(1);
      expect(res.body.applications[0].student).toEqual(unnamed(STUDENT));
      expect(res.body.applications[0].subject.supervisor).toEqual(unnamed(TEACHER));
    });
  });

  // ---------------------------------------------------------------- Compteurs du menu

  describe('compteurs du menu', () => {
    beforeEach(async () => {
      await prisma.notification.createMany({
        data: [
          { personId: STUDENT, evenement: 'CANDIDATURE_DECISION', texte: 'Avis 1' },
          { personId: STUDENT, evenement: 'CANDIDATURE_DECISION', texte: 'Avis 2' },
          { personId: STUDENT, evenement: 'CANDIDATURE_DECISION', texte: 'Avis 3', lue: true },
          { personId: TEACHER, evenement: 'CANDIDATURE_NOUVELLE', texte: 'Avis 4' },
          { personId: ADMIN, evenement: 'SUJET_A_VERIFIER', texte: 'Avis 5' },
        ],
      });
    });

    it('par rôle, sur la campagne en cours', async () => {
      await administrationScenario();
      expect((await get('/dashboard/counters', STUDENT).expect(200)).body).toEqual({
        notifications: 2,
        subjects: 2,
        applications: 1,
      });
      expect((await get('/dashboard/counters', TEACHER).expect(200)).body).toEqual({
        notifications: 1,
        subjects: 5,
        applications: 0,
        supervised: 4,
        juries: 2,
      });
      expect((await get('/dashboard/counters', HEAD).expect(200)).body).toEqual({
        notifications: 0,
        subjects: 2,
        applications: 2,
        supervised: 0,
        juries: 0,
      });
      expect((await get('/dashboard/counters', ADMIN).expect(200)).body).toEqual({
        notifications: 1,
        subjects: 2,
        assignments: 2,
        projects: 1,
        defenses: 1,
      });
    });

    it('étudiant avant la publication des sujets : aucun sujet ouvert', async () => {
      const { current } = await administrationScenario();
      await prisma.campagne.update({
        where: { id: current.id },
        data: { publicationSujets: toDateColumn(addDays(today, 5)) },
      });
      expect((await get('/dashboard/counters', STUDENT).expect(200)).body).toMatchObject({
        subjects: 0,
      });
    });

    it('sans campagne en cours : les avis seulement', async () => {
      await campaign({ active: false });
      expect((await get('/dashboard/counters', STUDENT).expect(200)).body).toEqual({
        notifications: 2,
      });
      expect((await get('/dashboard/counters', ADMIN).expect(200)).body).toEqual({
        notifications: 1,
      });
    });

    it('référentiel injoignable : le compteur des affectations de la scolarité est absent', async () => {
      await administrationScenario();
      referentiel.unavailable = true;
      expect((await get('/dashboard/counters', ADMIN).expect(200)).body).toEqual({
        notifications: 1,
        subjects: 2,
        projects: 1,
        defenses: 1,
      });
    });
  });

  // ---------------------------------------------------------------- Export

  describe('export Excel des indicateurs', () => {
    /** Cellules de la feuille, par ligne : [libellé, valeur]. */
    const sheetRows = (file: Buffer): (string | number)[][] => {
      const sheet = readZip(file).get('xl/worksheets/sheet1.xml')?.toString('utf8') ?? '';
      const rows = new Map<number, (string | number)[]>();
      for (const match of sheet.matchAll(
        /<c r="([A-Z]+)(\d+)"[^>]*>(?:<v>([^<]*)<\/v>|<is><t xml:space="preserve">([^<]*)<\/t><\/is>)<\/c>/g,
      )) {
        const row = Number(match[2]);
        const value = match[3] !== undefined ? Number(match[3]) : (match[4] ?? '');
        rows.set(row, [...(rows.get(row) ?? []), value]);
      }
      return [...rows.entries()].sort(([a], [b]) => a - b).map(([, cells]) => cells);
    };
    const download = (personId: string) => get('/dashboard/export', personId).responseType('blob');

    it('une ligne par indicateur de la campagne en cours', async () => {
      await administrationScenario();
      const res = await download(ADMIN).expect(200);
      expect(res.headers['content-type']).toBe(XLSX_TYPE);
      expect(res.headers['content-disposition']).toBe(
        'attachment; filename="indicateurs_pfe.xlsx"',
      );
      expect(sheetRows(res.body as Buffer)).toEqual([
        ['Campagne 2026-2027', 'Valeur'],
        ['Étudiants concernés par le PFE', 6],
        ['Enseignants en activité', 4],
        ['Sujets proposés', 7],
        ['Sujets validés', 3],
        ['Sujets publiés', 3],
        ['Sujets en vérification ou soumis', 2],
        ["Sujets à modifier par l'enseignant", 1],
        ['Sujets refusés', 1],
        ['Candidatures enregistrées', 4],
        ['Étudiants affectés', 4],
        ['Étudiants avec une candidature en attente', 1],
        ['Étudiants sans sujet', 1],
        ['Projets en cours', 3],
        ['Dossiers complets', 3],
        ['Dossiers incomplets', 1],
        ['Soutenances programmées', 2],
        ['Soutenances réalisées', 2],
        ['Rapports de soutenance déposés', 1],
        ['Dossiers archivés', 1],
      ]);
    });

    it('référentiel injoignable : les indicateurs du référentiel sont signalés, pas inventés', async () => {
      await administrationScenario();
      referentiel.unavailable = true;
      const rows = sheetRows((await download(ADMIN).expect(200)).body as Buffer);
      expect(rows[1]).toEqual(['Étudiants concernés par le PFE', 'Référentiel injoignable']);
      expect(rows[2]).toEqual(['Enseignants en activité', 'Référentiel injoignable']);
      expect(rows[12]).toEqual(['Étudiants sans sujet', 'Référentiel injoignable']);
      expect(rows[3]).toEqual(['Sujets proposés', 7]);
    });

    it('sans campagne en cours → 404', async () => {
      await campaign({ active: false });
      const res = await get('/dashboard/export', ADMIN).expect(404);
      expect(res.body).toMatchObject({
        code: 'RESOURCE_NOT_FOUND',
        message: "Aucune campagne PFE n'est ouverte. La scolarité doit d'abord la préparer.",
      });
    });
  });
});
