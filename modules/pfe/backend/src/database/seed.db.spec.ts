import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedPfe } from '../../prisma/seed-data.js';
import { PrismaClient } from '../generated/prisma/client.js';
import { NOT_FINAL_YEAR, PFE_LEVEL } from '../common/enrolment.js';
import { REQUIRED_DOCUMENTS } from '../projects/projects.dto.js';
import type { Student } from '../referentiel/referentiel.client.js';
import { StorageService, isPdf } from '../storage/storage.service.js';
import { createPfeTestApp } from '../testing/create-pfe-test-app.js';
import { FakeReferentiel } from '../testing/fake-referentiel.js';
import { P1_TEST_ACCOUNT_IDS } from '../testing/p1-test-accounts.js';
import { createPfeTestDatabase, type PfeTestDatabase } from '../testing/pfe-test-database.js';

/** Jeu de données fictives de P2 (lecture seule) : étudiants et années universitaires. */
const P2_DATA = new URL('../../../../../platform/core-data/data/', import.meta.url);
type P2Student = Omit<Student, 'email'> & { institutionalEmail: string };
const P2_STUDENTS = new Map(
  (JSON.parse(readFileSync(new URL('students.json', P2_DATA), 'utf8')) as P2Student[]).map(
    (student) => [student.id, student],
  ),
);
const P2_CURRENT_YEAR = (
  JSON.parse(readFileSync(new URL('academic-years.json', P2_DATA), 'utf8')) as {
    id: string;
    status: string;
  }[]
).find((year) => year.status === 'current')?.id;

/** Étudiant connecté du jeu de démonstration (compte de test de P1, 3CS IA). */
const LOGGED_IN_STUDENT = 'etu-0083';
/** Comptes de test étudiants de P1 hors de la dernière année (1CP, 1CS) : aucune donnée PFE (R46). */
const NOT_FINAL_YEAR_ACCOUNTS = ['etu-0001', 'etu-0055'];

/**
 * Jeu de démonstration (prisma/seed-data.ts), sur une base jetable et un dossier de stockage
 * provisoire : il respecte les règles du module (une soutenance ne se programme que sur un dossier
 * complet, avec ses vrais fichiers) et laisse un dossier à compléter pour montrer le dépôt.
 */
describe('jeu de données de démonstration (prisma/seed.ts)', () => {
  let db: PfeTestDatabase;
  let prisma: PrismaClient;
  let storageDir: string;
  let storage: StorageService;
  const previousStorage = process.env['PFE_STORAGE_DIR'];
  const previousUrl = process.env['PFE_DATABASE_URL'];

  const storedFiles = async () =>
    (await readdir(storageDir, { recursive: true })).filter((name) => name.endsWith('.pdf'));

  beforeAll(async () => {
    db = await createPfeTestDatabase();
    db.migrate();
    prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString: db.url }, { schema: 'pfe' }),
    });
    storageDir = await mkdtemp(join(tmpdir(), 'pfe-storage-seed-'));
    process.env['PFE_STORAGE_DIR'] = storageDir;
    storage = new StorageService();
    await seedPfe(prisma, storage);
  });

  afterAll(async () => {
    try {
      await prisma?.$disconnect();
    } finally {
      if (previousStorage === undefined) delete process.env['PFE_STORAGE_DIR'];
      else process.env['PFE_STORAGE_DIR'] = previousStorage;
      if (previousUrl === undefined) delete process.env['PFE_DATABASE_URL'];
      else process.env['PFE_DATABASE_URL'] = previousUrl;
      if (storageDir) await rm(storageDir, { recursive: true, force: true });
      await db?.drop();
    }
  });

  it('les personnes qui se connectent (enseignants, scolarité, auteurs, destinataires) sont des comptes de test de P1', async () => {
    const [sujets, affectations, soutenances, jury, eligibilites, documents] = await Promise.all([
      prisma.sujet.findMany({ select: { teacherId: true } }),
      prisma.affectation.findMany({ select: { affecteParId: true } }),
      prisma.soutenance.findMany({ select: { programmeeParId: true } }),
      prisma.juryMembre.findMany({ select: { teacherId: true } }),
      prisma.juryEligibilite.findMany({ select: { teacherId: true } }),
      prisma.document.findMany({ select: { deposeParId: true } }),
    ]);
    const [notifications, journal] = await Promise.all([
      prisma.notification.findMany({ select: { personId: true } }),
      prisma.journalEntry.findMany({ select: { personId: true } }),
    ]);
    const ids = [
      ...sujets.map((s) => s.teacherId),
      ...affectations.map((a) => a.affecteParId),
      ...soutenances.map((s) => s.programmeeParId),
      ...jury.map((j) => j.teacherId),
      ...eligibilites.map((e) => e.teacherId),
      ...documents.map((d) => d.deposeParId),
      ...notifications.map((n) => n.personId),
      ...journal.flatMap((j) => (j.personId ? [j.personId] : [])),
    ];

    expect(ids.length).toBeGreaterThan(0);
    const allowed = new Set<string>(P1_TEST_ACCOUNT_IDS);
    expect(ids.filter((id) => !allowed.has(id))).toEqual([]);
    // L'étudiant qui dépose ses pièces est le compte de test étudiant de 3CS.
    expect(documents.map((d) => d.deposeParId)).toContain(LOGGED_IN_STUDENT);
  });

  it('les étudiants des candidatures et des affectations sont des étudiants fictifs de P2 de 3CS, inscrits cette année (R46)', async () => {
    const [candidatures, affectations] = await Promise.all([
      prisma.candidature.findMany({ select: { studentId: true, promotionId: true } }),
      prisma.affectation.findMany({ select: { studentId: true, promotionId: true } }),
    ]);
    const rows = [...candidatures, ...affectations];
    expect(new Set(rows.map((row) => row.studentId)).size).toBeGreaterThanOrEqual(3);
    expect(P2_CURRENT_YEAR).toBeDefined();
    for (const { studentId, promotionId } of rows) {
      const student = P2_STUDENTS.get(studentId);
      expect(student, studentId).toBeDefined();
      expect(
        {
          level: student?.level,
          status: student?.status,
          academicYearId: student?.academicYearId,
          promotionId: student?.cohortId,
        },
        studentId,
      ).toEqual({
        level: PFE_LEVEL,
        status: 'enrolled',
        academicYearId: P2_CURRENT_YEAR,
        promotionId,
      });
    }
  });

  it("etu-0001 (1CP) et etu-0055 (1CS), comptes de test de P1, n'ont aucune donnée PFE (R46)", async () => {
    const where = { in: NOT_FINAL_YEAR_ACCOUNTS };
    expect(
      await Promise.all([
        prisma.candidature.count({ where: { studentId: where } }),
        prisma.affectation.count({ where: { studentId: where } }),
        prisma.document.count({ where: { deposeParId: where } }),
        prisma.notification.count({ where: { personId: where } }),
      ]),
    ).toEqual([0, 0, 0, 0]);
    for (const id of NOT_FINAL_YEAR_ACCOUNTS) {
      expect(P2_STUDENTS.get(id)?.level, id).not.toBe(PFE_LEVEL);
    }
  });

  it('une campagne ouverte, 6 sujets, des candidatures, deux affectations et une soutenance programmée', async () => {
    expect(await prisma.campagne.count({ where: { active: true } })).toBe(1);
    expect(await prisma.sujet.count()).toBe(6);
    expect(await prisma.candidature.count()).toBeGreaterThanOrEqual(3);
    expect(await prisma.affectation.count()).toBe(2);

    const soutenances = await prisma.soutenance.findMany({ include: { jury: true } });
    expect(soutenances).toHaveLength(1);
    expect(soutenances[0]?.roomId).toBe('sal-c101');
    const salle = await prisma.disponibiliteSalle.findUnique({ where: { roomId: 'sal-c101' } });
    expect(salle?.disponible).toBe(true);
    expect(soutenances[0]?.statut).toBe('PROGRAMMEE');
    expect(soutenances[0]?.jury.map((j) => j.role).sort()).toEqual([
      'ENCADRANT',
      'EXAMINATEUR',
      'PRESIDENT',
    ]);
  });

  it("la soutenance programmée (S-0001) est celle de l'étudiant connecté, sur un dossier complet déposé avant la programmation", async () => {
    const [soutenance] = await prisma.soutenance.findMany({
      include: { affectation: { include: { documents: true, sujet: true } } },
    });
    const { affectation } = soutenance ?? {};
    expect(soutenance?.ref).toBe('S-0001');
    expect(affectation?.studentId).toBe(LOGGED_IN_STUDENT);
    expect(affectation?.documents.map((d) => d.type).sort()).toEqual(
      [...REQUIRED_DOCUMENTS].sort(),
    );
    for (const document of affectation?.documents ?? []) {
      // Qui dépose quoi : l'autorisation par l'encadrant, le reste par l'étudiant.
      expect(document.deposeParId, document.type).toBe(
        document.type === 'AUTORISATION' ? affectation?.sujet.teacherId : affectation?.studentId,
      );
      expect(document.version).toBe(1);
      expect(document.nomFichier).toMatch(new RegExp(`^${affectation?.sujet.ref}_.+_v1\\.pdf$`));
      expect(document.deposeLe.getTime()).toBeLessThan(soutenance?.programmeeLe.getTime() ?? 0);
    }
  });

  it('chaque pièce a son fichier PDF dans le stockage (taille et empreinte en base)', async () => {
    const documents = await prisma.document.findMany();
    expect(documents.length).toBeGreaterThanOrEqual(REQUIRED_DOCUMENTS.length);
    expect(await storedFiles()).toHaveLength(documents.length);
    for (const document of documents) {
      const content = await readFile(join(storageDir, document.cleStockage));
      expect(isPdf(content), document.type).toBe(true);
      expect(content.length).toBe(document.taille);
      expect(createHash('sha256').update(content).digest('hex')).toBe(document.sha256);
    }
  });

  it('un dossier incomplet, sans soutenance, pour montrer le dépôt des pièces', async () => {
    const affectations = await prisma.affectation.findMany({
      include: { documents: true, soutenance: true, sujet: true },
    });
    const toComplete = affectations.filter(
      (a) =>
        a.soutenance === null &&
        a.archiveLe === null &&
        REQUIRED_DOCUMENTS.some((type) => !a.documents.some((d) => d.type === type)),
    );
    expect(toComplete.length).toBeGreaterThanOrEqual(1);
    // Encadré par un compte de test enseignant, sur un sujet validé de la campagne ouverte.
    for (const affectation of toComplete) {
      expect(affectation.sujet.statut).toBe('VALIDE');
      expect(P1_TEST_ACCOUNT_IDS).toContain(affectation.sujet.teacherId);
    }
  });

  it('un étudiant affecté ne garde aucune candidature en attente', async () => {
    const affectations = await prisma.affectation.findMany({ select: { studentId: true } });
    const pending = await prisma.candidature.findMany({
      where: { statut: 'EN_ATTENTE', studentId: { in: affectations.map((a) => a.studentId) } },
    });
    expect(pending).toEqual([]);
  });

  it('une base déjà remplie est laissée telle quelle (ni ligne ni fichier de plus)', async () => {
    const files = await storedFiles();
    expect(await seedPfe(prisma, storage)).toBe(false);
    expect(await prisma.campagne.count()).toBe(1);
    expect(await prisma.sujet.count()).toBe(6);
    expect(await storedFiles()).toEqual(files);
  });

  /** Le jeu de démonstration vu par l'API du module (dernier : le dépôt ajoute une pièce). */
  describe("à travers l'API du module", () => {
    let app: INestApplication;
    let tokenFor: (personId: string) => string;
    const auth = (personId: string) => ({ Authorization: `Bearer ${tokenFor(personId)}` });

    /** Référentiel : les comptes de test étudiants tels que P2 les décrit (1CP, 1CS, 3CS). */
    const referentiel = new FakeReferentiel({
      students: [...NOT_FINAL_YEAR_ACCOUNTS, LOGGED_IN_STUDENT].map((id) => {
        const { institutionalEmail, ...student } = P2_STUDENTS.get(id) as P2Student;
        return { ...student, email: institutionalEmail };
      }),
    });

    beforeAll(async () => {
      process.env['PFE_DATABASE_URL'] = db.url;
      ({ app, tokenFor } = await createPfeTestApp({ referentiel }));
    });

    afterAll(async () => {
      await app?.close();
    });

    it("etu-0001 et etu-0055 voient la raison « réservé » ; l'étudiant connecté de 3CS ne la voit pas (R46)", async () => {
      const eligibility = async (personId: string) =>
        (
          await request(app.getHttpServer())
            .get('/api/v1/pfe/subjects/PFE-2027-002/eligibility')
            .set(auth(personId))
            .expect(200)
        ).body as { eligible: boolean; reasons: string[] };
      for (const id of NOT_FINAL_YEAR_ACCOUNTS) {
        expect(await eligibility(id), id).toMatchObject({
          eligible: false,
          reasons: expect.arrayContaining([NOT_FINAL_YEAR]),
        });
      }
      expect((await eligibility(LOGGED_IN_STUDENT)).reasons).not.toContain(NOT_FINAL_YEAR);
    });

    it('chaque pièce du dossier complet se télécharge', async () => {
      for (const document of await prisma.document.findMany()) {
        const res = await request(app.getHttpServer())
          .get(`/api/v1/pfe/documents/${document.id}/file`)
          .set(auth('adm-0001'))
          .responseType('blob')
          .expect(200);
        expect(res.headers['content-disposition']).toContain(`filename="${document.nomFichier}"`);
        expect(res.body as Buffer).toEqual(await readFile(join(storageDir, document.cleStockage)));
      }
    });

    it("l'encadrante dépose l'autorisation sur le dossier à compléter (201, dossier non gelé)", async () => {
      const toComplete = await prisma.affectation.findFirstOrThrow({
        where: { soutenance: null, documents: { none: {} } },
        include: { sujet: true },
      });
      const res = await request(app.getHttpServer())
        .post(`/api/v1/pfe/projects/${toComplete.id}/documents`)
        .set(auth(toComplete.sujet.teacherId))
        .field('type', 'authorization')
        .field('attestation', 'true')
        .attach('file', Buffer.from('%PDF-1.4\n%%EOF\n', 'latin1'), 'autorisation.pdf');
      expect(res.status).toBe(201);
      expect(res.body).toMatchObject({ type: 'authorization', version: 1 });
    });
  });
});
