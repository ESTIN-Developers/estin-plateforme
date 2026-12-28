import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Logger, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, localDay, pfeTimeZone } from '../common/dates.js';
import type { PfePrismaService } from '../database/pfe-prisma.service.js';
import type { Prisma, TypeDocument } from '../generated/prisma/client.js';
import type { Student, Teacher } from '../referentiel/referentiel.client.js';
import { createPfeTestApp } from '../testing/create-pfe-test-app.js';
import { FakeReferentiel } from '../testing/fake-referentiel.js';
import { waitForLockWait } from '../testing/lock-wait.js';
import { createPfeTestDatabase, type PfeTestDatabase } from '../testing/pfe-test-database.js';

/**
 * Règles de l'ancien dossier du PFE (code:apps/api/src/modules/dossier/dossier.service.ts : `monDossier`,
 * `vue`, `lister`, `encadres`, `deposer`, `controler`, `enregistrer`, `telecharger`, `rappel`,
 * `exigerAcces`, `possibiliteDepot`) et cas « Dossier du PFE » de code:apps/api/test/parcours.e2e-spec.ts,
 * sur une vraie base (base jetable) et un dossier de stockage temporaire, à travers l'API du module.
 *
 * Personnes : comptes de test de P1 ; `etu-9001` est une fiche fictive du référentiel en mémoire.
 */

const API = '/api/v1/pfe';
const ADMIN = 'adm-0001';
/** Encadrant de S1 (Ouali et Mansouri). */
const TEACHER = 'ens-0010';
/** Chef de département, encadrant de S2 (Boukhalfa). */
const HEAD = 'ens-0009';
/** Président du jury de la soutenance de Boukhalfa. */
const JURY_PRESIDENT = 'ens-0018';
const JURY_EXAMINER = 'ens-0002';
/** Chef d'un autre département, sans lien avec les dossiers. */
const OUTSIDER = 'ens-0017';
const STUDENT = 'etu-0083';
const STUDENT_2 = 'etu-0001';
const STUDENT_3 = 'etu-0055';
const PAST_STUDENT = 'etu-9001';
const NAMES = ['Karim', 'Ouali', 'Idir', 'Boukhalfa', 'Nassim', 'Mansouri', 'Meriem', 'Lounis'];

const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n', 'latin1');
/** PDF de 1,5 Mo (le marqueur de fin `%%EOF` reste dans le dernier Ko). */
const BIG_PDF = Buffer.concat([PDF, Buffer.alloc(1.5 * 1024 * 1024 - 2 * PDF.length, 0x20), PDF]);

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const today = localDay(new Date(), pfeTimeZone());

const student = (id: string, firstName: string, lastName: string): Student => ({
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
});

const teacher = (id: string, firstName: string, lastName: string): Teacher => ({
  id,
  firstName,
  lastName,
  email: null,
  departmentId: 'dep-ia',
  domains: [],
});

describe('dossiers et pièces (base réelle)', () => {
  let db: PfeTestDatabase;
  let storageDir: string;
  let app: INestApplication;
  let prisma: PfePrismaService;
  let tokenFor: (personId: string) => string;
  const referentiel = new FakeReferentiel();
  const previousUrl = process.env['PFE_DATABASE_URL'];
  const previousStorage = process.env['PFE_STORAGE_DIR'];

  beforeAll(async () => {
    db = await createPfeTestDatabase();
    db.migrate();
    storageDir = await mkdtemp(join(tmpdir(), 'pfe-storage-db-'));
    process.env['PFE_DATABASE_URL'] = db.url;
    process.env['PFE_STORAGE_DIR'] = storageDir;
    ({ app, prisma, tokenFor } = await createPfeTestApp({ referentiel }));
  });

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      if (previousUrl === undefined) delete process.env['PFE_DATABASE_URL'];
      else process.env['PFE_DATABASE_URL'] = previousUrl;
      if (previousStorage === undefined) delete process.env['PFE_STORAGE_DIR'];
      else process.env['PFE_STORAGE_DIR'] = previousStorage;
      await db?.drop();
      if (storageDir) await rm(storageDir, { recursive: true, force: true });
    }
  });

  beforeEach(async () => {
    // Le journal est en ajout seul (déclencheur) : il n'est jamais vidé.
    await prisma.notification.deleteMany();
    await prisma.reglagesNotification.deleteMany();
    await prisma.juryMembre.deleteMany();
    await prisma.soutenance.deleteMany();
    await prisma.document.deleteMany();
    await prisma.affectation.deleteMany();
    await prisma.candidature.deleteMany();
    await prisma.sujet.deleteMany();
    await prisma.campagne.deleteMany();
    // Les fichiers suivent les pièces : dossier de stockage vidé à chaque test.
    await rm(storageDir, { recursive: true, force: true });
    await mkdir(storageDir);
    referentiel.people.clear();
    referentiel.students.clear();
    referentiel.teachers.clear();
    referentiel.rooms.clear();
    referentiel.unavailable = false;
    referentiel.addStudents(
      student(STUDENT, 'Karim', 'Ouali'),
      student(STUDENT_2, 'Idir', 'Boukhalfa'),
      student(STUDENT_3, 'Nassim', 'Mansouri'),
      student(PAST_STUDENT, 'Amine', 'Aït'),
    );
    referentiel.addTeachers(
      teacher(TEACHER, 'Meriem', 'Lounis'),
      teacher(HEAD, 'Idir', 'Saidi'),
      teacher(JURY_PRESIDENT, 'Lina', 'Boukhalfa'),
      teacher(JURY_EXAMINER, 'Rayan', 'Yahiaoui'),
      teacher(OUTSIDER, 'Yasmine', 'Cherif'),
    );
    referentiel.addRooms({ id: 'sal-c101', label: 'Salle C101', capacity: 30 });
    vi.restoreAllMocks();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  const auth = (personId: string) => ({ Authorization: `Bearer ${tokenFor(personId)}` });
  const get = (path: string, personId: string) =>
    request(app.getHttpServer()).get(`${API}${path}`).set(auth(personId));
  const post = (path: string, personId: string, body?: object) => {
    const req = request(app.getHttpServer()).post(`${API}${path}`).set(auth(personId));
    return body ? req.send(body) : req;
  };
  /** Dépôt multipart : `type`, champs facultatifs, fichier `file` (aucun si `content` est null). */
  const upload = (
    projectId: number,
    personId: string,
    type: string,
    content: Buffer | null = PDF,
    fields: Record<string, string> = {},
  ) => {
    let req = request(app.getHttpServer())
      .post(`${API}/projects/${projectId}/documents`)
      .set(auth(personId))
      .field('type', type);
    for (const [name, value] of Object.entries(fields)) req = req.field(name, value);
    return content ? req.attach('file', content, 'piece_karim_ouali.pdf') : req;
  };
  const authorize = (projectId: number, personId = TEACHER) =>
    upload(projectId, personId, 'authorization', PDF, { attestation: 'true' });

  /** Fichiers PDF présents dans le dossier de stockage. */
  const storedFiles = async () =>
    (await readdir(storageDir, { recursive: true })).filter((name) => name.endsWith('.pdf')).length;
  const maxJournalId = async () =>
    (await prisma.journalEntry.aggregate({ _max: { id: true } }))._max.id ?? 0;
  const journalSince = (before: number) =>
    prisma.journalEntry.findMany({ where: { id: { gt: before } }, orderBy: { id: 'asc' } });

  async function campaign(data: Partial<Prisma.CampagneCreateInput> = {}) {
    return prisma.campagne.create({
      data: {
        annee: '2026-2027',
        active: true,
        finPropositions: day(addDays(today, -30)),
        publicationSujets: day(addDays(today, -20)),
        ouvertureCandidatures: day(addDays(today, -20)),
        clotureCandidatures: day(addDays(today, -5)),
        tailleMaxMemoireMo: 20,
        tailleMaxDocumentMo: 10,
        remplacementAutorise: true,
        ...data,
      },
    });
  }

  const subject = (campagneId: number, ref: string, teacherId: string) =>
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
        capacite: 2,
        statut: 'CLOTURE',
      },
    });

  const assign = async (sujetId: number, studentId: string, affecteParId: string) => {
    const candidature = await prisma.candidature.create({
      data: { sujetId, studentId, statut: 'ACCEPTEE' },
    });
    return prisma.affectation.create({
      data: { studentId, sujetId, candidatureId: candidature.id, affecteParId },
    });
  };

  let keyCounter = 0;
  /** Pièce posée directement en base (sans fichier) : pour les listes. */
  const addDocument = (affectationId: number, type: TypeDocument, version = 1) => {
    keyCounter += 1;
    return prisma.document.create({
      data: {
        affectationId,
        type,
        version,
        nomFichier: `piece_${keyCounter}.pdf`,
        cleStockage: `2026/fixture-${keyCounter}.pdf`,
        taille: 10,
        sha256: '0'.repeat(64),
        deposeParId: STUDENT,
      },
    });
  };

  /** Soutenance de Boukhalfa : président ens-0018, examinateur ens-0002, encadrant ens-0009. */
  const defense = (affectationId: number, data: Partial<Prisma.SoutenanceCreateInput> = {}) =>
    prisma.soutenance.create({
      data: {
        ref: 'S-0412',
        affectation: { connect: { id: affectationId } },
        roomId: 'sal-c101',
        debut: new Date('2027-06-18T08:00:00.000Z'),
        fin: new Date('2027-06-18T09:00:00.000Z'),
        programmeeParId: ADMIN,
        jury: {
          create: [
            { teacherId: HEAD, role: 'ENCADRANT' },
            { teacherId: JURY_EXAMINER, role: 'EXAMINATEUR' },
            { teacherId: JURY_PRESIDENT, role: 'PRESIDENT' },
          ],
        },
        ...data,
      },
    });

  /**
   * Campagne en cours : S1 (PFE-2027-001, ens-0010) avec Ouali (p1) et Mansouri (p3) ;
   * S2 (PFE-2027-002, ens-0009) avec Boukhalfa (p2).
   */
  async function scenario(data: Partial<Prisma.CampagneCreateInput> = {}) {
    const current = await campaign(data);
    const s1 = await subject(current.id, 'PFE-2027-001', TEACHER);
    const s2 = await subject(current.id, 'PFE-2027-002', HEAD);
    const p1 = await assign(s1.id, STUDENT, TEACHER);
    const p2 = await assign(s2.id, STUDENT_2, HEAD);
    const p3 = await assign(s1.id, STUDENT_3, TEACHER);
    return { current, s1, s2, p1, p2, p3 };
  }

  // ------------------------------------------------------------------ Lecture

  describe('lecture du dossier', () => {
    it('GET /projects/mine : null sans affectation ; sinon son dossier (sa fiche lue par getStudent)', async () => {
      expect((await get('/projects/mine', STUDENT).expect(200)).body).toEqual({ project: null });

      const { p1 } = await scenario();
      const getPeople = vi.spyOn(referentiel, 'getPeople');
      const res = await get('/projects/mine', STUDENT).expect(200);

      expect(res.body.project).toMatchObject({
        id: p1.id,
        student: { id: STUDENT, firstName: 'Karim', lastName: 'Ouali' },
        subject: { ref: 'PFE-2027-001', title: 'Sujet PFE-2027-001', status: 'closed' },
        supervisor: { id: TEACHER, firstName: 'Meriem', lastName: 'Lounis' },
        complete: false,
        missingDocuments: ['authorization', 'thesis', 'plagiarism-report'],
        defenseRef: null,
        documents: [],
        defense: null,
      });
      const asked = getPeople.mock.calls.flatMap(([ids]) => ids);
      expect(asked.filter((id) => id.startsWith('etu-'))).toEqual([]);
    });

    it("GET /projects/{id} : l'étudiant, son encadrant, les membres du jury et la scolarité ; sinon 404 journalisé", async () => {
      const { p2 } = await scenario();
      await defense(p2.id);

      for (const personId of [STUDENT_2, HEAD, JURY_PRESIDENT, JURY_EXAMINER, ADMIN]) {
        const res = await get(`/projects/${p2.id}`, personId);
        expect(res.status, personId).toBe(200);
        expect(res.body.id).toBe(p2.id);
      }

      const before = await maxJournalId();
      for (const personId of [STUDENT, TEACHER, OUTSIDER]) {
        const res = await get(`/projects/${p2.id}`, personId);
        expect(res.status, personId).toBe(404);
        expect(res.body).toMatchObject({
          code: 'RESOURCE_NOT_FOUND',
          message: "Ce dossier n'existe pas.",
        });
      }
      const refused = await journalSince(before);
      expect(refused.map((e) => [e.personId, e.categorie, e.action, e.objet, e.cote])).toEqual(
        [STUDENT, TEACHER, OUTSIDER].map((id) => [
          id,
          'ACCES',
          'Accès refusé',
          'Dossier PFE-2027-002',
          'PFE-2027-002',
        ]),
      );

      const unknown = await get('/projects/999999', ADMIN).expect(404);
      expect(unknown.body.message).toBe("Ce dossier n'existe pas.");
    });

    it("GET /projects/{id} : la soutenance (salle, jury ordonné, rôle de l'enseignant connecté, décision)", async () => {
      const { p2 } = await scenario();
      await defense(p2.id, {
        statut: 'RAPPORT_DEPOSE',
        decision: 'ADMIS',
        note: '15.5',
        observations: 'Très bon travail.',
      });

      const res = await get(`/projects/${p2.id}`, JURY_PRESIDENT).expect(200);
      expect(res.body.defenseRef).toBe('S-0412');
      expect(res.body.defense).toEqual({
        ref: 'S-0412',
        status: 'report-filed',
        projectId: p2.id,
        start: '2027-06-18T08:00:00.000Z',
        end: '2027-06-18T09:00:00.000Z',
        room: { id: 'sal-c101', label: 'Salle C101' },
        jury: [
          { id: JURY_PRESIDENT, firstName: 'Lina', lastName: 'Boukhalfa', role: 'president' },
          { id: JURY_EXAMINER, firstName: 'Rayan', lastName: 'Yahiaoui', role: 'examiner' },
          { id: HEAD, firstName: 'Idir', lastName: 'Saidi', role: 'supervisor' },
        ],
        myRole: 'president',
        decision: 'passed',
        grade: 15.5,
        remarks: 'Très bon travail.',
      });

      expect((await get(`/projects/${p2.id}`, ADMIN).expect(200)).body.defense.myRole).toBeNull();
      await prisma.affectation.update({ where: { id: p2.id }, data: { archiveLe: new Date() } });
      expect((await get(`/projects/${p2.id}`, STUDENT_2).expect(200)).body.defense.status).toBe(
        'archived',
      );
    });

    it('P2 injoignable : le dossier s’affiche, noms et libellé de salle null', async () => {
      const { p2 } = await scenario();
      await defense(p2.id);
      referentiel.unavailable = true;

      const res = await get(`/projects/${p2.id}`, ADMIN).expect(200);
      expect(res.body.student).toEqual({ id: STUDENT_2, firstName: null, lastName: null });
      expect(res.body.supervisor).toEqual({ id: HEAD, firstName: null, lastName: null });
      expect(res.body.defense.room).toEqual({ id: 'sal-c101', label: null });
      expect(res.body.defense.jury[0]).toEqual({
        id: JURY_PRESIDENT,
        firstName: null,
        lastName: null,
        role: 'president',
      });
    });
  });

  // ------------------------------------------------------------------ Dépôts

  describe('dépôt des pièces', () => {
    it("attend l'autorisation de l'encadrant avant le mémoire ; l'autorisation exige l'attestation", async () => {
      const { p1 } = await scenario();
      const before = await maxJournalId();

      const early = await upload(p1.id, STUDENT, 'thesis').expect(409);
      expect(early.body).toMatchObject({
        code: 'RESOURCE_CONFLICT',
        message:
          "Vous pourrez déposer cette pièce quand votre encadrant aura déposé l'autorisation de soutenance.",
      });

      const unattested = await upload(p1.id, TEACHER, 'authorization').expect(422);
      expect(unattested.body).toMatchObject({
        code: 'VALIDATION_FAILED',
        detail: {
          fields: [
            {
              path: 'attestation',
              rule: 'REQUIRED',
              message: 'Cochez la case pour attester que le travail est prêt.',
            },
          ],
        },
      });
      expect(await storedFiles()).toBe(0);

      const authorization = await authorize(p1.id).expect(201);
      expect(authorization.body).toEqual({
        id: expect.any(Number),
        type: 'authorization',
        version: 1,
        fileName: 'PFE-2027-001_autorisation_v1.pdf',
        size: PDF.length,
        uploadedAt: expect.any(String),
        uploadedBy: { id: TEACHER, firstName: 'Meriem', lastName: 'Lounis' },
      });

      const getPeople = vi.spyOn(referentiel, 'getPeople');
      const thesis = await upload(p1.id, STUDENT, 'thesis').expect(201);
      expect(thesis.body).toMatchObject({
        type: 'thesis',
        version: 1,
        fileName: 'PFE-2027-001_memoire_v1.pdf',
        uploadedBy: { id: STUDENT, firstName: 'Karim', lastName: 'Ouali' },
      });
      expect(
        getPeople.mock.calls.flatMap(([ids]) => ids).filter((id) => id.startsWith('etu-')),
      ).toEqual([]);

      // Fichier stocké sous un nom généré, empreinte en base.
      const rows = await prisma.document.findMany({ orderBy: { id: 'asc' } });
      expect(rows.map((d) => [d.type, d.version, d.deposeParId])).toEqual([
        ['AUTORISATION', 1, TEACHER],
        ['MEMOIRE', 1, STUDENT],
      ]);
      for (const row of rows) {
        expect(row.cleStockage).toMatch(/^\d{4}\/[0-9a-f-]{36}\.pdf$/);
        expect(await readFile(join(storageDir, row.cleStockage))).toEqual(PDF);
        expect(row.sha256).toBe(createHash('sha256').update(PDF).digest('hex'));
        expect(row.taille).toBe(PDF.length);
      }

      const journal = await journalSince(before);
      expect(journal.map((e) => [e.personId, e.categorie, e.action, e.objet, e.cote])).toEqual([
        [
          TEACHER,
          'DOCUMENT',
          'Autorisation de soutenance déposée',
          'PFE-2027-001 · etu-0083',
          'PFE-2027-001',
        ],
        [STUDENT, 'DOCUMENT', 'Mémoire déposé', 'PFE-2027-001 · etu-0083', 'PFE-2027-001'],
      ]);
      expect(journal[1]?.detail).toBe('PFE-2027-001_memoire_v1.pdf, 1 Ko');

      const notices = await prisma.notification.findMany({ orderBy: { id: 'asc' } });
      expect(notices.map((n) => [n.personId, n.evenement, n.lien])).toEqual([
        [STUDENT, 'AUTORISATION_DEPOSEE', '/pfe/etudiant/pfe'],
        [TEACHER, 'PIECE_DEPOSEE', '/pfe/enseignant/encadres'],
      ]);
      expect(notices[0]?.texte).toBe(
        'Votre encadrant a déposé votre autorisation de soutenance (sujet PFE-2027-001). ' +
          'Vous pouvez déposer votre mémoire final et le rapport de plagiat.',
      );
      expect(notices[1]?.texte).toBe(
        'Un étudiant de votre sujet PFE-2027-001 a déposé son mémoire final.',
      );

      // Aucun nom de personne écrit en base (journal, avis, pièces).
      const written = [
        ...journal.flatMap((e) => [e.objet, e.detail ?? '']),
        ...notices.map((n) => n.texte),
        ...rows.map((d) => d.nomFichier),
      ].join(' ');
      for (const name of NAMES) expect(written).not.toContain(name);
    });

    it('complète le dossier avec le rapport de plagiat', async () => {
      const { p1 } = await scenario();
      await authorize(p1.id).expect(201);
      await upload(p1.id, STUDENT, 'thesis').expect(201);
      await upload(p1.id, STUDENT, 'plagiarism-report').expect(201);

      const res = await get(`/projects/${p1.id}`, STUDENT).expect(200);
      expect(res.body).toMatchObject({ complete: true, missingDocuments: [] });
      expect(
        res.body.documents.map((d: { type: string; fileName: string }) => [d.type, d.fileName]),
      ).toEqual([
        ['authorization', 'PFE-2027-001_autorisation_v1.pdf'],
        ['thesis', 'PFE-2027-001_memoire_v1.pdf'],
        ['plagiarism-report', 'PFE-2027-001_rapport-plagiat_v1.pdf'],
      ]);
    });

    it('téléversement refusé hors de son dossier → 403, journalisé, rien de stocké', async () => {
      const { p1 } = await scenario();
      await authorize(p1.id).expect(201);
      const files = await storedFiles();
      const before = await maxJournalId();

      const otherStudent = await upload(p1.id, STUDENT_2, 'thesis').expect(403);
      expect(otherStudent.body).toEqual({
        code: 'PFE_NOT_IN_SCOPE',
        message:
          "Ce dossier n'est consultable que par l'étudiant concerné, son encadrant, les membres de son jury et la scolarité. Votre tentative est enregistrée dans le journal.",
      });
      await authorize(p1.id, OUTSIDER).expect(403);

      expect(await storedFiles()).toBe(files);
      expect(await prisma.document.count()).toBe(1);
      const refused = await journalSince(before);
      expect(refused.map((e) => [e.personId, e.categorie, e.action, e.objet])).toEqual([
        [STUDENT_2, 'ACCES', 'Accès refusé', 'Dossier PFE-2027-001'],
        [OUTSIDER, 'ACCES', 'Accès refusé', 'Dossier PFE-2027-001'],
      ]);
    });

    it('type de document inconnu → 422 PFE_DOCUMENT_TYPE_INVALID, rien de stocké', async () => {
      const { p1 } = await scenario();
      const res = await upload(p1.id, STUDENT, 'memoire').expect(422);
      expect(res.body.code).toBe('PFE_DOCUMENT_TYPE_INVALID');
      expect(res.body.detail.fields).toEqual([
        {
          path: 'type',
          rule: 'NOT_ALLOWED',
          message:
            "Ce type de pièce n'existe pas : choisissez authorization, thesis ou plagiarism-report.",
        },
      ]);
      expect(await storedFiles()).toBe(0);
    });

    it("une pièce que l'acteur ne dépose pas → 422 PFE_DOCUMENT_TYPE_INVALID", async () => {
      const { p1, p2 } = await scenario();
      await defense(p2.id);
      const cases: [number, string, string, string][] = [
        [p1.id, STUDENT, 'authorization', "Seul l'encadrant dépose l'autorisation de soutenance."],
        [p1.id, TEACHER, 'thesis', "Seul l'étudiant dépose son mémoire final."],
        [
          p2.id,
          JURY_PRESIDENT,
          'plagiarism-report',
          "Seul l'étudiant dépose son rapport de plagiat.",
        ],
        [
          p2.id,
          JURY_PRESIDENT,
          'authorization',
          "Seul l'encadrant dépose l'autorisation de soutenance.",
        ],
      ];
      for (const [projectId, personId, type, message] of cases) {
        const res = await upload(projectId, personId, type, PDF, { attestation: 'true' });
        expect(res.status, `${personId} ${type}`).toBe(422);
        expect(res.body).toMatchObject({
          code: 'PFE_DOCUMENT_TYPE_INVALID',
          message,
          detail: { fields: [{ path: 'type', rule: 'NOT_ALLOWED', message }] },
        });
      }
      expect(await storedFiles()).toBe(0);
    });

    it("refuse un fichier qui n'est pas un PDF, ou l'absence de fichier (422 sur file)", async () => {
      const { p1 } = await scenario();
      await authorize(p1.id).expect(201);
      const files = await storedFiles();

      const docx = await upload(
        p1.id,
        STUDENT,
        'plagiarism-report',
        Buffer.from('PK\u0003\u0004 docx'),
      ).expect(422);
      expect(docx.body).toMatchObject({
        code: 'VALIDATION_FAILED',
        message: "Le fichier n'est pas un PDF. Exportez-le en PDF puis déposez-le de nouveau.",
        detail: {
          fields: [
            {
              path: 'file',
              rule: 'FORMAT',
              message:
                "Le fichier n'est pas un PDF. Exportez-le en PDF puis déposez-le de nouveau.",
            },
          ],
        },
      });
      // Le nom du fichier envoyé (qui peut contenir un nom de personne) n'est jamais repris.
      expect(JSON.stringify(docx.body)).not.toContain('karim');

      // LOG-7 : la signature seule ne suffit pas, la fin du fichier (`%%EOF`) est contrôlée.
      const disguised = await upload(
        p1.id,
        STUDENT,
        'thesis',
        Buffer.from('%PDF-1.4\n<html><script>alert(1)</script></html>', 'latin1'),
      ).expect(422);
      expect(disguised.body.detail.fields).toEqual([
        expect.objectContaining({ path: 'file', rule: 'FORMAT' }),
      ]);

      const none = await upload(p1.id, STUDENT, 'thesis', null).expect(422);
      expect(none.body.detail.fields).toEqual([
        { path: 'file', rule: 'REQUIRED', message: 'Choisissez le fichier à déposer.' },
      ]);
      expect(await storedFiles()).toBe(files);
    });

    it('taille maximale de la campagne : pièces → 413 PAYLOAD_TOO_LARGE ; le mémoire a sa propre limite', async () => {
      const { p1 } = await scenario({ tailleMaxDocumentMo: 1, tailleMaxMemoireMo: 2 });

      const tooBig = await upload(p1.id, TEACHER, 'authorization', BIG_PDF, {
        attestation: 'true',
      }).expect(413);
      expect(tooBig.body).toEqual({
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Le fichier fait 1,5 Mo. La taille maximale est de 1 Mo.',
        detail: { maxSizeMb: 1 },
      });
      expect(await storedFiles()).toBe(0);

      await authorize(p1.id).expect(201);
      const thesis = await upload(p1.id, STUDENT, 'thesis', BIG_PDF).expect(201);
      expect(thesis.body.size).toBe(BIG_PDF.length);
    });

    it("remplacement : nouvelle version, sauf si la campagne l'interdit (l'autorisation reste remplaçable)", async () => {
      const { current, p1 } = await scenario();
      await authorize(p1.id).expect(201);
      await upload(p1.id, STUDENT, 'thesis').expect(201);
      await prisma.notification.deleteMany();
      const before = await maxJournalId();

      const second = await upload(p1.id, STUDENT, 'thesis').expect(201);
      expect(second.body).toMatchObject({ version: 2, fileName: 'PFE-2027-001_memoire_v2.pdf' });
      const [entry] = await journalSince(before);
      expect([entry?.action, entry?.detail]).toEqual([
        'Mémoire remplacé',
        'version 2 remplace la version 1',
      ]);
      expect((await prisma.notification.findFirstOrThrow()).texte).toBe(
        'Un étudiant de votre sujet PFE-2027-001 a remplacé son mémoire final.',
      );

      await prisma.campagne.update({
        where: { id: current.id },
        data: { remplacementAutorise: false },
      });
      const refused = await upload(p1.id, STUDENT, 'thesis').expect(409);
      expect(refused.body).toMatchObject({
        code: 'RESOURCE_CONFLICT',
        message: "Le règlement de la campagne n'autorise pas le remplacement des pièces.",
      });
      await upload(p1.id, STUDENT, 'plagiarism-report').expect(201);
      expect((await authorize(p1.id).expect(201)).body.version).toBe(2);
    });

    it('soutenance programmée ou dossier archivé : plus aucun dépôt (409)', async () => {
      const { p2 } = await scenario();
      await authorize(p2.id, HEAD).expect(201);
      await defense(p2.id);

      const scheduled = await upload(p2.id, STUDENT_2, 'thesis').expect(409);
      expect(scheduled.body.message).toBe(
        'La soutenance est programmée : les pièces ne peuvent plus être remplacées.',
      );
      expect((await authorize(p2.id, HEAD).expect(409)).body.message).toBe(
        'La soutenance est programmée : les pièces ne peuvent plus être remplacées.',
      );

      await prisma.affectation.update({ where: { id: p2.id }, data: { archiveLe: new Date() } });
      const archived = await upload(p2.id, STUDENT_2, 'thesis').expect(409);
      expect(archived.body.message).toContain('archivé');
    });

    it('hors de la campagne en cours → 409 PFE_CAMPAIGN_CLOSED', async () => {
      const { current, p1 } = await scenario();
      await prisma.campagne.update({ where: { id: current.id }, data: { active: false } });
      const none = await authorize(p1.id).expect(409);
      expect(none.body).toEqual({
        code: 'PFE_CAMPAIGN_CLOSED',
        message: "Aucune campagne PFE n'est ouverte : les dépôts sont fermés.",
      });

      await campaign({ annee: '2027-2028' });
      const past = await authorize(p1.id).expect(409);
      expect(past.body).toEqual({
        code: 'PFE_CAMPAIGN_CLOSED',
        message: 'Ce dossier appartient à une campagne terminée : les dépôts sont fermés.',
      });
      expect(await storedFiles()).toBe(0);
    });

    it("dépôt pendant une annulation : il attend le verrou de l'affectation, puis 404 ; le fichier est retiré", async () => {
      const { p1 } = await scenario();
      const files = await storedFiles();
      let locked!: () => void;
      const isLocked = new Promise<void>((resolve) => (locked = resolve));
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));

      // Une annulation (tâche 8) tient la ligne de l'affectation (FOR UPDATE), puis la supprime.
      const cancellation = prisma.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT id FROM "pfe"."affectations" WHERE id = ${p1.id} FOR UPDATE`;
          locked();
          await gate;
          await tx.affectation.delete({ where: { id: p1.id } });
        },
        { timeout: 30_000 },
      );
      await isLocked;

      let finished = false;
      const pending = authorize(p1.id).then((res) => {
        finished = true;
        return res;
      });
      // Le dépôt est bloqué par un verrou de PostgreSQL (et pas seulement lent) avant la libération.
      await waitForLockWait(prisma);
      expect(finished).toBe(false);

      release();
      await cancellation;
      const res = await pending;
      expect(res.status).toBe(404);
      expect(res.body.message).toBe("Ce dossier n'existe pas.");
      expect(await storedFiles()).toBe(files);
      expect(await prisma.document.count()).toBe(0);
    });

    it("une affectation dont le dossier a une pièce ne s'annule plus (tâche 8)", async () => {
      const { p1 } = await scenario();
      await authorize(p1.id).expect(201);
      const res = await post(`/assignments/${p1.id}/cancellation`, ADMIN, {
        reason: 'Erreur de saisie',
      }).expect(409);
      expect(res.body.message).toContain('Des pièces sont déjà déposées');
    });
  });

  // ------------------------------------------------------------------ Téléchargement

  describe('téléchargement des pièces', () => {
    it('réserve les pièces au dossier concerné et journalise les refus', async () => {
      const { p2 } = await scenario();
      await authorize(p2.id, HEAD).expect(201);
      const thesis = await upload(p2.id, STUDENT_2, 'thesis').expect(201);
      await defense(p2.id);
      const before = await maxJournalId();

      for (const personId of [STUDENT, TEACHER]) {
        const refused = await get(`/documents/${thesis.body.id}/file`, personId).expect(403);
        expect(refused.body.code).toBe('PFE_NOT_IN_SCOPE');
      }
      const refusals = await journalSince(before);
      expect(refusals.map((e) => [e.personId, e.categorie, e.action, e.objet])).toEqual([
        [STUDENT, 'ACCES', 'Accès refusé', 'Mémoire final PFE-2027-002'],
        [TEACHER, 'ACCES', 'Accès refusé', 'Mémoire final PFE-2027-002'],
      ]);

      for (const personId of [STUDENT_2, HEAD, JURY_PRESIDENT, ADMIN]) {
        const res = await get(`/documents/${thesis.body.id}/file`, personId)
          .responseType('blob')
          .expect(200);
        expect(res.headers['content-type']).toBe('application/pdf');
        expect(res.headers['content-disposition']).toContain(
          'filename="PFE-2027-002_memoire_v1.pdf"',
        );
        expect(res.body as Buffer).toEqual(PDF);
      }

      const unknown = await get('/documents/999999/file', ADMIN).expect(404);
      expect(unknown.body.message).toBe("Ce document n'existe pas.");
    });
  });

  // ------------------------------------------------------------------ Rappel

  describe('rappel des pièces manquantes', () => {
    it('rappelle les pièces manquantes à qui doit les déposer', async () => {
      const { p1 } = await scenario();
      const before = await maxJournalId();

      const toTeacher = await post(`/projects/${p1.id}/reminder`, ADMIN).expect(200);
      expect(toTeacher.body).toEqual({ recipients: [TEACHER] });

      await authorize(p1.id).expect(201);
      await upload(p1.id, STUDENT, 'thesis').expect(201);
      await prisma.notification.deleteMany();
      const toStudent = await post(`/projects/${p1.id}/reminder`, ADMIN).expect(200);
      expect(toStudent.body).toEqual({ recipients: [STUDENT] });
      const notice = await prisma.notification.findFirstOrThrow();
      expect([notice.personId, notice.evenement, notice.lien]).toEqual([
        STUDENT,
        'RAPPEL_PIECE',
        '/pfe/etudiant/pfe',
      ]);
      expect(notice.texte).toBe(
        'La scolarité attend votre rapport de plagiat (sujet PFE-2027-001).',
      );

      const journal = (await journalSince(before)).filter((e) => e.action === 'Rappel envoyé');
      expect(journal.map((e) => [e.personId, e.objet, e.detail])).toEqual([
        [
          ADMIN,
          'PFE-2027-001 · etu-0083',
          'Autorisation de soutenance, Mémoire final, Rapport de plagiat',
        ],
        [ADMIN, 'PFE-2027-001 · etu-0083', 'Rapport de plagiat'],
      ]);

      await upload(p1.id, STUDENT, 'plagiarism-report').expect(201);
      const complete = await post(`/projects/${p1.id}/reminder`, ADMIN).expect(409);
      expect(complete.body).toMatchObject({
        code: 'RESOURCE_CONFLICT',
        message: 'Le dossier est complet : aucun rappel à envoyer.',
      });
      await post('/projects/999999/reminder', ADMIN).expect(404);
    });

    it('rappel délivré même si tous les autres événements sont désactivés dans les réglages (R39)', async () => {
      const { p1 } = await scenario();
      const settings = (await get('/notifications/settings', ADMIN).expect(200)).body as {
        events: { key: string }[];
      };
      await request(app.getHttpServer())
        .put(`${API}/notifications/settings`)
        .set(auth(ADMIN))
        .send({ events: settings.events.map(({ key }) => ({ key, enabled: false })) })
        .expect(200);
      // Clé RAPPEL_PIECE restée en base (réglage d'avant R39) : ignorée.
      const stored = await prisma.reglagesNotification.findUniqueOrThrow({ where: { id: 1 } });
      await prisma.reglagesNotification.update({
        where: { id: 1 },
        data: { evenements: { ...(stored.evenements as object), RAPPEL_PIECE: false } },
      });
      const before = await maxJournalId();

      const res = await post(`/projects/${p1.id}/reminder`, ADMIN).expect(200);
      expect(res.body).toEqual({ recipients: [TEACHER] });
      const notices = await prisma.notification.findMany();
      expect(notices.map((n) => [n.personId, n.evenement])).toEqual([[TEACHER, 'RAPPEL_PIECE']]);
      expect((await journalSince(before)).filter((e) => e.action === 'Rappel envoyé')).toHaveLength(
        1,
      );

      // Les avis « passifs » restent soumis aux réglages : autorisation déposée, aucun avis.
      await authorize(p1.id).expect(201);
      expect(
        await prisma.notification.count({ where: { evenement: 'AUTORISATION_DEPOSEE' } }),
      ).toBe(0);
    });

    it("rappel à l'encadrant : l'autorisation manque ; plusieurs pièces à l'étudiant", async () => {
      const { p1 } = await scenario();
      await post(`/projects/${p1.id}/reminder`, ADMIN).expect(200);
      const toTeacher = await prisma.notification.findFirstOrThrow();
      expect([toTeacher.personId, toTeacher.lien, toTeacher.texte]).toEqual([
        TEACHER,
        '/pfe/enseignant/encadres',
        "La scolarité attend l'autorisation de soutenance d'un étudiant de votre sujet PFE-2027-001.",
      ]);

      await authorize(p1.id).expect(201);
      await prisma.notification.deleteMany();
      await post(`/projects/${p1.id}/reminder`, ADMIN).expect(200);
      expect((await prisma.notification.findFirstOrThrow()).texte).toBe(
        'La scolarité attend votre mémoire final et votre rapport de plagiat (sujet PFE-2027-001).',
      );
    });
  });

  // ------------------------------------------------------------------ Suivi

  describe('suivi des dossiers', () => {
    /**
     * p1 (Ouali) complet sans soutenance, p2 (Boukhalfa) complet et programmé, p3 (Mansouri) incomplet ;
     * un dossier d'une campagne passée (encadré par ens-0010), jamais listé.
     */
    async function followUp() {
      const past = await campaign({ annee: '2025-2026', active: false });
      const s0 = await subject(past.id, 'PFE-2026-001', TEACHER);
      await assign(s0.id, PAST_STUDENT, TEACHER);
      const ids = await scenario();
      for (const project of [ids.p1, ids.p2]) {
        await addDocument(project.id, 'AUTORISATION');
        await addDocument(project.id, 'MEMOIRE');
        await addDocument(project.id, 'PLAGIAT');
      }
      await addDocument(ids.p3.id, 'AUTORISATION');
      await defense(ids.p2.id);
      return ids;
    }

    const idsOf = (res: request.Response) => res.body.data.map((p: { id: number }) => p.id);

    it('GET /projects : filtres, tri par nom, résumé du dossier', async () => {
      const { p1, p2, p3 } = await followUp();

      const all = await get('/projects', ADMIN).expect(200);
      expect(idsOf(all)).toEqual([p2.id, p3.id, p1.id]);
      expect(all.body.pagination).toEqual({ page: 1, pageSize: 25, totalItems: 3, totalPages: 1 });
      expect(all.body.data[0]).toEqual({
        id: p2.id,
        student: { id: STUDENT_2, firstName: 'Idir', lastName: 'Boukhalfa' },
        subject: expect.objectContaining({
          ref: 'PFE-2027-002',
          supervisor: { id: HEAD, firstName: 'Idir', lastName: 'Saidi' },
        }),
        supervisor: { id: HEAD, firstName: 'Idir', lastName: 'Saidi' },
        complete: true,
        missingDocuments: [],
        defenseRef: 'S-0412',
      });
      expect(all.body.data[1]).toMatchObject({
        complete: false,
        missingDocuments: ['thesis', 'plagiarism-report'],
        defenseRef: null,
      });

      expect(idsOf(await get('/projects?filter=complete', ADMIN).expect(200))).toEqual([p1.id]);
      expect(idsOf(await get('/projects?filter=incomplete', ADMIN).expect(200))).toEqual([p3.id]);
      expect(idsOf(await get('/projects?filter=scheduled', ADMIN).expect(200))).toEqual([p2.id]);
    });

    it('GET /projects : recherche (nom, matricule, identifiant, cote) et pagination', async () => {
      const { p1, p2, p3 } = await followUp();
      const search = async (q: string) =>
        idsOf(await get(`/projects?q=${encodeURIComponent(q)}`, ADMIN).expect(200));

      expect(await search('ouali')).toEqual([p1.id]);
      expect(await search('BOUKHALFA idir')).toEqual([p2.id]);
      expect(await search('Mânsouri')).toEqual([p3.id]);
      expect(await search('2022-005')).toEqual([p3.id]);
      expect(await search('etu-0083')).toEqual([p1.id]);
      expect(await search('pfe-2027-001')).toEqual([p3.id, p1.id]);
      expect(await search('inconnu')).toEqual([]);

      const page2 = await get('/projects?page=2&pageSize=2', ADMIN).expect(200);
      expect(idsOf(page2)).toEqual([p1.id]);
      expect(page2.body.pagination).toEqual({ page: 2, pageSize: 2, totalItems: 3, totalPages: 2 });
    });

    it('GET /projects : P2 injoignable → noms null, tri par identifiant ; sans campagne → page vide', async () => {
      const { current, p1, p2, p3 } = await followUp();
      referentiel.unavailable = true;
      const down = await get('/projects', ADMIN).expect(200);
      expect(idsOf(down)).toEqual([p2.id, p3.id, p1.id]);
      expect(down.body.data[0].student).toEqual({ id: STUDENT_2, firstName: null, lastName: null });

      referentiel.unavailable = false;
      await prisma.campagne.update({ where: { id: current.id }, data: { active: false } });
      expect((await get('/projects', ADMIN).expect(200)).body).toEqual({
        data: [],
        pagination: { page: 1, pageSize: 25, totalItems: 0, totalPages: 0 },
      });
    });

    it("GET /projects/supervised : les dossiers de l'enseignant connecté, campagne en cours", async () => {
      const { current, p1, p2, p3 } = await followUp();

      const mine = await get('/projects/supervised', TEACHER).expect(200);
      expect(idsOf(mine)).toEqual([p3.id, p1.id]);
      expect(mine.body.data[1]).toMatchObject({
        student: { id: STUDENT, firstName: 'Karim', lastName: 'Ouali' },
        complete: true,
        defenseRef: null,
      });
      expect(idsOf(await get('/projects/supervised', HEAD).expect(200))).toEqual([p2.id]);
      expect(idsOf(await get('/projects/supervised', OUTSIDER).expect(200))).toEqual([]);

      await prisma.campagne.update({ where: { id: current.id }, data: { active: false } });
      expect((await get('/projects/supervised', TEACHER).expect(200)).body).toEqual({ data: [] });
    });
  });
});
