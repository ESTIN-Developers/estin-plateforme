import { Logger, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, localDay, pfeTimeZone } from '../common/dates.js';
import { ENROLMENT_UNVERIFIED, NOT_FINAL_YEAR } from '../common/enrolment.js';
import type { PfePrismaService } from '../database/pfe-prisma.service.js';
import type { Prisma, StatutSujet } from '../generated/prisma/client.js';
import type { Student } from '../referentiel/referentiel.client.js';
import { createPfeTestApp } from '../testing/create-pfe-test-app.js';
import { FakeReferentiel } from '../testing/fake-referentiel.js';
import { createPfeTestDatabase, type PfeTestDatabase } from '../testing/pfe-test-database.js';
import { SubjectsService } from './subjects.service.js';

/**
 * Règles de l'ancien service des sujets (code:apps/api/src/modules/sujet/sujet.service.ts), de la
 * clôture et de l'éligibilité (code:apps/api/src/modules/candidature/candidature.service.ts :
 * `cloturer`, `eligibilite`, `verifierPostulable`), et cas « Sujets » de
 * code:apps/api/test/parcours.e2e-spec.ts, sur une vraie base (base jetable,
 * `pnpm --filter @estin/pfe-backend test:db`), à travers l'API du module.
 *
 * Personnes : comptes de test de P1 (identifiants seulement ; les noms viennent du référentiel).
 */

const API = '/api/v1/pfe/subjects';
const ADMIN = 'adm-0001';
const TEACHER = 'ens-0010';
/** Enseignant ET chef de département (deux rôles dans le jeton). */
const HEAD = 'ens-0009';
const OTHER_TEACHER = 'ens-0002';
const STUDENT = 'etu-0083';
const STUDENT_2 = 'etu-0001';
const STUDENT_3 = 'etu-0055';

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const today = localDay(new Date(), pfeTimeZone());

/** Étudiant de dernière année (3CS), inscrit cette année : peut candidater (R46). */
const finalYear = (id: string): Student => ({
  id,
  firstName: `Prénom ${id}`,
  lastName: `Nom ${id}`,
  email: null,
  registrationNumber: '2022-0001',
  cohortId: 'pro-2026-3cs-ia',
  groupId: null,
  level: '3CS',
  departmentId: 'dep-ia',
  academicYearId: 'au-2026-2027',
  status: 'enrolled',
});

const PROBLEM =
  'Les enseignants corrigent chaque semestre des centaines de projets et retrouvent les mêmes ' +
  'défauts de conception. Quelles analyses statiques détectent ces défauts de façon fiable, et ' +
  "comment présenter les résultats pour qu'ils aident l'étudiant à progresser ?";

/** Sujet complet (ancien parcours e2e), prêt à être soumis. */
const COMPLETE = {
  title: 'Analyse statique de code Java',
  domain: 'Génie logiciel',
  description:
    "L'école souhaite détecter automatiquement les défauts récurrents dans les projets Java des étudiants.",
  problemStatement: PROBLEM,
  expectedResults: ['Un catalogue des défauts fréquents', 'Un analyseur intégré'],
  technologies: ['Java', 'PMD', 'SpotBugs'],
  skills: 'Java, compilation',
  capacity: 1,
};

describe('sujets (base réelle)', () => {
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
    await prisma.affectation.deleteMany();
    await prisma.candidature.deleteMany();
    await prisma.sujet.deleteMany();
    await prisma.campagne.deleteMany();
    referentiel.people.clear();
    referentiel.students.clear();
    referentiel.teachers.clear();
    referentiel.unavailable = false;
    referentiel.currentAcademicYearId = 'au-2026-2027';
    referentiel.addStudents(finalYear(STUDENT), finalYear(STUDENT_2), finalYear(STUDENT_3));
    referentiel.addTeachers(
      {
        id: TEACHER,
        firstName: 'Meriem',
        lastName: 'Lounis',
        email: null,
        departmentId: 'dep-ia',
        domains: ['Intelligence artificielle', 'Génie logiciel'],
      },
      {
        id: HEAD,
        firstName: 'Idir',
        lastName: 'Saidi',
        email: null,
        departmentId: 'dep-ia',
        domains: ['Apprentissage automatique'],
      },
      {
        id: OTHER_TEACHER,
        firstName: 'Rayan',
        lastName: 'Yahiaoui',
        email: null,
        departmentId: 'dep-cp',
        domains: [],
      },
    );
    vi.restoreAllMocks();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  type Method = 'get' | 'post' | 'patch' | 'delete';
  const call = (method: Method, path: string, personId: string, body?: object) => {
    const req = request(app.getHttpServer())
      [method](`${API}${path}`)
      .set('Authorization', `Bearer ${tokenFor(personId)}`);
    return body ? req.send(body) : req;
  };

  /**
   * Campagne 2026-2027 active : propositions ouvertes (fin dans 10 jours), sujets publiés et
   * candidatures ouvertes depuis hier ; 3 sujets par enseignant, 2 étudiants par sujet, 3 candidatures.
   * Plus une campagne 2025-2026 close.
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
        finPropositions: day(addDays(today, 10)),
        publicationSujets: day(addDays(today, -1)),
        ouvertureCandidatures: day(addDays(today, -1)),
        clotureCandidatures: day(addDays(today, 20)),
        maxSujetsParEnseignant: 3,
        maxEtudiantsParSujet: 2,
        maxCandidatures: 3,
        ...active,
      },
    });
    return { closed, current };
  }

  let fixtureCounter = 0;
  /** Sujet posé directement en base (cote `FIX-…`, jamais produite par l'API). */
  async function subject(
    campagneId: number,
    data: Partial<Prisma.SujetUncheckedCreateInput> & { statut?: StatutSujet } = {},
  ) {
    fixtureCounter += 1;
    const titre = data.titre ?? `Sujet de test ${fixtureCounter}`;
    return prisma.sujet.create({
      data: {
        ref: `FIX-${String(fixtureCounter).padStart(4, '0')}`,
        campagneId,
        teacherId: TEACHER,
        titre,
        domaine: 'Génie logiciel',
        description: 'Description',
        problematique: PROBLEM,
        objectifs: ['Un prototype'],
        technologies: ['TypeScript'],
        competences: 'Programmation',
        capacite: 2,
        statut: 'VALIDE',
        recherche: titre.toLowerCase(),
        soumisLe: new Date(),
        ...data,
      },
    });
  }

  /** Plus grand identifiant du journal, à relever avant l'opération (le journal n'est jamais vidé). */
  const journalMark = async () =>
    (await prisma.journalEntry.aggregate({ _max: { id: true } }))._max.id ?? 0;
  const journalSince = (mark: number) =>
    prisma.journalEntry.findMany({ where: { id: { gt: mark } }, orderBy: { id: 'asc' } });

  // ------------------------------------------------------------------ Proposition

  describe('proposition par l’enseignant', () => {
    it('enregistre un brouillon, refuse une soumission incomplète, accepte une soumission complète', async () => {
      await campaigns();

      const draft = await call('post', '', TEACHER, { title: 'Analyse statique de code Java' });
      expect(draft.status).toBe(201);
      expect(draft.body).toEqual({
        ref: expect.stringMatching(/^PFE-2027-\d{3}$/),
        title: 'Analyse statique de code Java',
        domain: null,
        status: 'draft',
        supervisor: { id: TEACHER, firstName: 'Meriem', lastName: 'Lounis' },
        capacity: 1,
        placesLeft: 1,
        applicationCount: 0,
        updatedAt: expect.any(String),
        description: null,
        problemStatement: null,
        expectedResults: [],
        technologies: [],
        skills: null,
        conditions: null,
        changeRequest: null,
        rejectionReason: null,
      });
      const ref: string = draft.body.ref;
      // Colonnes NOT NULL : texte vide (domaine par défaut neutre) ; aucun nom dans la recherche.
      const row = await prisma.sujet.findUniqueOrThrow({ where: { ref } });
      expect(row).toMatchObject({
        teacherId: TEACHER,
        domaine: '',
        description: '',
        problematique: '',
        competences: '',
        capacite: 1,
        statut: 'BROUILLON',
        recherche: 'analyse statique de code java',
      });

      const incomplete = await call('post', `/${ref}/submission`, TEACHER);
      expect(incomplete.status).toBe(422);
      expect(incomplete.body.code).toBe('VALIDATION_FAILED');
      expect(incomplete.body.message).toBe('Le sujet est incomplet.');
      expect(incomplete.body.detail.fields.map((f: { path: string }) => f.path)).toEqual([
        'domain',
        'description',
        'problemStatement',
        'expectedResults',
        'technologies',
        'skills',
      ]);

      const mark = await journalMark();
      const submitted = await call('patch', `/${ref}`, TEACHER, { ...COMPLETE, submit: true });
      expect(submitted.status).toBe(200);
      expect(submitted.body).toMatchObject({
        status: 'submitted',
        domain: 'Génie logiciel',
        problemStatement: PROBLEM,
        expectedResults: COMPLETE.expectedResults,
      });
      expect(await journalSince(mark)).toEqual([
        expect.objectContaining({
          personId: TEACHER,
          categorie: 'SUJET',
          action: 'Sujet soumis',
          objet: ref,
          cote: ref,
          detail: 'Analyse statique de code Java',
        }),
      ]);
      const saved = await prisma.sujet.findUniqueOrThrow({ where: { ref } });
      expect(saved.recherche).toBe(
        'analyse statique de code java genie logiciel java pmd spotbugs',
      );
      expect(saved.recherche).not.toMatch(/lounis|meriem/);
    });

    it("refuse un sujet au-delà du quota de l'enseignant (les sujets refusés ne comptent pas)", async () => {
      const { current } = await campaigns();
      await subject(current.id);
      await subject(current.id, { statut: 'BROUILLON' });
      await subject(current.id, { statut: 'REFUSE' });

      expect((await call('post', '', TEACHER, { title: 'Troisième sujet' })).status).toBe(201);
      const res = await call('post', '', TEACHER, { title: 'Un sujet de trop' });
      expect(res.status).toBe(422);
      expect(res.body).toEqual({
        code: 'PFE_SUBJECT_LIMIT_REACHED',
        message: "Vous proposez déjà 3 sujets, le maximum fixé par l'école est 3.",
        detail: { count: 3, max: 3 },
      });
    });

    it('le titre est exigé même pour un brouillon ; la capacité suit le règlement de la campagne', async () => {
      await campaigns();
      const res = await call('post', '', TEACHER, { capacity: 3 });
      expect(res.status).toBe(422);
      expect(res.body.detail.fields).toEqual([
        { path: 'title', rule: 'REQUIRED', message: 'Saisissez le titre du sujet.' },
        {
          path: 'capacity',
          rule: 'MAXIMUM',
          message: '2 étudiants au maximum selon le règlement.',
        },
      ]);
    });

    it('après la fin des propositions : soumission refusée (409 PFE_CAMPAIGN_CLOSED), brouillon accepté', async () => {
      await campaigns({ finPropositions: day(addDays(today, -1)) });
      const res = await call('post', '', TEACHER, { ...COMPLETE, submit: true });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('PFE_CAMPAIGN_CLOSED');
      expect(res.body.message).toMatch(/^Les propositions de sujets sont closes depuis le /);

      const draft = await call('post', '', TEACHER, COMPLETE);
      expect(draft.status).toBe(201);
      expect((await call('post', `/${draft.body.ref}/submission`, TEACHER)).body.code).toBe(
        'PFE_CAMPAIGN_CLOSED',
      );
    });

    it('sans campagne ouverte : proposition refusée (409 PFE_CAMPAIGN_CLOSED), listes vides', async () => {
      const res = await call('post', '', TEACHER, { title: 'Sujet' });
      expect(res.status).toBe(409);
      expect(res.body).toEqual({
        code: 'PFE_CAMPAIGN_CLOSED',
        message: "Aucune campagne PFE n'est ouverte : les propositions de sujets sont fermées.",
      });
      expect((await call('get', '/mine', TEACHER)).body).toEqual({ data: [] });
      expect((await call('get', '/catalog', STUDENT)).body).toEqual({
        data: [],
        pagination: { page: 1, pageSize: 25, totalItems: 0, totalPages: 0 },
      });
      expect((await call('get', '', ADMIN)).body.data).toEqual([]);
    });

    it('modifier, supprimer : seulement ses brouillons et ses sujets à modifier', async () => {
      const { current } = await campaigns();
      const draft = await subject(current.id, { statut: 'BROUILLON' });
      const submitted = await subject(current.id, { statut: 'SOUMIS' });

      // Sujet d'un autre enseignant : introuvable.
      expect((await call('patch', `/${draft.ref}`, OTHER_TEACHER, { title: 'X' })).status).toBe(
        404,
      );
      expect((await call('delete', `/${draft.ref}`, OTHER_TEACHER)).status).toBe(404);

      const edit = await call('patch', `/${submitted.ref}`, TEACHER, { title: 'Nouveau titre' });
      expect(edit.status).toBe(409);
      expect(edit.body).toEqual({
        code: 'PFE_SUBJECT_NOT_EDITABLE',
        message: 'Le sujet est soumis : il ne peut plus être modifié.',
      });
      const remove = await call('delete', `/${submitted.ref}`, TEACHER);
      expect(remove.status).toBe(409);
      expect(remove.body.code).toBe('PFE_SUBJECT_NOT_EDITABLE');

      // Champs vidés : `null` (ou texte vide) ; champ absent : inchangé.
      const cleared = await call('patch', `/${draft.ref}`, TEACHER, {
        skills: null,
        conditions: '',
        technologies: null,
      });
      expect(cleared.status).toBe(200);
      expect(cleared.body).toMatchObject({
        title: draft.titre,
        skills: null,
        conditions: null,
        technologies: [],
        description: 'Description',
      });
      expect(await prisma.sujet.findUniqueOrThrow({ where: { id: draft.id } })).toMatchObject({
        competences: '',
        conditions: null,
        technologies: [],
      });
      expect((await call('patch', `/${draft.ref}`, TEACHER, { title: null })).body.detail).toEqual({
        fields: [{ path: 'title', rule: 'REQUIRED', message: 'Saisissez le titre du sujet.' }],
      });

      expect((await call('delete', `/${draft.ref}`, TEACHER)).status).toBe(204);
      expect(await prisma.sujet.findUnique({ where: { id: draft.id } })).toBeNull();
    });

    it('resoumission après la date limite fixée par la scolarité → 409 ; enregistrer reste possible', async () => {
      const { current } = await campaigns();
      const toFix = await subject(current.id, {
        statut: 'A_MODIFIER',
        remarque: 'Précisez le volume de données.',
        modifierAvant: day(addDays(today, -1)),
      });

      const late = await call('post', `/${toFix.ref}/submission`, TEACHER);
      expect(late.status).toBe(409);
      expect(late.body.code).toBe('PFE_SUBJECT_NOT_EDITABLE');
      expect(late.body.message).toMatch(
        /^Le délai de modification a pris fin le .+\. Contactez la scolarité\.$/,
      );
      expect((await call('patch', `/${toFix.ref}`, TEACHER, { skills: 'Python' })).status).toBe(
        200,
      );
    });

    it("un sujet d'une campagne close ne se modifie plus (409 PFE_CAMPAIGN_CLOSED)", async () => {
      const { closed } = await campaigns();
      const old = await subject(closed.id, { statut: 'BROUILLON' });
      const res = await call('patch', `/${old.ref}`, TEACHER, { title: 'Nouveau' });
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('PFE_CAMPAIGN_CLOSED');
    });
  });

  // ------------------------------------------------------------------ Décisions

  describe('décisions de la scolarité', () => {
    it('demande des modifications, reçoit la nouvelle version et la valide', async () => {
      await campaigns();
      const created = await call('post', '', TEACHER, { ...COMPLETE, submit: true });
      const ref: string = created.body.ref;

      const past = await call('post', `/${ref}/change-request`, ADMIN, {
        remark: 'Précisez le volume de projets analysés.',
        dueDate: addDays(today, -1),
      });
      expect(past.status).toBe(422);
      expect(past.body).toEqual({
        code: 'VALIDATION_FAILED',
        message: 'La date limite ne peut pas être passée.',
        detail: {
          fields: [
            { path: 'dueDate', rule: 'NOT_IN_PAST', message: 'Choisissez une date à venir.' },
          ],
        },
      });

      const dueDate = addDays(today, 7);
      const changes = await call('post', `/${ref}/change-request`, ADMIN, {
        remark: 'Précisez le volume de projets analysés.',
        dueDate,
      });
      expect(changes.status).toBe(200);
      expect(changes.body).toMatchObject({
        status: 'changes-requested',
        changeRequest: { remark: 'Précisez le volume de projets analysés.', dueDate },
      });
      const notices = await prisma.notification.findMany({ where: { personId: TEACHER } });
      expect(notices).toEqual([
        expect.objectContaining({
          evenement: 'SUJET_DECISION',
          texte: expect.stringContaining(`sur le sujet ${ref}, à resoumettre avant le`),
          lien: `/pfe/enseignant/sujets/${ref}`,
        }),
      ]);

      const resubmitted = await call('patch', `/${ref}`, TEACHER, {
        title: 'Analyse statique des projets Java',
        submit: true,
      });
      expect(resubmitted.status).toBe(200);
      expect(resubmitted.body.status).toBe('submitted');

      const validated = await call('post', `/${ref}/validation`, ADMIN);
      expect(validated.status).toBe(200);
      expect(validated.body).toMatchObject({ status: 'validated', changeRequest: null });

      const history = await call('get', `/${ref}/history`, TEACHER);
      expect(history.status).toBe(200);
      expect(history.body.data.map((entry: { action: string }) => entry.action)).toEqual([
        'Sujet validé',
        'Sujet soumis de nouveau',
        'Modifications demandées',
        'Sujet soumis',
      ]);
      const [validation, , , submission] = history.body.data;
      expect(submission).toEqual({
        id: expect.any(Number),
        category: 'subject',
        action: 'Sujet soumis',
        at: expect.any(String),
        person: { id: TEACHER, firstName: 'Meriem', lastName: 'Lounis' },
        target: ref,
        detail: 'Analyse statique de code Java',
      });
      // Personnel administratif : le référentiel ne le résout pas, son identifiant le désigne.
      expect(validation).toMatchObject({
        person: { id: ADMIN, firstName: null, lastName: null },
        detail: 'Publié aux étudiants',
      });
      expect(
        await prisma.notification.count({
          where: { personId: TEACHER, evenement: 'SUJET_DECISION' },
        }),
      ).toBe(2);
    });

    it('refuse un sujet avec un motif et ne le montre pas aux étudiants', async () => {
      const { current } = await campaigns();
      const s = await subject(current.id, { statut: 'EN_VERIFICATION' });

      const rejected = await call('post', `/${s.ref}/rejection`, ADMIN, {
        reason: 'Le matériel nécessaire est indisponible cette année.',
      });
      expect(rejected.status).toBe(200);
      expect(rejected.body).toMatchObject({
        status: 'rejected',
        rejectionReason: 'Le matériel nécessaire est indisponible cette année.',
      });

      const again = await call('post', `/${s.ref}/validation`, ADMIN);
      expect(again.status).toBe(409);
      expect(again.body).toEqual({
        code: 'PFE_SUBJECT_NOT_EDITABLE',
        message: `Le sujet ${s.ref} est refusé : cette décision n'est plus possible.`,
      });
      expect((await call('get', `/${s.ref}`, STUDENT)).status).toBe(404);
      expect(await prisma.notification.findMany({ where: { personId: TEACHER } })).toEqual([
        expect.objectContaining({
          evenement: 'SUJET_DECISION',
          texte: `Votre sujet ${s.ref} est refusé. Motif : Le matériel nécessaire est indisponible cette année.`,
        }),
      ]);
    });

    it('prise en charge : soumis → en vérification, une seule fois', async () => {
      const { current } = await campaigns();
      const s = await subject(current.id, { statut: 'SOUMIS' });

      const mark = await journalMark();
      const res = await call('post', `/${s.ref}/review`, ADMIN);
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('in-review');
      expect(await journalSince(mark)).toEqual([
        expect.objectContaining({
          personId: ADMIN,
          action: 'Passé en vérification',
          cote: s.ref,
        }),
      ]);
      expect((await call('post', `/${s.ref}/review`, ADMIN)).status).toBe(409);
      expect((await call('post', '/FIX-9999/review', ADMIN)).status).toBe(404);
    });

    it('onglets de vérification : statuts, ordre, pagination ; seulement la campagne en cours', async () => {
      const { current, closed } = await campaigns();
      const late = await subject(current.id, {
        statut: 'SOUMIS',
        soumisLe: new Date('2026-11-20'),
      });
      const early = await subject(current.id, {
        statut: 'EN_VERIFICATION',
        soumisLe: new Date('2026-11-10'),
      });
      const toFix = await subject(current.id, { statut: 'A_MODIFIER' });
      const validated = await subject(current.id, { statut: 'VALIDE' });
      const closedSubject = await subject(current.id, { statut: 'CLOTURE' });
      const rejected = await subject(current.id, { statut: 'REFUSE' });
      await subject(current.id, { statut: 'BROUILLON' });
      await subject(closed.id, { statut: 'SOUMIS' });

      const refs = async (query: string) =>
        (await call('get', query, ADMIN)).body.data.map((s: { ref: string }) => s.ref);
      expect(await refs('')).toEqual([early.ref, late.ref]);
      expect(await refs('?tab=changes-requested')).toEqual([toFix.ref]);
      expect(await refs('?tab=validated')).toEqual([validated.ref, closedSubject.ref]);
      expect(await refs('?tab=rejected')).toEqual([rejected.ref]);

      const second = await call('get', '?tab=to-review&page=2&pageSize=1', ADMIN);
      expect(second.body).toEqual({
        data: [expect.objectContaining({ ref: late.ref, status: 'submitted' })],
        pagination: { page: 2, pageSize: 1, totalItems: 2, totalPages: 2 },
      });
    });

    it('contrôles avant décision : domaine de l’encadrant, quota, titres proches', async () => {
      const { current } = await campaigns();
      const s = await subject(current.id, {
        statut: 'SOUMIS',
        titre: "Détection d'anomalies dans les transactions bancaires",
        domaine: 'intelligence ARTIFICIELLE',
      });
      await subject(current.id, { statut: 'BROUILLON' });
      const close = await subject(current.id, {
        teacherId: OTHER_TEACHER,
        statut: 'VALIDE',
        titre: 'Detection des anomalies de transactions par apprentissage',
      });
      await subject(current.id, {
        teacherId: OTHER_TEACHER,
        statut: 'BROUILLON',
        titre: 'Détection des anomalies bancaires en brouillon',
      });

      const res = await call('get', `/${s.ref}/checks`, ADMIN);
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([
        {
          code: 'SUPERVISOR_DOMAIN',
          ok: true,
          message: "Domaine couvert par l'encadrant.",
          detail: {
            domain: 'intelligence ARTIFICIELLE',
            supervisorDomains: ['Intelligence artificielle', 'Génie logiciel'],
          },
        },
        {
          code: 'TEACHER_QUOTA',
          ok: true,
          message: "L'encadrant propose 1 sujet sur 3 possibles.",
          detail: { count: 1, max: 3 },
        },
        {
          code: 'SIMILAR_TITLES',
          ok: false,
          message: `Sujet proche : ${close.ref} « ${close.titre} »`,
          detail: { similar: [{ ref: close.ref, title: close.titre }] },
        },
      ]);

      referentiel.unavailable = true;
      const down = await call('get', `/${s.ref}/checks`, ADMIN);
      expect(down.body.data[0]).toEqual({
        code: 'SUPERVISOR_DOMAIN',
        ok: false,
        message:
          "Domaines de l'encadrant inconnus : le référentiel ne répond pas ou ne connaît pas l'enseignant.",
        detail: { domain: 'intelligence ARTIFICIELLE', supervisorDomains: null },
      });
    });
  });

  // ------------------------------------------------------------------ Lecture

  describe('lecture et catalogue', () => {
    it('un étudiant ne voit que les sujets validés', async () => {
      const { current } = await campaigns();
      const statuses: StatutSujet[] = [
        'BROUILLON',
        'SOUMIS',
        'EN_VERIFICATION',
        'A_MODIFIER',
        'VALIDE',
        'REFUSE',
        'CLOTURE',
      ];
      const byStatus = new Map<StatutSujet, string>();
      for (const statut of statuses)
        byStatus.set(statut, (await subject(current.id, { statut })).ref);
      const visible = [byStatus.get('VALIDE'), byStatus.get('CLOTURE')];

      const catalog = await call('get', '/catalog', STUDENT);
      expect(catalog.status).toBe(200);
      expect(catalog.body.data.map((s: { ref: string }) => s.ref)).toEqual(visible);
      expect(catalog.body.data.map((s: { status: string }) => s.status)).toEqual([
        'validated',
        'closed',
      ]);

      for (const [statut, ref] of byStatus) {
        const res = await call('get', `/${ref}`, STUDENT);
        expect(res.status, statut).toBe(visible.includes(ref) ? 200 : 404);
        if (res.status === 404) {
          expect(res.body).toEqual({
            code: 'RESOURCE_NOT_FOUND',
            message: "Ce sujet n'existe pas.",
          });
        }
        // Un autre enseignant voit le catalogue, pas les sujets en cours de l'encadrant ; la scolarité voit tout.
        expect((await call('get', `/${ref}`, OTHER_TEACHER)).status, statut).toBe(
          visible.includes(ref) ? 200 : 404,
        );
        expect((await call('get', `/${ref}`, TEACHER)).status, statut).toBe(200);
        expect((await call('get', `/${ref}`, ADMIN)).status, statut).toBe(200);
      }
    });

    it('avant la publication des sujets, rien pour un étudiant ; les enseignants voient le catalogue', async () => {
      const { current } = await campaigns({ publicationSujets: day(addDays(today, 2)) });
      const s = await subject(current.id, { statut: 'VALIDE' });

      expect((await call('get', '/catalog', STUDENT)).body.data).toEqual([]);
      expect((await call('get', '/catalog/domains', STUDENT)).body).toEqual({ data: [] });
      expect((await call('get', `/${s.ref}`, STUDENT)).status).toBe(404);
      // LOG-4 : l'éligibilité ne confirme pas l'existence d'un sujet avant la publication.
      const eligibility = await call('get', `/${s.ref}/eligibility`, STUDENT);
      expect(eligibility.status).toBe(404);
      expect(eligibility.body).toEqual({
        code: 'RESOURCE_NOT_FOUND',
        message: (await call('get', `/${s.ref}`, STUDENT)).body.message,
      });
      expect((await call('get', '/catalog', OTHER_TEACHER)).body.data).toHaveLength(1);
      expect((await call('get', `/${s.ref}`, OTHER_TEACHER)).status).toBe(200);
    });

    it('un enseignant chef de département voit ses sujets une seule fois', async () => {
      const { current } = await campaigns();
      const draft = await subject(current.id, { teacherId: HEAD, statut: 'BROUILLON' });
      const validated = await subject(current.id, { teacherId: HEAD, statut: 'VALIDE' });
      const others = await subject(current.id, { statut: 'VALIDE' });

      const mine = await call('get', '/mine', HEAD);
      expect(mine.status).toBe(200);
      expect(mine.body.data.map((s: { ref: string }) => s.ref)).toEqual([draft.ref, validated.ref]);
      expect(mine.body.data[0].supervisor).toEqual({
        id: HEAD,
        firstName: 'Idir',
        lastName: 'Saidi',
      });

      const catalog = await call('get', '/catalog', HEAD);
      expect(catalog.body.data.map((s: { ref: string }) => s.ref)).toEqual([
        validated.ref,
        others.ref,
      ]);
      expect(catalog.body.pagination.totalItems).toBe(2);
      expect((await call('get', `/${draft.ref}/history`, HEAD)).status).toBe(200);
    });

    it('recherche sans accents ni majuscules, par encadrant ; filtres domaine et places', async () => {
      const { current } = await campaigns();
      const fraud = await subject(current.id, {
        titre: 'Détection de fraudes bancaires',
        recherche: 'detection de fraudes bancaires',
        domaine: 'Intelligence artificielle',
      });
      const intrusion = await subject(current.id, {
        teacherId: OTHER_TEACHER,
        titre: "Détection d'intrusions réseau",
        recherche: "detection d'intrusions reseau",
        domaine: 'Cybersécurité',
        statut: 'CLOTURE',
      });
      await subject(current.id, {
        teacherId: OTHER_TEACHER,
        titre: 'Application mobile',
        recherche: 'application mobile',
      });

      const refs = async (query: string) =>
        (await call('get', `/catalog${query}`, STUDENT)).body.data.map(
          (s: { ref: string }) => s.ref,
        );
      expect(await refs('?q=DETECTION')).toEqual([fraud.ref, intrusion.ref]);
      expect(await refs('?q=lounis')).toEqual([fraud.ref]);
      expect(await refs('?q=Rayan%20Yahi')).toHaveLength(2);
      expect(await refs('?domain=Cybers%C3%A9curit%C3%A9')).toEqual([intrusion.ref]);
      expect(await refs('?q=detection&availability=open')).toEqual([fraud.ref]);
    });

    it('recherche : « % » et « _ » cherchés tels quels, jamais comme jokers', async () => {
      const { current } = await campaigns();
      const percent = await subject(current.id, {
        titre: 'Réduire de 30 % la consommation des serveurs',
        recherche: 'reduire de 30 % la consommation des serveurs',
      });
      const underscore = await subject(current.id, {
        titre: 'Supervision du service net_flow',
        recherche: 'supervision du service net_flow',
      });
      await subject(current.id, { titre: 'Application mobile', recherche: 'application mobile' });

      const refs = async (q: string) =>
        (await call('get', `/catalog?q=${encodeURIComponent(q)}`, STUDENT)).body.data.map(
          (s: { ref: string }) => s.ref,
        );
      expect(await refs('%')).toEqual([percent.ref]);
      expect(await refs('30 %')).toEqual([percent.ref]);
      expect(await refs('_')).toEqual([underscore.ref]);
      expect(await refs('net_flow')).toEqual([underscore.ref]);
      expect(await refs('\\')).toEqual([]);
    });

    it('domaines du catalogue : sans doublon, par ordre alphabétique, sujets publiés seulement', async () => {
      const { current } = await campaigns();
      await subject(current.id, { domaine: 'Réseaux' });
      await subject(current.id, { domaine: 'Génie logiciel' });
      await subject(current.id, { domaine: 'Réseaux', statut: 'CLOTURE' });
      await subject(current.id, { domaine: 'Bases de données', statut: 'SOUMIS' });

      expect((await call('get', '/catalog/domains', STUDENT)).body).toEqual({
        data: ['Génie logiciel', 'Réseaux'],
      });
    });

    it('places restantes et candidatures (hors retirées)', async () => {
      const { current } = await campaigns();
      const s = await subject(current.id, { capacite: 2 });
      await prisma.candidature.createMany({
        data: [
          { sujetId: s.id, studentId: STUDENT, statut: 'EN_ATTENTE' },
          { sujetId: s.id, studentId: STUDENT_2, statut: 'ACCEPTEE' },
          { sujetId: s.id, studentId: STUDENT_3, statut: 'RETIREE' },
        ],
      });
      await prisma.affectation.create({
        data: { studentId: STUDENT_2, sujetId: s.id, affecteParId: TEACHER },
      });

      const res = await call('get', `/${s.ref}`, STUDENT);
      expect(res.body).toMatchObject({ capacity: 2, placesLeft: 1, applicationCount: 2 });
    });

    it("P2 injoignable : le catalogue s'affiche, encadrant sans nom", async () => {
      const { current } = await campaigns();
      const s = await subject(current.id);
      referentiel.unavailable = true;

      const res = await call('get', '/catalog', STUDENT);
      expect(res.status).toBe(200);
      expect(res.body.data).toEqual([
        expect.objectContaining({
          ref: s.ref,
          supervisor: { id: TEACHER, firstName: null, lastName: null },
        }),
      ]);
      expect((await call('get', `/${s.ref}/history`, TEACHER)).status).toBe(200);
    });

    it("historique : réservé à l'encadrant du sujet et à la scolarité", async () => {
      const { current } = await campaigns();
      const validated = await subject(current.id, { statut: 'VALIDE' });
      const draft = await subject(current.id, { statut: 'BROUILLON' });

      const notMine = await call('get', `/${validated.ref}/history`, OTHER_TEACHER);
      expect(notMine.status).toBe(403);
      expect(notMine.body.code).toBe('PFE_NOT_IN_SCOPE');
      expect((await call('get', `/${draft.ref}/history`, OTHER_TEACHER)).status).toBe(404);
      expect((await call('get', `/${draft.ref}/history`, ADMIN)).body).toEqual({ data: [] });
    });
  });

  // ------------------------------------------------------------------ Éligibilité et clôture

  describe('éligibilité et clôture', () => {
    it("éligibilité de l'étudiant connecté, avec les raisons d'un refus", async () => {
      const { current } = await campaigns();
      const open = await subject(current.id);
      const closedSubject = await subject(current.id, { statut: 'CLOTURE' });
      const draft = await subject(current.id, { statut: 'BROUILLON' });
      const eligibility = async (ref: string, personId = STUDENT) =>
        (await call('get', `/${ref}/eligibility`, personId)).body;

      expect(await eligibility(open.ref)).toEqual({ eligible: true, reasons: [] });
      expect(await eligibility(closedSubject.ref)).toEqual({
        eligible: false,
        reasons: [`Le sujet ${closedSubject.ref} est complet ou clôturé.`],
      });
      expect((await call('get', `/${draft.ref}/eligibility`, STUDENT)).status).toBe(404);

      // Candidature déjà envoyée ; puis maximum de candidatures en attente atteint.
      await prisma.candidature.create({ data: { sujetId: open.id, studentId: STUDENT } });
      expect(await eligibility(open.ref)).toEqual({
        eligible: false,
        reasons: [
          "Votre candidature à ce sujet est déjà enregistrée et attend la décision de l'encadrant.",
        ],
      });
      const first = await subject(current.id);
      const second = await subject(current.id);
      const third = await subject(current.id);
      await prisma.candidature.createMany({
        data: [first, second].map((s) => ({ sujetId: s.id, studentId: STUDENT })),
      });
      expect((await eligibility(third.ref)).reasons).toEqual([
        "Vous avez déjà 3 candidatures en attente, le maximum fixé par l'école. Retirez-en une pour candidater ici.",
      ]);

      // Étudiant déjà affecté.
      await prisma.affectation.create({
        data: { studentId: STUDENT_2, sujetId: first.id, affecteParId: TEACHER },
      });
      expect((await eligibility(open.ref, STUDENT_2)).reasons).toEqual([
        `Vous êtes déjà affecté au sujet ${first.ref} : les candidatures sont fermées pour vous.`,
      ]);
    });

    it('les raisons relisent le sujet par `db` : une clôture survenue après une lecture antérieure, ou en cours dans une autre transaction, est vue', async () => {
      const { current } = await campaigns();
      const service = app.get(SubjectsService);
      const closedReason = (ref: string) => `Le sujet ${ref} est complet ou clôturé.`;

      // Lecture « avant la transaction » (comme l'ancien `postuler`), puis clôture : les raisons
      // ne se fient pas à cette lecture.
      const first = await subject(current.id, { statut: 'VALIDE' });
      expect((await service.load(first.ref)).statut).toBe('VALIDE');
      expect((await call('post', `/${first.ref}/closure`, TEACHER)).status).toBe(204);
      const afterClosure = await prisma.$transaction((tx) =>
        service.applicationBlockers(tx, current, STUDENT, first.ref, 'final-year'),
      );
      expect(afterClosure.subject.statut).toBe('CLOTURE');
      expect(afterClosure.blockers).toEqual([
        { status: 409, code: 'RESOURCE_CONFLICT', message: closedReason(first.ref) },
      ]);

      // Clôture en cours dans une autre transaction (ligne verrouillée, pas encore validée) : dans
      // une transaction, les raisons attendent le verrou, puis voient le sujet clôturé.
      const second = await subject(current.id, { statut: 'VALIDE' });
      let release: () => void = () => undefined;
      const held = new Promise<void>((resolve) => (release = resolve));
      let signalLocked: () => void = () => undefined;
      const locked = new Promise<void>((resolve) => (signalLocked = resolve));
      const closing = prisma.$transaction(async (tx) => {
        await service.lockForUpdate(tx, second.id);
        await tx.sujet.update({ where: { id: second.id }, data: { statut: 'CLOTURE' } });
        signalLocked();
        await held;
      });
      await locked;
      const checking = prisma.$transaction((tx) =>
        service.applicationBlockers(tx, current, STUDENT, second.ref, 'final-year'),
      );
      await new Promise((resolve) => setTimeout(resolve, 300));
      release();
      await closing;
      const concurrent = await checking;
      expect(concurrent.subject.statut).toBe('CLOTURE');
      expect(concurrent.blockers.map((b) => b.message)).toEqual([closedReason(second.ref)]);

      // Sujet non publié : 404, levé par applicationBlockers lui-même.
      const draft = await subject(current.id, { statut: 'BROUILLON' });
      await expect(
        prisma.$transaction((tx) =>
          service.applicationBlockers(tx, current, STUDENT, draft.ref, 'final-year'),
        ),
      ).rejects.toMatchObject({ response: { code: 'RESOURCE_NOT_FOUND' } });
    });

    it("R46 : réservé aux étudiants de dernière année (3CS), première raison ; référentiel injoignable : raison explicite, pas d'erreur", async () => {
      const { current } = await campaigns({
        ouvertureCandidatures: day(addDays(today, 3)),
        clotureCandidatures: day(addDays(today, 20)),
      });
      const s = await subject(current.id);
      const opening = expect.stringMatching(/^Les candidatures ouvriront le /);

      // etu-0001 (1CP dans le jeu de données de P2).
      referentiel.addStudents({ ...finalYear(STUDENT_2), level: '1CP', cohortId: 'pro-2026-1cp' });
      expect((await call('get', `/${s.ref}/eligibility`, STUDENT_2)).body).toEqual({
        eligible: false,
        reasons: [NOT_FINAL_YEAR, opening],
      });
      expect((await call('get', `/${s.ref}/eligibility`, STUDENT)).body).toEqual({
        eligible: false,
        reasons: [opening],
      });

      // Aucune année universitaire en cours dans le référentiel : personne n'est de dernière année.
      referentiel.currentAcademicYearId = null;
      expect((await call('get', `/${s.ref}/eligibility`, STUDENT)).body.reasons).toEqual([
        NOT_FINAL_YEAR,
        opening,
      ]);

      referentiel.unavailable = true;
      const down = await call('get', `/${s.ref}/eligibility`, STUDENT);
      expect(down.status).toBe(200);
      expect(down.body).toEqual({ eligible: false, reasons: [ENROLMENT_UNVERIFIED, opening] });
    });

    it('éligibilité hors des dates de candidature', async () => {
      const { current } = await campaigns({
        ouvertureCandidatures: day(addDays(today, 3)),
        clotureCandidatures: day(addDays(today, 20)),
      });
      const s = await subject(current.id);
      const res = await call('get', `/${s.ref}/eligibility`, STUDENT);
      expect(res.body.eligible).toBe(false);
      expect(res.body.reasons).toEqual([expect.stringMatching(/^Les candidatures ouvriront le /)]);
    });

    it('clôture : les candidatures en attente sont refusées et les étudiants avertis', async () => {
      const { current } = await campaigns();
      const s = await subject(current.id, { statut: 'VALIDE' });
      await prisma.candidature.createMany({
        data: [
          { sujetId: s.id, studentId: STUDENT, statut: 'EN_ATTENTE' },
          { sujetId: s.id, studentId: STUDENT_2, statut: 'EN_ATTENTE' },
          { sujetId: s.id, studentId: STUDENT_3, statut: 'RETIREE' },
        ],
      });

      const notMine = await call('post', `/${s.ref}/closure`, OTHER_TEACHER);
      expect(notMine.status).toBe(403);
      expect(notMine.body.code).toBe('PFE_NOT_IN_SCOPE');

      const mark = await journalMark();
      expect((await call('post', `/${s.ref}/closure`, TEACHER)).status).toBe(204);
      expect((await prisma.sujet.findUniqueOrThrow({ where: { id: s.id } })).statut).toBe(
        'CLOTURE',
      );
      expect(
        await prisma.candidature.findMany({
          where: { sujetId: s.id },
          select: { studentId: true, statut: true, motif: true },
          orderBy: { studentId: 'asc' },
        }),
      ).toEqual([
        { studentId: STUDENT_2, statut: 'REFUSEE', motif: 'Le sujet a été clôturé' },
        { studentId: STUDENT_3, statut: 'RETIREE', motif: null },
        { studentId: STUDENT, statut: 'REFUSEE', motif: 'Le sujet a été clôturé' },
      ]);
      expect(await journalSince(mark)).toEqual([
        expect.objectContaining({ personId: TEACHER, action: 'Sujet clôturé', cote: s.ref }),
      ]);
      const notices = await prisma.notification.findMany({ orderBy: { personId: 'asc' } });
      expect(notices.map((n) => [n.personId, n.evenement, n.texte, n.lien])).toEqual([
        [
          STUDENT_2,
          'CANDIDATURE_DECISION',
          `Le sujet ${s.ref} est clôturé : votre candidature n'a pas été retenue.`,
          '/pfe/etudiant/candidatures',
        ],
        [
          STUDENT,
          'CANDIDATURE_DECISION',
          `Le sujet ${s.ref} est clôturé : votre candidature n'a pas été retenue.`,
          '/pfe/etudiant/candidatures',
        ],
      ]);

      const again = await call('post', `/${s.ref}/closure`, ADMIN);
      expect(again.status).toBe(409);
      expect(again.body).toEqual({
        code: 'PFE_SUBJECT_NOT_EDITABLE',
        message: 'Seul un sujet validé et ouvert peut être clôturé.',
      });
      const draft = await subject(current.id, { statut: 'BROUILLON' });
      expect((await call('post', `/${draft.ref}/closure`, OTHER_TEACHER)).status).toBe(404);
    });
  });
});
